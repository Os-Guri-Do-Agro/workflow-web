import { QueryClient } from '@tanstack/vue-query'

/** Status HTTP de um erro do axios (ou `undefined` sem resposta: rede caiu). */
function statusOf(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status
}

/**
 * QueryClient único do app. Antes ele era criado por dentro do VueQueryPlugin,
 * o que impedia qualquer código fora de componente (logout, troca de empresa,
 * sincronização por socket) de mexer no cache. Com a instância exportada aqui,
 * `main.ts` passa ela pro plugin e o resto do app importa a mesma.
 *
 * Padrões (spec central/09, X4: "sem espera visível"):
 * - `staleTime` 2 min: dado em cache aparece na hora e só se atualiza por trás
 *   quando passou do prazo (consulta que precisa de mais frescor declara o seu);
 * - `gcTime` 30 min: voltar para uma tela vista há pouco não mostra esqueleto,
 *   mesmo depois de um tempo em outras telas;
 * - `retry`: erro 4xx não se repete (era 1 s + 2 s + 4 s de esqueleto antes de
 *   mostrar "sem acesso" ou "não encontrado"); rede e 5xx tentam mais 2 vezes;
 * - lista com filtro usa `placeholderData: keepPreviousData` (ver
 *   `composables/ux/query.ts`), para trocar de filtro sem piscar a lista.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,
      gcTime: 1000 * 60 * 30,
      retry: (failureCount, error) => {
        const status = statusOf(error)
        if (status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429) return false
        return failureCount < 2
      },
      // Voltar pra aba precisa trazer dado fresco. O staleTime de 2min segura a
      // tempestade: só refaz o fetch de query que já passou do prazo.
      refetchOnWindowFocus: true,
      // Rede voltou: o navegador avisa e as queries montadas se atualizam.
      refetchOnReconnect: true,
    },
    mutations: {
      // Escrita não se repete sozinha: quem decide é a pessoa ("Tentar de novo").
      retry: 0,
    },
  },
})
