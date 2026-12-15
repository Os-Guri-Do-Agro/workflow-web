import { computed, reactive, ref, watch, type Ref } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import activityService from '@/service/activities/activity-service'
import { toast as sonner } from 'vue-sonner'
import { optimisticErrorMessage, optimisticHandlers, type OptimisticContext } from '@/composables/ux/optimistic'
import { getUserToken } from '@/utils/authContent'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import type { SaveState } from '@/components/ui/save-state'
import type { ActivityDetail, ActivityPatchPayload } from './activity-types'

/** Campos com estado de gravação próprio (um `saving` global mentiria). */
export type ActivityField =
  | 'title'
  | 'description'
  | 'status'
  | 'priority'
  | 'dueDate'
  | 'responsibles'
  | 'month'
  | 'tags'

function pick<T extends object>(source: T, keys: readonly (keyof T)[]): Partial<T> {
  const out: Partial<T> = {}
  for (const key of keys) {
    if (key in source) out[key] = source[key]
  }
  return out
}

/**
 * Camada de dados do painel de detalhe: uma query por atividade e uma gravação
 * por campo, com update otimista e rollback.
 *
 * Decisões que importam:
 * - O snapshot do rollback guarda APENAS as chaves que a gravação tocou. Restaurar
 *   a atividade inteira desfaria edições de outros campos que estivessem no ar.
 * - A resposta do servidor também é aplicada só nas chaves tocadas, pelo mesmo
 *   motivo: mesclar o objeto inteiro sobrescreveria o que o usuário digitou
 *   enquanto a request voltava.
 * - O card do `/board` vive na store do workspace (Pinia), não no cache do Vue
 *   Query. Por isso cada gravação espelha o resultado lá: é o que faz o card
 *   refletir a mudança na hora, sem refetch.
 * - O board do mês tem a própria cópia das colunas (o ref que o arraste
 *   otimista muta). Ele recebe o mesmo espelho por `onPatch`: otimista, depois o
 *   confirmado e, se falhar, o rollback. Sem isso o card só mudava no refetch.
 */
