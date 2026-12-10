<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useQueries } from '@tanstack/vue-query'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarClock, CircleCheck, Megaphone, Receipt } from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { hasSession } from '@/composables/useSession'
import { getFinanceSummary } from '@/service/marketing/marketing-finance'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import LoadError from '../components/LoadError.vue'
import MonthBars from '../components/MonthBars.vue'
import PeriodNav from '../components/PeriodNav.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useSummary } from '../composables/useFinanceQueries'
import { useCompanyScope, useMonthParam } from '../composables/useFinanceScope'
import {
  dayBr,
  daysFromToday,
  formatCents,
  monthLabel,
  monthTitle,
  plural,
  signedCents,
  todayYmd,
} from '../finance-labels'

/**
 * Visão geral do Financeiro (`/financeiro`, spec central/02, tela 1): o mês
 * das empresas escolhidas em 4 números, o que pede ação (vencidas, vencem
 * hoje, notas), 12 meses de entradas x saídas, orçamento x realizado, notas
 * do mês (quem cuida do financeiro) e o total da ala Marketing.
 * Quem só vê o financeiro da ala tem aqui só o quadro de Marketing.
 */
const router = useRouter()
const fin = useFinanceMe()
const ledger = computed(() => fin.access.value.ledger)
const scope = useCompanyScope(() => fin.me.value.companies)
const { month, isDefault, shift, setMonth } = useMonthParam()

const summary = useSummary(scope.companyIds, month, ledger)
const s = computed(() => summary.data.value ?? null)
const today = todayYmd()

/** Quem tem papel no financeiro recebe o total da ala por marca no próprio resumo. */
const mkRows = computed(() => s.value?.marketing ?? [])
const mkTotal = computed(() => mkRows.value.reduce((a, r) => a + r.expense, 0))

const kpis = computed(() => {
  const v = s.value
  if (!v) return []
  return [
    { key: 'in', label: 'Entradas', value: formatCents(v.income), sub: v.plannedIncome ? `+ ${formatCents(v.plannedIncome)} a receber` : '' },
    // O financeiro da ala é outro caixa (épico D8): soma à parte, para quem vê os dois.
    { key: 'out', label: 'Saídas', value: formatCents(v.expense), sub: mkTotal.value ? `+ ${formatCents(mkTotal.value)} na ala Marketing` : '' },
    { key: 'bal', label: 'Saldo', value: formatCents(v.balance), sub: '', neg: v.balance < 0 },
    { key: 'due', label: 'A pagar no mês', value: formatCents(v.plannedExpense), sub: '' },
  ]
})

const entriesLink = (query: Record<string, string>) => ({
  name: 'finance-entries',
  query: { ...query, ...(scope.isAll.value ? {} : { empresas: scope.selected.value.join(',') }) },
})

const alerts = computed(() => {
  const v = s.value
  if (!v) return []
  const out: { key: string; text: string; to: object; tone: 'err' | 'warn' }[] = []
  if (v.overdue.length) {
    const n = v.overdue.length
    out.push({
      key: 'overdue',
      text: n >= 10 ? '10 ou mais contas vencidas' : plural(n, 'conta vencida', 'contas vencidas'),
      to: entriesLink({ vencidos: '1' }),
      tone: 'err',
    })
  }
  const dueToday = v.dueSoon.filter((e) => e.dueDate === today)
  if (dueToday.length) {
    out.push({
      key: 'today',
      text: `${plural(dueToday.length, 'conta vence', 'contas vencem')} hoje`,
      to: entriesLink({ de: today, ate: today, situacao: 'PLANNED' }),
      tone: 'warn',
    })
  }
  const review = fin.me.value.badges.notesToReview
  if (fin.access.value.manager && review) {
    out.push({
      key: 'review',
      text: plural(review, 'nota para conferir', 'notas para conferir'),
      to: { name: 'finance-notes', query: { status: 'SENT' } },
      tone: 'warn',
    })
  }
  const missing = v.notes?.missing.length ?? 0
  if (missing) {
    out.push({
      key: 'missing',
      text: `${plural(missing, 'pessoa ainda não mandou', 'pessoas ainda não mandaram')} a nota de ${monthLabel(v.month)}`,
      to: { name: 'finance-notes', query: { competencia: v.month } },
      tone: 'warn',
    })
  }
  return out
})

const soon = computed(() => (s.value?.dueSoon ?? []).slice(0, 6))

