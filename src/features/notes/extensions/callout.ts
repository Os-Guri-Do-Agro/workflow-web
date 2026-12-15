import { Node, mergeAttributes, type NodeViewRenderer } from '@tiptap/core'

/**
 * Destaque (callout) em 4 tons. Grava `<div data-type="callout" data-tone>`
 * com blocos dentro; no markdown vira o alerta do GitHub (`> [!NOTE]`), que o
 * Obsidian e o GitHub também leem.
 */
export type CalloutTone = 'note' | 'tip' | 'warning' | 'danger'

export const CALLOUT_TONES: ReadonlyArray<{ tone: CalloutTone; label: string; alert: string }> = [
  { tone: 'note', label: 'Nota', alert: 'NOTE' },
  { tone: 'tip', label: 'Dica', alert: 'TIP' },
  { tone: 'warning', label: 'Atenção', alert: 'WARNING' },
  { tone: 'danger', label: 'Perigo', alert: 'CAUTION' },
]

export function normalizeTone(value: string | null | undefined): CalloutTone {
  const v = (value ?? '').toLowerCase()
  return (CALLOUT_TONES.find((t) => t.tone === v)?.tone ?? 'note') as CalloutTone
}

/** `NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION` do GitHub para o tom daqui. */
export function toneFromAlert(alert: string): CalloutTone {
  const a = alert.toUpperCase()
  if (a === 'TIP') return 'tip'
  if (a === 'WARNING') return 'warning'
  if (a === 'CAUTION' || a === 'DANGER') return 'danger'
  return 'note'
}

const ALERT_LINE = /^ {0,3}> ?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { tone?: CalloutTone }) => ReturnType
      toggleCallout: (attrs?: { tone?: CalloutTone }) => ReturnType
      setCalloutTone: (tone: CalloutTone) => ReturnType
    }
  }
}

export interface CalloutOptions {
  nodeView: NodeViewRenderer | null
}

export const Callout = Node.create<CalloutOptions>({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addOptions() {
    return { nodeView: null }
  },

  addAttributes() {
    return {
      tone: {
        default: 'note',
        parseHTML: (el) => normalizeTone(el.getAttribute('data-tone')),
        renderHTML: (attrs) => ({ 'data-tone': normalizeTone(attrs.tone as string) }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'callout', class: 'note-callout' }, HTMLAttributes), 0]
  },

  addNodeView() {
    return this.options.nodeView
  },

  addCommands() {
    return {
      setCallout:
        (attrs) =>
        ({ commands }) =>
          commands.wrapIn(this.name, { tone: normalizeTone(attrs?.tone) }),
      toggleCallout:
        (attrs) =>
        ({ editor, commands }) =>
          editor.isActive(this.name)
            ? commands.lift(this.name)
            : commands.wrapIn(this.name, { tone: normalizeTone(attrs?.tone) }),
      setCalloutTone:
        (tone) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, { tone: normalizeTone(tone) }),
    }
  },

  markdownTokenizer: {
    name: 'callout',
    level: 'block',
    start: (src: string) => {
      const m = src.match(/^ {0,3}> ?\[!/m)
      return m?.index ?? -1
    },
    tokenize: (src, _tokens, lexer) => {
      const head = src.match(ALERT_LINE)
      if (!head) return undefined
      // O bloco segue enquanto as linhas começam com ">".
      const lines = src.split('\n')
      const body: string[] = []
      let consumed = 1
      for (let i = 1; i < lines.length; i++) {
        const line = lines[i] ?? ''
        if (!/^ {0,3}>/.test(line)) break
        body.push(line.replace(/^ {0,3}> ?/, ''))
        consumed++
      }
      const raw = lines.slice(0, consumed).join('\n') + (consumed < lines.length ? '\n' : '')
      return {
        type: 'callout',
        raw,
        tone: toneFromAlert(head[1] ?? 'NOTE'),
        tokens: lexer.blockTokens(body.join('\n')),
      }
    },
  },

  parseMarkdown: (token, helpers) => {
    const children = helpers.parseChildren(token.tokens ?? [])
    return helpers.createNode('callout', { tone: token.tone }, children.length ? children : [{ type: 'paragraph' }])
  },

  renderMarkdown: (node, helpers) => {
    const tone = normalizeTone(node.attrs?.tone)
    const alert = CALLOUT_TONES.find((t) => t.tone === tone)?.alert ?? 'NOTE'
    const inner = helpers.renderChildren(node.content ?? [], '\n\n')
    const quoted = inner
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n')
    return `> [!${alert}]\n${quoted}`
  },
})
