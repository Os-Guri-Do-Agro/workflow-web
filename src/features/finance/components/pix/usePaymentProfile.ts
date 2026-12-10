import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { hasSession } from '@/composables/useSession'
import { isStatus } from '@/service/finance/finance-service'
import { getMyPaymentProfile, getNotePix } from '@/service/finance/finance-pix'

/**
 * Dados de recebimento da pessoa e o Pix da nota (spec central/04). As chaves
 * começam por `['finance', ...]`: toda escrita do módulo (pagar, conferir)
 * invalida junto.
 */
export const paymentKeys = {
  mine: ['finance', 'payment-profile'] as const,
  pix: (noteId: string) => ['finance', 'pix', noteId] as const,
}

const retry = (count: number, error: unknown) => count < 1 && !isStatus(error, 400, 401, 403, 404, 409)

export function useMyPaymentProfile(enabled: MaybeRefOrGetter<boolean> = true) {
  return useQuery({
    queryKey: paymentKeys.mine,
    queryFn: () => getMyPaymentProfile(false),
    enabled: computed(() => hasSession.value && toValue(enabled)),
    retry,
    staleTime: 60_000,
  })
}

/** O Pix só é pedido quando a nota está Conferida e a pessoa tem os dados. */
export function useNotePix(noteId: MaybeRefOrGetter<string | null>, enabled: MaybeRefOrGetter<boolean>) {
  return useQuery({
    queryKey: computed(() => paymentKeys.pix(toValue(noteId) ?? '-')),
    queryFn: () => getNotePix(toValue(noteId)!),
    enabled: computed(() => hasSession.value && !!toValue(noteId) && toValue(enabled)),
    retry,
    // O payload não muda para a mesma nota; refazer à toa só enche o histórico.
    staleTime: 5 * 60_000,
  })
}

export function usePaymentInvalidate() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: paymentKeys.mine })
}
