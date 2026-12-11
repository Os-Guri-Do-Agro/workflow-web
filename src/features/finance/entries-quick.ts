import type {
  EntriesPage,
  EntryFilter,
  EntryInput,
  EntrySort,
  FinanceEntry,
  FinanceFileRef,
  FinanceRecurring,
} from '@/service/finance/finance-types'
import type { LedgerCompany } from './ledger-scope'

/**
 * Confortos da tela única de Lançamentos que vieram da aba antiga da ala
 * (spec central/14, acabamento): lançamento rápido, nota solta em cima da
 * linha e "Lançar pendentes do mês" nos Recorrentes.
 *
 * Funções PURAS, sem Vue nem API (testadas em
 * `scripts/harness/financeiro-lancamentos.test.mjs`).
 */

// ── Lançamento rápido ───────────────────────────────────────────────────────

/** Prefixo do id da linha que ainda não voltou do servidor (otimista). */
export const PENDING_ENTRY_PREFIX = 'novo-'

export function isPendingEntry(e: { id: string }): boolean {
  return e.id.startsWith(PENDING_ENTRY_PREFIX)
}

export interface QuickTarget {
  companyId: string
  /** Grava como lançamento de marketing (o gasto da ala). */
  marketing: boolean
  /** Grupo da ala quando é de marketing. */
  groupId: string | null
}

/**
 * Onde o lançamento rápido grava nesta empresa, pela regra do diálogo (U8 e U13):
 * - o Responsável grava da empresa, a menos que a tela esteja no Marketing;
 * - quem só tem a ala (ou só lê a empresa e edita na ala) grava sempre de
 *   marketing, num grupo em que é Editor;
 * - no Marketing com o filtro de um grupo, só esse grupo serve (senão a linha
 *   nasceria fora da lista).
 * `null`: aqui a pessoa não lança (só lê, ou a empresa não é marca do grupo).
 */
export function quickTargetFor(c: LedgerCompany, page: { marketing: boolean; groupId?: string | null }): QuickTarget | null {
  if (c.role === 'MANAGER' && !page.marketing) return { companyId: c.companyId, marketing: false, groupId: null }
  const allowed = c.role === 'MANAGER' ? c.groups : c.groups.filter((g) => g.canEdit)
  const g = page.groupId ? allowed.find((x) => x.groupId === page.groupId) : allowed[0]
  return g ? { companyId: c.companyId, marketing: true, groupId: g.groupId } : null
}

/** Empresas da tela em que o lançamento rápido grava, cada uma com o destino. */
export function quickCompanies(
  book: readonly LedgerCompany[],
  ids: readonly string[],
  page: { marketing: boolean; groupId?: string | null },
): { company: LedgerCompany; target: QuickTarget }[] {
  const out: { company: LedgerCompany; target: QuickTarget }[] = []
  for (const company of book) {
    if (!ids.includes(company.companyId)) continue
    const target = quickTargetFor(company, page)
    if (target) out.push({ company, target })
  }
  return out
}

/** A linha provisória, do jeito que a lista desenha, enquanto o servidor não responde. */
export function provisionalEntry(
  id: string,
  input: EntryInput,
  meta: {
    companyName?: string
    groupName?: string
    campaign?: { id: string; name: string } | null
    activation?: { id: string; title: string } | null
  } = {},
): FinanceEntry {
  const paid = input.status === 'PAID'
  return {
    id,
    companyId: input.companyId,
    companyName: meta.companyName ?? '',
    kind: input.kind,
    date: input.date,
    dueDate: input.dueDate ?? null,
    description: input.description,
    amountCents: input.amountCents,
    category: input.category,
    costCenter: input.costCenter ?? null,
    status: input.status,
    paidAt: paid ? (input.paidAt ?? input.date) : null,
    paymentMethod: input.paymentMethod ?? null,
    counterparty: input.counterparty ?? null,
    documentNumber: input.documentNumber ?? null,
    notes: input.notes ?? null,
    recurringId: null,
    fiscalNoteId: null,
    files: [],
    fiscalNote: null,
    marketing: input.marketingGroupId
      ? {
          groupId: input.marketingGroupId,
          groupName: meta.groupName ?? '',
          campaign: meta.campaign ?? null,
          activation: meta.activation ?? null,
          partner: null,
          card: null,
          campaignId: input.campaignId ?? null,
          activationId: input.activationId ?? null,
          partnerId: null,
          cardId: null,
          noInvoiceNeeded: !!input.noInvoiceNeeded,
          fromMeta: false,
          invoices: [],
          missingInvoice: paid && !input.noInvoiceNeeded,
        }
      : null,
    // Provisória não se seleciona, não abre e não recebe nota até o servidor responder.
    canEdit: false,
    canDelete: false,
    createdBy: null,
  }
}

