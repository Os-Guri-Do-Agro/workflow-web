import type { NoteCheck, PaymentProfile, PaymentSummary, ReadLayout, ReadSource } from './finance-pix'

/**
 * Tipos do contrato da API do módulo Financeiro (spec
 * docs/specs/2026/q4/q4-3/central/02-financeiro-e-notas.md, seção "Contrato").
 * Dinheiro sempre em CENTAVOS inteiros; dia 'YYYY-MM-DD'; mês 'YYYY-MM'.
 */

export type FinanceRole = 'MANAGER' | 'VIEWER'
export type EntryKind = 'EXPENSE' | 'INCOME'
export type EntryStatus = 'PLANNED' | 'PAID'
export type NoteStatus = 'SENT' | 'APPROVED' | 'REJECTED' | 'PAID'
export type ExpectedStatus = 'MISSING' | NoteStatus

export interface FinanceMeCompany {
  companyId: string
  name: string
  role: FinanceRole
}

export interface FinanceMeMarketing {
  groupId: string
  name: string
  canEdit: boolean
}

export interface FinanceMeNoteCompany {
  companyId: string
  name: string
  /** Combinado em vigor: pedido pela empresa e ACEITO pela pessoa. */
  sendsInvoice: boolean
  dueDay: number
  hasManager: boolean
  /** CNPJ da empresa (o envio mostra para onde vai a nota). */
  cnpj?: string | null
  /** Quem cuida do financeiro da empresa (recebe e vê a nota). */
  managers?: { id: string; name: string }[]
  /** Pedido "envie nota todo mês" esperando o aceite da pessoa. */
  invoiceRequest?: { requestedAt: string; requestedBy: { id: string; name: string } | null } | null
}

/**
 * Como a pessoa mexe na Equipe de uma empresa: `manager` em tudo; o ADMIN sem
 * ser Responsável só nos papéis, `first` sem ninguém no financeiro ainda e
 * `admin` com alguém já cuidando.
 */
export type TeamAccess = 'manager' | 'first' | 'admin'

export interface FinanceMe {
  /** Tem o modo Financeiro (papel em alguma empresa ou financeiro da ala). */
  available: boolean
  companies: FinanceMeCompany[]
  marketing: FinanceMeMarketing[]
  /** Onde a pessoa pode enviar nota (todas as empresas em que é membro). */
  noteCompanies: FinanceMeNoteCompany[]
  /** ADMIN de empresa sem nenhum MANAGER: pode definir o primeiro responsável. */
  bootstrap: { companyId: string; name: string }[]
  /**
   * ADMIN de empresa sem ser MANAGER (inclui as do `bootstrap`): abre a Equipe e
   * define os papéis, inclusive o próprio, sem ver valores (10/12, caso EMMI).
   */
  adminTeam: { companyId: string; name: string; hasManager: boolean }[]
  badges: {
    notesToReview: number
    payablesDueToday: number
    payablesOverdue: number
    myNotesMissing: number
  }
}

export interface FinanceFileRef {
  id: string
  name: string
  mimeType: string
  size: number
}

export interface PersonRef {
  id: string
  name: string
  avatarUrl?: string | null
}

export interface FinanceEntry {
  id: string
  companyId: string
  companyName?: string
  /** A pagar ou a receber com o vencimento já passado. */
  overdue?: boolean
  kind: EntryKind
  date: string
  dueDate: string | null
  description: string
  amountCents: number
  category: string
  costCenter: string | null
  status: EntryStatus
  paidAt: string | null
  paymentMethod: string | null
  counterparty: string | null
  documentNumber: string | null
  notes: string | null
  recurringId: string | null
  fiscalNoteId: string | null
  files: FinanceFileRef[]
  fiscalNote: { id: string; userName: string } | null
  createdBy: { id: string; name: string } | null
  createdAt?: string
  updatedAt?: string
  deletedAt?: string | null
  deletedBy?: { id: string; name: string } | null
}

