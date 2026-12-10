/**
 * Rascunho local da nota (spec central/08, "Ficou para depois": sair sem rede
 * perdia o texto; nota de mais de 64 KB perdia a última edição ao fechar a aba,
 * porque o `fetch` com `keepalive` tem esse teto).
 *
 * Regra única: existe rascunho de uma nota enquanto o título ou o texto na
 * tela é diferente do último que o servidor confirmou. Gravou, o rascunho some.
 * Ao abrir a nota de novo, `draftDecision` diz o que fazer com ele.
 *
 * Só título e texto: são o que dá trabalho refazer. Tags, pasta e capa seguem
 * só pelo autosave.
 */
import { safeStorage } from '@/utils/safe-storage'

export interface NoteDraft {
  title: string
  content: string
  /** Assinatura do título e texto do servidor sobre os quais o rascunho foi escrito. */
  baseHash: string
  /** Quando foi escrito (ms), para o aviso e para limpar rascunho velho. */
  writtenAt: number
}

export interface ServerText {
  title: string
  content: string
}

/**
 * - `none`: não há rascunho;
 * - `stale`: o rascunho é igual ao servidor (a gravação chegou depois, por
 *   exemplo pelo `keepalive` ao fechar a aba): apague;
 * - `recover`: o servidor ainda tem o texto em que o rascunho se baseou (só o
 *   `updatedAt` pode ter mudado, por fixar ou compartilhar): ponha o rascunho
 *   na tela e grave;
 * - `conflict`: outra pessoa (ou outro aparelho) mudou o texto depois: ponha o
 *   rascunho na tela e deixe a faixa de conflito perguntar qual fica.
 */
export type DraftDecision = 'none' | 'stale' | 'recover' | 'conflict'

const PREFIX = 'notes.draft.'
/** Rascunho com mais de 30 dias é esquecido (aparelho compartilhado, nota apagada). */
export const DRAFT_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

/** Assinatura curta (djb2) do par título e texto. Não é segurança, é igualdade. */
export function textHash(text: ServerText): string {
  const value = `${text.title}\u0000${text.content}`
  let hash = 5381
  for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0
  return `${value.length}:${(hash >>> 0).toString(36)}`
}

export function draftDecision(draft: NoteDraft | null, server: ServerText, now: number = Date.now()): DraftDecision {
  if (!draft) return 'none'
  if (now - draft.writtenAt > DRAFT_MAX_AGE_MS) return 'stale'
  if (draft.title === server.title && draft.content === server.content) return 'stale'
  return draft.baseHash === textHash(server) ? 'recover' : 'conflict'
}

function parse(raw: string | null): NoteDraft | null {
  if (!raw) return null
  try {
    const data = JSON.parse(raw) as Partial<NoteDraft>
    if (typeof data.title !== 'string' || typeof data.content !== 'string') return null
    if (typeof data.baseHash !== 'string' || typeof data.writtenAt !== 'number') return null
    return { title: data.title, content: data.content, baseHash: data.baseHash, writtenAt: data.writtenAt }
  } catch {
    return null
  }
}

export function readNoteDraft(noteId: string): NoteDraft | null {
  return parse(safeStorage.getItem(PREFIX + noteId))
}

/**
 * Base de um rascunho escrito com a faixa de conflito aberta: nunca casa com
 * texto nenhum, então reabrir a nota volta a perguntar qual versão fica.
 */
export const CONFLICT_BASE = 'conflict'

/**
 * Síncrono de propósito: é chamado no `pagehide`, quando promessa nenhuma
 * termina. `baseHash` é o `textHash` do texto do servidor em que o rascunho se
 * baseia (ou `CONFLICT_BASE`).
 */
export function writeNoteDraft(noteId: string, text: ServerText, baseHash: string): void {
  const draft: NoteDraft = { title: text.title, content: text.content, baseHash, writtenAt: Date.now() }
  safeStorage.setItem(PREFIX + noteId, JSON.stringify(draft))
}

export function clearNoteDraft(noteId: string): void {
  safeStorage.removeItem(PREFIX + noteId)
}
