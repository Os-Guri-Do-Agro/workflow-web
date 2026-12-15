import api from '../api'
import type {
  Note,
  NoteAccessEntry,
  NoteAccessLevel,
  NoteFilters,
  NoteFolder,
  NoteFolderInput,
  NoteShareLink,
  NoteWriteInput,
} from '@/features/notes/types'
import type {
  NoteBacklink,
  NoteListRow,
  NoteTrashed,
  NoteTrashItem,
  NoteVersionDetail,
  NoteVersionRestored,
  NoteVersionSummary,
} from '@/features/notes/organize-types'

const notesService = {
  /**
   * Lista. Com `search`, a API procura no título e no texto (sem HTML e sem
   * acento) e cada nota volta com `snippet` (spec notas-v2, itens 15 e 16).
   */
  async getNotes(filters?: NoteFilters & { limit?: number }, signal?: AbortSignal): Promise<NoteListRow[]> {
    const params = new URLSearchParams()
    if (filters?.folderId) params.append('folderId', filters.folderId)
    if (filters?.search) params.append('search', filters.search)
    if (filters?.tag) params.append('tag', filters.tag)
    if (filters?.limit) params.append('limit', String(filters.limit))

    const query = params.toString()
    const response = await api.get(`/notes${query ? `?${query}` : ''}`, { signal })
    return response.data
  },

  /** Busca curta (Ctrl+P e Ctrl K): o mesmo `GET /notes?search=`, com teto. */
  async searchNotes(search: string, limit = 20, signal?: AbortSignal): Promise<NoteListRow[]> {
    return notesService.getNotes({ search, limit }, signal)
  },

  // ─── Lixeira (spec notas-v2, item 13) ───────────────────────────────────

  async getTrash(): Promise<NoteTrashItem[]> {
    const response = await api.get('/notes/trash')
    return response.data
  },

  async restoreNote(id: string): Promise<Note> {
    const response = await api.post(`/notes/${id}/restore`)
    return response.data
  },

  async deleteNotePermanently(id: string): Promise<{ id: string; purged: true }> {
    const response = await api.delete(`/notes/${id}/permanent`)
    return response.data
  },

  // ─── Histórico de versões (spec notas-v2, item 12) ─────────────────────

  async getVersions(noteId: string): Promise<NoteVersionSummary[]> {
    const response = await api.get(`/notes/${noteId}/versions`)
    return response.data
  },

  async getVersion(noteId: string, versionId: string): Promise<NoteVersionDetail> {
    const response = await api.get(`/notes/${noteId}/versions/${versionId}`)
    return response.data
  },

  async restoreVersion(noteId: string, versionId: string): Promise<NoteVersionRestored> {
    const response = await api.post(`/notes/${noteId}/versions/${versionId}/restore`)
    return response.data
  },

  // ─── "Mencionada em" (spec notas-v2, item 14) ──────────────────────────

  async getBacklinks(noteId: string): Promise<NoteBacklink[]> {
    const response = await api.get(`/notes/${noteId}/backlinks`)
    return response.data
  },

  async getNote(id: string): Promise<Note> {
    const response = await api.get(`/notes/${id}`)
    return response.data
  },

  async createNote(data: NoteWriteInput): Promise<Note> {
    const response = await api.post('/notes', data)
    return response.data
  },

  async updateNote(id: string, data: NoteWriteInput): Promise<Note> {
    const response = await api.patch(`/notes/${id}`, data)
    return response.data
  },

  /** Manda para a lixeira (30 dias; `restoreNote` desfaz). Só o dono. */
  async deleteNote(id: string): Promise<NoteTrashed> {
    const response = await api.delete(`/notes/${id}`)
    return response.data
  },

  async togglePin(id: string): Promise<Note> {
    const response = await api.post(`/notes/${id}/pin`)
    return response.data
  },

  // ─── Pastas ───────────────────────────────────────────────────────────────
  // Os quatro endpoints já existiam no backend desde a migration
  // `20260328082937_notes_events_user_based`; só o GET era consumido.

  async getFolders(): Promise<NoteFolder[]> {
    const response = await api.get('/notes/folders')
    return response.data
  },

  async createFolder(data: NoteFolderInput): Promise<NoteFolder> {
    const response = await api.post('/notes/folders', data)
    return response.data
  },

  async updateFolder(id: string, data: Partial<NoteFolderInput>): Promise<NoteFolder> {
    const response = await api.patch(`/notes/folders/${id}`, data)
    return response.data
  },

  async deleteFolder(id: string): Promise<NoteFolder> {
    const response = await api.delete(`/notes/folders/${id}`)
    return response.data
  },

  // ─── Compartilhamento ───────────────────────────────────────────────────

  async getAccess(noteId: string): Promise<NoteAccessEntry[]> {
    const response = await api.get(`/notes/${noteId}/access`)
    return response.data
  },

  async grantAccess(noteId: string, userId: string, level: NoteAccessLevel): Promise<NoteAccessEntry[]> {
    const response = await api.post(`/notes/${noteId}/access`, { userId, level })
    return response.data
  },

  async updateAccess(noteId: string, userId: string, level: NoteAccessLevel): Promise<NoteAccessEntry[]> {
    const response = await api.patch(`/notes/${noteId}/access/${userId}`, { level })
    return response.data
  },

  async revokeAccess(noteId: string, userId: string): Promise<NoteAccessEntry[]> {
    const response = await api.delete(`/notes/${noteId}/access/${userId}`)
    return response.data
  },

  async getShareLinks(noteId: string): Promise<NoteShareLink[]> {
    const response = await api.get(`/notes/${noteId}/share-link`)
    return response.data
  },

  async createShareLink(noteId: string, accessLevel: NoteAccessLevel): Promise<NoteShareLink> {
    const response = await api.post(`/notes/${noteId}/share-link`, { accessLevel })
    return response.data
  },

  async claimLink(token: string): Promise<{ noteId: string }> {
    const response = await api.post(`/notes/claim/${token}`)
    return response.data
  },
}

export default notesService
