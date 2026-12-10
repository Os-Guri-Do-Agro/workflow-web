import type {
  EntryKind,
  EntryStatus,
  ExpectedStatus,
  FinanceRole,
  NoteStatus,
} from '@/service/finance/finance-types'
import { addMonths, currentYm, monthLabel, todayYmd } from '../marketing/finance/finance-format'
import { formatCents } from '../marketing/marketing-labels'

/**
 * Rótulos, cores de sinal e formatos do módulo Financeiro (front). Datas e
 * meses seguem Brasília (`finance-format` da ala, o mesmo "hoje" da API).
 */

export { addMonths, currentYm, monthLabel, todayYmd, formatCents }
export {
  dayBr,
  isYm,
  monthShort,
  monthTitle,
  MONTH_SHORT,
  centsPlain,
} from '../marketing/finance/finance-format'

export const KIND_LABEL: Record<EntryKind, string> = { EXPENSE: 'Saída', INCOME: 'Entrada' }

export function entryStatusLabel(kind: EntryKind, status: EntryStatus): string {
  if (status === 'PAID') return kind === 'INCOME' ? 'Recebido' : 'Pago'
  return kind === 'INCOME' ? 'A receber' : 'A pagar'
}

/** Os mesmos nomes dos avisos da API (`FINANCE_ROLE_LABEL`): "Responsável" e "Leitura". */
export const ROLE_LABEL: Record<FinanceRole, string> = {
  MANAGER: 'Responsável',
  VIEWER: 'Leitura',
}

/**
 * O que cada papel vê, explícito na tela da Equipe (decisão do orquestrador,
 * 10/12): a Leitura vê no caixa o lançamento do pagamento de nota (valor e
 * nome da pessoa), só não abre as notas fiscais.
 */
export const ROLE_HINT: Record<FinanceRole | 'NONE', string> = {
  MANAGER: 'Cuida do financeiro. Vê e faz tudo, inclusive as notas fiscais (com o valor de cada pessoa) e a equipe.',
  VIEWER:
    'Vê lançamentos, recorrentes, orçamento, ano e a visão geral, inclusive os pagamentos de notas às pessoas (valor e nome). Não abre as notas fiscais nem a equipe.',
  NONE: 'Sem acesso ao financeiro. Continua podendo enviar a própria nota fiscal.',
}

export const NOTE_STATUS_LABEL: Record<ExpectedStatus, string> = {
  MISSING: 'Falta enviar',
  SENT: 'Enviada',
  APPROVED: 'Conferida',
  PAID: 'Paga',
  REJECTED: 'Devolvida',
}

/**
 * Tom do chip de status (`data-tone` + `--mk-tone`, paleta de tags). Cor só
 * onde é sinal: devolvida (vermelho), falta enviar (âmbar), paga (verde, o fim
 * do caminho). Enviada e conferida ficam neutras.
 */
export const NOTE_STATUS_TONE: Record<ExpectedStatus, string | null> = {
  MISSING: 'amber',
  SENT: null,
  APPROVED: null,
  PAID: 'green',
  REJECTED: 'red',
}

/** Centavos com o sinal da direção: saída "−R$ 10,00", entrada "+R$ 10,00". */
export function signedCents(kind: EntryKind, cents: number): string {
  return `${kind === 'EXPENSE' ? '−' : '+'}${formatCents(cents)}`
}

/** Mês anterior ao de hoje (competência padrão da nota). */
export function previousYm(): string {
  return addMonths(currentYm(), -1)
}

/** Primeiro e último dia do mês 'YYYY-MM'. */
export function monthBounds(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number) as [number, number]
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` }
}

export function isYmd(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
}

function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.split('-').map(Number) as [number, number, number]
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000)
}

/** Dias de hoje (Brasília) até 'YYYY-MM-DD': negativo = já passou. */
export function daysFromToday(ymd: string): number {
  return dayNumber(ymd) - dayNumber(todayYmd())
}

/** "há 3 dias", "hoje", "em 2 dias" a partir de 'YYYY-MM-DD'. */
export function relativeDay(ymd: string): string {
  const n = daysFromToday(ymd)
  if (n === 0) return 'hoje'
  if (n === 1) return 'amanhã'
  if (n === -1) return 'ontem'
  return n > 0 ? `em ${n} dias` : `há ${-n} dias`
}

/** Data e hora do servidor (ISO) em Brasília: "05/12 às 14:20". */
export function dateTimeBr(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const date = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' })
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })
  return `${date} às ${time}`
}

/** Dia ISO do servidor em Brasília ('YYYY-MM-DD'). */
export function isoToYmd(iso: string | null | undefined): string {
  if (!iso) return ''
  if (isYmd(iso)) return iso
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** Nome de quem fez (o payload pode trazer objeto ou só o id). */
export function personName(p: { name: string } | string | null | undefined): string {
  if (!p) return ''
  return typeof p === 'string' ? '' : p.name
}

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString('pt-BR')} ${n === 1 ? one : many}`
}
