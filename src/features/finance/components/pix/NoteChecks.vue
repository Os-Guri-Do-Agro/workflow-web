<script setup lang="ts">
import { computed } from 'vue'
import { OctagonAlert, TriangleAlert } from 'lucide-vue-next'
import type { NoteCheck } from '@/service/finance/finance-pix'

/**
 * Conferências da nota (spec central/04, parte b): o que bloqueia em vermelho
 * no topo, o resto como aviso. Cor só como sinal; o texto diz tudo sozinho.
 * `dense` é a versão da lista (uma linha por conferência, sem caixa).
 */
const props = withDefaults(
  defineProps<{ checks: NoteCheck[]; title?: string; dense?: boolean; live?: boolean }>(),
  { title: 'Conferências', dense: false, live: false },
)

const sorted = computed(() => [...props.checks].sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1)))
const errors = computed(() => props.checks.filter((c) => c.level === 'error').length)
const summary = computed(() => {
  const warns = props.checks.length - errors.value
  const parts: string[] = []
  if (errors.value) parts.push(errors.value === 1 ? '1 impede o envio' : `${errors.value} impedem o envio`)
  if (warns) parts.push(warns === 1 ? '1 aviso' : `${warns} avisos`)
  return parts.join(', ')
})
</script>

<template>
  <section
    v-if="checks.length"
    class="nck"
    :class="{ 'is-dense': dense, 'has-error': errors > 0 }"
    :aria-label="title"
    :aria-live="live ? 'polite' : undefined"
    data-testid="note-checks"
  >
    <header v-if="!dense" class="nck-head">
      <strong>{{ title }}</strong>
      <span class="fm-sub">{{ summary }}</span>
    </header>
    <ul class="nck-list">
      <li v-for="c in sorted" :key="c.code + c.message" class="nck-item" :class="`is-${c.level}`" :data-code="c.code">
        <component :is="c.level === 'error' ? OctagonAlert : TriangleAlert" :size="14" aria-hidden="true" class="nck-icon" />
        <span>
          <span class="nck-sr">{{ c.level === 'error' ? 'Impede o envio: ' : 'Aviso: ' }}</span>{{ c.message }}
        </span>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.nck {
  display: flex;
  flex-direction: column;
  border: 1px solid color-mix(in srgb, var(--warn) 40%, var(--border));
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--warn) 6%, var(--surface));
}

.nck.has-error {
  border-color: color-mix(in srgb, var(--err) 45%, var(--border));
}

.nck-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 12px 0;
  font-size: 13px;
}

.nck-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 8px 12px 10px;
  list-style: none;
}

.nck-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  color: var(--text);
  font-size: 13px;
  line-height: 1.45;
}

.nck-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--warn);
}

.nck-item.is-error .nck-icon {
  color: var(--err);
}

.nck-item.is-error {
  font-weight: 600;
}

.nck-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.nck.is-dense {
  border: 0;
  background: none;
}

.nck.is-dense .nck-list {
  gap: 2px;
  padding: 0;
}

.nck.is-dense .nck-item {
  font-size: 12px;
  color: var(--text-2);
}
</style>
