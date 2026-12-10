import { onBeforeUnmount, type Ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { FILTERED_LIST } from '@/composables/ux'
import realtimeService from '@/service/realtime/realtime-service'
import {
  bookingService,
  type BookingOverview,
  type BookingScope,
  type BookingSearchParams,
  type EventTypeInput,
  type UpsertPageInput,
} from '@/service/booking/booking-service'

export const bookingKeys = {
  all: ['booking'] as const,
  overview: ['booking', 'overview'] as const,
}

/**
 * Estado do painel de Agendamentos. Toda escrita de configuração devolve o
 * overview inteiro do servidor, que vira o cache na hora: a tela nunca mostra
 * uma versão "otimista" da regra de horário que o servidor possa ter recusado.
 */
export function useBookingSettings() {
  const queryClient = useQueryClient()

  const overview = useQuery({
    queryKey: bookingKeys.overview,
    queryFn: () => bookingService.overview(),
    staleTime: 30_000,
  })

  const setOverview = (data: BookingOverview) =>
    queryClient.setQueryData(bookingKeys.overview, data)

  const savePage = useMutation({
    mutationFn: (input: UpsertPageInput) => bookingService.upsertPage(input),
    onSuccess: setOverview,
  })

  const createEventType = useMutation({
    mutationFn: (input: EventTypeInput) => bookingService.createEventType(input),
    onSuccess: setOverview,
  })

  const updateEventType = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<EventTypeInput> }) =>
      bookingService.updateEventType(id, input),
    onSuccess: setOverview,
  })

  const archiveEventType = useMutation({
    mutationFn: (id: string) => bookingService.archiveEventType(id),
    onSuccess: setOverview,
  })

  /** Reconfere a conexão com o Google agora (ignora o cache de 5 min do servidor). */
  async function recheckGoogle() {
    setOverview(await bookingService.overview(true))
  }

  return {
    overview,
    savePage,
    createEventType,
    updateEventType,
    archiveEventType,
    recheckGoogle,
  }
}

/**
 * Reunião marcada/remarcada/cancelada pela página pública: a lista e os
 * contadores de "próximas" mexem sem F5. Chamado UMA vez, pela view; os
 * componentes filhos usam `useBookingSettings` à vontade (o Vue Query
 * deduplica as queries, mas assinatura de socket não se deduplica sozinha).
 */
export function useBookingRealtime() {
  const queryClient = useQueryClient()
  const unsubscribe = realtimeService.subscribe({
    bookingChanged: () => {
      void queryClient.invalidateQueries({ queryKey: bookingKeys.all })
    },
  })
  onBeforeUnmount(unsubscribe)
}

/**
 * Reuniões do anfitrião por escopo. A chave é a mesma para quem pede o mesmo
 * escopo: o resumo do topo e a aba Reuniões dividem a lista de "próximas".
 * `enabled` segura a busca enquanto não existe página (primeiro acesso).
 */
export function useHostBookings(scope: Ref<BookingScope>, enabled: Ref<boolean> | boolean = true) {
  return useQuery({
    queryKey: [...bookingKeys.all, 'bookings', scope] as const,
    queryFn: () => bookingService.listBookings(scope.value),
    staleTime: 15_000,
    enabled,
  })
}

/**
 * Lista do painel com busca, tipo e páginas (spec central/03, C14). A chave
 * carrega os parâmetros inteiros; trocar de página mantém a anterior na tela
 * até a nova chegar (`placeholderData`), sem piscar o esqueleto.
 */
export function useBookingSearch(params: Ref<BookingSearchParams>) {
  return useQuery({
    ...FILTERED_LIST,
    queryKey: [...bookingKeys.all, 'search', params] as const,
    queryFn: () => bookingService.searchBookings(params.value),
    staleTime: 15_000,
  })
}

/** Agendas do Google do anfitrião (só quando a conexão está de pé). */
export function useGoogleCalendars(enabled: Ref<boolean>) {
  return useQuery({
    queryKey: [...bookingKeys.all, 'calendars'] as const,
    queryFn: () => bookingService.calendars(),
    staleTime: 5 * 60_000,
    enabled,
    retry: false,
  })
}
