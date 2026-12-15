/**
 * Descrição da agenda (spec central/18): a pessoa escreve texto puro e a
 * página desenha só três coisas, sem HTML nenhum vindo de fora:
 * - `**negrito**` (na mesma linha);
 * - quebras de linha (o `white-space: pre-line` de quem desenha);
 * - links `http(s)://`, que abrem em aba nova.
 *
 * Puro, sem DOM. Quem desenha é `components/BrandText.ts` (com `h()`, nunca
 * `v-html`). Testado em `scripts/harness/brand-text.test.mjs`.
 */

export type BrandSegment =
  | { kind: 'text'; value: string }
  | { kind: 'bold'; value: string }
  | { kind: 'link'; value: string; href: string }

const URL_RE = /https?:\/\/[^\s<>"']+/g
/** Pontuação que fecha a frase e não faz parte do link. */
const TRAILING = /[.,;:!?)\]]+$/

function pushText(out: BrandSegment[], value: string) {
  if (!value) return
  const last = out[out.length - 1]
  if (last && last.kind === 'text') last.value += value
  else out.push({ kind: 'text', value })
}

/** Texto comum com os links separados. */
function withLinks(out: BrandSegment[], text: string) {
  let from = 0
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0
    let url = match[0]
    const tail = url.match(TRAILING)?.[0] ?? ''
    if (tail) url = url.slice(0, -tail.length)
    pushText(out, text.slice(from, start))
    let ok = false
    try {
      const parsed = new URL(url)
      ok = parsed.protocol === 'https:' || parsed.protocol === 'http:'
    } catch {
      ok = false
    }
    if (ok) out.push({ kind: 'link', value: url.replace(/^https?:\/\//, ''), href: url })
    else pushText(out, url)
    from = start + url.length
  }
  pushText(out, text.slice(from))
}

/** Os pedaços da descrição, na ordem. Negrito não atravessa linha. */
export function parseBrandText(input: string | null | undefined): BrandSegment[] {
  const text = (input ?? '').replace(/\r\n?/g, '\n')
  const out: BrandSegment[] = []
  const lines = text.split('\n')
  lines.forEach((line, i) => {
    let from = 0
    for (const match of line.matchAll(/\*\*([^*\n]+?)\*\*/g)) {
      const start = match.index ?? 0
      withLinks(out, line.slice(from, start))
      const inner = match[1]!.trim()
      if (inner) out.push({ kind: 'bold', value: inner })
      from = start + match[0].length
    }
    withLinks(out, line.slice(from))
    if (i < lines.length - 1) pushText(out, '\n')
  })
  return out
}

/** O texto sem as marcas (para `alt`, prévia de link e contagem). */
export function plainBrandText(input: string | null | undefined): string {
  return parseBrandText(input)
    .map((s) => (s.kind === 'link' ? s.href : s.value))
    .join('')
}
