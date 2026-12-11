<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  AlertTriangle,
  ArrowDown,
  CalendarRange,
  ArrowDownRight,
  ArrowUp,
  ArrowUpRight,
  Banknote,
  FileSpreadsheet,
  Paperclip,
  Plus,
  Receipt,
  Repeat,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { useToast } from '@/composables/useToast'
import { isRefreshingList, useDelayedFlag, useOptimisticMutation } from '@/composables/ux'
import { getApiErrorMessage } from '@/service/api'
import { blobErrorMessage, bulkEntries, DEFAULT_SETTINGS, downloadEntriesXlsx, restoreEntry } from '@/service/finance/finance-service'
import type { EntriesPage, EntryFilter, EntryKind, EntrySort, EntryStatus, FinanceEntry } from '@/service/finance/finance-types'
import { asText, selectItems } from '../../marketing/select-items'
import CompanyChips from '../components/CompanyChips.vue'
import EntryDialog from '../components/EntryDialog.vue'
import FinancePage from '../components/FinancePage.vue'
import FinanceTabs from '../components/FinanceTabs.vue'
import LoadError from '../components/LoadError.vue'
import PayDialog from '../components/PayDialog.vue'
import PeriodNav from '../components/PeriodNav.vue'
import TrashDialog from '../components/TrashDialog.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { financeKeys, useEntries, useFinanceInvalidate, useSettings } from '../composables/useFinanceQueries'
import { useCompanyScope, useMonthParam, useQueryPatch } from '../composables/useFinanceScope'
import {
  ENTRIES_PAGE_SIZE,
  entriesCustomRange,
  entriesFilterFrom,
  entriesKind,
  entriesPage,
  entriesSort,
  entriesStatus,
} from '../entries-filter'
import { restoreOutcome, splitTrashable, trashKeptNote, trashMessage, withoutEntries } from '../entries-trash'
import {
  dayBr,
  entryStatusLabel,
  formatCents,
  monthBounds,
  monthTitle,
  plural,
  signedCents,
  todayYmd,
} from '../finance-labels'
import { LEDGER_TABS } from '../finance-tabs'

/**
 * Lançamentos (`/financeiro/lancamentos`, spec central/02, tela 2). É a aba
 * "Lançamentos" da tela; a aba "Recorrentes" (`?aba=recorrentes`) é a
 * `FinanceRecurringView`, e quem escolhe entre as duas é a `FinanceLedgerView`
 * (spec central/14, T1.1). Cada aba desenha o próprio `FinancePage` e põe a
 * faixa `FinanceTabs` no slot `tabs`. Filtros na URL (`empresas`, `mes` ou `de`/`ate`, `tipo`, `situacao`, `categoria`,
 * `centro`, `q`, `vencidos`, `ordem`, `pagina`), seleção em lote, totais do
 * filtro, diálogo de criar e editar com anexos, lixeira e Excel.
 */
const route = useRoute()
const patch = useQueryPatch()
const toast = useToast()
const isPhone = usePhoneViewport()
/** Abaixo de 900 px (celular e tablet) a tabela vira lista de cartões: a coluna do valor nunca some na rolagem. */
const compact = useCompactViewport()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()

const scope = useCompanyScope(() => fin.me.value.companies)
const { month, isDefault, shift } = useMonthParam()
const q = (key: string) => (typeof route.query[key] === 'string' ? (route.query[key] as string) : '')

