import { computed, onMounted, onUnmounted, type MaybeRefOrGetter, toValue } from 'vue'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/vue-query'
import collaborationService, {
  type CommentEntityType,
  type CommentUnreadItem,
  type CommentUnreadResult,
} from '@/service/collaboration/collaboration-service'
import realtimeService from '@/service/realtime/realtime-service'
import { getUserToken } from '@/utils/authContent'

/**
 * Comentários novos por entidade da empresa (spec central/10-comentarios), para
 * o card do board mostrar "2 novos" sem abrir a tarefa. Uma chamada por
 * empresa (`GET /comments/unread`), não uma por card.
 *
 * Atualiza sozinho: comentário de outra pessoa (socket `comment:new`) refaz a
 * contagem; abrir a tarefa (aqui ou em outra aba, `comment:read`) zera a dela
 * na hora. API sem a rota ou sem a tabela: `available` fica `false` e o card
 * não mostra nada.
 *
 * Uso: `const { countFor, mentionedFor } = useCommentUnread(() => companyId)`.
 */

const ROOT = ['comments', 'unread'] as const

export function commentUnreadKey(companyId: string | null, entityType: string) {
  return [...ROOT, companyId ?? 'active', entityType] as const
}

/** Tira uma entidade de todas as contagens em cache (ela acabou de ser lida). */
export function forgetUnread(queryClient: QueryClient, entityType: string, entityId: string): void {
  queryClient.setQueriesData<CommentUnreadResult>(
    { predicate: (q) => q.queryKey[0] === ROOT[0] && q.queryKey[1] === ROOT[1] && q.queryKey[3] === entityType },
    (old) => {
      if (!old) return old
      const items = old.items.filter((i) => i.entityId !== entityId)
      return items.length === old.items.length ? old : { ...old, items }
    },
  )
}

export function useCommentUnread(
  companyId: MaybeRefOrGetter<string | null | undefined>,
  entityType: CommentEntityType = 'ACTIVITY',
) {
  const queryClient = useQueryClient()
  const company = computed(() => toValue(companyId) ?? null)
  const key = computed(() => commentUnreadKey(company.value, entityType))

  const query = useQuery({
    queryKey: key,
    queryFn: () => collaborationService.listCommentUnread(entityType, company.value),
    staleTime: 60_000,
    // Falha de rede não mostra nada (o card só perde o "novo").
    retry: 1,
  })

  const byId = computed(() => {
    const map = new Map<string, CommentUnreadItem>()
    for (const item of query.data.value?.items ?? []) map.set(item.entityId, item)
    return map
  })

  let timer: ReturnType<typeof setTimeout> | null = null
  function refreshSoon() {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: key.value }), 800)
  }

  let unsubscribe: (() => boolean) | null = null
  onMounted(() => {
    const me = (() => {
      try {
        return (getUserToken()?.sub as string | undefined) ?? null
      } catch {
        return null
      }
    })()
    unsubscribe = realtimeService.connect({
      commentNew: (c) => {
        if (c.entityType !== entityType || c.authorId === me) return
        if (company.value && c.companyId !== company.value) return
        refreshSoon()
      },
      commentDeleted: (p) => {
        if (p.entityType === entityType) refreshSoon()
      },
      commentRead: (p) => {
        if (p.entityType === entityType) forgetUnread(queryClient, p.entityType, p.entityId)
      },
      reconnect: refreshSoon,
    })
  })
  onUnmounted(() => {
    unsubscribe?.()
    if (timer) clearTimeout(timer)
  })

  return {
    available: computed(() => query.data.value?.available === true),
    byId,
    countFor: (id: string) => byId.value.get(id)?.count ?? 0,
    mentionedFor: (id: string) => byId.value.get(id)?.mentioned ?? false,
  }
}
