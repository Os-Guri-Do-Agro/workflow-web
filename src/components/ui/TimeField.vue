<script setup lang="ts">
/**
 * TimeField: o campo de horário do app (spec central/15, D6), no lugar do
 * <input type="time">.
 *
 *   <TimeField v-model="form.time" class="mk-input" step="300" required />
 *
 * - v-model: 'HH:MM' ou '' (o mesmo do nativo; valor com segundos, como
 *   '09:30:00', aparece como 09:30). Emite `change` junto.
 * - Digitar: "14:30", "930" (09:30), "9" (09:00), "14h", "14h30", "1430",
 *   "agora". "24:00" e "9:60" não existem: não gravam, o campo marca erro e
 *   volta ao valor anterior na saída.
 * - Lista de sugestões no passo do campo (`step` em SEGUNDOS, como o nativo;
 *   sem `step`, ou com menos de 5 min, de 15 em 15) e "Agora" no topo. Qualquer
 *   minuto digitado vale.
 * - Teclado: seta para baixo abre; setas sobem e descem na lista, PageUp e
 *   PageDown andam uma hora, Enter escolhe, Esc fecha.
 * - `min`/`max`, `disabled`, `readonly`, `required` e `clearable` como no
 *   DateField. `show-now="false"` tira o "Agora" (campo de duração, por exemplo).
 * - A raiz tem `data-time-field`.
 */
import { computed, ref, useAttrs, useId } from 'vue'
import PickerField from './PickerField.vue'
import PickerTimes from './PickerTimes.vue'
import {
  clampToRange,
  isCompleteTimeText,
  nearestTime,
  normalizeTime,
  nowTime,
  parseTimeText,
  rangeOf,
  suggestionStepMinutes,
  timeBound,
  timeErrorMessage,
  timeRangeMessage,
  timeSuggestions,
} from './date-field-core'
import { announce, handlePickerKey, isAriaTrue, useFieldText } from './date-field-state'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue?: string | null
    min?: string | null
    max?: string | null
    /** Passo em segundos, como o `step` do nativo (300 = de 5 em 5 min). */
    step?: number | string | null
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    clearable?: boolean
    placeholder?: string
    /** Botão "Agora" no topo da lista. */
    showNow?: boolean
    /** Interno do DateTimeField: sem caixa própria. */
    bare?: boolean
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
    placeholder: 'hh:mm',
    showNow: true,
    bare: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: [value: string]
}>()

const attrs = useAttrs()
const listId = `${useId()}-times`
const picker = ref<InstanceType<typeof PickerField> | null>(null)

const model = computed(() => normalizeTime(props.modelValue))
const lo = computed(() => timeBound(props.min))
const hi = computed(() => timeBound(props.max))
const canClear = computed(() => props.clearable && !props.required)
const options = computed(() => timeSuggestions(suggestionStepMinutes(props.step), lo.value, hi.value))
const now = ref(nowTime())

function write(value: string) {
  emit('update:modelValue', value)
  emit('change', value)
}

const field = useFieldText({
  model: () => model.value,
  format: (value) => value,
  parse: (text) => parseTimeText(text, { now: nowTime(), min: lo.value, max: hi.value }),
  isComplete: isCompleteTimeText,
  canClear: () => canClear.value,
  errorMessage: timeErrorMessage,
  emit: write,
})
const { text } = field

const rangeError = computed(() =>
  model.value ? timeRangeMessage(rangeOf(model.value, lo.value, hi.value), lo.value, hi.value) : '',
)
const errorText = computed(() => field.error.value || rangeError.value)
const invalid = computed(() => !!errorText.value || isAriaTrue(attrs['aria-invalid']))

// ── Lista ──
const open = ref(false)
const active = ref<string | null>(null)
const inList = ref(false)

function nearest(value: string): string | null {
  return nearestTime(options.value, clampToRange(value, lo.value, hi.value))
}

function openPicker(byKeyboard: boolean) {
  if (props.disabled || props.readonly) return
  now.value = nowTime()
  const typed = parseTimeText(text.value, { now: now.value })
  active.value = nearest(model.value || (typed.kind === 'value' ? typed.value : '') || now.value)
  inList.value = byKeyboard
  open.value = true
  if (byKeyboard && active.value) announce(`Horários abertos em ${active.value}.`)
}