export interface EntrySums {
  expense: number
  income: number
  plannedExpense: number
  plannedIncome: number
}

export interface EntriesPage {
  items: FinanceEntry[]
  total: number
  sums: EntrySums
}

export type EntrySort = 'date' | '-date' | 'amount' | '-amount' | 'dueDate'

export interface EntryFilter {
  companyIds: string[]
  from?: string | null
  to?: string | null
  kind?: EntryKind | null
  status?: EntryStatus | null
  category?: string | null
  costCenter?: string | null
  q?: string | null
  overdue?: boolean
  page?: number
  pageSize?: number
  sort?: EntrySort
}

export interface EntryInput {
  companyId: string
  kind: EntryKind
  date: string
  dueDate?: string | null
  description: string
  amountCents: number
  category: string
  costCenter?: string | null
  status: EntryStatus
  paidAt?: string | null
  counterparty?: string | null
  paymentMethod?: string | null
  documentNumber?: string | null
  notes?: string | null
}

export interface FinanceRecurring {
  id: string
  companyId: string
  kind: EntryKind
  description: string
  amountCents: number
  category: string
  costCenter: string | null
  counterparty: string | null
  paymentMethod: string | null
  dayOfMonth: number
  startMonth: string
  endMonth: string | null
  active: boolean
  createdAt?: string
  companyName?: string
  /** Situação da regra no mês atual. */
  monthState?: 'OUT' | 'PENDING' | 'LAUNCHED' | 'TRASHED'
  monthDate?: string | null
  deletedAt?: string | null
  deletedBy?: { id: string; name: string } | null
}

export interface RecurringInput {
  companyId: string
  kind: EntryKind
  description: string
  amountCents: number
  category: string
  costCenter?: string | null
  counterparty?: string | null
  paymentMethod?: string | null
  dayOfMonth: number
  startMonth: string
  endMonth?: string | null
  active?: boolean
}

export interface FinanceBudget {
  id?: string
  companyId: string
  month: string
  /** '' = total do mês */
  category: string
  amountCents: number
}

export interface SummaryCategory {
  category: string
  expense: number
  income: number
  budget: number | null
}

export interface SummaryNotes {
  competence?: string
  expected: number
  /** Notas que chegaram (qualquer status). */
  received?: number
  sent: number
  approved: number
  paid: number
  rejected: number
  missing: { userId: string; name: string; companyId: string; dueDate?: string; avatarUrl?: string | null }[]
}

export interface FinanceSummary {
  month: string
  income: number
  expense: number
  balance: number
  plannedExpense: number
  plannedIncome: number
  overdue: FinanceEntry[]
  dueSoon: FinanceEntry[]
  byCategory: SummaryCategory[]
  byCostCenter: { costCenter: string; expense: number; income: number }[]
  budgetTotal: number | null
  series: { month: string; income: number; expense: number }[]
  marketing: { groupId: string; companyId: string; companyName: string; expense: number }[]
  notes: SummaryNotes | null
}

export interface FinanceYear {
  year: number
  months: string[]
  rows: { kind: EntryKind; category: string; values: number[]; total: number }[]
  totals: { income: number[]; expense: number[]; balance: number[] }
}

export interface FinanceSettingsData {
  expenseCategories: string[]
  incomeCategories: string[]
  costCenters: string[]
  noteDueDay: number
  noteCategory: string
  remindersEnabled: boolean
}

export interface FinanceMemberRow {
  userId: string
  name: string
  email: string
  avatarUrl: string | null
  companyRole: 'ADMIN' | 'WORKER' | string
  financeRole: FinanceRole | null
  sendsInvoice: boolean
  /** Aceite da pessoa ao pedido "envia nota" (só `accepted` cobra). */
  invoiceConsent?: 'accepted' | 'pending' | 'declined' | null
  invoiceDueDay: number | null
  expectedAmountCents: number | null
}

