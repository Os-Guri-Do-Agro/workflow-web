<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { CalendarRange } from 'lucide-vue-next'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { blobErrorMessage, downloadEntriesHistoryXlsx } from '@/service/finance/finance-service'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import FinanceTabs from '../components/FinanceTabs.vue'
import LoadError from '../components/LoadError.vue'
import PeriodNav from '../components/PeriodNav.vue'
import XlsxExportButton, { type XlsxExportOption } from '../components/XlsxExportButton.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useYear } from '../composables/useFinanceQueries'
import { useCompanyScope, useYearParam } from '../composables/useFinanceScope'
import { centsPlain, currentYm, MONTH_SHORT } from '../finance-labels'
import { BUDGET_TABS } from '../finance-tabs'
import { ledgerCompanies } from '../ledger-scope'

/**
 * Ano (aba `?aba=ano` de `/financeiro/orcamento`; antes era `/financeiro/ano`,
 * que hoje redireciona; spec central/02, tela 5, e central/14, T1.2): matriz
 * meses x categorias com os totais de entradas, saídas e o saldo de cada mês.
 * Quem monta esta aba é a `FinanceBudgetTabsView`. Valores em R$ sem o
 * símbolo (cabe mais), números tabulares à direita; o mês abre os lançamentos.
 *
 * Livro único (spec central/14): o ano soma o mesmo livro, com o gasto da ala
 * dentro (uma vez só). As empresas são as com papel mais as marcas da ala:
 * quem só tem a ala vê o ano do Marketing das marcas dele.
 *
 * Exportar (spec central/17, D5): o "Excel" baixa a evolução do ano (mês a
 * mês, categorias e orçado x realizado; do ano corrente, até o mês atual) e o
 * menu traz "Todos os meses" (desde o primeiro lançamento).
 */
const fin = useFinanceMe()
const book = computed(() => ledgerCompanies(fin.me.value))
const scope = useCompanyScope(book)
const { year, isDefault, shift, setYear } = useYearParam()
const data = useYear(scope.companyIds, year, () => fin.access.value.book)
const y = computed(() => data.data.value ?? null)

const months = computed(() => Array.from({ length: 12 }, (_, i) => `${year.value}-${String(i + 1).padStart(2, '0')}`))
const thisMonth = currentYm()
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0)

const income = computed(() => (y.value?.rows ?? []).filter((r) => r.kind === 'INCOME').sort((a, b) => b.total - a.total))
const expense = computed(() => (y.value?.rows ?? []).filter((r) => r.kind === 'EXPENSE').sort((a, b) => b.total - a.total))
const totals = computed(() => {
  const t = y.value?.totals
  const z = Array(12).fill(0) as number[]
  return { income: t?.income ?? z, expense: t?.expense ?? z, balance: t?.balance ?? z }
})
const empty = computed(() => !!y.value && !income.value.length && !expense.value.length)

// ── Exportar: o ano da tela (o clique direto) ou todos os meses ──
const toast = useToast()
const exporting = ref<'year' | 'all' | null>(null)
/** Janeiro até dezembro; no ano corrente, até o mês atual. */
const yearRange = computed(() => {
  const last = `${year.value}-12`
  return { from: `${year.value}-01`, to: thisMonth.startsWith(String(year.value)) ? thisMonth : last }
})
const exportOptions = computed<XlsxExportOption[]>(() => [
  {
    key: 'year',
    label: 'Este ano',
    hint: `${MONTH_SHORT[0]} a ${MONTH_SHORT[Number(yearRange.value.to.slice(5, 7)) - 1]} de ${year.value}: mês a mês, categorias e orçado x realizado`,
    testid: 'year-export-year',
  },
  {
    key: 'all',
    label: 'Todos os meses',
    hint: 'Desde o primeiro lançamento, com a tendência de cada mês',
    icon: CalendarRange,
    testid: 'year-export-all',
  },
])
async function exportXlsx(kind: string) {
  if (exporting.value) return
  const which = kind === 'all' ? 'all' : 'year'
  exporting.value = which
  try {
    const name = await downloadEntriesHistoryXlsx(scope.companyIds.value, which === 'year' ? yearRange.value : {})
    toast.success(`${name} baixado.`)
  } catch (e) {
    toast.error(await blobErrorMessage(e, 'Não foi possível gerar a planilha.'))
  } finally {
    exporting.value = null
  }
}
/** Zero fica em branco, sem a parede de traços (spec central/15, C3, a mesma regra da aba Mês). */
const cell = (v: number) => (v ? centsPlain(v) : '')

/**
 * Tela estreita (celular, tablet): a grade abre com o mês corrente à vista,
 * não em janeiro (a primeira coluna fica presa à esquerda).
 */
const loaded = computed(() => !!y.value)
const wrap = ref<HTMLElement | null>(null)
watch(
  () => [wrap.value, year.value, loaded.value] as const,
  async ([el]) => {
    if (!el) return
    await nextTick()
    const now = el.querySelector<HTMLElement>('th.is-now')
    const first = el.querySelector<HTMLElement>('thead th')
    if (!now || el.scrollWidth <= el.clientWidth) return
    el.scrollLeft = Math.max(0, now.offsetLeft - (first?.offsetWidth ?? 0) - 8)
  },
  { flush: 'post' },
)
</script>

