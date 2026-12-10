import { onBeforeUnmount, ref, type Ref } from 'vue'

/**
 * Arrastar para fechar uma folha de baixo (spec central/09, X7), como no iOS:
 * - pelo puxador e pelo cabeçalho (ponteiro: dedo, mouse ou caneta);
 * - pelo CORPO quando ele está rolado até o topo e o dedo desce (toque);
 * - fecha se passou de 25% da altura OU se o gesto foi rápido (> 0,5 px/ms);
 *   senão volta para o lugar com a curva de folha;
 * - para cima resiste (elástico), e com `canDismiss() = false` (formulário
 *   travado) também resiste para baixo: a folha avisa que não fecha.
 *
 * Quem usa liga `onHandlePointerDown` no puxador/cabeçalho e `bindScroller` no
 * corpo rolável. O deslocamento vai direto no `style.transform` do painel (sem
 * passar pelo Vue a cada quadro).
 */
export interface SheetDragOptions {
  panel: Ref<HTMLElement | null>
  /** Pode arrastar agora? (ex.: só no celular) */
  enabled?: () => boolean
  /** Pode fechar? `false` = só elástico. */
  canDismiss?: () => boolean
  /** Fechou pelo gesto. A folha já está saindo pela parte de baixo. */
  onDismiss: () => void
}

const DISMISS_FRACTION = 0.25
const DISMISS_VELOCITY = 0.5 // px/ms
const RUBBER = 0.25

export function useSheetDrag(options: SheetDragOptions) {
  const dragging = ref(false)
  let startY = 0
  let offset = 0
  let samples: Array<{ y: number; t: number }> = []
  let pointerId: number | null = null
  let touchTracking = false
  let touchStartY = 0
  let touchStartX = 0

  const enabled = () => options.enabled?.() ?? true
  const canDismiss = () => options.canDismiss?.() ?? true

  function setOffset(value: number) {
    offset = value
    const el = options.panel.value
    if (el) el.style.transform = value === 0 ? '' : `translateY(${value}px)`
  }

  function resist(dy: number): number {
    if (dy < 0) return dy * RUBBER
    if (!canDismiss()) return dy * RUBBER
    return dy
  }

  function begin(y: number) {
    const el = options.panel.value
    if (!el) return
    dragging.value = true
    startY = y
    samples = [{ y, t: performance.now() }]
    el.style.transition = 'none'
  }

  function move(y: number) {
    samples.push({ y, t: performance.now() })
    if (samples.length > 6) samples.shift()
    setOffset(resist(y - startY))
  }

  function velocity(): number {
    if (samples.length < 2) return 0
    const last = samples[samples.length - 1]!
    // Velocidade dos últimos ~80 ms: o gesto rápido no fim é o que conta.
    const first = samples.find((s) => last.t - s.t <= 80) ?? samples[0]!
    const dt = last.t - first.t
    return dt > 0 ? (last.y - first.y) / dt : 0
  }

  function end() {
    const el = options.panel.value
    dragging.value = false
    if (!el) return
    const height = el.getBoundingClientRect().height || 1
    const shouldClose = canDismiss() && offset > 0 && (offset > height * DISMISS_FRACTION || velocity() > DISMISS_VELOCITY)
    el.style.transition = 'transform var(--motion) var(--motion-ease-sheet)'
    if (shouldClose) {
      // Sai do ponto onde o dedo soltou, sem voltar ao topo antes.
      el.style.transform = 'translateY(100%)'
      offset = 0
      options.onDismiss()
      return
    }
    setOffset(0)
    const clear = () => {
      el.style.transition = ''
      el.removeEventListener('transitionend', clear)
    }
    el.addEventListener('transitionend', clear)
  }

  // ── Puxador e cabeçalho: Pointer Events ──
  function onHandlePointerDown(event: PointerEvent) {
    if (!enabled() || event.button !== 0) return
    // Botão dentro do cabeçalho (X, ações) continua sendo botão.
    if ((event.target as Element | null)?.closest('button, a, input, textarea, select, [role="button"]')) return
    pointerId = event.pointerId
    ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
    begin(event.clientY)
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      move(e.clientY)
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      pointerId = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      end()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  // ── Corpo rolável: toque, só a partir do topo e descendo ──
  let scroller: HTMLElement | null = null
  let touchBlocked = false

  /** Algum trecho rolável entre o dedo e a folha ainda não está no topo? */
  function scrolledAway(target: EventTarget | null): boolean {
    let node = target instanceof Element ? target : null
    while (node && scroller && node !== scroller.parentElement) {
      if (node instanceof HTMLElement && node.scrollTop > 0) {
        const overflow = getComputedStyle(node).overflowY
        if (overflow === 'auto' || overflow === 'scroll') return true
      }
      if (node === scroller) break
      node = node.parentElement
    }
    return false
  }

  function onTouchStart(e: TouchEvent) {
    if (!enabled() || e.touches.length !== 1) return
    touchStartY = e.touches[0]!.clientY
    touchStartX = e.touches[0]!.clientX
    touchTracking = false
    // Campo de texto, controle deslizante e quem pede `data-no-sheet-drag` são do dedo.
    touchBlocked = !!(e.target as Element | null)?.closest?.(
      'input, textarea, select, [contenteditable="true"], [data-no-sheet-drag]',
    )
  }

  function onTouchMove(e: TouchEvent) {
    if (!enabled() || !scroller || touchBlocked || e.touches.length !== 1) return
    const y = e.touches[0]!.clientY
    if (!touchTracking) {
      const dy = y - touchStartY
      // Só gesto para BAIXO e mais vertical que horizontal (faixa de chips rola de lado).
      if (dy <= 4 || dy < Math.abs(e.touches[0]!.clientX - touchStartX) || scrolledAway(e.target)) return
      touchTracking = true
      begin(y)
    }
    // A partir daqui o gesto é da folha, não da rolagem.
    if (e.cancelable) e.preventDefault()
    move(y)
  }

  function onTouchEnd() {
    if (!touchTracking) return
    touchTracking = false
    end()
  }

  function bindScroller(el: HTMLElement | null) {
    if (scroller === el) return
    unbindScroller()
    scroller = el
    if (!el) return
    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    el.addEventListener('touchend', onTouchEnd)
    el.addEventListener('touchcancel', onTouchEnd)
  }

  function unbindScroller() {
    if (!scroller) return
    scroller.removeEventListener('touchstart', onTouchStart)
    scroller.removeEventListener('touchmove', onTouchMove)
    scroller.removeEventListener('touchend', onTouchEnd)
    scroller.removeEventListener('touchcancel', onTouchEnd)
    scroller = null
  }

  /** Volta o painel ao estado sem arraste (ao reabrir). */
  function reset() {
    const el = options.panel.value
    offset = 0
    if (el) {
      el.style.transform = ''
      el.style.transition = ''
    }
  }

  onBeforeUnmount(unbindScroller)

  return { dragging, onHandlePointerDown, bindScroller, reset }
}
