import { computed, onMounted, onUnmounted, ref, type MaybeRefOrGetter, toValue } from 'vue'
import { useQuery, useQueryClient, type QueryKey } from '@tanstack/vue-query'
import collaborationService, {
  type CommentEntityType,
  type CommentReadResult,
} from '@/service/collaboration/collaboration-service'
import type {
  CommentAttachment,
  CommentDeletedPayload,
  CommentPayload,
} from '@/service/realtime/realtime-service'
import realtimeService from '@/service/realtime/realtime-service'
import { getUserToken } from '@/utils/authContent'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import {
  removeComment,
  upsertComment,
  type CommentItem,
} from '@/components/collaboration/comment-thread'
import { forgetUnread } from './useCommentUnread'

/**
 * Comentários de uma entidade (spec central/10-comentarios).
 *
 * - **Vue Query** (`['comments', empresa, tipo, id]`): reabrir a tarefa mostra
 *   a conversa na hora, do cache, e atualiza por trás (X4).
 * - **Otimista** (X2): comentar, editar, apagar e reagir mudam a tela na hora
 *   pelo `setQueryData`; se a API recusar, volta e quem chamou avisa. O
 *   comentário enviado aparece com "Enviando" e, se falhar, fica com "Tentar
 *   de novo" (o `clientId` casa a confirmação com o provisório, mesmo quando o
 *   socket chega antes da resposta do POST).
 * - **Tempo real**: `comment:new|updated|deleted` entram no mesmo cache.
 */

/** Pedido de envio guardado fora do componente: fechar o painel não perde o reenvio. */
interface PendingSend {
  input: {
    entityType: CommentEntityType
    entityId: string
    body: string
    mentions: string[]
    parentId: string | null
    attachmentIds: string[]
  }
  companyId: string | null
  key: QueryKey
}
const pending = new Map<string, PendingSend>()

export function commentsKey(companyId: string | null, entityType: string, entityId: string) {
  return ['comments', companyId ?? 'active', entityType, entityId] as const
}

export interface NewComment {
  body: string
  mentions: string[]
  /** Pessoas mencionadas (nome), para o destaque do otimista. */
  mentionedUsers?: Array<{ id: string; name: string }>
  parentId?: string | null
  attachments?: CommentAttachment[]
}

export function currentCommentUser() {
  try {
    const token = getUserToken()
    if (!token) return null
    return { id: token.sub as string, name: (token.name as string) ?? '', email: (token.email as string) ?? '' }
  } catch {
    return null
  }
}

