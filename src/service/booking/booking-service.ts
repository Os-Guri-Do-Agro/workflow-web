/**
 * Agendamento público estilo Calendly.
 * Specs: docs/specs/2026/q4/agendamento-publico.md e
 * docs/specs/2026/q4/q4-3/central/03-agendamento-calendly.md
 *
 * Duas superfícies com clientes diferentes de propósito:
 * - `bookingService` (logado, `api`): o DONO configura página, horários e tipos.
 * - `publicBookingService` (`publicApi`, sem token): quem marca, remarca e
 *   cancela. O `publicApi` não manda Authorization nem dispara o redirect de
 *   sessão expirada, então um anfitrião logado testando o próprio link vê
 *   exatamente o que o convidado vê.
 *
 * Todo horário trafega como INSTANTE ISO (UTC). Quem decide em que fuso
 * mostrar é a tela: o anfitrião pensa no fuso dele, o convidado no dele.
 *
 * Campos novos da rodada Calendly são opcionais nos tipos de RESPOSTA: o
 * front pode ir ao ar antes da API (deploys separados) e a tela trata a falta.
 */
import api, { apiBaseUrl, publicApi } from '../api'

export interface ClockInterval {
  start: string // "HH:MM"
  end: string // "HH:MM" (aceita "24:00")
}

export interface WeeklyRule extends ClockInterval {
  /** 0 = domingo ... 6 = sábado */
  day: number
}

export interface DateOverride {
  date: string // "YYYY-MM-DD" no fuso do anfitrião
  /** Vazio = dia inteiro indisponível. */
  intervals: ClockInterval[]
}

export type LocationKind = 'google_meet' | 'phone_invitee' | 'phone_host' | 'in_person' | 'custom_link'
export type QuestionType = 'short' | 'long' | 'single' | 'multi' | 'phone'

export interface BookingQuestion {
  id: string
  label: string
  type: QuestionType
  required: boolean
  options?: string[]
}

export interface AnswerSnapshot {
  id: string
  label: string
  type: QuestionType
  value: string | string[]
}

export interface BookingEventType {
  id: string
  slug: string
  title: string
  description: string | null
  durationMin: number
  /** Todas as durações oferecidas (inclui a padrão). */
  durationOptions?: number[]
  slotStepMin: number
  bufferBeforeMin: number
  bufferAfterMin: number
  minNoticeMin: number
  maxDaysAhead: number
  dailyLimit: number | null
  active: boolean
  position: number
  locationKind?: LocationKind
  locationValue?: string | null
  questions?: BookingQuestion[]
  maxGuests?: number
  reminderOffsets?: number[]
  redirectUrl?: string | null
  redirectPassParams?: boolean
  secret?: boolean
  color?: string | null
  inviteeCutoffMin?: number
  upcomingCount: number
  publicUrl: string
}

export interface BookingPage {
  id: string
  slug: string
  timezone: string
  displayName: string | null
  headline: string | null
  active: boolean
  weeklyHours: WeeklyRule[]
  dateOverrides: DateOverride[]
  dailyLimit?: number | null
  /** Agendas extras que contam como ocupado (a principal conta sempre). */
  busyCalendarIds?: string[]
  /** Primeira vez que usou o kit de divulgação (null = nunca; spec central/06). */
  sharedAt?: string | null
  /** Já recebeu alguma reserva (qualquer status). */
  everBooked?: boolean
  /** Foto PRÓPRIA da agenda (spec central/18, D3). Null = usa a do perfil. */
  photoUrl?: string | null
  /** A foto do perfil, para a prévia e para "Usar a foto do perfil". */
  profilePhotoUrl?: string | null
  /** false = a página não mostra foto de pessoa (uso como empresa). */
  showPhoto?: boolean
  /** Logo da empresa no topo da página (D4). */
  logoUrl?: string | null
  /** Cor da marca `#rrggbb`; null = a cor do Nevo. */
  brandColor?: string | null
  /** Nome da agenda ("Agenda Sentia"), até 80 caracteres. */
  pageTitle?: string | null
  /**
   * Descrição da agenda, embaixo do nome (até 1000 caracteres). Texto puro: a
   * página desenha `**negrito**` e as quebras de linha (`BrandText`).
   */
  welcomeMessage?: string | null
  publicUrl: string
  eventTypes: BookingEventType[]
}

