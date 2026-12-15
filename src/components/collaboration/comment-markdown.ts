/**
 * Markdown leve dos comentários (spec central/10-comentarios): **negrito**,
 * _itálico_ (ou *itálico*), `código`, bloco de código entre ```, lista com
 * "-" ou "1.", citação com ">", link [texto](https://...) e endereço solto.
 *
 * Por que um leitor próprio e não o `marked`: o resultado vira ÁRVORE (o
 * `CommentBody` desenha com `h()`), nunca HTML em `v-html`. Não existe
 * caminho para script, atributo ou `<img>` entrar pelo texto de um colega,
 * e a menção "@Nome" é destacada no mesmo passo. É o mesmo leitor da prévia
 * do campo, então a prévia é fiel.
 *
 * Funções puras (sem Vue) para o teste rodar a regra de verdade.
 */
import { splitMentions } from './comment-mentions'
import { normalizeCommentBody } from './comment-html'

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'mention'; v: string }
  | { t: 'strong'; c: Inline[] }
  | { t: 'em'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'link'; href: string; c: Inline[] }
  | { t: 'br' }

export type Block =
  | { t: 'p'; c: Inline[] }
  | { t: 'ul'; items: Inline[][] }
  | { t: 'ol'; start: number; items: Inline[][] }
  | { t: 'pre'; v: string }
  | { t: 'quote'; c: Block[] }

