<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import { CalendarRange, Send, Timer } from 'lucide-vue-next'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { getApiErrorMessage } from '@/service/api'
import { blobErrorMessage, downloadHoursHistoryXlsx, downloadHoursXlsx, type LaunchItem } from '@/service/finance/finance-hours'
import FinancePage from '../components/FinancePage.vue'
import XlsxExportButton, { type XlsxExportOption } from '../components/XlsxExportButton.vue'
import LoadError from '../components/LoadError.vue'
import PeriodNav from '../components/PeriodNav.vue'
import HoursCompanyTable from '../components/hours/HoursCompanyTable.vue'
import HoursCostPanel from '../components/hours/HoursCostPanel.vue'
import HoursLaunchDialog from '../components/hours/HoursLaunchDialog.vue'
import HoursPeopleMatrix from '../components/hours/HoursPeopleMatrix.vue'
import HoursStackedBars from '../components/hours/HoursStackedBars.vue'
import HoursTopTasks from '../components/hours/HoursTopTasks.vue'
import { delta, fmtHours, share } from '../components/hours/hours-format'
import { useFinanceHours, useHoursLaunch } from '../components/hours/useFinanceHours'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useMonthParam } from '../composables/useFinanceScope'
import { addMonths, formatCents, monthLabel, monthTitle } from '../finance-labels'
import '../components/hours/hours.css'

/**
 * Horas por empresa (`/financeiro/horas`, spec central/11): quanto cada
 * empresa consome do time no mês, pelas horas do cronômetro. Horas de uma
 * empresa para quem tem papel no financeiro dela (e as suas sempre); custo
 * estimado e "Lançar no financeiro" só para o Responsável.
 */
const fin = useFinanceMe()
const ledger = computed(() => fin.access.value.ledger)
const { month, isDefault, shift, setMonth } = useMonthParam()
const compact = useCompactViewport()

const query = useFinanceHours(month, ledger)
const r = computed(() => query.data.value ?? null)
const cost = computed(() => r.value?.cost ?? null)

// Esqueleto só depois de 200 ms (rede rápida não pisca; spec 09, X5).
const slow = ref(false)
let slowTimer: ReturnType<typeof setTimeout> | null = null
watch(
  () => query.isLoading.value,
  (loading) => {
    if (slowTimer) clearTimeout(slowTimer)
    slow.value = false
    if (loading) slowTimer = setTimeout(() => (slow.value = true), 200)
  },
  { immediate: true },
)
onBeforeUnmount(() => slowTimer && clearTimeout(slowTimer))

const prevLabel = computed(() => monthLabel(addMonths(month.value, -1)))
const hasMonth = computed(() => !!r.value && r.value.totals.seconds > 0)
const hasSeries = computed(() => !!r.value && r.value.series.some((s) => s.total > 0))

const kpis = computed(() => {
  const v = r.value
  if (!v) return []
  const d = delta(v.totals.seconds, v.totals.previousSeconds)
  const withHours = v.companies.filter((c) => c.seconds > 0)
  const top = withHours[0]
  const out = [
    {
      key: 'hours',
      label: `Horas em ${monthLabel(v.month).split(' ')[0]}`,
      value: fmtHours(v.totals.seconds),
      sub: d.dir === 'none' ? '' : `${d.text} sobre ${prevLabel.value.split(' ')[0]}`,
    },
    { key: 'people', label: 'Pessoas', value: String(v.totals.people), sub: 'com horas no mês' },
    {
      key: 'companies',
      label: 'Empresas',
      value: String(withHours.length),
      sub: top ? `Mais horas: ${top.name} (${share(top.seconds, v.totals.seconds)})` : '',
    },
  ]
  if (v.cost) {
    out.push({
      key: 'cost',
      label: 'Custo de pessoas',
      value: formatCents(v.cost.allocatedCents),
      sub: `de ${formatCents(v.cost.amountCents)} combinados`,
    })
  } else {
    out.push({
      key: 'avg',
      label: 'Média por pessoa',
      value: v.totals.people ? fmtHours(v.totals.seconds / v.totals.people) : '-',
      sub: 'no mês',
    })
  }
  return out
})

