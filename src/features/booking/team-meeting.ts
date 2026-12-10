/**
 * Apoio puro da aba "Com o time" (spec central/06). Datas sempre no fuso de
 * quem marca (o que a API devolve em `timezone`), nunca a hora da máquina.
 */
import type {
  TeamAvailabilityPerson,
  TeamCalendarState,
  TeamMissReason,
  TeamSlot,
  TeamWindow,
} from '@/service/booking/team-meeting-service'
import { dateKeyInZone, formatDateKey, formatTime, relativeDayLabel } from './booking-time'

export const WINDOW_OPTIONS: Array<{ key: TeamWindow; label: string }> = [
  { key: 'today', label: 'Hoje' },
  { key: 'week', label: 'Esta semana' },
  { key: 'two_weeks', label: '2 semanas' },
]

export const DURATION_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '1 h' },
  { value: 90, label: '1 h 30' },
  { value: 120, label: '2 h' },
]

/**
 * Teclado num grupo de opções (radiogroup ou tablist, spec central/09, X8):
 * setas andam (e dão a volta), Home e End vão às pontas. Devolve o índice
 * novo, ou null quando a tecla não é de navegação.
 */
export function rovingIndex(key: string, index: number, count: number): number | null {
  if (count <= 0) return null
  const from = index < 0 ? 0 : index
  if (key === 'ArrowRight' || key === 'ArrowDown') return (from + 1) % count
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (from - 1 + count) % count
  if (key === 'Home') return 0
  if (key === 'End') return count - 1
  return null
}

/** Frase de quem não tem a agenda do Google na conta (T8). */
export function calendarNote(state: TeamCalendarState): string | null {
  if (state === 'none') return 'Sem agenda conectada: só o horário de trabalho conta'
  if (state === 'unavailable') return 'A agenda do Google não respondeu agora: só o horário de trabalho conta'
  return null
}

/** O aviso de quem está sem a agenda do Google, numa frase (T8). */
export function calendarSentence(state: TeamCalendarState, name: string, isMe: boolean): string | null {
  if (state === 'none') {
    return `${isMe ? 'Você está' : `${name} está`} sem agenda conectada: só o horário de trabalho conta.`
  }
  if (state === 'unavailable') {
    return `${isMe ? 'Sua agenda do Google' : `A agenda do Google de ${name}`} não respondeu agora: só o horário de trabalho conta.`
  }
  return null
}

export function missReasonLabel(reason: TeamMissReason): string {
  return reason === 'busy' ? 'ocupado' : 'fora do horário'
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** "Letícia", "Letícia e Ana", "Letícia, Ana e Marcel", "Letícia, Ana e mais 2". */
export function joinNames(names: string[], max = 3): string {
  const list = names.filter(Boolean)
  if (list.length <= 1) return list[0] ?? ''
  if (list.length <= max) return `${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}`
  return `${list.slice(0, max - 1).join(', ')} e mais ${list.length - (max - 1)}`
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

/** Título sugerido (editável no diálogo). */
export function defaultTitle(names: string[]): string {
  const first = names.map(firstName)
  return first.length ? `Reunião com ${joinNames(first)}` : 'Reunião com o time'
}

/** "Hoje", "Amanhã" ou "Ter., 15 de dez." */
export function dayLabel(instant: string, timeZone: string): string {
  return capitalize(relativeDayLabel(instant, timeZone))
}

/** "14:00 às 14:30". */
export function rangeLabel(start: string, end: string, timeZone: string): string {
  return `${formatTime(start, timeZone)} às ${formatTime(end, timeZone)}`
}

export interface SlotDay<T extends TeamSlot = TeamSlot> {
  key: string
  label: string
  /** "terça-feira, 15 de dezembro" (para leitor de tela). */
  long: string
  slots: T[]
}

/** Horários agrupados pela data civil de quem marca, na ordem que vieram. */
export function groupByDay<T extends TeamSlot>(slots: T[], timeZone: string): SlotDay<T>[] {
  const days: SlotDay<T>[] = []
  for (const slot of slots) {
    const key = dateKeyInZone(slot.start, timeZone)
    let day = days.find((d) => d.key === key)
    if (!day) {
      day = {
        key,
        label: dayLabel(slot.start, timeZone),
        long: formatDateKey(key),
        slots: [],
      }
      days.push(day)
    }
    day.slots.push(slot)
  }
  return days
}

/** Quem fica fora do expediente nesse horário, pelo nome. */
export function outsideNames(slot: TeamSlot, people: TeamAvailabilityPerson[], meId: string): string[] {
  return slot.outside.map((id) =>
    id === meId ? 'você' : firstName(people.find((p) => p.id === id)?.name ?? 'alguém'),
  )
}

/** Hora local de cada pessoa num fuso diferente do de quem marca ("Rui: 17:00"). */
export function localTimes(
  start: string,
  people: TeamAvailabilityPerson[],
  timeZone: string,
): Array<{ id: string; name: string; time: string }> {
  return people
    .filter((p) => p.timezone !== timeZone && formatTime(start, p.timezone) !== formatTime(start, timeZone))
    .map((p) => ({ id: p.id, name: firstName(p.name), time: formatTime(start, p.timezone) }))
}
