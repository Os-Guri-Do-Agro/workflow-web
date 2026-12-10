import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { toast as sonner } from 'vue-sonner'
import { useToast } from '@/composables/useToast'
import { undoToast } from '@/composables/ux'
import { useTaskTimer } from '@/composables/useTaskTimer'
import { getApiErrorMessage } from '@/service/api'
import activityService from '@/service/activities/activity-service'
import { bulkEntries, updateEntry } from '@/service/finance/finance-service'
import inboxService from '@/service/inbox/inbox-service'
import {
  todayKeys,
  type TodayConversation,
  type TodayPayable,
  type TodayResponse,
  type TodayTask,
} from '@/service/today/today-service'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { taskKey } from '@/features/tasks/task-key'
import { dueDatePatchValue } from '@/utils/date'
import { nextStepOf } from '../my-day'
import { bucketFor, daysBetween, type PostponeOption } from './today-model'
import { revealComment, useSeenReplies } from './conversation'

/** Quanto o "Desfazer" fica no aviso (spec central/09, X3). */
const UNDO_MS = 6000

/**
 * As ações a um clique do "Hoje" (spec central/05; padrão central/09, X2 e X3).
 *
 * Todas OTIMISTAS: a lista muda na hora pelo `setQueryData` do `['today']` e
 * volta ao que era, com o motivo num aviso, se a API recusar. As reversíveis
 * mostram "Desfazer" por 6 s em vez de perguntar antes: concluir, adiar (o
 * `undoToast` comum, com Ctrl+Z), marcar a conta como paga (é registro, volta a
 * "a pagar") e dar a conversa por vista.
 * A menção só fica lida no sino quando o "Desfazer" fecha (não há "marcar como
 * não lido" na API); abrir a conversa lê na hora.
 *
 * Cada chamada da tarefa vai com a empresa DELA (a lista mistura empresas e o
 * interceptor mandaria a ativa). Depois da resposta, o "Hoje", o board agregado,
 * a sequência e o financeiro se refazem por trás.
 */