// ── Excel: este mês (o clique direto) ou todos os meses até o da tela (spec central/17, D3) ──
const exporting = ref<'month' | 'history' | null>(null)
const exportOptions = computed<XlsxExportOption[]>(() => [
  { key: 'month', label: 'Este mês', hint: `${monthTitle(month.value)}, por empresa, pessoa e tarefa`, testid: 'hours-export-month' },
  {
    key: 'history',
    label: 'Todos os meses',
    hint: `Mês a mês até ${monthTitle(month.value)}, com o detalhe dele`,
    icon: CalendarRange,
    testid: 'hours-export-history',
  },
])
async function exportXlsx(kind: string) {
  if (exporting.value) return
  const which = kind === 'history' ? 'history' : 'month'
  exporting.value = which
  try {
    const name = which === 'history' ? await downloadHoursHistoryXlsx(month.value) : await downloadHoursXlsx(month.value)
    toast.success(`Planilha baixada: ${name}`)
  } catch (error) {
    toast.error(await blobErrorMessage(error, 'Não foi possível gerar a planilha. Tente de novo.'))
  } finally {
    exporting.value = null
  }
}

// ── Lançar no financeiro ──
const { launch, undo } = useHoursLaunch()
const launchOpen = ref(false)
const launchError = ref('')
/** Há empresa com custo em que o lançamento falta, mudou ou está na lixeira. */
const canLaunch = computed(() =>
  (cost.value?.companies ?? []).some((c) => c.launch && c.cents > 0 && c.launch.status !== 'PAID' && !c.launch.upToDate),
)
const launchedAll = computed(
  () => !!cost.value && !canLaunch.value && cost.value.companies.some((c) => c.launch && c.launch.status !== 'NONE' && c.cents > 0),
)

function openLaunch() {
  launchError.value = ''
  launchOpen.value = true
}

const CHANGED = new Set(['created', 'updated', 'restored'])
async function confirmLaunch(companyIds: string[]) {
  launchError.value = ''
  const forMonth = month.value
  try {
    const res = await launch.mutateAsync({ month: forMonth, companyIds })
    launchOpen.value = false
    const changed = res.items.filter((i) => CHANGED.has(i.action))
    if (!changed.length) {
      toast.info('Nada mudou: os lançamentos já estavam com o valor de agora.')
      return
    }
    const total = changed.reduce((a, i) => a + i.amountCents, 0)
    const n = changed.length
    toast(`Custo de ${monthLabel(forMonth)} lançado em ${n} ${n === 1 ? 'empresa' : 'empresas'} (${formatCents(total)}, a pagar).`, {
      duration: 6000,
      action: { label: 'Desfazer', onClick: () => void undoLaunch(forMonth, changed) },
    })
  } catch (error) {
    launchError.value = getApiErrorMessage(error, 'Não foi possível lançar agora. Tente de novo.')
  }
}

async function undoLaunch(forMonth: string, items: LaunchItem[]) {
  try {
    const res = await undo.mutateAsync({ month: forMonth, items })
    if (res.skipped.length) toast.warning(res.skipped[0]?.reason ?? 'Parte do lançamento não pôde ser desfeita.')
    else toast.success('Lançamento desfeito.')
  } catch (error) {
    toast.error(getApiErrorMessage(error, 'Não foi possível desfazer. Confira em Lançamentos.'))
  }
}
</script>

