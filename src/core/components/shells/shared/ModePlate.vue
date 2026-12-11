<script setup lang="ts">
import { computed } from 'vue'
import { MODES, type ModeId } from '@/config/nav-catalog'

/**
 * Placa do modo com o ícone dele (spec central/01, M6 e M7): a mesma
 * identidade na escolha, no seletor, no lançador e no celular. A cor é da
 * paleta de tags (`var(--tag-<tom>)`, por tema), nunca hex.
 *
 * - `solid` (padrão): placa chapada no tom; o ícone usa a cor do fundo da
 *   página, que contrasta com o tom nos dois temas.
 * - `tint`: a cor do modo como tinta suave (14% do tom sobre a superfície) e o
 *   ícone no tom. É a do segmentado do topo e dos cartões da escolha (direção B
 *   escolhida pelo dono em 10/12): cor como sinal, não como bloco.
 */
const props = withDefaults(
  defineProps<{ mode: ModeId; size?: number; radius?: string; variant?: 'solid' | 'tint' }>(),
  {
    size: 22,
    radius: 'var(--radius-sm)',
    variant: 'solid',
  },
)

const def = computed(() => MODES[props.mode])
const iconSize = computed(() => Math.round(props.size * 0.56))
const paint = computed(() => {
  const tone = `var(--tag-${def.value.tone})`
  return props.variant === 'tint'
    ? { background: `color-mix(in srgb, ${tone} 14%, var(--surface))`, color: tone }
    : { background: tone }
})
</script>

<template>
  <span
    class="mode-plate"
    :class="`mode-plate--${variant}`"
    :data-mode="mode"
    :style="{
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: radius,
      ...paint,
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