const roleOf = (companyId: string) => fin.me.value.companies.find((c) => c.companyId === companyId)?.role ?? null
const managerCompanies = computed(() =>
  fin.me.value.companies.filter((c) => c.role === 'MANAGER' && scope.companyIds.value.includes(c.companyId)),
)
const canCreate = computed(() => managerCompanies.value.length > 0)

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
function shiftPeriod(n: number) {
  if (customRange.value || overdueOnly.value) void patch({ de: null, ate: null, vencidos: null, pagina: null })
  shift(n)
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
const PAGE_SIZE = ENTRIES_PAGE_SIZE

// Mesma função do pré-carregamento da rota (finance-prefetch.ts): a chave sai igual.
const filter = computed<EntryFilter>(() => entriesFilterFrom(route.query, scope.companyIds.value))
const hasFilter = computed(
  () => !!(kind.value || status.value || q('categoria') || q('centro') || q('q') || overdueOnly.value || customRange.value),
)
function clearFilters() {
  search.value = ''
  rangeOpen.value = false
  void patch({ tipo: null, situacao: null, categoria: null, centro: null, q: null, vencidos: null, de: null, ate: null, pagina: null })
}
const selectFilterCount = computed(() => [status.value, q('categoria'), q('centro'), customRange.value].filter(Boolean).length)
const filtersOpen = ref(selectFilterCount.value > 0)
/** De/até à mão fica atrás de "Outro período" (abre sozinho com um período na URL). */
const rangeOpen = ref(!!customRange.value)
watch(customRange, (r) => {
  if (r) rangeOpen.value = true
})

const list = useEntries(filter, () => fin.access.value.ledger)
/** Lista do filtro anterior na tela enquanto a nova chega: só o fio discreto no topo, nada pisca. */
const refreshing = useDelayedFlag(isRefreshingList(list), { delay: 150, minDuration: 300 })
const items = computed(() => list.data.value?.items ?? [])
const total = computed(() => list.data.value?.total ?? 0)
const sums = computed(() => list.data.value?.sums)

// Categorias e centros de custo das empresas na tela (configuração de uma delas, mais o que aparece na lista).
const firstCompany = computed(() => scope.companyIds.value[0] ?? '')
const settings = useSettings(firstCompany, () => fin.access.value.ledger && !!firstCompany.value)
const categoryOptions = computed(() => {
  const s = settings.data.value ?? DEFAULT_SETTINGS
  const base = kind.value === 'INCOME' ? s.incomeCategories : kind.value === 'EXPENSE' ? s.expenseCategories : [...s.expenseCategories, ...s.incomeCategories]
  const set = new Set([...base, ...items.value.map((e) => e.category)])
  if (q('categoria')) set.add(q('categoria'))
  return [...set]
})
const costCenterOptions = computed(() => {
  const set = new Set([...(settings.data.value?.costCenters ?? []), ...items.value.map((e) => e.costCenter).filter((x): x is string => !!x)])
  if (q('centro')) set.add(q('centro'))
  return [...set]
})
const showCostCenter = computed(() => costCenterOptions.value.length > 0)
const categoryItems = computed(() => selectItems(categoryOptions.value, (c) => c, (c) => c, 'Todas as categorias'))
const costCenterItems = computed(() => selectItems(costCenterOptions.value, (c) => c, (c) => c, 'Todos os centros'))
const statusItems = [
  { label: 'Pago e a pagar', value: '' },
  { label: 'Só pagos ou recebidos', value: 'PAID' },
  { label: 'Só a pagar ou a receber', value: 'PLANNED' },
]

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

// ── Seleção e lote ──
const selected = ref<Set<string>>(new Set())
watch(filter, () => (selected.value = new Set()), { deep: true })
const selectable = computed(() => items.value.filter((e) => roleOf(e.companyId) === 'MANAGER'))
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
const canPaySel = computed(() => selectedEntries.value.some((e) => e.status === 'PLANNED'))
const canTrashSel = computed(() => selectedEntries.value.some((e) => !e.fiscalNoteId))
const bulkBusy = ref<string | null>(null)
const payOpen = ref(false)
const payError = ref('')

async function bulkPay(paidAt: string) {
  payError.value = ''
  bulkBusy.value = 'pay'
  try {
    const r = await bulkEntries([...selected.value], 'pay', paidAt)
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
 * API, repetida em `splitTrashable`). Pagar em lote segue com confirmação.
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
  if (!trash.length) return
  selected.value = new Set()
  const ids = trash.map((e) => e.id)
  const sent = trashMutation.mutateAsync({ ids, kept: kept.length }).catch(() => undefined)
  inFlight.set(ids, sent)
  void sent.finally(() => setTimeout(() => inFlight.delete(ids), 10_000))
  const note = trashKeptNote(kept.length)
  if (note) toast.info(note)
}

// ── Diálogo ──
const dialogOpen = ref(false)
const pinned = ref<FinanceEntry | null>(null)
const current = computed(() => (pinned.value ? (items.value.find((e) => e.id === pinned.value!.id) ?? pinned.value) : null))
function openEntry(e: FinanceEntry) {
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

// ── Excel ──
const exporting = ref(false)
async function exportXlsx() {
  if (exporting.value) return
  exporting.value = true
  try {
    const name = await downloadEntriesXlsx(scope.companyIds.value, period.value.from, period.value.to)
    toast.success(`${name} baixado.`)
  } catch (e) {
    toast.error(await blobErrorMessage(e, 'Não foi possível gerar o Excel.'))
  } finally {
    exporting.value = false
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
</script>

<template>
  <FinancePage title="Lançamentos" need="ledger">
    <!-- Abas da tela: Lançamentos | Recorrentes (a troca é a FinanceLedgerView). -->
    <template #tabs>
      <FinanceTabs :tabs="LEDGER_TABS" active="lancamentos" label="Lançamentos e recorrentes" />
    </template>
    <template #actions>
      <button type="button" class="mk-btn" data-testid="open-trash" @click="trashListOpen = true">
        <Trash2 :size="15" aria-hidden="true" /> Lixeira
      </button>
      <button type="button" class="mk-btn" :disabled="exporting || overdueOnly" :title="overdueOnly ? 'Escolha um período para exportar' : 'Lançamentos do período em Excel'" @click="exportXlsx">
        <FileSpreadsheet :size="15" aria-hidden="true" /> {{ exporting ? 'Gerando...' : 'Excel' }}
      </button>
      <button v-if="canCreate" type="button" class="mk-btn mk-btn--primary" data-testid="new-entry" @click="openNew">
        <Plus :size="15" aria-hidden="true" /> Novo lançamento
      </button>
    </template>
    <template #filters>
      <CompanyChips :companies="fin.me.value.companies" :selected="scope.selected.value" @all="scope.setAll" @toggle="scope.toggle" />
      <PeriodNav
        :label="periodLabel"
        :current="isDefault && !customRange && !overdueOnly"
        @prev="shiftPeriod(-1)"
        @next="shiftPeriod(1)"
        @today="patch({ mes: null, de: null, ate: null, vencidos: null, pagina: null })"
      />
    </template>

    <!-- Filtros -->
    <div class="fen-filters" role="search">
      <label class="fen-search">
        <Search :size="15" aria-hidden="true" />
        <input v-model="search" class="mk-input" type="search" placeholder="Buscar descrição, fornecedor, documento" aria-label="Buscar lançamento" />
      </label>
      <div class="fm-seg" role="group" aria-label="Tipo">
        <button type="button" :aria-pressed="!kind" @click="patch({ tipo: null, categoria: null, pagina: null })">Todos</button>
        <button type="button" :aria-pressed="kind === 'EXPENSE'" @click="patch({ tipo: 'EXPENSE', categoria: null, pagina: null })">Saídas</button>
        <button type="button" :aria-pressed="kind === 'INCOME'" @click="patch({ tipo: 'INCOME', categoria: null, pagina: null })">Entradas</button>
      </div>
      <button
        type="button"
        class="mk-btn fen-overdue"
        :class="{ 'is-on': overdueOnly }"
        :aria-pressed="overdueOnly"
        @click="patch({ vencidos: overdueOnly ? null : '1', pagina: null })"
      >
        <AlertTriangle :size="14" aria-hidden="true" /> Vencidos
      </button>
      <button v-if="isPhone" type="button" class="mk-btn" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">
        <SlidersHorizontal :size="15" aria-hidden="true" /> Filtros<template v-if="selectFilterCount"> ({{ selectFilterCount }})</template>
      </button>
      <template v-if="!isPhone || filtersOpen">
        <div class="fen-filter" data-filter="situacao">
          <AppSelect :model-value="status ?? ''" :items="statusItems" label="Situação" density="compact" @update:model-value="patch({ situacao: asText($event) || null, pagina: null })" />
        </div>
        <div class="fen-filter" data-filter="categoria">
          <AppSelect :model-value="q('categoria')" :items="categoryItems" label="Categoria" density="compact" @update:model-value="patch({ categoria: asText($event) || null, pagina: null })" />
        </div>
        <div v-if="showCostCenter" class="fen-filter" data-filter="centro">
          <AppSelect :model-value="q('centro')" :items="costCenterItems" label="Centro de custo" density="compact" @update:model-value="patch({ centro: asText($event) || null, pagina: null })" />
        </div>
        <button
          v-if="!rangeOpen"
          type="button"
          class="mk-btn mk-btn--ghost"
          :aria-expanded="rangeOpen"
          @click="rangeOpen = true"
        >
          <CalendarRange :size="14" aria-hidden="true" /> Outro período
        </button>
        <div v-else class="fen-range" role="group" aria-label="Período personalizado">
          <input :value="customRange?.from ?? ''" type="date" class="mk-input" aria-label="De" @change="patch({ de: ($event.target as HTMLInputElement).value || null, ate: q('ate') || ($event.target as HTMLInputElement).value || null, vencidos: null, pagina: null })" />
          <span class="fm-sub">a</span>
          <input :value="customRange?.to ?? ''" type="date" class="mk-input" aria-label="Até" @change="patch({ ate: ($event.target as HTMLInputElement).value || null, de: q('de') || ($event.target as HTMLInputElement).value || null, vencidos: null, pagina: null })" />
        </div>
      </template>
      <button v-if="hasFilter" type="button" class="mk-btn mk-btn--ghost" @click="clearFilters">Limpar filtros</button>
    </div>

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
      :description="hasFilter ? 'Tire um filtro ou troque o período.' : canCreate ? 'Lance a primeira entrada ou saída do mês.' : 'Quando quem cuida do financeiro lançar, aparece aqui.'"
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
      <li v-for="e in items" :key="e.id">
        <button type="button" class="fm-card" @click="openEntry(e)">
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
            <span v-if="e.files.length"><Paperclip :size="11" aria-hidden="true" /> {{ e.files.length }}</span>
          </span>
        </button>
      </li>
      <li class="fm-card__total" data-testid="entries-sums">
        <span>{{ plural(total, 'lançamento', 'lançamentos') }}</span>
        <span class="mk-num">Entrou {{ formatCents(sums?.income) }}</span>
        <span class="mk-num">Saiu {{ formatCents(sums?.expense) }}</span>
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
              <th class="fen-col-files"><span class="fen-sr">Anexos</span><Paperclip :size="12" aria-hidden="true" /></th>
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
              :class="{ 'is-selected': selected.has(e.id), 'is-planned': e.status === 'PLANNED' }"
              tabindex="0"
              :aria-label="`${e.description}, ${signedCents(e.kind, e.amountCents)}`"
              :data-entry="e.id"
              @click="openEntry(e)"
              @keydown.enter.self="openEntry(e)"
            >
              <td class="fm-col-check" @click.stop>
                <input
                  v-if="roleOf(e.companyId) === 'MANAGER'"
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
                  <Repeat v-if="e.recurringId" :size="12" class="fin-muted" aria-label="Recorrente" />
                  {{ e.description }}
                </span>
                <span v-if="e.counterparty || e.documentNumber || e.fiscalNote" class="fin-sub">
                  <template v-if="e.fiscalNote">Nota de {{ e.fiscalNote.userName }}</template>
                  <template v-if="e.fiscalNote && (e.counterparty || e.documentNumber)"> · </template>
                  {{ [e.counterparty, e.documentNumber].filter(Boolean).join(' · ') }}
                </span>
              </td>
              <td class="fen-cat" :title="e.category">{{ e.category }}</td>
              <td v-if="showCostCenter" class="fen-cat">{{ e.costCenter || '' }}</td>
              <td v-if="scope.multi.value" class="fen-cat">{{ e.companyName }}</td>
              <td class="mk-num fen-left" :class="lateClass(e)">{{ e.dueDate ? dayBr(e.dueDate) : '' }}</td>
              <td>
                <span class="mk-chip" :class="{ 'fen-chip-late': !!lateClass(e) }">{{ entryStatusLabel(e.kind, e.status) }}</span>
              </td>
              <td class="fen-col-files fin-muted">{{ e.files.length || '' }}</td>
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
      <!-- Totais do filtro (todas as páginas) -->
      <dl class="fen-sums" data-testid="entries-sums">
        <div><dt>Entrou</dt><dd class="mk-num">{{ formatCents(sums?.income) }}</dd></div>
        <div><dt>Saiu</dt><dd class="mk-num">{{ formatCents(sums?.expense) }}</dd></div>
        <div><dt>Saldo</dt><dd class="mk-num" :class="{ 'fin-neg': balance < 0 }">{{ formatCents(balance) }}</dd></div>
        <div><dt>A receber</dt><dd class="mk-num fin-muted">{{ formatCents(sums?.plannedIncome) }}</dd></div>
        <div><dt>A pagar</dt><dd class="mk-num fin-muted">{{ formatCents(sums?.plannedExpense) }}</dd></div>
      </dl>
    </template>

    <div v-if="items.length && lastPage > 1" class="fm-pager" role="navigation" aria-label="Páginas">
      <span>{{ rangeText }}</span>
      <button type="button" class="mk-btn" :disabled="page <= 1" @click="patch({ pagina: page - 1 > 1 ? String(page - 1) : null })">Anterior</button>
      <button type="button" class="mk-btn" :disabled="page >= lastPage" @click="patch({ pagina: String(page + 1) })">Próxima</button>
    </div>

    <EntryDialog
      v-model="dialogOpen"
      :entry="current"
      :companies="managerCompanies.length ? managerCompanies : []"
      :can-edit="current ? roleOf(current.companyId) === 'MANAGER' : canCreate"
      :default-company-id="scope.selected.value.length === 1 ? scope.selected.value[0] : null"
      :default-date="defaultDate"
    />
    <TrashDialog v-model="trashListOpen" :company-ids="scope.companyIds.value" :multi="scope.multi.value" />
    <PayDialog
      v-model="payOpen"
      title="Marcar como pago"
      :message="`Os lançamentos a pagar ou a receber da seleção ficam pagos nesta data.`"
      confirm-label="Marcar pago"
      :loading="bulkBusy === 'pay'"
      :error="payError"
      @confirm="bulkPay"
    />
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
  padding-left: 30px;
}

.fen-filter {
  width: 190px;
}

.fen-range {
  display: flex;
  align-items: center;
  gap: 6px;
}

.fen-range .mk-input {
  width: 150px;
}

.fen-overdue.is-on {
  border-color: var(--err);
  color: var(--err);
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
  max-width: 420px;
}

.fen-desc__title {
  display: flex;
  align-items: center;
  gap: 5px;
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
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

@media (max-width: 640px) {
  .fen-search {
    max-width: none;
    flex-basis: 100%;
  }

  .fen-filters .fm-seg {
    flex: 1;
  }

  .fen-filters .fm-seg button {
    flex: 1;
    justify-content: center;
  }

  .fen-filter {
    width: 100%;
  }

  .fen-range {
    width: 100%;
  }

  .fen-range .mk-input {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .fen-filters > .mk-btn {
    flex: 1 1 auto;
  }

  .fm-pager {
    justify-content: space-between;
  }
}
</style>
