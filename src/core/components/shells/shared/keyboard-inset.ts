/**
 * Teclado virtual no celular (spec central/13, "campos no pé da tela").
 *
 * O teclado do iOS e do Chrome Android (desde o 108) encolhe só o
 * `visualViewport`: a página por baixo continua do tamanho de antes, então o
 * campo no fim da tela (comentário, busca, formulário) fica ESCONDIDO atrás do
 * teclado e não há espaço para rolar até ele. A moldura do celular lê a altura
 * coberta e:
 *
 * - publica `--keyboard-inset` (px, `0px` sem teclado) e a classe `kb-open` no
 *   `<html>`: quem tem rolagem própria por cima da moldura (painel, folha)
 *   soma `padding-bottom: var(--keyboard-inset, 0px)` no próprio corpo;
 * - o `main` da moldura reserva essa altura embaixo (no lugar da barra de
 *   baixo, que fica atrás do teclado) e o campo em foco rola para a vista.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'

/** Abaixo disso é a barra de endereço encolhendo, não teclado. */
export const KEYBOARD_MIN_PX = 120

/**
 * Altura da tela coberta por baixo (teclado). `layoutHeight` é o
 * `window.innerHeight`; `viewportHeight` e `viewportTop` vêm do `visualViewport`.
 */
export function keyboardInset(layoutHeight: number, viewportHeight: number, viewportTop: number): number {
  if (!Number.isFinite(layoutHeight) || !Number.isFinite(viewportHeight)) return 0
  const covered = Math.round(layoutHeight - viewportHeight - Math.max(0, viewportTop || 0))
  return covered >= KEYBOARD_MIN_PX ? covered : 0
}

/** Elemento em que se digita (onde o teclado virtual aparece). */
export function isEditable(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false
  if (el.isContentEditable) return true
  const tag = el.tagName
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  const type = (el as HTMLInputElement).type
  return !['button', 'checkbox', 'radio', 'range', 'submit', 'reset', 'file', 'color', 'image'].includes(type)
}

/**
 * Liga o acompanhamento do teclado enquanto o componente vive. Devolve a
 * altura coberta (reativa) para a moldura reservar o espaço.
 */
export function useKeyboardInset() {
  const inset = ref(0)
  const vv = typeof window !== 'undefined' ? window.visualViewport : null
  let frame = 0

  function apply(px: number) {
    if (px === inset.value) return
    inset.value = px
    const root = document.documentElement
    root.style.setProperty('--keyboard-inset', `${px}px`)
    root.classList.toggle('kb-open', px > 0)
  }

  /** Campo em foco atrás do teclado: rola o mínimo para ele aparecer. */
  function revealFocused() {
    const el = document.activeElement
    if (!vv || inset.value === 0 || !isEditable(el)) return
    const rect = el.getBoundingClientRect()
    const visibleBottom = vv.offsetTop + vv.height - 12
    if (rect.bottom > visibleBottom || rect.top < vv.offsetTop) {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
  }

  function measure() {
    if (!vv) return
    apply(keyboardInset(window.innerHeight, vv.height, vv.offsetTop))
    cancelAnimationFrame(frame)
    // Depois de o `main` ganhar o espaço embaixo (próximo quadro).
    frame = requestAnimationFrame(revealFocused)
  }

  function onFocusIn() {
    // O teclado já aberto não dispara `resize` ao trocar de campo.
    if (inset.value > 0) {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(revealFocused)
    }
  }

  onMounted(() => {
    if (!vv) return
    vv.addEventListener('resize', measure)
    vv.addEventListener('scroll', measure)
    document.addEventListener('focusin', onFocusIn)
    measure()
  })

  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    if (vv) {
      vv.removeEventListener('resize', measure)
      vv.removeEventListener('scroll', measure)
    }
    document.removeEventListener('focusin', onFocusIn)
    const root = document.documentElement
    root.style.removeProperty('--keyboard-inset')
    root.classList.remove('kb-open')
  })

  return { inset }
}
