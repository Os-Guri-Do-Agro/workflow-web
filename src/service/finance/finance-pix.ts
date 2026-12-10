import api from '../api'

/**
 * Notas inteligentes e Pix (spec docs/specs/2026/q4/q4-3/central/04-notas-inteligentes-e-pix.md):
 * leitura do arquivo da nota, prévia das conferências, dados de recebimento e
 * o Pix estático da nota conferida. Dinheiro em centavos; dia 'YYYY-MM-DD';
 * mês 'YYYY-MM'.
 */

export type ReadField = 'number' | 'issueDate' | 'amountCents' | 'issuerDoc' | 'takerDoc' | 'verificationCode' | 'competence'
export type ReadConfidence = 'high' | 'medium' | 'low'
export type ReadSource = 'xml' | 'pdf' | 'none'
export type ReadLayout =
  | 'nfse-nacional'
  | 'nfse-abrasf'
  | 'nfe'
  | 'nfse-sp'
  | 'xml-desconhecido'
  | 'danfse-nacional'
  | 'danfe'
  | 'pdf-texto'
  | null

export interface NoteReadFields {
  number: string | null
  issueDate: string | null
  amountCents: number | null
  issuerDoc: string | null
  takerDoc: string | null
  verificationCode: string | null
  competence: string | null
}

export interface NoteReading {
  source: ReadSource
  layout: ReadLayout
  fields: NoteReadFields
  confidence: Partial<Record<ReadField, ReadConfidence>>
  warnings: string[]
  extra: {
    netAmountCents: number | null
    canceled: boolean
    issuerName: string | null
    takerName: string | null
    description: string | null
  }
  fileId?: string | null
  fileName?: string
}

export type CheckLevel = 'warn' | 'error'

export interface NoteCheck {
  code: string
  level: CheckLevel
  message: string
  audience?: 'manager'
}

export type PixKeyType = 'CPF' | 'CNPJ' | 'EMAIL' | 'PHONE' | 'RANDOM'

export const PIX_KEY_TYPES: { value: PixKeyType; label: string; placeholder: string; inputmode: 'numeric' | 'email' | 'tel' | 'text' }[] = [
  { value: 'CPF', label: 'CPF', placeholder: '000.000.000-00', inputmode: 'numeric' },
  { value: 'CNPJ', label: 'CNPJ', placeholder: '00.000.000/0000-00', inputmode: 'text' },
  { value: 'EMAIL', label: 'E-mail', placeholder: 'voce@exemplo.com', inputmode: 'email' },
  { value: 'PHONE', label: 'Celular', placeholder: '(11) 91234-5678', inputmode: 'tel' },
  { value: 'RANDOM', label: 'Chave aleatória', placeholder: '123e4567-e89b-12d3-a456-426614174000', inputmode: 'text' },
]

export function pixKeyLabel(type: PixKeyType | null | undefined): string {
  return PIX_KEY_TYPES.find((t) => t.value === type)?.label ?? ''
}

export interface PaymentProfile {
  configured: boolean
  pixReady: boolean
  pixKeyType: PixKeyType | null
  pixKeyMasked: string | null
  holderName: string | null
  holderDocMasked: string | null
  bankName: string | null
  bankAccountMasked: string | null
  city: string | null
  updatedAt: string | null
  /** Em claro: só pedindo (`reveal`), e no detalhe da nota para o Responsável. */
  pixKey?: string | null
  holderDoc?: string | null
  bankAccount?: string | null
}

export interface PaymentProfileInput {
  pixKeyType?: PixKeyType | null
  pixKey?: string | null
  holderName?: string | null
  holderDoc?: string | null
  bankName?: string | null
  bankAccount?: string | null
  city?: string | null
}

export interface PaymentSummary {
  pixReady: boolean
  pixKeyType: PixKeyType | null
  pixKeyMasked: string | null
  holderName: string | null
  updatedAt: string | null
}

export interface NotePix {
  payload: string
  amountCents: number
  holderName: string
  keyMasked: string
  pixKeyType: PixKeyType
  qrName: string
  qrCity: string
  txid: string
  profileUpdatedAt: string | null
  /** Os dados de recebimento mudaram depois que a nota foi enviada. */
  changedAfterSent: boolean
}

