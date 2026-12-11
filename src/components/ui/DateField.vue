<script setup lang="ts">
/**
 * DateField: o campo de data do app (spec central/15, D6), no lugar do
 * <input type="date"> do navegador ("dd/mm/aaaa" com o ícone de cada sistema).
 *
 *   <DateField v-model="form.date" class="mk-input" required />
 *   <DateField :model-value="prazo" aria-label="Prazo" @change="salvarPrazo" />
 *
 * - v-model: 'YYYY-MM-DD' ou '' (o MESMO valor do nativo: a troca numa tela não
 *   muda nenhuma conversão). Emite `change` logo depois de `update:modelValue`.
 * - Digitar: "15/12/2026", "15/12" (ano atual), "15122026", "15/12/26", ISO
 *   "2026-12-15", "hoje", "amanhã". Data que não existe (31/02) não grava: o
 *   campo marca erro e volta ao valor anterior na saída.
 * - Calendário em popover no computador e em folha de baixo no celular, com
 *   Hoje, Amanhã, Próxima segunda e Limpar (Limpar só quando pode ficar vazio).
 * - Teclado: seta para baixo (ou Alt+seta) abre; setas mudam o dia, PageUp e
 *   PageDown o mês (com Shift, o ano), Home e End vão ao início e ao fim da
 *   semana (domingo a sábado), Enter escolhe, Esc fecha.
 * - `min`/`max` como no nativo: dia fora do limite não se escolhe no
 *   calendário; digitado, entra marcado como inválido e o formulário nativo
 *   barra o envio (a validação própria da tela continua valendo).
 * - `class` e `style` vão para a caixa (o campo fica do tamanho da classe da
 *   tela); id, name, aria-label, aria-invalid e data-* vão para o input.
 *   A raiz tem `data-date-field`.
 */
import { computed, ref, useAttrs, useId } from 'vue'
import PickerCalendar from './PickerCalendar.vue'
import PickerField from './PickerField.vue'
import {
  addDays,
  addMonths,
  capitalize,
  clampToRange,
  dateBound,
  dateErrorMessage,
  dateRangeMessage,
  endOfWeek,
  formatDateBr,
  isCompleteDateText,
  isIsoDate,
  longDateLabel,
  monthLongLabel,
  parseDateText,
  parseDateTimeText,
  rangeOf,
  splitIsoDate,
  startOfWeek,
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
    /** `false`: sem "Limpar" e o campo não fica vazio (sem o `required` do formulário). */
    clearable?: boolean
    placeholder?: string
    /** Interno do DateTimeField: sem caixa própria. */
    bare?: boolean
    /** Interno do DateTimeField: aceita data e hora coladas de uma vez. */
    withTime?: boolean
  }>(),
  {
    modelValue: '',
    min: null,
    max: null,
    disabled: false,
    readonly: false,
    required: false,
    clearable: true,
    placeholder: 'dd/mm/aaaa',
    bare: false,
    withTime: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: [value: string]
  /** Data e hora digitadas ou coladas de uma vez (o DateTimeField ouve). */
  datetime: [parts: { date: string; time: string }]
  /** Escolheu no calendário ou num atalho (o DateTimeField segue para a hora). */
  picked: [value: string]
}>()

const attrs = useAttrs()
const gridId = `${useId()}-cal`
const picker = ref<InstanceType<typeof PickerField> | null>(null)

const model = computed(() => (props.modelValue && isIsoDate(props.modelValue) ? props.modelValue : ''))
const lo = computed(() => dateBound(props.min))
const hi = computed(() => dateBound(props.max))
const canClear = computed(() => props.clearable && !props.required)
const today = ref(todayIso())

function write(value: string) {
  emit('update:modelValue', value)
  emit('change', value)
}

/** Só no DateTimeField: "15/12/2026 14:30" ou "2026-12-15T14:30" preenchem as duas partes. */
function interceptDateTime(text: string, final: boolean): boolean {
  if (!props.withTime) return false
  // Digitando, espera os minutos inteiros ("14:3" ainda vai virar "14:30").
  if (!final && !/\d{2}:\d{2}$/.test(text.trim())) return false
  const parts = parseDateTimeText(text, todayIso())
  if (!parts) return false
  field.revert()
  emit('datetime', parts)
  return true
}

const field = useFieldText({
  model: () => model.value,
  format: formatDateBr,
  parse: (text) => parseDateText(text, { today: todayIso(), min: lo.value, max: hi.value }),
  isComplete: isCompleteDateText,
  canClear: () => canClear.value,
  errorMessage: dateErrorMessage,
  emit: write,
  intercept: interceptDateTime,
})
const { text } = field

const rangeError = computed(() =>
  model.value ? dateRangeMessage(rangeOf(model.value, lo.value, hi.value), lo.value, hi.value) : '',
)
const errorText = computed(() => field.error.value || rangeError.value)
const invalid = computed(() => !!errorText.value || isAriaTrue(attrs['aria-invalid']))

// ── Calendário ──
const open = ref(false)
/** Dia em destaque no calendário. */
const active = ref(today.value)
/** A pessoa está andando pelo calendário com o teclado (e não digitando). */
const inList = ref(false)
const view = ref<'days' | 'months'>('days')

