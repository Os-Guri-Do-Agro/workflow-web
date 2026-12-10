<script setup lang="ts">
import { computed } from 'vue'
import { OctagonAlert, TriangleAlert } from 'lucide-vue-next'
import type { NoteCheck, PaymentSummary } from '@/service/finance/finance-pix'

/**
 * Sinais da nota na lista do Responsável (spec central/04): conferências que
 * pedem atenção (contagem; a frase inteira no `title` e para leitor de tela)
 * e "sem Pix" quando a nota está conferida e a pessoa não cadastrou os dados.
 */
const props = defineProps<{ checks?: NoteCheck[]; payment?: PaymentSummary | null; status: string }>()

const list = computed(() => props.checks ?? [])
const hasError = computed(() => list.value.some((c) => c.level === 'error'))
const text = computed(() => list.value.map((c) => c.message).join('\n'))
const noPix = computed(() => props.status === 'APPROVED' && props.payment !== undefined && !props.payment?.pixReady)
</script>

<template>
  <span v-if="list.length || noPix" class="nsg" data-testid="note-signals">
    <span
      v-if="list.length"
      class="nsg-chip"
      :class="{ 'is-error': hasError }"
      :title="text"
      data-testid="note-signal-checks"
    >
      <component :is="hasError ? OctagonAlert : TriangleAlert" :size="12" aria-hidden="true" />
      {{ list.length === 1 ? '1 aviso' : `${list.length} avisos` }}
      <span class="nsg-sr">: {{ text }}</span>
    </span>
    <span v-if="noPix" class="nsg-chip is-muted" title="A pessoa ainda não cadastrou a chave Pix." data-testid="note-signal-nopix">
      sem Pix
    </span>
  </span>
</template>

<style scoped>
.nsg {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-left: 6px;
  vertical-align: middle;
}

.nsg-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
  border-radius: var(--radius-xs);
  background: color-mix(in srgb, var(--warn) 10%, var(--surface));
  color: var(--text);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}

.nsg-chip svg {
  color: var(--warn);
}

.nsg-chip.is-error {
  border-color: color-mix(in srgb, var(--err) 45%, var(--border));
  background: color-mix(in srgb, var(--err) 8%, var(--surface));
}

.nsg-chip.is-error svg {
  color: var(--err);
}

.nsg-chip.is-muted {
  border-color: var(--border);
  background: var(--surface-2);
  color: var(--text-2);
}

.nsg-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
