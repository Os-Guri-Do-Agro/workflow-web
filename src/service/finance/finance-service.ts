import axios from 'axios'
import api from '../api'
import { blobErrorMessage, filenameFromDisposition } from '../marketing/marketing-finance'
import type {
  BulkResult,
  EntriesPage,
  EntryFilter,
  EntryInput,
  FinanceBudget,
  FinanceEntry,
  FinanceFileRef,
  FinanceMe,
  FinanceMeMarketing,
  FinanceMemberRow,
  FinanceRecurring,
  FinanceSettingsData,
  FinanceSummary,
  FinanceTeamOverview,
  FinanceYear,
  FiscalNote,
  FiscalNoteDetail,
  MemberPatch,
  MyNoteInput,
  MyNotePatch,
  MyNotes,
  NoteStatus,
  RecurringGenerateResult,
  RecurringInput,
  TeamNotes,
  UploadTicket,
} from './finance-types'

/**
 * Cliente do módulo Financeiro (`workflow-api/src/finance/**`). O acesso é pelo
 * papel no financeiro de cada empresa, conferido no servidor; por isso as rotas
 * levam `companyIds` explícitos e não dependem do `x-company-id` da empresa ativa.
 */

export { blobErrorMessage }

/** Vazio do `/finance/me`: API sem o módulo ou pessoa sem nada no financeiro. */
export const EMPTY_FINANCE_ME: FinanceMe = {
  available: false,
  companies: [],
  marketing: [],
  noteCompanies: [],
  bootstrap: [],
  adminTeam: [],
  badges: { notesToReview: 0, payablesDueToday: 0, payablesOverdue: 0, myNotesMissing: 0 },
}

export function isStatus(error: unknown, ...codes: number[]): boolean {
  return axios.isAxiosError(error) && codes.includes(error.response?.status ?? -1)
}

/** Monta os parâmetros sem as chaves vazias (a API recusa `?kind=`). */
function clean(params: Record<string, unknown>): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '' || v === false) continue
    if (Array.isArray(v)) {
      if (v.length) out[k] = v.join(',')
      continue
    }
    out[k] = v === true ? 1 : (v as string | number)
  }
  return out
}

/**
 * Grupos da ala do `/finance/me`. A API de antes da spec central/14 não mandava
 * `brands`: vira lista vazia (a pessoa só não ganha as marcas no seletor).
 */
function normalizeMarketing(raw: unknown): FinanceMeMarketing[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((g): g is Partial<FinanceMeMarketing> & { groupId: string } => !!g && typeof g === 'object' && typeof g.groupId === 'string')
    .map((g) => ({
      groupId: g.groupId,
      name: typeof g.name === 'string' ? g.name : '',
      canEdit: g.canEdit === true,
      brands: Array.isArray(g.brands)
        ? g.brands.filter((b): b is { companyId: string; name: string } => !!b && typeof b.companyId === 'string').map((b) => ({ companyId: b.companyId, name: typeof b.name === 'string' ? b.name : '' }))
        : [],
    }))
}

function normalizeMe(raw: Partial<FinanceMe> | null | undefined): FinanceMe {
  if (!raw || typeof raw !== 'object') return EMPTY_FINANCE_ME
  return {
    available: !!raw.available,
    companies: Array.isArray(raw.companies) ? raw.companies : [],
    marketing: normalizeMarketing(raw.marketing),
    noteCompanies: Array.isArray(raw.noteCompanies) ? raw.noteCompanies : [],
    bootstrap: Array.isArray(raw.bootstrap) ? raw.bootstrap : [],
    adminTeam: Array.isArray(raw.adminTeam) ? raw.adminTeam : [],
    badges: { ...EMPTY_FINANCE_ME.badges, ...(raw.badges ?? {}) },
  }
}

// ── Acesso ────────────────────────────────────────────────────────────────────

/**
 * `GET /finance/me`. 404 (API sem o módulo) ou 501 viram `available: false`;
 * rede fora e 5xx seguem como erro para a tela mostrar "Tentar de novo".
 */
