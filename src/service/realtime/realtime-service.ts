import type { Socket } from 'socket.io-client'
import { apiBaseUrl } from '@/service/api'
import type { AppNotification } from '@/service/inbox/inbox-service'
import type { TimeEntry, TeamLiveEntry, TeamStoppedPayload } from '@/service/time/time-service'
import type { AssistantProposal, SearchHit } from '@/service/ai/ai-service'
import type { ActivityStatus } from '@/features/tasks/activity-types'

export interface PublicUser {
  id: string
  name: string
  email: string
}

/** Usuário mencionado num comentário (attachComments) — name/email podem faltar. */
export interface MentionedUser {
  id: string
  name?: string
  email?: string
}

export type CommentEntityKind = 'ACTIVITY' | 'BOARD' | 'BUG_REPORT' | 'ROADMAP_MONTH'

export interface CommentPayload {
  id: string
  companyId: string
  entityType: CommentEntityKind
  entityId: string
  authorId: string
  author: PublicUser | null
  body: string
  mentions: string[]
  mentionedUsers?: MentionedUser[]
  createdAt: string
  updatedAt: string
  reactions: Array<{ id: string; userId: string; emoji: string; user: PublicUser | null }>
  // Spec central/10-comentarios. Opcionais: a API antiga não manda.
  /** Resposta a este comentário (um nível). */
  parentId?: string | null
  /** O autor mudou o texto. */
  editedAt?: string | null
  /** Apagado com resposta viva: vem sem texto ("Comentário apagado"). */
  deletedAt?: string | null
  attachmentIds?: string[]
  /** Anexos da tarefa mostrados no comentário (URL pública, como os da tarefa). */
  attachments?: CommentAttachment[]
  /** Id provisório do envio otimista, devolvido pela API (nunca gravado). */
  clientId?: string
}

export interface CommentAttachment {
  id: string
  url: string
  filename: string
  mimeType: string | null
  size: number | null
}

/** Contrato de `comment:deleted` (o comentário já não existe: só as chaves). */
export interface CommentDeletedPayload {
  id: string
  companyId: string
  entityType: CommentEntityKind
  entityId: string
  actorId: string
  at: string
  parentId?: string | null
  /** O autor ainda pode desfazer (a API guardou o comentário). */
  undoable?: boolean
}

/** `comment:read` (sala da pessoa): ela leu os comentários de uma entidade em outra aba. */
export interface CommentReadPayload {
  companyId: string
  entityType: CommentEntityKind
  entityId: string
  lastReadAt: string
}

export interface FeedEventPayload {
  id: string
  /** Empresa dona do evento — o socket recebe TODAS as empresas do usuário. */
  companyId: string
  actorId: string
  actor: PublicUser | null
  verb: 'created' | 'updated' | 'status_changed' | 'commented' | 'shared'
  entityType: string
  entityId: string
  summary: string
  createdAt: string
}

export interface PresenceUpdatePayload {
  companyId: string
  online: string[]
}

/** Contrato de `notification:read` / `notification:cleared` (room do usuário). */
export interface NotificationSyncPayload {
  /** Ids afetados; null quando a ação foi "marcar todas". */
  ids: string[] | null
  at: string
}

// ─── Kanban realtime (arraste de atividades) ────────────────────────────────
export type ActivityBoardStatus = ActivityStatus

export type ActivityChangeType = 'created' | 'updated' | 'deleted' | 'moved'

/**
 * Contrato comum dos eventos de atividade (`activity:created|updated|deleted`).
 * Payload magro de propósito: quem escuta decide entre atualizar o cache ou
 * refazer o fetch.
 */
export interface ActivityEventPayload {
  activityId: string
  companyId: string
  monthId: string
  /** Não-nulo quando é subtarefa (o card do board é o pai). */
  parentId: string | null
  change: ActivityChangeType
  actorId: string
  at: string
}

/** Contrato do evento `activity:moved` (emitido pelo backend em updateStatus/move). */
export interface ActivityMovedPayload extends ActivityEventPayload {
  change: 'moved'
  status: ActivityBoardStatus
  previousStatus: ActivityBoardStatus
  /** Índice 0-based na coluna destino; null quando não há ordem manual (troca de status). */
  position: number | null
  updatedAt: string
}

// ─── Copiloto agente (streaming) ────────────────────────────────────────────
export interface AssistantDeltaPayload {
  runId: string
  text: string
}
export interface AssistantToolPayload {
  runId: string
  tool: string
  label: string
}
export interface AssistantDonePayload {
  runId: string
  sources: SearchHit[]
}
export interface AssistantErrorPayload {
  runId: string
  message: string
}
/** Ação proposta pelo agente, para a pessoa conferir num cartão (spec central/16, D5). */
export interface AssistantProposalPayload {
  runId: string
  proposal: AssistantProposal
}

/**
 * Algo mudou na ala Marketing (card, link, campanha...). A API manda para a sala
 * `user:<id>` de cada membro do grupo; quem escuta invalida as queries
 * `['marketing', groupId, ...]` (useMarketingRealtime).
 */
