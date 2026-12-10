<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle, Info } from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import type { HoursCost, HoursReport } from '@/service/finance/finance-hours'
import { formatCents, monthLabel } from '../../finance-labels'
import { companyColor, firstName, fmtHours, share } from './hours-format'

/**
 * Custo estimado (só para o Responsável): de onde vem a conta, pessoa por
 * pessoa, e o que ficou de fora. O valor combinado de cada pessoa é dividido
 * pelas horas dela em cada empresa; "Outras empresas" junta as que você não
 * vê no financeiro (sem nome), "Sem empresa" as horas registradas sem empresa.
 */
const props = defineProps<{ report: HoursReport; cost: HoursCost; compact: boolean }>()

const month = computed(() => monthLabel(props.report.month))
const companyById = computed(() => new Map(props.report.companies.map((c) => [c.companyId, c])))
/** Colunas: empresas que receberam alguma parte. */
const cols = computed(() =>
  props.report.companies.filter((c) => props.cost.people.some((p) => p.byCompany.some((b) => b.companyId === c.companyId && b.cents > 0))),
)
const hasOther = computed(() => props.cost.otherCompaniesCents > 0)
const hasNone = computed(() => props.cost.noCompanyCents > 0)
const hasNoHours = computed(() => props.cost.noHoursCents > 0)
const colorOf = (id: string) => {
  const c = companyById.value.get(id)
  return c ? companyColor(c) : 'var(--hc-other)'
}
const totalOf = (id: string) => props.cost.companies.find((c) => c.companyId === id)?.cents ?? 0

const rows = computed(() =>
  props.cost.people.map((p) => ({
    ...p,
    by: new Map(p.byCompany.map((b) => [b.companyId, b])),
    from: p.sources.map((s) => s.companyName).join(', '),
  })),
)

