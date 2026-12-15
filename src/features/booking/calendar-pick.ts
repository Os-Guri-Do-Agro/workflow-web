/**
 * "Na sua agenda" da confirmação (spec central/18, parte C): qual agenda
 * sugerir para quem acabou de marcar.
 *
 * O convite do Google (`sendUpdates: 'all'`) já foi para o e-mail da pessoa, e
 * o .ics da API usa o MESMO UID dele. Daí as três regras:
 *
 * 1. Gmail: o convite costuma entrar sozinho no Google Agenda. Somar outro pelo
 *    link de modelo duplicaria a reunião, e a cópia não acompanha remarcação.
 *    A sugestão é CONFERIR o dia na agenda, e o link de modelo do Google sai.
 * 2. Outlook, Hotmail, Live e afins: Outlook primeiro.
 * 3. iCloud (ou aparelho da Apple sem palpite pelo e-mail): o .ics, que no
 *    iPhone abre o Calendário com a reunião pronta para adicionar.
 *
 * Sem palpite (e-mail de empresa, que pode ser Google ou Microsoft), todas as
 * opções aparecem iguais. Puro: sem Vue, sem `window` (o `userAgent` vem de fora).
 */

export type CalendarProvider = 'google' | 'microsoft' | 'apple' | null
export type CalendarOption = 'google' | 'outlook' | 'office' | 'ics'
export type CalendarPrimary = 'google-day' | 'outlook' | 'ics'

export interface CalendarPlan {
  provider: CalendarProvider
  /** Ação em destaque; `null` = sem palpite, todas as opções iguais. */
  primary: CalendarPrimary | null
  /** As demais, na ordem fixa (Google, Outlook, Office 365, .ics). */
  others: CalendarOption[]
  /** O .ics é apresentado como o Calendário da Apple. */
  appleIcs: boolean
}

const GOOGLE_DOMAINS = new Set(['gmail.com', 'googlemail.com'])
const APPLE_DOMAINS = new Set(['icloud.com', 'me.com', 'mac.com'])
/** hotmail.com, hotmail.com.br, outlook.fr, live.co.uk, msn.com... */
const MICROSOFT_DOMAIN = /^(hotmail|outlook|live|msn|windowslive|passport)\.[a-z]{2,}(\.[a-z]{2})?$/

export function providerOf(email: string | null | undefined): CalendarProvider {
  const at = (email ?? '').trim().toLowerCase().lastIndexOf('@')
  if (at < 0) return null
  const domain = (email ?? '').trim().toLowerCase().slice(at + 1)
  if (GOOGLE_DOMAINS.has(domain)) return 'google'
  if (APPLE_DOMAINS.has(domain)) return 'apple'
  if (MICROSOFT_DOMAIN.test(domain)) return 'microsoft'
  return null
}

/** iPhone, iPad (o iPadOS se diz "Macintosh") e Mac. */
export function isAppleDevice(userAgent: string | null | undefined): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent ?? '')
}

const ORDER: CalendarOption[] = ['google', 'outlook', 'office', 'ics']

export function calendarPlan(email: string | null | undefined, userAgent?: string | null): CalendarPlan {
  const provider = providerOf(email)
  const apple = isAppleDevice(userAgent)
  switch (provider) {
    case 'google':
      return { provider, primary: 'google-day', others: ['outlook', 'office', 'ics'], appleIcs: apple }
    case 'microsoft':
      return { provider, primary: 'outlook', others: ORDER.filter((o) => o !== 'outlook'), appleIcs: apple }
    case 'apple':
      return { provider, primary: 'ics', others: ORDER.filter((o) => o !== 'ics'), appleIcs: true }
    default:
      return { provider, primary: null, others: [...ORDER], appleIcs: apple }
  }
}

/** Frase sob "Convite enviado para ...", conforme o palpite. */
export function calendarHint(provider: CalendarProvider): string {
  switch (provider) {
    case 'google':
      return 'Pelo Gmail, o convite costuma entrar sozinho no seu Google Agenda.'
    case 'microsoft':
      return 'Aceite o convite no e-mail ou adicione direto no Outlook.'
    case 'apple':
      return 'Aceite o convite no e-mail ou adicione direto no Calendário.'
    default:
      return 'Aceite o convite no e-mail ou adicione na sua agenda.'
  }
}

/**
 * O dia da reunião aberto no Google Agenda, no fuso de quem marcou (23h30 em
 * São Paulo é o dia seguinte em Lisboa, e é esse dia que a pessoa precisa ver).
 */
export function googleDayUrl(startIso: string, timeZone: string): string {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(
      new Date(startIso),
    )
  } catch {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(
      new Date(startIso),
    )
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `https://calendar.google.com/calendar/r/day/${get('year')}/${get('month')}/${get('day')}`
}
