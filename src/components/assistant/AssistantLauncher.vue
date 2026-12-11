<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAssistant } from '@/composables/useAssistant'

const { isOpen, open } = useAssistant()

const shortcutHint = navigator.platform.toLowerCase().includes('mac') ? '⌘ I' : 'Ctrl I'

/**
 * O mascote não cobre conteúdo (spec docs/specs/2026/q4/q4-3/central/15-acabamento-geral.md,
 * D4). Ele mora no canto inferior direito (52 px a 22 px da borda) e cobria a
 * última coluna das tabelas e dos cartões (o valor dos Lançamentos, o avatar
 * do Board). Agora:
 * - some ao rolar para baixo e volta ao rolar para cima;
 * - volta sozinho quando a rolagem para por 1,2 s e quando chega ao fim (a
 *   moldura reserva embaixo `--launcher-clearance`, então no fim a última
 *   linha já está acima dele);
 * - nunca some em página sem rolagem, nem por lista pequena (menu, seletor):
 *   só conta quem rola de verdade e tem pelo menos 240 px de altura;
 * - com o foco do teclado nele, aparece;
 * - com `prefers-reduced-motion`, aparece e some sem deslizar.
 *
 * Escuta a rolagem de QUALQUER área (captura no `document`): cada tela tem a
 * sua (o `main` da moldura, a coluna do board, a lista com rolagem própria).
 */
const away = ref(false)
const IDLE_MS = 1200
const MIN_SCROLLER_HEIGHT = 240
/** Passo mínimo para contar como direção (rolagem de trackpad chega em 1 a 2 px). */
const STEP = 6
const anchors = new WeakMap<Element, number>()
let idleTimer: ReturnType<typeof setTimeout> | null = null

function clearIdle() {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = null
}

function comeBack() {
  clearIdle()
  away.value = false
}

function scrollerOf(target: EventTarget | null): Element | null {
  if (target === document || target === window) return document.scrollingElement
  return target instanceof Element ? target : null
}

function onScroll(event: Event) {
  const el = scrollerOf(event.target)
  if (!el) return
  const room = el.scrollHeight - el.clientHeight
  if (room <= 1 || el.clientHeight < MIN_SCROLLER_HEIGHT) return
  const top = el.scrollTop
  // Chegou ao fim: a última linha já passou por cima dele.
  if (top >= room - 4) {
    anchors.set(el, top)
    comeBack()
    return
  }
  const anchor = anchors.get(el)
  if (anchor === undefined) {
    anchors.set(el, top)
  } else if (top - anchor > STEP) {
    anchors.set(el, top)
    away.value = true
  } else if (anchor - top > STEP) {
    anchors.set(el, top)
    away.value = false
  }
  // Parou de rolar por 1,2 s: volta.
  clearIdle()
  if (away.value) idleTimer = setTimeout(comeBack, IDLE_MS)
}

onMounted(() => document.addEventListener('scroll', onScroll, { capture: true, passive: true }))
onBeforeUnmount(() => {
  document.removeEventListener('scroll', onScroll, { capture: true })
  clearIdle()
})

// Tela nova e painel fechado: o mascote volta ao lugar.
const route = useRoute()
watch(() => route.path, comeBack)
watch(isOpen, comeBack)
</script>

<template>
  <Transition name="launcher">
    <button
      v-if="!isOpen"
      class="launcher"
      :class="{ 'launcher--away': away }"
      type="button"
      aria-label="Abrir assistente de IA"
      data-testid="assistant-launcher"
      :data-away="away || undefined"
      @click="open"
      @focus="comeBack"
    >
      <span class="launcher-orb">
        <img src="/brand/marca.svg" alt="" class="launcher-face" draggable="false" />
      </span>
      <span class="launcher-tip">
        Assistente
        <kbd>{{ shortcutHint }}</kbd>
      </span>
    </button>
  </Transition>
</template>