<template>
  <FinancePage title="Horas por empresa" need="ledger" class="fh-page">
    <template #actions>
      <XlsxExportButton
        :options="exportOptions"
        :busy="exporting"
        :disabled="!r"
        title="Horas e custo do mês em Excel"
        main-testid="hours-export"
        menu-testid="hours-export-menu"
        @pick="exportXlsx"
      />
      <button
        v-if="cost"
        type="button"
        class="mk-btn"
        :class="{ 'mk-btn--primary': canLaunch }"
        :disabled="!canLaunch"
        :title="canLaunch ? 'Lançar o custo de pessoas de cada empresa como saída a pagar' : launchedAll ? 'Já lançado com o valor de agora' : 'Sem custo para lançar neste mês'"
        data-testid="hours-launch"
        @click="openLaunch"
      >
        <Send :size="15" aria-hidden="true" /> {{ launchedAll ? 'Lançado no financeiro' : 'Lançar no financeiro' }}
      </button>
    </template>
    <template #filters>
      <PeriodNav :label="monthTitle(month)" :current="isDefault" @prev="shift(-1)" @next="shift(1)" @today="setMonth(null)" />
    </template>

    <div v-if="query.isLoading.value" class="fh-loading" aria-busy="true" aria-label="Carregando as horas">
      <template v-if="slow">
        <Skeleton type="block" height="74px" />
        <Skeleton type="block" height="250px" />
        <Skeleton type="block" height="220px" />
      </template>
    </div>
    <LoadError
      v-else-if="query.isError.value && !r"
      :error="query.error.value"
      fallback="Não foi possível carregar as horas."
      :busy="query.isFetching.value"
      @retry="query.refetch()"
    />
    <EmptyState
      v-else-if="r && !hasSeries"
      :icon="Timer"
      :title="`Nenhuma hora registrada até ${monthLabel(month)}`"
      description="As horas vêm do cronômetro do Meu tempo de cada pessoa. Quando o time registrar tempo numa empresa em que você tem papel no financeiro, a divisão aparece aqui."
    >
      <template #action>
        <button type="button" class="mk-btn" @click="shift(-1)">Ver {{ prevLabel }}</button>
      </template>
    </EmptyState>
    <template v-else-if="r">
      <dl class="fm-kpis" data-testid="hours-kpis" :aria-busy="query.isFetching.value">
        <div v-for="k in kpis" :key="k.key" :data-kpi="k.key">
          <dt>{{ k.label }}</dt>
          <dd>{{ k.value }}</dd>
          <span v-if="k.sub" class="fm-kpi-sub">{{ k.sub }}</span>
        </div>
      </dl>
      <p v-if="r.totals.openSeconds" class="fm-sub fh-open" data-testid="hours-open">
        Inclui {{ fmtHours(r.totals.openSeconds) }} de cronômetro aberto agora (conta até este minuto, no máximo 12h por entrada).
      </p>

      <section class="mk-panel" aria-labelledby="fh-bars">
        <header class="mk-panel__head">
          <h2 id="fh-bars" class="fm-section-title">Horas por mês</h2>
          <span class="fh-panel-head-meta">Clique num mês para abrir</span>
        </header>
        <div class="mk-panel__body">
          <HoursStackedBars :series="r.series" :companies="r.companies" :current="r.month" @select="setMonth" />
        </div>
      </section>

      <p v-if="!hasMonth" class="fm-note" data-testid="hours-month-empty">
        <Timer :size="16" aria-hidden="true" />
        <span>Nenhuma hora registrada em {{ monthLabel(r.month) }} nas empresas que você vê. Escolha outro mês no gráfico.</span>
      </p>
      <template v-else>
        <section class="fh-section" aria-labelledby="fh-companies">
          <h2 id="fh-companies" class="fm-section-title fh-section__title">Empresas em {{ monthLabel(r.month) }}</h2>
          <HoursCompanyTable :report="r" :compact="compact" />
        </section>

        <HoursCostPanel v-if="r.cost" :report="r" :cost="r.cost" :compact="compact" />

        <section class="fh-section" aria-labelledby="fh-people">
          <h2 id="fh-people" class="fm-section-title fh-section__title">Pessoas em {{ monthLabel(r.month) }}</h2>
          <HoursPeopleMatrix :report="r" :compact="compact" />
        </section>

        <section class="fh-section" aria-labelledby="fh-tasks">
          <h2 id="fh-tasks" class="fm-section-title fh-section__title">Tarefas que mais tomaram tempo</h2>
          <HoursTopTasks :report="r" />
        </section>
      </template>

      <p class="fm-sub fh-foot">
        Horas no fuso de São Paulo, pelo cronômetro do Meu tempo. Entrada que atravessa a virada do mês é dividida entre os dois meses.
        <template v-if="!r.cost">Custo estimado é só para quem é Responsável pelo financeiro.</template>
      </p>
    </template>

    <HoursLaunchDialog
      v-if="r?.cost"
      v-model="launchOpen"
      :report="r"
      :loading="launch.isPending.value"
      :error="launchError"
      @confirm="confirmLaunch"
    />
  </FinancePage>
</template>

<style scoped>
.fh-loading {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 560px;
}

.fh-open {
  margin: -6px 0 0;
}

.fh-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.fh-section__title {
  font-size: 14px;
}

.fh-foot {
  margin: 0;
  line-height: 1.5;
}

@media (max-width: 640px) {
  :deep(.fm-head__actions) {
    width: 100%;
  }

  :deep(.fm-head__actions .mk-btn) {
    flex: 1;
    min-height: 44px;
  }
}
</style>
