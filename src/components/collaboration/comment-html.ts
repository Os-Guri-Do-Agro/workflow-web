/**
 * Comentário gravado em HTML vira o markdown leve dos comentários.
 *
 * Por que existe: em 15/12/2026, 868 dos 971 comentários de produção estavam em
 * HTML (`<p><strong>Começou (14/12):</strong> ...`). Eles vêm do editor antigo
 * e de integrações que postam pela API, e o `CommentBody`, que lê markdown
 * leve, mostrava as tags como texto. Em vez de renderizar HTML (`v-html` é
 * proibido aqui: é comentário de colega), o HTML é TRADUZIDO para o markdown
 * que o `parseComment` já entende e desenha com `h()`. Tag fora da lista some
 * e o texto dela fica. Atributo nenhum passa, só o `href` do link, que
 * continua pelo `safeHref` do leitor.
 *
 * Funções puras, sem DOM, para rodar igual no navegador e no teste em Node.
 */

/** O texto parece HTML de comentário (começa com tag de bloco ou tem fechamento de tag comum). */
export function isHtmlComment(body: string): boolean {
  const s = body.trimStart()
  if (/^<(p|div|ul|ol|li|h[1-6]|blockquote|pre|table|br|strong|em|b|i|span|a)\b[^>]*>/i.test(s)) return true
  return /<\/(p|div|li|strong|em|blockquote|h[1-6])>/i.test(body)
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  ordm: 'º',
  ordf: 'ª',
}

/** Entidades HTML para texto. Desconhecida fica como está. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole
    }
    return NAMED[code.toLowerCase()] ?? whole
  })
}

type ListCtx = { kind: 'ul' | 'ol'; n: number }

/**
 * HTML de comentário para markdown leve: parágrafos separados por linha em
 * branco, `<br>` vira quebra, negrito, itálico, código, bloco de código,
 * listas (com numeração), citação, títulos como negrito e link `[texto](url)`.
 */
export function htmlToCommentMarkdown(html: string): string {
  const tokens = html.match(/<!--[\s\S]*?-->|<\/?[a-zA-Z][^>]*>|[^<]+|</g) ?? []
  let out = ''
  const lists: ListCtx[] = []
  let quote = 0
  let pre = false
  const links: { href: string; start: number }[] = []

  /** Começo de linha (com o ">" da citação, quando dentro dela). */
  const newline = (blank = false) => {
    out = out.replace(/[ \t]+$/, '')
    if (!out) return
    if (blank) {
      if (!out.endsWith('\n\n')) out += out.endsWith('\n') ? '\n' : '\n\n'
    } else if (!out.endsWith('\n')) out += '\n'
  }
  const linePrefix = () => (quote ? '> '.repeat(quote) : '')
  const write = (text: string) => {
    if (!text) return
    if (pre) {
      out += text
      return
    }
    if (out === '' || out.endsWith('\n')) {
      text = text.replace(/^\s+/, '')
      if (!text) return
      out += linePrefix()
    }
    out += text
  }

  for (const tok of tokens) {
    if (tok.startsWith('<!--')) continue
    const tag = /^<(\/?)([a-zA-Z0-9]+)([^>]*)>$/.exec(tok)
    if (!tag) {
      const text = decodeEntities(tok === '<' ? '<' : tok)
      write(pre ? text : text.replace(/\s+/g, ' '))
      continue
    }
    const closing = tag[1] === '/'
    const name = tag[2]!.toLowerCase()
    const attrs = tag[3] ?? ''
    switch (name) {
      case 'p':
      case 'div':
      case 'section':
      case 'article':
      case 'table':
      case 'tr':
        // `<li><p>texto</p></li>` (o que o Tiptap grava): o parágrafo de dentro do
        // item não quebra a linha do marcador.
        if (lists.length && /(?:^|\n)(?:> )*\s*(?:- |\d+\. )(?:\[[ x]\] )?$/.test(out)) break
        newline(!lists.length)
        break
      case 'td':
      case 'th':
        if (closing) write(' | ')
        break
      case 'h1':
      case 'h2':
      case 'h3':
      case 'h4':
      case 'h5':
      case 'h6':
        if (closing) {
          out = out.replace(/\s+$/, '')
          out += '**'
          newline(true)
        } else {
          newline(true)
          write('**')
        }
        break
      case 'br':
        if (pre) out += '\n'
        else newline(false)
        break
      case 'strong':
      case 'b':
        write('**')
        break
      case 'em':
      case 'i':
        write('_')
        break
      case 'code':
        if (!pre) write('`')
        break
      case 'pre':
        if (closing) {
          out = out.replace(/\n?$/, '\n') + '```'
          pre = false
          newline(true)
        } else {
          newline(true)
          out += '```\n'
          pre = true
        }
        break
      case 'blockquote':
        newline(true)
        quote = Math.max(0, quote + (closing ? -1 : 1))
        break
      case 'ul':
      case 'ol':
        if (closing) {
          lists.pop()
          newline(!lists.length)
        } else {
          newline(!lists.length)
          const start = Number(/\bstart="?(\d+)/i.exec(attrs)?.[1] ?? 1)
          lists.push({ kind: name, n: start })
        }
        break
      case 'li': {
        if (closing) break
        newline(false)
        const ctx = lists[lists.length - 1]
        const indent = '  '.repeat(Math.max(0, lists.length - 1))
        const checked = /data-checked="true"/i.test(attrs)
        const box = /data-type="taskItem"|data-checked=/i.test(attrs) ? (checked ? '[x] ' : '[ ] ') : ''
        const marker = ctx?.kind === 'ol' ? `${ctx.n++}. ` : '- '
        out += linePrefix() + indent + marker + box
        break
      }
      case 'a': {
        if (closing) {
          const open = links.pop()
          if (!open) break
          const label = out.slice(open.start).trim()
          if (open.href && label) out = out.slice(0, open.start) + `[${label}](${open.href})`
        } else {
          const href = /\bhref\s*=\s*"([^"]*)"|\bhref\s*=\s*'([^']*)'/i.exec(attrs)
          if (out === '' || out.endsWith('\n')) out += linePrefix()
          links.push({ href: decodeEntities(href?.[1] ?? href?.[2] ?? '').trim(), start: out.length })
        }
        break
      }
      case 'hr':
        // O markdown leve não tem divisória: vira só a quebra de bloco.
        newline(true)
        break
      default:
        // span, u, s, small, img, font... somem; o texto delas fica.
        break
    }
  }
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** O corpo do jeito que o leitor de markdown leve espera (HTML antigo traduzido). */
export function normalizeCommentBody(body: string): string {
  return isHtmlComment(body) ? htmlToCommentMarkdown(body) : body
}
