import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { hasSession } from '@/composables/useSession'
import { isStatus } from '@/service/finance/finance-service'
import { getFinanceHours, launchHours, undoLaunchHours, type LaunchItem } from '@/service/finance/finance-hours'
import { addMonths, currentYm } from '../../finance-labels'

/**
 * Consultas de Horas por empresa. Chave `['finance', 'hours', mês]`: entra no
 * `invalidateFinance()` do módulo. Lançar e desfazer invalidam o módulo
 * inteiro (o lançamento aparece em Lançamentos, Visão geral e Ano).
 */
export const hoursKey = (month: string) => ['finance', 'hours', month] as const

const retry = (count: number, error: unknown) => count < 1 && !isStatus(error, 400, 401, 403, 404)

export function useFinanceHours(month: MaybeRefOrGetter<string>, enabled: MaybeRefOrGetter<boolean>) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: computed(() => hoursKey(toValue(month))),
    queryFn: () => getFinanceHours(toValue(month)),
    enabled: computed(() => hasSession.value && toValue(enabled)),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    retry,
  })

  // Sem espera visível (spec 09, X4): o mês anterior (o fechamento) já fica pronto.
  watch(
    () => [query.data.value?.month, toValue(enabled)] as const,
    ([loaded, on]) => {
      if (!loaded || !on) return
      const prev = addMonths(loaded, -1)
      void queryClient.prefetchQuery({ queryKey: hoursKey(prev), queryFn: () => getFinanceHours(prev), staleTime: 30_000 })
      const next = addMonths(loaded, 1)
      if (next <= currentYm()) {
        void queryClient.prefetchQuery({ queryKey: hoursKey(next), queryFn: () => getFinanceHours(next), staleTime: 30_000 })
      }
    },
    { immediate: true },
  )

  return query
}

export function useHoursLaunch() {
  const queryClient = useQueryClient()
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['finance'] })
  const launch = useMutation({
    mutationFn: (v: { month: string; companyIds: string[] }) => launchHours(v.month, v.companyIds),
    onSettled: refresh,
  })
  const undo = useMutation({
    mutationFn: (v: { month: string; items: LaunchItem[] }) =>
      undoLaunchHours(
        v.month,
        v.items.map((i) => ({ entryId: i.entryId, previous: i.previous })),
      ),
    onSettled: refresh,
  })
  return { launch, undo }
}
