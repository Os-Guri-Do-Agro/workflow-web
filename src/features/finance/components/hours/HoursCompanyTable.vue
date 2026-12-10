<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-vue-next'
import type { HoursCostCompany, HoursReport } from '@/service/finance/finance-hours'
import { formatCents, monthLabel } from '../../finance-labels'
import { companyColor, delta, fmtHours, share, type Delta } from './hours-format'

/**
 * Empresas do mês: horas, parte do total, comparação com o mês anterior,
 * pessoas e, para o Responsável, o custo estimado e a situação do
 * "Lançar no financeiro". Abaixo de 900 px vira lista de cartões.
 */
const props = defineProps<{ report: HoursReport; compact: boolean }>()

const cost = computed(() => props.report.cost)
const costOf = (id: string): HoursCostCompany | null => cost.value?.companies.find((c) => c.companyId === id) ?? null

const rows = computed(() =>
  props.report.companies.map((c) => ({
    ...c,
    color: companyColor(c),
    delta: delta(c.seconds, c.previousSeconds),
    pct: props.report.totals.seconds ? (c.seconds / props.report.totals.seconds) * 100 : 0,
    cost: costOf(c.companyId),
  })),
)
const none = computed(() => {
  const n = props.report.noCompany
  if (!n || (!n.seconds && !n.previousSeconds)) return null
  return { ...n, delta: delta(n.seconds, n.previousSeconds), pct: props.report.totals.seconds ? (n.seconds / props.report.totals.seconds) * 100 : 0 }
})
const totalDelta = computed(() => delta(props.report.totals.seconds, props.report.totals.previousSeconds))
/** Só o que ficou nas empresas da tabela (o que ficou sem empresa está no quadro de custo). */
const costTotal = computed(() => cost.value?.allocatedCents ?? 0)
const prevName = computed(() => monthLabel(props.report.previousMonth).split(' ')[0])

const deltaIcon = (d: Delta) => (d.dir === 'up' ? ArrowUpRight : d.dir === 'down' ? ArrowDownRight : d.dir === 'flat' ? Minus : null)

function launchLabel(c: HoursCostCompany | null): { text: string; tone: '' | 'warn' | 'ok' } {
  const l = c?.launch
  if (!c || !l) return { text: '-', tone: '' }
  if (l.status === 'PAID') return { text: `Pago (${formatCents(l.amountCents)})`, tone: 'ok' }
  if (l.status === 'TRASHED') return { text: c.cents ? 'Na lixeira' : '-', tone: c.cents ? 'warn' : '' }
  if (l.status === 'PLANNED') {
    return l.upToDate
      ? { text: 'Lançado', tone: 'ok' }
      : { text: `Lançado ${formatCents(l.amountCents)}, mudou`, tone: 'warn' }
  }
  return c.cents ? { text: 'Não lançado', tone: '' } : { text: '-', tone: '' }
}
const entriesLink = (companyId: string) => ({
  name: 'finance-entries',
  query: { empresas: companyId, mes: props.report.month, q: `HORAS-${props.report.month}` },
})
</script>

