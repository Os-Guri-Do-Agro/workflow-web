import type { AnyExtension, Editor, NodeViewRenderer } from '@tiptap/core'
import { Extension } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import TextAlign from '@tiptap/extension-text-align'
import TaskList from '@tiptap/extension-task-list'
import TaskItem from '@tiptap/extension-task-item'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import Highlight from '@tiptap/extension-highlight'
import Typography from '@tiptap/extension-typography'
import Superscript from '@tiptap/extension-superscript'
import Subscript from '@tiptap/extension-subscript'
import CharacterCount from '@tiptap/extension-character-count'
import { TextStyle } from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import FileHandler from '@tiptap/extension-file-handler'
import { TableOfContents, type TableOfContentData } from '@tiptap/extension-table-of-contents'
import { Callout } from './callout'
import { NoteVideo } from './video'
import { NoteImage, NoteFile, NoteTocBlock } from './media'
import type { MentionOptions } from '@tiptap/extension-mention'
import { NoteLink, PersonMention, TaskLink } from './chips'
import { SearchReplace } from './search-replace'
import { MarkdownPaste } from './markdown-paste'
import { SlashCommand, type PendingTrigger, type SlashActions } from './slash-command'
import { suggestRender, type MenuEntry, type SuggestState } from './suggestion'
import type * as Heavy from './heavy'

/**
 * A LISTA ÚNICA de extensões do editor de notas.
 *
 * Módulo puro (nada de `.vue`, nada de serviço com `import.meta.env`): o
 * `useNoteEditor` monta o editor com ela, e o teste de compatibilidade
 * (`scripts/harness/notas-v2.test.mjs`) monta um editor sem tela com ELA
 * MESMA para provar que as notas de produção abrem iguais. NodeViews, menus
 * e envio de arquivo entram por opção; sem eles, cada nó usa o próprio
 * `renderHTML`, que é o que vai para o banco de qualquer jeito.
 *
 * Regra do TipTap 3: Link e Underline vêm DENTRO do StarterKit; declarar de
 * novo por fora derruba o editor com "duplicate extension names".
 */

/** O que vem do pedaço pesado (`extensions/heavy.ts`), carregado em paralelo com a nota. */
export type NoteHeavy = Pick<typeof Heavy, 'NoteEmoji' | 'buildMathExtensions' | 'Markdown' | 'lowlight'>

export interface NoteViews {
  image?: NodeViewRenderer
  file?: NodeViewRenderer
  codeBlock?: NodeViewRenderer
  callout?: NodeViewRenderer
  video?: NodeViewRenderer
  toc?: NodeViewRenderer
  mention?: NodeViewRenderer
  taskLink?: NodeViewRenderer
  noteLink?: NodeViewRenderer
}

export interface NoteSources {
  people: (query: string) => MenuEntry[] | Promise<MenuEntry[]>
  tasks: (query: string) => MenuEntry[] | Promise<MenuEntry[]>
  notes: (query: string) => MenuEntry[] | Promise<MenuEntry[]>
  emojis: (query: string) => MenuEntry[] | Promise<MenuEntry[]>
}

export interface NoteMenus {
  slash: SuggestState
  mention: SuggestState
  task: SuggestState
  note: SuggestState
  emoji: SuggestState
}

export interface NoteExtensionsOptions {
  heavy: NoteHeavy
  placeholder?: string
  menus?: NoteMenus
  sources?: Partial<NoteSources>
  actions?: SlashActions
  pending?: PendingTrigger
  views?: NoteViews
  /** Arquivo colado ou solto no texto. `pos` nulo = colado (vai no cursor). */
  onFiles?: (editor: Editor, files: File[], pos: number | null, html: string) => void
  /** Títulos da nota para o sumário. */
  onToc?: (anchors: TableOfContentData) => void
}

/** Enter (ou duplo clique) numa fórmula selecionada abre a edição. */
function mathKeyboard(onEdit: SlashActions['editMath'] | undefined) {
  return Extension.create({
    name: 'noteMathKeyboard',
    addKeyboardShortcuts() {
      return {
        Enter: ({ editor }) => {
          const sel = editor.state.selection
          if (!(sel instanceof NodeSelection) || !onEdit) return false
          const name = sel.node.type.name
          if (name !== 'blockMath' && name !== 'inlineMath') return false
          onEdit(name === 'blockMath' ? 'block' : 'inline', sel.from)
          return true
        },
      }
    },
  })
}

