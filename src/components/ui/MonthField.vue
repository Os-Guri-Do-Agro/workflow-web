<script setup lang="ts">
/**
 * MonthField: o campo de mês do app (spec central/15, D6), no lugar do
 * <input type="month">.
 *
 *   <MonthField v-model="form.competence" class="mk-input" required />
 *
 * - v-model: 'YYYY-MM' ou '' (o mesmo do nativo). Emite `change` junto.
 * - Digitar: "12/2026", "12/26", "122026", "12" (ano atual), ISO "2026-12",
 *   "dez", "dez/2027", "dezembro de 2027". Mês que não existe (13) não grava.
 * - Grade dos 12 meses com troca de ano (popover no computador, folha no
 *   celular), "Este mês" e "Limpar" (só quando pode ficar vazio).
 * - Teclado: seta para baixo abre; setas andam um mês para os lados e três
 *   para cima e para baixo, PageUp e PageDown trocam o ano, Home e End vão a
 *   janeiro e dezembro, Enter escolhe, Esc fecha.
 * - `min`/`max` ('YYYY-MM'), `disabled`, `readonly`, `required` e `clearable`
 *   como no DateField. A raiz tem `data-month-field`.
 */
import { computed, ref, useAttrs, useId } from 'vue'
import PickerField from './PickerField.vue'
import PickerMonths from './PickerMonths.vue'
import {
  addMonthsToMonth,
  capitalize,
  clampToRange,
  formatMonthBr,
  isCompleteMonthText,
  isIsoMonth,
  monthBound,
  monthErrorMessage,
  monthLongLabel,
  monthRangeMessage,
  parseMonthText,
  rangeOf,
  splitIsoMonth,
  todayIso,
} from './date-field-core'
import { announce, handlePickerKey, isAriaTrue, useFieldText } from './date-field-state'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue?: string | null
    min?: string | null
    max?: string | null
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    clearable?: boolean
    placeholder?: string
  }>(),
  {
    modelValue: '',
    min: null,
    max: null,
    disabled: false,
    readonly: false,
    required: false,
    clearable: true,
    placeholder: 'mm/aaaa',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: [value: string]
}>()

const attrs = useAttrs()
const gridId = `${useId()}-months`
const picker = ref<InstanceType<typeof PickerField> | null>(null)

const model = computed(() => (props.modelValue && isIsoMonth(props.modelValue) ? props.modelValue : ''))
const lo = computed(() => monthBound(props.min))
const hi = computed(() => monthBound(props.max))
const canClear = computed(() => props.clearable && !props.required)
const thisMonth = ref(todayIso().slice(0, 7))

function write(value: string) {
  emit('update:modelValue', value)
  emit('change', value)
}

const field = useFieldText({
  model: () => model.value,
  format: formatMonthBr,
  parse: (text) => parseMonthText(text, { today: todayIso(), min: lo.value, max: hi.value }),
  isComplete: isCompleteMonthText,
  canClear: () => canClear.value,
  errorMessage: monthErrorMessage,
  emit: write,
})
const { text } = field

const rangeError = computed(() =>
  model.value ? monthRangeMessage(rangeOf(model.value, lo.value, hi.value), lo.value, hi.value) : '',
)
const errorText = computed(() => field.error.value || rangeError.value)
const invalid = computed(() => !!errorText.value || isAriaTrue(attrs['aria-invalid']))

// ── Grade ──
const open = ref(false)
const active = ref(thisMonth.value)
const inList = ref(false)

function openPicker(byKeyboard: boolean) {
  if (props.disabled || props.readonly) return
  thisMonth.value = todayIso().slice(0, 7)
  const typed = parseMonthText(text.value, { today: todayIso() })
  const base = model.value || (typed.kind === 'value' ? typed.value : '') || thisMonth.value
  active.value = clampToRange(base, lo.value, hi.value)
  inList.value = byKeyboard
  open.value = true
  if (byKeyboard) announce(`Meses abertos em ${monthLongLabel(active.value)}.`)
}

