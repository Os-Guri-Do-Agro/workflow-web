import type { ModeId } from '@/config/nav-catalog'
import type { ModesSummary } from '@/service/user/user-preferences'

/**
 * Linha de contexto ao vivo de cada cartão da escolha (spec central/01, M6).
 * Função pura: `null` = não dá para dizer (contador falhou ou ainda não
 * chegou) e a linha fica vazia, sem erro; o cartão continua.
 */

export interface FinanceBadges {
  notesToReview: number
  payablesDueToday: number
  payablesOverdue: number
  myNotesMissing: number
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const MONTHS = [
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
]

/** Mês da nota que se espera agora: a competência do mês anterior. */
export function previousMonthName(now: Date = new Date()): string {
  return MONTHS[(now.getMonth() + 11) % 12]!
}

export function boardLine(board: ModesSummary['board'] | null | undefined): string | null {
  if (!board) return null
  const { dueToday, overdue } = board
  if (dueToday > 0 && overdue > 0) return `${dueToday} para hoje, ${plural(overdue, 'atrasada', 'atrasadas')}`
  if (overdue > 0) return `${plural(overdue, 'tarefa atrasada', 'tarefas atrasadas')}`
  if (dueToday > 0) return `${plural(dueToday, 'tarefa para hoje', 'tarefas para hoje')}`
  return 'Nada atrasado'
}

export function marketingLine(marketing: ModesSummary['marketing'] | undefined, fallback: string): string | null {
  if (marketing === undefined) return null
  if (!marketing || !marketing.canApprove) return fallback
  const n = marketing.awaitingMyApproval
  if (n === 0) return 'Nada esperando sua aprovação'
  return `${plural(n, 'peça esperando', 'peças esperando')} sua aprovação`
}

export function financeLine(badges: FinanceBadges | null | undefined, now: Date = new Date()): string | null {
  if (!badges) return null
  if (badges.notesToReview > 0) return `${plural(badges.notesToReview, 'nota para conferir', 'notas para conferir')}`
  if (badges.payablesOverdue > 0) return `${plural(badges.payablesOverdue, 'conta atrasada', 'contas atrasadas')}`
  if (badges.payablesDueToday > 0) {
    return badges.payablesDueToday === 1 ? '1 conta vence hoje' : `${badges.payablesDueToday} contas vencem hoje`
  }
  if (badges.myNotesMissing === 1) return `Sua nota de ${previousMonthName(now)} ainda não foi enviada`
  if (badges.myNotesMissing > 1) return `${badges.myNotesMissing} notas suas ainda não foram enviadas`
  return 'Tudo em dia'
}

export function modeLine(
  mode: ModeId,
  data: { summary: ModesSummary | null | undefined; finance: FinanceBadges | null | undefined; marketingFallback: string },
): string | null {
  if (mode === 'all') return 'Todas as ferramentas'
  if (mode === 'board') return boardLine(data.summary?.board)
  if (mode === 'marketing') return marketingLine(data.summary ? data.summary.marketing : undefined, data.marketingFallback)
  return financeLine(data.finance)
}

/** Saudação pela hora e o primeiro nome (sem nome, só a saudação). */
export function greeting(name: string | null | undefined, now: Date = new Date()): string {
  const h = now.getHours()
  const hello = h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'
  const first = (name ?? '').trim().split(/\s+/)[0]
  return first ? `${hello}, ${first}.` : `${hello}.`
}
