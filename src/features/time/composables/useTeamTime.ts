import { useQueries, useQueryClient } from '@tanstack/vue-query'
import { computed, onMounted, onUnmounted, ref, watch, type Ref } from 'vue'
import timeService, {
  type CompanyLive,
  type CompanyReport,
  type TeamLiveEntry,
} from '@/service/time/time-service'
import companiesServices from '@/service/companies/companies-services'
import realtimeService from '@/service/realtime/realtime-service'
import streakService, {
  type StreakTeam,
  type StreakTeamDay,
  type StreakTeamMember,
  type StreakTierKey,
} from '@/service/streak/streak-service'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { streakKeys, useStreak, withMyStreak } from '@/composables/useStreak'
import {
  buildPulseBars,
  type PulseBar,
  type useTimePeriod,
} from '@/features/time/composables/useTimePeriod'
import { elapsedSince } from '@/utils/duration'
import { onTabVisible } from '@/utils/tab-visibility'

/** Instância do período compartilhada pela aba (ver `useTimePeriod`). */
type TimePeriodApi = ReturnType<typeof useTimePeriod>

/** `'group'` = todas as empresas do usuário somadas; senão, o id de uma empresa. */
export type TeamScope = 'group' | (string & {})

interface Member {
  userId: string
  userName: string
}

/** Forma bruta de `GET /company/:id/members` (role + joinedAt + user). */
interface RawMember {
  role?: string
  userId?: string
  user?: { id?: string; name?: string; email?: string }
}

export interface TeamRow {
  userId: string
  userName: string
  /** Posição no ranking do período (1 = quem mais registrou). */
  rank: number
  /** Timer rodando agora (ou null se ocioso). */
  running: TeamLiveEntry | null
  /** Segundos do timer corrente (derivado de startedAt, atualizado por tique). */
  elapsedSec: number
  /** Total do período, somando todas as empresas do escopo. */
  totalSec: number
  /** Fatia do total do escopo (0-100), para a barra do ranking. */
  pct: number
  /** Empresas em que a pessoa registrou tempo no período (visão de grupo). */
  companies: string[]
  /** É o usuário logado (destaque "Você" na lista). */
  isMe: boolean
  /**
   * Sequência diária da pessoa (spec sequencia-diaria-nevo, T9). Ausente
   * quando o servidor ainda não tem a rota ou a pessoa não veio nela: a tela
   * mostra o ranking de horas como antes, sem chama.
   */
  streak?: TeamRowStreak
}

/** Eixo do ranking: horas do período (padrão), sequência atual ou pontos da semana. */
export type TeamSort = 'hours' | 'streak' | 'points'

/**
 * A sequência de um colega como a Equipe mostra. É GLOBAL por pessoa (D6): a
 * mesma em qualquer empresa do grupo. Só o que a API abre para colegas (D12):
 * estado dos dias e pontos, nunca horas por dia nem contagens.
 */
export interface TeamRowStreak {
  current: number
  best: number
  securedToday: boolean
  todayIsRest: boolean
  tierKey: StreakTierKey
  tierLabel: string
  /** Segunda a domingo da semana local de hoje. */
  week: StreakTeamDay[]
  pointsWeek: number
}

/** Uma pessoa do top da semana (card "Sequências do time" do rail). */
export interface TeamStreakLeader {
  userId: string
  userName: string
  isMe: boolean
  current: number
  securedToday: boolean
  /** Descanso hoje (fim de semana ou feriado): não é pendência (D4). */
  todayIsRest: boolean
  pointsWeek: number
}

/** Resumo da sequência do escopo, já sem repetir quem está em várias empresas. */
export interface TeamStreakSummary {
  /** Pessoas que já garantiram o dia hoje. */
  securedToday: number
  /** De descanso hoje e sem ter garantido (não é pendência, é folga). */
  restToday: number
  /** Pessoas com sequência conhecida no escopo. */
  total: number
  /**
   * Dias seguidos do time (D13). Numa empresa é o valor da API; no grupo é o
   * MENOR entre as empresas que têm gente ativa: a chama do grupo é tão forte
   * quanto a da empresa mais fraca.
   */
  teamStreak: number
  /** Sequência do time por empresa, só no grupo com duas ou mais empresas ativas. */
  byCompany: { name: string; teamStreak: number }[]
  /** Top 3 da semana por pontos (só quem somou algum). */
  top: TeamStreakLeader[]
}