const names = (list: { name: string; isMe: boolean }[]) => {
  const parts = list.map((p) => (p.isMe ? `${firstName(p.name)} (você)` : firstName(p.name)))
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}` : (parts[0] ?? '')
}

/** O que falta para a conta ficar completa, em frases que dizem o que fazer. */
const gaps = computed(() => {
  const out: { key: string; tone: 'warn' | 'info'; text: string; link?: { to: object; label: string } }[] = []
  const noAmount = props.cost.withoutAmount.filter((w) => w.reason === 'NO_AMOUNT')
  if (noAmount.length) {
    const sec = noAmount.reduce((a, w) => a + w.seconds, 0)
    out.push({
      key: 'no-amount',
      tone: 'warn',
      text: `${names(noAmount)} ${noAmount.length === 1 ? 'envia' : 'enviam'} nota sem valor combinado: ${fmtHours(sec)} ficaram fora da conta.`,
      link: { to: { name: 'finance-settings', query: { aba: 'equipe' } }, label: 'Preencher na Equipe' },
    })
  }
  const notInvoicing = props.cost.withoutAmount.filter((w) => w.reason === 'NOT_INVOICING')
  if (notInvoicing.length) {
    const sec = notInvoicing.reduce((a, w) => a + w.seconds, 0)
    out.push({
      key: 'not-invoicing',
      tone: 'info',
      text: `${names(notInvoicing)} não ${notInvoicing.length === 1 ? 'envia' : 'enviam'} nota nas suas empresas: ${fmtHours(sec)} sem custo na conta.`,
    })
  }
  for (const p of props.cost.people) {
    if (p.noCompany.cents) {
      out.push({
        key: `none-${p.userId}`,
        tone: 'warn',
        text: `${p.isMe ? 'Você registrou' : `${firstName(p.name)} registrou`} ${fmtHours(p.noCompany.seconds)} sem empresa em ${month.value}: ${formatCents(p.noCompany.cents)} não foram para empresa nenhuma.${p.isMe ? '' : ' Dá para corrigir no Meu tempo dela.'}`,
        link: p.isMe ? { to: { name: 'time' }, label: 'Abrir Meu tempo' } : undefined,
      })
    }
    if (p.unallocatedCents) {
      out.push({
        key: `nohours-${p.userId}`,
        tone: 'warn',
        text: `${p.isMe ? 'Você não registrou' : `${firstName(p.name)} não registrou`} horas em ${month.value}: ${formatCents(p.unallocatedCents)} ficaram sem empresa.`,
      })
    }
  }
  if (hasOther.value) {
    out.push({
      key: 'other',
      tone: 'info',
      text: `${formatCents(props.cost.otherCompaniesCents)} ficaram em empresas em que você não tem papel no financeiro (aparecem juntas, sem o nome).`,
    })
  }
  return out
})
</script>

<template>
  <section class="mk-panel fh-cost" aria-labelledby="fh-cost-title" data-testid="hours-cost">
    <header class="mk-panel__head">
      <h2 id="fh-cost-title" class="fm-section-title">Custo estimado por pessoa</h2>
      <span class="fh-panel-head-meta">{{ formatCents(cost.amountCents) }} combinados</span>
    </header>
    <div class="mk-panel__body fh-cost__body">
      <div class="fm-note" data-testid="hours-cost-how">
        <Info :size="16" aria-hidden="true" />
        <p>
          <strong>Como a conta é feita.</strong>
          O valor combinado de cada pessoa (Configurações, Equipe) é dividido pelas horas dela em cada empresa em {{ month }}.
          Entram os valores das empresas em que você é Responsável, de quem envia nota. O Nevo usa o valor combinado de hoje: mudar o combinado muda também a conta dos meses anteriores.
          Só quem é Responsável vê esta parte; a Leitura vê as horas.
        </p>
      </div>

      <p v-if="!cost.people.length" class="fm-sub fh-cost__empty" data-testid="hours-cost-empty">
        Ninguém das suas empresas tem valor combinado. Preencha em
        <RouterLink class="fm-link" :to="{ name: 'finance-settings', query: { aba: 'equipe' } }">Configurações, Equipe</RouterLink>
        para ver o custo de cada empresa.
      </p>

      <ul v-else-if="compact" class="fm-cards" data-testid="hours-cost-cards">
        <li v-for="p in rows" :key="p.userId" :data-person="p.userId">
          <div class="fm-card is-static">
            <div class="fm-card__line">
              <span class="fh-person">
                <PersonAvatar :id="p.userId" :name="p.name" :size="24" decorative />
                <span class="fh-person__name">{{ p.name }}</span>
                <span v-if="p.isMe" class="fh-me">você</span>
              </span>
              <strong class="mk-num">{{ formatCents(p.amountCents) }}</strong>
            </div>
            <div class="fm-card__meta">
              <span>Combinado em {{ p.from }}</span>
              <span>{{ fmtHours(p.totalSeconds) }} no mês</span>
            </div>
            <ul class="fh-cost__split">
              <li v-for="b in p.byCompany" :key="b.companyId">
                <span class="fh-company" :style="{ '--fh-c': colorOf(b.companyId) }"><span class="fh-swatch" aria-hidden="true" />{{ companyById.get(b.companyId)?.name }}</span>
                <span class="mk-num">{{ formatCents(b.cents) }} <span class="fm-sub">{{ share(b.seconds, p.totalSeconds) }}</span></span>
              </li>
              <li v-if="p.otherCompanies.cents">
                <span class="fh-company"><span class="fh-swatch" aria-hidden="true" />Outras empresas</span>
                <span class="mk-num">{{ formatCents(p.otherCompanies.cents) }}</span>
              </li>
              <li v-if="p.noCompany.cents">
                <span class="fh-company"><span class="fh-swatch is-none" aria-hidden="true" />Sem empresa</span>
                <span class="mk-num">{{ formatCents(p.noCompany.cents) }}</span>
              </li>
              <li v-if="p.unallocatedCents">
                <span class="fh-company">Sem horas no mês</span>
                <span class="mk-num">{{ formatCents(p.unallocatedCents) }}</span>
              </li>
            </ul>
          </div>
        </li>
      </ul>

      <div v-else class="fm-table-wrap fh-cost-wrap">
        <table class="mk-table fin-table fh-cost-table" data-testid="hours-cost-table">
          <thead>
            <tr>
              <th class="fh-people__first">Pessoa</th>
              <th class="mk-num">Valor combinado</th>
              <th class="mk-num">Horas no mês</th>
              <th v-for="c in cols" :key="c.companyId" class="mk-num">
                <span class="fh-col-head" :style="{ '--fh-c': colorOf(c.companyId) }"><span class="fh-swatch" aria-hidden="true" />{{ c.name }}</span>
              </th>
              <th v-if="hasOther" class="mk-num">Outras empresas</th>
              <th v-if="hasNone" class="mk-num"><span class="fh-col-head"><span class="fh-swatch is-none" aria-hidden="true" />Sem empresa</span></th>
              <th v-if="hasNoHours" class="mk-num">Sem horas no mês</th>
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
              <td class="mk-num" data-col="amount">
                <span class="fh-amount">{{ formatCents(p.amountCents) }}</span>
                <span class="fm-sub fh-from">em {{ p.from }}</span>
              </td>
              <td class="mk-num">{{ fmtHours(p.totalSeconds) }}</td>
              <td v-for="c in cols" :key="c.companyId" class="mk-num" :data-cell="c.companyId">
                <template v-if="p.by.get(c.companyId)?.cents">
                  <span class="fh-amount">{{ formatCents(p.by.get(c.companyId)!.cents) }}</span>
                  <span class="fm-sub fh-from">{{ fmtHours(p.by.get(c.companyId)!.seconds) }} · {{ share(p.by.get(c.companyId)!.seconds, p.totalSeconds) }}</span>
                </template>
                <span v-else class="fin-muted">-</span>
              </td>
              <td v-if="hasOther" class="mk-num">
                <template v-if="p.otherCompanies.cents">
                  <span class="fh-amount">{{ formatCents(p.otherCompanies.cents) }}</span>
                  <span class="fm-sub fh-from">{{ fmtHours(p.otherCompanies.seconds) }}</span>
                </template>
                <span v-else class="fin-muted">-</span>
              </td>
              <td v-if="hasNone" class="mk-num">
                <template v-if="p.noCompany.cents">
                  <span class="fh-amount">{{ formatCents(p.noCompany.cents) }}</span>
                  <span class="fm-sub fh-from">{{ fmtHours(p.noCompany.seconds) }}</span>
                </template>
                <span v-else class="fin-muted">-</span>
              </td>
              <td v-if="hasNoHours" class="mk-num">
                <span v-if="p.unallocatedCents" class="fh-amount">{{ formatCents(p.unallocatedCents) }}</span>
                <span v-else class="fin-muted">-</span>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td class="mk-num" data-col="total-amount">{{ formatCents(cost.amountCents) }}</td>
              <td />
              <td v-for="c in cols" :key="c.companyId" class="mk-num" :data-total="c.companyId">{{ formatCents(totalOf(c.companyId)) }}</td>
              <td v-if="hasOther" class="mk-num">{{ formatCents(cost.otherCompaniesCents) }}</td>
              <td v-if="hasNone" class="mk-num">{{ formatCents(cost.noCompanyCents) }}</td>
              <td v-if="hasNoHours" class="mk-num">{{ formatCents(cost.noHoursCents) }}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <ul v-if="gaps.length" class="fh-gaps" aria-label="O que falta na conta" data-testid="hours-gaps">
        <li v-for="g in gaps" :key="g.key" :class="`is-${g.tone}`" :data-gap="g.key">
          <component :is="g.tone === 'warn' ? AlertTriangle : Info" :size="15" aria-hidden="true" />
          <span>
            {{ g.text }}
            <RouterLink v-if="g.link" class="fm-link" :to="g.link.to">{{ g.link.label }}</RouterLink>
          </span>
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.fh-cost__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.fh-cost__empty {
  margin: 0;
  font-size: 13px;
}

.fh-cost-wrap {
  max-height: min(70vh, 640px);
}

.fh-cost-table th,
.fh-cost-table td {
  white-space: nowrap;
  vertical-align: top;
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

.fh-cost-table tbody tr:hover .fh-people__first {
  background: var(--surface-2);
}

.fh-col-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.fh-amount {
  display: block;
  font-weight: 600;
}

.fh-from {
  display: block;
  font-size: 11.5px;
}

tfoot td {
  background: var(--surface-2);
  font-weight: 700;
}

.fh-cost__split {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
}

.fh-cost__split li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.fm-card.is-static {
  cursor: default;
}

.fh-gaps {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fh-gaps li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.45;
}

.fh-gaps li svg {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--text-3);
}

.fh-gaps li.is-warn {
  border-color: color-mix(in srgb, var(--warn) 45%, var(--border));
  background: color-mix(in srgb, var(--warn) 9%, var(--surface));
  color: var(--text);
}

.fh-gaps li.is-warn svg {
  color: var(--warn);
}
</style>
