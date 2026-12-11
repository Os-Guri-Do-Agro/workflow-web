<script setup lang="ts">
import DateField from '@/components/ui/DateField.vue'
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import {
  ArrowDown,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Banknote,
  CalendarRange,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Megaphone,
  MoreHorizontal,
  Paperclip,
  Plus,
  Receipt,
  Repeat,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { useToast } from '@/composables/useToast'
import { isRefreshingList, useDelayedFlag, useOptimisticMutation } from '@/composables/ux'
import { getApiErrorMessage } from '@/service/api'
import {
  blobErrorMessage,
  bulkEntries,
  DEFAULT_SETTINGS,
  downloadEntriesHistoryXlsx,
  downloadEntriesXlsx,
  restoreEntry,
} from '@/service/finance/finance-service'
import type { EntriesPage, EntryFilter, EntryKind, EntrySort, EntryStatus, FinanceEntry } from '@/service/finance/finance-types'
import { downloadFinanceFile, type FinanceFileKind } from '@/service/marketing/marketing-finance'
import { useFinanceOptions } from '../../marketing/finance/useFinance'
import { selectItems } from '../../marketing/select-items'
import CompanyChips from '../components/CompanyChips.vue'
import CompanySelect from '../components/CompanySelect.vue'
import EntriesFilterControls from '../components/EntriesFilterControls.vue'
import EntryDialog from '../components/EntryDialog.vue'
import EntryQuickLine from '../components/EntryQuickLine.vue'
import FinancePage from '../components/FinancePage.vue'
import FinanceTabs from '../components/FinanceTabs.vue'
import LoadError from '../components/LoadError.vue'
import PayDialog from '../components/PayDialog.vue'
import PeriodNav from '../components/PeriodNav.vue'
import TrashDialog from '../components/TrashDialog.vue'
import XlsxExportButton, { type XlsxExportOption } from '../components/XlsxExportButton.vue'
import { useEntryInvoiceDrop } from '../composables/useEntryInvoiceDrop'
import { useFinanceMe } from '../composables/useFinanceMe'
import { financeKeys, useEntries, useFinanceInvalidate, useSettings } from '../composables/useFinanceQueries'
import { useCompanyScope, useMonthParam, useQueryPatch } from '../composables/useFinanceScope'
import {
  ENTRIES_PAGE_SIZE,
  entriesCustomRange,
  entriesFilterFrom,
  entriesKind,
  entriesMarketingFilter,
  entriesOrigin,
  entriesPage,
  entriesSort,
  entriesStatus,
  originParam,
} from '../entries-filter'
import { isPendingEntry } from '../entries-quick'
import { restoreOutcome, splitTrashable, trashKeptNote, trashMessage, withoutEntries } from '../entries-trash'
import {
  addMonths,
  currentYm,
  dayBr,
  entryStatusLabel,
  formatCents,
  monthBounds,
  monthTitle,
  MONTH_SHORT,
  plural,
  signedCents,
  todayYmd,
} from '../finance-labels'
import { LEDGER_TABS } from '../finance-tabs'
import { canCreateIn, ledgerCompanies, onlyMarketing, trashCompanyIds } from '../ledger-scope'

/**
 * Lançamentos (`/financeiro/lancamentos`, spec central/02, tela 2). É a aba
 * "Lançamentos" da tela; a aba "Recorrentes" (`?aba=recorrentes`) é a
 * `FinanceRecurringView`, e quem escolhe entre as duas é a `FinanceLedgerView`
 * (spec central/14, T1.1). Cada aba desenha o próprio `FinancePage` e põe a
 * faixa `FinanceTabs` no slot `tabs`. Filtros na URL (`empresas`, `mes` ou `de`/`ate`, `tipo`, `situacao`, `categoria`,
 * `centro`, `q`, `vencidos`, `ordem`, `pagina`), seleção em lote, totais do
 * filtro, diálogo de criar e editar com anexos, lixeira e Excel.
 *
 * Livro único (spec central/14, T2.7 e T2.8): o gasto da ala Marketing é
 * lançamento da empresa da marca. Aqui ele ganha:
 * - o filtro "Origem" (`?origem=marketing|notas|manual`) e os filtros que
 *   vieram da ala (`grupo`, `campanha`, `ativacao`, `semNota`), em chips;
 * - o selo na linha (campanha ou "Marketing", e "Meta" no que veio dos anúncios);
 * - as ações pela permissão da LINHA (`canEdit`, `canDelete`), não pelo papel;
 * - as empresas da tela são as com papel MAIS as marcas da ala: quem só tem a
 *   ala abre esta mesma tela, já no Marketing das marcas dele;
 * - PDF e "Notas (.zip)" da ala quando a tela está no Marketing de um grupo.
 * Contagem e somas vêm da API, do mesmo livro: nada é somado duas vezes.
 *
 * Confortos que vieram da aba antiga da ala (acabamento da spec central/14):
 * - lançamento rápido no topo da lista (`EntryQuickLine`, Enter grava, otimista);
 * - nota solta em cima da linha, ou o botão "Anexar nota" dela
 *   (`useEntryInvoiceDrop`): no de marketing vira a nota da ala, no resto vira
 *   anexo do lançamento, e o "sem nota" sai quando ela chega.
 *
 * Acabamento (spec central/15):
 * - C1, celular (até 640 px): a lista aparece logo. O título leva só o "+" e o
 *   menu "⋯" (Lixeira, Excel e, no Marketing de um grupo, PDF e notas); a
 *   empresa (select) e o mês dividem uma linha; a busca e "Filtros" outra. O
 *   botão Filtros abre a folha com Tipo, Vencidos, Origem, Situação, Categoria
 *   (e Centro de custo e Sem nota quando valem) e mostra quantos estão ligados.
 * - C2, computador: "Outro período" saiu da linha de filtros e virou opção do
 *   menu do mês (o rótulo do mês abre o menu). Os dois campos de data seguem
 *   nativos, com `aria-label` "De" e "Até".
 */
// Bandeja "Envios" da ala: só desce para quem anexa nota pela fila da ala.
const UploadTray = defineAsyncComponent(() => import('../../marketing/uploads/UploadTray.vue'))
const route = useRoute()
const patch = useQueryPatch()
const toast = useToast()
const isPhone = usePhoneViewport()
/** Abaixo de 900 px (celular e tablet) a tabela vira lista de cartões: a coluna do valor nunca some na rolagem. */
const compact = useCompactViewport()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()

/** Empresas com papel e marcas da ala (a mesma lista do pré-carregamento da rota). */
const book = computed(() => ledgerCompanies(fin.me.value))
const scope = useCompanyScope(book)
const { month, isDefault, shift, setMonth } = useMonthParam()
const q = (key: string) => (typeof route.query[key] === 'string' ? (route.query[key] as string) : '')

const roleOf = (companyId: string) => book.value.find((c) => c.companyId === companyId)?.role ?? null
/** Empresas da tela em que a pessoa lança (Responsável, ou Editor da ala na marca). */
const creatable = computed(() => book.value.filter((c) => scope.companyIds.value.includes(c.companyId) && canCreateIn(c)))
const canCreate = computed(() => creatable.value.length > 0)
/** Nenhuma empresa da tela com papel: é o Marketing das marcas (quem só tem a ala). */
const marketingOnly = computed(() => onlyMarketing(book.value, scope.companyIds.value))
/** Empresas cuja lixeira a pessoa abre (sem as em que só lê). */
const trashIds = computed(() => trashCompanyIds(book.value, scope.companyIds.value))

/** O que a pessoa pode na LINHA (a API manda; sem o campo, a regra antiga do papel). */
const rowCanEdit = (e: FinanceEntry) => e.canEdit ?? roleOf(e.companyId) === 'MANAGER'
const rowCanDelete = (e: FinanceEntry) => !e.fiscalNoteId && (e.canDelete ?? roleOf(e.companyId) === 'MANAGER')

// ── Período ──
const customRange = computed(() => entriesCustomRange(route.query))
const overdueOnly = computed(() => q('vencidos') === '1')
const period = computed(() => customRange.value ?? monthBounds(month.value))
const periodLabel = computed(() => {
  if (overdueOnly.value) return 'Vencidos (todos os meses)'
  const r = customRange.value
  if (!r) return monthTitle(month.value)
  return r.from === r.to ? dayBr(r.from, true) : `${dayBr(r.from, true)} a ${dayBr(r.to, true)}`
})
/** No celular o mês divide a linha com a empresa: "Dez 2026", "01/12 a 15/12", "Vencidos". */
const periodShort = computed(() => {
  if (overdueOnly.value) return 'Vencidos'
  const r = customRange.value
  if (!r) return `${MONTH_SHORT[Number(month.value.slice(5, 7)) - 1] ?? ''} ${month.value.slice(0, 4)}`
  return r.from === r.to ? dayBr(r.from) : `${dayBr(r.from)} a ${dayBr(r.to)}`
})
function shiftPeriod(n: number) {
  if (customRange.value || overdueOnly.value) void patch({ de: null, ate: null, vencidos: null, pagina: null })
  shift(n)
}

// ── Menu do mês (C2): atalhos e "Outro período" ──
const thisMonth = currentYm()
const lastMonth = addMonths(thisMonth, -1)
/** Mês inteiro na tela (sem período à mão nem "Vencidos"). */
const wholeMonth = computed(() => !customRange.value && !overdueOnly.value)
function pickMonth(ym: string) {
  void patch({ mes: ym === thisMonth ? null : ym, de: null, ate: null, vencidos: null, pagina: null })
}
function setRangeFrom(value: string) {
  void patch({ de: value || null, ate: q('ate') || value || null, vencidos: null, pagina: null })
}
function setRangeTo(value: string) {
  void patch({ ate: value || null, de: q('de') || value || null, vencidos: null, pagina: null })
}
function clearRange() {
  void patch({ de: null, ate: null, pagina: null })
}

// ── Filtros ──
const search = ref(q('q'))
let searchTimer: ReturnType<typeof setTimeout> | undefined
watch(search, (v) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => void patch({ q: v.trim() || null, pagina: null }), 300)
})
watch(
  () => route.query.q,
  (v) => {
    if ((typeof v === 'string' ? v : '') !== search.value.trim()) search.value = typeof v === 'string' ? v : ''
  },
)

