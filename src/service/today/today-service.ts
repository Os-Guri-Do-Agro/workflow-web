import api from '../api'

/**
 * `GET /user/today` (spec docs/specs/2026/q4/q4-3/central/05-hoje.md): o que
 * precisa da pessoa agora, numa resposta só. Espelho do contrato da API
 * (`workflow-api/src/today/today.types.ts`).
 *
 * Cada fonte que falha volta `null` e o nome dela vem em `errors`; a que não se
 * aplica à pessoa (não aprova na ala, não tem financeiro) volta `null` sem
 * entrar em `errors`.
 */

export type TodaySource = 'tasks' | 'conversations' | 'approvals' | 'finance' | 'meetings' | 'timer'
export type TaskBucket = 'overdue' | 'today' | 'doing' | 'testing' | 'soon' | 'later'

export interface TodayPerson {
  id: string
  name: string
  avatarUrl: string | null
}

export interface TodayTask {
  id: string
  title: string
  status: string
  priority: number
  dueDate: string | null
  dueDay: string | null
  /** Dias de hoje (São Paulo) até o prazo; negativo = atrasada. */
  dueInDays: number | null
  bucket: TaskBucket
  companyId: string
  companyName: string
  monthId: string
}

/** Menção ainda não vista ou resposta nova numa tarefa da pessoa. */
export interface TodayConversation {
  key: string
  kind: 'MENTION' | 'REPLY'
  commentId: string
  /** Aviso do sino da menção: "visto" é marcá-lo como lido. */
  notificationId: string | null
  taskId: string
  taskTitle: string
  companyId: string
  companyName: string
  author: TodayPerson
  excerpt: string
  createdAt: string
  /** Respostas novas na tarefa (a do trecho é a mais recente). */
  count: number
  commentIds: string[]
  link: string
}

export interface TodayApproval {
  id: string
  title: string
  kind: string
  groupId: string
  groupName: string
  brandId: string
  brandName: string
  publishAt: string | null
  dueAt: string | null
  updatedAt: string
  person: TodayPerson | null
  link: string
}

export interface TodayNoteReview {
  id: string
  companyId: string
  companyName: string
  competence: string
  amountCents: number
  sentAt: string
  person: TodayPerson
  link: string
}

export interface TodayPayable {
  id: string
  companyId: string
  companyName: string
  description: string
  counterparty: string | null
  amountCents: number
  dueDay: string
  lateDays: number
  link: string
}

export interface TodayMyNote {
  kind: 'MISSING' | 'REJECTED'
  noteId: string | null
  companyId: string
  companyName: string
  competence: string
  dueDate: string | null
  dueInDays: number | null
  reason: string | null
  link: string
}

export interface TodayFinance {
  notesToReview: { items: TodayNoteReview[]; total: number } | null
  payables: { items: TodayPayable[]; total: number } | null
  myNotes: TodayMyNote[]
}

export interface TodayMeeting {
  key: string
  source: 'booking' | 'event'
  id: string
  title: string
  startAt: string
  endAt: string | null
  /** Dia inteiro (sem hora): não entra em "Agora". */
  allDay: boolean
  day: string
  type: string
  meetLink: string | null
  location: string | null
  locationKind: string | null
  withName: string | null
  companyName: string | null
  link: string
}

export interface TodayTimerTask {
  activityId: string
  title: string
  status: string
  companyId: string
  companyName: string
}

export interface TodayTimer {
  last: TodayTimerTask | null
  todaySec: number
}

export interface TodayResponse {
  now: string
  date: string
  tomorrow: string
  timeZone: string
  /** `ever`: a pessoa já teve alguma tarefa (até concluída). */
  tasks: { items: TodayTask[]; total: number; ever: boolean } | null
  conversations: { items: TodayConversation[]; total: number } | null
  approvals: { items: TodayApproval[]; total: number } | null
  finance: TodayFinance | null
  meetings: { today: TodayMeeting[]; tomorrow: TodayMeeting[] } | null
  timer: TodayTimer | null
  errors: TodaySource[]
}

export const todayKeys = {
  all: ['today'] as const,
}

const todayService = {
  async get(): Promise<TodayResponse> {
    const { data } = await api.get<TodayResponse>('/user/today')
    return { ...data, errors: Array.isArray(data?.errors) ? data.errors : [] }
  },
}

export default todayService
