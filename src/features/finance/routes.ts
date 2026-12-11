import type { RouteRecordRaw } from 'vue-router'
import type { RoutePrefetch } from '@/composables/ux/prefetch'
import { marketingAreaRedirect, redirectToTab } from './finance-tabs'

/**
 * Rotas do módulo Financeiro (spec docs/specs/2026/q4/q4-3/central/02-financeiro-e-notas.md).
 * Nomes e caminhos são contrato com o catálogo do menu (spec 01) e com os
 * links dos avisos da API: não mudar sem mudar os dois.
 *
 * `/financeiro/**` é rota DONA do modo Financeiro (épico, D3).
 *
 * Sem layout pai: cada tela desenha o próprio cabeçalho (`FinancePage`), e a
 * escolha de empresas segue de uma tela para outra (`useCompanyScope`).
 * Nenhuma rota redireciona por papel: quem não tem acesso vê quem tem.
 *
 * Recorrentes e Ano são ABAS (spec central/14, U11): Lançamentos tem
 * `?aba=recorrentes` e Orçamento tem `?aba=ano`. As rotas antigas
 * `/financeiro/recorrentes` e `/financeiro/ano` só redirecionam, mantendo os
 * outros parâmetros (`?ano=`, `?empresas=`...), e saíram do menu.
 *
 * Livro único (spec central/14, Parte 2): a área separada "Marketing" saiu. O
 * gasto da ala é lançamento da empresa da marca, então `/financeiro/marketing`
 * só redireciona para Lançamentos com `?origem=marketing` (ou para o Orçamento),
 * traduzindo mês, grupo, marca e filtros (`marketingAreaRedirect`). O nome
 * `finance-marketing` fica no redirecionamento: link antigo por nome continua.
 *
 * `meta.prefetch` (spec central/09, X4): a consulta principal de cada tela sai
 * no hover de 80 ms do link, com a mesma chave da tela (`finance-prefetch.ts`,
 * carregado por `import()`: nada dele entra no pacote de entrada).
 */
type FinancePrefetchName = keyof typeof import('./finance-prefetch')

function prefetch(name: FinancePrefetchName): RoutePrefetch {
  return async (context) => {
    const mod = await import('./finance-prefetch')
    await mod[name](context)
  }
}

export const financeRoutes: RouteRecordRaw[] = [
  {
    path: '/financeiro',
    name: 'finance',
    component: () => import('./views/FinanceOverviewView.vue'),
    meta: { prefetch: prefetch('prefetchOverview') },
  },
  {
    path: '/financeiro/lancamentos',
    name: 'finance-entries',
    component: () => import('./views/FinanceLedgerView.vue'),
    meta: { prefetch: prefetch('prefetchEntries') },
  },
  { path: '/financeiro/recorrentes', redirect: redirectToTab('/financeiro/lancamentos', 'recorrentes') },
  {
    path: '/financeiro/orcamento',
    name: 'finance-budget',
    component: () => import('./views/FinanceBudgetTabsView.vue'),
    meta: { prefetch: prefetch('prefetchBudget') },
  },
  { path: '/financeiro/ano', redirect: redirectToTab('/financeiro/orcamento', 'ano') },
  {
    path: '/financeiro/horas',
    name: 'finance-hours',
    component: () => import('./views/FinanceHoursView.vue'),
    meta: { prefetch: prefetch('prefetchHours') },
  },
  {
    path: '/financeiro/notas',
    name: 'finance-notes',
    component: () => import('./views/FinanceNotesView.vue'),
    meta: { prefetch: prefetch('prefetchTeamNotes') },
  },
  { path: '/financeiro/marketing', name: 'finance-marketing', redirect: marketingAreaRedirect },
  { path: '/financeiro/configuracoes', name: 'finance-settings', component: () => import('./views/FinanceSettingsView.vue') },
  {
    path: '/notas-fiscais',
    name: 'my-fiscal-notes',
    component: () => import('./views/MyFiscalNotesView.vue'),
    meta: { prefetch: prefetch('prefetchMyNotes') },
  },
]
