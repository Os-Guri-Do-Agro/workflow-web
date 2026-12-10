<script setup lang="ts">
import { computed } from 'vue'
import { Check, CircleAlert } from 'lucide-vue-next'
import type { FiscalNote } from '@/service/finance/finance-types'
import { dateTimeBr, dayBr, isoToYmd } from '../finance-labels'

/**
 * Linha do tempo da nota: Enviada, Conferida, Paga (com as datas). Devolvida
 * troca o passo "Conferida" pelo aviso, com o motivo logo abaixo (no cartão).
 */
const props = defineProps<{ note: FiscalNote }>()

/** Só o dia ("05/12") na linha; dia e hora no `title`. */
const short = (iso: string | null | undefined) => (iso ? dayBr(isoToYmd(iso)) : '')

const steps = computed(() => {
  const n = props.note
  const rejected = n.status === 'REJECTED'
  const reviewed = n.status === 'APPROVED' || n.status === 'PAID'
  return [
    { key: 'sent', label: 'Enviada', done: true, when: short(n.createdAt), full: dateTimeBr(n.createdAt), bad: false },
    rejected
      ? { key: 'rejected', label: 'Devolvida', done: true, when: short(n.reviewedAt), full: dateTimeBr(n.reviewedAt), bad: true }
      : { key: 'approved', label: 'Conferida', done: reviewed, when: reviewed ? short(n.reviewedAt) : '', full: reviewed ? dateTimeBr(n.reviewedAt) : '', bad: false },
    {
      key: 'paid',
      label: 'Paga',
      done: n.status === 'PAID',
      when: n.paidAt ? short(n.paidAt) : n.dueDate && !rejected ? `prev. ${dayBr(n.dueDate)}` : '',
      full: n.paidAt ? dayBr(isoToYmd(n.paidAt), true) : n.dueDate && !rejected ? `Previsão de pagamento: ${dayBr(n.dueDate, true)}` : '',
      bad: false,
    },
  ]
})
</script>

<template>
  <ol class="ntl" aria-label="Andamento da nota">
    <li
      v-for="s in steps"
      :key="s.key"
      class="ntl-step"
      :class="{ 'is-done': s.done, 'is-bad': s.bad }"
      :aria-current="s.done && !steps.slice(steps.indexOf(s) + 1).some((x) => x.done) ? 'step' : undefined"
    >
      <span class="ntl-dot" aria-hidden="true">
        <CircleAlert v-if="s.bad" :size="12" />
        <Check v-else-if="s.done" :size="12" />
      </span>
      <span class="ntl-text">
        <span class="ntl-label">{{ s.label }}<span class="sr-only">{{ s.done ? '' : ' (ainda não)' }}</span></span>
        <span v-if="s.when" class="ntl-when" :title="s.full">{{ s.when }}</span>
      </span>
    </li>
  </ol>
</template>

<style scoped>
.ntl {
  display: flex;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ntl-step {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 6px;
  flex: 1;
  min-width: 0;
  padding-right: 8px;
  color: var(--text-3);
}

/* traço entre os passos */
.ntl-step:not(:last-child)::after {
  content: '';
  position: absolute;
  top: 9px;
  left: 24px;
  right: 6px;
  height: 1px;
  background: var(--border);
}

.ntl-step.is-done:not(:last-child)::after {
  background: var(--text-4);
}

.ntl-dot {
  position: relative;
  z-index: 1;
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: 18px;
  height: 18px;
  border: 1px solid var(--border-strong);
  border-radius: 50%;
  background: var(--surface);
}

.ntl-step.is-done .ntl-dot {
  border-color: var(--text-2);
  background: var(--text-2);
  color: var(--surface);
}

.ntl-step.is-bad .ntl-dot {
  border-color: var(--err);
  background: var(--err);
  color: var(--surface);
}

.ntl-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding-top: 1px;
  /* o texto fica sobre o traço */
  position: relative;
  z-index: 1;
  padding-right: 4px;
  background: var(--surface);
}

.ntl-label {
  font-size: 12.5px;
  font-weight: 600;
}

.ntl-step.is-done .ntl-label {
  color: var(--text);
}

.ntl-step.is-bad .ntl-label {
  color: var(--err);
}

.ntl-when {
  overflow: hidden;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
