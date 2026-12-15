import type { Editor } from '@tiptap/core'
import type { PendingTrigger } from './slash-command'

/**
 * Abre um menu de sugestão SEM a pessoa digitar o gatilho (spec
 * notas-a-vista, B1, B2 e B4): o "+ Inserir" da barra, o "+" da alça do bloco
 * e os atalhos do rodapé. Escreve o gatilho e deixa o plugin de sugestão abrir
 * o menu como se tivesse sido digitado: o caminho é um só, então o que a
 * pessoa vê é o mesmo menu do "/".
 */
export type MenuTrigger = 'slash' | 'mention' | 'task' | 'note'

const TRIGGER_TEXT: Record<MenuTrigger, string> = { slash: '/', mention: '@', task: '#', note: '[[' }
const PENDING: Record<MenuTrigger, PendingTrigger['value']> = {
  slash: '',
  mention: 'mention',
  task: 'task',
  note: 'note',
}

/**
 * Onde o gatilho vai ser escrito. Pura, para o teste.
 *
 * - `after` (o "+" da alça): numa linha nova logo depois do bloco.
 * - "/" num bloco com texto: linha nova depois do bloco de cima de tudo onde
 *   o cursor está. Escrever "/" no meio do parágrafo e escolher "Título 2"
 *   transformaria o parágrafo inteiro em título.
 * - Dentro de bloco de código nenhum menu abre: linha nova depois dele.
 * - O resto (@, #, [[ e "/" em linha vazia) fica no cursor.
 */
export function menuTarget(input: {
  kind: MenuTrigger
  after?: number
  parentIsEmptyParagraph: boolean
  parentIsCode: boolean
  depth: number
  afterTopBlock: number
  docEnd: number
}): { newLineAt: number | null } {
  if (input.after != null) return { newLineAt: input.after }
  const needsLine = input.parentIsCode || (input.kind === 'slash' && !input.parentIsEmptyParagraph)
  if (!needsLine) return { newLineAt: null }
  return { newLineAt: input.depth >= 1 ? input.afterTopBlock : input.docEnd }
}

/** Precisa de espaço antes do gatilho? (o plugin só abre depois de espaço ou no começo da linha) */
export function needsSpaceBefore(charBefore: string): boolean {
  return charBefore !== '' && !/\s/.test(charBefore)
}

export function openMenu(editor: Editor, pending: PendingTrigger, kind: MenuTrigger, after?: number): void {
  if (!editor.isEditable) return
  const { $from } = editor.state.selection
  const parent = $from.parent
  const { newLineAt } = menuTarget({
    kind,
    after,
    parentIsEmptyParagraph: parent.type.name === 'paragraph' && parent.content.size === 0,
    parentIsCode: !!parent.type.spec.code,
    depth: $from.depth,
    afterTopBlock: $from.depth >= 1 ? $from.after(1) : editor.state.doc.content.size,
    docEnd: editor.state.doc.content.size,
  })
  if (newLineAt != null) {
    editor.chain().focus().insertContentAt(newLineAt, { type: 'paragraph' }).setTextSelection(newLineAt + 1).run()
  } else {
    editor.commands.focus()
  }
  const at = editor.state.selection.$from
  const before = at.parentOffset > 0 ? editor.state.doc.textBetween(at.pos - 1, at.pos, '\n', '\n') : ''
  pending.value = PENDING[kind]
  editor
    .chain()
    .focus()
    .insertContent((needsSpaceBefore(before) ? ' ' : '') + TRIGGER_TEXT[kind])
    .run()
}