export interface MarketingChangedPayload {
  groupId: string
  entityType: string
  entityId: string
  verb: string
  actorId: string
}

/** Reunião da página de agendamento marcada, remarcada ou cancelada. */
export interface BookingChangedPayload {
  id: string
  kind?: 'new' | 'rescheduled' | 'canceled'
}

export interface RealtimeHandlers {
  bookingChanged?: (payload: BookingChangedPayload) => void
  notificationNew?: (notification: AppNotification) => void
  marketingChanged?: (payload: MarketingChangedPayload) => void
  /** `notification:read` e `notification:cleared` (outras abas do mesmo usuário). */
  notificationSync?: (payload: NotificationSyncPayload) => void
  feedNew?: (event: FeedEventPayload) => void
  commentNew?: (comment: CommentPayload) => void
  commentUpdated?: (comment: CommentPayload) => void
  commentDeleted?: (payload: CommentDeletedPayload) => void
  commentRead?: (payload: CommentReadPayload) => void
  presenceUpdate?: (presence: PresenceUpdatePayload) => void
  // Kanban: propaga arraste/reordenação de atividades entre abas/dispositivos.
  activityMoved?: (payload: ActivityMovedPayload) => void
  /** Criação, edição, remoção e anexo de atividade. */
  activityChanged?: (payload: ActivityEventPayload) => void
  // Time tracking: sincroniza o widget entre abas/dispositivos do mesmo usuário.
  timeStarted?: (entry: TimeEntry) => void
  timeStopped?: (entry: TimeEntry) => void
  // Visão de equipe (ADMIN): timer de um membro começou/parou, na room da empresa.
  teamTimeStarted?: (entry: TeamLiveEntry) => void
  teamTimeStopped?: (payload: TeamStoppedPayload) => void
  // Copiloto agente: streaming da resposta em tempo real.
  assistantDelta?: (payload: AssistantDeltaPayload) => void
  assistantTool?: (payload: AssistantToolPayload) => void
  assistantDone?: (payload: AssistantDonePayload) => void
  assistantError?: (payload: AssistantErrorPayload) => void
  assistantProposal?: (payload: AssistantProposalPayload) => void
  connect?: () => void
  /**
   * Só nas RE-conexões (a primeira não conta). É aqui que se faz catch-up: o
   * `connect` dispara também no load frio e duplicava o fetch inicial.
   */
  reconnect?: () => void
  disconnect?: () => void
}

let socket: Socket | null = null
/** Token usado no handshake do socket atual — detecta troca de usuário na mesma aba. */
let handshakeToken: string | null = null
let hasConnectedOnce = false
const handlers = new Set<RealtimeHandlers>()

/** Registra UM listener por evento que repassa pro Set de handlers. */
function fanout<P>(
  target: Socket,
  event: string,
  pick: (handler: RealtimeHandlers) => ((payload: P) => void) | undefined,
) {
  target.on(event, (payload: P) => {
    handlers.forEach((handler) => pick(handler)?.(payload))
  })
}

function bindEvents(target: Socket) {
  fanout<AppNotification>(target, 'notification:new', (h) => h.notificationNew)
  fanout<NotificationSyncPayload>(target, 'notification:read', (h) => h.notificationSync)
  fanout<NotificationSyncPayload>(target, 'notification:cleared', (h) => h.notificationSync)
  fanout<FeedEventPayload>(target, 'feed:new', (h) => h.feedNew)
  fanout<CommentPayload>(target, 'comment:new', (h) => h.commentNew)
  fanout<CommentPayload>(target, 'comment:updated', (h) => h.commentUpdated)
  fanout<CommentDeletedPayload>(target, 'comment:deleted', (h) => h.commentDeleted)
  fanout<CommentReadPayload>(target, 'comment:read', (h) => h.commentRead)
  fanout<PresenceUpdatePayload>(target, 'presence:update', (h) => h.presenceUpdate)
  fanout<ActivityMovedPayload>(target, 'activity:moved', (h) => h.activityMoved)
  fanout<ActivityEventPayload>(target, 'activity:created', (h) => h.activityChanged)
  fanout<ActivityEventPayload>(target, 'activity:updated', (h) => h.activityChanged)
  fanout<ActivityEventPayload>(target, 'activity:deleted', (h) => h.activityChanged)
  fanout<TimeEntry>(target, 'time:started', (h) => h.timeStarted)
  fanout<TimeEntry>(target, 'time:stopped', (h) => h.timeStopped)
  fanout<TeamLiveEntry>(target, 'time:team-started', (h) => h.teamTimeStarted)
  fanout<TeamStoppedPayload>(target, 'time:team-stopped', (h) => h.teamTimeStopped)
  fanout<AssistantDeltaPayload>(target, 'assistant:delta', (h) => h.assistantDelta)
  fanout<AssistantToolPayload>(target, 'assistant:tool', (h) => h.assistantTool)
  fanout<AssistantDonePayload>(target, 'assistant:done', (h) => h.assistantDone)
  fanout<AssistantErrorPayload>(target, 'assistant:error', (h) => h.assistantError)
  fanout<AssistantProposalPayload>(target, 'assistant:proposal', (h) => h.assistantProposal)
  fanout<MarketingChangedPayload>(target, 'marketing:changed', (h) => h.marketingChanged)
  fanout<BookingChangedPayload>(target, 'booking:changed', (h) => h.bookingChanged)

  target.on('connect', () => {
    const isReconnect = hasConnectedOnce
    hasConnectedOnce = true
    handlers.forEach((handler) => handler.connect?.())
    // Reconexão: quem estava montado perdeu eventos enquanto o socket esteve
    // fora e precisa de catch-up. No primeiro connect não há nada a recuperar.
    if (isReconnect) handlers.forEach((handler) => handler.reconnect?.())
  })
  target.on('disconnect', () => {
    handlers.forEach((handler) => handler.disconnect?.())
  })
}

