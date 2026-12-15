import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'

/**
 * Colar markdown vira texto rico (spec notas-v2, item 2).
 *
 * Só quando o que veio é TEXTO PURO com cara de markdown. HTML colado (de um
 * site, do Word, do Google Docs) continua pelo caminho rico de sempre. A
 * exceção é o HTML de editor de código (VS Code, JetBrains), que vem como
 * `white-space: pre` colorido: aí o texto puro é o markdown que a pessoa quis.
 * Dentro de bloco de código, cola cru.
 */

const BLOCK_SIGNALS: RegExp[] = [
  /^#{1,6}\s+\S/, // título
  /^\s{0,3}[-*+]\s+\[[ xX]\]\s/, // checklist
  /^\s{0,3}[-*+]\s+\S/, // lista
  /^\s{0,3}\d{1,3}[.)]\s+\S/, // lista numerada
  /^\s{0,3}>\s?\S/, // citação
  /^\s{0,3}(```|~~~)/, // bloco de código
  /^\s{0,3}\|.*\|\s*$/, // linha de tabela
  /^\s{0,3}([-*_])(\s*\1){2,}\s*$/, // divisória
]

const INLINE_SIGNALS: RegExp[] = [
  /\*\*[^*\n]+\*\*/, // **negrito**
  /__[^_\n]+__/, // __negrito__
  /\[[^\]\n]+\]\((https?:\/\/|\/|#)[^)\s]+\)/, // [link](url)
  /`[^`\n]+`/, // `código`
  /~~[^~\n]+~~/, // ~~tachado~~
]

/**
 * O texto parece markdown? Exige estrutura: uma linha de bloco (título,
 * lista, citação, cerca de código, tabela) e, se for uma linha só, que seja
 * título, cerca ou checklist. Só marcação em linha conta com duas ou mais
 * marcas, para "2 * 3 = 6" ou um caminho com sublinhado não virarem formatação.
 */
export function looksLikeMarkdown(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed || trimmed.length < 3) return false
  const lines = trimmed.split(/\r?\n/)
  if (/^\s{0,3}(```|~~~)/m.test(trimmed) && /\n\s{0,3}(```|~~~)\s*$/m.test(trimmed)) return true
  if (lines.length >= 2 && lines.some((l) => /^\s{0,3}\|.*\|\s*$/.test(l)) && lines.some((l) => /^\s{0,3}\|?\s*:?-{3,}/.test(l))) {
    return true
  }
  const blockLines = lines.filter((l) => BLOCK_SIGNALS.some((re) => re.test(l))).length
  if (lines.length === 1) {
    const only = lines[0] ?? ''
    if (/^#{1,6}\s+\S/.test(only) || /^\s{0,3}[-*+]\s+\[[ xX]\]\s/.test(only)) return true
  } else if (blockLines >= 1) {
    return true
  }
  const inlineHits = INLINE_SIGNALS.reduce((n, re) => n + (trimmed.match(new RegExp(re.source, 'g'))?.length ?? 0), 0)
  return inlineHits >= 2
}

/** HTML que é só o texto colorido de um editor de código. */
export function isCodeEditorHtml(html: string): boolean {
  return /white-space:\s*pre/i.test(html) && !/<(p|h[1-6]|ul|ol|table|li)\b/i.test(html)
}

export const MarkdownPaste = Extension.create({
  name: 'noteMarkdownPaste',

  addProseMirrorPlugins() {
    const editor = this.editor
    return [
      new Plugin({
        key: new PluginKey('noteMarkdownPaste'),
        props: {
          handlePaste(view, event) {
            const data = event.clipboardData
            if (!data || !editor.markdown) return false
            if (data.files?.length) return false
            const { $from } = view.state.selection
            if ($from.parent.type.spec.code) return false
            const text = data.getData('text/plain')
            const html = data.getData('text/html')
            if (html && !isCodeEditorHtml(html)) return false
            if (!looksLikeMarkdown(text)) return false
            let json
            try {
              json = editor.markdown.parse(text)
            } catch {
              return false
            }
            if (!json?.content?.length) return false
            editor.chain().focus().insertContent(json.content).run()
            return true
          },
        },
      }),
    ]
  },
})
