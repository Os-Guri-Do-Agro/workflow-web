/**
 * "Hoje" (spec docs/specs/2026/q4/q4-3/central/05-hoje.md): monta as seções da
 * casa a partir do `GET /user/today`, em ordem de urgência. Lógica pura, sem
 * Vue, para conferir à mão e testar em Node (`scripts/harness/hoje-model.test.mjs`).
 *
 * Ordem das seções (a primeira que se aplica a cada item):
 *  1. Agora: reunião acontecendo ou que começa em até 15 min (com "Entrar");
 *  2. Atrasadas: tarefas com prazo antes de hoje;
 *  3. Vence hoje: tarefas com prazo hoje;
 *  4. Conversa: menção ainda não vista e resposta nova nas tarefas da pessoa;
 *  5. Para aprovar: peças da ala esperando a pessoa;
 *  6. Financeiro: conta vencida, nota devolvida ou atrasada, conta de hoje,
 *     nota para conferir, a nota do mês que ainda não venceu;
 *  7. Agenda de hoje: o resto das reuniões e eventos do dia (as que já
 *     passaram ficam recolhidas; dia inteiro aparece sem hora);
 *  8. Em andamento, e depois a fila (em teste, próximos 7 dias, depois).
 *
 * "Tudo em dia" só quando 1 a 7 estão vazias E nenhuma fonte falhou: dizer
 * "nada pendente" com a ala fora do ar seria mentir.
 */
import type {
  TodayApproval,
  TodayConversation,
  TodayMeeting,
  TodayMyNote,
  TodayNoteReview,
  TodayPayable,
  TodayResponse,
  TodaySource,
  TodayTask,
} from '@/service/today/today-service'

/** Reunião entra em "Agora" quando faltam até 15 minutos. */
export const SOON_MS = 15 * 60_000
/** Evento sem fim conta como de 30 minutos. */
const DEFAULT_LENGTH_MS = 30 * 60_000
/** Evento com mais que isso (oficina, plantão) não vira "Agora": seria o dia todo. */
const LONG_MS = 4 * 3600_000
const DAY_MS = 86_400_000

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

export const SOURCE_LABEL: Record<TodaySource, string> = {
  tasks: 'tarefas',
  conversations: 'conversa',
  approvals: 'aprovações da ala',
  finance: 'financeiro',
  meetings: 'agenda',
  timer: 'cronômetro',
}

// ── Tarefas (para a mudança otimista) ───────────────────────────────────────

/** O mesmo grupo da API (`taskBucket` em today-rules.ts), para a tela mudar antes da resposta. */
export function bucketFor(status: string, dueInDays: number | null): TodayTask['bucket'] {
  if (dueInDays !== null && dueInDays < 0) return 'overdue'
  if (dueInDays === 0) return 'today'
  const s = status === 'TESTING' ? 'IN_TESTING' : status
  if (s === 'IN_PROGRESS') return 'doing'
  if (s === 'IN_TESTING') return 'testing'
  if (dueInDays !== null && dueInDays <= 7) return 'soon'
  return 'later'
}

// ── Financeiro numa lista só ────────────────────────────────────────────────

export type FinanceItem =
  | { kind: 'payable'; key: string; rank: number; payable: TodayPayable }
  | { kind: 'review'; key: string; rank: number; note: TodayNoteReview }
  | { kind: 'mine'; key: string; rank: number; mine: TodayMyNote }

function financeItems(data: TodayResponse): FinanceItem[] {
  const f = data.finance
  if (!f) return []
  const out: FinanceItem[] = []
  for (const p of f.payables?.items ?? []) {
    out.push({ kind: 'payable', key: `payable:${p.id}`, rank: p.lateDays > 0 ? 0 : 2, payable: p })
  }
  for (const m of f.myNotes) {
    const late = m.kind === 'REJECTED' || (m.dueInDays !== null && m.dueInDays < 0)
    out.push({ kind: 'mine', key: `mine:${m.kind}:${m.noteId ?? `${m.companyId}:${m.competence}`}`, rank: late ? 1 : 4, mine: m })
  }
  for (const n of f.notesToReview?.items ?? []) {
    out.push({ kind: 'review', key: `review:${n.id}`, rank: 3, note: n })
  }
  // `sort` é estável: dentro do mesmo peso fica a ordem da API.
  return out.sort((a, b) => a.rank - b.rank)
}