export function useTodayActions() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const { success, error: showError } = useToast()
  const timer = useTaskTimer()
  const { me } = useCurrentUser()
  const seenReplies = useSeenReplies(() => me.value?.id ?? null)

  const pending = ref<Set<string>>(new Set())
  function mark(id: string, on: boolean) {
    const next = new Set(pending.value)
    if (on) next.add(id)
    else next.delete(id)
    pending.value = next
  }

  const keyOf = (t: TodayTask) => taskKey({ id: t.id }, t.companyName) ?? t.title

  // ── Cache otimista ────────────────────────────────────────────────────────
  async function patchToday(fn: (d: TodayResponse) => TodayResponse): Promise<TodayResponse | undefined> {
    // Um pedido em voo não pode chegar depois e desfazer a mudança na tela.
    await queryClient.cancelQueries({ queryKey: todayKeys.all })
    const prev = queryClient.getQueryData<TodayResponse>(todayKeys.all)
    if (prev) queryClient.setQueryData<TodayResponse>(todayKeys.all, fn(prev))
    return prev
  }
  function restore(prev: TodayResponse | undefined) {
    if (prev) queryClient.setQueryData<TodayResponse>(todayKeys.all, prev)
  }
  const mapTasks = (d: TodayResponse, fn: (items: TodayTask[]) => TodayTask[]): TodayResponse =>
    d.tasks ? { ...d, tasks: { ...d.tasks, items: fn(d.tasks.items), total: d.tasks.total } } : d
  const withoutTask = (d: TodayResponse, id: string): TodayResponse =>
    d.tasks
      ? { ...d, tasks: { ...d.tasks, items: d.tasks.items.filter((t) => t.id !== id), total: Math.max(0, d.tasks.total - 1) } }
      : d
  const withTask = (d: TodayResponse, task: TodayTask): TodayResponse =>
    d.tasks && !d.tasks.items.some((t) => t.id === task.id)
      ? { ...d, tasks: { ...d.tasks, items: [...d.tasks.items, task], total: d.tasks.total + 1 } }
      : d

  async function refreshTasks() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: todayKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'workspace'] }),
      // A sequência conta tarefa concluída como missão do dia.
      queryClient.invalidateQueries({ queryKey: ['streak'] }),
    ])
  }

  async function refreshFinance() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: todayKeys.all }),
      queryClient.invalidateQueries({ queryKey: ['finance'] }),
    ])
  }

  /** Muda a tela, chama a API e, se ela recusar, volta e explica. */
  async function optimistic(
    id: string,
    change: (d: TodayResponse) => TodayResponse,
    call: () => Promise<void>,
    fallback: string,
  ): Promise<boolean> {
    if (pending.value.has(id)) return false
    mark(id, true)
    const prev = await patchToday(change)
    try {
      await call()
      return true
    } catch (err) {
      restore(prev)
      showError(getApiErrorMessage(err, fallback))
      return false
    } finally {
      mark(id, false)
    }
  }

  // ── Tarefas ───────────────────────────────────────────────────────────────
  async function advance(t: TodayTask) {
    const step = nextStepOf(t.status)
    if (!step) return
    const ok = await optimistic(
      t.id,
      (d) =>
        mapTasks(d, (items) =>
          items.map((x) => (x.id === t.id ? { ...x, status: step.status, bucket: bucketFor(step.status, x.dueInDays) } : x)),
        ),
      () => activityService.patchActivityStatus(t.id, step.status, t.companyId),
      'Não deu para mudar o status',
    )
    if (ok) {
      success(`${keyOf(t)} ${step.done}`)
      void refreshTasks()
    }
  }

  async function complete(t: TodayTask) {
    const previous = t.status
    // O "Desfazer" religa o cronômetro que o Concluir parou.
    const wasRunning = timer.isRunningFor(t.id)
    const ok = await optimistic(
      t.id,
      (d) => withoutTask(d, t.id),
      async () => {
        await activityService.patchActivityStatus(t.id, 'DONE', t.companyId)
        if (wasRunning) await timer.stopNow()
      },
      'Não deu para concluir',
    )
    if (!ok) return
    sonner.success(`${keyOf(t)} concluída`, {
      duration: UNDO_MS,
      action: {
        label: 'Desfazer',
        onClick: () => {
          void optimistic(
            t.id,
            (d) => withTask(d, t),
            async () => {
              await activityService.patchActivityStatus(t.id, previous, t.companyId)
              if (wasRunning) await timer.startFor({ id: t.id, title: t.title, companyId: t.companyId })
            },
            'Não deu para desfazer',
          ).then(() => refreshTasks())
        },
      },
    })
    void refreshTasks()
  }

  /** Põe o prazo `day` na tarefa da lista (com os campos que dependem dele). */
  const withDue = (d: TodayResponse, id: string, day: string | null, dueDate: string | null, dueInDays: number | null) =>
    mapTasks(d, (items) =>
      items.map((x) => (x.id === id ? { ...x, dueDay: day, dueDate, dueInDays, bucket: bucketFor(x.status, dueInDays) } : x)),
    )

  /**
   * Adiar (X2 e X3): a tarefa muda de seção na hora, o "Desfazer" aparece junto
   * (não espera a rede) e a gravação sai em paralelo. Desfazer devolve o prazo
   * de antes na tela e no servidor. Se a API recusar o adiamento, a tela volta,
   * o "Desfazer" some e o aviso explica.
   */
  async function postpone(t: TodayTask, option: PostponeOption, today: string) {
    if (pending.value.has(t.id)) return
    const dueInDays = today ? daysBetween(today, option.date) : null
    const nextDue = dueDatePatchValue(option.date)
    // O prazo de antes, para o Desfazer (sem dia = sem prazo).
    const prevDue = t.dueDay ? dueDatePatchValue(t.dueDay) : (t.dueDate ?? null)

    const saved = optimistic(
      t.id,
      (d) => withDue(d, t.id, option.date, nextDue, dueInDays),
      () => activityService.patchActivity(t.id, { dueDate: nextDue }, t.companyId),
      'Não deu para adiar',
    )

    const handle = undoToast({
      message: `${keyOf(t)} adiada para ${option.label.toLowerCase()}`,
      undo: async () => {
        // A volta só vai ao servidor depois que a ida terminou (senão chegaria antes dela).
        if (!(await saved)) return
        const ok = await optimistic(
          t.id,
          (d) => withDue(d, t.id, t.dueDay, prevDue, t.dueInDays),
          () => activityService.patchActivity(t.id, { dueDate: prevDue }, t.companyId),
          'Não deu para desfazer o adiamento',
        )
        if (ok) void refreshTasks()
      },
    })

    if (await saved) void refreshTasks()
    // A API recusou: a tela já voltou e o erro já apareceu; o "Desfazer" não tem o que desfazer.
    else handle.dismiss()
  }

  function toggleTimer(t: { id: string; title: string; companyId: string | null }) {
    return timer.toggleFor({ id: t.id, title: t.title, companyId: t.companyId })
  }

  // ── Contas ────────────────────────────────────────────────────────────────
  const withoutPayable = (d: TodayResponse, id: string): TodayResponse => {
    const p = d.finance?.payables
    if (!d.finance || !p) return d
    return {
      ...d,
      finance: { ...d.finance, payables: { items: p.items.filter((x) => x.id !== id), total: Math.max(0, p.total - 1) } },
    }
  }
  const withPayable = (d: TodayResponse, item: TodayPayable): TodayResponse => {
    const p = d.finance?.payables
    if (!d.finance || !p || p.items.some((x) => x.id === item.id)) return d
    return { ...d, finance: { ...d.finance, payables: { items: [...p.items, item], total: p.total + 1 } } }
  }

  async function pay(p: TodayPayable) {
    const key = `payable:${p.id}`
    const ok = await optimistic(
      key,
      (d) => withoutPayable(d, p.id),
      async () => {
        const res = await bulkEntries([p.id], 'pay')
        if (!res.done) throw new Error('A conta já tinha mudado. Atualize a lista.')
      },
      'Não deu para marcar como paga',
    )
    if (!ok) return
    sonner.success(`${p.description} marcada como paga`, {
      duration: UNDO_MS,
      action: {
        label: 'Desfazer',
        onClick: () => {
          void optimistic(
            key,
            (d) => withPayable(d, p),
            async () => {
              await updateEntry(p.id, { status: 'PLANNED', paidAt: null })
            },
            'Não deu para desfazer',
          ).then(() => refreshFinance())
        },
      },
    })
    void refreshFinance()
  }

  // ── Conversa ──────────────────────────────────────────────────────────────
  /** Menções dadas por vistas que esperam o "Desfazer" fechar para ler o aviso do sino. */
  const pendingMentions = ref<Set<string>>(new Set())
  const mentionTimers = new Map<string, number>()
  function hideMention(commentId: string, on: boolean) {
    const next = new Set(pendingMentions.value)
    if (on) next.add(commentId)
    else next.delete(commentId)
    pendingMentions.value = next
  }

  async function commitMention(c: TodayConversation) {
    mentionTimers.delete(c.key)
    if (!c.notificationId) return
    try {
      await inboxService.markRead(c.notificationId)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: todayKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['inbox'] }),
      ])
    } catch (err) {
      hideMention(c.commentId, false)
      showError(getApiErrorMessage(err, 'Não deu para marcar como visto'))
    }
  }

  /** Some na hora, com "Desfazer". Menção: o sino lê quando o aviso fecha. Resposta: vista neste aparelho. */
  function markSeen(c: TodayConversation) {
    if (c.kind === 'MENTION') {
      hideMention(c.commentId, true)
      mentionTimers.set(c.key, window.setTimeout(() => void commitMention(c), UNDO_MS))
      sonner.success('Marcada como vista', {
        duration: UNDO_MS,
        action: {
          label: 'Desfazer',
          onClick: () => {
            window.clearTimeout(mentionTimers.get(c.key))
            mentionTimers.delete(c.key)
            hideMention(c.commentId, false)
          },
        },
      })
      return
    }
    seenReplies.mark(c.commentIds)
    sonner.success(c.count > 1 ? 'Respostas marcadas como vistas' : 'Resposta marcada como vista', {
      duration: UNDO_MS,
      action: { label: 'Desfazer', onClick: () => seenReplies.unmark(c.commentIds) },
    })
  }

  /** Abre a tarefa no painel do board e leva até o comentário; abrir conta como ver (na hora). */
  function openConversation(c: TodayConversation) {
    if (c.kind === 'MENTION') {
      window.clearTimeout(mentionTimers.get(c.key))
      hideMention(c.commentId, true)
      void commitMention(c)
    } else {
      seenReplies.mark(c.commentIds)
    }
    void router.push(c.link).then(() => revealComment(c.commentId, c.excerpt))
  }

  return {
    pending,
    timer,
    seenReplies: seenReplies.seen,
    pendingMentions,
    advance,
    complete,
    postpone,
    toggleTimer,
    pay,
    markSeen,
    openConversation,
  }
}

export type TodayActions = ReturnType<typeof useTodayActions>