export async function getFinanceMe(): Promise<FinanceMe> {
  try {
    const { data } = await api.get<FinanceMe>('/finance/me')
    return normalizeMe(data)
  } catch (error) {
    if (isStatus(error, 404, 501)) return EMPTY_FINANCE_ME
    throw error
  }
}

// ── Lançamentos ───────────────────────────────────────────────────────────────

export async function listEntries(filter: EntryFilter): Promise<EntriesPage> {
  const { data } = await api.get<EntriesPage>('/finance/entries', {
    params: clean({
      companyIds: filter.companyIds,
      from: filter.from,
      to: filter.to,
      kind: filter.kind,
      status: filter.status,
      category: filter.category,
      costCenter: filter.costCenter,
      q: filter.q,
      overdue: filter.overdue,
      page: filter.page ?? 1,
      pageSize: filter.pageSize ?? 50,
      sort: filter.sort,
      origin: filter.origin,
      marketingGroupId: filter.marketingGroupId,
      campaignId: filter.campaignId,
      activationId: filter.activationId,
      missingInvoice: filter.missingInvoice,
    }),
  })
  const sums = data?.sums
  return {
    items: data?.items ?? [],
    total: data?.total ?? 0,
    sums: {
      expense: sums?.expense ?? 0,
      income: sums?.income ?? 0,
      plannedExpense: sums?.plannedExpense ?? 0,
      plannedIncome: sums?.plannedIncome ?? 0,
    },
  }
}

export async function createEntry(input: EntryInput): Promise<FinanceEntry> {
  const { data } = await api.post<FinanceEntry>('/finance/entries', input)
  return data
}

export async function updateEntry(id: string, patch: Partial<EntryInput>): Promise<FinanceEntry> {
  const { data } = await api.patch<FinanceEntry>(`/finance/entries/${id}`, patch)
  return data
}

export async function deleteEntry(id: string): Promise<void> {
  await api.delete(`/finance/entries/${id}`)
}

export async function restoreEntry(id: string): Promise<void> {
  await api.post(`/finance/entries/${id}/restore`)
}

export async function listTrash(companyIds: string[]): Promise<{ items: FinanceEntry[]; recurring: FinanceRecurring[] }> {
  const { data } = await api.get<FinanceEntry[] | { items: FinanceEntry[]; recurring?: FinanceRecurring[] }>('/finance/trash', {
    params: clean({ companyIds }),
  })
  if (Array.isArray(data)) return { items: data, recurring: [] }
  return { items: data?.items ?? [], recurring: data?.recurring ?? [] }
}

export async function bulkEntries(ids: string[], action: 'pay' | 'delete', paidAt?: string): Promise<BulkResult> {
  const { data } = await api.post<BulkResult>('/finance/entries/bulk', { ids, action, paidAt })
  return data
}

export async function entryUploadTicket(
  entryId: string,
  file: { name: string; mimeType: string; size: number },
): Promise<UploadTicket> {
  const { data } = await api.post<UploadTicket>(`/finance/entries/${entryId}/files/upload-url`, file)
  return data
}

// ── Arquivos ──────────────────────────────────────────────────────────────────

export async function confirmFile(fileId: string): Promise<FinanceFileRef> {
  const { data } = await api.post<FinanceFileRef>(`/finance/files/${fileId}/confirm`)
  return data
}

/**
 * URL assinada gerada na hora, depois da checagem de acesso no servidor.
 * `inline`: a URL que ABRE no navegador (visualizador, prévia); sem ela, a que
 * baixa com o nome do arquivo.
 */
export async function fileUrl(fileId: string, inline = true): Promise<string> {
  const { data } = await api.get<{ url: string }>(`/finance/files/${fileId}/download`, {
    params: inline ? { inline: 1 } : undefined,
  })
  return data.url
}

export async function deleteFile(fileId: string): Promise<void> {
  await api.delete(`/finance/files/${fileId}`)
}

/**
 * Nota fiscal da ala de um lançamento de marketing (`MarketingAsset`), pela rota
 * do Financeiro (spec central/14, T2.7): abre para quem lê o lançamento, mesmo o
 * Responsável que não é da ala. `inline`: a URL que abre no navegador.
 */
