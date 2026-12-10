import type { Router } from 'vue-router'
import { prefetchQuerySafely, type RoutePrefetch } from './prefetch'

/**
 * Consultas principais das rotas mais usadas, para o pré-carregamento (X4).
 *
 * Cada entrada repete a CHAVE e a FUNÇÃO da consulta que a view usa (o composable
 * dela não pode ser chamado fora de componente). Mudou a consulta da view, mude
 * aqui; melhor ainda, a feature exporta uma fábrica de opções e esta lista (ou o
 * `meta.prefetch` da rota) passa a usar ela.
 *
 * Os serviços entram por `import()`: esta lista mora no pacote de entrada e não
 * pode puxar código de tela para ele.
 *
 * Rota que já declara `meta.prefetch` (ou exporta `prefetch` na view) ganha da
 * lista: aqui é só o padrão.
 */
const DEFAULTS: Record<string, RoutePrefetch> = {
  // Tarefas do mês: o board do mês (`useCompanyBoards`) e, com `?task=`, o
  // painel da tarefa (`useActivityDetail`).
  tasks: async ({ route, queryClient }) => {
    const month = String(route.params.month ?? '')
    const task = typeof route.query.task === 'string' ? route.query.task : ''
    const { default: quartersService } = await import('@/service/quarters/quarters-service')
    const work: Promise<unknown>[] = []
    if (month) {
      work.push(
        prefetchQuerySafely(queryClient, {
          queryKey: ['boards', month],
          queryFn: () => quartersService.getCompanyBoards(month),
        }),
      )
    }
    if (task) {
      const { default: activityService } = await import('@/service/activities/activity-service')
      work.push(
        prefetchQuerySafely(queryClient, {
          queryKey: ['activity', task],
          queryFn: () => activityService.getActivityById(task),
          staleTime: 15_000,
        }),
      )
    }
    await Promise.all(work)
  },
  // Agendamentos: o painel inteiro vem de um GET (`useBookingSettings`).
  booking: async ({ queryClient }) => {
    const { bookingService } = await import('@/service/booking/booking-service')
    await prefetchQuerySafely(queryClient, {
      queryKey: ['booking', 'overview'],
      queryFn: () => bookingService.overview(),
      staleTime: 30_000,
    })
  },
}

/** Põe o padrão em `meta.prefetch` das rotas que ainda não declararam o seu. */
export function registerRoutePrefetchers(router: Router): void {
  for (const record of router.getRoutes()) {
    const name = typeof record.name === 'string' ? record.name : ''
    const fn = DEFAULTS[name]
    if (fn && !record.meta.prefetch) record.meta.prefetch = fn
  }
}
