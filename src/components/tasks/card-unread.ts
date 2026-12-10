import { defineComponent, inject, onUnmounted, watch, type InjectionKey } from 'vue'
import { useCommentUnread } from '@/composables/useCommentUnread'

/**
 * Comentários novos no card do board (spec central/10, "Onde mostrar os não
 * lidos"). O board chama `useCommentUnread` UMA vez e entrega ao card por
 * `provide(CARD_UNREAD_KEY, unreadFor)`: assim KanbanBoard, TaskLanes e o
 * `/board` não precisam repassar prop por cada camada. A prop `unread` do card
 * ganha do que vem injetado.
 */
export interface CardUnread {
  count: number
  mentioned: boolean
}

export type CardUnreadLookup = (taskId: string) => CardUnread | null

export const CARD_UNREAD_KEY: InjectionKey<CardUnreadLookup> = Symbol('card-unread')

export function useInjectedCardUnread(): CardUnreadLookup | null {
  return inject(CARD_UNREAD_KEY, null)
}

/**
 * Uma fonte por empresa para o `/board` agregado (uma chamada por empresa, não
 * uma por card): monta o `useCommentUnread` da empresa e devolve o mapa a cada
 * mudança. Não desenha nada.
 */
export const CompanyUnreadSource = defineComponent({
  name: 'CompanyUnreadSource',
  props: {
    companyId: { type: String, required: true },
  },
  emits: {
    change: (_companyId: string, _map: Map<string, CardUnread> | null) => true,
  },
  setup(props, { emit }) {
    const { byId } = useCommentUnread(() => props.companyId)
    watch(
      byId,
      (items) => {
        const map = new Map<string, CardUnread>()
        for (const [id, item] of items) {
          if (item.count > 0) map.set(id, { count: item.count, mentioned: !!item.mentioned })
        }
        emit('change', props.companyId, map)
      },
      { immediate: true },
    )
    onUnmounted(() => emit('change', props.companyId, null))
    return () => null
  },
})
