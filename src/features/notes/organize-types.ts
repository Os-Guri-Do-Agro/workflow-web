/**
 * Tipos da Parte B das notas (spec notas-v2-deliciosa, itens 12 a 18):
 * versões, lixeira, "Mencionada em" e o trecho da busca. Ficam fora do
 * `types.ts` para a parte do editor (Parte A) seguir sem conflito.
 */
import type { Note, NoteListItem } from './types'

/** Item de `GET /notes`; com `search`, vem o trecho (null = achou só no título). */
export type NoteListRow = NoteListItem & { snippet?: string | null }

export interface NoteVersionAuthor {
  id: string
  name: string
}

/** Item de `GET /notes/:id/versions` (sem o conteúdo). */
export interface NoteVersionSummary {
  id: string
  title: string
  createdAt: string
  author: NoteVersionAuthor | null
}

/** `GET /notes/:id/versions/:versionId`. */
export interface NoteVersionDetail extends NoteVersionSummary {
  content: string
}

/** `POST /notes/:id/versions/:versionId/restore`. */
export interface NoteVersionRestored {
  note: Note
  /** Versão gravada com o texto de antes (o Desfazer restaura ela); null se nada mudou. */
  savedVersionId: string | null
}

/** Item de `GET /notes/trash`. */
export interface NoteTrashItem {
  id: string
  title: string
  emoji: string | null
  noteColor: string | null
  tags: string[]
  folderId: string | null
  updatedAt: string
  deletedAt: string
  /** Quando o expurgo apaga de vez (30 dias depois de apagar). */
  purgeAt: string
  preview: string
}

/** `DELETE /notes/:id`. */
export interface NoteTrashed {
  id: string
  title: string
  deletedAt: string
  purgeAt: string
}

/** Item de `GET /notes/:id/backlinks`. */
export interface NoteBacklink {
  id: string
  title: string
  emoji: string | null
  updatedAt: string
  /** O texto em volta da menção. */
  snippet: string | null
}
