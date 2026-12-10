<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'

/** Mês, competência ou ano com setas e o atalho de volta ao atual. */
withDefaults(
  defineProps<{
    label: string
    prevLabel?: string
    nextLabel?: string
    current?: boolean
    currentText?: string
    groupLabel?: string
  }>(),
  {
    prevLabel: 'Mês anterior',
    nextLabel: 'Próximo mês',
    current: true,
    currentText: 'Este mês',
    groupLabel: 'Período',
  },
)

const emit = defineEmits<{ prev: []; next: []; today: [] }>()
</script>

<template>
  <div class="fm-period" role="group" :aria-label="groupLabel" data-testid="period-nav">
    <button type="button" class="mk-icon-btn" :aria-label="prevLabel" :title="prevLabel" @click="emit('prev')">
      <ChevronLeft :size="18" aria-hidden="true" />
    </button>
    <strong class="fm-period__label" aria-live="polite">{{ label }}</strong>
    <button type="button" class="mk-icon-btn" :aria-label="nextLabel" :title="nextLabel" @click="emit('next')">
      <ChevronRight :size="18" aria-hidden="true" />
    </button>
    <button v-if="!current" type="button" class="mk-btn mk-btn--ghost fm-period__today" @click="emit('today')">
      {{ currentText }}
    </button>
  </div>
</template>

<style scoped>
.fm-period {
  display: flex;
  align-items: center;
  gap: 2px;
}

.fm-period__label {
  min-width: 150px;
  font-size: 15px;
  font-weight: 700;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.fm-period__today {
  margin-left: 4px;
}

@media (max-width: 640px) {
  .fm-period {
    width: 100%;
  }

  .fm-period__label {
    flex: 1;
    min-width: 0;
  }
}
</style>
