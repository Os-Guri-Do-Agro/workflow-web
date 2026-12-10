<script setup lang="ts">
import { computed } from 'vue'
import { FileCheck, PencilLine } from 'lucide-vue-next'
import { sourceLabel, type ReadConfidence, type ReadSource } from '@/service/finance/finance-pix'

/**
 * A origem do valor ao lado do rótulo do campo: "lido do XML", "lido do PDF,
 * confira" ou "você mudou" (o que a pessoa trocou depois da leitura). O
 * texto basta; o ícone só acompanha.
 */
const props = defineProps<{ source: ReadSource | null; confidence?: ReadConfidence | null; edited?: boolean }>()

const text = computed(() => {
  if (props.edited) return 'você mudou'
  const base = sourceLabel(props.source)
  if (!base) return ''
  return props.confidence && props.confidence !== 'high' ? `${base}, confira` : base
})
const title = computed(() =>
  props.edited
    ? 'Você mudou o valor que veio do arquivo.'
    : props.source === 'xml'
      ? 'Lido direto do XML da nota.'
      : 'Lido do texto do PDF: confira com o arquivo.',
)
</script>

<template>
  <span v-if="text" class="rst" :class="{ 'is-edited': edited, 'is-check': !edited && confidence && confidence !== 'high' }" :title="title" data-testid="read-tag">
    <component :is="edited ? PencilLine : FileCheck" :size="12" aria-hidden="true" />
    {{ text }}
  </span>
</template>

<style scoped>
.rst {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: 6px;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

/* Cor só no ícone (sinal); o texto fica neutro para passar no contraste. */
.rst svg {
  color: var(--success);
}

.rst.is-check svg {
  color: var(--warn);
}

.rst.is-edited {
  color: var(--text-3);
  font-weight: 500;
}

.rst.is-edited svg {
  color: var(--text-3);
}
</style>
