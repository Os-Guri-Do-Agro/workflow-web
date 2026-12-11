/**
 * Estado compartilhado dos campos de data, mês e hora (spec central/15, D6):
 * o texto que a pessoa digita, quando ele vira valor e o teclado comum.
 * A leitura e a formatação moram em `date-field-core.ts` (puro, com teste).
 *
 * Regras (as mesmas nos quatro campos):
 * - Digitar não grava a cada tecla. Grava no Enter, na saída do campo, ao
 *   escolher na lista e quando o texto já é um valor inteiro ("15/12/2026",
 *   "14:30"), como o nativo faz ao completar o último pedaço.
 * - Texto que não vira valor (31/02, 24:00) não grava: o campo marca erro e,
 *   na saída, volta ao valor anterior com o aviso por um instante.
 * - Campo que não pode ficar vazio (`required` ou `clearable=false`) volta ao
 *   valor anterior quando a pessoa apaga tudo e sai.
 */
import { nextTick, onScopeDispose, ref, watch } from 'vue'
import type { ParsedValue } from './date-field-core'

export interface FieldTextOptions {
  /** Valor atual do v-model, já validado ('' quando não há). */
  model: () => string
  /** Valor para o texto do campo ('2026-12-15' vira '15/12/2026'). */
  format: (value: string) => string
  parse: (text: string) => ParsedValue
  /** Texto inteiro: grava sem esperar o Enter. */
  isComplete: (text: string) => boolean
  /** Pode ficar vazio. */
  canClear: () => boolean
  errorMessage: (reason: 'format' | 'value') => string
  /** Grava (o componente emite `update:modelValue` e `change`). */
  emit: (value: string) => void
  /**
   * Texto especial resolvido antes da leitura normal (data e hora coladas no
   * DateTimeField). `final` é o Enter ou a saída do campo; sem ele, a pessoa
   * ainda pode estar digitando. Devolve se tratou.
   */
  intercept?: (text: string, final: boolean) => boolean
}

const ERROR_FLASH_MS = 2400

export function useFieldText(o: FieldTextOptions) {
  const text = ref(o.format(o.model()))
  /** A pessoa mexeu no texto e ele ainda não virou valor. */
  const dirty = ref(false)
  /** Erro do texto digitado. O valor gravado não muda enquanto há erro. */
  const error = ref('')
  let errorTimer: ReturnType<typeof setTimeout> | undefined

  function clearError() {
    clearTimeout(errorTimer)
    error.value = ''
  }

  function syncFromModel() {
    if (!dirty.value) text.value = o.format(o.model())
  }

  // Valor que muda por fora (outra tela, tempo real, "Desfazer") aparece no
  // campo, menos enquanto a pessoa digita.
  watch(o.model, syncFromModel)

  /** Grava um valor já entendido. */
  function set(value: string) {
    dirty.value = false
    clearError()
    text.value = o.format(value)
    if (value !== o.model()) o.emit(value)
    // Tela que usa `:model-value` + `@change` pode recusar o valor (prazo que
    // não fica vazio, por exemplo): o texto volta ao que ficou de fato.
    void nextTick(syncFromModel)
  }

  function revert() {
    dirty.value = false
    text.value = o.format(o.model())
  }

  function input(next: string) {
    text.value = next
    dirty.value = true
    clearError()
    if (o.intercept?.(next, false)) return
    if (!o.isComplete(next)) return
    const parsed = o.parse(next)
    if (parsed.kind === 'value') set(parsed.value)
    else if (parsed.kind === 'invalid') error.value = o.errorMessage(parsed.reason)
  }

  /** Enter ou saída do campo. Devolve se o texto virou valor (ou nada mudou). */
  function commit(): boolean {
    if (!dirty.value) return true
    if (o.intercept?.(text.value, true)) return true
    const parsed = o.parse(text.value)
    if (parsed.kind === 'empty') {
      if (o.canClear()) set('')
      else revert()
      return true
    }
    if (parsed.kind === 'value') {
      set(parsed.value)
      return true
    }
    error.value = o.errorMessage(parsed.reason)
    return false
  }

  /** Saída do campo: o que não virou valor volta ao anterior, e o aviso fica um instante. */
  function blur(): string {
    if (commit()) return ''
    const message = error.value
    revert()
    error.value = message
    clearTimeout(errorTimer)
    errorTimer = setTimeout(() => (error.value = ''), ERROR_FLASH_MS)
    return message
  }

  onScopeDispose(() => clearTimeout(errorTimer))

  return { text, dirty, error, input, commit, blur, set, revert }
}

