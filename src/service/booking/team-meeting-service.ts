/**
 * Reunião com o time (spec docs/specs/2026/q4/q4-3/central/06-reuniao-com-o-time.md).
 *
 * Tudo trafega como INSTANTE ISO (UTC); a tela escolhe o fuso (o de quem
 * marca). A API devolve só "livre ou ocupado" de cada colega: nenhum título de
 * compromisso alheio passa por aqui.
 */
import api from '../api'

export type TeamWindow = 'today' | 'week' | 'two_weeks'
export type TeamCalendarState = 'google' | 'none' | 'unavailable'
export type TeamMissReason = 'busy' | 'outside'

export const TEAM_DURATIONS = [15, 30, 45, 60, 90, 120] as const

export interface TeamPerson {
  id: string
  name: string
  googleConnected: boolean
  /** Tem página de agendamento (o horário dela vem de lá). */
  hasHours: boolean
  timezone: string | null
  companies?: string[]
}

export interface TeamPeople {
  me: TeamPerson
  people: TeamPerson[]
}

export interface TeamAvailabilityPerson {
  id: string
  name: string
  isOrganizer: boolean
  calendar: TeamCalendarState
  hours: 'page' | 'default'
  timezone: string
}

export interface TeamSlot {
  start: string
  end: string
  /** Ids de quem fica fora do expediente (só com "só no horário de trabalho" desligado). */
  outside: string[]
}

export interface TeamNearSlot extends TeamSlot {
  missing: string
  reason: TeamMissReason
}

export interface TeamAvailability {
  timezone: string
  durationMin: number
  window: TeamWindow
  workingHoursOnly: boolean
  range: { start: string; end: string }
  people: TeamAvailabilityPerson[]
  best: TeamSlot[]
  slots: TeamSlot[]
  near: TeamNearSlot[]
  generatedAt: string
}

export interface TeamAvailabilityParams {
  people: string[]
  duration: number
  window: TeamWindow
  workingHours: boolean
  timezone: string
}

export interface TeamMeeting {
  id: string
  title: string
  description: string | null
  startAt: string
  endAt: string
  timezone: string
  status: 'confirmed' | 'canceled'
  meetLink: string | null
  /** Criação em dúvida: o Nevo ainda confirma com o Google. */
  pending: boolean
  isOrganizer: boolean
  organizer: { id: string; name: string }
  participants: Array<{ id: string; name: string }>
}

export interface CreateTeamMeetingInput {
  participantIds: string[]
  startAt: string
  durationMin: number
  title: string
  description?: string
  timezone: string
  /** Quem a tela mostrou como ocupado e você aceitou mesmo assim. */
  acceptBusy?: string[]
}

export type ShareChannel = 'link' | 'qr' | 'signature' | 'whatsapp' | 'type_link'

const seg = (value: string) => encodeURIComponent(value)

export const teamMeetingService = {
  async people() {
    const { data } = await api.get<TeamPeople>('/booking/team/people')
    return data
  },

  async availability(params: TeamAvailabilityParams) {
    const { data } = await api.get<TeamAvailability>('/booking/team/availability', {
      params: {
        people: params.people.join(','),
        duration: params.duration,
        window: params.window,
        workingHours: params.workingHours ? 'true' : 'false',
        timezone: params.timezone,
      },
    })
    return data
  },

  async list() {
    const { data } = await api.get<{ items: TeamMeeting[] }>('/booking/team/meetings')
    return data.items
  },

  async create(input: CreateTeamMeetingInput) {
    const { data } = await api.post<TeamMeeting>('/booking/team/meetings', input)
    return data
  },

  async cancel(id: string) {
    const { data } = await api.post<TeamMeeting & { googleRemoved: boolean }>(
      `/booking/team/meetings/${seg(id)}/cancel`,
    )
    return data
  },

  /** Usou o kit de divulgação (o lembrete some). Idempotente. */
  async markShared(channel: ShareChannel) {
    const { data } = await api.post<{ sharedAt: string }>('/booking/page/shared', { channel })
    return data
  },
}
