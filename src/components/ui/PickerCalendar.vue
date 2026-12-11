<script setup lang="ts">
/**
 * Calendário do DateField (spec central/15, D6): popover no computador, folha
 * no celular. Peça interna; o DateField é quem guarda o dia em destaque e
 * trata o teclado.
 *
 * - Semana de domingo a sábado, nomes em pt-BR, sempre 6 linhas (a altura
 *   não pula de um mês para o outro).
 * - Dia fora de `min`/`max` aparece riscado e não se escolhe.
 * - Atalhos Hoje, Amanhã e Próxima segunda; Limpar só quando pode ficar vazio.
 *   No computador ficam numa coluna à esquerda; no celular, em fichas embaixo.
 * - Clique no título ("Dezembro de 2026") troca para a grade de meses.
 */
import { computed } from 'vue'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import PickerMonths from './PickerMonths.vue'
import {
  WEEKDAY_NAMES,
  WEEKDAY_SHORT,
  addDays,
  addMonths,
  calendarDays,
  capitalize,
  clampToRange,
  daysInMonth,
  longDateLabel,
  monthTitle,
  nextMonday,
  rangeOf,
  splitIsoDate,
  splitIsoMonth,
  toIsoDate,
  toIsoMonth,
} from './date-field-core'

const props = withDefaults(
  defineProps<{
    /** Dia em destaque ('YYYY-MM-DD'): o mês à vista sai dele. */
    active: string
    /** Dia gravado ('' sem data). */
    selected: string
    today: string
    min?: string | null
    max?: string | null
    /** id da grade; cada dia é `${idBase}-${data}`. */
    idBase: string
    variant: 'popover' | 'sheet'
    /** Mostra o contorno do dia em destaque (a pessoa está no teclado). */
    showActive: boolean
    view: 'days' | 'months'
    clearable: boolean
  }>(),
  { min: null, max: null },
)

const emit = defineEmits<{
  pick: [value: string]
  clear: []
  'update:active': [value: string]
  'update:view': [value: 'days' | 'months']
  key: [event: KeyboardEvent]
  keyFocus: []
}>()

const parts = computed(() => splitIsoDate(props.active) ?? splitIsoDate(props.today) ?? { year: 2000, month: 1, day: 1 })
const title = computed(() => monthTitle(parts.value.year, parts.value.month))
const firstOfMonth = computed(() => toIsoDate(parts.value.year, parts.value.month, 1))
const weeks = computed(() => {
  const days = calendarDays(parts.value.year, parts.value.month)
  return Array.from({ length: 6 }, (_, i) => days.slice(i * 7, i * 7 + 7))
})

const isDisabled = (iso: string) => rangeOf(iso, props.min, props.max) !== 'ok'
const isOutside = (iso: string) => iso.slice(0, 7) !== firstOfMonth.value.slice(0, 7)
const cellId = (iso: string) => `${props.idBase}-${iso}`
const dayNumber = (iso: string) => Number(iso.slice(8, 10))

// O mês anterior (ou o seguinte) inteiro fora do limite: a seta apaga.
const canPrev = computed(() => !props.min || addDays(firstOfMonth.value, -1) >= props.min)
const canNext = computed(() => !props.max || addMonths(firstOfMonth.value, 1) <= props.max)

function shift(months: number) {
  emit('update:active', clampToRange(addMonths(props.active, months), props.min, props.max))
}

function onDay(iso: string) {
  if (!isDisabled(iso)) emit('pick', iso)
}

const presets = computed(() =>
  [
    { key: 'today', label: 'Hoje', value: props.today },
    { key: 'tomorrow', label: 'Amanhã', value: addDays(props.today, 1) },
    { key: 'monday', label: 'Próxima segunda', value: nextMonday(props.today) },
  ].map((p) => ({ ...p, disabled: isDisabled(p.value), title: capitalize(longDateLabel(p.value)) })),
)

// ── Visão de meses ──
const monthMin = computed(() => (props.min ? props.min.slice(0, 7) : null))
const monthMax = computed(() => (props.max ? props.max.slice(0, 7) : null))
const activeMonth = computed(() => toIsoMonth(parts.value.year, parts.value.month))
const selectedMonth = computed(() => (props.selected ? props.selected.slice(0, 7) : ''))
const todayMonth = computed(() => props.today.slice(0, 7))

