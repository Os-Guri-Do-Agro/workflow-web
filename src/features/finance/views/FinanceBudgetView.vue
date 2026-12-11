<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { PiggyBank } from 'lucide-vue-next'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { DEFAULT_SETTINGS, deleteBudget, putBudget } from '@/service/finance/finance-service'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import FinanceTabs from '../components/FinanceTabs.vue'
import LoadError from '../components/LoadError.vue'
import PeriodNav from '../components/PeriodNav.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useBudgets, useFinanceInvalidate, useSettings, useYear } from '../composables/useFinanceQueries'
import { useCompanyScope, useYearParam } from '../composables/useFinanceScope'
import { centsPlain, currentYm, MONTH_SHORT } from '../finance-labels'
import { BUDGET_TABS } from '../finance-tabs'

/**
 * Orçamento (`/financeiro/orcamento`, spec central/02, tela 4), aba "Mês" da
 * tela (a aba "Ano", `?aba=ano`, é a `FinanceYearView`; quem escolhe é a
 * `FinanceBudgetTabsView`, spec central/14, T1.2): grade das
 * categorias de saída x meses de UMA empresa. Quem cuida do financeiro edita
 * na célula (Enter grava, Esc desfaz, vazio tira o orçado); embaixo de cada
 * valor vem o realizado, em vermelho quando passou do orçado.
 */
const toast = useToast()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()
const scope = useCompanyScope(() => fin.me.value.companies, true)
const companyId = computed(() => scope.companyId.value)
const { year, isDefault, shift, setYear } = useYearParam()
const canEdit = computed(() => fin.me.value.companies.find((c) => c.companyId === companyId.value)?.role === 'MANAGER')

const budgets = useBudgets(companyId, year, () => fin.access.value.ledger)
const real = useYear(() => (companyId.value ? [companyId.value] : []), year, () => fin.access.value.ledger)
const settings = useSettings(companyId, () => fin.access.value.ledger && !!companyId.value)

const months = computed(() => Array.from({ length: 12 }, (_, i) => `${year.value}-${String(i + 1).padStart(2, '0')}`))
const thisMonth = currentYm()

/** Categorias: as de saída da empresa, mais as que já têm orçado ou gasto. */
const categories = computed(() => {
  const set = new Set(settings.data.value?.expenseCategories ?? DEFAULT_SETTINGS.expenseCategories)
  for (const b of budgets.data.value ?? []) if (b.category) set.add(b.category)
  for (const r of real.data.value?.rows ?? []) if (r.kind === 'EXPENSE' && r.total) set.add(r.category)
  return ['', ...set]
})

const budgetOf = computed(() => {
  const map = new Map<string, number>()
  for (const b of budgets.data.value ?? []) map.set(`${b.category}|${b.month}`, b.amountCents)
  return map
})
const realOf = computed(() => {
  const map = new Map<string, number[]>()
  for (const r of real.data.value?.rows ?? []) if (r.kind === 'EXPENSE') map.set(r.category, r.values)
  map.set('', real.data.value?.totals.expense ?? Array(12).fill(0))
  return map
})
const budget = (cat: string, m: string) => budgetOf.value.get(`${cat}|${m}`) ?? null
const spent = (cat: string, i: number) => realOf.value.get(cat)?.[i] ?? 0
const rowBudget = (cat: string) => months.value.reduce((a, m) => a + (budget(cat, m) ?? 0), 0)
const rowSpent = (cat: string) => (realOf.value.get(cat) ?? []).reduce((a, v) => a + v, 0)
const label = (cat: string) => cat || 'Total do mês'

// ── Edição na célula ──
const editing = ref<{ cat: string; month: string } | null>(null)
const draft = ref<number | null>(null)
const saving = ref(false)
const input = ref<InstanceType<typeof MoneyInput>[] | null>(null)

async function startEdit(cat: string, month: string) {
  if (!canEdit.value || saving.value) return
  editing.value = { cat, month }
  draft.value = budget(cat, month)
  await nextTick()
  const el = input.value?.[0]
  el?.focus()
  el?.select()
}
function cancel() {
  editing.value = null
}
async function commit() {
  const e = editing.value
  if (!e || saving.value) return
  const before = budget(e.cat, e.month)
  const next = draft.value && draft.value > 0 ? draft.value : null
  editing.value = null
  if (next === before) return
  saving.value = true
  try {
    if (next === null) await deleteBudget({ companyId: companyId.value, month: e.month, category: e.cat })
    else await putBudget({ companyId: companyId.value, month: e.month, category: e.cat, amountCents: next })
    await invalidate()
  } catch (err) {
    toast.error(getApiErrorMessage(err, 'Não foi possível salvar o orçado.'))
  } finally {
    saving.value = false
  }
}

const loading = computed(() => budgets.isLoading.value || real.isLoading.value)
const error = computed(() => (budgets.isError.value && !budgets.data.value ? budgets.error.value : real.isError.value && !real.data.value ? real.error.value : null))
function retry() {
  void budgets.refetch()
  void real.refetch()
}

/**
 * Tela estreita (celular, tablet): a grade abre com o mês corrente à vista,
 * não em janeiro (a primeira coluna fica presa à esquerda).
 */
