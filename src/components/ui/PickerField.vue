<script setup lang="ts">
/**
 * PickerField: a casca comum de DateField, MonthField e TimeField (spec
 * central/15, D6). Não use direto numa tela: use um dos três (ou o
 * DateTimeField).
 *
 * O que ela resolve, igual nos três:
 * - A caixa: a classe da tela (.mk-input, .field-input...) cai na raiz e manda
 *   no tamanho; sem classe, o visual é o do AppSelect (ver `date-field.css`).
 * - O <input> de texto por cima da caixa inteira: id, name, aria-*, data-* e
 *   os ouvintes da tela vão para ele (roteiros que preenchem `#id` ou
 *   `[data-testid]` continuam valendo). `name` vai para um <input hidden>
 *   com o valor no formato do nativo, para formulário que lê o FormData.
 * - O foco NUNCA sai do input no computador: o popover não recebe foco e o
 *   teclado (setas, PageUp/PageDown, Home/End, Enter, Esc) chega pelo input
 *   (`aria-activedescendant` aponta o dia ou o horário em destaque). Assim o
 *   foco preso dos painéis e diálogos de trás não briga com o popover.
 * - No celular (moldura compacta, `useCompactViewport`) a lista abre numa
 *   folha de baixo (`BottomSheet`): tocar no campo não abre o teclado nem dá
 *   zoom, abre a folha.
 * - Clique no <label> da tela só põe o foco no campo (não abre a lista).
 */
import { computed, ref, useId, watch, watchEffect, type StyleValue } from 'vue'
import { PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { Calendar, CalendarDays, Clock } from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { announce, fieldLabelOf } from './date-field-state'
import './date-field.css'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    kind: 'date' | 'month' | 'time'
    text: string
    open: boolean
    placeholder: string
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    invalid?: boolean
    /** Sem caixa própria (as duas partes do DateTimeField). */
    bare?: boolean
    /**
     * Atributos que a tela pôs no campo: `class` e `style` vão para a caixa;
     * o resto (id, name, aria-*, data-*, ouvintes) para o <input>.
     */
    fieldAttrs?: Record<string, unknown>
    /** Valor gravado, no formato do nativo (vai no <input hidden name>). */
    formValue?: string
    /** Rótulo do botão do ícone e título padrão da folha. */
    openLabel: string
    /** Ajuda para leitor de tela (aria-describedby). */
    hint: string
    /** Erro à vista (texto que não virou valor, ou valor fora do limite). */
    errorText?: string
    /** Erro que o formulário nativo também barra no envio (min/max). */
    validity?: string
    popupId: string
    activeDescendant?: string | null
    /** Linha embaixo do título da folha (o valor por extenso). */
    sheetSummary?: string
  }>(),
  {
    disabled: false,
    readonly: false,
    required: false,
    invalid: false,
    bare: false,
    fieldAttrs: () => ({}),
    formValue: '',
    errorText: '',
    validity: '',
    activeDescendant: null,
    sheetSummary: '',
  },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  /** A pessoa digitou (texto cru). */
  edit: [text: string]
  /** Pediu a lista: clique no campo ou no ícone (`false`) ou teclado (`true`). */
  'request-open': [byKeyboard: boolean]
  /** Tecla no campo. Quem trata chama `preventDefault` (e a propagação para aqui). */
  key: [event: KeyboardEvent]
  /** `change` nativo do texto (saída do campo ou roteiro que dispara `change`). */
  commit: []
  blur: []
}>()

const compact = useCompactViewport()
const rootEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)

const uid = useId()
const hintId = `${uid}-hint`
const errorId = `${uid}-error`

const ICONS = { date: CalendarDays, month: Calendar, time: Clock } as const
const icon = computed(() => ICONS[props.kind])

const KIND_ATTR = {
  date: { 'data-date-field': '' },
  month: { 'data-month-field': '' },
  time: { 'data-time-field': '' },
} as const
const kindAttr = computed(() => KIND_ATTR[props.kind])

const rootClass = computed(() => props.fieldAttrs.class)
const rootStyle = computed(() => props.fieldAttrs.style as StyleValue)
const name = computed(() => (typeof props.fieldAttrs.name === 'string' ? props.fieldAttrs.name : ''))
/** O que a caixa, o <input hidden> e o próprio campo já tratam não vai para o input. */
const NOT_FOR_INPUT = new Set(['class', 'style', 'name', 'aria-invalid', 'aria-describedby'])
const inputBindings = computed(() => {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(props.fieldAttrs)) {
    if (!NOT_FOR_INPUT.has(key)) out[key] = value
  }
  return out
})

const describedBy = computed(() => {
  const ids = [props.fieldAttrs['aria-describedby'], hintId, props.errorText ? errorId : null]
  return ids.filter((id) => typeof id === 'string' && id).join(' ')
})

// O formulário nativo barra o envio com valor fora de min/max, como antes.
watchEffect(() => inputEl.value?.setCustomValidity(props.validity), { flush: 'post' })

// Erro novo é lido em voz alta (a borda vermelha sozinha não chega a quem não vê).
watch(
  () => props.errorText,
  (message) => {
    if (message) announce(message)
  },
)

// ── Folha do celular ──
const sheetLabel = ref(props.openLabel)
watch(
  () => props.open,
  (open) => {
    if (open) sheetLabel.value = fieldLabelOf(inputEl.value, props.fieldAttrs['aria-label']) || props.openLabel
  },
)

// Virou o aparelho (moldura trocou) com a lista aberta: fecha, não troca de forma no meio.
watch(compact, () => {
  if (props.open) emit('update:open', false)
})