const kind = computed<EntryKind | null>(() => entriesKind(route.query))
const status = computed<EntryStatus | null>(() => entriesStatus(route.query))
const sort = computed<EntrySort>(() => entriesSort(route.query))
const page = computed(() => entriesPage(route.query))
const origin = computed(() => entriesOrigin(route.query))
const mf = computed(() => entriesMarketingFilter(route.query))
const PAGE_SIZE = ENTRIES_PAGE_SIZE
/** A tela está no Marketing (origem, filtro da ala ou quem só tem a ala). */
const inMarketing = computed(
  () => marketingOnly.value || origin.value === 'marketing' || !!(mf.value.marketingGroupId || mf.value.campaignId || mf.value.activationId || mf.value.missingInvoice),
)

// Mesma função do pré-carregamento da rota (finance-prefetch.ts): a chave sai igual.
const filter = computed<EntryFilter>(() => entriesFilterFrom(route.query, scope.companyIds.value))
const hasFilter = computed(
  () =>
    !!(kind.value || status.value || q('categoria') || q('centro') || q('q') || overdueOnly.value || customRange.value) ||
    // Quem só tem a ala já está no Marketing: o `?origem=marketing` do link do topo não é filtro dele.
    !!((marketingOnly.value ? null : origin.value) || mf.value.marketingGroupId || mf.value.campaignId || mf.value.activationId || mf.value.missingInvoice),
)
const CLEAR_ALL = {
  tipo: null,
  situacao: null,
  categoria: null,
  centro: null,
  q: null,
  vencidos: null,
  de: null,
  ate: null,
  pagina: null,
  origem: null,
  grupo: null,
  campanha: null,
  ativacao: null,
  semNota: null,
}
function clearFilters() {
  search.value = ''
  void patch(CLEAR_ALL)
}
/**
 * Quantos filtros da folha "Filtros" estão ligados (o número do botão no
 * celular). Busca e período ficam à vista na tela, então não contam aqui.
 */
const filterCount = computed(
  () =>
    [
      kind.value,
      overdueOnly.value,
      marketingOnly.value ? null : origin.value,
      status.value,
      q('categoria'),
      q('centro'),
      mf.value.missingInvoice,
    ].filter(Boolean).length,
)
/** Folha "Filtros" do celular (C1). */
const filtersOpen = ref(false)

const list = useEntries(filter, () => fin.access.value.book)
/** Lista do filtro anterior na tela enquanto a nova chega: só o fio discreto no topo, nada pisca. */
const refreshing = useDelayedFlag(isRefreshingList(list), { delay: 150, minDuration: 300 })
const items = computed(() => list.data.value?.items ?? [])
const total = computed(() => list.data.value?.total ?? 0)
const sums = computed(() => list.data.value?.sums)

// ── Grupo da ala na tela (opções, exportações da ala) ──
/** Grupos da ala das empresas da tela que a pessoa vê. */
const screenGroups = computed(() => {
  const seen = new Map<string, string>()
  for (const c of book.value) {
    if (!scope.companyIds.value.includes(c.companyId)) continue
    for (const g of c.groups) seen.set(g.groupId, g.name)
  }
  return [...seen.entries()].map(([groupId, name]) => ({ groupId, name }))
})
/** O grupo da tela quando ela está no Marketing de UM grupo (o do filtro, ou o único). */
const alaGroupId = computed<string | null>(() => {
  if (!inMarketing.value) return null
  const wanted = mf.value.marketingGroupId
  if (wanted) return screenGroups.value.some((g) => g.groupId === wanted) ? wanted : null
  return screenGroups.value.length === 1 ? screenGroups.value[0]!.groupId : null
})
const alaOptions = useFinanceOptions(() => alaGroupId.value ?? '', () => !!alaGroupId.value)

