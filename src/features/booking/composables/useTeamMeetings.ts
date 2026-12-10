import { computed, type Ref } from 'vue'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  teamMeetingService,
  type CreateTeamMeetingInput,
  type TeamAvailabilityParams,
} from '@/service/booking/team-meeting-service'
import { bookingKeys } from './useBookingSettings'

/**
 * Tudo debaixo de `['booking', 'team']`: o `useBookingRealtime` da view
 * invalida `['booking']` quando chega `booking:changed` (a API emite esse
 * evento para todos os envolvidos numa reunião com o time).
 */
export const teamKeys = {
  all: [...bookingKeys.all, 'team'] as const,
  people: [...bookingKeys.all, 'team', 'people'] as const,
  meetings: [...bookingKeys.all, 'team', 'meetings'] as const,
}

export function useTeamPeople() {
  return useQuery({
    queryKey: teamKeys.people,
    queryFn: () => teamMeetingService.people(),
    staleTime: 5 * 60_000,
  })
}

/**
 * Horários em comum. A chave leva os parâmetros inteiros (pessoas em ordem
 * estável); trocar a duração mantém a lista anterior na tela até a nova chegar.
 */
export function useTeamAvailability(params: Ref<TeamAvailabilityParams>) {
  const key = computed(() => ({
    ...params.value,
    people: [...params.value.people].sort(),
  }))
  return useQuery({
    queryKey: [...teamKeys.all, 'availability', key] as const,
    queryFn: () => teamMeetingService.availability(key.value),
    enabled: computed(() => key.value.people.length > 0),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: false,
  })
}

export function useTeamMeetingsList() {
  return useQuery({
    queryKey: teamKeys.meetings,
    queryFn: () => teamMeetingService.list(),
    staleTime: 15_000,
  })
}

export function useCreateTeamMeeting() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: CreateTeamMeetingInput) => teamMeetingService.create(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: teamKeys.all }),
  })
}

export function useCancelTeamMeeting() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => teamMeetingService.cancel(id),
    onSettled: () => queryClient.invalidateQueries({ queryKey: teamKeys.all }),
  })
}