<template>
  <FinancePage title="Orçamento" need="book">
    <!-- Abas da tela: Mês | Ano (a troca é a FinanceBudgetTabsView). -->
    <template #actions>
      <XlsxExportButton
        :options="exportOptions"
        :busy="exporting"
        :disabled="!scope.companyIds.value.length"
        :title="`Evolução de ${year} em Excel, mês a mês`"
        main-testid="year-export"
        menu-testid="year-export-menu"
        @pick="exportXlsx"
      />
    </template>
    <template #tabs>
      <FinanceTabs :tabs="BUDGET_TABS" active="ano" label="Orçamento do mês e do ano" />
    </template>
    <template #filters>
      <CompanyChips :companies="book" :selected="scope.selected.value" @all="scope.setAll" @toggle="scope.toggle" />
      <PeriodNav
        :label="String(year)"
        prev-label="Ano anterior"
        next-label="Próximo ano"
        :current="isDefault"
        current-text="Este ano"
        group-label="Ano"
        @prev="shift(-1)"
        @next="shift(1)"
        @today="setYear(null)"
      />
    </template>

    <Skeleton v-if="data.isLoading.value" type="block" height="320px" />
    <LoadError
      v-else-if="data.isError.value && !y"
      :error="data.error.value"
      fallback="Não foi possível carregar o ano."
      :busy="data.isFetching.value"
      @retry="data.refetch()"
    />
    <EmptyState
      v-else-if="empty"
      :icon="CalendarRange"
      :title="`Nenhum lançamento em ${year}`"
      description="Quando houver entradas e saídas no ano, a matriz aparece aqui."
    />
    <template v-else-if="y">
      <p class="fm-sub fyv-hint">Valores em R$, pela data de competência. Clique no mês para ver os lançamentos.</p>
      <div ref="wrap" class="fm-table-wrap fyv-wrap" data-testid="year-table-wrap">
        <table class="mk-table fin-table fyv-table">
          <thead>
            <tr>
              <th class="fyv-first">Categoria</th>
              <th v-for="(m, i) in months" :key="m" class="mk-num" :class="{ 'is-now': m === thisMonth }">
                <RouterLink class="fyv-month" :to="{ name: 'finance-entries', query: { mes: m } }">{{ MONTH_SHORT[i] }}</RouterLink>
              </th>
              <th class="mk-num fyv-total">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr class="fyv-group"><th class="fyv-first" scope="rowgroup" :colspan="14">Entradas</th></tr>
            <tr v-for="r in income" :key="`in-${r.category}`">
              <th class="fyv-first" scope="row">{{ r.category }}</th>
              <td v-for="(v, i) in r.values" :key="i" class="mk-num" :class="{ 'fin-muted': !v }">{{ cell(v) }}</td>
              <td class="mk-num fyv-total">{{ cell(r.total) }}</td>
            </tr>
            <tr class="fyv-sub">
              <th class="fyv-first" scope="row">Total de entradas</th>
              <td v-for="(v, i) in totals.income" :key="i" class="mk-num">{{ cell(v) }}</td>
              <td class="mk-num fyv-total">{{ cell(sum(totals.income)) }}</td>
            </tr>

            <tr class="fyv-group"><th class="fyv-first" scope="rowgroup" :colspan="14">Saídas</th></tr>
            <tr v-for="r in expense" :key="`out-${r.category}`">
              <th class="fyv-first" scope="row">{{ r.category }}</th>
              <td v-for="(v, i) in r.values" :key="i" class="mk-num" :class="{ 'fin-muted': !v }">{{ cell(v) }}</td>
              <td class="mk-num fyv-total">{{ cell(r.total) }}</td>
            </tr>
            <tr class="fyv-sub">
              <th class="fyv-first" scope="row">Total de saídas</th>
              <td v-for="(v, i) in totals.expense" :key="i" class="mk-num">{{ cell(v) }}</td>
              <td class="mk-num fyv-total">{{ cell(sum(totals.expense)) }}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr class="fyv-balance">
              <th class="fyv-first" scope="row">Saldo</th>
              <td v-for="(v, i) in totals.balance" :key="i" class="mk-num" :class="{ 'fin-neg': v < 0 }">{{ cell(v) }}</td>
              <td class="mk-num fyv-total" :class="{ 'fin-neg': sum(totals.balance) < 0 }">{{ centsPlain(sum(totals.balance)) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </template>
  </FinancePage>
</template>

<style scoped>
.fyv-hint {
  margin: 0;
}

.fyv-table {
  font-size: 12.5px;
}

.fyv-table th,
.fyv-table td {
  padding: 5px 8px;
  white-space: nowrap;
}

.fyv-first {
  position: sticky;
  left: 0;
  z-index: 1;
  min-width: 170px;
  max-width: 220px;
  overflow: hidden;
  background: var(--surface);
  text-align: left;
  text-overflow: ellipsis;
  font-weight: 600;
}

thead .fyv-first {
  z-index: 3;
}

.fyv-month {
  color: inherit;
  text-decoration: none;
}

.fyv-month:hover {
  color: var(--accent-ink);
  text-decoration: underline;
}

.fyv-month:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

th.is-now {
  color: var(--text);
}

.fyv-total {
  font-weight: 700;
  border-left: 1px solid var(--border);
}

.fyv-group th {
  padding-top: 10px;
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
}

.fyv-sub th,
.fyv-sub td {
  background: var(--surface-2);
  font-weight: 700;
}

.fyv-balance th,
.fyv-balance td {
  border-top: 1px solid var(--border-strong);
  background: var(--surface-2);
  font-weight: 700;
}
</style>