/**
 * O `socket.io-client` (~116 KB sem minificar) desce sob demanda, no primeiro
 * pedido de conexão, e não no pacote de ENTRADA (spec central/09, X10): quem
 * abre o login ou um link público não baixa. A API pública não mudou:
 * `connect`/`subscribe` continuam síncronos e devolvem o "desinscrever" na
 * hora; o handler entra no conjunto ANTES de o socket existir, então nenhum
 * `connect` se perde (a ordem continua: inscreve, depois conecta).
 */
type IoFactory = (typeof import('socket.io-client'))['io']
let ioLoading: Promise<IoFactory> | null = null
function loadIo(): Promise<IoFactory> {
  if (!ioLoading) {
    ioLoading = import('socket.io-client').then(
      (mod) => mod.io,
      (error: unknown) => {
        // Pedaço que não desceu (rede caiu no meio): o próximo pedido tenta de novo.
        ioLoading = null
        throw error
      },
    )
  }
  return ioLoading
}

/**
 * Sobe a cada `disconnect` (logout): um carregamento que termina depois do
 * logout não cria socket nenhum com a sessão que já saiu.
 */
let generation = 0

/** Derruba o socket atual e zera o estado do módulo (sem mexer nos handlers). */
function teardownSocket() {
  generation++
  if (!socket) return
  socket.removeAllListeners()
  socket.disconnect()
  socket = null
  handshakeToken = null
  hasConnectedOnce = false
}

/** Cria (se preciso) e conecta o socket com o token de agora. */
function openSocket(io: IoFactory, token: string) {
  // Token diferente do usado no handshake = outro usuário logou nesta aba. O
  // socket antigo segue autenticado como o anterior (trocar `auth` não refaz o
  // handshake de um socket já conectado), então ele tem que cair.
  if (socket && handshakeToken !== token) teardownSocket()

  if (!socket) {
    // apiBaseUrl normaliza a env (com/sem https://) — env crua sem esquema
    // faria o socket apontar pro host errado, igual ao axios.
    socket = io(apiBaseUrl(), {
      auth: { token },
      path: '/socket.io',
      autoConnect: false,
    })
    handshakeToken = token
    bindEvents(socket)
  }

  socket.auth = { token }
  if (!socket.connected) socket.connect()
}

/**
 * Pede a conexão. Devolve `false` sem token (nada a conectar), como o antigo
 * `getSocket()` nulo. Com o pacote já carregado, conecta na hora (mesmo tick,
 * como antes); senão, assim que ele chegar, se a sessão ainda for a mesma.
 */
function requestConnection(): boolean {
  const token = localStorage.getItem('token')
  if (!token) return false

  if (socket) {
    if (handshakeToken === token) {
      socket.auth = { token }
      if (!socket.connected) socket.connect()
      return true
    }
    teardownSocket()
  }

  const startedAt = generation
  void loadIo()
    .then((io) => {
      if (startedAt !== generation) return
      const current = localStorage.getItem('token')
      if (current) openSocket(io, current)
    })
    .catch(() => {
      /* sem rede: o próximo connect/subscribe tenta de novo */
    })
  return true
}

const realtimeService = {
  connect(handlers: RealtimeHandlers = {}) {
    if (!localStorage.getItem('token')) return null
    return this.subscribe(handlers)
  },

  subscribe(nextHandlers: RealtimeHandlers) {
    handlers.add(nextHandlers)
    requestConnection()
    return () => handlers.delete(nextHandlers)
  },

  /** Está conectado agora? Usado por quem precisa saber se o realtime está vivo. */
  isConnected() {
    return socket?.connected ?? false
  },

  /**
   * Derruba a conexão (logout). Os handlers NÃO são descartados: os de
   * componente saem sozinhos no unmount, e os de módulo (sincronização de cache,
   * copiloto) precisam continuar valendo para o próximo login na mesma aba.
   */
  disconnect() {
    teardownSocket()
  },
}

export default realtimeService
