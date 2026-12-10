import { useQueryClient } from '@tanstack/vue-query'
import type { BookingOverview } from '@/service/booking/booking-service'
import { teamMeetingService, type ShareChannel } from '@/service/booking/team-meeting-service'
import { bookingKeys } from './useBookingSettings'

/**
 * Registra que a pessoa usou o kit de divulgação (spec central/06, K2): o
 * lembrete some. Uma chamada por aba basta (o servidor grava só a primeira).
 * Nunca atrapalha a ação em si: copiar e baixar funcionam mesmo se isto falhar.
 */
let sentThisTab = false

export function useShareKit() {
  const queryClient = useQueryClient()

  function alreadyShared(): boolean {
    const data = queryClient.getQueryData<BookingOverview>(bookingKeys.overview)
    return !!data?.page?.sharedAt
  }

  async function markShared(channel: ShareChannel): Promise<void> {
    if (sentThisTab || alreadyShared()) return
    sentThisTab = true
    try {
      const { sharedAt } = await teamMeetingService.markShared(channel)
      queryClient.setQueryData<BookingOverview>(bookingKeys.overview, (old) =>
        old?.page ? { ...old, page: { ...old.page, sharedAt } } : old,
      )
    } catch {
      sentThisTab = false
    }
  }

  return { markShared }
}
