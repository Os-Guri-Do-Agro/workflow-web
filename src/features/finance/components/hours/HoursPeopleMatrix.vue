<script setup lang="ts">
import { computed } from 'vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import type { HoursReport } from '@/service/finance/finance-hours'
import { monthLabel } from '../../finance-labels'
import { companyColor, delta, fmtHours } from './hours-format'

/**
 * Pessoas x empresas no mês (horas). Cada linha leva a barra empilhada por
 * empresa com as mesmas cores do gráfico. Das outras pessoas aparecem só as
 * empresas em que você tem papel no financeiro; a sua linha mostra todas as
 * suas horas (inclusive sem empresa). Abaixo de 900 px vira cartões.
 */
const props = defineProps<{ report: HoursReport; compact: boolean }>()

const prevName = computed(() => monthLabel(props.report.previousMonth).split(' ')[0])
const cols = computed(() => props.report.companies.filter((c) => c.seconds > 0))
const showNone = computed(() => props.report.people.some((p) => p.noCompanySeconds > 0))
const colorOf = (id: string) => {
  const c = props.report.companies.find((x) => x.companyId === id)
  return c ? companyColor(c) : 'var(--hc-other)'
}

const rows = computed(() =>
  props.report.people.map((p) => {
    const by = new Map(p.byCompany.map((b) => [b.companyId, b.seconds]))
    const parts = cols.value
      .map((c) => ({ id: c.companyId, name: c.name, sec: by.get(c.companyId) ?? 0, color: colorOf(c.companyId) }))
      .filter((x) => x.sec > 0)
    return {
      ...p,
      by,
      parts,
      delta: delta(p.seconds, p.previousSeconds),
      partsTitle: [...parts.map((x) => `${x.name}: ${fmtHours(x.sec)}`), ...(p.noCompanySeconds ? [`Sem empresa: ${fmtHours(p.noCompanySeconds)}`] : [])].join(' · '),
    }
  }),
)
</script>

<template>
  <ul v-if="compact" class="fm-cards" data-testid="hours-people-cards">
    <li v-for="p in rows" :key="p.userId" :data-person="p.userId">
      <div class="fm-card is-static">
        <div class="fm-card__line">
          <span class="fh-person">
            <PersonAvatar :id="p.userId" :name="p.name" :size="24" decorative />
            <span class="fh-person__name">{{ p.name }}</span>
            <span v-if="p.isMe" class="fh-me">você</span>
          </span>
          <strong class="mk-num">{{ fmtHours(p.seconds) }}</strong>
        </div>
        <span class="fh-stack" role="img" :aria-label="p.partsTitle || 'Sem horas no mês'">
          <span v-for="x in p.parts" :key="x.id" :style="{ '--fh-c': x.color, flexGrow: x.sec }" />
          <span v-if="p.noCompanySeconds" class="is-none" :style="{ flexGrow: p.noCompanySeconds }" />
        </span>
        <div class="fm-card__meta">
          <span v-for="x in p.parts" :key="x.id">{{ x.name }} {{ fmtHours(x.sec) }}</span>
          <span v-if="p.noCompanySeconds">Sem empresa {{ fmtHours(p.noCompanySeconds) }}</span>
          <span class="fh-delta" :class="`is-${p.delta.dir}`">{{ p.delta.text }}</span>
        </div>
      </div>
    </li>
  </ul>

  <div v-else class="fm-table-wrap fh-people-wrap">
    <table class="mk-table fin-table fh-people" data-testid="hours-people">
      <thead>
        <tr>
          <th class="fh-people__first">Pessoa</th>
          <th v-for="c in cols" :key="c.companyId" class="mk-num">
            <span class="fh-col-head" :style="{ '--fh-c': colorOf(c.companyId) }"><span class="fh-swatch" aria-hidden="true" />{{ c.name }}</span>
          </th>
          <th v-if="showNone" class="mk-num"><span class="fh-col-head"><span class="fh-swatch is-none" aria-hidden="true" />Sem empresa</span></th>
          <th class="mk-num">Total</th>
          <th class="mk-num">Sobre {{ prevName }}</th>
          <th class="fh-people__split">Divisão</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in rows" :key="p.userId" class="is-static" :data-person="p.userId">
          <th class="fh-people__first" scope="row">
            <span class="fh-person">
              <PersonAvatar :id="p.userId" :name="p.name" :size="22" decorative />
              <span class="fh-person__name">{{ p.name }}</span>
              <span v-if="p.isMe" class="fh-me">você</span>
            </span>
          </th>
          <td v-for="c in cols" :key="c.companyId" class="mk-num" :class="{ 'fin-muted': !p.by.get(c.companyId) }" :data-cell="c.companyId">
            {{ fmtHours(p.by.get(c.companyId) ?? 0) }}
          </td>
          <td v-if="showNone" class="mk-num" :class="{ 'fin-muted': !p.noCompanySeconds }">{{ fmtHours(p.noCompanySeconds) }}</td>
          <td class="mk-num fh-strong" data-col="total">{{ fmtHours(p.seconds) }}</td>
          <td class="mk-num">
            <span class="fh-delta" :class="`is-${p.delta.dir}`" :title="`${fmtHours(p.previousSeconds)} no mês anterior`">{{ p.delta.text }}</span>
          </td>
          <td class="fh-people__split">
            <span class="fh-stack" role="img" :aria-label="p.partsTitle || 'Sem horas no mês'" :title="p.partsTitle">
              <span v-for="x in p.parts" :key="x.id" :style="{ '--fh-c': x.color, flexGrow: x.sec }" />
              <span v-if="p.noCompanySeconds" class="is-none" :style="{ flexGrow: p.noCompanySeconds }" />
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.fh-people-wrap {
  max-height: min(70vh, 640px);
}

.fh-people th,
.fh-people td {
  white-space: nowrap;
}

.fh-people__first {
  position: sticky;
  left: 0;
  z-index: 1;
  min-width: 170px;
  background: var(--surface);
  text-align: left;
  font-weight: 600;
}

thead .fh-people__first {
  z-index: 3;
}

.fh-people tbody tr:hover .fh-people__first {
  background: var(--surface-2);
}

.fh-col-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.fh-people__split {
  min-width: 140px;
  width: 22%;
}

.fh-strong {
  font-weight: 700;
}

.fm-card.is-static {
  cursor: default;
}

.fm-card .fh-stack {
  margin: 4px 0 2px;
}
</style>