/** Orçamento x realizado: categorias de saída com orçamento ou gasto, maiores primeiro. */
const budgetRows = computed(() =>
  (s.value?.byCategory ?? [])
    .filter((c) => c.expense > 0 || (c.budget ?? 0) > 0)
    .map((c) => ({
      ...c,
      pct: c.budget ? Math.round((c.expense / c.budget) * 100) : null,
      over: c.budget !== null && c.budget > 0 && c.expense > c.budget,
    }))
    .sort((a, b) => (b.budget ?? 0) - (a.budget ?? 0) || b.expense - a.expense)
    .slice(0, 8),
)
const budgetUse = computed(() => {
  const v = s.value
  if (!v?.budgetTotal) return null
  return { pct: Math.round((v.expense / v.budgetTotal) * 100), over: v.expense > v.budgetTotal }
})

// ── Marketing ──
/** Quem só vê o financeiro da ala: o resumo do mês de cada grupo, pela API da ala. */
const mkGroups = computed(() => (ledger.value ? [] : fin.me.value.marketing))
const mkQueries = useQueries({
  queries: computed(() =>
    mkGroups.value.map((g) => ({
      queryKey: ['marketing', g.groupId, 'finance', 'summary', month.value, 'all'] as const,
      queryFn: () => getFinanceSummary(g.groupId, month.value, null),
      enabled: hasSession.value,
      staleTime: 15_000,
    })),
  ),
})
const showMarketing = computed(() => fin.access.value.marketing)

