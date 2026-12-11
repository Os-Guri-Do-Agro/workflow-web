import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/vue-query'
import axios from 'axios'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { hasSession } from '@/composables/useSession'
import { getFinanceOptions, getFinanceSummary, listBudgets } from '@/service/marketing/marketing-finance'

/**
 * Consultas da API da ala que o Financeiro ainda usa (spec central/14): o
 * orçamento do Marketing (U3, continua na ala) e as opções do lançamento de
 * marketing (categorias da ala, campanhas, ativações, parceiros e cards). Os
 * lançamentos, recorrentes e o ano da ala são o livro único (`/finance/*`).
 *
 * Chave SEMPRE `['marketing', groupId, 'finance', ...]`: o socket
 * `marketing:changed` invalida o grupo inteiro, e o `useFinanceInvalidate` do
 * Financeiro (`isBookKey`) também refaz estas depois de uma escrita no livro.
 */
export const financeKeys = {
  all: (g: string) => ['marketing', g, 'finance'] as const,
  summary: (g: string, month: string, brand: string | null) =>
    ['marketing', g, 'finance', 'summary', month, brand ?? 'all'] as const,
  budgets: (g: string, year: number, brand: string | null) =>
    ['marketing', g, 'finance', 'budgets', year, brand ?? 'all'] as const,
  options: (g: string) => ['marketing', g, 'finance', 'options'] as const,
}

/** 403 do financeiro (Dono tirou o Visualizador): a tela troca pelo aviso. */
export function isForbidden(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 403
}

const noRetryOn403 = (count: number, error: unknown) => !isForbidden(error) && count < 2

type Getter<T> = MaybeRefOrGetter<T>

export function useFinanceSummary(groupId: Getter<string>, month: Getter<string>, brand: Getter<string | null>, enabled: Getter<boolean>) {
  return useQuery({
    queryKey: computed(() => financeKeys.summary(toValue(groupId), toValue(month), toValue(brand))),
    queryFn: () => getFinanceSummary(toValue(groupId), toValue(month), toValue(brand)),
    enabled: computed(() => hasSession.value && toValue(enabled)),
    placeholderData: keepPreviousData,
    retry: noRetryOn403,
    staleTime: 15_000,
  })
}

export function useFinanceBudgets(groupId: Getter<string>, year: Getter<number>, brand: Getter<string | null>, enabled: Getter<boolean>) {
  return useQuery({
    queryKey: computed(() => financeKeys.budgets(toValue(groupId), toValue(year), toValue(brand))),
    queryFn: () => listBudgets(toValue(groupId), toValue(year), toValue(brand)),
    enabled: computed(() => hasSession.value && toValue(enabled)),
    retry: noRetryOn403,
    staleTime: 30_000,
  })
}

export function useFinanceOptions(groupId: Getter<string>, enabled: Getter<boolean>) {
  return useQuery({
    queryKey: computed(() => financeKeys.options(toValue(groupId))),
    queryFn: () => getFinanceOptions(toValue(groupId)),
    enabled: computed(() => hasSession.value && toValue(enabled)),
    retry: noRetryOn403,
    staleTime: 5 * 60_000,
  })
}

/** Depois de qualquer escrita: tudo do financeiro do grupo (e o painel da ala). */
export function useFinanceInvalidate(groupId: Getter<string>) {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: financeKeys.all(toValue(groupId)) })
}