/**
 * O lançamento entra no filtro da lista aberta? A mesma regra da API para o que
 * um lançamento novo pode ter (sem vencimento, sem nota fiscal da equipe). A
 * busca olha só a descrição: no pior caso a linha some na volta do servidor.
 */
export function matchesFilter(e: FinanceEntry, f: EntryFilter): boolean {
  if (!f.companyIds.includes(e.companyId)) return false
  if (f.overdue) return false
  if (f.from && e.date < f.from) return false
  if (f.to && e.date > f.to) return false
  if (f.kind && e.kind !== f.kind) return false
  if (f.status && e.status !== f.status) return false
  if (f.category && e.category !== f.category) return false
  if (f.costCenter && e.costCenter !== f.costCenter) return false
  if (f.q && !e.description.toLocaleLowerCase('pt-BR').includes(f.q.trim().toLocaleLowerCase('pt-BR'))) return false
  const m = e.marketing ?? null
  if (f.origin === 'marketing' && !m) return false
  if (f.origin === 'manual' && (m || e.fiscalNoteId)) return false
  if (f.origin === 'notes' && !e.fiscalNoteId) return false
  if (f.marketingGroupId && m?.groupId !== f.marketingGroupId) return false
  if (f.campaignId && m?.campaignId !== f.campaignId) return false
  if (f.activationId && m?.activationId !== f.activationId) return false
  if (f.missingInvoice && !m?.missingInvoice) return false
  return true
}

/** Onde a linha nova cai na página pela ordem da lista (`-1`: depois do fim). */
function slotFor(items: readonly FinanceEntry[], e: FinanceEntry, sort: EntrySort): number {
  switch (sort) {
    case 'date':
      return items.findIndex((x) => x.date > e.date)
    case 'amount':
      return items.findIndex((x) => x.amountCents > e.amountCents)
    case '-amount':
      return items.findIndex((x) => x.amountCents <= e.amountCents)
    case 'dueDate':
      // Sem vencimento vai para o fim (o mesmo da API).
      return -1
    default:
      // Mais novo primeiro; no mesmo dia, o recém-lançado na frente.
      return items.findIndex((x) => x.date <= e.date)
  }
}

/**
 * A página com o lançamento novo: soma no total e nas somas (tipo x situação, o
 * inverso do `withoutEntries`) e a linha no lugar da ordem, quando o lugar é
 * NESTA página. Cabe na página: a última linha passa para a próxima. Fora da
 * primeira página (`place` falso) só o total e as somas mudam.
 */
export function withEntry(page: EntriesPage, e: FinanceEntry, sort: EntrySort, pageSize: number, place = true): EntriesPage {
  const sums = { ...page.sums }
  if (e.kind === 'INCOME') {
    if (e.status === 'PAID') sums.income += e.amountCents
    else sums.plannedIncome += e.amountCents
  } else if (e.status === 'PAID') sums.expense += e.amountCents
  else sums.plannedExpense += e.amountCents
  const total = page.total + 1
  if (!place) return { ...page, total, sums }
  let at = slotFor(page.items, e, sort)
  // Depois do fim da página: só cabe aqui se esta for a última página.
  if (at < 0) at = page.total <= page.items.length ? page.items.length : -1
  if (at < 0) return { ...page, total, sums }
  const items = [...page.items.slice(0, at), e, ...page.items.slice(at)].slice(0, Math.max(pageSize, 1))
  return { ...page, items, total, sums }
}

/**
 * Desfaz o `withEntry` sobre a página ATUAL (o servidor recusou): tira a linha,
 * se ela está aqui, e devolve o total e as somas. Outra linha rápida que ainda
 * esteja no ar fica onde está.
 */
export function withoutProvisional(page: EntriesPage, e: FinanceEntry): EntriesPage {
  const sums = { ...page.sums }
  if (e.kind === 'INCOME') {
    if (e.status === 'PAID') sums.income -= e.amountCents
    else sums.plannedIncome -= e.amountCents
  } else if (e.status === 'PAID') sums.expense -= e.amountCents
  else sums.plannedExpense -= e.amountCents
  return { ...page, items: page.items.filter((x) => x.id !== e.id), total: Math.max(0, page.total - 1), sums }
}

/** Troca a linha provisória pela que o servidor devolveu, no mesmo lugar. */
export function replaceEntry(page: EntriesPage, id: string, real: FinanceEntry): EntriesPage {
  if (!page.items.some((x) => x.id === id)) return page
  return { ...page, items: page.items.map((x) => (x.id === id ? real : x)) }
}

// ── Nota na linha ───────────────────────────────────────────────────────────