/** Valor do eixo do ranking para uma linha (0 = sem pontuação naquele eixo). */
export function teamScore(row: Pick<TeamRow, 'totalSec' | 'streak'>, mode: TeamSort): number {
  if (mode === 'streak') return row.streak?.current ?? 0
  if (mode === 'points') return row.streak?.pointsWeek ?? 0
  return row.totalSec
}

/**
 * Ordem do ranking em cada eixo. Sequência desempata por pontos e pontos por
 * sequência (a mesma ordem que a API usa no /streak/team); o nome fecha o
 * empate para a lista não "pular" entre refetches.
 */
function compareRows(a: TeamRow, b: TeamRow, mode: TeamSort): number {
  const byScore = teamScore(b, mode) - teamScore(a, mode)
  if (byScore !== 0) return byScore
  if (mode === 'streak') {
    const byPoints = (b.streak?.pointsWeek ?? 0) - (a.streak?.pointsWeek ?? 0)
    if (byPoints !== 0) return byPoints
  } else if (mode === 'points') {
    const byDays = (b.streak?.current ?? 0) - (a.streak?.current ?? 0)
    if (byDays !== 0) return byDays
  }
  return a.userName.localeCompare(b.userName)
}

/** Erro HTTP com response (axios) sem depender do tipo do axios aqui. */
function statusOf(err: unknown): number | undefined {
  const maybe = err as { response?: { status?: number } } | null
  return maybe?.response?.status
}

/** Sequência: mesmo fôlego do `useStreak` (o socket cobre o resto). */
const STREAK_STALE_MS = 60 * 1000
const STREAK_POLL_MS = 5 * 60 * 1000

/**
 * Sem a rota no servidor (404) ou negada (403), perguntar de novo a cada
 * 5 min não muda nada: para o polling e deixa o foco na janela descobrir
 * quando a API for atualizada.
 */
function pollStreakUnlessUnavailable(query: { state: { error: unknown } }): number | false {
  const code = statusOf(query.state.error)
  return code === 403 || code === 404 ? false : STREAK_POLL_MS
}

/**
 * Erro 4xx não melhora com insistência: 403 é backend antigo (visão restrita a
 * ADMIN) e 404 é rota que ainda não existe lá. Sem esta guarda o Vue Query
 * reagendava a chamada três vezes com backoff e a tela ficava presa no
 * esqueleto por dezenas de segundos em vez de explicar o que houve.
 */
function retryUnlessClientError(failureCount: number, error: unknown): boolean {
  const status = statusOf(error)
  if (status && status >= 400 && status < 500) return false
  return failureCount < 2
}

/** Semanas do heatmap de constância (o mesmo valor usado no Meu tempo). */
export const HEATMAP_WEEKS = 26

/**
 * Intervalo do heatmap, estável dentro do mesmo dia: é o que torna a chave de
 * cache reaproveitável entre montagens (e entre o Meu tempo e a Equipe).
 */
export function constancyWindow(): { from: string; to: string } {
  const to = new Date()
  to.setHours(23, 59, 59, 999)
  const from = new Date(to)
  from.setDate(from.getDate() - HEATMAP_WEEKS * 7)
  from.setHours(0, 0, 0, 0)
  return { from: from.toISOString(), to: to.toISOString() }
}


/**
 * T5 (spec time-tracking-v2) — dados da aba Equipe.
 *
 * Duas mudanças de escopo em jul/2026:
 * 1. deixou de ser exclusivo de ADMIN (virou o ranking, aberto a qualquer
 *    membro; o servidor segue exigindo membership em cada empresa);
 * 2. passou a somar VÁRIAS empresas. Na prática as empresas cadastradas são
 *    filiais do mesmo grupo e as pessoas trabalham em mais de uma, então
 *    ranquear uma empresa por vez partia a mesma equipe em placares
 *    separados. O escopo padrão é o grupo inteiro; dá para focar numa
 *    empresa pelo seletor.
 *
 * Cada empresa do escopo é uma chamada (o backend agrega por empresa); a soma
 * por pessoa, tarefa e dia é feita aqui.
 *
 * Recebe a instância inteira do `useTimePeriod` (e não só o range) porque o
 * gráfico de ritmo precisa do modo e do mês exibido para decidir a
 * granularidade das colunas. O range pode ser PARCIAL: no período "Tudo" não há
 * `from` nem `to`, e a API trata ausência como "sem filtro".
 *
 * `sortBy` escolhe o eixo do ranking (set/2026, sequência diária do Nevo):
 * horas deixou de ser o único jeito de aparecer no topo, porque escondia quem
 * mantém o hábito todo dia com menos horas no total.
 */