export type FieldText = ReturnType<typeof useFieldText>

/**
 * O teclado comum aos campos com lista (calendário, meses, horários). Quem
 * trata uma tecla chama `preventDefault`; o `PickerField` então segura a
 * propagação (o Esc da lista não fecha o diálogo de trás; o Enter que escolhe
 * na lista não envia o formulário). Enter com a lista fechada grava e segue
 * adiante: o formulário e o "lançamento rápido" continuam enviando no Enter.
 */
export interface PickerKeyOptions {
  isOpen: () => boolean
  open: (byKeyboard: boolean) => void
  close: () => void
  /** A pessoa está andando pela lista com o teclado (não digitando). */
  inList: () => boolean
  pickActive: () => void
  /** Setas, PageUp/PageDown, Home/End com a lista aberta. Devolve se tratou. */
  navigate: (event: KeyboardEvent) => boolean
  field: FieldText
}

export function handlePickerKey(event: KeyboardEvent, o: PickerKeyOptions): void {
  if (event.isComposing) return
  const open = o.isOpen()
  if (event.key === 'Enter') {
    if (!open) {
      o.field.commit()
      return
    }
    event.preventDefault()
    if (o.inList()) o.pickActive()
    else if (o.field.commit()) o.close()
    return
  }
  if (event.key === 'Escape') {
    if (open) {
      event.preventDefault()
      o.close()
    } else if (o.field.dirty.value) {
      // Primeiro Esc desfaz o que foi digitado; o segundo segue (fecha o diálogo).
      event.preventDefault()
      o.field.revert()
    }
    return
  }
  if (event.key === 'ArrowDown' && !open && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    event.preventDefault()
    o.open(true)
    return
  }
  if (event.key === 'ArrowUp' && event.altKey && open) {
    event.preventDefault()
    o.close()
    return
  }
  if (!open || event.altKey || event.ctrlKey || event.metaKey) return
  if (o.navigate(event)) event.preventDefault()
}

// ── DOM: anúncio para leitor de tela e rótulo do campo ─────────────────────

let liveRegion: HTMLElement | null = null
let liveTimer: ReturnType<typeof setTimeout> | undefined

/**
 * Uma região `aria-live` só, no <body>, para todos os campos: dentro do campo
 * ela entraria no nome acessível do <label> que o embrulha.
 */
export function announce(message: string): void {
  if (typeof document === 'undefined' || !message) return
  if (!liveRegion || !document.body.contains(liveRegion)) {
    liveRegion = document.createElement('div')
    liveRegion.setAttribute('aria-live', 'polite')
    liveRegion.setAttribute('aria-atomic', 'true')
    liveRegion.className = 'dtf-live'
    document.body.appendChild(liveRegion)
  }
  const region = liveRegion
  // Mesma frase duas vezes seguidas também precisa ser lida.
  region.textContent = ''
  clearTimeout(liveTimer)
  liveTimer = setTimeout(() => (region.textContent = message), 30)
}

/**
 * Nome do campo para o título da folha do celular: `aria-label`, ou o texto
 * do <label> ligado ao input (sem o próprio campo dentro dele).
 */
export function fieldLabelOf(input: HTMLInputElement | null, ariaLabel: unknown): string {
  if (typeof ariaLabel === 'string' && ariaLabel.trim()) return ariaLabel.trim()
  const label = input?.labels?.[0]
  if (!label) return ''
  let out = ''
  for (const node of Array.from(label.childNodes)) {
    if (node instanceof Element && (node.contains(input) || node.matches('[data-dtf-root]'))) continue
    out += ` ${node.textContent ?? ''}`
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 80)
}

export function isAriaTrue(value: unknown): boolean {
  return value === true || value === 'true'
}