// Categorias e centros de custo: os da empresa (uma das com papel), os do Marketing e o que aparece na lista (U14).
const firstRoleCompany = computed(() => scope.companyIds.value.find((id) => !!roleOf(id)) ?? '')
const settings = useSettings(firstRoleCompany, () => fin.access.value.ledger && !!firstRoleCompany.value)
const categoryOptions = computed(() => {
  const s = firstRoleCompany.value ? (settings.data.value ?? DEFAULT_SETTINGS) : null
  const company = !s ? [] : kind.value === 'INCOME' ? s.incomeCategories : kind.value === 'EXPENSE' ? s.expenseCategories : [...s.expenseCategories, ...s.incomeCategories]
  const marketing = kind.value === 'INCOME' ? [] : (alaOptions.data.value?.categories ?? [])
  const base = origin.value === 'marketing' || marketingOnly.value ? marketing : [...company, ...marketing]
  const set = new Set([...base, ...items.value.map((e) => e.category)])
  if (q('categoria')) set.add(q('categoria'))
  return [...set]
})
const costCenterOptions = computed(() => {
  const set = new Set([...(settings.data.value?.costCenters ?? []), ...items.value.map((e) => e.costCenter).filter((x): x is string => !!x)])
  if (q('centro')) set.add(q('centro'))
  return [...set]
})
const showCostCenter = computed(() => !marketingOnly.value && costCenterOptions.value.length > 0)
const categoryItems = computed(() => selectItems(categoryOptions.value, (c) => c, (c) => c, 'Todas as categorias'))
const costCenterItems = computed(() => selectItems(costCenterOptions.value, (c) => c, (c) => c, 'Todos os centros'))
/** O que os filtros (linha do computador ou folha do celular) leem: o estado da URL. */
const filterProps = computed(() => ({
  marketingOnly: marketingOnly.value,
  inMarketing: inMarketing.value,
  kind: kind.value,
  overdue: overdueOnly.value,
  missingInvoice: mf.value.missingInvoice,
  origin: originParam(origin.value) ?? '',
  status: status.value,
  category: q('categoria'),
  costCenter: q('centro'),
  showCostCenter: showCostCenter.value,
  categoryItems: categoryItems.value,
  costCenterItems: costCenterItems.value,
}))

/** Filtros da ala na URL, em chips que se tiram (o nome sai da linha ou do grupo). */
const marketingChips = computed(() => {
  const out: { key: 'grupo' | 'campanha' | 'ativacao'; label: string }[] = []
  const m = mf.value
  if (m.marketingGroupId) {
    const name = fin.me.value.marketing.find((g) => g.groupId === m.marketingGroupId)?.name
    out.push({ key: 'grupo', label: name ? `Grupo ${name}` : 'Grupo da ala' })
  }
  if (m.campaignId) {
    const name =
      items.value.find((e) => e.marketing?.campaign?.id === m.campaignId)?.marketing?.campaign?.name ??
      alaOptions.data.value?.campaigns.find((c) => c.id === m.campaignId)?.name
    out.push({ key: 'campanha', label: name ? `Campanha ${name}` : 'Uma campanha' })
  }
  if (m.activationId) {
    const name =
      items.value.find((e) => e.marketing?.activation?.id === m.activationId)?.marketing?.activation?.title ??
      alaOptions.data.value?.activations.find((a) => a.id === m.activationId)?.title
    out.push({ key: 'ativacao', label: name ? `Ativação ${name}` : 'Uma ativação' })
  }
  return out
})

function toggleSort(col: 'date' | 'amount' | 'dueDate') {
  const cur = sort.value
  let next: EntrySort
  if (col === 'dueDate') next = 'dueDate'
  else next = cur === `-${col}` ? (col as EntrySort) : (`-${col}` as EntrySort)
  void patch({ ordem: next === '-date' ? null : next, pagina: null })
}
const sortDir = (col: string) => (sort.value === col ? 'asc' : sort.value === `-${col}` ? 'desc' : null)
const ariaSort = (col: string) => {
  const d = sortDir(col)
  return d === 'asc' ? 'ascending' : d === 'desc' ? 'descending' : 'none'
}

// ── Selo de origem da linha ──
const originLabel = (e: FinanceEntry) => e.marketing?.campaign?.name ?? 'Marketing'
const originTitle = (e: FinanceEntry) => {
  const m = e.marketing
  if (!m) return ''
  const parts = [m.groupName ? `Marketing (${m.groupName})` : 'Marketing']
  if (m.campaign) parts.push(`campanha ${m.campaign.name}`)
  if (m.activation) parts.push(`ativação ${m.activation.title}`)
  return parts.join(', ')
}
const fileCount = (e: FinanceEntry) => e.files.length + (e.marketing?.invoices.length ?? 0)

// ── Seleção e lote ──
const selected = ref<Set<string>>(new Set())
watch(filter, () => (selected.value = new Set()), { deep: true })
const canSelect = (e: FinanceEntry) => rowCanEdit(e) || rowCanDelete(e)
const selectable = computed(() => items.value.filter(canSelect))
const allChecked = computed(() => selectable.value.length > 0 && selectable.value.every((e) => selected.value.has(e.id)))
const someChecked = computed(() => selected.value.size > 0 && !allChecked.value)
function toggleAll() {
  selected.value = allChecked.value ? new Set() : new Set(selectable.value.map((e) => e.id))
}
function toggle(id: string) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}
const selectedEntries = computed(() => items.value.filter((e) => selected.value.has(e.id)))
const canPaySel = computed(() => selectedEntries.value.some((e) => e.status === 'PLANNED' && rowCanEdit(e)))
const canTrashSel = computed(() => selectedEntries.value.some(rowCanDelete))
const bulkBusy = ref<string | null>(null)
const payOpen = ref(false)
const payError = ref('')

async function bulkPay(paidAt: string) {
  payError.value = ''
  bulkBusy.value = 'pay'
  try {
    const r = await bulkEntries(selectedEntries.value.filter(rowCanEdit).map((e) => e.id), 'pay', paidAt)
    const skipped = Array.isArray(r.skipped) ? r.skipped.length : r.skipped
    toast.success(`${plural(r.done, 'lançamento marcado', 'lançamentos marcados')} como pago${skipped ? `; ${skipped} já estava${skipped === 1 ? '' : 'm'} pago${skipped === 1 ? '' : 's'} ou não pode${skipped === 1 ? '' : 'm'} mudar` : ''}.`)
    payOpen.value = false
    selected.value = new Set()
    await invalidate()
  } catch (e) {
    payError.value = getApiErrorMessage(e, 'Não foi possível marcar como pago.')
  } finally {
    bulkBusy.value = null
  }
}
/**
 * Lixeira em lote (spec 09, X3): volta pela Lixeira, então não pergunta antes.
 * Some da lista (linhas, total e somas) na hora e o toast oferece "Desfazer"
 * por 6 s, que restaura cada um. Pagamento de nota fiscal fica de fora (regra da
 * API, repetida em `splitTrashable`), e o que a pessoa não pode apagar também.
 * Pagar em lote segue com confirmação.
 */
const trashMutation = useOptimisticMutation({
  mutationFn: (v: { ids: string[]; kept: number }) => bulkEntries(v.ids, 'delete'),
  optimistic: (v) => [
    { queryKey: ['finance', 'entries'], update: (page: EntriesPage) => withoutEntries(page, v.ids) },
  ],
  // O resto do módulo (somas da visão geral, ano, contadores do menu) também muda.
  invalidate: [financeKeys.all],
  error: 'Não deu para mandar para a lixeira. A lista voltou como estava.',
  undo: {
    message: (v) => trashMessage(v.ids.length),
    run: (v) => restoreTrashed(v.ids),
  },
  onSuccess: (r, v) => {
    // A API recusou parte (sem permissão, já apagado): a busca de volta acerta a lista.
    if (r.done < v.ids.length) toast.warning(`${plural(v.ids.length - r.done, 'lançamento não saiu', 'lançamentos não saíram')}: a lista foi atualizada.`)
  },
})

/** Envio para a lixeira ainda correndo, por lote: o Desfazer espera ele chegar antes de restaurar. */
const inFlight = new Map<string[], Promise<unknown>>()

