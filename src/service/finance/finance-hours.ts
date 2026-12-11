import api from '../api'
import { blobErrorMessage, filenameFromDisposition } from '../marketing/marketing-finance'
import type { FinanceRole } from './finance-types'

/**
 * Cliente de "Horas por empresa" (`workflow-api/src/finance-hours/**`, spec
 * docs/specs/2026/q4/q4-3/central/11-horas-por-empresa.md). O acesso é o papel
 * no financeiro de cada empresa, conferido no servidor; a resposta já vem
 * recortada (a Leitura recebe `cost: null`).
 */

export { blobErrorMessage }

export interface HoursTask {
  activityId: string | null
  title: string
  seconds: number
}

export interface HoursCompany {
  companyId: string
  name: string
  /** null = sem papel no financeiro dela: só as suas horas aparecem */
  role: FinanceRole | null
  scope: 'all' | 'own'
  /** Cor estável da empresa (ordem alfabética das empresas do gráfico) */
  colorIndex: number
  seconds: number
  previousSeconds: number
  openSeconds: number
  people: number
  topTasks: HoursTask[]
  otherTasksSeconds: number
  tasksCount: number
}

export interface HoursPerson {
  userId: string
  name: string
  isMe: boolean
  seconds: number
  previousSeconds: number
  byCompany: { companyId: string; seconds: number }[]
  noCompanySeconds: number
}

export interface HoursSeriesPoint {
  month: string
  total: number
  byCompany: { companyId: string; seconds: number }[]
  noCompanySeconds: number
}

export type LaunchStatus = 'NONE' | 'PLANNED' | 'PAID' | 'TRASHED'

export interface HoursLaunchState {
  entryId: string | null
  status: LaunchStatus
  amountCents: number | null
  upToDate: boolean
}

export interface HoursCostCompany {
  companyId: string
  cents: number
  seconds: number
  people: number
  launch: HoursLaunchState | null
}

export interface HoursCostPerson {
  userId: string
  name: string
  isMe: boolean
  amountCents: number
  sources: { companyId: string; companyName: string; cents: number }[]
  totalSeconds: number
  byCompany: { companyId: string; seconds: number; cents: number }[]
  otherCompanies: { seconds: number; cents: number }
  noCompany: { seconds: number; cents: number }
  unallocatedCents: number
}

export interface HoursCost {
  amountCents: number
  allocatedCents: number
  otherCompaniesCents: number
  noCompanyCents: number
  noHoursCents: number
  companies: HoursCostCompany[]
  people: HoursCostPerson[]
  withoutAmount: { userId: string; name: string; isMe: boolean; seconds: number; reason: 'NO_AMOUNT' | 'NOT_INVOICING' }[]
}

export interface HoursReport {
  month: string
  previousMonth: string
  timeZone: string
  generatedAt: string
  totals: { seconds: number; previousSeconds: number; openSeconds: number; people: number }
  companies: HoursCompany[]
  noCompany: { seconds: number; previousSeconds: number } | null
  people: HoursPerson[]
  series: HoursSeriesPoint[]
  cost: HoursCost | null
}

export type LaunchAction = 'created' | 'updated' | 'restored' | 'unchanged' | 'paid' | 'empty'

export interface LaunchItem {
  companyId: string
  companyName: string
  entryId: string | null
  action: LaunchAction
  amountCents: number
  previous: { amountCents: number; trashed: boolean } | null
}

export interface LaunchResult {
  month: string
  items: LaunchItem[]
}

export async function getFinanceHours(month: string): Promise<HoursReport> {
  const { data } = await api.get<HoursReport>('/finance/hours', { params: { month } })
  return {
    ...data,
    companies: data?.companies ?? [],
    people: data?.people ?? [],
    series: data?.series ?? [],
    cost: data?.cost ?? null,
  }
}

/** Planilha do mês. Devolve o nome salvo. */
export async function downloadHoursXlsx(month: string): Promise<string> {
  const response = await api.get<Blob>('/finance/hours/export.xlsx', { params: { month }, responseType: 'blob' })
  // O CORS pode não expor o Content-Disposition: o nome sai do mês.
  const name = filenameFromDisposition(response.headers['content-disposition'] as string | undefined, `Horas por empresa ${month}.xlsx`)
  saveBlob(response.data, name)
  return name
}

/**
 * Todos os meses até `to` (spec central/17, D3): Resumo empresa x mês em horas
 * (e o custo de cada mês para o Responsável) e o detalhe do último mês. Sem
 * `from`, desde a primeira hora que a pessoa vê. Devolve o nome salvo.
 */
export async function downloadHoursHistoryXlsx(to: string, from?: string): Promise<string> {
  const params: Record<string, string> = { to }
  if (from) params.from = from
  const response = await api.get<Blob>('/finance/hours/export.xlsx', { params, responseType: 'blob' })
  const fallback = from ? `Horas por empresa mês a mês ${from} a ${to}.xlsx` : `Horas por empresa mês a mês até ${to}.xlsx`
  const name = filenameFromDisposition(response.headers['content-disposition'] as string | undefined, fallback)
  saveBlob(response.data, name)
  return name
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

export async function launchHours(month: string, companyIds: string[]): Promise<LaunchResult> {
  const { data } = await api.post<LaunchResult>('/finance/hours/launch', { month, companyIds })
  return data
}

export async function undoLaunchHours(
  month: string,
  items: Pick<LaunchItem, 'entryId' | 'previous'>[],
): Promise<{ done: number; skipped: { entryId: string; reason: string }[] }> {
  const { data } = await api.post<{ done: number; skipped: { entryId: string; reason: string }[] }>('/finance/hours/launch/undo', {
    month,
    items,
  })
  return data
}
