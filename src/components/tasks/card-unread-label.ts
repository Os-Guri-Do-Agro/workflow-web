/**
 * Rótulo acessível (e `title`) do indicador de comentários novos no card do
 * board (spec central/10, "Onde mostrar os não lidos"). Sem novos, `null`: o
 * card não mostra nada. Função pura: prova em
 * `scripts/harness/tarefas-instantaneas.test.mjs`.
 */
export function unreadLabel(count: number, mentioned: boolean): string | null {
  if (!Number.isFinite(count) || count <= 0) return null
  if (mentioned) {
    return count === 1
      ? 'Mencionaram você num comentário novo'
      : `Mencionaram você em ${count} comentários novos`
  }
  return count === 1 ? '1 comentário novo' : `${count} comentários novos`
}