/**
 * Por onde a nota solta na linha sobe:
 * - `ala`: lançamento de marketing de um grupo em que a pessoa é Editor da ala.
 *   Vira a nota fiscal da ala (`MarketingAsset`), como a aba antiga fazia: entra
 *   no "Notas (.zip)" e aparece na campanha;
 * - `finance`: o resto que a pessoa edita (o da empresa, e o de marketing para o
 *   Responsável que não é da ala). Vira anexo do lançamento (`FinanceFile`).
 * `null`: não recebe nota (só lê, pagamento de nota fiscal da equipe, provisória).
 * As duas contam como nota para o "sem nota" (regra da API).
 */
export type InvoiceRoute = { kind: 'ala'; groupId: string } | { kind: 'finance' }

export function invoiceRouteOf(e: FinanceEntry, book: readonly LedgerCompany[], canEdit: boolean): InvoiceRoute | null {
  if (!canEdit || isPendingEntry(e) || e.fiscalNoteId) return null
  const m = e.marketing
  if (m) {
    const company = book.find((c) => c.companyId === e.companyId)
    if (company?.groups.some((g) => g.groupId === m.groupId && g.canEdit)) return { kind: 'ala', groupId: m.groupId }
  }
  return { kind: 'finance' }
}

/**
 * A linha com a nota que acabou de chegar: entra nos anexos (ou nas notas da
 * ala) e o "sem nota" sai na hora. A busca de volta confirma.
 */
export function withInvoice(page: EntriesPage, entryId: string, file: FinanceFileRef, route: InvoiceRoute['kind']): EntriesPage {
  const at = page.items.findIndex((x) => x.id === entryId)
  if (at < 0) return page
  const e = page.items[at]!
  const m = e.marketing
  let next: FinanceEntry
  if (route === 'ala' && m) next = { ...e, marketing: { ...m, invoices: [...m.invoices, file], missingInvoice: false } }
  else next = { ...e, files: [...e.files, file], ...(m ? { marketing: { ...m, missingInvoice: false } } : {}) }
  const items = [...page.items]
  items[at] = next
  return { ...page, items }
}

// ── Recorrentes pendentes ───────────────────────────────────────────────────

export interface PendingLaunch {
  groupId: string
  companyId: string
  ruleIds: string[]
}

/** Regras ligadas que ainda não lançaram o mês (a situação vem da API). */
export function pendingRules(rules: readonly FinanceRecurring[]): FinanceRecurring[] {
  return rules.filter((r) => r.active && r.monthState === 'PENDING')
}

/**
 * O que o "Lançar pendentes do mês" lança desde a spec central/15 (D8): as
 * regras pendentes que a pessoa EDITA (Responsável da empresa, ou Editor da ala
 * na marca: o `canEdit` da linha, a regra U8 da API). A rota
 * `POST /finance/recurring/generate` lança o mês com a mesma função do cron.
 */
export function launchableRules(rules: readonly FinanceRecurring[]): FinanceRecurring[] {
  return pendingRules(rules).filter((r) => r.canEdit === true)
}

/** "a pagar", "a receber" ou os dois, conforme o que vai ser lançado. */
export function launchStatusText(rules: readonly Pick<FinanceRecurring, 'kind'>[]): string {
  const income = rules.some((r) => r.kind === 'INCOME')
  const expense = rules.some((r) => r.kind !== 'INCOME')
  return income && expense ? 'a pagar ou a receber' : income ? 'a receber' : 'a pagar'
}

/**
 * Regra antiga do botão (antes da spec central/15): só as regras do Marketing,
 * pela rota da ala, por grupo e marca. A tela não usa mais; fica porque
 * `scripts/harness/financeiro-lancamentos.test.mjs` ainda confere a função.
 */
export function pendingLaunches(rules: readonly FinanceRecurring[], editableGroups: ReadonlySet<string>): PendingLaunch[] {
  const out = new Map<string, PendingLaunch>()
  for (const r of pendingRules(rules)) {
    const g = r.marketing?.groupId
    if (!g || !editableGroups.has(g)) continue
    const key = `${g}|${r.companyId}`
    const cur = out.get(key) ?? { groupId: g, companyId: r.companyId, ruleIds: [] }
    cur.ruleIds.push(r.id)
    out.set(key, cur)
  }
  return [...out.values()]
}

/** As regras com a situação do mês como "Lançado" (otimista do botão). */
export function markLaunched(rules: FinanceRecurring[], ids: ReadonlySet<string>): FinanceRecurring[] {
  if (!rules.some((r) => ids.has(r.id))) return rules
  return rules.map((r) => (ids.has(r.id) ? { ...r, monthState: 'LAUNCHED' as const } : r))
}
