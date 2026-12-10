<script setup lang="ts">
import { computed } from 'vue'
import { MODES, type ModeId } from '@/config/nav-catalog'

/**
 * Placa de cor SÓLIDA do modo com o ícone dele (spec central/01, M6 e M7): a
 * mesma identidade na escolha, no seletor, no lançador e no celular. A cor é
 * da paleta de tags (`var(--tag-<tom>)`, por tema), nunca hex. O ícone usa a
 * cor do fundo da página, que contrasta com o tom nos dois temas (tom escuro
 * no claro, tom claro no escuro).
 */
const props = withDefaults(defineProps<{ mode: ModeId; size?: number; radius?: string }>(), {
  size: 22,
  radius: 'var(--radius-sm)',
})

const def = computed(() => MODES[props.mode])
const iconSize = computed(() => Math.round(props.size * 0.56))
</script>

<template>
  <span
    class="mode-plate"
    :data-mode="mode"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: radius,
      background: `var(--tag-${def.tone})`,
    }"
    aria-hidden="true"
  >
    <component :is="def.icon" :size="iconSize" :stroke-width="size >= 64 ? 1.6 : 2" />
  </span>
</template>

<style scoped>
.mode-plate {
  display: inline-grid;
  place-items: center;
  flex: none;
  color: var(--bg);
}
</style>