<style scoped>
.launcher {
  position: fixed;
  right: 22px;
  bottom: calc(22px + var(--shell-bottom-inset, 0px));
  z-index: 9996;
  display: flex;
  align-items: center;
  gap: 0;
  height: 52px;
  width: 52px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  cursor: pointer;
  font-family: inherit;
  /* Sair e voltar do canto ao rolar (D4): só transform e opacity (X6). */
  transition:
    transform var(--motion) var(--motion-ease),
    opacity var(--motion) var(--motion-ease);
}

/* Rolando para baixo: desce para fora da tela e não pega clique. */
.launcher--away {
  transform: translateY(calc(100% + 22px));
  opacity: 0;
  pointer-events: none;
}

/* Foco do teclado sempre mostra (o `focus` também tira o `away`). */
.launcher--away:focus-visible {
  transform: none;
  opacity: 1;
}

.launcher-orb {
  position: relative;
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: 50%;
  /* Fundo creme da marca: preenche os cantos do selo (squircle) que o circulo
     recorta, deixando um disco creme limpo sob a carinha nos dois temas. */
  background: var(--brand-body);
  box-shadow:
    var(--shadow),
    0 0 0 1px color-mix(in srgb, var(--brand-ink) 22%, transparent);
  /* Sem balanço nem pulso em laço (spec central/09, X6: nada anima sem a
     pessoa ter feito algo). Só reage ao hover e ao clique. */
  transition:
    transform var(--motion) var(--motion-ease),
    box-shadow var(--motion) var(--motion-ease);
}

/* A carinha do mascote (o mesmo selo do app bar). Levemente ampliada para
   respirar dentro do disco; "acorda" com uma balancada no hover. */
.launcher-face {
  width: 100%;
  height: 100%;
  object-fit: contain;
  transform: scale(1.12);
  transition: transform var(--motion-slow) var(--motion-ease);
}

/* Tooltip que expande no hover */
.launcher-tip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  max-width: 0;
  overflow: hidden;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
  opacity: 0;
  transition:
    max-width var(--motion-slow) var(--motion-ease),
    opacity var(--motion) var(--motion-ease),
    padding var(--motion-slow) var(--motion-ease);
}

.launcher:hover {
  width: auto;
  padding-right: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
  border: 1px solid var(--border);
}
.launcher:hover .launcher-orb {
  transform: scale(0.94);
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--brand-ink) 22%, transparent);
}
.launcher:hover .launcher-face {
  transform: rotate(-7deg) scale(1.2);
}
.launcher:hover .launcher-tip {
  max-width: 160px;
  opacity: 1;
  padding-left: 4px;
}

.launcher:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}
.launcher:active .launcher-orb {
  transform: scale(0.88);
}

.launcher-tip kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--text-3);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 5px;
}

.launcher-enter-active {
  transition:
    transform var(--motion) var(--motion-ease),
    opacity var(--motion) var(--motion-ease);
}
.launcher-leave-active {
  transition:
    transform var(--motion-fast) var(--motion-ease),
    opacity var(--motion-fast) var(--motion-ease);
}
.launcher-enter-from,
.launcher-leave-to {
  transform: scale(0.6) translateY(8px);
  opacity: 0;
}

@media (max-width: 640px) {
  .launcher {
    right: 16px;
    /* Acima da tab bar da moldura de celular (MobileShell define a variável). */
    bottom: calc(16px + var(--shell-bottom-inset, 0px));
  }
}

/* Sem deslizar: aparece e some no lugar. */
@media (prefers-reduced-motion: reduce) {
  .launcher,
  .launcher-orb,
  .launcher-face,
  .launcher-tip,
  .launcher-enter-active,
  .launcher-leave-active {
    transition: none;
  }

  .launcher--away {
    transform: none;
  }

  .launcher-enter-from,
  .launcher-leave-to {
    transform: none;
  }
}
</style>