<template>
  <ul v-if="compact" class="fm-cards" data-testid="hours-companies-cards">
    <li v-for="c in rows" :key="c.companyId" :data-company="c.companyId">
      <div class="fm-card is-static">
        <div class="fm-card__line">
          <span class="fh-company" :style="{ '--fh-c': c.color }">
            <span class="fh-swatch" aria-hidden="true" />
            <span class="fh-company__name">{{ c.name }}</span>
            <span v-if="c.scope === 'own'" class="fh-tag">Só as suas horas</span>
          </span>
          <strong class="mk-num">{{ fmtHours(c.seconds) }}</strong>
        </div>
        <span class="fh-bar" :style="{ '--fh-c': c.color }" aria-hidden="true"><span :style="{ width: `${c.pct}%` }" /></span>
        <div class="fm-card__meta">
          <span>{{ share(c.seconds, report.totals.seconds) }} do mês</span>
          <span class="fh-delta" :class="`is-${c.delta.dir}`">
            <component :is="deltaIcon(c.delta)" v-if="deltaIcon(c.delta)" :size="12" aria-hidden="true" />{{ c.delta.text }}
          </span>
          <span>{{ c.people === 1 ? '1 pessoa' : `${c.people} pessoas` }}</span>
          <span v-if="c.cost?.cents">Custo {{ formatCents(c.cost.cents) }}</span>
          <span v-if="c.cost?.launch" :class="`fh-launch is-${launchLabel(c.cost).tone}`">{{ launchLabel(c.cost).text }}</span>
        </div>
      </div>
    </li>
    <li v-if="none" data-company="none">
      <div class="fm-card is-static">
        <div class="fm-card__line">
          <span class="fh-company">
            <span class="fh-swatch is-none" aria-hidden="true" />
            <span class="fh-company__name">Sem empresa</span>
            <span class="fh-tag">Só as suas horas</span>
          </span>
          <strong class="mk-num">{{ fmtHours(none.seconds) }}</strong>
        </div>
        <div class="fm-card__meta">
          <span class="fh-delta" :class="`is-${none.delta.dir}`">{{ none.delta.text }}</span>
        </div>
      </div>
    </li>
    <li class="fm-card__total">
      <span>Total {{ fmtHours(report.totals.seconds) }}</span>
      <span class="fh-delta" :class="`is-${totalDelta.dir}`">{{ totalDelta.text }}</span>
      <span v-if="cost">Custo {{ formatCents(costTotal) }}</span>
    </li>
  </ul>

  <div v-else class="fm-table-wrap fh-companies-wrap">
    <table class="mk-table fin-table fh-companies" data-testid="hours-companies">
      <thead>
        <tr>
          <th>Empresa</th>
          <th class="mk-num">Horas</th>
          <th class="fh-col-share">Parte do mês</th>
          <th class="mk-num">Sobre {{ prevName }}</th>
          <th class="mk-num">Pessoas</th>
          <th v-if="cost" class="mk-num">Custo estimado</th>
          <th v-if="cost">No financeiro</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="c in rows" :key="c.companyId" class="is-static" :data-company="c.companyId">
          <td>
            <span class="fh-company" :style="{ '--fh-c': c.color }">
              <span class="fh-swatch" aria-hidden="true" />
              <span class="fh-company__name">{{ c.name }}</span>
              <span v-if="c.scope === 'own'" class="fh-tag" title="Você não tem papel no financeiro desta empresa: aparecem só as suas horas">Só as suas horas</span>
            </span>
          </td>
          <td class="mk-num fh-strong" data-col="hours">{{ fmtHours(c.seconds) }}</td>
          <td class="fh-col-share">
            <span class="fh-share">
              <span class="fh-bar" :style="{ '--fh-c': c.color }" aria-hidden="true"><span :style="{ width: `${c.pct}%` }" /></span>
              <span class="mk-num">{{ share(c.seconds, report.totals.seconds) }}</span>
            </span>
          </td>
          <td class="mk-num" data-col="delta">
            <span class="fh-delta" :class="`is-${c.delta.dir}`" :title="`${fmtHours(c.previousSeconds)} no mês anterior`">
              <component :is="deltaIcon(c.delta)" v-if="deltaIcon(c.delta)" :size="12" aria-hidden="true" />{{ c.delta.text }}
            </span>
          </td>
          <td class="mk-num">{{ c.people || '-' }}</td>
          <td v-if="cost" class="mk-num" data-col="cost">{{ c.cost?.cents ? formatCents(c.cost.cents) : '-' }}</td>
          <td v-if="cost" data-col="launch">
            <RouterLink
              v-if="c.cost?.launch?.entryId && c.cost.launch.status !== 'TRASHED'"
              class="fh-launch fm-link"
              :class="`is-${launchLabel(c.cost).tone}`"
              :to="entriesLink(c.companyId)"
            >
              {{ launchLabel(c.cost).text }}
            </RouterLink>
            <span v-else class="fh-launch" :class="`is-${launchLabel(c.cost).tone}`">{{ launchLabel(c.cost).text }}</span>
          </td>
        </tr>
        <tr v-if="none" class="is-static" data-company="none">
          <td>
            <span class="fh-company">
              <span class="fh-swatch is-none" aria-hidden="true" />
              <span class="fh-company__name">Sem empresa</span>
              <span class="fh-tag" title="Horas registradas sem empresa no Meu tempo">Só as suas horas</span>
            </span>
          </td>
          <td class="mk-num fh-strong">{{ fmtHours(none.seconds) }}</td>
          <td class="fh-col-share">
            <span class="fh-share">
              <span class="fh-bar" aria-hidden="true"><span class="is-none" :style="{ width: `${none.pct}%` }" /></span>
              <span class="mk-num">{{ share(none.seconds, report.totals.seconds) }}</span>
            </span>
          </td>
          <td class="mk-num"><span class="fh-delta" :class="`is-${none.delta.dir}`">{{ none.delta.text }}</span></td>
          <td class="mk-num">1</td>
          <td v-if="cost" class="mk-num">-</td>
          <td v-if="cost"><span class="fh-launch">-</span></td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <td>Total</td>
          <td class="mk-num" data-col="total-hours">{{ fmtHours(report.totals.seconds) }}</td>
          <td class="fh-col-share" />
          <td class="mk-num"><span class="fh-delta" :class="`is-${totalDelta.dir}`">{{ totalDelta.text }}</span></td>
          <td class="mk-num">{{ report.totals.people || '-' }}</td>
          <td v-if="cost" class="mk-num" data-col="total-cost">{{ formatCents(costTotal) }}</td>
          <td v-if="cost" />
        </tr>
      </tfoot>
    </table>
  </div>
</template>

<style scoped>
.fh-companies-wrap {
  max-height: none;
}

.fh-companies td {
  white-space: nowrap;
}

.fh-companies td:first-child {
  min-width: 180px;
  max-width: 320px;
}

.fh-strong {
  font-weight: 700;
}

.fh-col-share {
  width: 180px;
}

.fh-share {
  display: grid;
  grid-template-columns: minmax(60px, 1fr) 46px;
  align-items: center;
  gap: 8px;
}

.fh-bar > span.is-none {
  background: repeating-linear-gradient(135deg, var(--hc-none) 0 2px, transparent 2px 4px);
}

.fh-launch {
  color: var(--text-3);
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
}

.fh-launch.is-ok {
  color: var(--text-2);
}

.fh-launch.is-warn {
  color: var(--due-soon);
}

.fm-card.is-static {
  cursor: default;
}

.fm-card .fh-bar {
  margin: 2px 0;
}

tfoot td {
  background: var(--surface-2);
  font-weight: 700;
}
</style>