export function useTeamTime(
  period: TimePeriodApi,
  scope: Ref<TeamScope>,
  sortBy: Ref<TeamSort> = ref<TeamSort>('hours'),
) {
  const { range, pulseRange, staleTime } = period
  const workspace = useWorkspaceStore()
  const queryClient = useQueryClient()
  const { me } = useCurrentUser()

  /** Empresas do usuário; cai para a ativa enquanto o workspace não carregou. */
  const companies = computed<{ id: string; name: string }[]>(() => {
    const list = workspace.companies
    if (list.length) return list.map((c) => ({ id: c.id, name: c.name }))
    const active = workspace.activeCompanyId
    return active ? [{ id: active, name: 'Empresa' }] : []
  })

  const targets = computed(() =>
    scope.value === 'group' ? companies.value : companies.value.filter((c) => c.id === scope.value),
  )
  const targetIds = computed(() => targets.value.map((c) => c.id))
  const nameOfCompany = computed(() => new Map(companies.value.map((c) => [c.id, c.name])))

  const memberQueries = useQueries({
    queries: computed(() =>
      targetIds.value.map((id) => ({
        queryKey: ['time', 'team-members', id] as const,
        queryFn: async (): Promise<Member[]> => {
          const raw = await companiesServices.getCompanyMembers(id)
          const list: RawMember[] = Array.isArray(raw) ? raw : (raw?.data ?? [])
          return list.map((m) => ({
            userId: m.user?.id ?? m.userId ?? '',
            userName: m.user?.name ?? 'Sem nome',
          }))
        },
        staleTime: 1000 * 60,
        retry: retryUnlessClientError,
      })),
    ),
  })

  const liveQueries = useQueries({
    queries: computed(() =>
      targetIds.value.map((id) => ({
        queryKey: ['time', 'company-live', id] as const,
        queryFn: () => timeService.companyLive(id),
        staleTime: 1000 * 5,
        retry: retryUnlessClientError,
      })),
    ),
  })

  const reportQueries = useQueries({
    queries: computed(() =>
      targetIds.value.map((id) => ({
        queryKey: ['time', 'company-report', id, range.value] as const,
        queryFn: () =>
          timeService.companyReport(
            { ...range.value, tzOffset: new Date().getTimezoneOffset() },
            id,
          ),
        staleTime: staleTime.value,
        retry: retryUnlessClientError,
      })),
    ),
  })

  // Ritmo: fora do modo "Hoje" o range é o mesmo do período, então a chave
  // coincide com a do report acima e o Vue Query serve do cache, sem request
  // extra. Só o modo "Hoje" gera de fato uma segunda chamada (7 dias).
  const pulseQueries = useQueries({
    queries: computed(() =>
      targetIds.value.map((id) => ({
        queryKey: ['time', 'company-report', id, pulseRange.value] as const,
        queryFn: () =>
          timeService.companyReport(
            { ...pulseRange.value, tzOffset: new Date().getTimezoneOffset() },
            id,
          ),
        staleTime: staleTime.value,
        retry: retryUnlessClientError,
      })),
    ),
  })

  /**
   * Constância (heatmap): janela FIXA de 26 semanas, independente do período
   * escolhido. Regularidade só se enxerga em janela longa — com "Hoje"
   * selecionado o mapa teria uma coluna e não diria nada. Cache mais longo:
   * histórico fechado praticamente não muda.
   */
  // A janela é ancorada no DIA, não no instante: com `toISOString()` cheio, a
  // queryKey mudava a cada montagem (milissegundo diferente) e o cache de 5 min
  // nunca acertava — toda ida à aba refazia o relatório de 26 semanas de todas
  // as empresas.
  const constancyRange = computed(() => constancyWindow())

  const constancyQueries = useQueries({
    queries: computed(() =>
      targetIds.value.map((id) => ({
        queryKey: ['time', 'company-report', id, constancyRange.value] as const,
        queryFn: () =>
          timeService.companyReport(
            { ...constancyRange.value, tzOffset: new Date().getTimezoneOffset() },
            id,
          ),
        staleTime: 1000 * 60 * 5,
        retry: retryUnlessClientError,
      })),
    ),
  })

  /**
   * Sequência diária (spec sequencia-diaria-nevo, T9): uma chamada por empresa
   * do escopo, com a MESMA chave do `useStreakTeam` (`streakKeys.team`). Assim
   * o painel da home e esta aba dividem o cache, e o sync por socket (que
   * invalida o prefixo `['streak']`) atualiza as duas de uma vez.
   *
   * Fica FORA de isLoading/isError/isForbidden de propósito: é rota nova, que
   * pode ainda não existir no servidor (404) ou negar (403), e o `isForbidden`
   * trata esses códigos como "servidor antigo" e troca a tela inteira por um
   * aviso. Sem sequência o ranking de horas segue igual; só a chama some.
   */
  const streakQueries = useQueries({
    queries: computed(() =>
      targetIds.value.map((id) => ({
        queryKey: streakKeys.team(id),
        queryFn: () => streakService.team(id),
        staleTime: STREAK_STALE_MS,
        refetchInterval: pollStreakUnlessUnavailable,
        retry: retryUnlessClientError,
      })),
    ),
  })

  const reports = computed(() =>
    reportQueries.value
      .map((q, i) => ({ companyId: targetIds.value[i], data: q.data as CompanyReport | undefined }))
      .filter((r): r is { companyId: string; data: CompanyReport } => !!r.data),
  )

  // A minha linha vem do `/me`, sem o cache de 30 s da equipe no servidor (ver
  // `withMyStreak`): o card do rail e a lista batem com o chip na hora.
  const { streak: myStreak } = useStreak()

  const streakTeams = computed(() =>
    streakQueries.value
      .map((q, i) => {
        const data = q.data as StreakTeam | undefined
        return { companyId: targetIds.value[i], data: data ? withMyStreak(data, myStreak.value) : undefined }
      })
      .filter((t): t is { companyId: string; data: StreakTeam } => !!t.data && !!t.companyId),
  )

  /** Alguma empresa do escopo respondeu a sequência (a rota existe e liberou). */
  const streakAvailable = computed(() => streakTeams.value.length > 0)

  /**
   * Membros com sequência, sem repetir quem está em várias empresas. A
   * sequência é global (D6), então qualquer empresa serve: fica a primeira.
   */
  const streakMembers = computed(() => {
    const map = new Map<string, StreakTeamMember>()
    for (const t of streakTeams.value) {
      for (const m of t.data.members) {
        if (m.user.id && !map.has(m.user.id)) map.set(m.user.id, m)
      }
    }
    return map
  })

  const streakByUser = computed(() => {
    const map = new Map<string, TeamRowStreak>()
    for (const [userId, m] of streakMembers.value) {
      map.set(userId, {
        current: m.current,
        best: m.best,
        securedToday: m.securedToday,
        todayIsRest: m.todayIsRest,
        tierKey: m.tier.key,
        tierLabel: m.tier.label,
        week: m.week,
        pointsWeek: m.points.week,
      })
    }
    return map
  })

  /** Sem sequência no servidor o ranking volta para horas (e o seletor some). */
  const sortMode = computed<TeamSort>(() => (streakAvailable.value ? sortBy.value : 'hours'))

  // ─── Estado ao vivo: semente das queries + eventos de socket ────────────────
  const runningByUser = ref<Record<string, TeamLiveEntry>>({})

  watch(
    () => liveQueries.value.map((q) => q.data as CompanyLive | undefined),
    (list) => {
      const map: Record<string, TeamLiveEntry> = {}
      for (const data of list) {
        for (const e of data?.running ?? []) map[e.userId] = e
      }
      runningByUser.value = map
    },
    { immediate: true, deep: true },
  )

  /**
   * O socket entrega eventos de TODAS as empresas do usuário. Focado numa
   * empresa, só entram os timers dela (ou os gerais, sem vínculo) — a mesma
   * regra que o servidor aplica no `company-live`.
   */
  function belongsToScope(entry: TeamLiveEntry): boolean {
    if (scope.value === 'group') return true
    return entry.companyId === scope.value || entry.companyId === null
  }

  // Cronômetro vivo compartilhado: só tica enquanto há alguém rodando.
  const now = ref(Date.now())
  let intervalId: number | null = null
  let unbindVisibility: (() => void) | null = null
  function ensureTicker() {
    if (intervalId === null) {
      intervalId = window.setInterval(() => (now.value = Date.now()), 1000)
    }
    // Aba oculta congela o interval; ao voltar, recalcula na hora (senão os
    // cronômetros da equipe aparecem parados no valor de minutos atrás).
    if (!unbindVisibility) {
      unbindVisibility = onTabVisible(() => (now.value = Date.now()))
    }
  }
  function stopTicker() {
    if (intervalId !== null) {
      window.clearInterval(intervalId)
      intervalId = null
    }
    unbindVisibility?.()
    unbindVisibility = null
  }
  watch(
    () => Object.keys(runningByUser.value).length,
    (n) => (n > 0 ? ensureTicker() : stopTicker()),
    { immediate: true },
  )

  let unsub: (() => void) | null = null
  onMounted(() => {
    unsub = realtimeService.connect({
      teamTimeStarted: (e) => {
        if (!belongsToScope(e)) return
        runningByUser.value = { ...runningByUser.value, [e.userId]: e }
      },
      teamTimeStopped: (p) => {
        const next = { ...runningByUser.value }
        delete next[p.userId]
        runningByUser.value = next
        // O tempo que o colega acabou de fechar entra no total dele: sem isto o
        // ranking só subia no próximo foco da janela. O evento não traz a
        // empresa, então vale para os relatórios montados (só os ativos buscam).
        void queryClient.invalidateQueries({ queryKey: ['time', 'company-report'], refetchType: 'active' })
      },
      // Reconexão: NADA aqui. O `startRealtimeQuerySync` (main.ts) já refaz
      // toda consulta ativa no `reconnect`, o `company-live` incluso; refazer
      // de novo aqui era a segunda chamada por empresa (spec 08, M7).
    }) as (() => void) | null
  })
  onUnmounted(() => {
    unsub?.()
    stopTicker()
  })

  // ─── Agregações do escopo ───────────────────────────────────────────────────
  const teamTotalSec = computed(() =>
    reports.value.reduce((acc, r) => acc + (r.data.totalSec ?? 0), 0),
  )

  const billableSec = computed(() =>
    reports.value.reduce((acc, r) => acc + (r.data.billableSec ?? 0), 0),
  )

  const billablePct = computed(() =>
    teamTotalSec.value ? Math.round((billableSec.value / teamTotalSec.value) * 100) : 0,
  )

  /** Tempo por pessoa somando as empresas do escopo (+ em quais ela apareceu). */
  const perUser = computed(() => {
    const map = new Map<string, { name: string; totalSec: number; companies: Set<string> }>()
    for (const r of reports.value) {
      const companyName = nameOfCompany.value.get(r.companyId) ?? 'Empresa'
      for (const u of r.data.byUser ?? []) {
        const entry = map.get(u.userId) ?? { name: u.name, totalSec: 0, companies: new Set<string>() }
        entry.totalSec += u.totalSec
        if (u.totalSec > 0) entry.companies.add(companyName)
        map.set(u.userId, entry)
      }
    }
    return map
  })

  const rows = computed<TeamRow[]>(() => {
    void now.value // dependência do ticker para o cronômetro vivo

    // Roster de todas as empresas do escopo, sem repetir quem está em várias.
    const roster = new Map<string, Member>()
    for (const q of memberQueries.value) {
      for (const m of (q.data as Member[] | undefined) ?? []) {
        if (m.userId && !roster.has(m.userId)) roster.set(m.userId, m)
      }
    }
    // Sem roster (ainda carregando ou negado), o próprio relatório serve de lista.
    if (roster.size === 0) {
      for (const [userId, u] of perUser.value) roster.set(userId, { userId, userName: u.name })
    }
    // Quem está rodando mas não veio no roster (borda) também aparece.
    for (const [userId, e] of Object.entries(runningByUser.value)) {
      if (!roster.has(userId)) roster.set(userId, { userId, userName: e.userName })
    }

    const total = teamTotalSec.value
    const myId = me.value?.id
    const mode = sortMode.value

    return [...roster.values()]
      .map(
        (m): TeamRow => {
          const running = runningByUser.value[m.userId] ?? null
          const agg = perUser.value.get(m.userId)
          const totalSec = agg?.totalSec ?? 0
          return {
            userId: m.userId,
            userName: agg?.name ?? m.userName,
            rank: 0,
            running,
            elapsedSec: running ? elapsedSince(running.startedAt) : 0,
            totalSec,
            pct: total > 0 ? Math.round((totalSec / total) * 100) : 0,
            companies: agg ? [...agg.companies] : [],
            isMe: !!myId && m.userId === myId,
            streak: streakByUser.value.get(m.userId),
          }
        },
      )
      // Ranking pelo eixo escolhido. Em horas continua placar puro do período:
      // quem está rodando agora não "fura a fila" (não é fila de atividade).
      .sort((a, b) => compareRows(a, b, mode))
      .map((r, i) => ({ ...r, rank: i + 1 }))
  })

  /** Top 3 com pontuação > 0 no eixo atual (o pódio some quando ninguém pontuou). */
  const podium = computed(() =>
    rows.value.filter((r) => teamScore(r, sortMode.value) > 0).slice(0, 3),
  )

  /**
   * Resumo do card "Sequências do time". Conta PESSOAS, não vínculos: quem
   * está em duas empresas do grupo aparece uma vez só.
   */
  const streakSummary = computed<TeamStreakSummary | null>(() => {
    if (!streakAvailable.value) return null
    const people = [...streakMembers.value.values()]

    const withActive = streakTeams.value.filter((t) => t.data.summary.active > 0)
    const teamStreak = withActive.length
      ? Math.min(...withActive.map((t) => t.data.summary.teamStreak))
      : 0
    // O detalhe por empresa só explica o número quando há mais de uma no jogo.
    const byCompany =
      withActive.length > 1
        ? withActive
            .map((t) => ({
              name: nameOfCompany.value.get(t.companyId) ?? 'Empresa',
              teamStreak: t.data.summary.teamStreak,
            }))
            .sort((a, b) => b.teamStreak - a.teamStreak || a.name.localeCompare(b.name))
        : []

    const top = people
      .filter((m) => m.points.week > 0)
      .sort(
        (a, b) =>
          b.points.week - a.points.week ||
          b.current - a.current ||
          a.user.name.localeCompare(b.user.name),
      )
      .slice(0, 3)
      .map((m) => ({
        userId: m.user.id,
        userName: m.user.name,
        isMe: m.isMe,
        current: m.current,
        securedToday: m.securedToday,
        todayIsRest: m.todayIsRest,
        pointsWeek: m.points.week,
      }))

    return {
      securedToday: people.filter((m) => m.securedToday).length,
      restToday: people.filter((m) => m.todayIsRest && !m.securedToday).length,
      total: people.length,
      teamStreak,
      byCompany,
      top,
    }
  })

  const myRow = computed(() => rows.value.find((r) => r.isMe) ?? null)

  const activeCount = computed(() => Object.keys(runningByUser.value).length)

  /** Pessoas com tempo registrado no período (base honesta da média por pessoa). */
  const contributorCount = computed(() => rows.value.filter((r) => r.totalSec > 0).length)

  const avgPerPersonSec = computed(() =>
    contributorCount.value ? Math.round(teamTotalSec.value / contributorCount.value) : 0,
  )

  /** Onde o escopo gastou o tempo (top 5 tarefas, somando empresas). */
  const byActivity = computed(() => {
    const map = new Map<string, number>()
    for (const r of reports.value) {
      for (const a of r.data.byActivity ?? []) {
        map.set(a.title, (map.get(a.title) ?? 0) + a.totalSec)
      }
    }
    const total = teamTotalSec.value || 1
    return [...map.entries()]
      .map(([title, sec]) => ({ title, sec, pct: Math.round((sec / total) * 100) }))
      .sort((a, b) => b.sec - a.sec)
      .slice(0, 5)
  })

  /** Quanto cada empresa do grupo contribuiu no período. */
  const byCompany = computed(() => {
    const total = teamTotalSec.value || 1
    return reports.value
      .map((r) => ({
        name: nameOfCompany.value.get(r.companyId) ?? 'Empresa',
        sec: r.data.totalSec ?? 0,
        pct: Math.round(((r.data.totalSec ?? 0) / total) * 100),
      }))
      .filter((c) => c.sec > 0)
      .sort((a, b) => b.sec - a.sec)
  })

  /** Ritmo do período (dias no mês, meses em "Tudo"), somando as empresas do escopo. */
  const pulse = computed<PulseBar[]>(() => {
    const byKey = new Map<string, number>()
    for (const q of pulseQueries.value) {
      for (const d of (q.data as CompanyReport | undefined)?.byDay ?? []) {
        const key = d.day.slice(0, 10)
        byKey.set(key, (byKey.get(key) ?? 0) + d.totalSec)
      }
    }
    return buildPulseBars(period.kind.value, period.anchor.value, byKey)
  })

  const pulseMax = computed(() => Math.max(1, ...pulse.value.map((d) => d.sec)))

  /** Constância do escopo inteiro: segundos por dia nas últimas 26 semanas. */
  const constancyByDay = computed<Map<string, number>>(() => {
    const map = new Map<string, number>()
    for (const q of constancyQueries.value) {
      for (const d of (q.data as CompanyReport | undefined)?.byDay ?? []) {
        const key = d.day.slice(0, 10)
        map.set(key, (map.get(key) ?? 0) + d.totalSec)
      }
    }
    return map
  })

  /**
   * Constância por pessoa, para a faixa no ranking. Vem de `byUserDay`, campo
   * criado para isto: o `byUser` só tem o total, e sem o recorte por dia não dá
   * para desenhar regularidade.
   */
  const constancyByUser = computed<Map<string, Map<string, number>>>(() => {
    const map = new Map<string, Map<string, number>>()
    for (const q of constancyQueries.value) {
      for (const d of (q.data as CompanyReport | undefined)?.byUserDay ?? []) {
        const key = d.day.slice(0, 10)
        const perDay = map.get(d.userId) ?? new Map<string, number>()
        perDay.set(key, (perDay.get(key) ?? 0) + d.totalSec)
        map.set(d.userId, perDay)
      }
    }
    return map
  })

  /** Acima de 12 colunas o gráfico precisa do modo denso do MiniBars. */
  const pulseDense = computed(() => pulse.value.length > 12)

  /**
   * Backend anterior à abertura da visão de equipe (deploy pendente): responde
   * 403 (ou 404 no /company-live que ainda não existe lá) para quem não é ADMIN.
   * Basta uma empresa do escopo negar para o placar ficar incompleto, então o
   * aviso aparece já no primeiro 403.
   */
  const isForbidden = computed(() =>
    [...liveQueries.value, ...reportQueries.value, ...constancyQueries.value].some((q) => {
      const code = statusOf(q.error)
      return code === 403 || code === 404
    }),
  )

  // A constância (26 semanas, a consulta mais pesada) fica de fora, como a
  // sequência: se só ela falha, some o mapa de calor e o ranking continua.
  const isError = computed(
    () =>
      !isForbidden.value &&
      [...liveQueries.value, ...reportQueries.value].some((q) => q.isError),
  )

  // Falhou é falhou: sem esta guarda, uma query que segue "pending" depois do
  // erro mantinha o esqueleto na tela para sempre, escondendo o aviso.
  const isLoading = computed(
    () =>
      !isForbidden.value &&
      !isError.value &&
      (targetIds.value.length === 0 ||
        [...memberQueries.value, ...liveQueries.value, ...reportQueries.value].some(
          (q) => q.isLoading,
        )),
  )

  function refetch() {
    ;[
      ...memberQueries.value,
      ...liveQueries.value,
      ...reportQueries.value,
      ...pulseQueries.value,
      // Sem esta linha, "tentar de novo" deixava os heatmaps quebrados para sempre.
      ...constancyQueries.value,
      ...streakQueries.value,
    ].forEach((q) => void q.refetch())
  }

  return {
    companies,
    rows,
    podium,
    myRow,
    sortMode,
    streakAvailable,
    streakSummary,
    activeCount,
    contributorCount,
    teamTotalSec,
    avgPerPersonSec,
    billableSec,
    billablePct,
    byActivity,
    byCompany,
    pulse,
    pulseMax,
    pulseDense,
    constancyByDay,
    constancyByUser,
    isLoading,
    isError,
    isForbidden,
    refetch,
  }
}
