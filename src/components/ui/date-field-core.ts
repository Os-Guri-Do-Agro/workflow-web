/**
 * Núcleo dos campos de data, mês e hora do app (spec central/15, D6).
 *
 * Puro de propósito: sem Vue e sem DOM, para o teste de unidade
 * (`scripts/harness/date-field.test.mjs`, rodado com
 * `node --experimental-strip-types`) importar direto. Os componentes
 * (`DateField`, `MonthField`, `TimeField`, `DateTimeField`) só chamam daqui.
 *
 * O valor de cada campo é o MESMO formato do input nativo que ele substitui,
 * para a troca em cada tela ser direta (nenhuma conversão de API muda):
 * - data:        'YYYY-MM-DD'        (input type="date")
 * - mês:         'YYYY-MM'           (input type="month")
 * - hora:        'HH:MM'             (input type="time")
 * - data e hora: 'YYYY-MM-DDTHH:MM'  (input type="datetime-local")
 * Sem valor é sempre ''.
 *
 * Datas são de calendário, sem fuso: a conta de dias usa `Date.UTC` só como
 * calculadora, nunca o relógio local. "Hoje" e "agora" vêm de quem chama.
 */

// ── Tipos ──────────────────────────────────────────────────────────────────

/** Onde o valor cai em relação a `min` e `max`. */
export type RangeCheck = 'ok' | 'min' | 'max'

/**
 * Resultado de ler o que a pessoa digitou.
 * - `empty`: campo vazio.
 * - `value`: entendido. Fora de `min`/`max` continua sendo valor (como no
 *   nativo, que aceita e marca inválido); `range` diz de que lado saiu.
 * - `invalid`: `format` quando não deu para entender, `value` quando a data
 *   não existe (31/02, 29/02 em ano comum, 24:00).
 */
export type ParsedValue =
  | { kind: 'empty' }
  | { kind: 'value'; value: string; range: RangeCheck }
  | { kind: 'invalid'; reason: 'format' | 'value' }

export interface DateParseContext {
  /** Hoje, 'YYYY-MM-DD'. Ano e mês que faltarem no texto saem daqui. */
  today: string
  min?: string | null
  max?: string | null
}

export interface TimeParseContext {
  /** Agora, 'HH:MM' (para "agora"). */
  now?: string | null
  min?: string | null
  max?: string | null
}

// ── Nomes em pt-BR ─────────────────────────────────────────────────────────

export const MONTH_NAMES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const

export const MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const

/** Domingo primeiro, como o calendário do app. */
export const WEEKDAY_NAMES = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const

/** Cabeçalho da grade (o mesmo do `CalendarView` e do Roadmap). */
export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const

// ── Utilidades ─────────────────────────────────────────────────────────────

const MIN_YEAR = 1000
const MAX_YEAR = 9999

const pad2 = (n: number) => String(n).padStart(2, '0')
const pad4 = (n: number) => String(n).padStart(4, '0')

/** Minúsculas, sem acento e sem espaço nas pontas ("Amanhã " vira "amanha"). */
function fold(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
}

export function capitalize(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text
}

/** Comparação de texto serve para os três formatos (ano sempre com 4 dígitos). */
export function rangeOf(value: string, min?: string | null, max?: string | null): RangeCheck {
  if (min && value < min) return 'min'
  if (max && value > max) return 'max'
  return 'ok'
}

export function clampToRange(value: string, min?: string | null, max?: string | null): string {
  if (min && value < min) return min
  if (max && value > max) return max
  return value
}

// ── Datas ──────────────────────────────────────────────────────────────────

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31
}

export function isValidDateParts(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    Number.isInteger(day) &&
    year >= MIN_YEAR &&
    year <= MAX_YEAR &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  )
}

