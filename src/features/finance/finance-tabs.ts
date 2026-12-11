import type { LocationQuery, LocationQueryRaw, RouteLocationRaw } from 'vue-router'

/**
 * Abas das telas do Financeiro que juntaram duas (spec central/14, U11):
 * - Lançamentos: `Lançamentos` | `Recorrentes`  (`?aba=recorrentes`)
 * - Orçamento:   `Mês` | `Ano`                  (`?aba=ano`)
 *
 * A aba mora na URL (`?aba=`): link colado e Voltar funcionam, e o pré-carregamento
 * da rota lê a mesma chave (`finance-prefetch.ts`). A PRIMEIRA aba é a padrão e
 * não leva `aba` na URL. Trocar de aba só troca o `aba`: empresas, mês e `?ano=`
 * seguem junto.
 */
export interface FinanceTabDef {
  key: string
  label: string
}

export const LEDGER_TABS: readonly FinanceTabDef[] = [
  { key: 'lancamentos', label: 'Lançamentos' },
  { key: 'recorrentes', label: 'Recorrentes' },
]

export const BUDGET_TABS: readonly FinanceTabDef[] = [
  { key: 'mes', label: 'Mês' },
  { key: 'ano', label: 'Ano' },
]

const firstKey = (tabs: readonly FinanceTabDef[]) => tabs[0]?.key ?? ''

/** A aba da URL (`?aba=`); valor desconhecido ou ausente cai na primeira. */
export function tabFrom(query: LocationQuery, tabs: readonly FinanceTabDef[]): string {
  const raw = query.aba
  const value = Array.isArray(raw) ? raw[0] : raw
  return tabs.find((t) => t.key === value)?.key ?? firstKey(tabs)
}

/** A query com a aba trocada (a primeira aba tira o `aba`); o resto segue. */
export function tabQuery(query: LocationQuery, tabs: readonly FinanceTabDef[], key: string): LocationQueryRaw {
  const next: LocationQueryRaw = { ...query }
  if (key === firstKey(tabs)) delete next.aba
  else next.aba = key
  return next
}

/**
 * Redirecionamento das rotas antigas para a aba nova, mantendo os outros
 * parâmetros (`/financeiro/ano?ano=2025&empresas=x` vira
 * `/financeiro/orcamento?aba=ano&ano=2025&empresas=x`).
 */
export function redirectToTab(path: string, tab: string) {
  return (to: { query: LocationQuery; hash: string }): RouteLocationRaw => ({
    path,
    query: { ...to.query, aba: tab },
    hash: to.hash,
  })
}
