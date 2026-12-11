<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Megaphone, PiggyBank, Plus } from 'lucide-vue-next'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { DEFAULT_SETTINGS, deleteBudget, putBudget } from '@/service/finance/finance-service'
import { hasMarketingRole, type MarketingBrand } from '@/service/marketing/marketing-core'
import { useMarketingMe } from '../../marketing/composables/useMarketing'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import BudgetMarketingBlock from '../components/BudgetMarketingBlock.vue'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import FinanceTabs from '../components/FinanceTabs.vue'
import LoadError from '../components/LoadError.vue'
import PeriodNav from '../components/PeriodNav.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useBudgets, useFinanceInvalidate, useSettings, useSummary, useYear } from '../composables/useFinanceQueries'
import { useCompanyScope, useMonthParam, useYearParam } from '../composables/useFinanceScope'
import { centsPlain, currentYm, formatCents, monthLabel, monthTitle, MONTH_SHORT } from '../finance-labels'
import { BUDGET_TABS } from '../finance-tabs'
import { ledgerCompanies } from '../ledger-scope'

/**
 * Orçamento (`/financeiro/orcamento`, spec central/02, tela 4), aba "Mês" da
 * tela (a aba "Ano", `?aba=ano`, é a `FinanceYearView`; quem escolhe é a
 * `FinanceBudgetTabsView`, spec central/14, T1.2): grade das
 * categorias de saída x meses de UMA empresa. Quem cuida do financeiro edita
 * na célula (Enter grava, Esc desfaz, vazio tira o orçado); embaixo de cada
 * valor vem o realizado, em vermelho quando passou do orçado.
 *
 * Sem a parede de traços (spec central/15, C3): célula sem orçado fica em
 * branco (o "+" aparece no hover e no foco de quem edita); o realizado só
 * aparece quando é maior que zero, em texto secundário; orçado e realizado
 * ficam na mesma régua à direita (inclusive na coluna Ano); a linha "Total do
 * mês" fica destacada.
 *
 * Livro único (spec central/14, U3): na empresa que é marca da ala, o bloco
 * "Marketing" mostra o orçado da ala x o realizado dos lançamentos de
 * marketing do mês (`?mes=`), com a aba de orçamento da ala como ela é (o
 * orçamento do Marketing continua na ala). As empresas são as com papel mais
 * as marcas da ala: na marca em que a pessoa só tem a ala, a tela é só o bloco.
 */
const toast = useToast()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()
const book = computed(() => ledgerCompanies(fin.me.value))
const scope = useCompanyScope(book, true)
const companyId = computed(() => scope.companyId.value)
const company = computed(() => book.value.find((c) => c.companyId === companyId.value) ?? null)
/** Orçamento da EMPRESA só para quem tem papel nela (o da ala é o bloco Marketing). */
const hasCompanyBudget = computed(() => !!company.value?.role)
const { year, isDefault, shift, setYear } = useYearParam()
const canEdit = computed(() => company.value?.role === 'MANAGER')

const budgets = useBudgets(companyId, year, hasCompanyBudget)
const real = useYear(() => (companyId.value ? [companyId.value] : []), year, hasCompanyBudget)
const settings = useSettings(companyId, () => hasCompanyBudget.value && !!companyId.value)

// ── Marketing (U3): orçado da ala x realizado do livro, por mês ──
const thisYear = Number(currentYm().slice(0, 4))
const mkMonthParam = useMonthParam('mes', () => (year.value === thisYear ? currentYm() : `${year.value}-01`))
const mkMonth = mkMonthParam.month
const mkGroups = computed(() => company.value?.groups ?? [])
const marketingMe = useMarketingMe()
const alaGroup = (groupId: string) => marketingMe.data.value?.groups.find((g) => g.id === groupId) ?? null
const canAdminAla = (groupId: string) => hasMarketingRole(alaGroup(groupId)?.role ?? null, 'ADMIN')
function brandFor(groupId: string): MarketingBrand {
  const known = alaGroup(groupId)?.brands.find((b) => b.companyId === companyId.value)
  return known ?? { companyId: companyId.value, name: company.value?.name ?? '', color: null }
}
/**
 * O Responsável que não é da ala não abre o orçado de lá: vê o realizado do
 * Marketing da empresa no mês (recorte do mesmo livro), com o caminho para os lançamentos.
 */
