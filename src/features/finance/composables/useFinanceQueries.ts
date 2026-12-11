import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { FILTERED_LIST } from '@/composables/ux/query'
import { hasSession } from '@/composables/useSession'
import {
  getMyNotes,
  getNote,
  getSettings,
  getSummary,
  getTeamOverview,
  getYear,
  isStatus,
  listBudgets,
  listEntries,
  listMembers,
  listRecurring,
  listTeamNotes,
  listTrash,
} from '@/service/finance/finance-service'
import type { EntryFilter, NoteStatus } from '@/service/finance/finance-types'

/**
 * Queries do módulo Financeiro. Chave SEMPRE `['finance', '<área>', ...]`:
 * depois de qualquer escrita, `invalidateFinance()` refaz o módulo inteiro
 * (inclusive o `['finance', 'me']`, que carrega os contadores do menu).
 */
export const financeKeys = {
  all: ['finance'] as const,
  entries: (f: EntryFilter) => ['finance', 'entries', f] as const,
  trash: (ids: string[]) => ['finance', 'trash', ids] as const,
  summary: (ids: string[], month: string) => ['finance', 'summary', ids, month] as const,
  year: (ids: string[], year: number) => ['finance', 'year', ids, year] as const,
  recurring: (ids: string[]) => ['finance', 'recurring', ids] as const,
  budgets: (companyId: string, year: number) => ['finance', 'budgets', companyId, year] as const,
  settings: (companyId: string) => ['finance', 'settings', companyId] as const,
  members: (companyId: string) => ['finance', 'members', companyId] as const,
  team: ['finance', 'team'] as const,
  myNotes: (year: number) => ['finance', 'my-notes', year] as const,
  notes: (ids: string[], competence: string, status: string) => ['finance', 'notes', ids, competence, status] as const,
  note: (id: string) => ['finance', 'note', id] as const,
}

type Getter<T> = MaybeRefOrGetter<T>

/** 4xx não melhora repetindo (sem acesso, sem módulo); rede e 5xx tentam mais uma vez. */
const retry = (count: number, error: unknown) => count < 1 && !isStatus(error, 400, 401, 403, 404, 409, 413)

function on(enabled: Getter<boolean>) {
  return computed(() => hasSession.value && toValue(enabled))
}

/**
 * Fábricas de consulta (chave + função + tempo de validade): a MESMA usada pelo
 * composable da tela e pelo pré-carregamento da rota (`finance-prefetch.ts`,
 * spec central/09, X4). Mudou aqui, mudou nos dois.
 */
export const financeQuery = {
  entries: (f: EntryFilter) => ({ queryKey: financeKeys.entries(f), queryFn: () => listEntries(f), retry, staleTime: 15_000 }),
  summary: (ids: string[], month: string) => ({
    queryKey: financeKeys.summary(ids, month),
    queryFn: () => getSummary(ids, month),
    retry,
    staleTime: 15_000,
  }),
  year: (ids: string[], year: number) => ({ queryKey: financeKeys.year(ids, year), queryFn: () => getYear(ids, year), retry, staleTime: 30_000 }),
  recurring: (ids: string[]) => ({ queryKey: financeKeys.recurring(ids), queryFn: () => listRecurring(ids), retry, staleTime: 15_000 }),
  budgets: (companyId: string, year: number) => ({
    queryKey: financeKeys.budgets(companyId, year),
    queryFn: () => listBudgets(companyId, year),
    retry,
    staleTime: 30_000,
  }),
  myNotes: (year: number) => ({ queryKey: financeKeys.myNotes(year), queryFn: () => getMyNotes(year), retry, staleTime: 15_000 }),
  teamNotes: (ids: string[], competence: string, status: NoteStatus | null) => ({
    queryKey: financeKeys.notes(ids, competence, status ?? 'all'),
    queryFn: () => listTeamNotes({ companyIds: ids, competence, status }),
    retry,
    staleTime: 15_000,
  }),
}

/** Lista com filtro (X4): trocar filtro, mês ou página mantém a lista anterior até a nova chegar. */
export function useEntries(filter: Getter<EntryFilter>, enabled: Getter<boolean> = true) {
  return useQuery({
    ...FILTERED_LIST,
    queryKey: computed(() => financeKeys.entries(toValue(filter))),
    queryFn: () => listEntries(toValue(filter)),
    enabled: on(() => toValue(enabled) && toValue(filter).companyIds.length > 0),
    retry,
    staleTime: 15_000,
  })
}

