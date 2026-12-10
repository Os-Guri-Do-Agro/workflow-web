/**
 * Rascunho do comentário por tarefa (spec central/10-comentarios, "nada se
 * perde"): fechar o painel, trocar de tarefa ou recarregar a página não apaga
 * o que a pessoa estava escrevendo, nem o print que ela já colou. Vale para o
 * campo principal e para cada resposta.
 *
 * Fica no `localStorage` do navegador (conveniência de quem escreve; nunca
 * vai para o servidor). Todo acesso passa por try/catch: navegador com o
 * armazenamento bloqueado só fica sem rascunho.
 */

export interface DraftFile {
  id: string
  filename: string
  mimeType: string | null
  size: number | null
  url: string
}

export interface CommentDraft {
  text: string
  files: DraftFile[]
  /** Quando foi escrito (para limpar os velhos). */
  at: number
}

const PREFIX = 'comments.draft.v1'
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000

export function draftKey(parts: {
  userId: string | null
  companyId: string | null
  entityType: string
  entityId: string
  parentId?: string | null
}): string {
  const scope = [parts.userId ?? 'anon', parts.companyId ?? 'co', parts.entityType, parts.entityId]
  if (parts.parentId) scope.push(`reply-${parts.parentId}`)
  return `${PREFIX}.${scope.join('.')}`
}

export function loadDraft(key: string): CommentDraft | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CommentDraft>
    const text = typeof parsed.text === 'string' ? parsed.text : ''
    const files = Array.isArray(parsed.files) ? parsed.files.filter((f) => f && typeof f.id === 'string') : []
    if (!text && !files.length) return null
    return { text, files, at: Number(parsed.at) || Date.now() }
  } catch {
    return null
  }
}

/** Vazio apaga a chave. */
export function saveDraft(key: string, text: string, files: DraftFile[]): void {
  try {
    if (!text.trim() && !files.length) {
      localStorage.removeItem(key)
      return
    }
    localStorage.setItem(key, JSON.stringify({ text, files, at: Date.now() } satisfies CommentDraft))
  } catch {
    /* armazenamento bloqueado ou cheio: segue sem rascunho */
  }
}

export function clearDraft(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    /* idem */
  }
}

/** Tira os rascunhos com mais de 30 dias (roda uma vez por carga do app). */
let purged = false
export function purgeOldDrafts(now = Date.now()): void {
  if (purged) return
  purged = true
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i)
      if (!key?.startsWith(PREFIX)) continue
      const draft = loadDraft(key)
      if (!draft || now - draft.at > MAX_AGE_MS) localStorage.removeItem(key)
    }
  } catch {
    /* idem */
  }
}
