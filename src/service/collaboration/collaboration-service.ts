import api from '../api'
import type { FeedEventPayload, CommentPayload } from '@/service/realtime/realtime-service'

export type CommentEntityType = 'ACTIVITY' | 'BOARD' | 'BUG_REPORT' | 'ROADMAP_MONTH'

export interface CreateCommentInput {
  entityType: CommentEntityType
  entityId: string
  body: string
  mentions?: string[]
  /** Responder (um nível; a API leva resposta de resposta para o mesmo pai). */
  parentId?: string | null
  /** Anexos da tarefa que vão no comentário (já subidos pelo `/activity/:id/attachment`). */
  attachmentIds?: string[]
  /** Id do otimista: volta na resposta e no `comment:new`. */
  clientId?: string
}

/** `POST /comments/read`. `available: false` = a API ainda não tem o "lido". */
export interface CommentReadResult {
  available: boolean
  previousReadAt: string | null
  /** De onde o "Novos" começa. */
  newSince: string | null
  lastReadAt: string | null
}

export interface CommentUnreadItem {
  entityId: string
  count: number
  mentioned: boolean
  lastAt: string
}

export interface CommentUnreadResult {
  available: boolean
  items: CommentUnreadItem[]
}

function isNotFound(err: unknown): boolean {
  return (err as { response?: { status?: number } } | null)?.response?.status === 404
}

export interface DigestResponse {
  summary: string
  events: number
}

/**
 * Empresa explícita para telas que misturam empresas (o `/board` agregado abre
 * tarefa de qualquer empresa). Sem ela, o interceptor manda a empresa ATIVA, e o
 * comentário de uma tarefa de outra empresa era listado vazio e, pior, gravado na
 * empresa errada (achado da revisão cruzada de 2026-11-05).
 */
function companyHeader(companyId?: string | null) {
  return companyId ? { headers: { 'x-company-id': companyId } } : {}
}

const collaborationService = {
  async listComments(entityType: CommentEntityType, entityId: string, companyId?: string | null) {
    const response = await api.get<CommentPayload[]>('/comments', {
      params: { entityType, entityId },
      ...companyHeader(companyId),
    })
    return response.data
  },

  /** `companyId` explícito quando a tela mistura empresas (o `/board`). */
  async createComment(input: CreateCommentInput, companyId?: string | null) {
    const response = await api.post<CommentPayload>(
      '/comments',
      input,
      companyId ? { headers: { 'x-company-id': companyId } } : undefined,
    )
    return response.data
  },

  /** `mentions` manda quem está no texto editado: quem entrou agora é avisado. */
  async updateComment(id: string, body: string, companyId?: string | null, mentions?: string[]) {
    const response = await api.patch<CommentPayload>(
      `/comments/${id}`,
      mentions ? { body, mentions } : { body },
      companyHeader(companyId),
    )
    return response.data
  },

  /** `undoable: false` (ou ausente, API antiga) = apagou de vez. */
  async deleteComment(id: string, companyId?: string | null) {
    const response = await api.delete<{ message: string; undoable?: boolean }>(`/comments/${id}`, companyHeader(companyId))
    return response.data
  },

  async restoreComment(id: string, companyId?: string | null) {
    const response = await api.post<CommentPayload>(`/comments/${id}/restore`, {}, companyHeader(companyId))
    return response.data
  },

  /** Abriu o painel: marca como lido e devolve de onde o "Novos" começa. API antiga (404) = sem "lido". */
  async markCommentsRead(entityType: CommentEntityType, entityId: string, companyId?: string | null): Promise<CommentReadResult> {
    try {
      const response = await api.post<CommentReadResult>('/comments/read', { entityType, entityId }, companyHeader(companyId))
      return response.data
    } catch (err) {
      if (isNotFound(err)) return { available: false, previousReadAt: null, newSince: null, lastReadAt: null }
      throw err
    }
  },

  /** Não lidos por entidade da empresa (card do board). API antiga (404) = indisponível. */
  async listCommentUnread(entityType: CommentEntityType, companyId?: string | null, ids?: string[]): Promise<CommentUnreadResult> {
    try {
      const response = await api.get<CommentUnreadResult>('/comments/unread', {
        params: { entityType, ...(ids?.length ? { ids: ids.join(',') } : {}) },
        ...companyHeader(companyId),
      })
      return response.data
    } catch (err) {
      if (isNotFound(err)) return { available: false, items: [] }
      throw err
    }
  },

  async addReaction(id: string, emoji: string, companyId?: string | null) {
    const response = await api.post<CommentPayload>(`/comments/${id}/reactions`, { emoji }, companyHeader(companyId))
    return response.data
  },

  async removeReaction(id: string, emoji: string, companyId?: string | null) {
    const response = await api.delete<CommentPayload>(
      `/comments/${id}/reactions/${encodeURIComponent(emoji)}`,
      companyHeader(companyId),
    )
    return response.data
  },

  async listFeed(take = 50) {
    const response = await api.get<FeedEventPayload[]>('/feed', { params: { take } })
    return response.data
  },

  async digest(days?: number) {
    const response = await api.post<DigestResponse>('/copilot/digest', { days })
    return response.data
  },
}

export default collaborationService
