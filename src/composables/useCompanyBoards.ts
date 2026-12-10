import { computed } from 'vue'
import type { Ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import quartersService from '@/service/quarters/quarters-service'

/**
 * A consulta do board do mês, fora de componente: é a MESMA chave e a mesma
 * função que o `useCompanyBoards` usa, para o pré-carregamento do link
 * (`composables/ux/route-prefetchers.ts`, spec central/09, X4) aquecer
 * exatamente o cache que a tela vai ler.
 */
export function companyBoardsQuery(monthId: string) {
  return {
    queryKey: ['boards', monthId] as const,
    queryFn: () => quartersService.getCompanyBoards(monthId),
  }
}

export function useCompanyBoards(monthId: Ref<string | null | undefined>) {
  return useQuery({
    queryKey: computed(() => companyBoardsQuery(monthId.value ?? '').queryKey),
    queryFn: () => companyBoardsQuery(monthId.value!).queryFn(),
    enabled: computed(() => !!monthId.value),
    // Voltar da tela de uma atividade remontava o board com o cache ainda
    // "fresco" (staleTime global de 2min), mostrando o estado anterior à edição.
    // A volta não mostra esqueleto: o cache aparece na hora e esta busca o
    // atualiza por trás (o esqueleto do TasksView é pela `isLoading`).
    refetchOnMount: 'always',
  })
}