function startDay(): string {
  const typed = parseDateText(text.value, { today: today.value })
  const base = model.value || (typed.kind === 'value' ? typed.value : '') || today.value
  return clampToRange(base, lo.value, hi.value)
}

function openPicker(byKeyboard: boolean) {
  if (props.disabled || props.readonly) return
  today.value = todayIso()
  active.value = startDay()
  view.value = 'days'
  inList.value = byKeyboard
  open.value = true
  if (byKeyboard) announce(`Calendário aberto em ${longDateLabel(active.value)}.`)
}

function closePicker() {
  open.value = false
  view.value = 'days'
}

function setOpen(value: boolean) {
  if (value) openPicker(false)
  else closePicker()
}

function pick(value: string) {
  if (rangeOf(value, lo.value, hi.value) !== 'ok') return
  field.set(value)
  closePicker()
  emit('picked', value)
}

function clear() {
  field.set('')
  closePicker()
}

function moveTo(next: string) {
  inList.value = true
  active.value = clampToRange(next, lo.value, hi.value)
  announce(view.value === 'months' ? monthLongLabel(active.value.slice(0, 7)) : longDateLabel(active.value))
}

const MONTH_STEP: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: -12, PageDown: 12 }

function navigate(event: KeyboardEvent): boolean {
  const day = active.value
  if (view.value === 'months') {
    const month = splitIsoDate(day)?.month ?? 1
    const step = MONTH_STEP[event.key]
    if (step !== undefined) moveTo(addMonths(day, step))
    else if (event.key === 'Home') moveTo(addMonths(day, 1 - month))
    else if (event.key === 'End') moveTo(addMonths(day, 12 - month))
    else return false
    return true
  }
  // Digitando, as setas para os lados e Home/End andam no texto.
  if (!inList.value && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return false
  switch (event.key) {
    case 'ArrowLeft':
      moveTo(addDays(day, -1))
      return true
    case 'ArrowRight':
      moveTo(addDays(day, 1))
      return true
    case 'ArrowUp':
      moveTo(addDays(day, -7))
      return true
    case 'ArrowDown':
      moveTo(addDays(day, 7))
      return true
    case 'PageUp':
      moveTo(addMonths(day, event.shiftKey ? -12 : -1))
      return true
    case 'PageDown':
      moveTo(addMonths(day, event.shiftKey ? 12 : 1))
      return true
    case 'Home':
      moveTo(startOfWeek(day))
      return true
    case 'End':
      moveTo(endOfWeek(day))
      return true
  }
  return false
}

function onKey(event: KeyboardEvent) {
  // Na grade de meses, Enter escolhe o mês e Esc volta para os dias (sem fechar).
  if (open.value && view.value === 'months' && (event.key === 'Enter' || event.key === 'Escape')) {
    event.preventDefault()
    view.value = 'days'
    inList.value = true
    announce(longDateLabel(active.value))
    return
  }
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

/** Folha do celular: o foco está na grade, então as setas sempre andam nela. */
function onSheetKey(event: KeyboardEvent) {
  if (event.key !== 'Tab') inList.value = true
  onKey(event)
  if (event.defaultPrevented) event.stopPropagation()
}

function onEdit(next: string) {
  inList.value = false
  field.input(next)
  if (!open.value) return
  // O calendário acompanha o que está sendo digitado.
  const typed = parseDateText(next, { today: today.value })
  if (typed.kind === 'value') active.value = clampToRange(typed.value, lo.value, hi.value)
}

function onViewChange(next: 'days' | 'months') {
  view.value = next
}

const activeDescendant = computed(() => {
  if (!inList.value) return null
  return `${gridId}-${view.value === 'months' ? active.value.slice(0, 7) : active.value}`
})

const sheetSummary = computed(() => (model.value ? capitalize(longDateLabel(model.value)) : 'Sem data'))

const HINT = 'Digite a data (dd/mm/aaaa) ou use a seta para baixo para abrir o calendário.'

defineExpose({
  focus: () => picker.value?.focus(),
  openPicker,
  input: () => picker.value?.inputEl ?? null,
})
</script>

<template>
  <PickerField
    ref="picker"
    kind="date"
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
    open-label="Abrir calendário"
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
      <PickerCalendar
        v-model:active="active"
        :selected="model"
        :today="today"
        :min="lo"
        :max="hi"
        :id-base="gridId"
        variant="popover"
        :show-active="inList"
        :view="view"
        :clearable="canClear"
        @update:view="onViewChange"
        @pick="pick"
        @clear="clear"
      />
    </template>
    <template #sheet>
      <PickerCalendar
        v-model:active="active"
        :selected="model"
        :today="today"
        :min="lo"
        :max="hi"
        :id-base="gridId"
        variant="sheet"
        :show-active="inList"
        :view="view"
        :clearable="canClear"
        @update:view="onViewChange"
        @pick="pick"
        @clear="clear"
        @key="onSheetKey"
        @key-focus="inList = true"
      />
    </template>
  </PickerField>
</template>