/**
 * `GET /finance/team` (spec central/14, T1.4): a Equipe de todas as empresas em
 * que a pessoa mexe, numa resposta só. Sem valor combinado (a visão "Todas as
 * empresas" só mostra papéis). `access`: MANAGER em tudo, BOOTSTRAP (primeiro
 * responsável) e ADMIN só nos papéis.
 */
export interface FinanceTeamCompany {
  companyId: string
  name: string
  access: 'MANAGER' | 'BOOTSTRAP' | 'ADMIN'
}

export interface FinanceTeamPerson {
  userId: string
  name: string
  email: string
  avatarUrl: string | null
  /** Só as empresas de `companies` de que a pessoa é membro (ausente = "não é da empresa"). */
  roles: Record<string, { companyRole: string; financeRole: FinanceRole | null }>
}

export interface FinanceTeamOverview {
  /** Por nome. */
  companies: FinanceTeamCompany[]
  /** Por nome. */
  people: FinanceTeamPerson[]
}

export interface MemberPatch {
  financeRole?: FinanceRole | null
  sendsInvoice?: boolean
  invoiceDueDay?: number | null
  expectedAmountCents?: number | null
}

export interface FiscalNote {
  id: string
  companyId: string
  companyName: string
  user: PersonRef
  competence: string
  amountCents: number
  number: string | null
  issueDate: string | null
  description: string | null
  notes: string | null
  /** Só vem para MANAGER. */
  financeNotes?: string | null
  /** Valor combinado da pessoa (só MANAGER). */
  expectedAmountCents?: number | null
  status: NoteStatus
  rejectReason: string | null
  reviewedAt: string | null
  reviewedBy: { id: string; name: string } | string | null
  paidAt: string | null
  paidBy: { id: string; name: string } | string | null
  dueDate: string | null
  files: FinanceFileRef[]
  entryId: string | null
  createdAt: string
  updatedAt: string
  /** Lido do arquivo pelo servidor (spec central/04). */
  issuerDoc?: string | null
  takerDoc?: string | null
  verificationCode?: string | null
  reading?: { source: ReadSource; layout: ReadLayout; fileId: string | null; readAt: string | null } | null
  /** Conferências automáticas (para quem enviou, sem as do Responsável). */
  checks?: NoteCheck[]
  /** Resumo mascarado dos dados de recebimento (só para o Responsável). */
  payment?: PaymentSummary | null
}

export interface FinanceLogItem {
  id: string
  verb: string
  summary: string
  createdAt: string
  actorId?: string | null
  actor?: { id: string; name: string } | null
  actorName?: string | null
}

export interface FiscalNoteDetail extends FiscalNote {
  log: FinanceLogItem[]
  entry: { id: string; date: string; amountCents: number; category: string; status: EntryStatus } | null
  /** Dados de recebimento em claro (só para o Responsável, D17). */
  paymentProfile?: PaymentProfile | null
}

export interface MyExpected {
  companyId: string
  companyName: string
  competence: string
  dueDate: string
  status: ExpectedStatus
}

export interface MyNotes {
  items: FiscalNote[]
  expected: MyExpected[]
}

export interface TeamExpected {
  userId: string
  name: string
  avatarUrl?: string | null
  companyId: string
  companyName: string
  competence: string
  dueDate: string
  status: ExpectedStatus
}

export interface TeamNotes {
  items: FiscalNote[]
  expected: TeamExpected[]
}

export interface MyNoteInput {
  companyId: string
  competence: string
  amountCents: number
  number?: string | null
  issueDate?: string | null
  description?: string | null
  notes?: string | null
  fileIds: string[]
}

export interface MyNotePatch extends Partial<Omit<MyNoteInput, 'fileIds'>> {
  fileIds?: string[]
  removeFileIds?: string[]
}

export interface UploadTicket {
  fileId: string
  uploadUrl: string
  headers?: Record<string, string>
}

export interface BulkResult {
  done: number
  skipped: number | { id: string; reason: string }[]
}