export async function marketingInvoiceUrl(entryId: string, assetId: string, inline = true): Promise<string> {
  const { data } = await api.get<{ url: string }>(
    `/finance/entries/${encodeURIComponent(entryId)}/invoices/${encodeURIComponent(assetId)}/download`,
    { params: inline ? { inline: 1 } : undefined },
  )
  return data.url
}

// ── Recorrentes, orçamento, resumo, ano, export ───────────────────────────────

export async function listRecurring(companyIds: string[]): Promise<FinanceRecurring[]> {
  const { data } = await api.get<FinanceRecurring[] | { items: FinanceRecurring[] }>('/finance/recurring', {
    params: clean({ companyIds }),
  })
  return Array.isArray(data) ? data : (data?.items ?? [])
}

export async function createRecurring(input: RecurringInput): Promise<FinanceRecurring> {
  const { data } = await api.post<FinanceRecurring>('/finance/recurring', input)
  return data
}

export async function updateRecurring(id: string, patch: Partial<RecurringInput>): Promise<FinanceRecurring> {
  const { data } = await api.patch<FinanceRecurring>(`/finance/recurring/${id}`, patch)
  return data
}

export async function deleteRecurring(id: string): Promise<void> {
  await api.delete(`/finance/recurring/${id}`)
}

export async function restoreRecurring(id: string): Promise<void> {
  await api.post(`/finance/recurring/${id}/restore`)
}

/**
 * "Lançar pendentes do mês" (spec central/15, D8): o mês corrente das regras
 * que a pessoa edita, com a mesma regra do cron das 6h (a pagar ou a
 * receber). Idempotente: rodar de novo não duplica.
 */
export async function generateRecurringNow(input: {
  companyIds?: string[]
  origin?: 'marketing'
}): Promise<RecurringGenerateResult> {
  const body: Record<string, unknown> = {}
  if (input.companyIds?.length) body.companyIds = input.companyIds
  if (input.origin) body.origin = input.origin
  const { data } = await api.post<RecurringGenerateResult>('/finance/recurring/generate', body)
  return { month: data.month, created: data.created ?? 0, existing: data.existing ?? 0, entryIds: data.entryIds ?? [] }
}

export async function listBudgets(companyId: string, year: number): Promise<FinanceBudget[]> {
  const { data } = await api.get<FinanceBudget[] | { items: FinanceBudget[] }>('/finance/budgets', {
    params: { companyId, year },
  })
  return Array.isArray(data) ? data : (data?.items ?? [])
}

export async function putBudget(input: FinanceBudget): Promise<void> {
  await api.put('/finance/budgets', input)
}

export async function deleteBudget(input: Omit<FinanceBudget, 'amountCents' | 'id'>): Promise<void> {
  await api.delete('/finance/budgets', { data: input })
}

export async function getSummary(companyIds: string[], month: string): Promise<FinanceSummary> {
  const { data } = await api.get<FinanceSummary>('/finance/summary', { params: clean({ companyIds, month }) })
  return {
    ...data,
    overdue: data?.overdue ?? [],
    dueSoon: data?.dueSoon ?? [],
    byCategory: data?.byCategory ?? [],
    byCostCenter: data?.byCostCenter ?? [],
    series: data?.series ?? [],
    // Recorte do total (spec central/14, T2.6): nunca somar de novo.
    marketing: (data?.marketing ?? []).map((l) => ({
      groupId: l.groupId,
      groupName: l.groupName ?? '',
      companyId: l.companyId,
      companyName: l.companyName ?? '',
      expense: l.expense ?? 0,
      paid: l.paid ?? 0,
      planned: l.planned ?? 0,
    })),
    notes: data?.notes ?? null,
  }
}