export function toIsoDate(year: number, month: number, day: number): string {
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/

export interface DateParts {
  year: number
  month: number
  day: number
}

/** 'YYYY-MM-DD' que existe no calendário, ou `null`. */
export function splitIsoDate(value: string | null | undefined): DateParts | null {
  const match = ISO_DATE.exec(value ?? '')
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  return isValidDateParts(year, month, day) ? { year, month, day } : null
}

export function isIsoDate(value: string | null | undefined): boolean {
  return splitIsoDate(value) !== null
}

/** Limite de data válido, ou `null` (`min=""` do nativo também não limita). */
export function dateBound(value: string | null | undefined): string | null {
  return value && isIsoDate(value) ? value : null
}

function fromUtc(ms: number): string {
  const d = new Date(ms)
  return toIsoDate(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
}

export function addDays(iso: string, days: number): string {
  const p = splitIsoDate(iso)
  if (!p) return iso
  return fromUtc(Date.UTC(p.year, p.month - 1, p.day + days))
}

/** Soma meses mantendo o dia; 31/01 + 1 mês vira o último dia de fevereiro. */
export function addMonths(iso: string, months: number): string {
  const p = splitIsoDate(iso)
  if (!p) return iso
  const index = p.year * 12 + (p.month - 1) + months
  const year = Math.floor(index / 12)
  const month = index - year * 12 + 1
  return toIsoDate(year, month, Math.min(p.day, daysInMonth(year, month)))
}

/** 0 = domingo ... 6 = sábado. */
export function weekdayOf(iso: string): number {
  const p = splitIsoDate(iso)
  if (!p) return 0
  return new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()
}

/** Semana do app: domingo a sábado. */
export function startOfWeek(iso: string): string {
  return addDays(iso, -weekdayOf(iso))
}

export function endOfWeek(iso: string): string {
  return addDays(iso, 6 - weekdayOf(iso))
}

/** A próxima segunda-feira DEPOIS de hoje (numa segunda, a da semana que vem). */
export function nextMonday(today: string): string {
  const dow = weekdayOf(today)
  return addDays(today, (8 - dow) % 7 || 7)
}

/** Hoje no relógio do aparelho. */
export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate())
}

/**
 * Ano de 2 dígitos: a janela de 100 anos em volta de hoje (50 para trás, 49
 * para a frente). Em 2026: "26" é 2026, "75" é 2075 e "76" é 1976.
 */
export function expandYear(twoDigits: number, todayYear: number): number {
  const base = todayYear - 50
  let year = Math.floor(base / 100) * 100 + twoDigits
  if (year < base) year += 100
  return year
}

/** Palavras que viram data (sem acento: "amanhã" e "amanha" valem). */
const DATE_WORDS: Record<string, number> = { hoje: 0, amanha: 1, ontem: -1 }

const ISO_DATE_LOOSE = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/
/** Data e hora ISO colada no campo de data: vale a data. */
const ISO_DATETIME_PREFIX = /^(\d{4}-\d{2}-\d{2})t\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/
const SEPARATED = /^\d{1,4}(?:[/.\-\s]+\d{1,4}){1,2}$/

type PartsOrError = { year: number; month: number; day: number } | 'format'

function readDateParts(raw: string, today: DateParts): PartsOrError {
  const iso = ISO_DATE_LOOSE.exec(raw)
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) }

  if (SEPARATED.test(raw)) {
    const parts = raw.split(/[/.\-\s]+/)
    const [d, m, y] = parts
    if (!d || !m || d.length > 2 || m.length > 2) return 'format'
    if (y === undefined) return { year: today.year, month: Number(m), day: Number(d) }
    if (y.length === 2) return { year: expandYear(Number(y), today.year), month: Number(m), day: Number(d) }
    if (y.length === 4) return { year: Number(y), month: Number(m), day: Number(d) }
    return 'format'
  }

  if (/^\d+$/.test(raw)) {
    const n = raw.length
    if (n <= 2) return { year: today.year, month: today.month, day: Number(raw) }
    if (n === 4) return { year: today.year, month: Number(raw.slice(2, 4)), day: Number(raw.slice(0, 2)) }
    if (n === 6) {
      return {
        year: expandYear(Number(raw.slice(4, 6)), today.year),
        month: Number(raw.slice(2, 4)),
        day: Number(raw.slice(0, 2)),
      }
    }
    if (n === 8) return { year: Number(raw.slice(4, 8)), month: Number(raw.slice(2, 4)), day: Number(raw.slice(0, 2)) }
  }
  return 'format'
}

/**
 * Lê o que a pessoa digitou no campo de data. Aceita:
 * - "15/12/2026", "15-12-2026", "15.12.2026", "1/2/2026";
 * - "15/12" (ano atual), "15" (dia do mês atual);
 * - "15/12/26" e "151226" (ano de 2 dígitos, ver `expandYear`);
 * - "15122026";
 * - ISO "2026-12-15" (e "2026-12-15T10:30", de que vale a data);
 * - "hoje", "amanhã", "ontem".
 */
