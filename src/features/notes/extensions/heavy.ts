import { InputRule } from '@tiptap/core'
import { PluginKey } from '@tiptap/pm/state'
import { Suggestion, type SuggestionOptions } from '@tiptap/suggestion'
import Emoji, { emojis as EMOJI_LIST, shortcodeToEmoji, type EmojiItem, type EmojiOptions } from '@tiptap/extension-emoji'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import { Markdown } from '@tiptap/markdown'
import { common, createLowlight } from 'lowlight'
import type { MenuEntry } from './suggestion'

/**
 * O pedaço pesado do editor: a lista de ~1.900 emojis, o KaTeX, o markdown
 * (`@tiptap/markdown` com o `marked`) e o realce de código (lowlight com as
 * linguagens comuns). Desce num pedaço próprio, buscado em paralelo com a nota
 * (`loadNoteHeavy` no `useNoteEditor`), para a rota do editor não engordar.
 */

export { EMOJI_LIST, Markdown }
export type { EmojiItem }

/** Realce de código: as linguagens comuns do highlight.js (~40). */
export const lowlight = createLowlight(common)

// ── Emoji ───────────────────────────────────────────────────────────────────

/**
 * O emoji do `@tiptap/extension-emoji` com o comportamento ajustado para a nota:
 * - a escolha entra como TEXTO (o caractere), não como nó. É o que vai para a
 *   busca, para o markdown e para qualquer lugar fora do Nevo sem tradução;
 * - o emoji digitado ou colado continua texto: a extensão original trocava
 *   todo emoji do documento por um nó ao abrir, o que reescreveria o HTML das
 *   notas antigas;
 * - nada de imagem de CDN de terceiro (`fallbackImage`) nem do teste de canvas
 *   que ela faz ao criar o editor;
 * - o nó continua existindo só para LER `<span data-type="emoji">` colado de
 *   outro editor Tiptap, e desenha o caractere.
 */
export const NoteEmoji = Emoji.extend({
  addOptions() {
    return {
      ...(this.parent?.() as EmojiOptions),
      enableEmoticons: false,
      forceFallbackImages: false,
    }
  },

  addStorage() {
    return {
      emojis: this.options.emojis,
      isSupported: () => true,
    }
  },

  renderHTML({ node, HTMLAttributes }) {
    const item = shortcodeToEmoji(node.attrs.name as string, this.options.emojis)
    return ['span', { ...HTMLAttributes, 'data-type': 'emoji' }, item?.emoji ?? `:${node.attrs.name}:`]
  },

  renderMarkdown: (node) => {
    const item = shortcodeToEmoji(node.attrs?.name as string, EMOJI_LIST)
    return item?.emoji ?? `:${node.attrs?.name ?? ''}:`
  },

  addInputRules() {
    const list = this.options.emojis
    return [
      // ":tada:" digitado vira 🎉 (texto).
      new InputRule({
        find: /:([a-zA-Z0-9_+-]+):$/,
        handler: ({ state, range, match }) => {
          const item = shortcodeToEmoji(match[1] ?? '', list)
          if (!item?.emoji) return null
          state.tr.insertText(item.emoji, range.from, range.to)
        },
      }),
    ]
  },

  addPasteRules() {
    return []
  },

  addProseMirrorPlugins() {
    // Itens e desenho vêm do `configure`; o comando e a regra são daqui (a
    // extensão original inseria um nó).
    const fromConfig = this.options.suggestion as unknown as Partial<Omit<SuggestionOptions<MenuEntry, MenuEntry>, 'editor'>>
    return [
      Suggestion<MenuEntry, MenuEntry>({
        ...fromConfig,
        editor: this.editor,
        char: ':',
        pluginKey: new PluginKey('noteEmojiSuggestion'),
        decorationClass: 'note-suggest',
        command: ({ editor, range, props }) => {
          const char = String(props.payload ?? '')
          if (!char) return
          editor.chain().focus().insertContentAt(range, `${char} `).run()
        },
        allow: ({ state, range }) => {
          const $from = state.doc.resolve(range.from)
          return !$from.parent.type.spec.code
        },
      }),
    ]
  },
})

// ── Fórmula ─────────────────────────────────────────────────────────────────

/**
 * `$...$` em linha no markdown colado: a regra da extensão pegava "R$ 10 e
 * R$ 20" como fórmula. Aqui vale a regra do Pandoc: depois do `$` de abertura
 * e antes do de fechamento não pode haver espaço, e o de fechamento não pode
 * vir colado num dígito ("R$10 e R$20" continua texto).
 */
export function matchInlineMath(src: string): { raw: string; latex: string } | null {
  // Sem lookbehind de propósito (WebKit antigo não tem): a borda é conferida à mão.
  const m = src.match(/^\$([^$\n]+?)\$(?!\d)(?!\$)/)
  const body = m?.[1]
  if (!m || !body || /^\s/.test(body) || /\s$/.test(body)) return null
  return { raw: m[0], latex: body.trim() }
}

export interface MathOptions {
  /** Clique (ou Enter) numa fórmula: abre a edição. */
  onClick?: (kind: 'inline' | 'block', pos: number) => void
}

/**
 * As fórmulas do `@tiptap/extension-mathematics` (KaTeX), com erro de LaTeX
 * mostrando o texto em vez de derrubar a nota, e a regra de `$` acima.
 */
export function buildMathExtensions(options: MathOptions = {}) {
  const katexOptions = { throwOnError: false, strict: 'ignore' as const }
  const NoteInlineMath = InlineMath.extend({
    markdownTokenizer: {
      name: 'inlineMath',
      level: 'inline',
      start: (src: string) => src.indexOf('$'),
      tokenize: (src: string) => {
        const hit = matchInlineMath(src)
        return hit ? { type: 'inlineMath', raw: hit.raw, latex: hit.latex } : undefined
      },
    },
  }).configure({
    katexOptions,
    onClick: options.onClick ? (_node, pos) => options.onClick?.('inline', pos) : undefined,
  })
  const NoteBlockMath = BlockMath.configure({
    katexOptions,
    onClick: options.onClick ? (_node, pos) => options.onClick?.('block', pos) : undefined,
  })
  return [NoteBlockMath, NoteInlineMath]
}
