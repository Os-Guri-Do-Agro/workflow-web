<script setup lang="ts">
/**
 * Esqueleto de carregamento (spec central/09, X5).
 *
 * Aparece só depois de `delay` ms (padrão 200): rede rápida não pisca. Até lá
 * ele já OCUPA o espaço exato (só invisível), então o conteúdo que chega não
 * empurra a tela. Desenhe o esqueleto com a forma final da tela (mesma altura
 * de linha, mesmo card) e troque pelo conteúdo no mesmo lugar.
 *
 * `delay: 0` mostra na hora (por exemplo, dentro de um diálogo que acabou de abrir).
 */
import { computed } from 'vue'
import { useDelayedFlag } from '@/composables/ux/useDelayedFlag'

const props = withDefaults(
  defineProps<{
    type?: 'row' | 'card' | 'text' | 'block'
    lines?: number
    height?: string
    /** Atraso antes de aparecer, em ms. */
    delay?: number
  }>(),
  { type: 'row', lines: 1, height: '16px', delay: 200 },
)

const visible = useDelayedFlag(true, { delay: props.delay })
const state = computed(() => (visible.value ? 'skeleton--shown' : 'skeleton--wait'))
</script>

<template>
  <!-- Um elemento raiz por tipo (sem embrulho): `class` e `style` de quem usa
       continuam caindo no mesmo elemento de antes, e `height="100%"` segue o pai. -->
  <div v-if="type === 'row'" class="skeleton-row" :class="state" aria-hidden="true">
    <div class="shimmer" :style="{ height, width: '60%' }" />
    <div class="shimmer" :style="{ height, width: '40%' }" />
  </div>
  <div v-else-if="type === 'card'" class="skeleton-card" :class="state" aria-hidden="true">
    <div class="shimmer" style="height: 40px; width: 40px; border-radius: 8px" />
    <div class="skeleton-lines">
      <div class="shimmer" style="height: 14px; width: 60%" />
      <div class="shimmer" style="height: 12px; width: 40%" />
    </div>
  </div>
  <div v-else-if="type === 'text'" class="skeleton-text" :class="state" aria-hidden="true">
    <div v-for="i in lines" :key="i" class="shimmer" :style="{ height, width: i === lines ? '60%' : '100%' }" />
  </div>
  <div v-else class="shimmer" :class="state" :style="{ height }" aria-hidden="true" />
</template>

<style scoped>
/* Invisível mas no lugar: o espaço é reservado desde o primeiro quadro. */
.skeleton--wait {
  visibility: hidden;
}

.skeleton--shown {
  animation: skeleton-in var(--motion) var(--motion-ease);
}

/* O tipo `block` é o próprio brilho: as duas animações vão juntas. */
.shimmer.skeleton--shown {
  animation:
    skeleton-in var(--motion) var(--motion-ease),
    shimmer 1.4s ease infinite;
}

@keyframes skeleton-in {
  from {
    opacity: 0;
  }
}

.shimmer {
  background: linear-gradient(
    90deg,
    var(--surface-2) 0%,
    var(--surface-3) 50%,
    var(--surface-2) 100%
  );
  background-size: 200% 100%;
  border-radius: 6px;
  animation: shimmer 1.4s ease infinite;
}

@keyframes shimmer {
  0% {
    background-position: -200% 0;
  }
  100% {
    background-position: 200% 0;
  }
}

.skeleton-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
}

.skeleton-card {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.skeleton-lines {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.skeleton-text {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

@media (prefers-reduced-motion: reduce) {
  .shimmer,
  .shimmer.skeleton--shown,
  .skeleton--shown {
    animation: none;
  }
  .shimmer {
    background: var(--surface-2);
  }
}
</style>