const loaded = computed(() => !!budgets.data.value && !!real.data.value)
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
  <FinancePage title="Orçamento" need="ledger">
    <!-- Abas da tela: Mês | Ano (a troca é a FinanceBudgetTabsView). -->
    <template #tabs>
      <FinanceTabs :tabs="BUDGET_TABS" active="mes" label="Orçamento do mês e do ano" />
    </template>
    <template #filters>
      <CompanyChips :companies="fin.me.value.companies" :selected="scope.selected.value" single label="Empresa" @toggle="scope.only" />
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

    <Skeleton v-if="loading" type="block" height="320px" />
    <LoadError v-else-if="error" :error="error" fallback="Não foi possível carregar o orçamento." @retry="retry" />
    <template v-else>
      <p class="fm-note fbv-hint">
        <PiggyBank :size="16" aria-hidden="true" />
        <span v-if="canEdit">
          Clique na célula para definir o orçado (Enter grava, Esc desfaz, vazio tira). Embaixo vem o realizado do mês;
          em vermelho, passou do orçado. "Total do mês" vale quando você prefere orçar o mês inteiro.
        </span>
        <span v-else>Orçado e, embaixo, o realizado de cada mês. Só quem cuida do financeiro da empresa muda o orçado.</span>
      </p>
      <div ref="wrap" class="fm-table-wrap fbv-wrap" data-testid="budget-table-wrap">
        <table class="mk-table fin-table fbv-table">
          <thead>
            <tr>
              <th class="fbv-first">Categoria</th>
              <th v-for="(m, i) in months" :key="m" class="mk-num" :class="{ 'is-now': m === thisMonth }">{{ MONTH_SHORT[i] }}</th>
              <th class="mk-num fbv-total">Ano</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="cat in categories" :key="cat || '__total'" :class="{ 'fbv-month-total': !cat }">
              <th class="fbv-first" scope="row">{{ label(cat) }}</th>
              <td v-for="(m, i) in months" :key="m" class="fbv-cell">
                <MoneyInput
                  v-if="editing && editing.cat === cat && editing.month === m"
                  ref="input"
                  v-model="draft"
                  bare
                  :label="`Orçado de ${label(cat)} em ${MONTH_SHORT[i]}`"
                  @enter="commit"
                  @escape="cancel"
                  @blur="commit"
                />
                <button
                  v-else-if="canEdit"
                  type="button"
                  class="fbv-btn"
                  :aria-label="`Editar orçado de ${label(cat)} em ${MONTH_SHORT[i]}`"
                  @click="startEdit(cat, m)"
                >
                  <span class="mk-num" :class="{ 'fin-muted': budget(cat, m) === null }">{{ budget(cat, m) === null ? '-' : centsPlain(budget(cat, m)) }}</span>
                </button>
                <span v-else class="mk-num fbv-ro" :class="{ 'fin-muted': budget(cat, m) === null }">{{ budget(cat, m) === null ? '-' : centsPlain(budget(cat, m)) }}</span>
                <span
                  v-if="spent(cat, i)"
                  class="fbv-real mk-num"
                  :class="{ 'fin-neg': budget(cat, m) !== null && spent(cat, i) > budget(cat, m)! }"
                  :title="`Realizado: R$ ${centsPlain(spent(cat, i))}`"
                >{{ centsPlain(spent(cat, i)) }}</span>
              </td>
              <td class="fbv-cell fbv-total">
                <span class="mk-num">{{ rowBudget(cat) ? centsPlain(rowBudget(cat)) : '-' }}</span>
                <span v-if="rowSpent(cat)" class="fbv-real mk-num" :class="{ 'fin-neg': rowBudget(cat) > 0 && rowSpent(cat) > rowBudget(cat) }">{{ centsPlain(rowSpent(cat)) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </FinancePage>
</template>

<style scoped>
.fbv-hint {
  margin: 0;
}

.fbv-table {
  font-size: 12.5px;
}

.fbv-table th,
.fbv-table td {
  padding: 4px 6px;
  white-space: nowrap;
}

.fbv-first {
  position: sticky;
  left: 0;
  z-index: 1;
  min-width: 170px;
  background: var(--surface);
  text-align: left;
  font-weight: 600;
}

thead .fbv-first {
  z-index: 3;
}

th.is-now {
  color: var(--text);
}

.fbv-cell {
  min-width: 92px;
  text-align: right;
  vertical-align: top;
}

.fbv-btn {
  display: block;
  width: 100%;
  min-height: 26px;
  padding: 2px 4px;
  border: 1px solid transparent;
  border-radius: var(--radius-xs, 4px);
  background: none;
  color: var(--text);
  font: inherit;
  text-align: right;
  cursor: text;
}

.fbv-btn:hover {
  border-color: var(--border);
  background: var(--surface-2);
}

.fbv-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
}

.fbv-ro {
  display: block;
  padding: 2px 4px;
}

.fbv-real {
  display: block;
  padding: 0 4px;
  color: var(--text-3);
  font-size: 11.5px;
}

.fbv-total {
  border-left: 1px solid var(--border);
  font-weight: 700;
}

.fbv-month-total th,
.fbv-month-total td {
  background: var(--surface-2);
  border-bottom: 1px solid var(--border-strong);
}

.fbv-cell :deep(.money__input) {
  min-height: 26px;
  padding: 2px 4px;
  font-size: 12.5px;
}

@media (max-width: 640px) {
  .fbv-first {
    min-width: 128px;
    max-width: 140px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .fbv-btn {
    min-height: 40px;
  }
}
</style>
