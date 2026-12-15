import { Extension, type Editor, type Range } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import Suggestion from '@tiptap/suggestion'
import { searchSlash, type SlashCatalogItem } from './slash-catalog'
import { suggestRender, type MenuEntry, type SuggestState } from './suggestion'
import type { CalloutTone } from './callout'

/**
 * Menu "/" (spec notas-v2, item 1). O catálogo (grupos, sinônimos, atalhos)
 * é puro e mora em `slash-catalog.ts`; aqui fica o que cada item FAZ.
 *
 * Itens que pedem algo da tela (escolher arquivo, colar o link do vídeo,
 * digitar a fórmula) chamam `actions`, com a posição onde inserir depois.
 * Itens que abrem outra sugestão (`@`, `#`, `[[`, `:`) escrevem o gatilho e
 * pedem que o menu dele abra mesmo sem busca (`openNext`).
 */

export interface SlashActions {
  pickImage: (pos: number) => void
  pickFile: (pos: number) => void
  promptImageUrl: (pos: number) => void
  promptVideo: (pos: number) => void
  editMath: (kind: 'inline' | 'block', pos: number) => void
}

/** Gatilho que acabou de ser escrito pelo slash: o menu dele abre sem busca. */
export interface PendingTrigger {
  value: '' | 'emoji' | 'task' | 'note' | 'mention'
}

const NOOP_ACTIONS: SlashActions = {
  pickImage: () => {},
  pickFile: () => {},
  promptImageUrl: () => {},
  promptVideo: () => {},
  editMath: () => {},
}

const clear = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range)

export function todayText(now = new Date()): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(now)
}

type Runner = (editor: Editor, range: Range, ctx: { actions: SlashActions; pending: PendingTrigger }) => void

function trigger(text: string, kind: PendingTrigger['value']): Runner {
  return (editor, range, { pending }) => {
    pending.value = kind
    // Espaço antes quando o gatilho cairia grudado numa palavra.
    const before = range.from > 1 ? editor.state.doc.textBetween(range.from - 1, range.from, '\n', '\n') : ''
    const prefix = before && !/\s/.test(before) ? ' ' : ''
    clear(editor, range).insertContent(prefix + text).run()
  }
}

const callout = (tone: CalloutTone): Runner => (editor, range) => clear(editor, range).setCallout({ tone }).run()

const at = (editor: Editor, range: Range) => {
  clear(editor, range).run()
  return editor.state.selection.from
}

export const SLASH_RUNNERS: Record<string, Runner> = {
  paragraph: (e, r) => clear(e, r).setParagraph().run(),
  h1: (e, r) => clear(e, r).setNode('heading', { level: 1 }).run(),
  h2: (e, r) => clear(e, r).setNode('heading', { level: 2 }).run(),
  h3: (e, r) => clear(e, r).setNode('heading', { level: 3 }).run(),
  blockquote: (e, r) => clear(e, r).toggleBlockquote().run(),
  horizontalRule: (e, r) => clear(e, r).setHorizontalRule().run(),
  today: (e, r) => clear(e, r).insertContent(`${todayText()} `).run(),
  emoji: trigger(':', 'emoji'),
  bulletList: (e, r) => clear(e, r).toggleBulletList().run(),
  orderedList: (e, r) => clear(e, r).toggleOrderedList().run(),
  taskList: (e, r) => clear(e, r).toggleTaskList().run(),
  image: (e, r, { actions }) => actions.pickImage(at(e, r)),
  imageUrl: (e, r, { actions }) => actions.promptImageUrl(at(e, r)),
  file: (e, r, { actions }) => actions.pickFile(at(e, r)),
  video: (e, r, { actions }) => actions.promptVideo(at(e, r)),
  callout: callout('note'),
  'callout-tip': callout('tip'),
  'callout-warning': callout('warning'),
  'callout-danger': callout('danger'),
  codeBlock: (e, r) => clear(e, r).toggleCodeBlock().run(),
  table: (e, r) => clear(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
  details: (e, r) => clear(e, r).setDetails().run(),
  math: (e, r, { actions }) => actions.editMath('block', at(e, r)),
  inlineMath: (e, r, { actions }) => actions.editMath('inline', at(e, r)),
  toc: (e, r) => clear(e, r).insertContent({ type: 'noteToc' }).run(),
  mention: trigger('@', 'mention'),
  taskLink: trigger('#', 'task'),
  noteLink: trigger('[[', 'note'),
}

export function slashEntry(item: SlashCatalogItem, grouped: boolean): MenuEntry {
  return {
    key: item.id,
    label: item.title,
    description: item.description,
    group: grouped ? item.group : undefined,
    shortcut: item.shortcut,
    leading: { kind: 'icon', icon: item.icon },
    payload: item.id,
  }
}

/**
 * Os objetos de estado entram por REFERÊNCIA: o `configure` do Tiptap funde
 * objeto com objeto (cópia) e só passa direto o que tem padrão `null`. Por isso
 * `state` e `pending` nascem nulos aqui; com cópia, o slash escreveria num
 * "pendente" que ninguém lê.
 */
export interface SlashOptions {
  state: SuggestState | null
  actions: SlashActions | null
  pending: PendingTrigger | null
}

export const SlashCommand = Extension.create<SlashOptions>({
  name: 'slashCommand',

  addOptions() {
    return { state: null, actions: null, pending: null }
  },

  addProseMirrorPlugins() {
    const state = this.options.state
    const actions = this.options.actions ?? NOOP_ACTIONS
    const pending = this.options.pending ?? { value: '' }
    return [
      Suggestion<MenuEntry, MenuEntry>({
        editor: this.editor,
        char: '/',
        pluginKey: new PluginKey('noteSlash'),
        allowSpaces: false,
        startOfLine: false,
        decorationClass: 'note-suggest',
        allow: ({ state: s, range }) => !s.doc.resolve(range.from).parent.type.spec.code,
        items: ({ query }) => {
          const grouped = !query.trim()
          return searchSlash(query).map((item) => slashEntry(item, grouped))
        },
        command: ({ editor, range, props }) => {
          const run = SLASH_RUNNERS[String(props.payload)]
          run?.(editor, range, { actions, pending })
        },
        ...(state ? { render: suggestRender(state, { showEmpty: (q) => q.trim().length > 0 }) } : {}),
      }),
    ]
  },
})
