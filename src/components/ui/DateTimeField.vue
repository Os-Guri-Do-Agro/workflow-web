<script setup lang="ts">
/**
 * DateTimeField: data e hora num campo só (spec central/15, D6), no lugar do
 * <input type="datetime-local">. É um DateField e um TimeField lado a lado,
 * dentro de UMA caixa (a classe da tela cai nela, como no nativo).
 *
 *   <DateTimeField v-model="publishAt" class="mk-input" name="publishAt" />
 *
 * - v-model: 'YYYY-MM-DDTHH:MM' ou '' (o mesmo do nativo; valor com segundos
 *   também entra). Emite `change` junto.
 * - Como no nativo, sem as duas partes o valor é ''. Para não ficar pela
 *   metade: ao escolher o dia sem hora, a lista de horários abre em seguida, e
 *   a caixa fica marcada ("Falta o horário") se a pessoa sair sem a hora.
 * - Com o dia preenchido a hora não fica vazia; "Limpar" no calendário tira os
 *   dois. Colar "15/12/2026 14:30" ou "2026-12-15T14:30" no dia preenche os dois.
 * - `min`/`max` no formato do valor: o dia limita sempre; a hora, só no dia do
 *   limite. `step` (segundos) vale para a lista de horários.
 * - `class`/`style` na caixa; id, aria-label e data-* no input do dia; `name`
 *   num <input hidden> com o valor inteiro. A raiz tem `data-datetime-field`.
 */
import { computed, nextTick, onMounted, ref, useAttrs, watch, type StyleValue } from 'vue'
import DateField from './DateField.vue'
import TimeField from './TimeField.vue'
import { dateTimeLimits, joinDateTime, splitDateTime } from './date-field-core'
import { fieldLabelOf, isAriaTrue } from './date-field-state'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue?: string | null
    min?: string | null
    max?: string | null
    /** Passo da lista de horários, em segundos (como o nativo). */
    step?: number | string | null
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    clearable?: boolean
  }>(),
  {
    modelValue: '',
    min: null,
    max: null,
    step: null,
    disabled: false,
    readonly: false,
    required: false,
    clearable: true,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: [value: string]
}>()

const attrs = useAttrs()
const dateField = ref<InstanceType<typeof DateField> | null>(null)
const timeField = ref<InstanceType<typeof TimeField> | null>(null)

const date = ref('')
const time = ref('')

function normalized(value: string | null | undefined): string {
  const parts = splitDateTime(value)
  return joinDateTime(parts.date, parts.time)
}

// Valor que muda por fora entra nas duas partes. O que está pela metade (dia
// sem hora) vale '' e não é apagado por um v-model que continua ''.
watch(
  () => props.modelValue,
  (value) => {
    if (normalized(value) === joinDateTime(date.value, time.value)) return
    const parts = splitDateTime(value)
    date.value = parts.date
    time.value = parts.time
  },
  { immediate: true },
)

function sync() {
  const value = joinDateTime(date.value, time.value)
  if (value === normalized(props.modelValue)) return
  emit('update:modelValue', value)
  emit('change', value)
}

function onDate(value: string) {
  date.value = value
  // Sem dia, sem hora ("Limpar" tira os dois).
  if (!value) time.value = ''
  sync()
}

function onTime(value: string) {
  time.value = value
  sync()
}

function onDateTime(parts: { date: string; time: string }) {
  date.value = parts.date
  time.value = parts.time
  sync()
}

/** Escolheu o dia e ainda não tem hora: a lista de horários abre em seguida. */
function onDatePicked() {
  if (time.value) return
  void nextTick(() => {
    timeField.value?.focus()
    timeField.value?.openPicker(false)
  })
}

const limits = computed(() => dateTimeLimits(props.min, props.max, date.value))

// ── Pela metade: dia sem hora ──
const root = ref<HTMLElement | null>(null)
const left = ref(false)
const incomplete = computed(() => !!date.value && !time.value)
const showIncomplete = computed(() => incomplete.value && left.value)

function onFocusOut(event: FocusEvent) {
  const next = event.relatedTarget as Node | null
  if (!next || !root.value?.contains(next)) left.value = true
}

watch(incomplete, (value) => {
  if (!value) left.value = false
})

// ── Atributos da tela ──
const rootStyle = computed(() => attrs.style as StyleValue)
const name = computed(() => (typeof attrs.name === 'string' ? attrs.name : ''))
/** id, aria-*, data-* e ouvintes vão para o input do dia (o primeiro do <label>). */
const dateAttrs = computed(() => {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(attrs)) {
    if (key !== 'class' && key !== 'style' && key !== 'name') out[key] = value
  }
  return out
})

/** O <label> da tela chega só ao primeiro input: a hora ganha o nome dele. */
const timeLabel = ref('Horário')
onMounted(() => {
  const label = fieldLabelOf(dateField.value?.input() ?? null, attrs['aria-label'])
  timeLabel.value = label ? `${label}: horário` : 'Horário'
})

const invalid = computed(() => showIncomplete.value || isAriaTrue(attrs['aria-invalid']))
</script>

<template>
  <div
    ref="root"
    class="dtf dtf--datetime"
    :class="[attrs.class]"
    :style="rootStyle"
    data-dtf-root
    data-datetime-field
    :data-disabled="disabled ? '' : undefined"
    :data-readonly="readonly ? '' : undefined"
    :data-invalid="invalid ? '' : undefined"
    :title="showIncomplete ? 'Falta o horário.' : undefined"
    @focusout="onFocusOut"
  >
    <DateField
      ref="dateField"
      v-bind="dateAttrs"
      bare
      with-time
      :model-value="date"
      :min="limits.dateMin"
      :max="limits.dateMax"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :clearable="clearable"
      @update:model-value="onDate"
      @datetime="onDateTime"
      @picked="onDatePicked"
    />
    <span class="dtf__sep" aria-hidden="true" />
    <TimeField
      ref="timeField"
      bare
      :model-value="time"
      :min="limits.timeMin"
      :max="limits.timeMax"
      :step="step"
      :disabled="disabled"
      :readonly="readonly"
      :required="required || !!date"
      :clearable="!date"
      :aria-label="timeLabel"
      :aria-invalid="showIncomplete ? 'true' : undefined"
      @update:model-value="onTime"
    />
    <input v-if="name" type="hidden" :name="name" :value="joinDateTime(date, time)" />
  </div>
</template>