export async function getYear(companyIds: string[], year: number): Promise<FinanceYear> {
  const { data } = await api.get<FinanceYear>('/finance/year', { params: clean({ companyIds, year }) })
  return data
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Excel dos lançamentos do período. Devolve o nome salvo. */
export async function downloadEntriesXlsx(companyIds: string[], from: string, to: string): Promise<string> {
  const response = await api.get<Blob>('/finance/export.xlsx', {
    params: clean({ companyIds, from, to }),
    responseType: 'blob',
  })
  // O CORS pode não expor o Content-Disposition: o nome sai do período.
  const name = filenameFromDisposition(
    response.headers['content-disposition'] as string | undefined,
    `Financeiro ${from} a ${to}.xlsx`,
  )
  saveBlob(response.data, name)
  return name
}

/** Intervalo de meses das planilhas "Todos os meses" (`YYYY-MM`; sem `from`, desde o começo). */
export interface MonthRange {
  from?: string
  to?: string
}

function rangeName(base: string, range: MonthRange): string {
  if (range.from && range.to) return range.from === range.to ? `${base} ${range.from}.xlsx` : `${base} ${range.from} a ${range.to}.xlsx`
  return `${base}.xlsx`
}

/**
 * Evolução mês a mês dos lançamentos ("Todos os meses", spec central/17, D2):
 * Resumo com cartões e tendência, categorias, por empresa, orçado x realizado
 * e a lista. Mesmo escopo do Excel do período. Devolve o nome salvo.
 */
export async function downloadEntriesHistoryXlsx(companyIds: string[], range: MonthRange = {}): Promise<string> {
  const response = await api.get<Blob>('/finance/export-history.xlsx', {
    params: clean({ companyIds, from: range.from, to: range.to }),
    responseType: 'blob',
  })
  const name = filenameFromDisposition(response.headers['content-disposition'] as string | undefined, rangeName('Financeiro mês a mês', range))
  saveBlob(response.data, name)
  return name
}

/**
 * Notas fiscais da equipe em planilha (spec central/17, D4): pessoa x
 * competência com valor e situação, e a lista. Só o Responsável. Devolve o nome salvo.
 */
export async function downloadNotesXlsx(companyIds: string[], range: MonthRange = {}): Promise<string> {
  const response = await api.get<Blob>('/finance/notes/export.xlsx', {
    params: clean({ companyIds, from: range.from, to: range.to }),
    responseType: 'blob',
  })
  const name = filenameFromDisposition(response.headers['content-disposition'] as string | undefined, rangeName('Notas fiscais', range))
  saveBlob(response.data, name)
  return name
}

// ── Configurações e equipe ────────────────────────────────────────────────────

export const DEFAULT_SETTINGS: FinanceSettingsData = {
  expenseCategories: [
    'Pessoas e prestadores',
    'Impostos e taxas',
    'Ferramentas e assinaturas',
    'Infraestrutura',
    'Marketing',
    'Aluguel e escritório',
    'Serviços contratados',
    'Viagens',
    'Outros',
  ],
  incomeCategories: ['Vendas', 'Serviços', 'Assinaturas', 'Investimento', 'Outros'],
  costCenters: [],
  noteDueDay: 5,
  noteCategory: 'Pessoas e prestadores',
  remindersEnabled: true,
}

function normalizeSettings(raw: unknown): FinanceSettingsData {
  // A rota pode devolver `{ data: {...} }` (a linha) ou o objeto já aberto.
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const src = (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data) ? obj.data : obj) as Partial<FinanceSettingsData>
  const list = (v: unknown, fallback: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : fallback)
  return {
    expenseCategories: list(src.expenseCategories, DEFAULT_SETTINGS.expenseCategories),
    incomeCategories: list(src.incomeCategories, DEFAULT_SETTINGS.incomeCategories),
    costCenters: list(src.costCenters, []),
    noteDueDay: typeof src.noteDueDay === 'number' ? src.noteDueDay : DEFAULT_SETTINGS.noteDueDay,
    noteCategory: typeof src.noteCategory === 'string' && src.noteCategory ? src.noteCategory : DEFAULT_SETTINGS.noteCategory,
    remindersEnabled: typeof src.remindersEnabled === 'boolean' ? src.remindersEnabled : true,
  }
}

export async function getSettings(companyId: string): Promise<FinanceSettingsData> {
  const { data } = await api.get(`/finance/c/${companyId}/settings`)
  return normalizeSettings(data)
}

export async function putSettings(companyId: string, settings: FinanceSettingsData): Promise<FinanceSettingsData> {
  const { data } = await api.put(`/finance/c/${companyId}/settings`, settings)
  return normalizeSettings(data ?? settings)
}

