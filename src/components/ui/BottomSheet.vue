<script setup lang="ts">
/**
 * BottomSheet: folha de baixo do celular (spec central/09, X7), no padrão do iOS.
 *
 * - Puxador no topo; arrastar para baixo fecha (pelo puxador, pelo cabeçalho ou
 *   pelo corpo quando ele está rolado até o topo). Gesto rápido também fecha.
 * - Sobe com a curva de folha (`--motion-ease-sheet`), fundo escurece (`--scrim`).
 * - Esc fecha, o foco entra na folha e volta para quem abriu; Tab fica dentro.
 * - Respeita a área segura (barra de gestos do iPhone).
 * - `dismissible=false` (formulário com algo em andamento): não fecha por gesto,
 *   Esc nem toque fora; o arraste só estica e volta.
 *
 *   <BottomSheet v-model:open="aberto" label="Mover para">
 *     <template #header><h2>Mover para</h2></template>
 *     <ul>...</ul>
 *     <template #footer><button>Cancelar</button></template>
 *   </BottomSheet>
 *
 * Acima de 640 px ela continua presa embaixo, com no máximo 560 px de largura.
 * Para diálogo comum que vira folha só no celular, use o `AppDialog` com
 * `sheet-on-phone`.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useSheetDrag } from '@/composables/ux/useSheetDrag'

const props = withDefaults(
  defineProps<{
    open: boolean
    /** Rótulo acessível (aria-label). */
    label: string
    /** Fecha por gesto, Esc e toque fora. */
    dismissible?: boolean
    /** Altura máxima (padrão: 92% da tela visível). */
    maxHeight?: string
  }>(),
  { dismissible: true, maxHeight: '92dvh' },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  /** Terminou de sair da tela. */
  closed: []
}>()

const panel = ref<HTMLElement | null>(null)
const body = ref<HTMLElement | null>(null)
let lastFocus: HTMLElement | null = null

function close() {
  if (!props.dismissible) return
  emit('update:open', false)
}

const drag = useSheetDrag({
  panel,
  canDismiss: () => props.dismissible,
  onDismiss: () => emit('update:open', false),
})

watch(body, (el) => drag.bindScroller(el))

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

watch(
  () => props.open,
  (open) => {
    if (open) {
      lastFocus = document.activeElement as HTMLElement | null
      void nextTick(() => {
        const target = panel.value?.querySelector<HTMLElement>('[autofocus]')
        ;(target ?? panel.value)?.focus({ preventScroll: true })
      })
    } else {
      // Devolve o foco a quem abriu (X8), sem rolar a tela de trás.
      const back = lastFocus
      lastFocus = null
      if (back && document.contains(back)) back.focus({ preventScroll: true })
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  if (props.open && lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true })
})

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.stopPropagation()
    close()
    return
  }
  if (event.key !== 'Tab' || !panel.value) return
  const items = [...panel.value.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
  if (!items.length) {
    event.preventDefault()
    return
  }
  const first = items[0]!
  const last = items[items.length - 1]!
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}

const panelStyle = computed(() => ({ maxHeight: props.maxHeight }))
</script>

<template>
  <Teleport to="body">
    <Transition name="ux-fade">
      <div v-if="open" class="bs-scrim" aria-hidden="true" @click="close" />
    </Transition>
    <Transition name="ux-sheet" @after-leave="emit('closed')">
      <section
        v-if="open"
        ref="panel"
        class="bs"
        :class="{ 'bs--dragging': drag.dragging.value }"
        role="dialog"
        aria-modal="true"
        :aria-label="label"
        tabindex="-1"
        :style="panelStyle"
        @keydown="onKeydown"
      >
        <div class="bs-handle-zone" @pointerdown="drag.onHandlePointerDown">
          <span class="bs-grabber" aria-hidden="true" />
          <div v-if="$slots.header" class="bs-header"><slot name="header" /></div>
        </div>
        <div ref="body" class="bs-body"><slot /></div>
        <footer v-if="$slots.footer" class="bs-footer"><slot name="footer" /></footer>
      </section>
    </Transition>
  </Teleport>
</template>

<style scoped>
.bs-scrim {
  position: fixed;
  inset: 0;
  z-index: 5000;
  background: var(--scrim);
}

.bs {
  position: fixed;
  z-index: 5001;
  inset-inline: 0;
  bottom: 0;
  margin-inline: auto;
  width: 100%;
  max-width: 560px;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-strong);
  border-bottom: 0;
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-overlay);
  outline: none;
  touch-action: pan-y;
}

/* Zona de pegar: puxador + cabeçalho. Sem rolagem nem seleção, para o dedo
   arrastar a folha e não a página. */
.bs-handle-zone {
  flex: none;
  touch-action: none;
  user-select: none;
  cursor: grab;
}

.bs--dragging .bs-handle-zone {
  cursor: grabbing;
}

.bs-grabber {
  display: block;
  width: 36px;
  height: 5px;
  margin: 8px auto 4px;
  border-radius: 3px;
  background: var(--border-strong);
}

.bs-header {
  padding: 4px 16px 8px;
}

.bs-body {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 16px 16px;
}

/* Sem rodapé, o corpo é quem respeita a barra de gestos. */
.bs-body:last-child {
  padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
}

.bs-footer {
  flex: none;
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--border);
}
</style>