const daysLabel = (ymd: string) => {
  const n = daysFromToday(ymd)
  return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`
}

function openMonth(m: string) {
  setMonth(m)
}
</script>

<template>
  <FinancePage title="Visão geral" need="module">
    <template v-if="ledger" #filters>
      <CompanyChips :companies="fin.me.value.companies" :selected="scope.selected.value" @all="scope.setAll" @toggle="scope.toggle" />
      <PeriodNav
        :label="monthTitle(month)"
        :current="isDefault"
        @prev="shift(-1)"
        @next="shift(1)"
        @today="setMonth(null)"
      />
    </template>
    <template v-else #filters>
      <PeriodNav :label="monthTitle(month)" :current="isDefault" @prev="shift(-1)" @next="shift(1)" @today="setMonth(null)" />
    </template>

    <template v-if="ledger">
      <div v-if="summary.isLoading.value" class="fov-loading" aria-busy="true">
        <Skeleton type="block" height="74px" />
        <Skeleton type="block" height="220px" />
      </div>
      <LoadError
        v-else-if="summary.isError.value && !s"
        :error="summary.error.value"
        fallback="Não foi possível carregar o resumo do mês."
        :busy="summary.isFetching.value"
        @retry="summary.refetch()"
      />
      <template v-else-if="s">
        <!-- 4 números -->
        <dl class="fm-kpis" data-testid="kpis">
          <div v-for="k in kpis" :key="k.key" :data-kpi="k.key">
            <dt>{{ k.label }}</dt>
            <dd :class="{ 'fin-neg': k.neg }">{{ k.value }}</dd>
            <span v-if="k.sub" class="fm-kpi-sub">{{ k.sub }}</span>
          </div>
        </dl>

        <!-- O que pede ação -->
        <ul v-if="alerts.length" class="fov-alerts" aria-label="Pede ação" data-testid="alerts">
          <li v-for="a in alerts" :key="a.key" :class="`is-${a.tone}`" :data-alert="a.key">
            <AlertTriangle :size="15" aria-hidden="true" />
            <RouterLink :to="a.to" class="fov-alert-link">{{ a.text }}</RouterLink>
          </li>
        </ul>
        <p v-else class="fm-note fov-calm" data-testid="alerts-none">
          <CircleCheck :size="16" aria-hidden="true" />
          <span>Nada vencido nem esperando conferência.</span>
        </p>

        <div class="fov-grid">
          <!-- 12 meses -->
          <section class="mk-panel fov-wide" aria-labelledby="fov-bars">
            <header class="mk-panel__head">
              <h2 id="fov-bars" class="fm-section-title">Últimos 12 meses</h2>
            </header>
            <div class="mk-panel__body">
              <MonthBars v-if="s.series.length" :series="s.series" :current="month" @select="openMonth" />
              <p v-else class="fm-sub">Sem lançamentos nos últimos 12 meses.</p>
            </div>
          </section>

          <!-- Próximos vencimentos -->
          <section class="mk-panel" aria-labelledby="fov-soon">
            <header class="mk-panel__head">
              <h2 id="fov-soon" class="fm-section-title">Vencem nos próximos 7 dias</h2>
            </header>
            <p v-if="!soon.length" class="mk-panel__body fm-sub">Nada vencendo nos próximos dias.</p>
            <ul v-else class="fov-list">
              <li v-for="e in soon" :key="e.id">
                <span class="fov-list__main">
                  <span class="fov-list__title">{{ e.description }}</span>
                  <span class="fm-sub">
                    <CalendarClock :size="12" aria-hidden="true" />
                    {{ dayBr(e.dueDate ?? e.date) }} ({{ daysLabel(e.dueDate ?? e.date) }})<template v-if="scope.multi.value && e.companyName"> · {{ e.companyName }}</template>
                  </span>
                </span>
                <span class="fm-amount" :class="e.kind === 'INCOME' ? 'is-in' : 'is-out'">
                  <component :is="e.kind === 'INCOME' ? ArrowUpRight : ArrowDownRight" :size="13" aria-hidden="true" />
                  {{ signedCents(e.kind, e.amountCents) }}
                </span>
              </li>
            </ul>
          </section>

          <!-- Orçamento x realizado -->
          <section class="mk-panel" aria-labelledby="fov-budget">
            <header class="mk-panel__head">
              <h2 id="fov-budget" class="fm-section-title">Orçamento x realizado</h2>
              <span v-if="budgetUse" class="fov-head-meta" :class="{ 'fin-neg': budgetUse.over }">{{ budgetUse.pct }}% do total</span>
            </header>
            <p v-if="!budgetRows.length" class="mk-panel__body fm-sub">
              Sem orçamento nem gasto em {{ monthLabel(month) }}.
              <RouterLink v-if="fin.access.value.manager" class="fm-link" :to="{ name: 'finance-budget' }">Definir orçamento</RouterLink>
            </p>
            <table v-else class="mk-table fin-table fov-budget">
              <thead>
                <tr>
                  <th>Categoria</th>
                  <th class="mk-num">Realizado</th>
                  <th class="mk-num">Orçado</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="c in budgetRows" :key="c.category" class="is-static">
                  <td>
                    <span class="fov-cat">{{ c.category }}</span>
                    <span v-if="c.budget" class="fin-bar" :class="{ 'is-over': c.over }" role="img" :aria-label="`${c.pct}% do orçado`">
                      <span class="fin-bar__paid" :style="{ width: `${Math.min(100, c.pct ?? 0)}%` }" />
                    </span>
                  </td>
                  <td class="mk-num" :class="{ 'fin-neg': c.over }">{{ formatCents(c.expense) }}</td>
                  <td class="mk-num fin-muted">{{ c.budget ? formatCents(c.budget) : '-' }}</td>
                </tr>
              </tbody>
            </table>
          </section>

          <!-- Notas do mês (quem cuida do financeiro) -->
          <section v-if="s.notes" class="mk-panel" aria-labelledby="fov-notes" data-testid="notes-board">
            <header class="mk-panel__head">
              <h2 id="fov-notes" class="fm-section-title">Notas de {{ monthLabel(s.month) }}</h2>
              <RouterLink class="fm-link fov-head-link" :to="{ name: 'finance-notes', query: { competencia: s.month } }">Abrir</RouterLink>
            </header>
            <div class="mk-panel__body">
              <dl class="fov-notes">
                <div><dt>Esperadas</dt><dd class="mk-num">{{ s.notes.expected }}</dd></div>
                <div><dt>Recebidas</dt><dd class="mk-num">{{ s.notes.received ?? s.notes.sent + s.notes.approved + s.notes.paid + s.notes.rejected }}</dd></div>
                <div><dt>Para conferir</dt><dd class="mk-num">{{ s.notes.sent }}</dd></div>
                <div><dt>Pagas</dt><dd class="mk-num">{{ s.notes.paid }}</dd></div>
              </dl>
              <div v-if="s.notes.missing.length" class="fov-missing">
                <span class="fm-sub">Falta enviar:</span>
                <ul>
                  <li v-for="m in s.notes.missing" :key="`${m.userId}-${m.companyId}`" :title="m.name">
                    <PersonAvatar :id="m.userId" :name="m.name" :avatar-url="m.avatarUrl ?? null" :size="24" ring />
                    <span>{{ m.name.split(' ')[0] }}</span>
                  </li>
                </ul>
              </div>
              <p v-else-if="s.notes.expected" class="fm-sub fov-ok">Todo mundo mandou a nota.</p>
            </div>
          </section>

          <!-- Marketing -->
          <section v-if="showMarketing" class="mk-panel" aria-labelledby="fov-mkt" data-testid="marketing-board">
            <header class="mk-panel__head">
              <Megaphone :size="14" aria-hidden="true" />
              <h2 id="fov-mkt" class="fm-section-title">Marketing em {{ monthLabel(month) }}</h2>
              <RouterLink class="fm-link fov-head-link" :to="{ name: 'finance-marketing', query: { mes: month } }">Abrir</RouterLink>
            </header>
            <p v-if="!mkRows.length" class="mk-panel__body fm-sub">Nenhum gasto da ala neste mês.</p>
            <table v-else class="mk-table fin-table">
              <tbody>
                <tr v-for="r in mkRows" :key="`${r.groupId}-${r.companyId}`" class="is-static">
                  <td>{{ r.companyName }}</td>
                  <td class="mk-num">{{ formatCents(r.expense) }}</td>
                </tr>
              </tbody>
              <tfoot v-if="mkRows.length > 1">
                <tr>
                  <td>Total</td>
                  <td class="mk-num">{{ formatCents(mkTotal) }}</td>
                </tr>
              </tfoot>
            </table>
          </section>
        </div>
      </template>
    </template>

    <!-- Só o financeiro da ala -->
    <template v-else>
      <p class="fm-note">
        <Receipt :size="16" aria-hidden="true" />
        <span>Você vê o financeiro da ala Marketing. O resto do financeiro das empresas é de quem tem papel nele.</span>
      </p>
      <div class="fov-groups">
        <section v-for="(g, i) in mkGroups" :key="g.groupId" class="mk-panel" data-testid="marketing-board">
          <header class="mk-panel__head">
            <Megaphone :size="14" aria-hidden="true" />
            <h2 class="fm-section-title">{{ g.name }}: {{ monthLabel(month) }}</h2>
            <RouterLink class="fm-link fov-head-link" :to="{ name: 'finance-marketing', query: { mes: month, grupo: g.groupId } }">Abrir</RouterLink>
          </header>
          <div class="mk-panel__body">
            <Skeleton v-if="mkQueries[i]?.isLoading" type="row" />
            <LoadError
              v-else-if="mkQueries[i]?.isError"
              :error="mkQueries[i]?.error"
              fallback="Não foi possível carregar o financeiro da ala."
              @retry="mkQueries[i]?.refetch()"
            />
            <dl v-else-if="mkQueries[i]?.data" class="fov-notes">
              <div><dt>Pago</dt><dd class="mk-num">{{ formatCents(mkQueries[i]!.data!.total.paidCents) }}</dd></div>
              <div><dt>Previsto</dt><dd class="mk-num">{{ formatCents(mkQueries[i]!.data!.total.plannedCents) }}</dd></div>
              <div>
                <dt>Orçado</dt>
                <dd class="mk-num">{{ mkQueries[i]!.data!.total.budgetCents === null ? '-' : formatCents(mkQueries[i]!.data!.total.budgetCents) }}</dd>
              </div>
            </dl>
          </div>
        </section>
      </div>
      <button type="button" class="mk-btn fov-mkt-open" @click="router.push({ name: 'finance-marketing' })">
        <Megaphone :size="15" aria-hidden="true" /> Abrir o financeiro da ala
      </button>
    </template>
  </FinancePage>
</template>

<style scoped>
.fov-loading {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.fov-alerts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fov-alerts li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--warn) 9%, var(--surface));
  font-size: 13px;
}

.fov-alerts li svg {
  color: var(--warn);
}

.fov-alerts li.is-err {
  border-color: color-mix(in srgb, var(--err) 45%, var(--border));
  background: color-mix(in srgb, var(--err) 7%, var(--surface));
}

.fov-alerts li.is-err svg {
  color: var(--err);
}

.fov-alert-link {
  color: var(--text);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.fov-alert-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.fov-calm {
  align-items: center;
  margin: 0;
}

.fov-calm svg {
  color: var(--success);
}

.fov-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 14px;
}

.fov-wide {
  grid-column: 1 / -1;
}

.fov-head-meta {
  margin-left: auto;
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.fov-head-link {
  margin-left: auto;
  font-size: 12.5px;
}

.fov-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.fov-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--border);
}

.fov-list li:last-child {
  border-bottom: 0;
}

.fov-list__main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
}

.fov-list__title {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fov-list .fm-sub {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.fov-budget td:first-child {
  min-width: 140px;
}

.fov-cat {
  display: block;
  margin-bottom: 4px;
}

.fov-notes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin: 0;
}

.fov-notes dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.fov-notes dd {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  text-align: left;
}

.fov-missing {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 10px;
}

.fov-missing ul {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fov-missing li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.fov-ok {
  margin: 10px 0 0;
}

.fov-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 14px;
}

.fov-mkt-open {
  align-self: flex-start;
  text-decoration: none;
}

@media (max-width: 900px) {
  .fov-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .fov-alerts li {
    width: 100%;
    min-height: 44px;
  }

  .fov-head-link {
    min-height: 32px;
  }

  .fov-groups {
    grid-template-columns: minmax(0, 1fr);
  }

  .fov-mkt-open {
    width: 100%;
  }
}
</style>