export async function listMembers(companyId: string): Promise<FinanceMemberRow[]> {
  const { data } = await api.get<FinanceMemberRow[] | { items: FinanceMemberRow[] }>(`/finance/c/${companyId}/members`)
  return Array.isArray(data) ? data : (data?.items ?? [])
}

/** `GET /finance/team`: pessoas x empresas em que a pessoa mexe na equipe (a visão "Todas as empresas"). */
export async function getTeamOverview(): Promise<FinanceTeamOverview> {
  const { data } = await api.get<FinanceTeamOverview>('/finance/team')
  return {
    companies: Array.isArray(data?.companies) ? data.companies : [],
    people: Array.isArray(data?.people) ? data.people : [],
  }
}

export async function updateMember(companyId: string, userId: string, patch: MemberPatch): Promise<void> {
  await api.put(`/finance/c/${companyId}/members/${userId}`, patch)
}

// ── Notas fiscais da pessoa ───────────────────────────────────────────────────

export async function getMyNotes(year: number): Promise<MyNotes> {
  const { data } = await api.get<MyNotes>('/finance/my-notes', { params: { year } })
  return { items: data?.items ?? [], expected: data?.expected ?? [] }
}

export async function myNoteUploadTicket(
  companyId: string,
  file: { name: string; mimeType: string; size: number },
): Promise<UploadTicket> {
  const { data } = await api.post<UploadTicket>('/finance/my-notes/upload-url', { companyId, ...file })
  return data
}

export async function createMyNote(input: MyNoteInput): Promise<FiscalNote> {
  const { data } = await api.post<FiscalNote>('/finance/my-notes', input)
  return data
}

export async function updateMyNote(id: string, patch: MyNotePatch): Promise<FiscalNote> {
  const { data } = await api.patch<FiscalNote>(`/finance/my-notes/${id}`, patch)
  return data
}

export async function withdrawMyNote(id: string): Promise<void> {
  await api.delete(`/finance/my-notes/${id}`)
}

// ── Notas fiscais do financeiro (MANAGER) ─────────────────────────────────────

export async function listTeamNotes(params: {
  companyIds: string[]
  competence: string
  status?: NoteStatus | null
  userId?: string | null
}): Promise<TeamNotes> {
  const { data } = await api.get<TeamNotes>('/finance/notes', { params: clean(params) })
  return { items: data?.items ?? [], expected: data?.expected ?? [], senders: data?.senders ?? [] }
}

export async function getNote(id: string): Promise<FiscalNoteDetail> {
  const { data } = await api.get<FiscalNoteDetail>(`/finance/notes/${id}`)
  return { ...data, files: data?.files ?? [], log: data?.log ?? [], entry: data?.entry ?? null }
}

export async function approveNote(id: string): Promise<void> {
  await api.post(`/finance/notes/${id}/approve`)
}

export async function rejectNote(id: string, reason: string): Promise<void> {
  await api.post(`/finance/notes/${id}/reject`, { reason })
}

export async function payNote(id: string, paidAt: string): Promise<void> {
  await api.post(`/finance/notes/${id}/pay`, { paidAt })
}

export async function unpayNote(id: string): Promise<void> {
  await api.post(`/finance/notes/${id}/unpay`)
}

export async function reopenNote(id: string): Promise<void> {
  await api.post(`/finance/notes/${id}/reopen`)
}

export async function updateNoteInternal(id: string, patch: { financeNotes?: string | null; dueDate?: string | null }): Promise<void> {
  await api.patch(`/finance/notes/${id}/internal`, patch)
}

export async function bulkNotes(ids: string[], action: 'approve' | 'pay', paidAt?: string): Promise<BulkResult> {
  const { data } = await api.post<BulkResult>('/finance/notes/bulk', { ids, action, paidAt })
  return data
}

/** Zip das notas (até 100). Devolve o nome salvo. */
export async function downloadNotesZip(ids: string[], fallbackName: string): Promise<string> {
  const response = await api.get<Blob>('/finance/notes/download.zip', {
    params: { ids: ids.join(',') },
    responseType: 'blob',
  })
  const name = filenameFromDisposition(response.headers['content-disposition'] as string | undefined, fallbackName)
  saveBlob(response.data, name)
  return name
}