async function restoreTrashed(ids: string[]) {
  await inFlight.get(ids)
  const results = await Promise.all(
    ids.map((id) =>
      restoreEntry(id).then(
        () => ({ ok: true }),
        (e: unknown) => ({ ok: false, status: (e as { response?: { status?: number } })?.response?.status }),
      ),
    ),
  )
  await invalidate()
  const { failed } = restoreOutcome(results)
  if (failed) throw new Error(`${failed} não voltaram`)
}

function bulkTrash() {
  const { trash, kept } = splitTrashable(selectedEntries.value)
  const allowed = trash.filter(rowCanDelete)
  const blocked = trash.length - allowed.length
  if (!allowed.length) return
  selected.value = new Set()
  const ids = allowed.map((e) => e.id)
  const sent = trashMutation.mutateAsync({ ids, kept: kept.length + blocked }).catch(() => undefined)
  inFlight.set(ids, sent)
  void sent.finally(() => setTimeout(() => inFlight.delete(ids), 10_000))
  const note = trashKeptNote(kept.length)
  if (note) toast.info(note)
  if (blocked) toast.info(`${plural(blocked, 'lançamento ficou', 'lançamentos ficaram')} de fora: só quem lançou ou um Admin da ala apaga.`)
}

// ── Diálogo ──
const dialogOpen = ref(false)
const pinned = ref<FinanceEntry | null>(null)
const current = computed(() => (pinned.value ? (items.value.find((e) => e.id === pinned.value!.id) ?? pinned.value) : null))
function openEntry(e: FinanceEntry) {
  // A linha do lançamento rápido ainda não voltou do servidor: não tem o que abrir.
  if (isPendingEntry(e)) return
  pinned.value = { ...e }
  dialogOpen.value = true
}
function openNew() {
  pinned.value = null
  dialogOpen.value = true
}
const defaultDate = computed(() => {
  const today = todayYmd()
  return today >= period.value.from && today <= period.value.to ? today : period.value.from
})

const trashListOpen = ref(false)

// ── Nota na linha (soltar o arquivo ou "Anexar nota") ──
const {
  routeOf: invoiceRoute,
  dropTarget: dropRow,
  progress: uploadPct,
  alaReady,
  onDragOver: rowDragOver,
  onDragLeave: rowDragLeave,
  onDrop: rowDrop,
  input: invoiceInput,
  pick: pickInvoice,
  onPicked: onInvoicePicked,
} = useEntryInvoiceDrop({ book, canEdit: rowCanEdit })
/** Alguma linha da página recebe nota: a coluna dos anexos ganha o botão e a dica aparece. */
const anyAttachable = computed(() => items.value.some((e) => !!invoiceRoute(e)))

// ── Exportar ──
const exporting = ref<'xlsx' | 'history' | FinanceFileKind | null>(null)
async function exportXlsx() {
  if (exporting.value || overdueOnly.value) return
  exporting.value = 'xlsx'
  try {
    const name = await downloadEntriesXlsx(scope.companyIds.value, period.value.from, period.value.to)
    toast.success(`${name} baixado.`)
  } catch (e) {
    toast.error(await blobErrorMessage(e, 'Não foi possível gerar o Excel.'))
  } finally {
    exporting.value = null
  }
}

/**
 * "Todos os meses" (spec central/17, D2): a evolução mês a mês, das mesmas
 * empresas da tela, desde o primeiro lançamento. Vai até o mês atual, ou até
 * o mês da tela quando ele está no futuro (o previsto entra).
 */
async function exportHistory() {
  if (exporting.value) return
  exporting.value = 'history'
  try {
    const to = wholeMonth.value && month.value > thisMonth ? month.value : undefined
    const name = await downloadEntriesHistoryXlsx(scope.companyIds.value, { to })
    toast.success(`${name} baixado.`)
  } catch (e) {
    toast.error(await blobErrorMessage(e, 'Não foi possível gerar a planilha de todos os meses.'))
  } finally {
    exporting.value = null
  }
}

/** Menu do "Excel": o período da tela (o clique direto) e todos os meses. */
const xlsxOptions = computed<XlsxExportOption[]>(() => [
  {
    key: 'period',
    label: 'Este período',
    hint: overdueOnly.value ? 'Escolha um período: Vencidos junta vários meses' : `${periodLabel.value}, com resumo e a lista`,
    disabled: overdueOnly.value,
    testid: 'export-xlsx-period',
  },
  {
    key: 'history',
    label: 'Todos os meses',
    hint: 'Mês a mês desde o primeiro lançamento, com tendência e categorias',
    icon: CalendarRange,
    testid: 'export-xlsx-history',
  },
])
const xlsxBusy = computed(() => (exporting.value === 'xlsx' || exporting.value === 'history' ? exporting.value : null))
function pickExport(key: string) {
  if (key === 'history') void exportHistory()
  else void exportXlsx()
}

/**
 * PDF e notas do mês da ala (as que a ala sempre teve): só no Marketing de UM
 * grupo, num mês inteiro, com todas as marcas ou uma só (a API da ala não
 * recorta duas de três).
 */
const alaExport = computed(() => {
  const groupId = alaGroupId.value
  if (!groupId || customRange.value || overdueOnly.value) return null
  if (!scope.isAll.value && scope.selected.value.length !== 1) return null
  return { groupId, companyId: scope.selected.value.length === 1 ? scope.selected.value[0]! : null }
})
async function exportAla(kind: 'pdf' | 'zip') {
  const target = alaExport.value
  if (exporting.value || !target) return
  exporting.value = kind
  try {
    const name = await downloadFinanceFile(target.groupId, kind, { month: month.value, companyId: target.companyId })
    toast.success(`${name} baixado.`)
  } catch (e) {
    toast.error(await blobErrorMessage(e, kind === 'zip' ? 'Não foi possível juntar as notas.' : 'Não foi possível gerar o PDF.'))
  } finally {
    exporting.value = null
  }
}

const rangeText = computed(() => {
  if (!total.value) return ''
  const a = (page.value - 1) * PAGE_SIZE + 1
  const b = Math.min(total.value, page.value * PAGE_SIZE)
  return `${a.toLocaleString('pt-BR')} a ${b.toLocaleString('pt-BR')} de ${total.value.toLocaleString('pt-BR')}`
})
const lastPage = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const balance = computed(() => (sums.value ? sums.value.income - sums.value.expense : 0))
const lateClass = (e: FinanceEntry) => (e.overdue || (e.status === 'PLANNED' && e.dueDate && e.dueDate < todayYmd()) ? 'fm-late' : '')
const emptyDescription = computed(() => {
  if (hasFilter.value) return 'Tire um filtro ou troque o período.'
  if (canCreate.value) return marketingOnly.value ? 'Lance o primeiro gasto do Marketing no mês.' : 'Lance a primeira entrada ou saída do mês.'
  return marketingOnly.value ? 'Quando a ala lançar um gasto, aparece aqui.' : 'Quando quem cuida do financeiro lançar, aparece aqui.'
})
</script>

