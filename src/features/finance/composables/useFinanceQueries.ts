import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { hasSession } from '@/composables/useSession'
import {
  getMyNotes,
  getNote,
  getSettings,
  getSummary,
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

export function useEntries(filter: Getter<EntryFilter>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.entries(toValue(filter))),
    queryFn: () => listEntries(toValue(filter)),
    enabled: on(() => toValue(enabled) && toValue(filter).companyIds.length > 0),
    placeholderData: keepPreviousData,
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
    queryKey: computed(() => financeKeys.summary(toValue(ids), toValue(month))),
    queryFn: () => getSummary(toValue(ids), toValue(month)),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    placeholderData: keepPreviousData,
    retry,
    staleTime: 15_000,
  })
}

export function useYear(ids: Getter<string[]>, year: Getter<number>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.year(toValue(ids), toValue(year))),
    queryFn: () => getYear(toValue(ids), toValue(year)),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    placeholderData: keepPreviousData,
    retry,
    staleTime: 30_000,
  })
}

export function useRecurring(ids: Getter<string[]>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.recurring(toValue(ids))),
    queryFn: () => listRecurring(toValue(ids)),
    enabled: on(() => toValue(enabled) && toValue(ids).length > 0),
    placeholderData: keepPreviousData,
    retry,
    staleTime: 15_000,
  })
}

export function useBudgets(companyId: Getter<string>, year: Getter<number>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.budgets(toValue(companyId), toValue(year))),
    queryFn: () => listBudgets(toValue(companyId), toValue(year)),
    enabled: on(() => toValue(enabled) && !!toValue(companyId)),
    placeholderData: keepPreviousData,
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

export function useMyNotes(year: Getter<number>, enabled: Getter<boolean> = true) {
  return useQuery({
    queryKey: computed(() => financeKeys.myNotes(toValue(year))),
    queryFn: () => getMyNotes(toValue(year)),
    enabled: on(enabled),
    placeholderData: keepPreviousData,
    retry,
    staleTime: 15_000,
  })
}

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
    placeholderData: keepPreviousData,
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

/** Depois de qualquer escrita: o módulo inteiro (e os contadores do menu). */
export function useFinanceInvalidate() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: financeKeys.all })
}
