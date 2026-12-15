import type { ComputedRef, InjectionKey, Ref, ShallowRef } from 'vue'
import type { FlatTask } from '@/composables/useTaskPicker'
import type { TocItem } from './composables/useNoteEditor'
import type { NoteListItem } from './types'

/**
 * O que as NodeViews da nota (chips, imagem, sumário) leem da tela, por
 * `provide`/`inject`: as NodeViews nascem no contexto do `EditorContent`, e
 * daí enxergam o que o `NoteEditorView` fornece.
 */
export interface NoteViewContext {
  /** Convidado só-leitura: chips e imagens abrem ao clicar; nada edita. */
  readOnly: Readonly<Ref<boolean>>
  /** Árvore do seletor de tarefas da empresa ativa (status ao vivo do chip). */
  taskById: ComputedRef<Map<string, FlatTask>>
  /** Notas da lista (título ao vivo do chip de nota). `null` enquanto carrega. */
  noteById: ComputedRef<Map<string, NoteListItem> | null>
  toc: ShallowRef<TocItem[]>
  scrollToHeading: (item: TocItem) => void
}

export const NOTE_VIEW_CONTEXT: InjectionKey<NoteViewContext> = Symbol('note-view-context')