/** Só esquemas de navegação comuns: `javascript:`, `data:` e afins viram texto. */
export function safeHref(raw: string): string | null {
  const url = raw.trim()
  if (/^mailto:[^\s@]+@[^\s@]+$/i.test(url)) return url
  if (!/^https?:\/\//i.test(url)) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}

const FENCE = /^\s*```/
const QUOTE = /^\s*>\s?/
const BULLET = /^\s*[-*•]\s+/
const ORDERED = /^\s*(\d{1,3})[.)]\s+/
const MAX_DEPTH = 3

/** Texto inteiro → blocos. `names` são os nomes mencionados (destaque do "@"). */
export function parseComment(body: string, names: readonly string[] = [], depth = 0): Block[] {
  // Comentário antigo ou de integração gravado em HTML: traduz antes (comment-html.ts).
  if (depth === 0) body = normalizeCommentBody(body)
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]!
    if (!line.trim()) {
      i++
      continue
    }
    if (FENCE.test(line)) {
      const code: string[] = []
      i++
      while (i < lines.length && !FENCE.test(lines[i]!)) code.push(lines[i++]!)
      i++ // a cerca de fechar (ou o fim)
      blocks.push({ t: 'pre', v: code.join('\n') })
      continue
    }
    if (QUOTE.test(line) && depth < MAX_DEPTH) {
      const inner: string[] = []
      while (i < lines.length && QUOTE.test(lines[i]!)) inner.push(lines[i++]!.replace(QUOTE, ''))
      blocks.push({ t: 'quote', c: parseComment(inner.join('\n'), names, depth + 1) })
      continue
    }
    if (BULLET.test(line)) {
      const items: Inline[][] = []
      while (i < lines.length && BULLET.test(lines[i]!)) {
        items.push(parseInline(lines[i++]!.replace(BULLET, ''), names))
      }
      blocks.push({ t: 'ul', items })
      continue
    }
    const ordered = ORDERED.exec(line)
    if (ordered) {
      const items: Inline[][] = []
      while (i < lines.length && ORDERED.test(lines[i]!)) {
        items.push(parseInline(lines[i++]!.replace(ORDERED, ''), names))
      }
      blocks.push({ t: 'ol', start: Number(ordered[1]) || 1, items })
      continue
    }
    // Parágrafo: linhas seguidas, com a quebra de linha que a pessoa digitou.
    const para: string[] = []
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !FENCE.test(lines[i]!) &&
      !(QUOTE.test(lines[i]!) && depth < MAX_DEPTH) &&
      !BULLET.test(lines[i]!) &&
      !ORDERED.test(lines[i]!)
    ) {
      para.push(lines[i++]!)
    }
    const c: Inline[] = []
    para.forEach((text, n) => {
      if (n > 0) c.push({ t: 'br' })
      c.push(...parseInline(text, names))
    })
    blocks.push({ t: 'p', c })
  }
  return blocks
}

const URL_RE = /https?:\/\/[^\s<>()[\]]+[^\s<>()[\].,;:!?'"]/y
const LINK_RE = /\[([^\]\n]{1,200})\]\(([^)\s]{1,2000})\)/y

/** É fronteira de palavra para abrir/fechar ênfase (snake_case não vira itálico). */
function isWordChar(ch: string | undefined): boolean {
  return !!ch && /[\p{L}\p{N}]/u.test(ch)
}

/** Uma linha → pedaços inline. */
export function parseInline(text: string, names: readonly string[] = [], depth = 0): Inline[] {
  const out: Inline[] = []
  let buffer = ''
  const flush = () => {
    if (!buffer) return
    for (const part of splitMentions(buffer, names)) {
      out.push(part.mention ? { t: 'mention', v: part.text } : { t: 'text', v: part.text })
    }
    buffer = ''
  }
  let i = 0
  while (i < text.length) {
    const ch = text[i]!
    // `código`: o que está dentro não é lido como marcação.
    if (ch === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > i + 1) {
        flush()
        out.push({ t: 'code', v: text.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }
    // [texto](https://...)
    if (ch === '[' && depth < MAX_DEPTH) {
      LINK_RE.lastIndex = i
      const m = LINK_RE.exec(text)
      const href = m ? safeHref(m[2]!) : null
      if (m && href) {
        flush()
        out.push({ t: 'link', href, c: parseInline(m[1]!, names, depth + 1) })
        i += m[0].length
        continue
      }
    }
    // Endereço solto.
    if ((ch === 'h' || ch === 'H') && (i === 0 || !isWordChar(text[i - 1]))) {
      URL_RE.lastIndex = i
      const m = URL_RE.exec(text)
      const href = m ? safeHref(m[0]) : null
      if (m && href) {
        flush()
        out.push({ t: 'link', href, c: [{ t: 'text', v: m[0] }] })
        i += m[0].length
        continue
      }
    }
    // **negrito** / __negrito__
    if ((ch === '*' || ch === '_') && text[i + 1] === ch && depth < MAX_DEPTH) {
      const mark = ch + ch
      const end = text.indexOf(mark, i + 2)
      const inner = end > i + 2 ? text.slice(i + 2, end) : ''
      if (inner && !/^\s/.test(inner) && !/\s$/.test(inner)) {
        flush()
        out.push({ t: 'strong', c: parseInline(inner, names, depth + 1) })
        i = end + 2
        continue
      }
    }
    // *itálico* / _itálico_ (abre fora de palavra, fecha fora de palavra)
    if ((ch === '*' || ch === '_') && !isWordChar(text[i - 1]) && depth < MAX_DEPTH) {
      let end = -1
      for (let j = i + 1; j < text.length; j++) {
        if (text[j] === ch && text[j + 1] !== ch && text[j - 1] !== ch && !isWordChar(text[j + 1])) {
          end = j
          break
        }
      }
      const inner = end > i + 1 ? text.slice(i + 1, end) : ''
      if (inner && !/^\s/.test(inner) && !/\s$/.test(inner)) {
        flush()
        out.push({ t: 'em', c: parseInline(inner, names, depth + 1) })
        i = end + 1
        continue
      }
    }
    buffer += ch
    i++
  }
  flush()
  return out
}

/** Texto sem marcação (citação e cópia): o que uma pessoa leria em voz alta. */
export function plainText(body: string): string {
  const walk = (inl: Inline[]): string =>
    inl
      .map((n) => {
        switch (n.t) {
          case 'text':
          case 'mention':
          case 'code':
            return n.v
          case 'br':
            return ' '
          case 'link':
            return walk(n.c)
          default:
            return walk(n.c)
        }
      })
      .join('')
  const blocks = (list: Block[]): string =>
    list
      .map((b) => {
        switch (b.t) {
          case 'p':
            return walk(b.c)
          case 'pre':
            return b.v
          case 'quote':
            return blocks(b.c)
          default:
            return b.items.map(walk).join(' ')
        }
      })
      .join(' ')
  return blocks(parseComment(body)).replace(/\s+/g, ' ').trim()
}

/**
 * Bloco de citação para o campo: "> Fulano: trecho". Corta em 280 caracteres
 * para a citação não virar cópia do comentário inteiro.
 */
export function quoteFor(author: string, text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  const cut = clean.length > 280 ? `${clean.slice(0, 279).trimEnd()}…` : clean
  return `> **${author.trim() || 'Alguém'}:** ${cut}\n\n`
}

/** Atalhos de formatação no campo: envolve a seleção (ou põe as marcas no cursor). */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  kind: 'bold' | 'italic' | 'code' | 'list' | 'link',
): { value: string; start: number; end: number } {
  const selected = value.slice(start, end)
  if (kind === 'list') {
    const lineStart = value.lastIndexOf('\n', start - 1) + 1
    const block = value.slice(lineStart, end)
    const lines = block.split('\n')
    const allBullets = lines.every((l) => BULLET.test(l) || !l.trim())
    const next = lines.map((l) => (allBullets ? l.replace(BULLET, '') : l.trim() ? `- ${l}` : l)).join('\n')
    const out = value.slice(0, lineStart) + (block ? next : '- ') + value.slice(end)
    const caret = lineStart + (block ? next.length : 2)
    return { value: out, start: block ? lineStart : caret, end: caret }
  }
  if (kind === 'link') {
    const label = selected || 'texto'
    const insert = `[${label}](https://)`
    const out = value.slice(0, start) + insert + value.slice(end)
    // Cursor no endereço, pronto para colar.
    const urlStart = start + label.length + 3
    return { value: out, start: urlStart, end: urlStart + 8 }
  }
  const mark = kind === 'bold' ? '**' : kind === 'italic' ? '_' : '`'
  const out = value.slice(0, start) + mark + selected + mark + value.slice(end)
  return { value: out, start: start + mark.length, end: end + mark.length }
}
