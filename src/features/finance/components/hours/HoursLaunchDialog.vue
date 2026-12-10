<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Send, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import type { HoursReport } from '@/service/finance/finance-hours'
import { addMonths, dayBr, formatCents, monthBounds, monthLabel, todayYmd } from '../../finance-labels'
import { companyColor } from './hours-format'

/**
 * Confirmação do "Lançar no financeiro" (Responsável): uma linha por empresa
 * em que a pessoa é Responsável e há custo no mês, com o que vai acontecer
 * (novo, atualiza o valor, volta da lixeira, já pago). Lança só as marcadas.
 */
const props = withDefaults(defineProps<{ modelValue: boolean; report: HoursReport; loading?: boolean; error?: string }>(), {
  loading: false,
  error: '',
})
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; confirm: [companyIds: string[]] }>()

const rows = computed(() => {
  const cost = props.report.cost
  if (!cost) return []
  return cost.companies
    .filter((c) => c.launch && (c.cents > 0 || (c.launch.status !== 'NONE' && c.launch.status !== 'TRASHED')))
    .map((c) => {
      const company = props.report.companies.find((x) => x.companyId === c.companyId)
      const l = c.launch!
      let note = 'Novo lançamento'
      let can = c.cents > 0
      if (l.status === 'PAID') {
        note = `Já pago (${formatCents(l.amountCents)}): não muda`
        can = false
      } else if (l.status === 'PLANNED' && l.upToDate) {
        note = 'Já lançado com este valor'
        can = false
      } else if (l.status === 'PLANNED') {
        note = c.cents > 0 ? `Lançado ${formatCents(l.amountCents)}: o valor passa a ser o de agora` : 'Sem custo agora: apague em Lançamentos se não vale mais'
        can = c.cents > 0
      } else if (l.status === 'TRASHED') {
        note = 'Está na lixeira: volta com o valor de agora'
      }
      return { id: c.companyId, name: company?.name ?? 'Empresa', color: company ? companyColor(company) : '', cents: c.cents, note, can }
    })
})

const picked = ref<string[]>([])
watch(
  () => props.modelValue,
  (open) => {
    if (open) picked.value = rows.value.filter((r) => r.can).map((r) => r.id)
  },
  { immediate: true },
)
const total = computed(() => rows.value.filter((r) => picked.value.includes(r.id)).reduce((a, r) => a + r.cents, 0))

/** Mesma regra da API: fim do mês seguinte, nunca antes de 30 dias a partir de hoje. */
const due = computed(() => {
  const endNext = monthBounds(addMonths(props.report.month, 1)).to
  const [y, m, d] = todayYmd().split('-').map(Number) as [number, number, number]
  const in30 = new Date(Date.UTC(y, m - 1, d + 30)).toISOString().slice(0, 10)
  return endNext > in30 ? endNext : in30
})
const date = computed(() => monthBounds(props.report.month).to)

function toggle(id: string, on: boolean) {
  picked.value = on ? [...new Set([...picked.value, id])] : picked.value.filter((x) => x !== id)
}
function submit() {
  if (!picked.value.length || props.loading) return
  emit('confirm', [...picked.value])
}
</script>

<template>
  <AppDialog :model-value="modelValue" label="Lançar no financeiro" size="md" :loading="loading" @update:model-value="emit('update:modelValue', $event)">
    <form class="fm-sheet fh-palette" novalidate data-testid="hours-launch-dialog" @submit.prevent="submit">
      <header class="fm-dlg-head">
        <Send :size="18" aria-hidden="true" />
        <h2>Lançar o custo de {{ monthLabel(report.month) }}</h2>
        <button type="button" class="mk-icon-btn" aria-label="Fechar" :disabled="loading" @click="emit('update:modelValue', false)"><X :size="16" /></button>
      </header>
      <div class="fm-dlg-body">
        <p class="fh-ld-lead">
          Cada empresa marcada ganha uma saída <strong>a pagar</strong> de {{ dayBr(date, true) }}, na categoria do pagamento de nota (Pessoas e prestadores),
          vencendo em {{ dayBr(due, true) }}. Lançar de novo não duplica: enquanto estiver a pagar, o valor é atualizado.
        </p>
        <ul class="fh-ld-list">
          <li v-for="r in rows" :key="r.id" :data-company="r.id">
            <label class="fh-ld-row" :class="{ 'is-off': !r.can }">
              <input
                type="checkbox"
                class="fm-check"
                :checked="picked.includes(r.id)"
                :disabled="!r.can || loading"
                @change="toggle(r.id, ($event.target as HTMLInputElement).checked)"
              />
              <span class="fh-ld-main">
                <span class="fh-company" :style="{ '--fh-c': r.color }"><span class="fh-swatch" aria-hidden="true" /><span class="fh-company__name">{{ r.name }}</span></span>
                <span class="fm-sub">{{ r.note }}</span>
              </span>
              <strong class="mk-num">{{ formatCents(r.cents) }}</strong>
            </label>
          </li>
        </ul>
        <div class="fm-note">
          <p>
            Quem tem Leitura no financeiro dessas empresas vê o valor de cada lançamento (o total da empresa, nunca o de cada pessoa).
            O pagamento das notas já entra no caixa da empresa que recebe a nota: use este lançamento para enxergar o custo de pessoas de cada empresa, como no rateio entre elas.
          </p>
        </div>
        <p v-if="error" class="mk-error" role="alert">{{ error }}</p>
      </div>
      <footer class="fm-dlg-foot">
        <span class="fh-ld-total fm-sub">{{ picked.length ? `${picked.length} ${picked.length === 1 ? 'empresa' : 'empresas'}, ${formatCents(total)}` : 'Nada marcado' }}</span>
        <button type="button" class="mk-btn mk-btn--ghost" :disabled="loading" @click="emit('update:modelValue', false)">Cancelar</button>
        <button type="submit" class="mk-btn mk-btn--primary" :disabled="loading || !picked.length" data-testid="hours-launch-confirm">
          {{ loading ? 'Lançando...' : 'Lançar' }}
        </button>
      </footer>
    </form>
  </AppDialog>
</template>

<style scoped>
.fh-ld-lead {
  margin: 0;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.5;
}

.fh-ld-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.fh-ld-list li + li {
  border-top: 1px solid var(--border);
}

.fh-ld-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 8px 12px;
  cursor: pointer;
}

.fh-ld-row.is-off {
  cursor: default;
  opacity: 0.7;
}

.fh-ld-main {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.fh-ld-total {
  margin-right: auto;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 640px) {
  .fh-ld-total {
    display: none;
  }
}
</style>