function closePicker() {
  open.value = false
}

function setOpen(value: boolean) {
  if (value) openPicker(false)
  else closePicker()
}

function pick(value: string) {
  if (rangeOf(value, lo.value, hi.value) !== 'ok') return
  field.set(value)
  closePicker()
}

function clear() {
  field.set('')
  closePicker()
}

const STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: -12, PageDown: 12 }

function navigate(event: KeyboardEvent): boolean {
  // Digitando, as setas para os lados e Home/End andam no texto.
  if (!inList.value && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return false
  const month = splitIsoMonth(active.value)?.month ?? 1
  let next: string
  const step = STEP[event.key]
  if (step !== undefined) next = addMonthsToMonth(active.value, step)
  else if (event.key === 'Home') next = addMonthsToMonth(active.value, 1 - month)
  else if (event.key === 'End') next = addMonthsToMonth(active.value, 12 - month)
  else return false
  inList.value = true
  active.value = clampToRange(next, lo.value, hi.value)
  announce(monthLongLabel(active.value))
  return true
}

function onKey(event: KeyboardEvent) {
  handlePickerKey(event, {
    isOpen: () => open.value,
    open: openPicker,
    close: closePicker,
    inList: () => inList.value,
    pickActive: () => pick(active.value),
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
  const typed = parseMonthText(next, { today: todayIso() })
  if (typed.kind === 'value') active.value = clampToRange(typed.value, lo.value, hi.value)
}

const thisMonthDisabled = computed(() => rangeOf(thisMonth.value, lo.value, hi.value) !== 'ok')
const activeDescendant = computed(() => (inList.value ? `${gridId}-${active.value}` : null))
const sheetSummary = computed(() => (model.value ? capitalize(monthLongLabel(model.value)) : 'Sem mês'))

const HINT = 'Digite o mês (mm/aaaa) ou use a seta para baixo para abrir os meses.'

defineExpose({
  focus: () => picker.value?.focus(),
  openPicker,
})
</script>

<template>
  <PickerField
    ref="picker"
    kind="month"
    :text="text"
    :open="open"
    :placeholder="placeholder"
    :disabled="disabled"
    :readonly="readonly"
    :required="required"
    :invalid="invalid"
    :field-attrs="{ ...attrs }"
    :form-value="model"
    open-label="Abrir meses"
    :hint="HINT"
    :error-text="errorText"
    :validity="rangeError"
    :popup-id="gridId"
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
      <PickerMonths
        v-model:active="active"
        :selected="model"
        :current="thisMonth"
        :min="lo"
        :max="hi"
        :id-base="gridId"
        variant="popover"
        :show-active="inList"
        @pick="pick"
      >
        <template #footer>
          <div class="dtf-months__foot">
            <button type="button" class="dtf-preset" :disabled="thisMonthDisabled" @click="pick(thisMonth)">Este mês</button>
            <button v-if="canClear" type="button" class="dtf-preset" :disabled="!model" @click="clear">Limpar</button>
          </div>
        </template>
      </PickerMonths>
    </template>
    <template #sheet>
      <PickerMonths
        v-model:active="active"
        :selected="model"
        :current="thisMonth"
        :min="lo"
        :max="hi"
        :id-base="gridId"
        variant="sheet"
        :show-active="inList"
        @pick="pick"
        @key="onSheetKey"
        @key-focus="inList = true"
      >
        <template #footer>
          <div class="dtf-chips">
            <button
              type="button"
              class="dtf-chip"
              :class="{ 'is-on': model === thisMonth }"
              :disabled="thisMonthDisabled"
              @click="pick(thisMonth)"
            >
              Este mês
            </button>
            <button v-if="canClear && model" type="button" class="dtf-chip dtf-chip--clear" @click="clear">Limpar</button>
          </div>
        </template>
      </PickerMonths>
    </template>
  </PickerField>
</template>
