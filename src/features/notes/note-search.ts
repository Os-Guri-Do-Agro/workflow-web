/**
 * Busca das notas no front (spec notas-v2-deliciosa, itens 15 e 16). Puro,
 * para o teste (`scripts/harness/notas-organizar.test.mjs`).
 *
 * A REGRA de casamento mora na API (`workflow-api/src/note/note-text.ts`): sem
 * acento, sem caixa, todos os termos, no título ou no texto. Aqui ficam o
 * espelho dela para destacar o termo no título e no trecho, a busca local
 * pelo título (o Ctrl+P responde antes da API) e os recentes.
 */

/** Minúsculas e sem acento, um caractere por vez (para mapear de volta). */
function foldChar(ch: string): string {
  return ch.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = ''
  const map: number[] = []
  let i = 0
  for (const ch of text) {
    const f = foldChar(ch)
    for (let k = 0; k < f.length; k++) map.push(i)
    folded += f
    i += ch.length
  }
  map.push(text.length)
  return { folded, map }
}

export function fold(text: string): string {
  return foldWithMap(text).folded
}

/** Termos da busca: até 8 palavras, sem acento e sem caixa (igual à API). */
export function searchTerms(query: string): string[] {
  const seen = new Set<string>()
  for (const raw of fold(query ?? '').split(/\s+/)) {
    const term = raw.replace(/^[^\p{L}\p{N}#@]+|[^\p{L}\p{N}]+$/gu, '')
    if (term) seen.add(term)
    if (seen.size >= 8) break
  }
  return [...seen]
}

export interface HighlightSeg {
  text: string
  hit: boolean
}

/**
 * Pedaços do texto com os termos marcados ("reuniao" marca "Reunião"),
 * todas as ocorrências, sem sobrepor. Renderizado com `v-for` (nunca v-html).
 */
export function highlightSegments(text: string, terms: string[]): HighlightSeg[] {
  const source = text ?? ''
  if (!source || !terms.length) return source ? [{ text: source, hit: false }] : []
  const { folded, map } = foldWithMap(source)
  const ranges: [number, number][] = []
  for (const term of terms) {
    if (!term) continue
    let from = 0
    for (;;) {
      const at = folded.indexOf(term, from)
      if (at < 0) break
      ranges.push([map[at] ?? 0, map[at + term.length] ?? source.length])
      from = at + term.length
    }
  }
  if (!ranges.length) return [{ text: source, hit: false }]
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1])
  const merged: [number, number][] = []
  for (const r of ranges) {
    const last = merged[merged.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else merged.push([r[0], r[1]])
  }
  const segs: HighlightSeg[] = []
  let pos = 0
  for (const [a, b] of merged) {
    if (a > pos) segs.push({ text: source.slice(pos, a), hit: false })
    segs.push({ text: source.slice(a, b), hit: true })
    pos = b
  }
  if (pos < source.length) segs.push({ text: source.slice(pos), hit: false })
  return segs
}

/**
 * Busca local pelo TÍTULO (o Ctrl+P mostra algo na hora, antes da API):
 * todos os termos no título; começo do título primeiro, depois a ordem dada.
 */
export function matchTitles<T extends { title: string }>(items: T[], query: string, max = 8): T[] {
  const terms = searchTerms(query)
  if (!terms.length) return []
  const scored: { item: T; rank: number; i: number }[] = []
  items.forEach((item, i) => {
    const t = fold(item.title || 'Sem título')
    if (!terms.every((term) => t.includes(term))) return
    scored.push({ item, rank: t.startsWith(terms[0] ?? '') ? 0 : 1, i })
  })
  return scored
    .sort((a, b) => a.rank - b.rank || a.i - b.i)
    .slice(0, max)
    .map((s) => s.item)
}

// ── Recentes do "Ir para nota" ────────────────────────────────────────────────

export const RECENT_NOTES_KEY = 'notes.recent'
export const RECENT_NOTES_MAX = 12

/** Lista nova com o id na frente, sem repetir, com teto. */
export function pushRecent(list: string[], id: string, max = RECENT_NOTES_MAX): string[] {
  return [id, ...list.filter((x) => x !== id)].slice(0, max)
}

export function parseRecents(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string').slice(0, RECENT_NOTES_MAX) : []
  } catch {
    return []
  }
}

/**
 * "Recentes" do Ctrl+P: as abertas por último (na ordem em que foram abertas)
 * e, para completar, as editadas por último. Só ids que ainda existem.
 */
export function recentNotes<T extends { id: string; updatedAt: string }>(
  items: T[],
  openedIds: string[],
  max = 8,
): T[] {
  const byId = new Map(items.map((n) => [n.id, n]))
  const out: T[] = []
  for (const id of openedIds) {
    const hit = byId.get(id)
    if (hit && !out.includes(hit)) out.push(hit)
    if (out.length >= max) return out
  }
  const rest = [...items]
    .filter((n) => !out.includes(n))
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
  return [...out, ...rest].slice(0, max)
}
