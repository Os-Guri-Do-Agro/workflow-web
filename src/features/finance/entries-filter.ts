import type { EntryFilter, EntryKind, EntryOrigin, EntrySort, EntryStatus, NoteStatus } from '@/service/finance/finance-types'
import { currentYm, isYm, isYmd, monthBounds } from './finance-labels'

/**
 * Filtros das telas do Financeiro a partir da URL. Principal: o dos Lançamentos
 * a partir da URL (`mes` ou `de`/`ate`, `tipo`,
 * `situacao`, `categoria`, `centro`, `q`, `vencidos`, `ordem`, `pagina`) e, no
 * livro único (spec central/14), `origem` (`marketing`, `notas`, `manual`) e os
 * filtros que vieram da ala: `grupo`, `campanha`, `ativacao` e `semNota=1`.
 *
 * Uma função só para a tela (`FinanceEntriesView`) e para o pré-carregamento da
 * rota (`finance-prefetch.ts`): a chave da consulta (`financeKeys.entries`) sai
 * igual nos dois, então a lista pré-carregada é a que a tela abre.
 */
export const ENTRIES_PAGE_SIZE = 50
export const ENTRY_SORTS: EntrySort[] = ['date', '-date', 'amount', '-amount', 'dueDate']

type Query = Record<string, unknown>

const text = (query: Query, key: string) => (typeof query[key] === 'string' ? (query[key] as string) : '')

// ── Parâmetros comuns das telas (os mesmos de `useMonthParam`, `useYearParam` e da tela de Notas) ──

/** Mês 'YYYY-MM' do parâmetro, ou o padrão da tela. */
export function monthFrom(query: Query, param: string, fallback: () => string): string {
  const q = query[param]
  return isYm(q) ? q : fallback()
}

/** Ano do parâmetro (2000 a 2100), ou o corrente. */
export function yearFrom(query: Query, param = 'ano'): number {
  const q = Number(query[param])
  return Number.isInteger(q) && q >= 2000 && q <= 2100 ? q : Number(currentYm().slice(0, 4))
}

const NOTE_STATUSES: NoteStatus[] = ['SENT', 'APPROVED', 'PAID', 'REJECTED']

/** Filtro de situação das Notas da equipe (`?status=`); vazio é "Todas". */
export function noteStatusFrom(query: Query): NoteStatus | null {
  const s = text(query, 'status') as NoteStatus
  return NOTE_STATUSES.includes(s) ? s : null
}

export function entriesMonth(query: Query): string {
  return monthFrom(query, 'mes', currentYm)
}

export function entriesCustomRange(query: Query): { from: string; to: string } | null {
  const from = text(query, 'de')
  const to = text(query, 'ate')
  return isYmd(from) && isYmd(to) ? { from, to } : null
}

export function entriesKind(query: Query): EntryKind | null {
  const t = text(query, 'tipo')
  return t === 'EXPENSE' || t === 'INCOME' ? t : null
}

export function entriesStatus(query: Query): EntryStatus | null {
  const s = text(query, 'situacao')
  return s === 'PAID' || s === 'PLANNED' ? s : null
}

export function entriesSort(query: Query): EntrySort {
  const o = text(query, 'ordem') as EntrySort
  return ENTRY_SORTS.includes(o) ? o : '-date'
}

export function entriesPage(query: Query): number {
  return Math.max(1, Number(text(query, 'pagina')) || 1)
}

/** `?origem=` da URL (em português) para o valor da API. */
export const ORIGIN_PARAMS: Record<string, EntryOrigin> = { marketing: 'marketing', notas: 'notes', manual: 'manual' }

/** Valor da API para o `?origem=` da URL (o inverso de `ORIGIN_PARAMS`). */
export function originParam(origin: EntryOrigin | null): string | null {
  if (!origin) return null
  return Object.keys(ORIGIN_PARAMS).find((k) => ORIGIN_PARAMS[k] === origin) ?? null
}

export function entriesOrigin(query: Query): EntryOrigin | null {
  return ORIGIN_PARAMS[text(query, 'origem')] ?? null
}

/** Filtros que vieram da ala Marketing (grupo, campanha, ativação, sem nota). */
export function entriesMarketingFilter(query: Query) {
  return {
    marketingGroupId: text(query, 'grupo') || null,
    campaignId: text(query, 'campanha') || null,
    activationId: text(query, 'ativacao') || null,
    missingInvoice: text(query, 'semNota') === '1',
  }
}

export function entriesFilterFrom(query: Query, companyIds: string[]): EntryFilter {
  const overdue = text(query, 'vencidos') === '1'
  const period = entriesCustomRange(query) ?? monthBounds(entriesMonth(query))
  return {
    companyIds,
    from: overdue ? null : period.from,
    to: overdue ? null : period.to,
    kind: entriesKind(query),
    status: entriesStatus(query),
    category: text(query, 'categoria') || null,
    costCenter: text(query, 'centro') || null,
    q: text(query, 'q') || null,
    overdue,
    page: entriesPage(query),
    pageSize: ENTRIES_PAGE_SIZE,
    sort: entriesSort(query),
    origin: entriesOrigin(query),
    ...entriesMarketingFilter(query),
  }
}
