import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import { keepPreviousData } from '@tanstack/vue-query'

/**
 * Padrões de consulta para listas com filtro (spec central/09, X4).
 *
 * Trocar de filtro, de mês ou de página cria uma chave nova; sem isto o Vue
 * Query devolve `data: undefined` até a resposta chegar e a lista some e volta
 * (pisca o esqueleto). Com `keepPreviousData` a lista anterior fica na tela e a
 * nova entra no lugar quando chega.
 *
 *   const lista = useQuery({
 *     ...FILTERED_LIST,
 *     queryKey: computed(() => ['finance', 'entries', filtros.value]),
 *     queryFn: () => financeService.entries(filtros.value),
 *   })
 *   const atualizando = isRefreshingList(lista)   // fio de progresso discreto no topo da lista
 *
 * Use `isLoading` (não `isFetching`) para decidir o esqueleto: com dado
 * anterior na tela, não há esqueleto, só o indicador discreto.
 */
export const FILTERED_LIST = {
  placeholderData: keepPreviousData,
} as const

/** Mostrando a lista do filtro anterior enquanto a nova chega? */
export function isRefreshingList(query: {
  isPlaceholderData: MaybeRefOrGetter<boolean>
  isFetching: MaybeRefOrGetter<boolean>
}): ComputedRef<boolean> {
  return computed(() => toValue(query.isPlaceholderData) && toValue(query.isFetching))
}

export { keepPreviousData }