export function buildNoteExtensions(options: NoteExtensionsOptions): AnyExtension[] {
  const { heavy, menus, sources = {}, views = {}, actions, pending = { value: '' } } = options
  const render = (state: SuggestState | undefined, showEmpty?: (q: string) => boolean) =>
    state ? { render: suggestRender(state, { showEmpty }) } : {}
  const ask = (fn: ((q: string) => MenuEntry[] | Promise<MenuEntry[]>) | undefined) => ({ query }: { query: string }) =>
    fn ? fn(query) : []
  const takePending = (kind: PendingTrigger['value']) => pending.value === kind

  const codeBlock = CodeBlockLowlight.extend({
    addNodeView() {
      return views.codeBlock ?? null
    },
  }).configure({ lowlight: heavy.lowlight, defaultLanguage: null, HTMLAttributes: {} })

  return [
    StarterKit.configure({
      // Substituído pelo CodeBlockLowlight, que tem realce de sintaxe.
      codeBlock: false,
      dropcursor: { color: 'var(--accent)', width: 2 },
      link: {
        openOnClick: false,
        autolink: true,
        // URL colada com texto selecionado vira link no texto.
        linkOnPaste: true,
        defaultProtocol: 'https',
        HTMLAttributes: { class: 'editor-link' },
      },
    }),
    Placeholder.configure({
      placeholder: ({ node }) => {
        if (node.type.name === 'heading') return `Título ${node.attrs.level}`
        return options.placeholder ?? 'Escreva, ou digite "/" para blocos, "@" para pessoas e "#" para tarefas'
      },
    }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: true }),
    TableRow,
    TableCell,
    TableHeader,
    NoteImage.configure({ nodeView: views.image ?? null }),
    NoteFile.configure({ nodeView: views.file ?? null }),
    Highlight.configure({ multicolor: true }),
    Typography,
    Superscript,
    Subscript,
    CharacterCount,
    TextStyle,
    Color,
    codeBlock,
    // O Details não tem markdown no Tiptap (sumiria do "Baixar .md"): sai como
    // <details> do GitHub, com o resumo e o conteúdo em markdown.
    Details.extend({
      renderMarkdown: (node, helpers) => {
        const [summary, body] = node.content ?? []
        const title = (summary?.content ?? []).map((c: { text?: string }) => c.text ?? '').join('') || 'Detalhes'
        const inner = body ? helpers.renderChildren(body.content ?? [], '\n\n') : ''
        return `<details>\n<summary>${title}</summary>\n\n${inner}\n\n</details>`
      },
    }).configure({ persist: true, HTMLAttributes: { class: 'note-details' } }),
    DetailsSummary,
    DetailsContent,
    Callout.configure({ nodeView: views.callout ?? null }),
    NoteVideo.configure({ nodeView: views.video ?? null }),
    NoteTocBlock.configure({ nodeView: views.toc ?? null }),
    PersonMention.configure({
      nodeView: views.mention ?? null,
      // O Mention tipa a sugestão pelos atributos dele; aqui a escolha é a
      // entrada do menu (MenuEntry), traduzida no `command`.
      suggestion: {
        char: '@',
        allowSpaces: true,
        decorationClass: 'note-suggest',
        items: ask(sources.people),
        command: ({ editor, range, props }: { editor: Editor; range: { from: number; to: number }; props: MenuEntry }) => {
          const attrs = props.payload as { id: string; label: string }
          const nodeAfter = editor.view.state.selection.$to.nodeAfter
          const to = nodeAfter?.text?.startsWith(' ') ? range.to + 1 : range.to
          editor
            .chain()
            .focus()
            .insertContentAt({ from: range.from, to }, [
              { type: 'mention', attrs: { ...attrs, mentionSuggestionChar: '@' } },
              { type: 'text', text: ' ' },
            ])
            .run()
        },
        allow: ({ state, range }: { state: Editor['state']; range: { from: number; to: number } }) => {
          const $from = state.doc.resolve(range.from)
          if ($from.parent.type.spec.code) return false
          const query = state.doc.textBetween(range.from, range.to, ' ').slice(1)
          return !/^\s/.test(query) && query.length <= 40 && query.split(' ').length <= 4
        },
        ...render(menus?.mention, (q) => q.trim().length > 0),
      } as unknown as MentionOptions['suggestion'],
    }),
    TaskLink.configure({
      nodeView: views.taskLink ?? null,
      pendingOpen: () => takePending('task'),
      suggestion: {
        items: ask(sources.tasks),
        ...render(menus?.task, (q) => q.trim().length > 0 || takePending('task')),
      },
    }),
    NoteLink.configure({
      nodeView: views.noteLink ?? null,
      suggestion: {
        items: ask(sources.notes),
        ...render(menus?.note, () => true),
      },
    }),
    heavy.NoteEmoji.configure({
      suggestion: {
        items: ({ query }: { query: string }) => (query || takePending('emoji') ? (sources.emojis?.(query) ?? []) : []),
        ...render(menus?.emoji),
      },
    }),
    ...heavy.buildMathExtensions({
      onClick: actions ? (kind, pos) => actions.editMath(kind, pos) : undefined,
    }),
    mathKeyboard(actions?.editMath),
    FileHandler.configure({
      onPaste: options.onFiles ? (editor, files, html) => options.onFiles?.(editor, files, null, html ?? '') : undefined,
      onDrop: options.onFiles ? (editor, files, pos) => options.onFiles?.(editor, files, pos, '') : undefined,
    }),
    TableOfContents.configure({
      anchorTypes: ['heading'],
      onUpdate: options.onToc,
      // A rolagem é medida pela própria tela (NoteToc): sem ouvinte na janela.
      scrollParent: (() => null) as unknown as () => Window,
    }),
    SearchReplace,
    heavy.Markdown.configure({ indentation: { style: 'space', size: 2 }, markedOptions: { gfm: true } }),
    MarkdownPaste,
    SlashCommand.configure({ state: menus?.slash ?? null, actions, pending }),
  ]
}

/** Nomes das extensões da lista (o teste confere que nada some ou duplica). */
export function noteExtensionNames(list: AnyExtension[]): string[] {
  return list.map((ext) => ext.name)
}