<template>
  <FinancePage title="Lançamentos" need="book">
    <template v-if="marketingOnly" #meta>
      <span class="fm-head__meta fen-scope" data-testid="entries-marketing-only"><Megaphone :size="13" aria-hidden="true" /> Marketing</span>
    </template>
    <!-- Abas da tela: Lançamentos | Recorrentes (a troca é a FinanceLedgerView). -->
    <template #tabs>
      <FinanceTabs :tabs="LEDGER_TABS" active="lancamentos" label="Lançamentos e recorrentes" />
    </template>
    <!-- Celular (C1): só o "+" e o "⋯" no título; a lista aparece logo. -->
    <template v-if="isPhone" #actions>
      <button
        v-if="canCreate"
        type="button"
        class="mk-btn mk-btn--primary fen-add"
        aria-label="Novo lançamento"
        title="Novo lançamento"
        data-testid="new-entry"
        @click="openNew"
      >
        <Plus :size="20" aria-hidden="true" />
      </button>
      <DropdownMenuRoot>
        <DropdownMenuTrigger as-child>
          <button type="button" class="mk-icon-btn fen-more" aria-label="Mais ações" title="Mais ações" data-testid="entries-more">
            <MoreHorizontal :size="20" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="dd-menu fm-more-menu" align="end" :side-offset="4" :collision-padding="8">
            <DropdownMenuItem v-if="trashIds.length" class="dd-item" data-testid="open-trash" @select="trashListOpen = true">
              <Trash2 :size="15" aria-hidden="true" /> Lixeira
            </DropdownMenuItem>
            <DropdownMenuItem class="dd-item" :disabled="!!exporting || overdueOnly" data-testid="export-xlsx-period" @select="exportXlsx">
              <FileSpreadsheet :size="15" aria-hidden="true" />
              {{ exporting === 'xlsx' ? 'Gerando o Excel...' : overdueOnly ? 'Excel (escolha um período)' : 'Excel deste período' }}
            </DropdownMenuItem>
            <DropdownMenuItem class="dd-item" :disabled="!!exporting" data-testid="export-xlsx-history" @select="exportHistory">
              <CalendarRange :size="15" aria-hidden="true" />
              {{ exporting === 'history' ? 'Gerando a planilha...' : 'Excel de todos os meses' }}
            </DropdownMenuItem>
            <template v-if="alaExport">
              <DropdownMenuItem class="dd-item" :disabled="!!exporting" data-testid="export-ala-pdf" @select="exportAla('pdf')">
                <FileText :size="15" aria-hidden="true" /> {{ exporting === 'pdf' ? 'Gerando o PDF...' : 'PDF do Marketing no mês' }}
              </DropdownMenuItem>
              <DropdownMenuItem class="dd-item" :disabled="!!exporting" data-testid="export-ala-zip" @select="exportAla('zip')">
                <FileArchive :size="15" aria-hidden="true" /> {{ exporting === 'zip' ? 'Juntando as notas...' : 'Notas do mês (.zip)' }}
              </DropdownMenuItem>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </template>
    <template v-else #actions>
      <button v-if="trashIds.length" type="button" class="mk-btn" data-testid="open-trash" @click="trashListOpen = true">
        <Trash2 :size="15" aria-hidden="true" /> Lixeira
      </button>
      <XlsxExportButton
        :options="xlsxOptions"
        :busy="xlsxBusy"
        :disabled="!!exporting"
        :title="overdueOnly ? 'Escolha um período para exportar' : 'Lançamentos do período em Excel'"
        main-testid="export-xlsx"
        menu-testid="export-xlsx-menu"
        @pick="pickExport"
      />
      <template v-if="alaExport">
        <button type="button" class="mk-btn" :disabled="!!exporting" title="Gastos do Marketing no mês em PDF" data-testid="export-ala-pdf" @click="exportAla('pdf')">
          <FileText :size="15" aria-hidden="true" /> {{ exporting === 'pdf' ? 'Gerando...' : 'PDF' }}
        </button>
        <button type="button" class="mk-btn" :disabled="!!exporting" title="Todas as notas do Marketing no mês num zip" data-testid="export-ala-zip" @click="exportAla('zip')">
          <FileArchive :size="15" aria-hidden="true" /> {{ exporting === 'zip' ? 'Gerando...' : 'Notas (.zip)' }}
        </button>
      </template>
      <button v-if="canCreate" type="button" class="mk-btn mk-btn--primary" data-testid="new-entry" @click="openNew">
        <Plus :size="15" aria-hidden="true" /> Novo lançamento
      </button>
    </template>
    <template #filters>
      <!-- Celular (C1): empresa (select) e mês dividem uma linha. Computador: chips e mês, como sempre. -->
      <div class="fen-line" :class="{ 'is-phone': isPhone }">
        <CompanySelect v-if="isPhone" :companies="book" :selected="scope.selected.value" @all="scope.setAll" @only="scope.only" />
        <CompanyChips v-else :companies="book" :selected="scope.selected.value" @all="scope.setAll" @toggle="scope.toggle" />
        <PeriodNav
          :label="isPhone ? periodShort : periodLabel"
          :current="isDefault && wholeMonth"
          @prev="shiftPeriod(-1)"
          @next="shiftPeriod(1)"
          @today="pickMonth(thisMonth)"
        >
          <!-- C2: "Outro período" mora no menu do mês (o rótulo do mês abre o menu). -->
          <template #menu="{ close }">
            <div class="fm-pmenu">
              <button type="button" class="fm-pmenu__item" :aria-pressed="wholeMonth && month === thisMonth" @click="pickMonth(thisMonth); close()">
                Este mês <span class="fm-pmenu__hint">{{ monthTitle(thisMonth) }}</span>
              </button>
              <button type="button" class="fm-pmenu__item" :aria-pressed="wholeMonth && month === lastMonth" @click="pickMonth(lastMonth); close()">
                Mês passado <span class="fm-pmenu__hint">{{ monthTitle(lastMonth) }}</span>
              </button>
              <div class="fm-pmenu__sep" role="separator" />
              <div class="fm-pmenu__range" role="group" aria-label="Período personalizado">
                <span class="fm-pmenu__title">Outro período</span>
                <div class="fm-pmenu__dates">
                  <DateField :model-value="customRange?.from ?? ''" class="mk-input" aria-label="De" @change="setRangeFrom" />
                  <span class="fm-sub">a</span>
                  <DateField :model-value="customRange?.to ?? ''" class="mk-input" aria-label="Até" @change="setRangeTo" />
                </div>
              </div>
              <button v-if="customRange" type="button" class="fm-pmenu__item" @click="clearRange(); close()">
                Voltar para o mês <span class="fm-pmenu__hint">{{ monthTitle(month) }}</span>
              </button>
            </div>
          </template>
        </PeriodNav>
      </div>
    </template>

    <!-- Filtros: busca sempre à vista; o resto na linha (computador) ou na folha "Filtros" (celular). -->
    <div class="fen-filters" :class="{ 'is-phone': isPhone }" role="search">
      <label class="fen-search">
        <Search :size="15" aria-hidden="true" />
        <input v-model="search" class="mk-input" type="search" placeholder="Buscar descrição, fornecedor, documento" aria-label="Buscar lançamento" />
      </label>
      <button
        v-if="isPhone"
        type="button"
        class="mk-btn fen-filters-btn"
        :class="{ 'is-on': filterCount > 0 }"
        aria-haspopup="dialog"
        :aria-expanded="filtersOpen"
        :aria-label="filterCount ? `Filtros, ${plural(filterCount, 'ligado', 'ligados')}` : 'Filtros'"
        data-testid="filters-open"
        @click="filtersOpen = true"
      >
        <SlidersHorizontal :size="15" aria-hidden="true" /> Filtros
        <span v-if="filterCount" class="fen-count" aria-hidden="true">{{ filterCount }}</span>
      </button>
      <template v-else>
        <EntriesFilterControls layout="row" v-bind="filterProps" @patch="patch" />
        <button v-if="hasFilter" type="button" class="mk-btn mk-btn--ghost" @click="clearFilters">Limpar filtros</button>
      </template>
    </div>

    <!-- Folha "Filtros" do celular (C1): muda na hora, a lista atrás já acompanha. -->
    <BottomSheet v-if="isPhone" v-model:open="filtersOpen" label="Filtros">
      <template #header><h2 class="fen-sheet-title">Filtros</h2></template>
      <div class="fen-sheet" data-testid="filters-sheet">
        <EntriesFilterControls layout="sheet" v-bind="filterProps" @patch="patch" />
      </div>
      <template #footer>
        <button v-if="hasFilter" type="button" class="mk-btn mk-btn--ghost" @click="clearFilters">Limpar filtros</button>
        <button type="button" class="mk-btn mk-btn--primary" @click="filtersOpen = false">
          {{ list.isFetching.value ? 'Atualizando...' : `Ver ${plural(total, 'lançamento', 'lançamentos')}` }}
        </button>
      </template>
    </BottomSheet>

    <!-- Filtros que vieram da ala (link de campanha, aviso, área antiga) -->
    <ul v-if="marketingChips.length" class="fen-chips" aria-label="Filtros do Marketing" data-testid="marketing-filter-chips">
      <li v-for="c in marketingChips" :key="c.key">
        <span class="fm-origin"><Megaphone :size="12" aria-hidden="true" /><span class="fm-origin__text">{{ c.label }}</span></span>
        <button type="button" class="mk-icon-btn fen-chip-x" :aria-label="`Tirar o filtro ${c.label}`" @click="patch({ [c.key]: null, pagina: null })">
          <X :size="13" aria-hidden="true" />
        </button>
      </li>
    </ul>

    <!-- Lançamento rápido (no celular o caminho é o "Novo lançamento": a linha de planilha não cabe) -->
    <EntryQuickLine
      v-if="canCreate && !isPhone"
      :book="book"
      :company-ids="scope.companyIds.value"
      :preferred-company-id="scope.selected.value.length === 1 ? (scope.selected.value[0] ?? null) : null"
      :marketing="inMarketing"
      :group-id="mf.marketingGroupId"
      :campaign-id="mf.campaignId"
      :activation-id="mf.activationId"
      :kind="kind"
      :category="q('categoria') || null"
      :default-date="defaultDate"
      :filter="filter"
      @full="openNew"
    />

    <!-- Lote -->
    <div v-if="selected.size" class="fm-bulk" role="region" aria-label="Ações em lote" data-testid="entries-bulk">
      <strong>{{ plural(selected.size, 'lançamento selecionado', 'lançamentos selecionados') }}</strong>
      <button type="button" class="mk-btn" :disabled="!canPaySel || !!bulkBusy" @click="payOpen = true">
        <Banknote :size="14" aria-hidden="true" /> Marcar pago
      </button>
      <button type="button" class="mk-btn mk-btn--danger" :disabled="!canTrashSel || !!bulkBusy" @click="bulkTrash">
        <Trash2 :size="14" aria-hidden="true" /> Mandar para a lixeira
      </button>
      <span class="fm-spacer" />
      <button type="button" class="mk-btn mk-btn--ghost" @click="selected = new Set()"><X :size="14" aria-hidden="true" /> Limpar seleção</button>
    </div>

    <!-- Lista -->
    <div v-if="refreshing" class="fm-refresh" role="progressbar" aria-label="Atualizando a lista" />
    <div v-if="list.isLoading.value" class="fen-loading" aria-busy="true">
      <Skeleton type="row" />
      <Skeleton type="row" />
      <Skeleton type="row" />
      <Skeleton type="row" />
    </div>
    <LoadError
      v-else-if="list.isError.value && !list.data.value"
      :error="list.error.value"
      fallback="Não foi possível carregar os lançamentos."
      :busy="list.isFetching.value"
      @retry="list.refetch()"
    />
    <EmptyState
      v-else-if="!items.length"
      :icon="hasFilter ? Search : Receipt"
      :title="hasFilter ? 'Nada com esses filtros' : `Nenhum lançamento em ${periodLabel.toLowerCase()}`"
      :description="emptyDescription"
    >
      <template v-if="hasFilter" #action>
        <button type="button" class="mk-btn" @click="clearFilters">Limpar filtros</button>
      </template>
      <template v-else-if="canCreate" #action>
        <button type="button" class="mk-btn mk-btn--primary" @click="openNew"><Plus :size="15" aria-hidden="true" /> Novo lançamento</button>
      </template>
    </EmptyState>

    <!-- Celular: lista -->
    <ul v-else-if="compact" class="fm-cards" data-testid="entries-cards">
      <li
        v-for="e in items"
        :key="e.id"
        class="fen-card-li"
        :class="{ 'is-drop': dropRow === e.id, 'is-pending': isPendingEntry(e) }"
        @dragenter="rowDragOver($event, e)"
        @dragover="rowDragOver($event, e)"
        @dragleave="rowDragLeave($event, e)"
        @drop="rowDrop($event, e)"
      >
        <button
          type="button"
          class="fm-card"
          :data-entry="e.id"
          :data-pending="isPendingEntry(e) ? '' : undefined"
          :aria-busy="isPendingEntry(e) || undefined"
          @click="openEntry(e)"
        >
          <span class="fm-card__line">
            <span class="fm-card__title">{{ e.description }}</span>
            <span class="fm-amount" :class="e.kind === 'INCOME' ? 'is-in' : 'is-out'">
              <component :is="e.kind === 'INCOME' ? ArrowUpRight : ArrowDownRight" :size="13" aria-hidden="true" />
              {{ signedCents(e.kind, e.amountCents) }}
            </span>
          </span>
          <span class="fm-card__meta">
            <span>{{ dayBr(e.date) }}</span>
            <span>{{ e.category }}</span>
            <span v-if="scope.multi.value && e.companyName">{{ e.companyName }}</span>
            <span :class="lateClass(e) || (e.status === 'PLANNED' ? 'fin-muted' : '')">
              {{ entryStatusLabel(e.kind, e.status) }}<template v-if="e.status === 'PLANNED' && e.dueDate"> até {{ dayBr(e.dueDate) }}</template>
            </span>
            <span v-if="uploadPct.has(e.id)" class="mk-num" role="status">Enviando {{ uploadPct.get(e.id) }}%</span>
            <span v-else-if="fileCount(e)"><Paperclip :size="11" aria-hidden="true" /> {{ fileCount(e) }}</span>
            <span v-if="e.marketing?.missingInvoice" class="fen-missing-note">sem nota</span>
            <span v-if="e.marketing" class="fm-origin" :title="originTitle(e)" data-origin="marketing">
              <Megaphone :size="11" aria-hidden="true" /><span class="fm-origin__text">{{ originLabel(e) }}</span>
            </span>
            <span v-if="e.marketing?.fromMeta" class="fm-origin" title="Veio dos anúncios da Meta" data-origin="meta">Meta</span>
          </span>
        </button>
        <!-- Anexar nota: sempre à vista no celular (não há arrastar) -->
        <button
          v-if="invoiceRoute(e)"
          type="button"
          class="mk-icon-btn fen-card-attach"
          :aria-label="`Anexar nota em ${e.description}`"
          title="Anexar nota"
          data-testid="row-attach"
          @click="pickInvoice(e)"
        >
          <Upload :size="16" aria-hidden="true" />
        </button>
      </li>
      <li class="fm-card__total" data-testid="entries-sums">
        <span>{{ plural(total, 'lançamento', 'lançamentos') }}</span>
        <span v-if="!marketingOnly" class="mk-num">Entrou {{ formatCents(sums?.income) }}</span>
        <span class="mk-num">{{ marketingOnly ? 'Pago' : 'Saiu' }} {{ formatCents(sums?.expense) }}</span>
        <span class="mk-num fin-muted">A pagar {{ formatCents(sums?.plannedExpense) }}</span>
      </li>
    </ul>

    <!-- Desktop: tabela -->
    <template v-else>
      <div class="fm-table-wrap" data-testid="entries-table-wrap">
        <table class="mk-table fin-table fm-table fen-table">
          <thead>
            <tr>
              <th class="fm-col-check">
                <input
                  v-if="selectable.length"
                  type="checkbox"
                  class="fm-check"
                  :checked="allChecked"
                  :indeterminate="someChecked"
                  aria-label="Selecionar todos"
                  @change="toggleAll"
                />
              </th>
              <th :aria-sort="ariaSort('date')">
                <button type="button" class="fen-sort" @click="toggleSort('date')">
                  Data
                  <ArrowUp v-if="sortDir('date') === 'asc'" :size="12" aria-hidden="true" />
                  <ArrowDown v-else-if="sortDir('date') === 'desc'" :size="12" aria-hidden="true" />
                </button>
              </th>
              <th>Descrição</th>
              <th>Categoria</th>
              <th v-if="showCostCenter">Centro de custo</th>
              <th v-if="scope.multi.value">Empresa</th>
              <th :aria-sort="ariaSort('dueDate')">
                <button type="button" class="fen-sort" @click="toggleSort('dueDate')">
                  Vencimento <ArrowUp v-if="sortDir('dueDate') === 'asc'" :size="12" aria-hidden="true" />
                </button>
              </th>
              <th>Situação</th>
              <th class="fen-col-files" :class="{ 'fen-col-files--wide': anyAttachable }"><span class="fen-sr">Anexos</span><Paperclip :size="12" aria-hidden="true" /></th>
              <th class="mk-num" :aria-sort="ariaSort('amount')">
                <button type="button" class="fen-sort fen-sort--right" @click="toggleSort('amount')">
                  Valor
                  <ArrowUp v-if="sortDir('amount') === 'asc'" :size="12" aria-hidden="true" />
                  <ArrowDown v-else-if="sortDir('amount') === 'desc'" :size="12" aria-hidden="true" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="e in items"
              :key="e.id"
              :class="{
                'is-selected': selected.has(e.id),
                'is-planned': e.status === 'PLANNED',
                'is-drop': dropRow === e.id,
                'is-pending': isPendingEntry(e),
              }"
              tabindex="0"
              :aria-label="`${e.description}, ${signedCents(e.kind, e.amountCents)}`"
              :aria-busy="isPendingEntry(e) || undefined"
              :data-entry="e.id"
              :data-origin="e.marketing ? 'marketing' : e.fiscalNoteId ? 'notas' : 'manual'"
              :data-pending="isPendingEntry(e) ? '' : undefined"
              @click="openEntry(e)"
              @keydown.enter.self="openEntry(e)"
              @dragenter="rowDragOver($event, e)"
              @dragover="rowDragOver($event, e)"
              @dragleave="rowDragLeave($event, e)"
              @drop="rowDrop($event, e)"
            >
              <td class="fm-col-check" @click.stop>
                <input
                  v-if="canSelect(e)"
                  type="checkbox"
                  class="fm-check"
                  :checked="selected.has(e.id)"
                  :aria-label="`Selecionar ${e.description}`"
                  @change="toggle(e.id)"
                />
              </td>
              <td class="mk-num fen-left">{{ dayBr(e.date) }}</td>
              <td class="fen-desc">
                <span class="fen-desc__title">
                  <Repeat v-if="e.recurringId" :size="12" class="fin-muted fen-desc__icon" aria-label="Recorrente" />
                  <span class="fen-desc__text">{{ e.description }}</span>
                  <span v-if="e.marketing" class="fm-origin" :title="originTitle(e)" data-origin="marketing">
                    <Megaphone :size="11" aria-hidden="true" /><span class="fm-origin__text">{{ originLabel(e) }}</span>
                  </span>
                  <span v-if="e.marketing?.fromMeta" class="fm-origin" title="Veio dos anúncios da Meta: valor e data seguem a Meta" data-origin="meta">Meta</span>
                </span>
                <span v-if="e.counterparty || e.documentNumber || e.fiscalNote || e.marketing?.missingInvoice" class="fin-sub">
                  <template v-if="e.fiscalNote">Nota de {{ e.fiscalNote.userName }}</template>
                  <template v-if="e.fiscalNote && (e.counterparty || e.documentNumber)"> · </template>
                  {{ [e.counterparty, e.documentNumber].filter(Boolean).join(' · ') }}
                  <span v-if="e.marketing?.missingInvoice" class="fen-missing-note">
                    <template v-if="e.counterparty || e.documentNumber"> · </template>sem nota
                  </span>
                </span>
              </td>
              <td class="fen-cat" :title="e.category">{{ e.category }}</td>
              <td v-if="showCostCenter" class="fen-cat">{{ e.costCenter || '' }}</td>
              <td v-if="scope.multi.value" class="fen-cat">{{ e.companyName }}</td>
              <td class="mk-num fen-left" :class="lateClass(e)">{{ e.dueDate ? dayBr(e.dueDate) : '' }}</td>
              <td>
                <span class="mk-chip" :class="{ 'fen-chip-late': !!lateClass(e) }">{{ entryStatusLabel(e.kind, e.status) }}</span>
              </td>
              <td class="fen-col-files" :class="{ 'fen-col-files--wide': anyAttachable }">
                <span v-if="dropRow === e.id" class="fen-drop-hint">Solte aqui</span>
                <span v-else-if="uploadPct.has(e.id)" class="fen-sending mk-num" role="status" :title="`Enviando a nota de ${e.description}`">
                  {{ uploadPct.get(e.id) }}%
                </span>
                <span v-else class="fen-files">
                  <span v-if="fileCount(e)" class="fin-muted">{{ fileCount(e) }}</span>
                  <button
                    v-if="invoiceRoute(e)"
                    type="button"
                    class="mk-icon-btn fen-attach"
                    :aria-label="`Anexar nota em ${e.description}`"
                    title="Anexar nota (ou solte o arquivo na linha)"
                    data-testid="row-attach"
                    @click.stop="pickInvoice(e)"
                  >
                    <Upload :size="14" aria-hidden="true" />
                  </button>
                </span>
              </td>
              <td class="mk-num">
                <span class="fm-amount" :class="e.kind === 'INCOME' ? 'is-in' : 'is-out'">
                  <component :is="e.kind === 'INCOME' ? ArrowUpRight : ArrowDownRight" :size="13" aria-hidden="true" />
                  {{ signedCents(e.kind, e.amountCents) }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <!-- Totais do filtro (todas as páginas), do mesmo livro: nada somado duas vezes -->
      <dl class="fen-sums" data-testid="entries-sums">
        <template v-if="marketingOnly">
          <div><dt>Pago</dt><dd class="mk-num">{{ formatCents(sums?.expense) }}</dd></div>
          <div><dt>A pagar</dt><dd class="mk-num fin-muted">{{ formatCents(sums?.plannedExpense) }}</dd></div>
          <div><dt>Total</dt><dd class="mk-num">{{ formatCents((sums?.expense ?? 0) + (sums?.plannedExpense ?? 0)) }}</dd></div>
        </template>
        <template v-else>
          <div><dt>Entrou</dt><dd class="mk-num">{{ formatCents(sums?.income) }}</dd></div>
          <div><dt>Saiu</dt><dd class="mk-num">{{ formatCents(sums?.expense) }}</dd></div>
          <div><dt>Saldo</dt><dd class="mk-num" :class="{ 'fin-neg': balance < 0 }">{{ formatCents(balance) }}</dd></div>
          <div><dt>A receber</dt><dd class="mk-num fin-muted">{{ formatCents(sums?.plannedIncome) }}</dd></div>
          <div><dt>A pagar</dt><dd class="mk-num fin-muted">{{ formatCents(sums?.plannedExpense) }}</dd></div>
        </template>
      </dl>
      <p v-if="anyAttachable" class="fm-sub fen-drop-tip">Solte a nota fiscal ou o comprovante em cima da linha para anexar (PDF, XML, JPG ou PNG).</p>
    </template>

    <div v-if="items.length && lastPage > 1" class="fm-pager" role="navigation" aria-label="Páginas">
      <span>{{ rangeText }}</span>
      <button type="button" class="mk-btn" :disabled="page <= 1" @click="patch({ pagina: page - 1 > 1 ? String(page - 1) : null })">Anterior</button>
      <button type="button" class="mk-btn" :disabled="page >= lastPage" @click="patch({ pagina: String(page + 1) })">Próxima</button>
    </div>

    <EntryDialog
      v-model="dialogOpen"
      :entry="current"
      :companies="creatable"
      :book="book"
      :can-edit="current ? rowCanEdit(current) : canCreate"
      :can-delete="current ? rowCanDelete(current) : false"
      :default-company-id="scope.selected.value.length === 1 ? scope.selected.value[0] : null"
      :default-date="defaultDate"
      :default-marketing="inMarketing"
      :default-group-id="mf.marketingGroupId"
    />
    <TrashDialog v-model="trashListOpen" :company-ids="trashIds" :multi="trashIds.length > 1" />
    <PayDialog
      v-model="payOpen"
      title="Marcar como pago"
      :message="`Os lançamentos a pagar ou a receber da seleção ficam pagos nesta data.`"
      confirm-label="Marcar pago"
      :loading="bulkBusy === 'pay'"
      :error="payError"
      @confirm="bulkPay"
    />
    <!-- "Anexar nota" da linha: o seletor de arquivo (o tipo aceito muda pelo caminho da nota) -->
    <input ref="invoiceInput" type="file" class="fen-hidden" multiple tabindex="-1" aria-hidden="true" data-testid="row-attach-input" @change="onInvoicePicked" />
    <!-- Bandeja "Envios": as notas da ala sobem pela fila dela, como na ala. O fim da
         página reserva a altura dela (`--mkt-tray-space`): a paginação fica à vista. -->
    <template v-if="alaReady">
      <div class="fen-tray-space" aria-hidden="true" />
      <UploadTray />
    </template>
  </FinancePage>
</template>

<style scoped>
.fen-filters {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.fen-search {
  position: relative;
  display: flex;
  align-items: center;
  flex: 1 1 240px;
  max-width: 340px;
  color: var(--text-3);
}

.fen-search svg {
  position: absolute;
  left: 9px;
  pointer-events: none;
}

.fen-search .mk-input {
  width: 100%;
  padding-left: 30px;
}

/* Empresa e mês: no computador cada um é item da linha de filtros do topo. */
.fen-line {
  display: contents;
}

/* Celular (C1): empresa (select) e mês numa linha só, o mês com a largura dele. */
.fen-line.is-phone {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  width: 100%;
}

.fen-line.is-phone :deep(.fm-period) {
  width: auto;
}

.fen-line.is-phone :deep(.fm-period__label) {
  flex: 0 1 auto;
  min-width: 84px;
}

/* Título do celular: "+" e "⋯" com alvo de 44 px. */
.fen-add {
  width: 44px;
  min-height: 44px;
  padding: 0;
}

.fen-more {
  width: 44px;
  height: 44px;
}

/* Celular: busca e "Filtros" numa linha só. */
.fen-filters.is-phone {
  flex-wrap: nowrap;
}

.fen-filters.is-phone .fen-search {
  flex: 1 1 auto;
  max-width: none;
  min-width: 0;
}

.fen-filters-btn {
  flex-shrink: 0;
}

.fen-filters-btn.is-on {
  border-color: var(--accent);
  color: var(--accent-ink);
}

.fen-count {
  display: inline-grid;
  place-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.fen-sheet-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.fen-sheet {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 4px;
}

.fen-scope {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.fen-scope svg {
  color: var(--tag-orange, var(--text-3));
}

.fen-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fen-chips li {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
}

.fen-chip-x {
  width: 24px;
  height: 24px;
}

.fen-loading {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fen-table td {
  vertical-align: middle;
}

.fen-left {
  text-align: left;
}

.fen-desc {
  max-width: 460px;
}

.fen-desc__title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-weight: 600;
  white-space: nowrap;
}

.fen-desc__icon {
  flex-shrink: 0;
}

.fen-desc__text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fen-missing-note {
  color: var(--warn);
  font-weight: 600;
}

.fen-cat {
  max-width: 180px;
  overflow: hidden;
  color: var(--text-2);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fen-col-files {
  width: 34px;
  text-align: center;
}

.fen-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.fen-sort {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.fen-sort--right {
  justify-content: flex-end;
  width: 100%;
}

.fen-sort:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.fen-chip-late {
  background: color-mix(in srgb, var(--err) 12%, transparent);
  color: var(--due-late);
}

tr.is-planned .fm-amount {
  color: var(--text-2);
}

.fen-sums {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 4px 24px;
  margin: 0;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.fen-sums > div {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.fen-sums dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.fen-sums dd {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
}

/* ── Nota na linha (soltar o arquivo ou "Anexar nota") ── */
.fen-hidden {
  display: none;
}

.fen-col-files--wide {
  width: 72px;
}

.fen-files {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
}

/* No computador o botão aparece com o mouse ou o foco na linha; sem mouse, sempre. */
.fen-table .fen-attach {
  width: 26px;
  height: 26px;
  opacity: 0;
  transition:
    opacity var(--motion-fast) var(--motion-ease),
    transform var(--motion-fast) var(--motion-ease);
}

.fen-table tbody tr:hover .fen-attach,
.fen-table tbody tr:focus-within .fen-attach {
  opacity: 1;
}

@media (hover: none) {
  .fen-table .fen-attach {
    opacity: 1;
  }
}

.fen-drop-hint {
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.fen-sending {
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

/* A linha com o arquivo em cima: o mesmo realce da área de soltar do diálogo. */
.fen-table tbody tr.is-drop,
.fen-card-li.is-drop {
  background: var(--accent-soft);
  outline: 2px dashed var(--accent);
  outline-offset: -2px;
}

/* Linha do lançamento rápido que ainda não voltou do servidor. */
.fen-table tbody tr.is-pending,
.fen-card-li.is-pending {
  opacity: 0.6;
  cursor: progress;
}

.fen-drop-tip {
  margin: 0;
}

.fen-tray-space {
  flex-shrink: 0;
  height: var(--mkt-tray-space, 0px);
  margin-top: -14px;
}

.fen-card-li {
  display: flex;
  align-items: center;
  min-width: 0;
}

.fen-card-li > .fm-card {
  flex: 1;
  min-width: 0;
}

.fen-card-attach {
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  margin-right: 4px;
}

@media (max-width: 640px) {
  .fen-chip-x {
    width: 44px;
    height: 44px;
  }

  .fm-pager {
    justify-content: space-between;
  }
}
</style>
