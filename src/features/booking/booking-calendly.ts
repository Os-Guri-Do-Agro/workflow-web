/**
 * Apoio da rodada "Calendly" (spec docs/specs/2026/q4/q4-3/central/03-agendamento-calendly.md):
 * links de "adicionar à agenda", ícone e texto do local, cor do tipo, rótulos
 * de lembrete e o modo incorporado (embed). Funções puras, exceto as do embed,
 * que tocam `window` de propósito e só quando a página está num iframe.
 */
import { Link2, MapPin, Phone, Video, type LucideIcon } from 'lucide-vue-next'
import { tagColorVar } from '@/components/ui/tag-palette'
import type { LocationKind } from '@/service/booking/booking-service'
import { formatDuration } from './booking-time'

// ─── Local ───────────────────────────────────────────────────────────────────

export const LOCATION_OPTIONS: Array<{ kind: LocationKind; label: string; hint: string }> = [
  { kind: 'google_meet', label: 'Google Meet', hint: 'A sala é criada junto com o convite' },
  { kind: 'phone_invitee', label: 'Telefone: você liga', hint: 'O convidado informa o número dele' },
  { kind: 'phone_host', label: 'Telefone: o convidado liga', hint: 'Você informa o seu número' },
  { kind: 'in_person', label: 'Presencial', hint: 'Endereço da reunião' },
  { kind: 'custom_link', label: 'Link próprio', hint: 'Zoom, Teams ou outra sala' },
]

export function locationIcon(kind: LocationKind | undefined): LucideIcon {
  switch (kind) {
    case 'phone_invitee':
    case 'phone_host':
      return Phone
    case 'in_person':
      return MapPin
    case 'custom_link':
      return Link2
    default:
      return Video
  }
}

export function locationLabel(kind: LocationKind | undefined): string {
  return LOCATION_OPTIONS.find((o) => o.kind === kind)?.label ?? 'Google Meet'
}

// ─── Cor ─────────────────────────────────────────────────────────────────────

/** Cor do tipo como token (`var(--tag-<chave>)`), nunca hex. */
export function typeColor(type: { slug: string; color?: string | null }): string {
  return tagColorVar({ slug: type.slug, color: type.color ?? null })
}

// ─── Durações e lembretes ────────────────────────────────────────────────────

/** "15, 30 ou 60 min" / "30 min" / "30 min ou 1 h". */
export function durationsLabel(durations: number[]): string {
  const sorted = [...new Set(durations)].sort((a, b) => a - b)
  if (sorted.length <= 1) return formatDuration(sorted[0] ?? 30)
  if (sorted.every((d) => d < 60)) {
    return `${sorted.slice(0, -1).join(', ')} ou ${sorted[sorted.length - 1]} min`
  }
  const labels = sorted.map(formatDuration)
  return `${labels.slice(0, -1).join(', ')} ou ${labels[labels.length - 1]}`
}

/** "1 dia antes", "1 h antes", "30 min antes". */
export function reminderLabel(minutes: number): string {
  if (minutes % 1440 === 0) {
    const d = minutes / 1440
    return `${d} ${d === 1 ? 'dia' : 'dias'} antes`
  }
  if (minutes % 60 === 0) return `${minutes / 60} h antes`
  return `${minutes} min antes`
}

/** "até 1 dia antes", "até 2 h antes", "até começar". */
export function cutoffLabel(minutes: number): string {
  if (!minutes) return 'até começar'
  return `até ${reminderLabel(minutes)}`
}

// ─── Adicionar à agenda ──────────────────────────────────────────────────────

export interface CalendarEventInput {
  title: string
  start: string
  end: string
  details: string
  location: string | null
}

/** "20261120T130000Z", o formato do link de modelo do Google. */
function googleStamp(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

export function googleCalendarUrl(input: CalendarEventInput): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: input.title,
    dates: `${googleStamp(input.start)}/${googleStamp(input.end)}`,
    details: input.details,
  })
  if (input.location) params.set('location', input.location)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}

/** Outlook pessoal (`live`) ou do trabalho/escola (`office`). */
export function outlookUrl(input: CalendarEventInput, flavor: 'live' | 'office'): string {
  const host = flavor === 'live' ? 'outlook.live.com' : 'outlook.office.com'
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: input.title,
    startdt: new Date(input.start).toISOString(),
    enddt: new Date(input.end).toISOString(),
    body: input.details,
  })
  if (input.location) params.set('location', input.location)
  return `https://${host}/calendar/0/deeplink/compose?${params.toString()}`
}

// ─── Incorporado (embed) ─────────────────────────────────────────────────────

export type EmbedMode = 'inline' | 'popup' | null

/**
 * A página está num iframe do script de incorporar: `?embed=1` (inline, sem
 * moldura e transparente) ou `?embed=popup` (dentro do popup do script).
 */
export function embedModeOf(query: Record<string, unknown>): EmbedMode {
  if (query.embed === '1') return 'inline'
  if (query.embed === 'popup') return 'popup'
  return null
}

export function themeOf(query: Record<string, unknown>): 'light' | 'dark' | null {
  return query.theme === 'light' || query.theme === 'dark' ? query.theme : null
}

/**
 * Mensagem para a página que incorporou. Vai para QUALQUER origem (`'*'`: o
 * Nevo não sabe quem incorporou), então nunca leva dado pessoal: nem nome,
 * nem e-mail, nem token, nem a URL de redirecionamento (que pode carregar
 * nome e e-mail). Só o que a página precisa: altura, fechar, horário e tipo.
 */
export function postToHost(message: Record<string, unknown>): void {
  try {
    if (window.parent && window.parent !== window) window.parent.postMessage(message, '*')
  } catch {
    /* página de fora sem acesso: segue sem avisar */
  }
}

/** Repassa `embed` e `theme` para os links internos da página incorporada. */
export function embedQuery(query: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {}
  if (query.embed === '1' || query.embed === 'popup') out.embed = query.embed
  if (query.theme === 'light' || query.theme === 'dark') out.theme = query.theme
  return out
}