/** Mesmo dia no mês escolhido (31 vira o último dia de fevereiro). */
function dayIn(ym: string): string {
  const m = splitIsoMonth(ym)
  if (!m) return props.active
  const day = Math.min(parts.value.day, daysInMonth(m.year, m.month))
  return clampToRange(toIsoDate(m.year, m.month, day), props.min, props.max)
}

function onMonthActive(ym: string) {
  emit('update:active', dayIn(ym))
}

function onMonthPick(ym: string) {
  emit('update:active', dayIn(ym))
  emit('update:view', 'days')
}

function onGridFocus(event: FocusEvent) {
  if ((event.target as HTMLElement).matches(':focus-visible')) emit('keyFocus')
}
</script>

<template>
  <div class="dtf-cal" :class="`dtf-cal--${variant}`">
    <div v-if="variant === 'popover'" class="dtf-cal__presets">
      <button
        v-for="p in presets"
        :key="p.key"
        type="button"
        class="dtf-preset"
        :class="{ 'is-on': p.value === selected }"
        :disabled="p.disabled"
        :title="p.title"
        @click="emit('pick', p.value)"
      >
        {{ p.label }}
      </button>
      <span class="dtf-cal__spacer" />
      <button v-if="clearable" type="button" class="dtf-preset" :disabled="!selected" @click="emit('clear')">
        Limpar
      </button>
    </div>

    <div class="dtf-cal__main">
      <template v-if="view === 'days'">
        <div class="dtf-head">
          <button type="button" class="dtf-iconbtn" aria-label="Mês anterior" :disabled="!canPrev" @click="shift(-1)">
            <ChevronLeft :size="16" />
          </button>
          <button
            type="button"
            class="dtf-head__title"
            :aria-label="`${title}. Escolher outro mês ou ano`"
            @click="emit('update:view', 'months')"
          >
            {{ title }}
            <ChevronDown :size="13" aria-hidden="true" />
          </button>
          <button type="button" class="dtf-iconbtn" aria-label="Próximo mês" :disabled="!canNext" @click="shift(1)">
            <ChevronRight :size="16" />
          </button>
        </div>
        <table
          :id="idBase"
          class="dtf-grid"
          role="grid"
          :aria-label="title"
          :tabindex="variant === 'sheet' ? 0 : undefined"
          :aria-activedescendant="variant === 'sheet' && showActive ? cellId(active) : undefined"
          @keydown="emit('key', $event)"
          @focus="onGridFocus"
        >
          <thead>
            <tr>
              <th v-for="(w, i) in WEEKDAY_SHORT" :key="w" scope="col" :abbr="WEEKDAY_NAMES[i]">{{ w }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(week, wi) in weeks" :key="wi">
              <td
                v-for="day in week"
                :id="cellId(day)"
                :key="day"
                role="gridcell"
                class="dtf-day"
                :class="{
                  'is-outside': isOutside(day),
                  'is-today': day === today,
                  'is-selected': day === selected,
                  'is-active': showActive && day === active,
                  'is-disabled': isDisabled(day),
                }"
                :aria-selected="day === selected"
                :aria-disabled="isDisabled(day) || undefined"
                :aria-current="day === today ? 'date' : undefined"
                :aria-label="longDateLabel(day)"
                @click="onDay(day)"
              >
                <span class="dtf-day__n">{{ dayNumber(day) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
      <PickerMonths
        v-else
        :active="activeMonth"
        :selected="selectedMonth"
        :current="todayMonth"
        :min="monthMin"
        :max="monthMax"
        :id-base="idBase"
        :variant="variant"
        :show-active="showActive"
        title-action
        @update:active="onMonthActive"
        @pick="onMonthPick"
        @title="emit('update:view', 'days')"
        @key="emit('key', $event)"
        @key-focus="emit('keyFocus')"
      />
    </div>

    <div v-if="variant === 'sheet'" class="dtf-chips">
      <button
        v-for="p in presets"
        :key="p.key"
        type="button"
        class="dtf-chip"
        :class="{ 'is-on': p.value === selected }"
        :disabled="p.disabled"
        :title="p.title"
        @click="emit('pick', p.value)"
      >
        {{ p.label }}
      </button>
      <button v-if="clearable && selected" type="button" class="dtf-chip dtf-chip--clear" @click="emit('clear')">
        Limpar
      </button>
    </div>
  </div>
</template>