/** Marca da página pública (spec central/18, D4). Vem em toda resposta pública. */
export interface PublicBrand {
  logoUrl: string | null
  color: string | null
  /** Nome da agenda ("Agenda Sentia"). */
  title?: string | null
  /** Descrição da agenda (texto puro com `**negrito**`). */
  welcome: string | null
  /**
   * `false` = a pessoa escolheu "Não mostrar foto": a página não desenha avatar
   * nenhum (nem as iniciais). Com `host.avatarUrl` nulo e isto `true`, a pessoa
   * só não tem foto, e as iniciais aparecem.
   */
  showPhoto?: boolean
}

/** Limites do upload de foto e logo, espelhados do servidor (que é quem manda). */
export const BRAND_IMAGE_MAX_BYTES = 5 * 1024 * 1024
export const BRAND_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export interface GoogleHealth {
  connected: boolean
  email: string | null
  /** false = conectado, mas o Google recusa a autorização (reconectar). */
  healthy: boolean
}

export interface BookingOverview {
  page: BookingPage | null
  google: GoogleHealth
  suggestedSlug: string | null
  publicBaseUrl: string
}

export interface UpsertPageInput {
  slug?: string
  timezone?: string
  displayName?: string | null
  headline?: string | null
  active?: boolean
  weeklyHours?: WeeklyRule[]
  dateOverrides?: DateOverride[]
  dailyLimit?: number | null
  busyCalendarIds?: string[]
  showPhoto?: boolean
  brandColor?: string | null
  pageTitle?: string | null
  welcomeMessage?: string | null
}

export interface QuestionInput {
  id?: string
  label: string
  type: QuestionType
  required: boolean
  options?: string[]
}

export interface EventTypeInput {
  title: string
  slug?: string
  description?: string | null
  durationMin: number
  durationOptions?: number[]
  slotStepMin?: number
  bufferBeforeMin?: number
  bufferAfterMin?: number
  minNoticeMin?: number
  maxDaysAhead?: number
  dailyLimit?: number | null
  active?: boolean
  position?: number
  locationKind?: LocationKind
  locationValue?: string | null
  questions?: QuestionInput[]
  maxGuests?: number
  reminderOffsets?: number[]
  redirectUrl?: string | null
  redirectPassParams?: boolean
  secret?: boolean
  color?: string | null
  inviteeCutoffMin?: number
}

export type BookingStatus = 'CONFIRMED' | 'CANCELED'
export type BookingActor = 'HOST' | 'INVITEE'
export type BookingScope = 'upcoming' | 'past' | 'canceled'
export type SearchScope = BookingScope | 'all'

export interface BookingLocation {
  kind: LocationKind
  title: string
  /** Telefone, endereço, link próprio ou o Meet (quem já marcou vê). */
  detail: string | null
  url: string | null
  phone: string | null
}

export interface HostBooking {
  id: string
  status: BookingStatus
  startAt: string
  endAt: string
  inviteeName: string
  inviteeEmail: string
  inviteeTimezone: string
  notes: string | null
  meetLink: string | null
  answers?: AnswerSnapshot[]
  guests?: string[]
  location?: BookingLocation
  noShowAt?: string | null
  googleCancelPending?: boolean
  rescheduleCount: number
  canceledAt: string | null
  canceledBy: BookingActor | null
  cancelReason: string | null
  createdAt: string
  eventType: { id: string; title: string; slug: string; durationMin: number; color?: string | null }
}

export interface HostBookingDetail extends HostBooking {
  manageUrl: string
  singleUse: boolean
}

export interface BookingSearchResult {
  items: HostBooking[]
  total: number
  page: number
  pageSize: number
  counts: { upcoming: number; past: number; canceled: number }
}

export interface BookingSearchParams {
  scope: SearchScope
  eventTypeId?: string
  q?: string
  page?: number
  pageSize?: number
}

export interface HostCancelResult extends HostBooking {
  /** false = Google desconectado: o evento sai de lá quando reconectar. */
  googleRemoved?: boolean
  inviteeNotified?: boolean
}

export type SingleUseStatus = 'open' | 'used' | 'expired' | 'revoked'

export interface SingleUseLink {
  id: string
  label: string | null
  url: string
  createdAt: string
  expiresAt: string
  usedAt: string | null
  revokedAt: string | null
  status: SingleUseStatus
  booking: { id: string; inviteeName: string; startAt: string; status: BookingStatus } | null
}

export interface GoogleCalendarItem {
  id: string
  name: string
  primary: boolean
  selected: boolean
}

export interface SlugCheck {
  slug: string
  available: boolean
  reason: string | null
}