export function useActivityDetail(
  taskId: Ref<string | null>,
  companyId: Ref<string | null>,
  options: {
    /** Cada patch aplicado ao detalhe (otimista, confirmado ou rollback). */
    onPatch?: (id: string, patch: Partial<ActivityDetail>) => void
    /**
     * Quem grava o status. Padrão: `PATCH /activity/:id/status`. O board do mês
     * troca por `PATCH /move` no fim da coluna (ver o TasksView).
     */
    writeStatus?: (id: string, status: string) => Promise<ActivityDetail>
  } = {},
) {
  const queryClient = useQueryClient()
  const workspace = useWorkspaceStore()

  const queryKey = computed(() => ['activity', taskId.value])

  const query = useQuery<ActivityDetail>({
    queryKey,
    queryFn: () =>
      activityService.getActivityById(taskId.value!, companyId.value ?? undefined),
    enabled: computed(() => !!taskId.value),
    staleTime: 15_000,
    retry: 1,
  })

  const fieldState = reactive<Record<string, SaveState>>({})
  const fieldError = reactive<Record<string, string>>({})
  const pendingSaves = ref(0)
  const savedAt = ref<number | null>(null)
  /** Última gravação que falhou, por campo, para o botão "Tentar de novo". */
  const retryable = new Map<ActivityField, () => Promise<void>>()

  // Trocar de tarefa (navegar de um card para outro sem desmontar) precisa
  // zerar o estado de gravação, senão o painel novo herda "erro ao salvar".
  watch(taskId, () => {
    for (const key of Object.keys(fieldState)) delete fieldState[key]
    for (const key of Object.keys(fieldError)) delete fieldError[key]
    retryable.clear()
    savedAt.value = null
  })

  function applyToCache(patch: Partial<ActivityDetail>) {
    if (!taskId.value) return
    queryClient.setQueryData<ActivityDetail>(['activity', taskId.value], (old) =>
      old ? { ...old, ...patch } : old,
    )
  }

  /** Espelha a mudança no card do board (store do workspace) sem refetch. */
  function syncBoardCard(patch: Partial<ActivityDetail>) {
    if (taskId.value && Object.keys(patch).length) options.onPatch?.(taskId.value, patch)
    const card = workspace.workspaceData?.activities.find((a) => a.id === taskId.value)
    if (!card) return
    if (patch.title !== undefined) card.title = patch.title
    if (patch.status !== undefined) card.status = patch.status
    if (patch.priorityNumber !== undefined) card.priority = patch.priorityNumber
    if (patch.dueDate !== undefined) card.dueDate = patch.dueDate
    if (patch.monthId) card.monthId = patch.monthId
    if (patch.month?.name) card.month = patch.month.name
    // O ano do mês vai junto (spec tarefas-com-ano): o filtro de mês do /board é por mês E ano.
    if (patch.month?.year) card.monthYear = patch.month.year
    if (patch.responsibles !== undefined) {
      const myId = getUserToken()?.sub ?? null
      card.responsibles = (patch.responsibles ?? []).map((r) => {
        const id = r.userId ?? r.user.id
        return { id, name: r.user.name, isMe: id === myId }
      })
      card.isMine = card.responsibles.some((r) => r.isMe)
    }
    // Sem isto o chip de tag só apareceria no card depois de um refetch: o
    // /board lê da store do workspace, não do cache do Vue Query.
    if (patch.tags !== undefined) {
      card.tags = (patch.tags ?? []).map((link) => link.tag)
    }
  }

  function invalidateBoards(monthIds: (string | null | undefined)[]) {
    for (const id of new Set(monthIds.filter(Boolean))) {
      void queryClient.invalidateQueries({ queryKey: ['boards', id] })
    }
    // Dashboard e backlog leem os mesmos números do card.
    void queryClient.invalidateQueries({ queryKey: ['dashboard', 'workspace'] })
    void queryClient.invalidateQueries({ queryKey: ['backlog'] })
  }

  /**
   * Uma gravação de campo pelo padrão otimista comum (spec central/09, X2,
   * `optimisticHandlers` de `@/composables/ux`): a tela muda na hora, a escrita
   * fica registrada como pendente sobre `['activity', id]` (outra tela não busca
   * por cima dela) e, se a API recusar, o campo volta e o toast explica com
   * "Tentar de novo". O rollback é por INVERSA, só nas chaves tocadas: restaurar
   * a atividade inteira desfaria edições de outros campos que estivessem no ar.
   */
  async function runSave(
    field: ActivityField,
    optimistic: Partial<ActivityDetail>,
    request: () => Promise<ActivityDetail>,
  ): Promise<void> {
    const id = taskId.value
    if (!id) return

    // O contador sobe ANTES do primeiro await: quem fecha o painel logo depois
    // de digitar precisa enxergar a gravação como pendente no mesmo tick.
    fieldState[field] = 'saving'
    delete fieldError[field]
    pendingSaves.value += 1

    const current = queryClient.getQueryData<ActivityDetail>(['activity', id])
    const touched = Object.keys(optimistic) as (keyof ActivityDetail)[]
    const previous = current ? pick(current, touched) : null
    const previousMonthId = current?.monthId ?? null

    const handlers = optimisticHandlers<ActivityDetail, void>(queryClient, {
      mutationFn: request,
      optimistic: () => [
        {
          queryKey: ['activity', id],
          exact: true,
          update: (old: ActivityDetail) => ({ ...old, ...optimistic }),
          rollback: (now: ActivityDetail) => (previous ? { ...now, ...previous } : now),
        },
      ],
      // A resposta é aplicada aqui, só nas chaves tocadas (mesclar o objeto
      // inteiro sobrescreveria o que a pessoa digitou enquanto a request voltava).
      invalidate: false,
      // O toast é deste arquivo: o "Tentar de novo" refaz o CAMPO.
      error: false,
    })

    // Um refetch em voo poderia pousar por cima do valor otimista (o `onMutate`
    // cancela). O `catch` existe porque isto roda FORA do try/finally: se o
    // cancelamento rejeitasse, `pendingSaves` nunca voltaria a zero e o painel
    // travaria em "Salvando…".
    let context: OptimisticContext<void> | undefined
    try {
      context = await handlers.onMutate(undefined)
    } catch {
      context = undefined
      applyToCache(optimistic)
    }
    syncBoardCard(optimistic)

    let updated: ActivityDetail | undefined
    let failure: unknown = null
    try {
      updated = await request()
      const confirmed = pick(updated, [...touched, 'updatedAt'])
      applyToCache(confirmed)
      syncBoardCard(confirmed)
      handlers.onSuccess(updated, undefined)
      fieldState[field] = 'saved'
      savedAt.value = Date.now()
      retryable.delete(field)
      invalidateBoards([previousMonthId, updated.monthId])
    } catch (err) {
      failure = err
      handlers.onError(err, undefined, context)
      if (!context && previous) applyToCache(previous)
      if (previous) syncBoardCard(previous)
      const message = optimisticErrorMessage(err, 'Não deu para salvar a alteração. O campo voltou ao que era.')
      fieldState[field] = 'error'
      fieldError[field] = message
      retryable.set(field, () => runSave(field, optimistic, request))
      sonner.error(message, { action: { label: 'Tentar de novo', onClick: () => void retry(field) } })
    } finally {
      pendingSaves.value -= 1
      void handlers.onSettled(updated, failure, undefined, context)
    }
  }

  /** Grava um patch parcial (o backend aceita campo a campo). */
  function saveFields(
    field: ActivityField,
    payload: ActivityPatchPayload,
    optimistic: Partial<ActivityDetail>,
  ): Promise<void> {
    return runSave(field, optimistic, () =>
      activityService.patchActivity(taskId.value!, payload, companyId.value ?? undefined),
    )
  }

  /**
   * Status tem rota própria (`PATCH /activity/:id/status`), que grava o backlog
   * e emite `activity:moved` no realtime. Passar por `patchActivity` perderia os dois.
   * `PATCH /move` também grava e emite, e ainda renumera a coluna: é o que o
   * board do mês injeta por `writeStatus`.
   */
  function saveStatus(status: string): Promise<void> {
    return runSave('status', { status }, () =>
      options.writeStatus
        ? options.writeStatus(taskId.value!, status)
        : activityService.patchActivityStatus(
            taskId.value!,
            status,
            companyId.value ?? undefined,
          ),
    )
  }

  function retry(field: ActivityField): Promise<void> {
    const again = retryable.get(field)
    return again ? again() : Promise.resolve()
  }

  function retryAll(): Promise<void> {
    const pending = [...retryable.values()]
    return Promise.all(pending.map((fn) => fn())).then(() => undefined)
  }

  const failedFields = computed(() =>
    (Object.keys(fieldState) as ActivityField[]).filter((f) => fieldState[f] === 'error'),
  )

  /** Estado agregado para o indicador do cabeçalho. */
  const overallState = computed<SaveState>(() => {
    if (pendingSaves.value > 0) return 'saving'
    if (failedFields.value.length) return 'error'
    if (savedAt.value) return 'saved'
    return 'idle'
  })

  /**
   * Resolve quando não há mais gravação no ar. Usado antes de fechar o painel
   * para não perder o último autosave. O timeout evita travar o fechamento se
   * a rede estiver pendurada: nesse caso o erro aparece no toast.
   */
  function waitForIdle(timeoutMs = 4000): Promise<void> {
    if (pendingSaves.value === 0) return Promise.resolve()
    return new Promise<void>((resolve) => {
      const timer = window.setTimeout(() => {
        stop()
        resolve()
      }, timeoutMs)
      const stop = watch(pendingSaves, (value) => {
        if (value === 0) {
          window.clearTimeout(timer)
          stop()
          resolve()
        }
      })
    })
  }

  return {
    activity: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    refetch: query.refetch,
    fieldState,
    fieldError,
    failedFields,
    overallState,
    savedAt,
    pendingSaves,
    saveFields,
    saveStatus,
    retry,
    retryAll,
    waitForIdle,
  }
}
