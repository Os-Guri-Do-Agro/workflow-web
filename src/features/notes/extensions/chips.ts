import { Node, mergeAttributes, type NodeViewRenderer, type Editor } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { Suggestion, type SuggestionOptions } from '@tiptap/suggestion'
import Mention, { type MentionOptions } from '@tiptap/extension-mention'
import type { MenuEntry } from './suggestion'

/**
 * Chips da nota: pessoa (`@`, o Mention oficial), tarefa do Nevo (`#`) e
 * outra nota (`[[`). Os três são átomos inline que gravam id e rótulo no HTML
 * e abrem o destino ao clicar. Nenhum avisa ninguém (spec notas-v2, item 3):
 * aviso só faz sentido em nota compartilhada, que é a P3.
 *
 * A tarefa grava também a chave, o status e a empresa do momento da inserção.
 * A tela mostra o status AO VIVO (árvore do seletor de tarefas); o gravado é a
 * reserva para tarefa de outra empresa ou fora da árvore.
 */

const origin = () => (typeof window !== 'undefined' && window.location ? window.location.origin : '')

type ChipSuggestion = Omit<SuggestionOptions<MenuEntry, MenuEntry>, 'editor'>

export interface ChipOptions {
  nodeView: NodeViewRenderer | null
  suggestion: Partial<ChipSuggestion>
  /** O slash acabou de escrever o gatilho: abre mesmo sem busca, até no começo da linha. */
  pendingOpen: () => boolean
}

/** Insere o chip no lugar do gatilho + busca, com um espaço depois (como o Mention). */
function insertChip(editor: Editor, range: { from: number; to: number }, type: string, attrs: Record<string, unknown>) {
  const nodeAfter = editor.view.state.selection.$to.nodeAfter
  const to = nodeAfter?.text?.startsWith(' ') ? range.to + 1 : range.to
  editor
    .chain()
    .focus()
    .insertContentAt({ from: range.from, to }, [
      { type, attrs },
      { type: 'text', text: ' ' },
    ])
    .run()
}

// ── Tarefa ──────────────────────────────────────────────────────────────────

export const TASK_LINK_CHAR = '#'

export interface TaskLinkAttrs {
  id: string
  label: string
  key: string | null
  status: string | null
  companyId: string | null
}