export function parseDateText(text: string, ctx: DateParseContext): ParsedValue {
  const raw = fold(text)
  if (!raw) return { kind: 'empty' }
  const today = splitIsoDate(ctx.today)
  if (!today) return { kind: 'invalid', reason: 'format' }

  let value: string
  const offset = DATE_WORDS[raw]
  const datetime = ISO_DATETIME_PREFIX.exec(raw)
  if (offset !== undefined) {
    value = addDays(ctx.today, offset)
  } else if (datetime) {
    if (!isIsoDate(datetime[1])) return { kind: 'invalid', reason: 'value' }
    value = datetime[1]!
  } else {
    const parts = readDateParts(raw, today)
    if (parts === 'format') return { kind: 'invalid', reason: 'format' }
    if (!isValidDateParts(parts.year, parts.month, parts.day)) return { kind: 'invalid', reason: 'value' }
    value = toIsoDate(parts.year, parts.month, parts.day)
  }
  return { kind: 'value', value, range: rangeOf(value, dateBound(ctx.min), dateBound(ctx.max)) }
}

/**
 * O texto já é uma data inteira na forma completa (dd/mm/aaaa, 8 dígitos
 * seguidos ou ISO)? Aí o campo grava sem esperar o Enter ou a saída do campo.
 *
 * Só a forma completa, com 2 dígitos no dia e no mês: quem troca só o dia de
 * "15/12/2026" passa por "1/12/2026" no meio da edição, e isso não pode gravar
 * o dia 1. "1/2/2026" grava no Enter ou na saída do campo.
 */
export function isCompleteDateText(text: string): boolean {
  const raw = fold(text)
  return (
    /^\d{2}[/.-]\d{2}[/.-]\d{4}$/.test(raw) ||
    /^\d{4}-\d{2}-\d{2}$/.test(raw) ||
    /^\d{8}$/.test(raw) ||
    ISO_DATETIME_PREFIX.test(raw)
  )
}

/** 'YYYY-MM-DD' para "dd/mm/aaaa"; valor fora do formato vira ''. */
export function formatDateBr(iso: string | null | undefined): string {
  const p = splitIsoDate(iso)
  return p ? `${pad2(p.day)}/${pad2(p.month)}/${pad4(p.year)}` : ''
}

/** "terça-feira, 15 de dezembro de 2026". */
export function longDateLabel(iso: string): string {
  const p = splitIsoDate(iso)
  if (!p) return ''
  return `${WEEKDAY_NAMES[weekdayOf(iso)]}, ${p.day} de ${MONTH_NAMES[p.month - 1]} de ${p.year}`
}

/** "Dezembro de 2026" (título da grade). */
export function monthTitle(year: number, month: number): string {
  return capitalize(`${MONTH_NAMES[month - 1] ?? ''} de ${year}`)
}

/**
 * As 42 casas da grade do mês (6 semanas, domingo primeiro). Sempre 6 linhas:
 * a altura do calendário não pula de um mês para o outro.
 */
