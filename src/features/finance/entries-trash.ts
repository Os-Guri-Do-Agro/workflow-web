/**
 * Lixeira em lote dos Lançamentos (spec central/02 e central/09, X3): funções
 * puras, sem Vue nem API, para a tela e para o teste em Node.
 *
 * A API (`POST /finance/entries/bulk`, ação `delete`) só manda para a lixeira o
 * que a pessoa edita (MANAGER, a seleção já é só isso) e o que NÃO é pagamento
 * de nota fiscal. A tela repete a regra para tirar da lista na hora o que vai
 * sair, dizer quantos foram e saber o que restaurar no Desfazer.
 */

interface TrashableEntry {
  id: string
  fiscalNoteId?: string | null
}

interface SummableEntry {
  id: string
  kind: 'INCOME' | 'EXPENSE'
  status: 'PAID' | 'PLANNED'
  amountCents: number
}

interface Sums {
  income: number
  expense: number
  plannedIncome: number
  plannedExpense: number
}

interface Page<E> {
  items: E[]
  total: number
  sums: Sums
}

/** Separa a seleção no que vai para a lixeira e no que a API deixa de fora (pagamento de nota). */
export function splitTrashable<E extends TrashableEntry>(entries: E[]): { trash: E[]; kept: E[] } {
  const trash: E[] = []
  const kept: E[] = []
  for (const e of entries) (e.fiscalNoteId ? kept : trash).push(e)
  return { trash, kept }
}

/** "3 lançamentos na lixeira" (X9: o que aconteceu, com o objeto, sem travessão). */
export function trashMessage(count: number): string {
  return count === 1 ? '1 lançamento na lixeira' : `${count.toLocaleString('pt-BR')} lançamentos na lixeira`
}

/** Linha de apoio quando parte da seleção ficou de fora. */
export function trashKeptNote(kept: number): string | undefined {
  if (!kept) return undefined
  return kept === 1
    ? '1 pagamento de nota fiscal ficou de fora: desfaça o pagamento na nota.'
    : `${kept} pagamentos de nota fiscal ficaram de fora: desfaça o pagamento na nota.`
}

/**
 * A página da lista sem os lançamentos `ids`: some da linha, do total e das
 * somas (mesma regra do `sumsOf` da API: tipo x situação). Devolve a MESMA
 * página quando nada dela saiu (o Vue Query não redesenha à toa).
 */
export function withoutEntries<P extends Page<SummableEntry>>(page: P, ids: Iterable<string>): P {
  const gone = new Set(ids)
  const removed = page.items.filter((e) => gone.has(e.id))
  if (!removed.length) return page
  const sums = { ...page.sums }
  for (const e of removed) {
    if (e.kind === 'INCOME') {
      if (e.status === 'PAID') sums.income -= e.amountCents
      else sums.plannedIncome -= e.amountCents
    } else if (e.status === 'PAID') sums.expense -= e.amountCents
    else sums.plannedExpense -= e.amountCents
  }
  return {
    ...page,
    items: page.items.filter((e) => !gone.has(e.id)),
    total: Math.max(0, page.total - removed.length),
    sums,
  } as P
}

/**
 * Resultado do Desfazer (restaurar um por um, em paralelo). 404 conta como
 * "já estava de volta" (não é falha); qualquer outra recusa conta como falha.
 */
export function restoreOutcome(results: Array<{ ok: boolean; status?: number }>): { restored: number; failed: number } {
  let restored = 0
  let failed = 0
  for (const r of results) {
    if (r.ok) restored++
    else if (r.status !== 404) failed++
  }
  return { restored, failed }
}
