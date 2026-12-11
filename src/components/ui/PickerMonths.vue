<script setup lang="ts">
/**
 * Grade dos 12 meses com troca de ano (spec central/15, D6). Serve ao
 * MonthField e à visão de meses do calendário do DateField (clique no título
 * do mês). Peça interna: o teclado chega pelo campo (ver `PickerField`).
 */
import { computed } from 'vue'
import { ChevronLeft, ChevronRight, ChevronUp } from 'lucide-vue-next'
import {
  MONTH_SHORT,
  addMonthsToMonth,
  capitalize,
  clampToRange,
  monthLongLabel,
  rangeOf,
  splitIsoMonth,
  toIsoMonth,
} from './date-field-core'

const props = withDefaults(
  defineProps<{
    /** Mês em destaque ('YYYY-MM'): o ano da grade sai dele. */
    active: string
    selected: string
    /** Este mês ('YYYY-MM'). */
    current: string
    min?: string | null
    max?: string | null
    /** id da grade; cada mês é `${idBase}-${ano-mês}`. */
    idBase: string
    variant: 'popover' | 'sheet'
    showActive: boolean
    /** Título do ano vira botão "voltar para os dias" (dentro do calendário). */
    titleAction?: boolean
  }>(),
  { min: null, max: null, titleAction: false },
)

const emit = defineEmits<{
  pick: [value: string]
  'update:active': [value: string]
  key: [event: KeyboardEvent]
  keyFocus: []
  title: []
}>()

const year = computed(() => splitIsoMonth(props.active)?.year ?? new Date().getFullYear())
const rows = computed(() => [0, 1, 2, 3].map((r) => [1, 2, 3].map((c) => toIsoMonth(year.value, r * 3 + c))))

const isDisabled = (ym: string) => rangeOf(ym, props.min, props.max) !== 'ok'
const cellId = (ym: string) => `${props.idBase}-${ym}`
const shortLabel = (ym: string) => capitalize(MONTH_SHORT[(splitIsoMonth(ym)?.month ?? 1) - 1] ?? '')

const canPrev = computed(() => !props.min || toIsoMonth(year.value - 1, 12) >= props.min)
const canNext = computed(() => !props.max || toIsoMonth(year.value + 1, 1) <= props.max)

function shiftYear(delta: number) {
  emit('update:active', clampToRange(addMonthsToMonth(props.active, delta * 12), props.min, props.max))
}

function onMonth(ym: string) {
  if (!isDisabled(ym)) emit('pick', ym)
}

function onGridFocus(event: FocusEvent) {
  if ((event.target as HTMLElement).matches(':focus-visible')) emit('keyFocus')
}
</script>

<template>
  <div class="dtf-months" :class="`dtf-months--${variant}`">
    <div class="dtf-head">
      <button type="button" class="dtf-iconbtn" aria-label="Ano anterior" :disabled="!canPrev" @click="shiftYear(-1)">
        <ChevronLeft :size="16" />
      </button>
      <button
        v-if="titleAction"
        type="button"
        class="dtf-head__title"
        :aria-label="`${year}. Voltar para os dias`"
        @click="emit('title')"
      >
        {{ year }}
        <ChevronUp :size="13" aria-hidden="true" />
      </button>
      <span v-else class="dtf-head__title dtf-head__title--static">{{ year }}</span>
      <button type="button" class="dtf-iconbtn" aria-label="Próximo ano" :disabled="!canNext" @click="shiftYear(1)">
        <ChevronRight :size="16" />
      </button>
    </div>
    <table
      :id="idBase"
      class="dtf-grid"
      role="grid"
      :aria-label="`Meses de ${year}`"
      :tabindex="variant === 'sheet' ? 0 : undefined"
      :aria-activedescendant="variant === 'sheet' && showActive ? cellId(active) : undefined"
      @keydown="emit('key', $event)"
      @focus="onGridFocus"
    >
      <tbody>
        <tr v-for="(row, ri) in rows" :key="ri">
          <td
            v-for="ym in row"
            :id="cellId(ym)"
            :key="ym"
            role="gridcell"
            class="dtf-month"
            :class="{
              'is-current': ym === current,
              'is-selected': ym === selected,
              'is-active': showActive && ym === active,
              'is-disabled': isDisabled(ym),
            }"
            :aria-selected="ym === selected"
            :aria-disabled="isDisabled(ym) || undefined"
            :aria-current="ym === current ? 'date' : undefined"
            :aria-label="monthLongLabel(ym)"
            @click="onMonth(ym)"
          >
            <span class="dtf-month__n">{{ shortLabel(ym) }}</span>
          </td>
        </tr>
      </tbody>
    </table>
    <slot name="footer" />
  </div>
</template>