// ── Agenda ──────────────────────────────────────────────────────────────────

const JOINABLE = new Set(['MEETING', 'BOOKING', 'RETROSPECTIVE', 'SPRINT'])

export function meetingEnd(m: TodayMeeting): number {
  const start = Date.parse(m.startAt)
  const end = m.endAt ? Date.parse(m.endAt) : Number.NaN
  return Number.isFinite(end) && end > start ? end : start + DEFAULT_LENGTH_MS
}

export function isLive(m: TodayMeeting, now: number): boolean {
  return Date.parse(m.startAt) <= now && now < meetingEnd(m)
}

export function isPast(m: TodayMeeting, now: number): boolean {
  // Dia inteiro vale o dia inteiro (a API só manda nos dias que ele cobre).
  if (m.allDay) return false
  return meetingEnd(m) <= now
}

/** Reunião (ou evento com sala) que já começou ou começa em até 15 min. */
export function isNow(m: TodayMeeting, now: number): boolean {
  if (m.allDay || meetingEnd(m) - Date.parse(m.startAt) > LONG_MS) return false
  if (!JOINABLE.has(m.type) && !m.meetLink) return false
  const start = Date.parse(m.startAt)
  return !isPast(m, now) && start - now <= SOON_MS
}

// ── A tela ──────────────────────────────────────────────────────────────────

export interface TodayView {
  nowMeetings: TodayMeeting[]
  conversations: TodayConversation[]
  conversationsTotal: number
  overdue: TodayTask[]
  dueToday: TodayTask[]
  approvals: TodayApproval[]
  approvalsTotal: number
  finance: FinanceItem[]
  financeTotal: number
  agenda: TodayMeeting[]
  agendaPast: TodayMeeting[]
  /** Chave da próxima reunião do dia (destaque "Próxima"). */
  nextKey: string | null
  doing: TodayTask[]
  testing: TodayTask[]
  soon: TodayTask[]
  later: TodayTask[]
  /** Itens que pedem a pessoa hoje (1 a 6, sem a agenda que já passou). */
  attention: number
  /** Nada pendente hoje e todas as fontes responderam. */
  clean: boolean
  /** Nada pendente no que carregou, mas alguma fonte falhou. */
  cleanButPartial: boolean
  tomorrow: { tasks: TodayTask[]; meetings: TodayMeeting[] }
  /** Nunca teve tarefa nem ligou o cronômetro: o dia 1 da pessoa. */
  newcomer: boolean
}

/**
 * `hidden`: ids de comentários que a pessoa deu por vistos: as respostas
 * vistas neste aparelho (resposta não tem aviso no sino para guardar o
 * "visto") e as menções cujo "visto" ainda está na janela do "Desfazer" (o
 * aviso do sino só é lido quando ela fecha).
 */