export const EMPTY_PROFILE: PaymentProfile = {
  configured: false,
  pixReady: false,
  pixKeyType: null,
  pixKeyMasked: null,
  holderName: null,
  holderDocMasked: null,
  bankName: null,
  bankAccountMasked: null,
  city: null,
  updatedAt: null,
}

// ── Leitura e conferências ──────────────────────────────────────────────────

export async function readNoteFile(fileId: string): Promise<NoteReading> {
  const { data } = await api.post<NoteReading>(`/finance/files/${fileId}/read`)
  return data
}

export interface ChecksInput {
  companyId: string
  noteId?: string | null
  competence: string
  amountCents?: number | null
  number?: string | null
  issueDate?: string | null
  fileIds: string[]
}

export async function previewNoteChecks(input: ChecksInput): Promise<{ checks: NoteCheck[]; reading: NoteReading | null }> {
  const { data } = await api.post<{ checks: NoteCheck[]; reading: NoteReading | null }>('/finance/my-notes/checks', input)
  return { checks: data?.checks ?? [], reading: data?.reading ?? null }
}

// ── Dados de recebimento ────────────────────────────────────────────────────

export async function getMyPaymentProfile(reveal = false): Promise<PaymentProfile> {
  const { data } = await api.get<PaymentProfile>('/finance/my-payment-profile', { params: reveal ? { reveal: 1 } : {} })
  return { ...EMPTY_PROFILE, ...(data ?? {}) }
}

export async function saveMyPaymentProfile(input: PaymentProfileInput): Promise<PaymentProfile> {
  const { data } = await api.put<PaymentProfile>('/finance/my-payment-profile', input)
  return { ...EMPTY_PROFILE, ...(data ?? {}) }
}

export async function deleteMyPaymentProfile(): Promise<void> {
  await api.delete('/finance/my-payment-profile')
}

// ── Pix da nota (Responsável) ───────────────────────────────────────────────

export async function getNotePix(noteId: string): Promise<NotePix> {
  const { data } = await api.get<NotePix>(`/finance/notes/${noteId}/pix`)
  return data
}

export async function askPaymentProfile(noteId: string): Promise<{ sent: boolean }> {
  const { data } = await api.post<{ sent: boolean }>(`/finance/notes/${noteId}/ask-payment`)
  return data ?? { sent: false }
}

// ── Pedido de nota mensal (aceite da pessoa) ───────────────────────────────

export async function answerInvoiceRequest(companyId: string, accept: boolean): Promise<void> {
  await api.post(`/finance/my-invoice-requests/${companyId}/${accept ? 'accept' : 'decline'}`)
}

// ── Formatação ──────────────────────────────────────────────────────────────

/** '11222333000181' vira '11.222.333/0001-81'; CPF '529.982.247-25'. */
export function formatDoc(value: string | null | undefined): string {
  const doc = String(value ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '')
  if (/^\d{11}$/.test(doc)) return `${doc.slice(0, 3)}.${doc.slice(3, 6)}.${doc.slice(6, 9)}-${doc.slice(9)}`
  if (/^[0-9A-Z]{14}$/.test(doc)) return `${doc.slice(0, 2)}.${doc.slice(2, 5)}.${doc.slice(5, 8)}/${doc.slice(8, 12)}-${doc.slice(12)}`
  return String(value ?? '')
}

/** "lido do XML", "lido do PDF" (a origem à vista no formulário). */
export function sourceLabel(source: ReadSource | null | undefined): string {
  return source === 'xml' ? 'lido do XML' : source === 'pdf' ? 'lido do PDF' : ''
}

export const LAYOUT_LABEL: Record<Exclude<ReadLayout, null>, string> = {
  'nfse-nacional': 'NFS-e do padrão nacional',
  'nfse-abrasf': 'NFS-e da prefeitura (ABRASF)',
  nfe: 'NF-e',
  'nfse-sp': 'NFS-e de São Paulo',
  'xml-desconhecido': 'XML sem leiaute conhecido',
  'danfse-nacional': 'DANFSe do padrão nacional',
  danfe: 'DANFE',
  'pdf-texto': 'texto do PDF',
}
