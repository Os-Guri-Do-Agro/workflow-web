import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import todayService, { todayKeys, type TodayResponse } from '@/service/today/today-service'
import { useTimeTracking } from '@/composables/useTimeTracking'
import { getUserToken } from '@/utils/authContent'
import { onTabVisible } from '@/utils/tab-visibility'

/** De quanto em quanto tempo o "Hoje" se atualiza sozinho com a aba visível. */
export const TODAY_REFRESH_MS = 60_000
/** Esqueleto só depois disso (rede rápida não pisca; spec central/09, X5). */
export const SKELETON_DELAY_MS = 200
/** Cópia da aba vale por 10 minutos (e só no mesmo dia). */
const SNAPSHOT_MAX_AGE_MS = 10 * 60_000

/**
 * Segunda visita instantânea (spec central/09, X4): dentro do app o cache do
 * Vue Query já devolve a casa na hora; ao recarregar a página, a última
 * resposta fica numa cópia da ABA (`sessionStorage`, por pessoa: some quando a
 * aba fecha, nunca passa para outra conta) e aparece na hora enquanto a nova
 * chega por trás.
 */
function snapshotKey(): string | null {
  const sub = getUserToken()?.sub
  return sub ? `today.snapshot.${sub}` : null
}

function readSnapshot(): { data: TodayResponse; savedAt: number } | undefined {
  const key = snapshotKey()
  if (!key) return undefined
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return undefined
    const snap = JSON.parse(raw) as { data: TodayResponse; savedAt: number }
    if (!snap?.data || typeof snap.savedAt !== 'number' || Date.now() - snap.savedAt > SNAPSHOT_MAX_AGE_MS) return undefined
    return snap
  } catch {
    return undefined
  }
}

function writeSnapshot(data: TodayResponse) {
  const key = snapshotKey()
  if (!key) return
  try {
    sessionStorage.setItem(key, JSON.stringify({ data, savedAt: Date.now() }))
  } catch {
    // Sem armazenamento (janela privada, cota): só perde a pressa da próxima visita.
  }
}

/**
 * Chave, busca e validade do `GET /user/today`: a MESMA fábrica serve o
 * `useToday` e o pré-carregamento da rota (`export const prefetch` do
 * DashboardView, spec central/09, X4). Mudou uma, mudou as duas.
 */
export function todayQuery() {
  return {
    queryKey: todayKeys.all,
    queryFn: () => todayService.get(),
    staleTime: 20_000,
  }
}

/**
 * O `GET /user/today` (spec central/05) com o relógio da tela.
 *
 * - Atualiza a cada 60 s só com a aba visível (`refetchIntervalInBackground`
 *   desligado: o Vue Query para o intervalo com a aba oculta) e ao voltar
 *   para a aba.
 * - `now` anda a cada 20 s: "começa em 10 min" e a seção "Agora" mudam sem
 *   esperar a rede.
 * - Ligar ou parar o cronômetro (aqui, no topo ou em outro aparelho) refaz o
 *   pedido: a "última tarefa" e o tempo de hoje mudam.
 * - `manualRefreshing` só acende no "Atualizar" clicado: a atualização sozinha
 *   não gira nada na tela (spec central/09, X6).
 */
export function useToday() {
  const queryClient = useQueryClient()
  const snap = readSnapshot()
  const query = useQuery({
    ...todayQuery(),
    refetchInterval: TODAY_REFRESH_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    retry: 1,
    // A cópia entra como dado velho: aparece na hora e o pedido sai em seguida.
    initialData: snap?.data,
    initialDataUpdatedAt: snap ? snap.savedAt - 60_000 : undefined,
  })

  watch(
    () => query.data.value,
    (d) => {
      if (d && !query.isPlaceholderData.value) writeSnapshot(d)
    },
  )

  const now = ref(Date.now())
  let tick: number | null = null
  let unbind: (() => void) | null = null
  const skeletonDue = ref(false)
  let skeletonTimer: number | null = null
  onMounted(() => {
    tick = window.setInterval(() => {
      now.value = Date.now()
    }, 20_000)
    unbind = onTabVisible(() => {
      now.value = Date.now()
    })
    skeletonTimer = window.setTimeout(() => {
      skeletonDue.value = true
    }, SKELETON_DELAY_MS)
  })
  onBeforeUnmount(() => {
    if (tick !== null) window.clearInterval(tick)
    if (skeletonTimer !== null) window.clearTimeout(skeletonTimer)
    unbind?.()
  })

  const { running, isRunning } = useTimeTracking()
  watch(
    () => (isRunning.value ? (running.value?.id ?? null) : null),
    (next, prev) => {
      if (next !== prev) void invalidate()
    },
  )

  async function invalidate() {
    await queryClient.invalidateQueries({ queryKey: todayKeys.all })
  }

  const manualRefreshing = ref(false)
  async function refresh() {
    manualRefreshing.value = true
    try {
      await query.refetch()
    } finally {
      manualRefreshing.value = false
    }
  }

  const data = computed(() => query.data.value ?? null)
  /** Esqueleto: sem dado nenhum E já passou o atraso. */
  const showSkeleton = computed(() => !data.value && query.isLoading.value && skeletonDue.value)

  return {
    data,
    now,
    isLoading: query.isLoading,
    isError: query.isError,
    isFetching: query.isFetching,
    showSkeleton,
    manualRefreshing,
    refetch: refresh,
    invalidate,
  }
}
