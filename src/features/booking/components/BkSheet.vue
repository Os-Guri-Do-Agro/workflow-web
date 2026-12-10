<script setup lang="ts">
/**
 * Folha de baixo do celular (spec central/09, X7 e X8), com a mesma API do
 * `AppDialog` (v-model, `label`, `loading`, `persistent`) para quem troca um
 * pelo outro conforme a largura (`usePhoneViewport`).
 *
 * - Puxador no topo; arrastar para baixo mais de 96 px (ou rápido) fecha.
 * - Esc fecha; o foco entra no primeiro campo e volta para quem abriu; Tab
 *   não sai da folha.
 * - Área segura do iPhone embaixo; `prefers-reduced-motion` tira o movimento.
 * - `loading` trava fechar (como no AppDialog).
 */
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    label: string
    loading?: boolean
    persistent?: boolean
    /** Aceito só para ter a mesma API do AppDialog: a folha ocupa a largura toda. */
    size?: 'sm' | 'md' | 'lg' | 'xl'
  }>(),
  { loading: false, persistent: false, size: 'md' },
)
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const panel = ref<HTMLElement | null>(null)
const dragY = ref(0)
const dragging = ref(false)
let lastFocus: HTMLElement | null = null
let startY = 0
let startAt = 0

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

function close() {
  if (props.loading) return
  emit('update:modelValue', false)
}

function onScrim() {
  if (!props.persistent) close()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.stopPropagation()
    close()
    return
  }
  if (event.key !== 'Tab' || !panel.value) return
  const items = [...panel.value.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
  if (!items.length) return
  const first = items[0]!
  const last = items[items.length - 1]!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

// ─── Arrastar para fechar (pelo puxador) ───────────────────────────────────
function onPointerDown(event: PointerEvent) {
  if (props.loading) return
  dragging.value = true
  startY = event.clientY
  startAt = performance.now()
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent) {
  if (!dragging.value) return
  dragY.value = Math.max(0, event.clientY - startY)
}

function onPointerUp() {
  if (!dragging.value) return
  dragging.value = false
  const elapsed = Math.max(1, performance.now() - startAt)
  const fast = dragY.value / elapsed > 0.6
  if (dragY.value > 96 || (fast && dragY.value > 24)) close()
  dragY.value = 0
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      lastFocus = document.activeElement as HTMLElement | null
      void nextTick(() => {
        const target = panel.value?.querySelector<HTMLElement>(
          '[autofocus], input:not([type=hidden]):not([disabled]), textarea, button:not([disabled])',
        )
        ;(target ?? panel.value)?.focus()
      })
    } else {
      dragY.value = 0
      lastFocus?.focus?.()
      lastFocus = null
    }
  },
)

onBeforeUnmount(() => {
  lastFocus = null
})
</script>

<template>
  <Teleport to="body">
    <Transition name="bk-sheet">
      <div v-if="modelValue" class="bk-sheet-overlay" @mousedown.self="onScrim" @keydown="onKeydown">
        <section
          ref="panel"
          class="bk-sheet"
          :class="{ 'is-dragging': dragging }"
          :style="dragY ? { transform: `translateY(${dragY}px)` } : undefined"
          role="dialog"
          aria-modal="true"
          :aria-label="label"
          tabindex="-1"
        >
          <div
            class="bk-sheet__grip"
            aria-hidden="true"
            @pointerdown="onPointerDown"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
          >
            <span />
          </div>
          <div class="bk-sheet__body">
            <slot />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.bk-sheet-overlay {
  position: fixed;
  inset: 0;
  z-index: 5000;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  background: var(--scrim);
}

.bk-sheet {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 24px);
  border: 1px solid var(--border-strong);
  border-bottom: none;
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-overlay);
  outline: none;
  transition: transform var(--motion-slow) var(--motion-sheet-ease, var(--motion-ease));
}

.bk-sheet.is-dragging {
  transition: none;
}

.bk-sheet__grip {
  display: flex;
  flex-shrink: 0;
  justify-content: center;
  padding: 10px 0 6px;
  cursor: grab;
  touch-action: none;
}

.bk-sheet__grip span {
  width: 40px;
  height: 5px;
  border-radius: 999px;
  background: var(--border-strong);
}

.bk-sheet__body {
  min-height: 0;
  overflow-y: auto;
  padding-bottom: env(safe-area-inset-bottom);
  overscroll-behavior: contain;
}

.bk-sheet-enter-active,
.bk-sheet-leave-active {
  transition: opacity var(--motion) var(--motion-ease);
}

.bk-sheet-enter-active .bk-sheet,
.bk-sheet-leave-active .bk-sheet {
  transition: transform var(--motion-slow) var(--motion-sheet-ease, var(--motion-ease));
}

.bk-sheet-enter-from,
.bk-sheet-leave-to {
  opacity: 0;
}

.bk-sheet-enter-from .bk-sheet,
.bk-sheet-leave-to .bk-sheet {
  transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
  .bk-sheet,
  .bk-sheet-enter-active,
  .bk-sheet-leave-active,
  .bk-sheet-enter-active .bk-sheet,
  .bk-sheet-leave-active .bk-sheet {
    transition-duration: 1ms;
  }
}
</style>