export function useComments(
  entityType: MaybeRefOrGetter<CommentEntityType>,
  entityId: MaybeRefOrGetter<string>,
  /** Empresa da entidade quando a tela mistura empresas; sem ela vale a ativa. */
  companyId?: MaybeRefOrGetter<string | null | undefined>,
) {
  const queryClient = useQueryClient()
  const workspace = useWorkspaceStore()
  const resolvedEntityType = computed(() => toValue(entityType))
  const resolvedEntityId = computed(() => toValue(entityId))
  /** Só a explícita vai no cabeçalho; sem ela o interceptor manda a ativa. */
  const explicitCompany = computed(() => toValue(companyId) ?? null)
  const scopeCompany = computed(
    () => explicitCompany.value ?? workspace.activeCompanyId ?? safeActiveCompany(),
  )
  const key = computed(() => commentsKey(scopeCompany.value, resolvedEntityType.value, resolvedEntityId.value))

  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<CommentItem[]> => {
      const list = await collaborationService.listComments(
        resolvedEntityType.value,
        resolvedEntityId.value,
        explicitCompany.value,
      )
      // O que ainda está saindo (ou falhou) continua na tela depois do refetch.
      const local = (queryClient.getQueryData<CommentItem[]>(key.value) ?? []).filter((c) => c.status)
      return local.reduce((acc, c) => upsertComment(acc, c), list as CommentItem[])
    },
    enabled: computed(() => !!resolvedEntityId.value),
    staleTime: 30_000,
  })

  const comments = computed<CommentItem[]>(() => query.data.value ?? [])
  /** Só a primeira carga (com cache, a conversa aparece na hora). */
  const loading = computed(() => query.isPending.value && !query.data.value)
  const error = computed(() => {
    const err = query.error.value
    if (!err || query.data.value) return null
    return 'Não foi possível carregar os comentários. Tente de novo.'
  })
  /** Último comentário de OUTRA pessoa que chegou pelo socket (o painel marca como lido). */
  const lastIncoming = ref<{ id: string; at: number } | null>(null)

  function setList(fn: (list: CommentItem[]) => CommentItem[], target: QueryKey = key.value) {
    queryClient.setQueryData<CommentItem[]>(target, (old) => fn(old ?? []))
  }

  // ─── Comentar (otimista) ──────────────────────────────────────────────────

  async function create(input: NewComment): Promise<void> {
    const body = input.body.trim()
    const attachments = input.attachments ?? []
    if ((!body && !attachments.length) || !resolvedEntityId.value) return
    const me = currentCommentUser()
    const clientId = `tmp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const now = new Date().toISOString()
    const temp: CommentItem = {
      id: clientId,
      clientId,
      status: 'sending',
      companyId: scopeCompany.value ?? '',
      entityType: resolvedEntityType.value,
      entityId: resolvedEntityId.value,
      authorId: me?.id ?? 'me',
      author: me,
      body,
      mentions: input.mentions,
      mentionedUsers: input.mentionedUsers ?? [],
      createdAt: now,
      updatedAt: now,
      reactions: [],
      parentId: input.parentId ?? null,
      editedAt: null,
      deletedAt: null,
      attachmentIds: attachments.map((a) => a.id),
      attachments,
    }
    pending.set(clientId, {
      input: {
        entityType: resolvedEntityType.value,
        entityId: resolvedEntityId.value,
        body,
        mentions: input.mentions,
        parentId: input.parentId ?? null,
        attachmentIds: temp.attachmentIds ?? [],
      },
      companyId: explicitCompany.value,
      key: key.value,
    })
    setList((list) => upsertComment(list, temp))
    await send(clientId)
  }

  async function send(clientId: string): Promise<void> {
    const job = pending.get(clientId)
    if (!job) return
    const target = job.key
    setList((list) => list.map((c) => (c.clientId === clientId && c.status ? { ...c, status: 'sending' } : c)), target)
    try {
      const created = await collaborationService.createComment(
        { ...job.input, parentId: job.input.parentId ?? undefined, clientId },
        job.companyId,
      )
      pending.delete(clientId)
      setList((list) => upsertComment(list, { ...(created as CommentItem), clientId }), target)
    } catch (err) {
      setList((list) => list.map((c) => (c.clientId === clientId && c.status ? { ...c, status: 'failed' } : c)), target)
      throw err
    }
  }

  /** "Tentar de novo" do comentário que não saiu. */
  function retry(clientId: string) {
    return send(clientId)
  }

  /** Tira o que não saiu (o texto volta para o campo por quem chamou). */
  function discard(clientId: string) {
    pending.delete(clientId)
    setList((list) => list.filter((c) => !(c.clientId === clientId && c.status)))
  }

  // ─── Editar e apagar o próprio (otimista) ────────────────────────────────

  async function update(id: string, body: string, mentions?: string[], mentionedUsers?: Array<{ id: string; name: string }>) {
    const text = body.trim()
    const before = comments.value.find((c) => c.id === id)
    if (!before) return
    setList((list) =>
      list.map((c) =>
        c.id === id
          ? {
              ...c,
              body: text,
              ...(mentions ? { mentions, mentionedUsers: mentionedUsers ?? c.mentionedUsers } : {}),
              editedAt: new Date().toISOString(),
            }
          : c,
      ),
    )
    try {
      const updated = await collaborationService.updateComment(id, text, explicitCompany.value, mentions)
      if (updated && typeof updated === 'object' && 'id' in updated) {
        setList((list) => upsertComment(list, updated as CommentItem))
      }
    } catch (err) {
      setList((list) => upsertComment(list, before))
      throw err
    }
  }

  /** Apaga na hora. `undoable` diz se o "Desfazer" vale (API sem a migration apaga de vez). */
  async function remove(id: string): Promise<{ undoable: boolean; item: CommentItem | null }> {
    const item = comments.value.find((c) => c.id === id) ?? null
    setList((list) => removeComment(list, id))
    try {
      const res = await collaborationService.deleteComment(id, explicitCompany.value)
      return { undoable: res?.undoable === true, item }
    } catch (err) {
      if (item) setList((list) => upsertComment(list, item))
      throw err
    }
  }

  async function restore(item: CommentItem) {
    setList((list) => upsertComment(list, { ...item, deletedAt: null }))
    try {
      const back = await collaborationService.restoreComment(item.id, explicitCompany.value)
      setList((list) => upsertComment(list, back as CommentItem))
    } catch (err) {
      setList((list) => removeComment(list, item.id))
      throw err
    }
  }

  // ─── Reações (otimista) ──────────────────────────────────────────────────

  async function toggleReaction(comment: CommentItem, emoji: string) {
    const user = currentCommentUser()
    const userId = user?.id ?? 'me'
    const hasReaction = comment.reactions.some((r) => r.emoji === emoji && r.userId === userId)
    const before = comments.value.find((c) => c.id === comment.id)
    setList((list) =>
      list.map((item) => {
        if (item.id !== comment.id) return item
        const reactions = hasReaction
          ? item.reactions.filter((r) => !(r.emoji === emoji && r.userId === userId))
          : [...item.reactions, { id: `optimistic-${comment.id}-${emoji}-${userId}`, userId, emoji, user }]
        return { ...item, reactions }
      }),
    )
    try {
      if (hasReaction) await collaborationService.removeReaction(comment.id, emoji, explicitCompany.value)
      else await collaborationService.addReaction(comment.id, emoji, explicitCompany.value)
    } catch (err) {
      if (before) setList((list) => upsertComment(list, before))
      throw err
    }
  }

  // ─── Lido ────────────────────────────────────────────────────────────────

  /** Marca como lido. Falha de rede não é motivo de aviso: devolve `available: false`. */
  async function markRead(): Promise<CommentReadResult> {
    try {
      const res = await collaborationService.markCommentsRead(
        resolvedEntityType.value,
        resolvedEntityId.value,
        explicitCompany.value,
      )
      if (res.available) forgetUnread(queryClient, resolvedEntityType.value, resolvedEntityId.value)
      return res
    } catch {
      return { available: false, previousReadAt: null, newSince: null, lastReadAt: null }
    }
  }

  // ─── Tempo real ──────────────────────────────────────────────────────────

  function belongsHere(payload: { entityType: string; entityId: string; companyId?: string }) {
    if (payload.entityType !== resolvedEntityType.value || payload.entityId !== resolvedEntityId.value) return false
    // O socket entrega as rooms de TODAS as empresas do usuário: a empresa que
    // vale é a da entidade (explícita) e, sem ela, a ativa.
    const expected = scopeCompany.value
    return !(expected && payload.companyId && payload.companyId !== expected)
  }

  function onUpsert(comment: CommentPayload, isNew: boolean) {
    if (!belongsHere(comment)) return
    setList((list) => upsertComment(list, comment as CommentItem))
    const me = currentCommentUser()?.id
    if (isNew && comment.authorId !== me) lastIncoming.value = { id: comment.id, at: Date.now() }
  }

  function onDeleted(payload: CommentDeletedPayload) {
    if (!belongsHere(payload)) return
    setList((list) => removeComment(list, payload.id))
  }

  let unsubscribe: (() => boolean) | null = null
  onMounted(() => {
    unsubscribe = realtimeService.connect({
      commentNew: (c) => onUpsert(c, true),
      // Edição, reação e o "Desfazer" chegam como o comentário inteiro.
      commentUpdated: (c) => onUpsert(c, false),
      commentDeleted: onDeleted,
      // Comentários postados enquanto o socket esteve fora não têm replay.
      reconnect: () => void queryClient.invalidateQueries({ queryKey: key.value }),
    })
  })
  onUnmounted(() => {
    unsubscribe?.()
  })

  return {
    comments,
    loading,
    /** Buscando por trás (o cache pode não ter o comentário do link ainda). */
    fetching: computed(() => query.isFetching.value),
    error,
    lastIncoming,
    refresh: () => query.refetch(),
    create,
    retry,
    discard,
    update,
    remove,
    restore,
    toggleReaction,
    markRead,
  }
}

function safeActiveCompany(): string | null {
  try {
    return localStorage.getItem('activeCompany')
  } catch {
    return null
  }
}
