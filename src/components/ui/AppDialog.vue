<script setup lang="ts">
/**
 * AppDialog — a casca de overlay do design system (Teleport + tokens). É o
 * substituto do `v-dialog` legado: scrim tokenizado (`--scrim`), Esc fecha,
 * foco entra no painel ao abrir e volta pra onde estava ao fechar, tamanhos
 * padronizados (sm 400 / md 520 / lg 640 / xl 900).
 *
 * O conteúdo é 100% slot: cada dialog monta seu header/corpo/footer (padrão dos
 * overlays já migrados: ícone à esquerda, X à direita, footer com ghost +
 * primary). Para confirmação simples use o `ConfirmDialog`, que já embrulha
 * esta casca com o layout pronto.
 *
 * `sheet-on-phone` (spec central/09, X7): no celular em retrato (até 640 px) o
 * diálogo vira folha de baixo, com puxador e arrastar para fechar (pelo puxador
 * ou pelo conteúdo rolado até o topo). `persistent`/`loading` seguem valendo:
 * a folha só estica e volta.
 *
 * Teclado virtual (folha): o teclado do celular encolhe só o `visualViewport`
 * (iOS e Chrome Android desde o 108); um `position: fixed` com `bottom: 0`
 * ficaria com o rodapé e o campo em foco ATRÁS dele. Com a folha aberta, o
 * overlay recebe de `padding` o que o viewport visual não mostra (em cima e
 * embaixo) e a altura máxima da folha passa a ser a área visível: os botões
 * ficam logo acima do teclado e o campo em foco volta para a vista.
 *
 * Quando ligar (spec central/09): conteúdo curto ou com cabeçalho, corpo que
 * rola e rodapé; sem layout próprio de celular no módulo (ex.: `.fm-sheet` do
 * Financeiro, que já ocupa a tela); formulário com texto digitado e caro de
 * perder usa `persistent` (a folha só estica).
 */
import { computed, nextTick, ref, watch } from 'vue'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { useSheetDrag } from '@/composables/ux/useSheetDrag'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    /** Rótulo acessível (aria-label) do dialog. */
    label: string
    size?: 'sm' | 'md' | 'lg' | 'xl'
    /** Trava TODO fechamento (Esc/scrim) enquanto uma ação roda. */
    loading?: boolean
    /** Não fecha no clique do scrim (forms com muito estado digitado). */
    persistent?: boolean
    /** No celular, vira folha de baixo com arrastar para fechar. */
    sheetOnPhone?: boolean
  }>(),
  {
    size: 'md',
    loading: false,
    persistent: false,
    sheetOnPhone: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const panel = ref<HTMLElement | null>(null)
let lastFocus: HTMLElement | null = null

const isPhone = usePhoneViewport()
const asSheet = computed(() => props.sheetOnPhone && isPhone.value)

const drag = useSheetDrag({
  panel,
  enabled: () => asSheet.value,
  canDismiss: () => !props.loading && !props.persistent,
  onDismiss: () => emit('update:modelValue', false),
})

watch([panel, asSheet], ([el, sheet]) => drag.bindScroller(sheet ? el : null))

// ── Folha + teclado virtual: a folha mora na área visível ──
const overlay = ref<HTMLElement | null>(null)
const visibleBox = ref<{ top: number; bottom: number; height: number } | null>(null)
const vv = typeof window !== 'undefined' ? (window.visualViewport ?? null) : null
const trackViewport = computed(() => !!vv && props.modelValue && asSheet.value)

function measureViewport() {
  const el = overlay.value
  if (!vv || !el || !trackViewport.value) {
    visibleBox.value = null
    return
  }
  // O overlay é `fixed; inset: 0` (viewport de layout, que o teclado não muda).
  const top = Math.max(0, Math.round(vv.offsetTop))
  const bottom = Math.max(0, Math.round(el.clientHeight - (vv.offsetTop + vv.height)))
  visibleBox.value = top === 0 && bottom === 0 ? null : { top, bottom, height: Math.round(vv.height) }
}

/** Depois que a folha encolheu, o campo em foco volta para a vista. */
function keepFocusedFieldVisible() {
  const active = document.activeElement as HTMLElement | null
  if (!active || !panel.value?.contains(active)) return
  if (!active.matches('input, textarea, select, [contenteditable="true"]')) return
  requestAnimationFrame(() => active.scrollIntoView({ block: 'nearest' }))
}

watch(
  trackViewport,
  (on, _old, onCleanup) => {
    if (!on || !vv) {
      visibleBox.value = null
      return
    }
    const onResize = () => {
      measureViewport()
      keepFocusedFieldVisible()
    }
    vv.addEventListener('resize', onResize, { passive: true })
    vv.addEventListener('scroll', measureViewport, { passive: true })
    void nextTick(measureViewport)
    onCleanup(() => {
      vv.removeEventListener('resize', onResize)
      vv.removeEventListener('scroll', measureViewport)
    })
  },
  { immediate: true },
)

const overlayStyle = computed(() => {
  const box = visibleBox.value
  if (!asSheet.value || !box) return undefined
  return {
    paddingTop: `${box.top}px`,
    paddingBottom: `${box.bottom}px`,
    '--dlg-visible-h': `${box.height}px`,
  }
})

/** Teclado aberto: a área segura de baixo fica atrás dele, não sob a folha. */
const keyboardOpen = computed(() => (visibleBox.value?.bottom ?? 0) > 80)

function close() {
  if (props.loading) return
  emit('update:modelValue', false)
}

function onScrim() {
  if (props.persistent) return
  close()
}

// Foco: ao abrir, entra no primeiro campo focável do painel (ou no painel, que
// tem tabindex=-1 — é o que faz o Esc funcionar sem clique prévio); ao fechar,
// devolve pra quem abriu.
watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      lastFocus = document.activeElement as HTMLElement | null
      void nextTick(() => {
        const target = panel.value?.querySelector<HTMLElement>(
          '[autofocus], input:not([type=hidden]):not([disabled]), textarea, select, button:not([disabled])',
        )
        ;(target ?? panel.value)?.focus()
      })
    } else {
      lastFocus?.focus?.()
      lastFocus = null
    }
  },
)
</script>