const plainSummary = useSummary(
  () => (companyId.value ? [companyId.value] : []),
  mkMonth,
  () => hasCompanyBudget.value && !mkGroups.value.length,
)
const mkRealized = computed(() => {
  const lines = (plainSummary.data.value?.marketing ?? []).filter((l) => l.companyId === companyId.value)
  if (!lines.length || !lines.some((l) => l.expense)) return null
  return {
    paid: lines.reduce((a, l) => a + l.paid, 0),
    planned: lines.reduce((a, l) => a + l.planned, 0),
  }
})
const showMarketing = computed(() => mkGroups.value.length > 0 || !!mkRealized.value)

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
/** Passou do orçado (só com orçado definido): o realizado fica em vermelho. */
const over = (cat: string, m: string, i: number) => {
  const b = budget(cat, m)
  return b !== null && spent(cat, i) > b
}
/** Dica da célula editável: o orçado (ou que não tem) e o realizado. */
const cellTitle = (cat: string, m: string, i: number) => {
  const b = budget(cat, m)
  const s = spent(cat, i)
  const parts = [b === null ? 'Sem orçado: clique para definir' : `Orçado: R$ ${centsPlain(b)}`]
  if (s > 0) parts.push(`realizado: R$ ${centsPlain(s)}${over(cat, m, i) ? ' (acima do orçado)' : ''}`)
  return parts.join('; ')
}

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
  <FinancePage title="Orçamento" need="book">
    <!-- Abas da tela: Mês | Ano (a troca é a FinanceBudgetTabsView). -->
    <template #tabs>
      <FinanceTabs :tabs="BUDGET_TABS" active="mes" label="Orçamento do mês e do ano" />
    </template>
    <template #filters>
      <CompanyChips :companies="book" :selected="scope.selected.value" single label="Empresa" @toggle="scope.only" />
      <PeriodNav
        v-if="!hasCompanyBudget"
        :label="monthTitle(mkMonth)"
        :current="mkMonthParam.isDefault.value"
        @prev="mkMonthParam.shift(-1)"
        @next="mkMonthParam.shift(1)"
        @today="mkMonthParam.setMonth(null)"
      />
      <PeriodNav
        v-else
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

    <!-- Orçamento da empresa: só para quem tem papel nela (na marca só da ala, só o bloco Marketing). -->
    <Skeleton v-if="hasCompanyBudget && loading" type="block" height="320px" />
    <LoadError v-else-if="hasCompanyBudget && error" :error="error" fallback="Não foi possível carregar o orçamento." @retry="retry" />
    <template v-else-if="hasCompanyBudget">
      <p class="fm-note fbv-hint">
        <PiggyBank :size="16" aria-hidden="true" />
        <span v-if="canEdit">
          Clique na célula para definir o orçado (Enter grava, Esc desfaz, vazio tira). Embaixo, em cinza, vem o realizado
          do mês; em vermelho, passou do orçado. "Total do mês" vale quando você prefere orçar o mês inteiro.
        </span>
        <span v-else>Orçado e, embaixo em cinza, o realizado de cada mês. Só quem cuida do financeiro da empresa muda o orçado.</span>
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
            <tr v-for="cat in categories" :key="cat || '__total'" :class="{ 'fbv-month-total': !cat }" :data-category="cat || undefined">
              <th class="fbv-first" scope="row">{{ label(cat) }}</th>
              <td v-for="(m, i) in months" :key="m" class="fbv-cell" :class="{ 'is-now': m === thisMonth }">
                <!-- Orçado: em edição, botão (quem edita) ou texto. Vazio é vazio. -->
                <MoneyInput
                  v-if="editing && editing.cat === cat && editing.month === m"
                  ref="input"
                  v-model="draft"
                  bare
                  class="fbv-edit"
                  :label="`Orçado de ${label(cat)} em ${MONTH_SHORT[i]}`"
                  @enter="commit"
                  @escape="cancel"
                  @blur="commit"
                />
                <button
                  v-else-if="canEdit"
                  type="button"
                  class="fbv-v fbv-btn"
                  :class="{ 'is-empty': budget(cat, m) === null }"
                  :aria-label="`Editar orçado de ${label(cat)} em ${MONTH_SHORT[i]}`"
                  :title="cellTitle(cat, m, i)"
                  @click="startEdit(cat, m)"
                >
                  <span v-if="budget(cat, m) !== null" class="mk-num">{{ centsPlain(budget(cat, m)) }}</span>
                  <Plus v-else :size="13" class="fbv-plus" aria-hidden="true" />
                </button>
                <span v-else class="fbv-v mk-num">{{ budget(cat, m) === null ? '' : centsPlain(budget(cat, m)) }}</span>
                <!-- Realizado: só quando houve gasto, na mesma régua do orçado. -->
                <span
                  v-if="spent(cat, i) > 0"
                  class="fbv-r fbv-real mk-num"
                  :class="{ 'fin-neg': over(cat, m, i) }"
                  :title="`Realizado: R$ ${centsPlain(spent(cat, i))}${over(cat, m, i) ? ' (acima do orçado)' : ''}`"
                ><span class="fbv-sr">Realizado </span>{{ centsPlain(spent(cat, i)) }}</span>
              </td>
              <td class="fbv-cell fbv-total">
                <span class="fbv-v mk-num">{{ rowBudget(cat) ? centsPlain(rowBudget(cat)) : '' }}</span>
                <span
                  v-if="rowSpent(cat) > 0"
                  class="fbv-r fbv-real mk-num"
                  :class="{ 'fin-neg': rowBudget(cat) > 0 && rowSpent(cat) > rowBudget(cat) }"
                  :title="`Realizado no ano: R$ ${centsPlain(rowSpent(cat))}`"
                ><span class="fbv-sr">Realizado </span>{{ centsPlain(rowSpent(cat)) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <!-- Marketing (U3): o orçado da ala x o realizado dos lançamentos de marketing -->
    <template v-if="showMarketing">
      <div v-if="hasCompanyBudget" class="fbv-mkt-nav">
        <span class="fm-section-title"><Megaphone :size="14" aria-hidden="true" /> Marketing da marca, mês a mês</span>
        <PeriodNav
          :label="monthTitle(mkMonth)"
          :current="mkMonthParam.isDefault.value"
          group-label="Mês do Marketing"
          @prev="mkMonthParam.shift(-1)"
          @next="mkMonthParam.shift(1)"
          @today="mkMonthParam.setMonth(null)"
        />
      </div>
      <BudgetMarketingBlock
        v-for="g in mkGroups"
        :key="g.groupId"
        :group-id="g.groupId"
        :group-name="g.name"
        :brand="brandFor(g.groupId)"
        :month="mkMonth"
        :can-admin="canAdminAla(g.groupId)"
        :show-group="mkGroups.length > 1"
      />
      <section v-if="!mkGroups.length && mkRealized" class="mk-panel" data-testid="budget-marketing-realized">
        <header class="mk-panel__head">
          <Megaphone :size="14" aria-hidden="true" class="fbv-mkt-icon" />
          <h2 class="fm-section-title">Marketing em {{ monthLabel(mkMonth) }}</h2>
          <RouterLink class="fm-link fbv-mkt-link" :to="{ name: 'finance-entries', query: { origem: 'marketing', empresas: companyId, mes: mkMonth } }">Ver os lançamentos</RouterLink>
        </header>
        <div class="mk-panel__body">
          <dl class="fbv-mkt-strip">
            <div><dt>Pago</dt><dd class="mk-num">{{ formatCents(mkRealized.paid) }}</dd></div>
            <div><dt>A pagar</dt><dd class="mk-num">{{ formatCents(mkRealized.planned) }}</dd></div>
          </dl>
          <p class="fm-sub fbv-mkt-hint">O orçado do Marketing é definido na ala, por quem é Admin do grupo. Aqui fica o realizado, que já está no total da empresa.</p>
        </div>
      </section>
    </template>
  </FinancePage>
</template>

<style scoped>
.fbv-mkt-nav {
  display: flex;
  align-items: center;
  gap: 8px 12px;
  flex-wrap: wrap;
  margin-top: 6px;
}

.fbv-mkt-nav .fm-section-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.fbv-mkt-nav svg,
.fbv-mkt-icon {
  color: var(--tag-orange, var(--text-3));
}

.fbv-mkt-link {
  margin-left: auto;
  font-size: 12.5px;
}

.fbv-mkt-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin: 0;
}

.fbv-mkt-strip dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.fbv-mkt-strip dd {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  text-align: left;
}

.fbv-mkt-hint {
  margin: 8px 0 0;
}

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
  /* Toda linha com a altura de orçado + realizado: a grade não fica com linhas
     de alturas diferentes só porque um mês teve gasto (td: altura = mínima). */
  height: 46px;
  text-align: right;
  vertical-align: top;
}