function closePicker() {
  open.value = false
}

function setOpen(value: boolean) {
  if (value) openPicker(false)
  else closePicker()
}

function pick(value: string) {
  field.set(value)
  closePicker()
}

function pickNow() {
  pick(nowTime())
}

function moveBy(delta: number) {
  const list = options.value
  if (!list.length) return
  const index = active.value ? list.indexOf(active.value) : -1
  const next = index < 0 ? (delta > 0 ? 0 : list.length - 1) : Math.min(list.length - 1, Math.max(0, index + delta))
  inList.value = true
  active.value = list[next] ?? null
  if (active.value) announce(active.value)
}

function navigate(event: KeyboardEvent): boolean {
  const perHour = Math.max(1, Math.round(60 / suggestionStepMinutes(props.step)))
  switch (event.key) {
    case 'ArrowDown':
      moveBy(1)
      return true
    case 'ArrowUp':
      moveBy(-1)
      return true
    case 'PageDown':
      moveBy(perHour)
      return true
    case 'PageUp':
      moveBy(-perHour)
      return true
    case 'Home':
    case 'End':
      // Digitando, Home/End andam no texto.
      if (!inList.value) return false
      moveBy(event.key === 'Home' ? -Infinity : Infinity)
      return true
  }
  return false
}

function onKey(event: KeyboardEvent) {
  handlePickerKey(event, {
    isOpen: () => open.value,
    open: openPicker,
    close: closePicker,
    inList: () => inList.value,
    pickActive: () => {
      if (active.value) pick(active.value)
    },
    navigate,
    field,
  })
}

function onSheetKey(event: KeyboardEvent) {
  if (event.key !== 'Tab') inList.value = true
  onKey(event)
  if (event.defaultPrevented) event.stopPropagation()
}

function onEdit(next: string) {
  inList.value = false
  field.input(next)
  if (!open.value) return
  const typed = parseTimeText(next, { now: now.value })
  if (typed.kind === 'value') active.value = nearest(typed.value)
}

const activeDescendant = computed(() =>
  inList.value && active.value ? `${listId}-t${active.value.replace(':', '')}` : null,
)

const sheetSummary = computed(() => model.value || 'Sem horário')

const HINT = 'Digite o horário (hh:mm) ou use a seta para baixo para abrir a lista.'

defineExpose({
  focus: () => picker.value?.focus(),
  openPicker,
})
</script>

<template>
  <PickerField
    ref="picker"
    kind="time"
    :text="text"
    :open="open"
    :placeholder="placeholder"
    :disabled="disabled"
    :readonly="readonly"
    :required="required"
    :invalid="invalid"
    :bare="bare"
    :field-attrs="{ ...attrs }"
    :form-value="model"
    open-label="Abrir horários"
    :hint="HINT"
    :error-text="errorText"
    :validity="rangeError"
    :popup-id="listId"
    :active-descendant="activeDescendant"
    :sheet-summary="sheetSummary"
    @update:open="setOpen"
    @request-open="openPicker"
    @edit="onEdit"
    @key="onKey"
    @commit="field.commit()"
    @blur="field.blur()"
  >
    <template #popover>
      <PickerTimes
        :options="options"
        :selected="model"
        :active="active"
        :id-base="listId"
        variant="popover"
        :show-active="inList"
        :show-now="showNow"
        :now="now"
        :clearable="canClear"
        @pick="pick"
        @now="pickNow"
        @clear="pick('')"
      />
    </template>
    <template #sheet>
      <PickerTimes
        :options="options"
        :selected="model"
        :active="active"
        :id-base="listId"
        variant="sheet"
        :show-active="inList"
        :show-now="showNow"
        :now="now"
        :clearable="canClear"
        @pick="pick"
        @now="pickNow"
        @clear="pick('')"
        @key="onSheetKey"
        @key-focus="inList = true"
      />
    </template>
  </PickerField>
</template>