// ── Ponteiro ──
let pointerArmed = false
let touchStart: { x: number; y: number } | null = null

function blocked() {
  return props.disabled || props.readonly
}

function onPointerDown() {
  // Só clique de verdade no campo abre a lista. O clique no <label> da tela
  // chega aqui como `click` sem `pointerdown` e só põe o foco.
  pointerArmed = !blocked()
}

function onTouchStart(event: TouchEvent) {
  const t = event.touches[0]
  touchStart = t ? { x: t.clientX, y: t.clientY } : null
}

/**
 * Celular: o toque abre a folha. Cancelar o `touchend` de um toque parado
 * segura o foco, o teclado virtual e o zoom do iOS no input (e o `click`).
 * Arrastar para rolar a página não abre nada.
 */
function onTouchEnd(event: TouchEvent) {
  const start = touchStart
  touchStart = null
  if (!compact.value || blocked() || !start) return
  const t = event.changedTouches[0]
  if (!t || Math.abs(t.clientX - start.x) > 10 || Math.abs(t.clientY - start.y) > 10) return
  event.preventDefault()
  pointerArmed = false
  if (!props.open) emit('request-open', false)
}

function onClick() {
  const armed = pointerArmed
  pointerArmed = false
  if (!armed || blocked() || props.open) return
  emit('request-open', false)
}

function onButton() {
  if (blocked()) return
  if (props.open) {
    emit('update:open', false)
    return
  }
  // O ícone não pega o foco (mousedown.prevent); o teclado segue no input.
  if (!compact.value && document.activeElement !== inputEl.value) inputEl.value?.focus()
  emit('request-open', false)
}

// ── Teclado e texto ──
function onKeydown(event: KeyboardEvent) {
  if (blocked()) return
  emit('key', event)
  if (event.defaultPrevented) event.stopPropagation()
}

function onInput(event: Event) {
  emit('edit', (event.target as HTMLInputElement).value)
}

function onBlur() {
  emit('blur')
  // No computador o popover vive enquanto o foco está no campo. No celular o
  // foco vai para a folha, e ela fecha sozinha.
  if (props.open && !compact.value) emit('update:open', false)
}

function onPopoverOpenChange(open: boolean) {
  if (!open) emit('update:open', false)
}

/** Clique no próprio campo (ou no ícone) com a lista aberta não conta como "fora". */
function onInteractOutside(event: Event) {
  const target = event.target as Node | null
  if (target && rootEl.value?.contains(target)) event.preventDefault()
}

function onSheetOpenChange(open: boolean) {
  if (!open) emit('update:open', false)
}

defineExpose({
  focus: () => inputEl.value?.focus(),
  inputEl,
  rootEl,
})
</script>

<template>
  <div
    ref="rootEl"
    class="dtf"
    :class="[rootClass, `dtf--${kind}`, { 'dtf--bare': bare }]"
    :style="rootStyle"
    data-dtf-root
    v-bind="kindAttr"
    :data-open="open ? '' : undefined"
    :data-disabled="disabled ? '' : undefined"
    :data-readonly="readonly ? '' : undefined"
    :data-invalid="invalid ? '' : undefined"
    :title="errorText || undefined"
  >
    <span class="dtf__sizer" aria-hidden="true">{{ placeholder }}</span>
    <input
      ref="inputEl"
      v-bind="inputBindings"
      class="dtf__input"
      :value="text"
      :placeholder="placeholder"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :inputmode="compact ? 'none' : undefined"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      :aria-invalid="invalid ? 'true' : undefined"
      :aria-describedby="describedBy"
      :aria-controls="open ? popupId : undefined"
      :aria-activedescendant="open && activeDescendant ? activeDescendant : undefined"
      @input="onInput"
      @change="emit('commit')"
      @keydown="onKeydown"
      @blur="onBlur"
      @pointerdown="onPointerDown"
      @touchstart.passive="onTouchStart"
      @touchend="onTouchEnd"
      @click="onClick"
    />
    <input v-if="name" type="hidden" :name="name" :value="formValue" />
    <button
      v-if="!readonly"
      type="button"
      class="dtf__btn"
      tabindex="-1"
      aria-hidden="true"
      :disabled="disabled"
      :title="openLabel"
      @mousedown.prevent
      @click="onButton"
    >
      <component :is="icon" :size="15" :stroke-width="1.9" />
    </button>
    <span :id="hintId" hidden>{{ hint }}</span>
    <span v-if="errorText" :id="errorId" hidden>{{ errorText }}</span>

    <PopoverRoot v-if="!compact" :open="open" @update:open="onPopoverOpenChange">
      <PopoverPortal>
        <PopoverContent
          class="dtf-pop"
          :class="`dtf-pop--${kind}`"
          :reference="rootEl ?? undefined"
          side="bottom"
          align="start"
          :side-offset="4"
          :collision-padding="8"
          @open-auto-focus.prevent
          @close-auto-focus.prevent
          @interact-outside="onInteractOutside"
        >
          <!-- mousedown.prevent: clicar na lista não tira o foco do campo. -->
          <div class="dtf-pop__body" @mousedown.prevent>
            <slot name="popover" />
          </div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <BottomSheet v-else :open="open" :label="sheetLabel" @update:open="onSheetOpenChange">
      <template #header>
        <h2 class="dtf-sheet__title">{{ sheetLabel }}</h2>
        <p v-if="sheetSummary" class="dtf-sheet__value">{{ sheetSummary }}</p>
      </template>
      <div class="dtf-sheet" :class="`dtf-sheet--${kind}`">
        <slot name="sheet" />
      </div>
    </BottomSheet>
  </div>
</template>