export function calendarDays(year: number, month: number): string[] {
  const start = startOfWeek(toIsoDate(year, month, 1))
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

export function dateRangeMessage(range: RangeCheck, min?: string | null, max?: string | null): string {
  if (range === 'min' && min) return `Escolha uma data a partir de ${formatDateBr(min)}.`
  if (range === 'max' && max) return `Escolha uma data até ${formatDateBr(max)}.`
  return ''
}

export function dateErrorMessage(reason: 'format' | 'value'): string {
  return reason === 'value' ? 'Essa data não existe.' : 'Não entendi a data. Use dd/mm/aaaa.'
}

// ── Meses ──────────────────────────────────────────────────────────────────

const ISO_MONTH = /^(\d{4})-(\d{2})$/

export interface MonthParts {
  year: number
  month: number
}

export function toIsoMonth(year: number, month: number): string {
  return `${pad4(year)}-${pad2(month)}`
}

export function splitIsoMonth(value: string | null | undefined): MonthParts | null {
  const match = ISO_MONTH.exec(value ?? '')
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  return year >= MIN_YEAR && year <= MAX_YEAR && month >= 1 && month <= 12 ? { year, month } : null
}

export function isIsoMonth(value: string | null | undefined): boolean {
  return splitIsoMonth(value) !== null
}

export function monthBound(value: string | null | undefined): string | null {
  return value && isIsoMonth(value) ? value : null
}

export function addMonthsToMonth(ym: string, months: number): string {
  const p = splitIsoMonth(ym)
  if (!p) return ym
  const index = p.year * 12 + (p.month - 1) + months
  const year = Math.floor(index / 12)
  return toIsoMonth(year, index - year * 12 + 1)
}

/** 'YYYY-MM' para "mm/aaaa". */
export function formatMonthBr(ym: string | null | undefined): string {
  const p = splitIsoMonth(ym)
  return p ? `${pad2(p.month)}/${pad4(p.year)}` : ''
}

/** "dezembro de 2026". */
export function monthLongLabel(ym: string): string {
  const p = splitIsoMonth(ym)
  return p ? `${MONTH_NAMES[p.month - 1]} de ${p.year}` : ''
}

/** "set", "sete", "setembro" e "marco" (sem cedilha) achando o mês. */
function monthFromName(word: string): number | null {
  if (word.length < 3) return null
  const index = MONTH_NAMES.findIndex((name) => fold(name).startsWith(word))
  return index >= 0 ? index + 1 : null
}

/**
 * Lê o que a pessoa digitou no campo de mês. Aceita "12/2026", "12/26",
 * "122026", "12" (ano atual), ISO "2026-12", "dez", "dez/2026",
 * "dezembro de 2026".
 */
export function parseMonthText(text: string, ctx: DateParseContext): ParsedValue {
  const raw = fold(text)
  if (!raw) return { kind: 'empty' }
  const today = splitIsoDate(ctx.today)
  if (!today) return { kind: 'invalid', reason: 'format' }

  let year: number
  let month: number
  const named = /^([a-z]+)\.?(?:\s*(?:de\s+|\/|-|\.)?\s*(\d{2}|\d{4}))?$/.exec(raw)
  const iso = /^(\d{4})[-/.](\d{1,2})$/.exec(raw)
  const separated = /^(\d{1,2})[/.\-\s]+(\d{2}|\d{4})$/.exec(raw)
  if (named) {
    const fromName = monthFromName(named[1]!)
    if (fromName === null) return { kind: 'invalid', reason: 'format' }
    month = fromName
    const y = named[2]
    year = y === undefined ? today.year : y.length === 2 ? expandYear(Number(y), today.year) : Number(y)
  } else if (iso) {
    year = Number(iso[1])
    month = Number(iso[2])
  } else if (separated) {
    month = Number(separated[1])
    const y = separated[2]!
    year = y.length === 2 ? expandYear(Number(y), today.year) : Number(y)
  } else if (/^\d+$/.test(raw)) {
    const n = raw.length
    if (n <= 2) {
      year = today.year
      month = Number(raw)
    } else if (n === 4) {
      month = Number(raw.slice(0, 2))
      year = expandYear(Number(raw.slice(2, 4)), today.year)
    } else if (n === 6) {
      month = Number(raw.slice(0, 2))
      year = Number(raw.slice(2, 6))
    } else {
      return { kind: 'invalid', reason: 'format' }
    }
  } else {
    return { kind: 'invalid', reason: 'format' }
  }

  if (month < 1 || month > 12 || year < MIN_YEAR || year > MAX_YEAR) return { kind: 'invalid', reason: 'value' }
  const value = toIsoMonth(year, month)
  return { kind: 'value', value, range: rangeOf(value, monthBound(ctx.min), monthBound(ctx.max)) }
}

/** Mês inteiro na forma completa (mm/aaaa, 6 dígitos ou ISO): grava sem o Enter. */
export function isCompleteMonthText(text: string): boolean {
  const raw = fold(text)
  return /^\d{2}[/.-]\d{4}$/.test(raw) || /^\d{4}-\d{2}$/.test(raw) || /^\d{6}$/.test(raw)
}

export function monthRangeMessage(range: RangeCheck, min?: string | null, max?: string | null): string {
  if (range === 'min' && min) return `Escolha um mês a partir de ${formatMonthBr(min)}.`
  if (range === 'max' && max) return `Escolha um mês até ${formatMonthBr(max)}.`
  return ''
}

export function monthErrorMessage(reason: 'format' | 'value'): string {
  return reason === 'value' ? 'Esse mês não existe.' : 'Não entendi o mês. Use mm/aaaa.'
}

// ── Horas ──────────────────────────────────────────────────────────────────

const TIME_WITH_SECONDS = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d{1,3})?)?$/

export interface TimeParts {
  hour: number
  minute: number
}

