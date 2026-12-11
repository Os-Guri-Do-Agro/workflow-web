import type { QueryClient } from '@tanstack/vue-query'
import { prefetchQuerySafely, type RoutePrefetch } from '@/composables/ux/prefetch'
import { getFinanceMe } from '@/service/finance/finance-service'
import { getFinanceHours } from '@/service/finance/finance-hours'
import type { FinanceMe } from '@/service/finance/finance-types'
import { hoursKey } from './components/hours/useFinanceHours'
import { financeMeKey } from './composables/useFinanceMe'
import { financeQuery } from './composables/useFinanceQueries'
import { scopeApiIds, scopeSelection, storedScope, type ScopeCompany } from './composables/useFinanceScope'
import { entriesFilterFrom, monthFrom, noteStatusFrom, yearFrom } from './entries-filter'
import { currentYm, previousYm } from './finance-labels'
import { BUDGET_TABS, LEDGER_TABS, tabFrom } from './finance-tabs'
import { ledgerCompanies } from './ledger-scope'

/**
 * Pré-carregamento das rotas do Financeiro (spec central/09, X4): no hover de
 * 80 ms do menu (ou no foco, ou no toque) a consulta principal da tela já sai,
 * com a MESMA chave e a mesma função da tela (`financeQuery`, `financeKeys`,
 * `entriesFilterFrom`, `scopeSelection`). As rotas carregam este arquivo por
 * `import()` (`routes.ts`): nada daqui entra no pacote de entrada.
 *
 * As empresas da tela vêm do `GET /finance/me` (`['finance', 'me']`, já no
 * cache pelo menu do modo) e da escolha da URL ou do navegador, como no
 * `useCompanyScope`. Nas telas do livro único (Visão geral, Lançamentos,
 * Recorrentes, Orçamento e Ano) a lista é a de `ledgerCompanies`: as empresas
 * com papel mais as marcas da ala (spec central/14, T2.8), a mesma da tela.
 */

async function financeMe(queryClient: QueryClient): Promise<FinanceMe | null> {
  await prefetchQuerySafely(queryClient, { queryKey: financeMeKey, queryFn: getFinanceMe, staleTime: 60_000 })
  const me = queryClient.getQueryData<FinanceMe>(financeMeKey)
  return me?.available ? me : null
}

/** Ids que a tela manda para a API (escolha da URL ou do navegador; vazio = todas da tela). */
function idsFor(list: ScopeCompany[], query: Record<string, unknown>): string[] {
  return scopeApiIds(list, scopeSelection(list, query.empresas, storedScope()))
}

/** Ids do livro único (empresas com papel e marcas da ala) que a tela manda para a API. */
const bookIdsFor = (me: FinanceMe | null, query: Record<string, unknown>) => (me ? idsFor(ledgerCompanies(me), query) : [])

/** Visão geral: resumo do mês (`?mes=`). */
export const prefetchOverview: RoutePrefetch = async ({ route, queryClient }) => {
  const ids = bookIdsFor(await financeMe(queryClient), route.query)
  if (!ids.length) return
  await prefetchQuerySafely(queryClient, financeQuery.summary(ids, monthFrom(route.query, 'mes', currentYm)))
}

/**
 * Lançamentos (`/financeiro/lancamentos`): a página do filtro da URL (padrão:
 * mês corrente, página 1) ou, na aba `?aba=recorrentes`, as regras recorrentes.
 */
export const prefetchEntries: RoutePrefetch = async (context) => {
  if (tabFrom(context.route.query, LEDGER_TABS) === 'recorrentes') return prefetchRecurring(context)
  const { route, queryClient } = context
  const ids = bookIdsFor(await financeMe(queryClient), route.query)
  if (!ids.length) return
  await prefetchQuerySafely(queryClient, financeQuery.entries(entriesFilterFrom(route.query, ids)))
}

/** Recorrentes: as regras das empresas da tela. */
export const prefetchRecurring: RoutePrefetch = async ({ route, queryClient }) => {
  const ids = bookIdsFor(await financeMe(queryClient), route.query)
  if (!ids.length) return
  await prefetchQuerySafely(queryClient, financeQuery.recurring(ids))
}

/** Ano: o ano da URL (`?ano=`). */
export const prefetchYear: RoutePrefetch = async ({ route, queryClient }) => {
  const ids = bookIdsFor(await financeMe(queryClient), route.query)
  if (!ids.length) return
  await prefetchQuerySafely(queryClient, financeQuery.year(ids, yearFrom(route.query)))
}

/**
 * Orçamento (`/financeiro/orcamento`): na aba `?aba=ano`, a matriz do ano; na
 * aba Mês, o orçado e o realizado do ano de UMA empresa (a primeira da escolha).
 * Marca em que a pessoa só tem a ala não tem orçamento da empresa (U3): o bloco
 * Marketing dela carrega na tela.
 */
export const prefetchBudget: RoutePrefetch = async (context) => {
  if (tabFrom(context.route.query, BUDGET_TABS) === 'ano') return prefetchYear(context)
  const { route, queryClient } = context
  const me = await financeMe(queryClient)
  if (!me) return
  const list = ledgerCompanies(me)
  const [companyId] = scopeSelection(list, route.query.empresas, storedScope(), true)
  if (!companyId || !list.find((c) => c.companyId === companyId)?.role) return
  const year = yearFrom(route.query)
  await Promise.all([
    prefetchQuerySafely(queryClient, financeQuery.budgets(companyId, year)),
    prefetchQuerySafely(queryClient, financeQuery.year([companyId], year)),
  ])
}

/** Notas da equipe: empresas em que a pessoa é MANAGER, competência (padrão o mês anterior) e situação. */
export const prefetchTeamNotes: RoutePrefetch = async ({ route, queryClient }) => {
  const me = await financeMe(queryClient)
  const managed = me ? me.companies.filter((c) => c.role === 'MANAGER') : []
  const ids = idsFor(managed, route.query)
  if (!ids.length) return
  await prefetchQuerySafely(
    queryClient,
    financeQuery.teamNotes(ids, monthFrom(route.query, 'competencia', previousYm), noteStatusFrom(route.query)),
  )
}

/** Minhas notas: as notas do ano (`?ano=`) de quem envia. */
export const prefetchMyNotes: RoutePrefetch = async ({ route, queryClient }) => {
  const me = await financeMe(queryClient)
  if (!me?.noteCompanies.length) return
  await prefetchQuerySafely(queryClient, financeQuery.myNotes(yearFrom(route.query)))
}

/** Horas por empresa: o mês da URL (`?mes=`). */
export const prefetchHours: RoutePrefetch = async ({ route, queryClient }) => {
  const me = await financeMe(queryClient)
  if (!me?.companies.length) return
  const month = monthFrom(route.query, 'mes', currentYm)
  await prefetchQuerySafely(queryClient, { queryKey: hoursKey(month), queryFn: () => getFinanceHours(month), staleTime: 30_000 })
}