export function useTrash(ids: Getter<string[]>, enabled: Getter<boolean>) {
  return useQuery({
    queryKey: computed(() => financeKeys.trash(toValue(ids))),
    queryFn: () => listTrash(toValue(ids)),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    retry,
  })
}

export function useSummary(ids: Getter<string[]>, month: Getter<string>, enabled: Getter<boolean> = true) {
  return useQuery({
    ...FILTERED_LIST,
    queryKey: computed(() => financeKeys.summary(toValue(ids), toValue(month))),
    queryFn: () => getSummary(toValue(ids), toValue(month)),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    retry,
    staleTime: 15_000,
  })
}

export function useYear(ids: Getter<string[]>, year: Getter<number>, enabled: Getter<boolean> = true) {
  return useQuery({
    ...FILTERED_LIST,
    queryKey: computed(() => financeKeys.year(toValue(ids), toValue(year))),
    queryFn: () => getYear(toValue(ids), toValue(year)),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    retry,
    staleTime: 30_000,
  })
}

/** Lista com filtro (empresas): trocar a escolha não pisca. */
export function useRecurring(ids: Getter<string[]>, enabled: Getter<boolean> = true) {
  return useQuery({
    ...FILTERED_LIST,
    queryKey: computed(() => financeKeys.recurring(toValue(ids))),
    queryFn: () => listRecurring(toValue(ids)),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    retry,
    staleTime: 15_000,
  })
}

export function useBudgets(companyId: Getter<string>, year: Getter<number>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.budgets(toValue(companyId), toValue(year))),
    queryFn: () => listBudgets(toValue(companyId), toValue(year)),
    enabled: on(() => toValue(enabled) && !!toValue(companyId)),
    ...FILTERED_LIST,
    retry,
    staleTime: 30_000,
  })
}

export function useSettings(companyId: Getter<string>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.settings(toValue(companyId))),
    queryFn: () => getSettings(toValue(companyId)),
    enabled: on(() => toValue(enabled) && !!toValue(companyId)),
    retry,
    staleTime: 5 * 60_000,
  })
}

export function useMembers(companyId: Getter<string>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.members(toValue(companyId))),
    queryFn: () => listMembers(toValue(companyId)),
    enabled: on(() => toValue(enabled) && !!toValue(companyId)),
    retry,
    staleTime: 30_000,
  })
}

/** Equipe de todas as empresas em que a pessoa mexe (visão "Todas as empresas" de Configurações). */
export function useTeamOverview(enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: financeKeys.team,
    queryFn: getTeamOverview,
    enabled: on(enabled),
    retry,
    staleTime: 30_000,
  })
}

export function useMyNotes(year: Getter<number>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.myNotes(toValue(year))),
    queryFn: () => getMyNotes(toValue(year)),
    enabled: on(enabled),
    ...FILTERED_LIST,
    retry,
    staleTime: 15_000,
  })
}

/** Lista com filtro (empresas, competência, situação): trocar filtro não pisca. */
export function useTeamNotes(
  ids: Getter<string[]>,
  competence: Getter<string>,
  status: Getter<NoteStatus | null>,
  enabled: Getter<boolean> = true,
) {
  return useQuery({
    queryKey: computed(() => financeKeys.notes(toValue(ids), toValue(competence), toValue(status) ?? 'all')),
    queryFn: () => listTeamNotes({ companyIds: toValue(ids), competence: toValue(competence), status: toValue(status) }),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    ...FILTERED_LIST,
    retry,
    staleTime: 15_000,
  })
}

export function useNoteDetail(id: Getter<string | null>) {
  return useQuery({
    queryKey: computed(() => financeKeys.note(toValue(id) ?? '-')),
    queryFn: () => getNote(toValue(id)!),
    enabled: on(() => !!toValue(id)),
    retry,
    staleTime: 10_000,
  })
}

/**
 * Chave que lê o livro único: o módulo inteiro (`['finance', ...]`) e o que a
 * ala lê do mesmo livro (`['marketing', grupo, 'finance', ...]`: o bloco
 * Marketing do Orçamento, as opções do diálogo). Spec central/14.
 */
export function isBookKey(key: readonly unknown[]): boolean {
  return key[0] === 'finance' || (key[0] === 'marketing' && key[2] === 'finance')
}

/** Depois de qualquer escrita: o módulo inteiro (e os contadores do menu) e o financeiro da ala. */
export function useFinanceInvalidate() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ predicate: (q) => isBookKey(q.queryKey) })
}
