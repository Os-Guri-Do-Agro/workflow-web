import type { ModeId } from '@/config/nav-catalog'
import type { ModesSummary } from '@/service/user/user-preferences'

/**
 * O que espera por você em cada modo, nos cartões da escolha (spec
 * central/01, M6; direção B escolhida pelo dono em 10/12). Funções PURAS
 * (testadas em `scripts/harness/nav-catalog.test.mjs`).
 *
 * Regras:
 * - Só números que a tela já tem: `GET /user/modes-summary` (Board e
 *   Marketing) e os `badges` do `GET /finance/me` (Financeiro). Nenhuma rota
 *   nova e nenhum número inventado: sem o dado, a linha não existe.
 * - `null` = não dá para dizer (contador falhou ou ainda não chegou): o cartão
 *   fica sem linha, sem erro, e continua escolhível.
 * - Zero não vira "0 alguma coisa": vira uma frase de "em dia" ("Tudo em dia",
 *   "Nada para aprovar"). Quando há números e o que é atrasado está zerado, a
 *   frase calma entra como linha a mais ("Nada atrasado").
 * - No máximo `MAX_CONTEXT_LINES` linhas, as mais urgentes primeiro. No
 *   celular as mesmas linhas viram uma só, separadas por ponto médio.
 */

export interface FinanceBadges {
  notesToReview: number
  payablesDueToday: number
  payablesOverdue: number
  myNotesMissing: number
}

/**
 * - `alert`: atrasado (número e ponto na cor de atraso);
 * - `count`: algo esperando por você (ponto na cor do modo);
 * - `calm`: em dia (ponto verde);
 * - `info`: frase que descreve o modo, sem número (ponto neutro).
 */
export type ContextTone = 'alert' | 'count' | 'calm' | 'info'

export interface ContextLine {
  /** Número em destaque, antes do texto. Sem número, a linha é só o texto. */
  count?: number
  text: string
  tone: ContextTone
}

export const MAX_CONTEXT_LINES = 3

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many)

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

/** A linha como frase ("2 tarefas atrasadas"), para quem precisa de texto puro. */
export function lineText(line: ContextLine): string {
  return line.count === undefined ? line.text : `${line.count} ${line.text}`
}

export function boardLines(board: ModesSummary['board'] | null | undefined): ContextLine[] | null {
  if (!board) return null
  const { dueToday, overdue } = board
  const lines: ContextLine[] = []
  if (overdue > 0) lines.push({ count: overdue, text: plural(overdue, 'tarefa atrasada', 'tarefas atrasadas'), tone: 'alert' })
  if (dueToday > 0) {
    // Depois de "2 tarefas atrasadas", "4 para hoje" já diz de quê.
    const text = lines.length ? 'para hoje' : plural(dueToday, 'tarefa para hoje', 'tarefas para hoje')
    lines.push({ count: dueToday, text, tone: 'count' })
  }
  if (!lines.length) return [{ text: 'Tudo em dia', tone: 'calm' }]
  if (overdue === 0) lines.push({ text: 'Nada atrasado', tone: 'calm' })
  return lines
}

/**
 * `undefined` = o resumo ainda não chegou; `null` = sem ala. Quem não aprova
 * (Editor, Visualizador) vê o que o modo tem: "nada esperando sua aprovação"
 * seria falso para quem nunca aprova.
 */
export function marketingLines(
  marketing: ModesSummary['marketing'] | undefined,
  fallback: string,
): ContextLine[] | null {
  if (marketing === undefined) return null
  if (!marketing || !marketing.canApprove) return [{ text: fallback, tone: 'info' }]
  const n = marketing.awaitingMyApproval
  if (n === 0) return [{ text: 'Nada para aprovar', tone: 'calm' }]
  return [{ count: n, text: `${plural(n, 'peça esperando', 'peças esperando')} sua aprovação`, tone: 'count' }]
}

/**
 * `ledger` = a pessoa lê lançamentos (tem papel no financeiro). Só então
 * "Nenhuma conta atrasada" quer dizer alguma coisa: para quem só envia nota,
 * contas a pagar não existem.
 */
export function financeLines(
  badges: FinanceBadges | null | undefined,
  ledger = false,
  now: Date = new Date(),
): ContextLine[] | null {
  if (!badges) return null
  const lines: ContextLine[] = []
  const { payablesOverdue, notesToReview, payablesDueToday, myNotesMissing } = badges
  if (payablesOverdue > 0) lines.push({ count: payablesOverdue, text: plural(payablesOverdue, 'conta atrasada', 'contas atrasadas'), tone: 'alert' })
  if (notesToReview > 0) lines.push({ count: notesToReview, text: plural(notesToReview, 'nota para conferir', 'notas para conferir'), tone: 'count' })
  if (payablesDueToday > 0) {
    lines.push({ count: payablesDueToday, text: plural(payablesDueToday, 'conta vence hoje', 'contas vencem hoje'), tone: 'count' })
  }
  if (myNotesMissing === 1) lines.push({ text: `Sua nota de ${previousMonthName(now)} não foi enviada`, tone: 'count' })
  else if (myNotesMissing > 1) lines.push({ count: myNotesMissing, text: 'notas suas não enviadas', tone: 'count' })
  if (!lines.length) return [{ text: 'Tudo em dia', tone: 'calm' }]
  if (ledger && payablesOverdue === 0 && lines.length < MAX_CONTEXT_LINES) lines.push({ text: 'Nenhuma conta atrasada', tone: 'calm' })
  return lines.slice(0, MAX_CONTEXT_LINES)
}

export interface ModeContextData {
  summary: ModesSummary | null | undefined
  finance: FinanceBadges | null | undefined
  /** Papel no financeiro (lê lançamentos). */
  financeLedger?: boolean
  marketingFallback: string
}

export function modeLines(mode: ModeId, data: ModeContextData, now: Date = new Date()): ContextLine[] | null {
  if (mode === 'all') return [{ text: 'Todas as ferramentas', tone: 'info' }]
  if (mode === 'board') return boardLines(data.summary?.board)
  if (mode === 'marketing') return marketingLines(data.summary ? data.summary.marketing : undefined, data.marketingFallback)
  return financeLines(data.finance, data.financeLedger ?? false, now)
}

/** Saudação pela hora e o primeiro nome (sem nome, só a saudação). */
export function greeting(name: string | null | undefined, now: Date = new Date()): string {
  const h = now.getHours()
  const hello = h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite'
  const first = (name ?? '').trim().split(/\s+/)[0]
  return first ? `${hello}, ${first}.` : `${hello}.`
}
