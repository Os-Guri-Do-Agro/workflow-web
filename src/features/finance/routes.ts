import type { RouteRecordRaw } from 'vue-router'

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
 */
export const financeRoutes: RouteRecordRaw[] = [
  { path: '/financeiro', name: 'finance', component: () => import('./views/FinanceOverviewView.vue') },
  { path: '/financeiro/lancamentos', name: 'finance-entries', component: () => import('./views/FinanceEntriesView.vue') },
  { path: '/financeiro/recorrentes', name: 'finance-recurring', component: () => import('./views/FinanceRecurringView.vue') },
  { path: '/financeiro/orcamento', name: 'finance-budget', component: () => import('./views/FinanceBudgetView.vue') },
  { path: '/financeiro/ano', name: 'finance-year', component: () => import('./views/FinanceYearView.vue') },
  { path: '/financeiro/horas', name: 'finance-hours', component: () => import('./views/FinanceHoursView.vue') },
  { path: '/financeiro/notas', name: 'finance-notes', component: () => import('./views/FinanceNotesView.vue') },
  { path: '/financeiro/marketing', name: 'finance-marketing', component: () => import('./views/FinanceMarketingView.vue') },
  { path: '/financeiro/configuracoes', name: 'finance-settings', component: () => import('./views/FinanceSettingsView.vue') },
  { path: '/notas-fiscais', name: 'my-fiscal-notes', component: () => import('./views/MyFiscalNotesView.vue') },
]