export function buildToday(data: TodayResponse, now: number, hidden: ReadonlySet<string> = new Set()): TodayView {
  const tasks = data.tasks?.items ?? []
  const by = (bucket: TodayTask['bucket']) => tasks.filter((t) => t.bucket === bucket)

  const todayMeetings = data.meetings?.today ?? []
  const nowMeetings = todayMeetings.filter((m) => isNow(m, now))
  const nowKeys = new Set(nowMeetings.map((m) => m.key))
  const rest = todayMeetings.filter((m) => !nowKeys.has(m.key))
  const agenda = rest.filter((m) => !isPast(m, now))
  const agendaPast = rest.filter((m) => isPast(m, now))

  const finance = financeItems(data)
  const f = data.finance
  const financeTotal =
    (f?.payables?.total ?? 0) + (f?.notesToReview?.total ?? 0) + (f?.myNotes.length ?? 0)

  const allConversations = data.conversations?.items ?? []
  const conversations = allConversations.filter((c) => !c.commentIds.every((id) => hidden.has(id)))
  const conversationsTotal = Math.max(
    conversations.length,
    (data.conversations?.total ?? 0) - (allConversations.length - conversations.length),
  )

  const overdue = by('overdue')
  const dueToday = by('today')
  const approvals = data.approvals?.items ?? []
  const approvalsTotal = data.approvals?.total ?? 0

  // Dia inteiro (férias, feriado) informa, não pede nada.
  const timed = agenda.filter((m) => !m.allDay)
  const attention =
    nowMeetings.length +
    overdue.length +
    dueToday.length +
    conversationsTotal +
    approvalsTotal +
    financeTotal +
    timed.length
  const nothing = attention === 0
  const partial = data.errors.length > 0

  return {
    nowMeetings,
    conversations,
    conversationsTotal,
    overdue,
    dueToday,
    approvals,
    approvalsTotal,
    finance,
    financeTotal,
    agenda,
    agendaPast,
    nextKey: timed[0]?.key ?? null,
    doing: by('doing'),
    testing: by('testing'),
    soon: by('soon'),
    later: by('later'),
    attention,
    clean: nothing && !partial,
    cleanButPartial: nothing && partial,
    tomorrow: {
      tasks: tasks.filter((t) => t.dueInDays === 1),
      meetings: data.meetings?.tomorrow ?? [],
    },
    newcomer:
      !partial &&
      !!data.tasks &&
      !data.tasks.ever &&
      !data.timer?.last &&
      (data.timer?.todaySec ?? 0) === 0 &&
      attention === 0,
  }
}

// ── Rótulos ─────────────────────────────────────────────────────────────────

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Prazo de tarefa ou conta em relação a hoje: "venceu ontem", "vence em 3 dias". */
export function dueLabel(dueInDays: number | null, dueDay: string | null): string {
  if (dueInDays === null) return ''
  if (dueInDays === -1) return 'venceu ontem'
  if (dueInDays < -1) return `venceu há ${-dueInDays} dias`
  if (dueInDays === 0) return 'vence hoje'
  if (dueInDays === 1) return 'vence amanhã'
  if (dueInDays <= 7) return `vence em ${dueInDays} dias`
  return dueDay ? `vence ${shortDay(dueDay)}` : ''
}

/** '2026-12-18' → '18 dez'. */
export function shortDay(day: string): string {
  const [, m, d] = day.split('-').map(Number)
  return `${d} ${MONTHS_SHORT[(m ?? 1) - 1]}`
}

/** '2026-11' → 'novembro' (com o ano quando não é o ano de `today`). */
export function monthName(competence: string, today: string): string {
  const [y, m] = competence.split('-')
  const name = MONTHS[Number(m) - 1] ?? competence
  return y === today.slice(0, 4) ? name : `${name} de ${y}`
}

/** Hora local 'HH:MM'. */
export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function timeRange(m: TodayMeeting): string {
  if (!m.endAt) return clock(m.startAt)
  return `${clock(m.startAt)} a ${clock(m.endAt)}`
}

/** Quando a reunião é, do ponto de vista de agora: "agora", "começa em 10 min", "em 2 h". */
export function meetingWhen(m: TodayMeeting, now: number): string {
  const start = Date.parse(m.startAt)
  if (isPast(m, now)) return 'já passou'
  if (start <= now) return `agora, até ${clock(new Date(meetingEnd(m)).toISOString())}`
  const min = Math.max(1, Math.round((start - now) / 60_000))
  if (min < 60) return `começa em ${min} min`
  const h = Math.floor(min / 60)
  const rest = min - h * 60
  if (h < 6 && rest >= 15 && rest < 45) return `em ${h} h ${rest} min`
  return `em ${rest >= 45 ? h + 1 : h} h`
}

/** "chegou hoje", "chegou ontem", "chegou há 3 dias", em dias do calendário de São Paulo. */
export function sinceLabel(iso: string, today: string, verb = 'chegou'): string {
  const days = daysBetween(spDayKey(iso), today)
  if (days <= 0) return `${verb} hoje`
  if (days === 1) return `${verb} ontem`
  return `${verb} há ${days} dias`
}

