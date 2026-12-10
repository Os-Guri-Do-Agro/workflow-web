/**
 * Menção no próprio texto do comentário (spec central/08-telas-do-dia).
 *
 * Antes a menção era um SEGUNDO campo ("Mencionar alguém"): quem escrevia
 * "@Marcel olha isso" direto no texto, o jeito que todo mundo escreve, não
 * notificava ninguém, e o comentário saía com a arroba sem efeito. Agora o "@"
 * no texto abre a lista de pessoas da empresa, e na hora de enviar vale o que
 * está escrito: "@Nome Completo", ou "@Primeiro" quando só uma pessoa da
 * empresa tem esse primeiro nome.
 *
 * Funções puras (sem Vue) para o roteiro testar a regra de verdade.
 */

export interface MentionCandidate {
  id: string
  name: string
}

/** Sem acento e sem caixa: "Letícia" casa com "@leticia". */
export function foldName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * O "@" que está sendo digitado no cursor: onde começa e o que já foi escrito
 * depois dele. `null` quando o cursor não está num "@palavra" (o "@" precisa
 * começar o texto ou vir depois de espaço, para e-mail não abrir a lista).
 */
export function mentionAtCaret(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret)
  const match = /(^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(before)
  if (!match) return null
  const start = before.length - match[2]!.length - 1
  return { start, query: match[2]! }
}

/** Pessoas cujo nome (ou e-mail) começa por algum pedaço do que foi digitado. */
export function filterCandidates<T extends MentionCandidate & { email?: string | null }>(
  people: readonly T[],
  query: string,
  limit = 6,
): T[] {
  const q = foldName(query)
  const scored = people
    .map((person) => {
      const name = foldName(person.name)
      if (!q) return { person, score: 1 }
      if (name.startsWith(q)) return { person, score: 0 }
      if (name.split(/\s+/).some((part) => part.startsWith(q))) return { person, score: 1 }
      if (person.email && foldName(person.email).startsWith(q)) return { person, score: 2 }
      return null
    })
    .filter((x): x is { person: T; score: number } => !!x)
  scored.sort((a, b) => a.score - b.score || a.person.name.localeCompare(b.person.name, 'pt-BR'))
  return scored.slice(0, limit).map((x) => x.person)
}

/** Texto depois do "@" que fecha a menção: fim, espaço, pontuação. */
const AFTER = /^(?:$|[\s.,;:!?)\]}"'])/u

/**
 * Quem está mencionado no texto final. Casa "@Nome Completo" (sem acento e
 * sem caixa) e "@Primeiro" quando o primeiro nome é único entre as pessoas.
 * Nomes mais longos primeiro: "@Ana Beatriz" não vira "@Ana".
 */
export function resolveMentions(text: string, people: readonly MentionCandidate[]): string[] {
  const folded = foldName(text)
  const firstCount = new Map<string, number>()
  for (const person of people) {
    const first = foldName(person.name).split(/\s+/)[0] ?? ''
    if (first) firstCount.set(first, (firstCount.get(first) ?? 0) + 1)
  }
  const found = new Set<string>()
  const sorted = [...people].sort((a, b) => b.name.length - a.name.length)
  for (const person of sorted) {
    const full = foldName(person.name)
    const first = full.split(/\s+/)[0] ?? ''
    const variants = [full]
    if (first && first !== full && firstCount.get(first) === 1) variants.push(first)
    for (const variant of variants) {
      let from = 0
      while (variant) {
        const at = folded.indexOf('@' + variant, from)
        if (at < 0) break
        const startOk = at === 0 || /\s/.test(folded[at - 1]!)
        const rest = folded.slice(at + 1 + variant.length)
        if (startOk && AFTER.test(rest)) {
          found.add(person.id)
          break
        }
        from = at + 1
      }
      if (found.has(person.id)) break
    }
  }
  return [...found]
}

/**
 * Divide o corpo em texto e menções para destacar "@Nome" na leitura. Vale o
 * nome completo e o primeiro nome, sem acento e sem caixa ("@leticia" também
 * acende): a mesma leitura do `resolveMentions`.
 */
export function splitMentions(
  body: string,
  names: readonly string[],
): Array<{ text: string; mention: boolean }> {
  const variants = new Set<string>()
  for (const name of names) {
    const full = foldName(name)
    if (!full) continue
    variants.add(full)
    variants.add(full.split(/\s+/)[0]!)
  }
  if (!variants.size) return [{ text: body, mention: false }]
  // Texto em NFC: tirar o acento não muda o comprimento, então a posição no
  // texto dobrado é a mesma no original.
  const source = body.normalize('NFC')
  const folded = source
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
  // Caractere raro que muda de tamanho ao baixar a caixa: sem destaque, nunca
  // destaque no lugar errado.
  if (folded.length !== source.length) return [{ text: source, mention: false }]
  const sorted = [...variants].sort((a, b) => b.length - a.length)
  const ranges: Array<[number, number]> = []
  for (let i = 0; i < folded.length; i++) {
    if (folded[i] !== '@' || (i > 0 && !/\s/.test(folded[i - 1]!))) continue
    const hit = sorted.find((v) => folded.startsWith(v, i + 1) && AFTER.test(folded.slice(i + 1 + v.length)))
    if (hit) {
      ranges.push([i, i + 1 + hit.length])
      i += hit.length
    }
  }
  if (!ranges.length) return [{ text: source, mention: false }]
  const parts: Array<{ text: string; mention: boolean }> = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (start > cursor) parts.push({ text: source.slice(cursor, start), mention: false })
    parts.push({ text: source.slice(start, end), mention: true })
    cursor = end
  }
  if (cursor < source.length) parts.push({ text: source.slice(cursor), mention: false })
  return parts
}