/*
 * Uma régua só (spec central/15, C3): orçado (`fbv-v`) e realizado (`fbv-r`)
 * com o MESMO recuo à direita, em todas as colunas e no Ano. O botão de editar
 * tem borda de 1 px transparente, então o recuo de dentro dele é 1 px menor.
 */
.fbv-v,
.fbv-r {
  display: block;
  padding: 0 6px;
  text-align: right;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.fbv-v {
  min-height: 24px;
  line-height: 24px;
}

.fbv-r {
  color: var(--text-3);
  font-size: 11.5px;
  font-weight: 500;
  line-height: 16px;
}

/* Passou do orçado: vermelho de texto pequeno com contraste (o `.fin-neg` solto perdia para o cinza). */
.fbv-r.fin-neg {
  color: var(--due-late);
  font-weight: 700;
}

.fbv-btn {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  width: 100%;
  padding: 0 5px;
  border: 1px solid transparent;
  border-radius: var(--radius-xs, 4px);
  background: none;
  color: var(--text);
  font: inherit;
  /* 22 + a borda = os 24 px da linha do orçado só de leitura: a régua não pula. */
  line-height: 22px;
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

/* Célula vazia: em branco; o "+" só no hover e no foco (e sempre à mostra sem mouse). */
.fbv-plus {
  color: var(--text-3);
  opacity: 0;
  transition: opacity var(--motion-fast) var(--motion-ease);
}

.fbv-btn:hover .fbv-plus,
.fbv-btn:focus-visible .fbv-plus {
  opacity: 1;
}

@media (hover: none) {
  .fbv-plus {
    opacity: 0.55;
  }
}

.fbv-edit :deep(.money__input) {
  min-height: 24px;
  padding: 0 5px;
  font-size: 12.5px;
  text-align: right;
}

.fbv-total {
  border-left: 1px solid var(--border);
  font-weight: 700;
}

/* O texto só para leitor de tela é `absolute`: sem um ancestral posicionado
   DENTRO da área que rola, ele escapava do `overflow` da tabela e esticava a
   página inteira no celular (924 px numa tela de 375). A área da tabela é o
   bloco que o contém, então ele fica preso na rolagem dela. */
.fbv-wrap {
  position: relative;
}

.fbv-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

/* "Total do mês": a linha que manda no mês, destacada (fundo, peso e fio forte). */
.fbv-month-total th,
.fbv-month-total td {
  background: var(--surface-3);
  border-bottom: 1px solid var(--border-strong);
}

.fbv-month-total th.fbv-first {
  color: var(--text);
  font-weight: 700;
}

.fbv-month-total .fbv-v {
  font-weight: 700;
}

/* A coluna do mês corrente, levemente marcada no corpo também. */
.fbv-cell.is-now:not(.fbv-total) {
  background: color-mix(in srgb, var(--accent-soft) 45%, transparent);
}

.fbv-month-total .fbv-cell.is-now {
  background: color-mix(in srgb, var(--accent-soft) 45%, var(--surface-3));
}

@media (prefers-reduced-motion: reduce) {
  .fbv-plus {
    transition: none;
  }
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
