/**
 * Rodapé da nota: palavras e tempo de leitura (spec notas-v2, item 10).
 * 220 palavras por minuto, a média de leitura em português de texto de
 * trabalho; nunca "0 min" para uma nota com texto.
 */
export const WORDS_PER_MINUTE = 220

const fmt = new Intl.NumberFormat('pt-BR')

export function readingStats(words: number): { words: number; minutes: number; label: string } {
  const n = Math.max(0, Math.floor(words || 0))
  const minutes = n ? Math.max(1, Math.round(n / WORDS_PER_MINUTE)) : 0
  const count = `${fmt.format(n)} ${n === 1 ? 'palavra' : 'palavras'}`
  return { words: n, minutes, label: minutes ? `${count} · ${minutes} min de leitura` : count }
}
