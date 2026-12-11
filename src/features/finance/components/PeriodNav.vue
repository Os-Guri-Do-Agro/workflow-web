<script setup lang="ts">
import { computed, ref, useSlots } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { usePhoneViewport } from '@/composables/usePhoneViewport'

/**
 * Mês, competência ou ano com setas e o atalho de volta ao atual.
 *
 * Menu do período (spec central/15, C2): com o slot `menu`, o rótulo vira um
 * botão que abre o menu do mês (atalhos e "Outro período"), num popover no
 * computador e numa folha de baixo no celular. O slot recebe `close`. Sem o
 * slot, é como sempre (o rótulo é texto).
 */
const props = withDefaults(
  defineProps<{
    label: string
    prevLabel?: string
    nextLabel?: string
    current?: boolean
    currentText?: string
    groupLabel?: string
    /** Nome do menu do período (título da folha e rótulo do popover). */
    menuLabel?: string
  }>(),
  {
    prevLabel: 'Mês anterior',
    nextLabel: 'Próximo mês',
    current: true,
    currentText: 'Este mês',
    groupLabel: 'Período',
    menuLabel: 'Escolher o período',
  },
)

const emit = defineEmits<{ prev: []; next: []; today: [] }>()

const slots = useSlots()
const hasMenu = computed(() => !!slots.menu)
const isPhone = usePhoneViewport()
const open = ref(false)
function close() {
  open.value = false
}
const pickLabel = computed(() => `${props.label}. ${props.menuLabel}`)
</script>

<template>
  <div class="fm-period" :class="{ 'has-menu': hasMenu }" role="group" :aria-label="groupLabel" data-testid="period-nav">
    <button type="button" class="mk-icon-btn" :aria-label="prevLabel" :title="prevLabel" @click="emit('prev')">
      <ChevronLeft :size="18" aria-hidden="true" />
    </button>

    <!-- Computador: o rótulo abre o menu do mês num popover -->
    <PopoverRoot v-if="hasMenu && !isPhone" v-model:open="open">
      <PopoverTrigger as-child>
        <button type="button" class="fm-period__label fm-period__pick" :aria-label="pickLabel" :title="menuLabel" data-testid="period-menu">
          <span aria-live="polite">{{ label }}</span>
          <ChevronDown :size="14" class="fm-period__chev" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          class="fm-period-pop"
          side="bottom"
          align="center"
          :side-offset="6"
          :collision-padding="12"
          :aria-label="menuLabel"
          data-testid="period-menu-panel"
        >
          <slot name="menu" :close="close" />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <!-- Celular: o mesmo menu numa folha de baixo -->
    <template v-else-if="hasMenu">
      <button
        type="button"
        class="fm-period__label fm-period__pick"
        :aria-label="pickLabel"
        aria-haspopup="dialog"
        :aria-expanded="open"
        data-testid="period-menu"
        @click="open = true"
      >
        <span aria-live="polite">{{ label }}</span>
        <ChevronDown :size="14" class="fm-period__chev" aria-hidden="true" />
      </button>
      <BottomSheet v-model:open="open" :label="menuLabel">
        <template #header><h2 class="fm-period-sheet__title">{{ menuLabel }}</h2></template>
        <div class="fm-period-sheet" data-testid="period-menu-panel">
          <slot name="menu" :close="close" />
        </div>
      </BottomSheet>
    </template>

    <strong v-else class="fm-period__label" aria-live="polite">{{ label }}</strong>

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

/* O rótulo que abre o menu: cara de texto, com a seta discreta e o fundo no hover. */
.fm-period__pick {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 32px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--text);
  font-family: inherit;
  cursor: pointer;
}

.fm-period__pick:hover,
.fm-period__pick[data-state='open'] {
  border-color: var(--border);
  background: var(--surface-2);
}

.fm-period__pick:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.fm-period__chev {
  flex-shrink: 0;
  color: var(--text-3);
  transition: transform var(--motion-fast) var(--motion-ease);
}

.fm-period__pick[data-state='open'] .fm-period__chev {
  transform: rotate(180deg);
}

.fm-period__today {
  margin-left: 4px;
}

.fm-period-sheet__title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

@media (prefers-reduced-motion: reduce) {
  .fm-period__chev {
    transition: none;
  }
}

@media (max-width: 640px) {
  .fm-period {
    width: 100%;
  }

  .fm-period__label {
    flex: 1;
    min-width: 0;
  }

  .fm-period__pick {
    min-height: 44px;
    padding: 0 4px;
  }

  .fm-period__pick > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Com o menu, "Este mês" mora nele: a linha do mês não quebra no celular. */
  .fm-period.has-menu .fm-period__today {
    display: none;
  }
}
</style>