<template>
  <Teleport to="body">
    <Transition :name="asSheet ? 'dlg-sheet' : 'dlg'">
      <div
        v-if="modelValue"
        ref="overlay"
        class="dlg-overlay"
        :class="{ 'dlg-overlay--sheet': asSheet, 'dlg-overlay--keyboard': asSheet && keyboardOpen }"
        :style="overlayStyle"
        @mousedown.self="onScrim"
        @keydown.esc.stop="close"
      >
        <section
          ref="panel"
          class="dlg"
          :class="[`dlg--${size}`, { 'dlg--sheet': asSheet }]"
          role="dialog"
          aria-modal="true"
          :aria-label="label"
          tabindex="-1"
        >
          <div v-if="asSheet" class="dlg-grabber-zone" @pointerdown="drag.onHandlePointerDown">
            <span class="dlg-grabber" aria-hidden="true" />
          </div>
          <slot />
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.dlg-overlay {
  position: fixed;
  inset: 0;
  z-index: 5000;
  display: grid;
  place-items: center;
  padding: 20px;
  /* Sem blur de vidro (spec board-tarefas-redesign, D7): o scrim escurece e
     basta. O desfoque era movimento e profundidade gratuitos atrás de todo
     diálogo, e custava GPU em cada abertura. */
  background: var(--scrim);
}

.dlg {
  width: min(var(--dlg-w), 100%);
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-xl);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-overlay);
  outline: none;
}

.dlg--sm {
  --dlg-w: 400px;
}
.dlg--md {
  --dlg-w: 520px;
}
.dlg--lg {
  --dlg-w: 640px;
}
.dlg--xl {
  --dlg-w: 900px;
}

/* Entrada com um assentar sutil (sem mola exagerada: overlay não é brinquedo). */
.dlg-enter-active {
  transition: opacity var(--motion) var(--motion-ease);
}
.dlg-enter-active .dlg {
  transition:
    transform var(--motion) var(--motion-ease),
    opacity var(--motion) var(--motion-ease);
}
.dlg-leave-active {
  transition: opacity var(--motion-fast) var(--motion-ease);
}
.dlg-enter-from,
.dlg-leave-to {
  opacity: 0;
}
.dlg-enter-from .dlg {
  transform: translateY(8px) scale(0.985);
  opacity: 0;
}

/* ── Folha de baixo no celular (sheet-on-phone) ──
   Seletores com duas classes: ganham de layout de celular que um módulo tenha
   posto no diálogo (ex.: `.dlg:has(...)`), sem depender da ordem do CSS. */
.dlg-overlay.dlg-overlay--sheet {
  place-items: end stretch;
  align-items: end;
  padding: 0;
}

.dlg.dlg--sheet {
  width: 100%;
  /* `--dlg-visible-h` = altura visível com o teclado aberto (ver o script). */
  max-height: min(92dvh, calc(var(--dlg-visible-h, 100dvh) - 12px));
  border-bottom: 0;
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  /* Conteúdo que não rola sozinho rola aqui; o puxador fica preso no topo. */
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* Teclado aberto: ele já cobre a área segura de baixo. */
.dlg-overlay--keyboard > .dlg.dlg--sheet {
  padding-bottom: 0;
}

.dlg-grabber-zone {
  position: sticky;
  top: 0;
  z-index: 1;
  flex: none;
  display: grid;
  place-items: center;
  height: 22px;
  background: var(--surface);
  touch-action: none;
  cursor: grab;
}

.dlg-grabber {
  width: 36px;
  height: 5px;
  border-radius: 3px;
  background: var(--border-strong);
}

.dlg-sheet-enter-active {
  transition: opacity var(--motion) var(--motion-ease);
}
.dlg-sheet-enter-active .dlg {
  transition: transform var(--motion-slow) var(--motion-ease-sheet);
}
.dlg-sheet-leave-active {
  transition: opacity var(--motion) var(--motion-ease);
}
.dlg-sheet-leave-active .dlg {
  transition: transform var(--motion) var(--motion-ease-sheet);
}
.dlg-sheet-enter-from,
.dlg-sheet-leave-to {
  opacity: 0;
}
.dlg-sheet-enter-from .dlg,
.dlg-sheet-leave-to .dlg {
  transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
  .dlg-enter-active,
  .dlg-leave-active,
  .dlg-enter-active .dlg,
  .dlg-sheet-enter-active,
  .dlg-sheet-leave-active,
  .dlg-sheet-enter-active .dlg,
  .dlg-sheet-leave-active .dlg {
    transition-duration: 1ms;
  }
}
</style>