/** "agora", "há 5 min", "há 2 h", "ontem", "há 3 dias" (conversa). */
export function agoLabel(iso: string, now: number, today: string): string {
  const min = Math.floor((now - Date.parse(iso)) / 60_000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const days = daysBetween(spDayKey(iso), today)
  if (days <= 0) return `há ${Math.floor(min / 60)} h`
  if (days === 1) return 'ontem'
  return `há ${days} dias`
}

export interface PostponeOption {
  key: 'tomorrow' | 'monday' | 'week'
  label: string
  /** 'YYYY-MM-DD'. */
  date: string
}

/** Adiar a partir do dia de São Paulo da resposta: amanhã, a próxima segunda (nunca hoje) e daqui a 7 dias. */
export function postponeFrom(today: string): PostponeOption[] {
  const plus = (n: number) => {
    const [y, m, d] = today.split('-').map(Number)
    return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10)
  }
  const [y, m, d] = today.split('-').map(Number)
  const weekday = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay()
  const untilMonday = (8 - weekday) % 7 || 7
  return [
    { key: 'tomorrow', label: 'Amanhã', date: plus(1) },
    { key: 'monday', label: 'Próxima segunda', date: plus(untilMonday) },
    { key: 'week', label: 'Daqui a uma semana', date: plus(7) },
  ]
}

const SP_DAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

/** Dia civil de São Paulo ('YYYY-MM-DD') de um instante: o mesmo "hoje" da API. */
export function spDayKey(iso: string): string {
  return SP_DAY.format(new Date(iso))
}

export function daysBetween(from: string, to: string): number {
  const [y1, m1, d1] = from.split('-').map(Number)
  const [y2, m2, d2] = to.split('-').map(Number)
  return Math.round((Date.UTC(y2!, m2! - 1, d2!) - Date.UTC(y1!, m1! - 1, d1!)) / DAY_MS)
}

/** Quando a peça vai ao ar: "publica hoje às 10:00", "publica amanhã", "publicação passou". */
export function publishLabel(
  publishAt: string | null,
  today: string,
  now: number,
): { text: string; late: boolean } | null {
  if (!publishAt) return null
  const days = daysBetween(today, spDayKey(publishAt))
  if (Date.parse(publishAt) < now && days <= 0) return { text: 'a data de publicação passou', late: true }
  if (days === 0) return { text: `publica hoje às ${clock(publishAt)}`, late: true }
  if (days === 1) return { text: `publica amanhã às ${clock(publishAt)}`, late: false }
  if (days <= 7) return { text: `publica em ${days} dias`, late: false }
  return { text: `publica ${shortDay(spDayKey(publishAt))}`, late: false }
}

export function money(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** '1 h 20', '35 min', '0 min'. */
export function duration(sec: number): string {
  const min = Math.floor(Math.max(0, sec) / 60)
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const rest = min % 60
  return rest ? `${h} h ${String(rest).padStart(2, '0')}` : `${h} h`
}

/** Frase de amanhã para o "Tudo em dia". */
export function tomorrowSentence(t: TodayView['tomorrow']): string {
  const parts: string[] = []
  if (t.tasks.length) parts.push(`${plural(t.tasks.length, 'tarefa vence', 'tarefas vencem')}`)
  if (t.meetings.length) {
    const first = t.meetings[0]!
    parts.push(`${plural(t.meetings.length, 'compromisso', 'compromissos')}, o primeiro às ${clock(first.startAt)} (${first.title})`)
  }
  if (!parts.length) return 'Amanhã está livre por enquanto.'
  return `Amanhã: ${parts.join(' e ')}.`
}

/** Resumo do cabeçalho: "3 pedem você agora · 2 reuniões hoje". */
export function headerSummary(v: TodayView): string {
  const actionable =
    v.nowMeetings.length + v.overdue.length + v.dueToday.length + v.conversationsTotal + v.approvalsTotal + v.financeTotal
  const parts: string[] = []
  if (actionable) parts.push(`${plural(actionable, 'item pede', 'itens pedem')} você`)
  const meetings = v.nowMeetings.length + v.agenda.filter((m) => !m.allDay).length
  if (meetings) parts.push(plural(meetings, 'compromisso hoje', 'compromissos hoje'))
  return parts.join(' · ')
}