export const TaskLink = Node.create<ChipOptions>({
  name: 'taskLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  priority: 101,

  addOptions() {
    return { nodeView: null, suggestion: {}, pendingOpen: () => false }
  },

  addAttributes() {
    const data = (name: string) => ({
      default: null,
      parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`),
      renderHTML: (attrs: Record<string, unknown>) => {
        const key = name === 'company-id' ? 'companyId' : name
        const value = attrs[key]
        return value ? { [`data-${name}`]: String(value) } : {}
      },
    })
    return {
      id: data('id'),
      label: data('label'),
      key: data('key'),
      status: data('status'),
      companyId: data('company-id'),
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="taskLink"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    const key = node.attrs.key as string | null
    const label = (node.attrs.label as string | null) ?? ''
    return [
      'span',
      mergeAttributes({ 'data-type': this.name, class: 'note-chip note-chip--task' }, HTMLAttributes),
      key ? `${key} ${label}` : label,
    ]
  },

  renderText({ node }) {
    const key = node.attrs.key as string | null
    return `#${key ? `${key} ` : ''}${node.attrs.label ?? ''}`
  },

  addNodeView() {
    return this.options.nodeView
  },

  renderMarkdown: (node) => {
    const key = node.attrs?.key as string | null
    const label = (node.attrs?.label as string | null) ?? ''
    const text = `${key ? `${key} ` : ''}${label}`.replace(/[[\]]/g, '')
    return `[${text}](${origin()}/activity/${node.attrs?.id ?? ''})`
  },

  addProseMirrorPlugins() {
    return [
      Suggestion<MenuEntry, MenuEntry>({
        editor: this.editor,
        char: TASK_LINK_CHAR,
        pluginKey: new PluginKey('taskLinkSuggestion'),
        allowSpaces: true,
        decorationClass: 'note-suggest',
        command: ({ editor, range, props }) => insertChip(editor, range, this.name, props.payload as Record<string, unknown>),
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.spec.code) return false
          if (!$from.parent.type.contentMatch.matchType(this.type)) return false
          const query = state.doc.textBetween(range.from, range.to, ' ').slice(1)
          // "# " no começo da linha é o atalho de título: sem busca, sem menu.
          if (!query && range.from === $from.start() && !this.options.pendingOpen()) return false
          // "##" (título 2) e texto comprido demais não são busca de tarefa.
          if (/^[\s#]/.test(query) || query.length > 48 || query.split(' ').length > 6) return false
          return true
        },
        ...this.options.suggestion,
      }),
    ]
  },
})

// ── Nota ────────────────────────────────────────────────────────────────────

export const NOTE_LINK_CHAR = '[['

export const NoteLink = Node.create<ChipOptions>({
  name: 'noteLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,
  priority: 101,

  addOptions() {
    return { nodeView: null, suggestion: {}, pendingOpen: () => false }
  },

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-id'),
        renderHTML: (attrs) => (attrs.id ? { 'data-id': attrs.id } : {}),
      },
      label: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-label'),
        renderHTML: (attrs) => (attrs.label ? { 'data-label': attrs.label } : {}),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="noteLink"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ 'data-type': this.name, class: 'note-chip note-chip--note' }, HTMLAttributes),
      (node.attrs.label as string | null) ?? 'Nota',
    ]
  },

  renderText({ node }) {
    return `[[${node.attrs.label ?? ''}]]`
  },

  addNodeView() {
    return this.options.nodeView
  },

  renderMarkdown: (node) => {
    const label = ((node.attrs?.label as string | null) ?? 'Nota').replace(/[[\]]/g, '')
    return `[${label}](${origin()}/notes/${node.attrs?.id ?? ''})`
  },

  addProseMirrorPlugins() {
    return [
      Suggestion<MenuEntry, MenuEntry>({
        editor: this.editor,
        char: NOTE_LINK_CHAR,
        pluginKey: new PluginKey('noteLinkSuggestion'),
        allowSpaces: true,
        // "[[" vale grudado no texto também ("ver[[Plano"), como no Obsidian.
        allowedPrefixes: null,
        decorationClass: 'note-suggest',
        command: ({ editor, range, props }) => {
          // Quem fechou com "]]" digitado não quer os colchetes no texto.
          const after = editor.state.doc.textBetween(range.to, Math.min(range.to + 2, editor.state.doc.content.size), '')
          const to = after === ']]' ? range.to + 2 : range.to
          insertChip(editor, { from: range.from, to }, this.name, props.payload as Record<string, unknown>)
        },
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.spec.code) return false
          if (!$from.parent.type.contentMatch.matchType(this.type)) return false
          const query = state.doc.textBetween(range.from, range.to, ' ').slice(2)
          return !/^\s/.test(query) && !query.includes(']]') && query.length <= 60
        },
        ...this.options.suggestion,
      }),
    ]
  },
})

// ── Pessoa ──────────────────────────────────────────────────────────────────

/**
 * O Mention oficial com duas mudanças: o markdown sai como "@Nome" (legível
 * fora do Nevo, em vez do atalho `[@ id=...]`) e a NodeView vem por opção.
 */
export type PersonMentionOptions = MentionOptions & { nodeView: NodeViewRenderer | null }

export const PersonMention = Mention.extend<PersonMentionOptions>({
  addOptions() {
    return {
      ...(this.parent?.() as MentionOptions),
      nodeView: null,
      HTMLAttributes: { class: 'note-chip note-chip--person' },
    }
  },

  renderMarkdown: (node) => `@${(node.attrs?.label as string | null) ?? (node.attrs?.id as string | null) ?? ''}`,

  addNodeView() {
    return this.options.nodeView
  },
})