export function toTime(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`
}

/** 'HH:MM' (ou 'HH:MM:SS', que o nativo também aceita) que existe, ou `null`. */
export function splitTime(value: string | null | undefined): TimeParts | null {
  const match = TIME_WITH_SECONDS.exec(value ?? '')
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  return hour <= 23 && minute <= 59 ? { hour, minute } : null
}

export function isTime(value: string | null | undefined): boolean {
  return /^\d{2}:\d{2}$/.test(value ?? '') && splitTime(value) !== null
}

/** Valor do nativo para 'HH:MM' ('09:30:00' vira '09:30'); fora do formato, ''. */
export function normalizeTime(value: string | null | undefined): string {
  const p = splitTime(value)
  return p ? toTime(p.hour, p.minute) : ''
}

export function timeBound(value: string | null | undefined): string | null {
  const t = normalizeTime(value)
  return t || null
}

export function timeToMinutes(value: string): number {
  const p = splitTime(value)
  return p ? p.hour * 60 + p.minute : 0
}

export function minutesToTime(total: number): string {
  const m = ((Math.round(total) % 1440) + 1440) % 1440
  return toTime(Math.floor(m / 60), m % 60)
}

/** Agora no relógio do aparelho. */
export function nowTime(now: Date = new Date()): string {
  return toTime(now.getHours(), now.getMinutes())
}

const TIME_WORDS: Record<string, string> = {
  'meio-dia': '12:00',
  'meio dia': '12:00',
  meiodia: '12:00',
  'meia-noite': '00:00',
  'meia noite': '00:00',
  meianoite: '00:00',
}

type TimeOrError = TimeParts | 'format'

function readTimeParts(raw: string): TimeOrError {
  // "14:30", "9:5", "14h30", "14.30", "14:30:00", "9h05min"
  const pair = /^(\d{1,2})\s*(?::|h|\.)\s*(\d{1,2})(?::\d{1,2}(?:\.\d{1,3})?)?\s*(?:min|m)?$/.exec(raw)
  if (pair) return { hour: Number(pair[1]), minute: Number(pair[2]) }
  // "14h", "9 h", "14hs", "9 horas"
  const hours = /^(\d{1,2})\s*(?:h|hs|hr|hrs|hora|horas)$/.exec(raw)
  if (hours) return { hour: Number(hours[1]), minute: 0 }
  if (/^\d+$/.test(raw)) {
    const n = raw.length
    if (n <= 2) return { hour: Number(raw), minute: 0 }
    if (n === 3) return { hour: Number(raw.slice(0, 1)), minute: Number(raw.slice(1, 3)) }
    if (n === 4) return { hour: Number(raw.slice(0, 2)), minute: Number(raw.slice(2, 4)) }
  }
  return 'format'
}

/**
 * Lê o horário digitado. Aceita "14:30", "9:5" (09:05), "930" (09:30), "9"
 * (09:00), "14h", "14h30", "1430", "agora", "meio-dia" e "meia-noite".
 * "24:00" não existe (como no nativo, o dia vai até 23:59).
 */
export function parseTimeText(text: string, ctx: TimeParseContext = {}): ParsedValue {
  const raw = fold(text)
  if (!raw) return { kind: 'empty' }
  let value: string
  if (raw === 'agora') {
    const now = normalizeTime(ctx.now)
    if (!now) return { kind: 'invalid', reason: 'format' }
    value = now
  } else if (TIME_WORDS[raw]) {
    value = TIME_WORDS[raw]!
  } else {
    const parts = readTimeParts(raw)
    if (parts === 'format') return { kind: 'invalid', reason: 'format' }
    if (parts.hour > 23 || parts.minute > 59) return { kind: 'invalid', reason: 'value' }
    value = toTime(parts.hour, parts.minute)
  }
  return { kind: 'value', value, range: rangeOf(value, timeBound(ctx.min), timeBound(ctx.max)) }
}

/**
 * "14:30" ou "1430": horário inteiro, grava sem esperar o Enter. Só com 2
 * dígitos na hora: trocar a hora de "09:30" passa por "1:30" no meio da edição.
 */
export function isCompleteTimeText(text: string): boolean {
  const raw = fold(text)
  return /^\d{2}:\d{2}$/.test(raw) || /^\d{4}$/.test(raw)
}

/**
 * Intervalo da lista de sugestões, em minutos. `step` vem em SEGUNDOS, como no
 * nativo. Passo menor que 5 min (o nativo usa 60 s por padrão) daria uma lista
 * de 1440 itens: aí a lista anda de 15 em 15 e o campo aceita qualquer minuto
 * digitado.
 */
export function suggestionStepMinutes(stepSeconds?: number | string | null): number {
  const s = Number(stepSeconds)
  if (!Number.isFinite(s) || s < 300) return 15
  return Math.round(s / 60)
}

export function timeSuggestions(stepMinutes: number, min?: string | null, max?: string | null): string[] {
  const step = Math.max(1, Math.round(stepMinutes))
  const lo = timeBound(min)
  const hi = timeBound(max)
  const list: string[] = []
  for (let m = 0; m < 1440; m += step) {
    const t = minutesToTime(m)
    if (rangeOf(t, lo, hi) === 'ok') list.push(t)
  }
  return list
}

/** A sugestão mais perto do horário (para a lista abrir no lugar certo). */
export function nearestTime(list: readonly string[], value: string): string | null {
  if (!list.length || !splitTime(value)) return list[0] ?? null
  const target = timeToMinutes(value)
  let best = list[0]!
  let bestDiff = Infinity
  for (const t of list) {
    const diff = Math.abs(timeToMinutes(t) - target)
    if (diff < bestDiff) {
      best = t
      bestDiff = diff
    }
  }
  return best
}

export function timeRangeMessage(range: RangeCheck, min?: string | null, max?: string | null): string {
  if (range === 'min' && min) return `Escolha um horário a partir de ${normalizeTime(min)}.`
  if (range === 'max' && max) return `Escolha um horário até ${normalizeTime(max)}.`
  return ''
}

export function timeErrorMessage(reason: 'format' | 'value'): string {
  return reason === 'value' ? 'Esse horário não existe.' : 'Não entendi o horário. Use hh:mm.'
}

// ── Data e hora ────────────────────────────────────────────────────────────

const ISO_DATETIME = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d{1,3})?)?$/

/**
 * Valor do `datetime-local` em partes. Aceita segundos (o nativo aceita) e
 * devolve a hora como 'HH:MM'. Fora do formato, as duas partes vazias.
 */
export function splitDateTime(value: string | null | undefined): { date: string; time: string } {
  const match = ISO_DATETIME.exec(value ?? '')
  if (!match || !isIsoDate(match[1]) || !splitTime(match[2])) return { date: '', time: '' }
  return { date: match[1]!, time: match[2]! }
}

/** Junta as partes; sem as duas, '' (como o nativo com um pedaço em branco). */
export function joinDateTime(date: string, time: string): string {
  return isIsoDate(date) && isTime(time) ? `${date}T${time}` : ''
}

/**
 * Data e hora digitadas (ou coladas) de uma vez no campo de data:
 * "2026-12-15T14:30", "2026-12-15 14:30", "15/12/2026 14:30" e
 * "15/12 às 14h". Devolve as duas partes ou `null`.
 */
export function parseDateTimeText(text: string, today: string): { date: string; time: string } | null {
  const raw = fold(text)
  if (!raw) return null
  const iso = /^(\d{4}-\d{2}-\d{2})[t\s](\d{2}:\d{2})(?::\d{2}(?:\.\d{1,3})?)?$/.exec(raw)
  if (iso) {
    const time = normalizeTime(iso[2])
    return isIsoDate(iso[1]) && time ? { date: iso[1]!, time } : null
  }
  // A hora precisa de ":" ou "h": "15 12" é dia 15/12, não dia 15 às 12h.
  const pair = /^([^\s,]+)(?:\s*,\s*|\s+)(?:as\s+)?(\d{1,2}(?::\d{1,2}|\s*h(?:\d{1,2})?))$/.exec(raw)
  if (!pair) return null
  const date = parseDateText(pair[1]!, { today })
  const time = parseTimeText(pair[2]!)
  if (date.kind !== 'value' || time.kind !== 'value') return null
  return { date: date.value, time: time.value }
}

/**
 * `min`/`max` do `datetime-local` em limites de cada parte: a data sempre;
 * a hora só no dia do limite.
 */
export function dateTimeLimits(
  min: string | null | undefined,
  max: string | null | undefined,
  date: string,
): { dateMin: string | null; dateMax: string | null; timeMin: string | null; timeMax: string | null } {
  const lo = splitDateTime(min)
  const hi = splitDateTime(max)
  return {
    dateMin: lo.date || null,
    dateMax: hi.date || null,
    timeMin: lo.date && date === lo.date ? lo.time : null,
    timeMax: hi.date && date === hi.date ? hi.time : null,
  }
}