// ─── Público ────────────────────────────────────────────────────────────────

export interface PublicLocation {
  kind: LocationKind
  title: string
  hint: string
}

export interface PublicEventType {
  slug: string
  title: string
  description: string | null
  durationMin: number
  durations?: number[]
  maxDaysAhead: number
  color?: string | null
  location?: PublicLocation
  questions?: BookingQuestion[]
  maxGuests?: number
  inviteeCutoffMin?: number
}

export interface PublicHost {
  name: string
  headline: string | null
  /**
   * Foto da agenda (a própria, senão a do perfil); `null` quando o anfitrião
   * escolheu não mostrar foto. Opcional porque a API pode ir ao ar depois do
   * front (deploys separados): sem o campo, a página mostra as iniciais.
   */
  avatarUrl?: string | null
}

export interface PublicPage {
  slug: string
  host: PublicHost
  /** Opcional pelo mesmo motivo do `avatarUrl`: sem ele, a página fica com a cor do Nevo. */
  brand?: PublicBrand
  timezone: string
  /** false = anfitrião sem Google conectado: a página existe, mas não marca. */
  accepting: boolean
  eventTypes: PublicEventType[]
}

export interface PublicEventTypeView {
  slug: string
  host: PublicHost
  brand?: PublicBrand
  timezone: string
  accepting: boolean
  eventType: PublicEventType
  singleUse?: { expiresAt: string } | null
}

export interface PublicBooking {
  status: BookingStatus
  startAt: string
  endAt: string
  durationMin?: number
  meetLink: string | null
  inviteeName: string
  inviteeEmail: string
  inviteeTimezone: string
  notes: string | null
  answers?: AnswerSnapshot[]
  guests?: string[]
  location?: BookingLocation
  manageToken: string
  canceledAt: string | null
  canceledBy: BookingActor | null
  cancelReason: string | null
  canModify: boolean
  canCancel?: boolean
  canReschedule?: boolean
  cutoffAt?: string | null
  host: PublicHost & { timezone: string }
  brand?: PublicBrand
  page: { slug: string }
  eventType: PublicEventType
  /** Só na resposta de marcar: destino configurado pelo anfitrião. */
  redirectTo?: string | null
}

export interface CreateBookingInput {
  startAt: string
  name: string
  email: string
  timezone: string
  notes?: string
  durationMin?: number
  phone?: string
  answers?: Record<string, string | string[]>
  guests?: string[]
  link?: string
}

/** Segmento de URL vindo do router: reencoda para nunca virar caminho relativo. */
const seg = (value: string) => encodeURIComponent(value)

async function uploadBrandImage(path: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  const { data } = await api.post<BookingOverview>(path, form, {
    // O axios do app força JSON global; sem esta sobrescrita o FormData sai
    // serializado como JSON e o servidor não acha o arquivo.
    headers: { 'Content-Type': 'multipart/form-data' },
  })
  return data
}

