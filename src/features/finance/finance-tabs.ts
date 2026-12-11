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

/**
 * Link para os lançamentos de marketing de uma campanha ou ativação (painéis da
 * ala, spec central/14): Lançamentos com a origem Marketing, o grupo, a marca e
 * o período que cobre as datas dos lançamentos (sem datas: o mês corrente).
 */
export function marketingEntriesLink(opts: {
  groupId: string
  companyId?: string | null
  campaignId?: string | null
  activationId?: string | null
  dates?: readonly string[]
}): RouteLocationRaw {
  const query: Record<string, string> = { origem: 'marketing', grupo: opts.groupId }
  if (opts.companyId) query.empresas = opts.companyId
  if (opts.campaignId) query.campanha = opts.campaignId
  if (opts.activationId) query.ativacao = opts.activationId
  const days = (opts.dates ?? []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort()
  if (days.length) {
    query.de = days[0]!
    query.ate = days[days.length - 1]!
  }
  return { name: 'finance-entries', query }
}

const firstText = (value: unknown): string | null => {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' && v.trim() ? v.trim() : null
}

/** Filtros da aba Lançamentos da área antiga que a tela única entende com o mesmo nome. */
const MARKETING_FILTER_KEYS = ['categoria', 'situacao', 'campanha', 'ativacao', 'q'] as const

/**
 * A área separada "Marketing" do Financeiro saiu (spec central/14, U11):
 * `/financeiro/marketing` (e `/marketing/financeiro`, o link mais antigo) leva
 * para a tela única, traduzindo a URL de lá.
 * - `?aba=` `lancamentos` (padrão) e `recorrentes` vão para Lançamentos com
 *   `?origem=marketing`; `orcamento` e `ano` vão para Orçamento (Mês ou Ano);
 * - `?mes=` segue (no Orçamento vira também o `?ano=`);
 * - `?marca=` vira `?empresas=` e `?grupo=` segue como filtro do grupo da ala;
 * - os filtros conhecidos seguem (`categoria`, `situacao`, `campanha`,
 *   `ativacao`, `q` e `semNota=1`); o resto fica para trás.
 *
 * Função PURA (testada em `scripts/harness/financeiro-lancamentos.test.mjs`).
 */
export function marketingAreaRedirect(to: { query: LocationQuery; hash: string }): RouteLocationRaw {
  const q = to.query
  const tab = firstText(q.aba) ?? 'lancamentos'
  const mesRaw = firstText(q.mes)
  const mes = mesRaw && /^\d{4}-(0[1-9]|1[0-2])$/.test(mesRaw) ? mesRaw : null
  const query: Record<string, string> = {}
  const brand = firstText(q.marca)
  if (brand) query.empresas = brand

  if (tab === 'orcamento' || tab === 'ano') {
    if (tab === 'ano') query.aba = 'ano'
    if (mes) {
      query.ano = mes.slice(0, 4)
      if (tab === 'orcamento') query.mes = mes
    }
    return { path: '/financeiro/orcamento', query, hash: to.hash }
  }

  query.origem = 'marketing'
  const group = firstText(q.grupo)
  if (group) query.grupo = group
  if (tab === 'recorrentes') {
    query.aba = 'recorrentes'
    return { path: '/financeiro/lancamentos', query, hash: to.hash }
  }
  if (mes) query.mes = mes
  for (const key of MARKETING_FILTER_KEYS) {
    const value = firstText(q[key])
    if (value) query[key] = value
  }
  if (firstText(q.semNota) === '1') query.semNota = '1'
  return { path: '/financeiro/lancamentos', query, hash: to.hash }
}
