/**
 * Regras da conversa no front (spec central/10-comentarios): monta as
 * conversas (comentário + respostas, um nível), decide o que é "novo" e junta
 * o comentário otimista com o que o servidor devolve. Puro, para o teste.
 */
import type { CommentPayload } from '@/service/realtime/realtime-service'

/** Estado do envio otimista. Ausente = já está no servidor. */
export type SendStatus = 'sending' | 'failed'

export type CommentItem = CommentPayload & {
  /** Só no otimista: o que falta para reenviar. */
  status?: SendStatus
}

/** Reações rápidas, nesta ordem (as outras que já existirem aparecem depois). */
export const QUICK_REACTIONS = ['👍', '✅', '👀', '🔥', '🎉', '❤️'] as const

export interface Thread {
  root: CommentItem
  replies: CommentItem[]
}

function time(c: { createdAt: string }): number {
  const t = new Date(c.createdAt).getTime()
  return Number.isFinite(t) ? t : 0
}

/** Ordem da conversa: mais antigo primeiro, empate pelo id. */
export function byCreated(a: CommentItem, b: CommentItem): number {
  return time(a) - time(b) || a.id.localeCompare(b.id)
}

/**
 * Comentários soltos e respostas. Resposta cujo pai não veio (apagado de vez,
 * API antiga) aparece como comentário solto: nada some.
 */
export function buildThreads(list: readonly CommentItem[]): Thread[] {
  const roots = new Map<string, Thread>()
  const sorted = [...list].sort(byCreated)
  for (const c of sorted) {
    if (!c.parentId) roots.set(c.id, { root: c, replies: [] })
  }
  const orphans: Thread[] = []
  for (const c of sorted) {
    if (!c.parentId) continue
    const thread = roots.get(c.parentId)
    if (thread) thread.replies.push(c)
    else orphans.push({ root: c, replies: [] })
  }
  return [...roots.values(), ...orphans].sort((a, b) => byCreated(a.root, b.root))
}

/** Novo para mim: de outra pessoa, depois da última leitura, não apagado nem otimista. */
export function isUnread(c: CommentItem, me: string | null, newSince: string | null): boolean {
  if (!newSince || c.status || c.deletedAt) return false
  if (me && (c.authorId ?? c.author?.id) === me) return false
  return time(c) > new Date(newSince).getTime()
}

/** Onde vai a linha "Novos": antes do primeiro comentário solto novo. */
export function dividerBefore(threads: readonly Thread[], me: string | null, newSince: string | null): string | null {
  return threads.find((t) => isUnread(t.root, me, newSince))?.root.id ?? null
}

/** O primeiro novo na ordem da tela (comentário ou resposta), para rolar até ele. */
export function firstUnread(threads: readonly Thread[], me: string | null, newSince: string | null): string | null {
  for (const t of threads) {
    if (isUnread(t.root, me, newSince)) return t.root.id
    const reply = t.replies.find((r) => isUnread(r, me, newSince))
    if (reply) return reply.id
  }
  return null
}

export function unreadCount(list: readonly CommentItem[], me: string | null, newSince: string | null): number {
  return list.filter((c) => isUnread(c, me, newSince)).length
}

/**
 * Põe o comentário do servidor na lista: troca pelo id ou, quando é a
 * confirmação do otimista, pelo `clientId` (o evento do socket pode chegar
 * antes da resposta do POST, e os dois não podem virar dois comentários).
 */
export function upsertComment(list: readonly CommentItem[], incoming: CommentItem): CommentItem[] {
  const next = list.filter(
    (c) => c.id !== incoming.id && !(incoming.clientId && c.clientId === incoming.clientId && c.status),
  )
  next.push(incoming)
  return next.sort(byCreated)
}

/**
 * Comentário apagado por alguém: sai da lista; com resposta viva fica como
 * "Comentário apagado" (sem texto), como a API devolve na lista.
 */
export function removeComment(list: readonly CommentItem[], id: string): CommentItem[] {
  const hasLiveReply = list.some((c) => c.parentId === id && !c.deletedAt)
  if (!hasLiveReply) {
    // Resposta apagada pode deixar um pai apagado sem ninguém: sai junto.
    const gone = list.find((c) => c.id === id)
    const rest = list.filter((c) => c.id !== id)
    const parentId = gone?.parentId
    if (parentId) {
      const parent = rest.find((c) => c.id === parentId)
      const parentStillHasReplies = rest.some((c) => c.parentId === parentId && !c.deletedAt)
      if (parent?.deletedAt && !parentStillHasReplies) return rest.filter((c) => c.id !== parentId)
    }
    return rest
  }
  return list.map((c) =>
    c.id === id
      ? { ...c, body: '', mentions: [], mentionedUsers: [], attachments: [], attachmentIds: [], reactions: [], deletedAt: new Date().toISOString() }
      : c,
  )
}

const pad = (n: number) => String(n).padStart(2, '0')
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/**
 * Hora do comentário como gente lê: "agora", "há 5 min", "14:02", "ontem,
 * 14:02", "3 dez, 14:02", "3 dez 2025". `full` vai no `title`.
 */
export function formatCommentTime(iso: string, now = new Date()): { short: string; full: string } {
  const at = new Date(iso)
  if (!Number.isFinite(at.getTime())) return { short: '', full: '' }
  const full = at.toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })
  const diffMin = Math.floor((now.getTime() - at.getTime()) / 60000)
  const hm = `${pad(at.getHours())}:${pad(at.getMinutes())}`
  if (diffMin < 1) return { short: 'agora', full }
  if (diffMin < 60) return { short: `há ${diffMin} min`, full }
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (sameDay(at, now)) return { short: hm, full }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (sameDay(at, yesterday)) return { short: `ontem, ${hm}`, full }
  const dm = `${at.getDate()} ${MONTHS[at.getMonth()]}`
  if (at.getFullYear() === now.getFullYear()) return { short: `${dm}, ${hm}`, full }
  return { short: `${dm} ${at.getFullYear()}`, full }
}

/** Foi editado: `editedAt` da API nova; na antiga, a diferença de `updatedAt`. */
export function wasEdited(c: CommentItem): boolean {
  if (c.editedAt !== undefined) return !!c.editedAt
  return new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime() > 1500
}