export const bookingService = {
  async overview(fresh = false) {
    const { data } = await api.get<BookingOverview>('/booking/page', {
      params: fresh ? { fresh: 1 } : undefined,
    })
    return data
  },

  async upsertPage(input: UpsertPageInput) {
    const { data } = await api.put<BookingOverview>('/booking/page', input)
    return data
  },

  /** Foto própria da agenda (JPG, PNG ou WebP até 5 MB; o servidor corta em 512). */
  async uploadPagePhoto(file: File) {
    return uploadBrandImage('/booking/page/photo', file)
  },

  /** Volta a usar a foto do perfil. */
  async removePagePhoto() {
    const { data } = await api.delete<BookingOverview>('/booking/page/photo')
    return data
  },

  /** Logo da empresa (mantém proporção e transparência). */
  async uploadPageLogo(file: File) {
    return uploadBrandImage('/booking/page/logo', file)
  },

  async removePageLogo() {
    const { data } = await api.delete<BookingOverview>('/booking/page/logo')
    return data
  },

  async checkSlug(slug: string) {
    const { data } = await api.get<SlugCheck>('/booking/page/slug-check', { params: { slug } })
    return data
  },

  async calendars() {
    const { data } = await api.get<{ calendars: GoogleCalendarItem[] }>('/booking/calendars')
    return data.calendars
  },

  async createEventType(input: EventTypeInput) {
    const { data } = await api.post<BookingOverview>('/booking/event-types', input)
    return data
  },

  async updateEventType(id: string, input: Partial<EventTypeInput>) {
    const { data } = await api.patch<BookingOverview>(`/booking/event-types/${seg(id)}`, input)
    return data
  },

  async archiveEventType(id: string) {
    const { data } = await api.delete<BookingOverview>(`/booking/event-types/${seg(id)}`)
    return data
  },

  async listLinks(eventTypeId: string) {
    const { data } = await api.get<{ links: SingleUseLink[] }>(`/booking/event-types/${seg(eventTypeId)}/links`)
    return data.links
  },

  async createLink(eventTypeId: string, input: { expiresInDays?: number; label?: string }) {
    const { data } = await api.post<{ links: SingleUseLink[] }>(
      `/booking/event-types/${seg(eventTypeId)}/links`,
      input,
    )
    return data.links
  },

  async revokeLink(linkId: string) {
    const { data } = await api.delete<{ links: SingleUseLink[] }>(`/booking/links/${seg(linkId)}`)
    return data.links
  },

  async listBookings(scope: BookingScope) {
    const { data } = await api.get<HostBooking[]>('/booking/bookings', { params: { scope } })
    return data
  },

  async searchBookings(params: BookingSearchParams) {
    const { data } = await api.get<BookingSearchResult>('/booking/bookings/search', {
      params: {
        scope: params.scope,
        eventTypeId: params.eventTypeId || undefined,
        q: params.q?.trim() || undefined,
        page: params.page,
        pageSize: params.pageSize,
      },
    })
    return data
  },

  async bookingDetail(id: string) {
    const { data } = await api.get<HostBookingDetail>(`/booking/bookings/${seg(id)}`)
    return data
  },

  async cancelBooking(id: string, reason?: string) {
    const { data } = await api.post<HostCancelResult>(`/booking/bookings/${seg(id)}/cancel`, {
      reason: reason || undefined,
    })
    return data
  },

  async setNoShow(id: string, noShow: boolean) {
    const { data } = await api.post<HostBooking>(`/booking/bookings/${seg(id)}/no-show`, { noShow })
    return data
  },

  /** URL de consentimento do Google, voltando para `returnTo` no fim. */
  async googleAuthUrl(returnTo: string) {
    const { data } = await api.get<{ url: string }>('/auth/google/link', { params: { returnTo } })
    return data.url
  },

  async disconnectGoogle() {
    await api.delete('/auth/google/link')
  },
}

export const publicBookingService = {
  async page(slug: string) {
    const { data } = await publicApi.get<PublicPage>(`/public/booking/pages/${seg(slug)}`)
    return data
  },

  async eventType(slug: string, eventSlug: string, link?: string) {
    const { data } = await publicApi.get<PublicEventTypeView>(
      `/public/booking/pages/${seg(slug)}/${seg(eventSlug)}`,
      { params: link ? { link } : undefined },
    )
    return data
  },

  async slots(
    slug: string,
    eventSlug: string,
    range: { start: string; end: string },
    extra: { duration?: number; link?: string } = {},
  ) {
    const { data } = await publicApi.get<{ slots: string[] }>(
      `/public/booking/pages/${seg(slug)}/${seg(eventSlug)}/slots`,
      { params: { ...range, duration: extra.duration, link: extra.link || undefined } },
    )
    return data.slots
  },

  async book(slug: string, eventSlug: string, input: CreateBookingInput) {
    const { data } = await publicApi.post<PublicBooking>(
      `/public/booking/pages/${seg(slug)}/${seg(eventSlug)}/book`,
      input,
    )
    return data
  },

  async manage(token: string) {
    const { data } = await publicApi.get<PublicBooking>(`/public/booking/manage/${seg(token)}`)
    return data
  },

  /** Arquivo .ics servido pela API (o navegador baixa direto). */
  icsUrl(token: string) {
    return `${apiBaseUrl()}/public/booking/manage/${seg(token)}/event.ics`
  },

  async manageSlots(token: string, range: { start: string; end: string }) {
    const { data } = await publicApi.get<{ slots: string[] }>(
      `/public/booking/manage/${seg(token)}/slots`,
      { params: range },
    )
    return data.slots
  },

  async reschedule(token: string, input: { startAt: string; timezone: string }) {
    const { data } = await publicApi.post<PublicBooking>(
      `/public/booking/manage/${seg(token)}/reschedule`,
      input,
    )
    return data
  },

  async cancel(token: string, reason?: string) {
    const { data } = await publicApi.post<PublicBooking>(`/public/booking/manage/${seg(token)}/cancel`, {
      reason: reason || undefined,
    })
    return data
  },
}
