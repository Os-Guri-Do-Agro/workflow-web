<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Pin } from 'lucide-vue-next'
import { useAppMode } from '@/composables/useAppMode'
import { useCompactViewport } from '@/composables/useCompactViewport'
import ModePlate from '@/core/components/shells/shared/ModePlate.vue'
import { hotkeyLabel } from './mode-hotkeys'
import { openLauncher } from './launcher-state'
import { welcomeCopy } from './mode-welcome'

/**
 * Boas-vindas da primeira vez em cada modo (spec central/01 v1.1, M17): uma
 * faixa discreta no topo do conteúdo e dois botões. Não é modal nem tour: some
 * no "Entendi" (ou ao abrir o lançador) e não volta, em nenhum aparelho
 * (`modes.seen` na conta).
 *
 * Compacta desde a spec central/15 (D5): no desktop é UMA linha (placa,
 * título, uma frase curta e os botões). A frase curta só aparece se couber
 * inteira ao lado do título (senão some, sem reticências); as duas linhas
 * completas vão no `title` e para o leitor de tela. No celular, título e frase
 * em até duas linhas e os botões lado a lado.
 *
 * Só aparece depois de a conta responder (`prefsLoaded`): quem já viu em outro
 * aparelho não vê a faixa piscar enquanto a resposta chega.
 */
const app = useAppMode()

const compact = useCompactViewport()

const mode = computed(() => app.mode.value)
const visible = computed(() => app.prefsLoaded.value && !app.prefs.value.seen.includes(mode.value))
// No celular não há teclado: o texto não cita o atalho.
const copy = computed(() =>
  welcomeCopy(mode.value, { finance: app.access.value.finance, hotkey: compact.value ? null : (m) => hotkeyLabel(m) }),
)
const longText = computed(() => copy.value.lines.join(' '))

const root = ref<HTMLElement | null>(null)
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

function markSeen() {
  void app.markSeen(mode.value)
}

/**
 * "Entendi" pelo teclado: o botão some com a faixa, e o foco iria parar no
 * `body`. Vai para o primeiro controle do conteúdo, onde a faixa estava (spec
 * central/09, X8).
 */
function dismiss() {
  const main = root.value?.closest('main') ?? null
  const hadFocus = !!root.value && root.value.contains(document.activeElement)
  markSeen()
  if (hadFocus && main) void nextTick(() => main.querySelector<HTMLElement>(FOCUSABLE)?.focus({ preventScroll: true }))
}

/** O lançador toma o foco e o devolve ao botão de grade quando fecha. */
function pinTools() {
  markSeen()
  openLauncher()
}
</script>

<template>
  <section
    v-if="visible"
    ref="root"
    class="mw"
    aria-labelledby="mode-welcome-title"
    data-testid="mode-welcome"
    :data-mode="mode"
  >
    <ModePlate :mode="mode" :size="22" radius="var(--radius-xs)" class="mw__plate" />
    <div class="mw__text" :title="longText">
      <h2 id="mode-welcome-title" class="mw__title">{{ copy.title }}</h2>
      <!-- A frase curta é para o olho; o leitor de tela recebe as duas linhas inteiras. -->
      <p class="mw__short" aria-hidden="true">{{ copy.short }}</p>
    </div>
    <p class="mw__sr">{{ longText }}</p>
    <div class="mw__actions">
      <button type="button" class="mw__btn" data-action="welcome-pin" @click="pinTools">
        <Pin :size="14" aria-hidden="true" />
        Fixar ferramentas no menu
      </button>
      <button type="button" class="mw__btn mw__btn--primary" data-action="welcome-ok" @click="dismiss">Entendi</button>
    </div>
  </section>
</template>

<style scoped>
/* Faixa na largura do conteúdo (e não caixa solta): cada tela tem a sua
   margem (Dashboard 28 px, ala 20 px) e uma caixa ficaria torta em alguma.
   Fundo da superfície e um fio embaixo, como um aviso da própria moldura.
   Desktop: uma linha só, da altura de um botão mais o respiro. */
.mw {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 24px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
}

.mw__plate {
  flex: none;
}

/* Título e frase curta numa linha que nunca quebra: a altura é de uma linha
   e o que não cabe desce para a segunda, que fica escondida. Assim a frase
   aparece inteira ou não aparece (nada de "Lançamentos, orça..."). */
.mw__text {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 8px;
  flex: 1;
  min-width: 0;
  height: 20px;
  overflow: hidden;
  font-size: 13px;
  line-height: 20px;
}

.mw__title {
  flex: none;
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  line-height: 20px;
  white-space: nowrap;
}

.mw__short {
  margin: 0;
  color: var(--text-2);
  white-space: nowrap;
}

/* Só para leitor de tela (o recorte mantém o texto na árvore e no innerText). */
.mw__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  padding: 0;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

.mw__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  margin-left: auto;
}

.mw__btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.mw__btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-2);
}

.mw__btn--primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-fg);
}

.mw__btn--primary:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 88%, var(--text));
}

.mw__btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Retorno na hora ao apertar (spec central/09, X1). */
.mw__btn {
  transition: transform var(--motion-fast, 120ms) var(--motion-ease, cubic-bezier(0.2, 0, 0, 1));
}

.mw__btn:active {
  transform: scale(0.98);
}

@media (prefers-reduced-motion: reduce) {
  .mw__btn {
    transition: none;
  }

  .mw__btn:active {
    transform: none;
  }
}

/* Celular e tablet: título e frase em até duas linhas, botões lado a lado
   embaixo, com alvo de 44 px. */
@media (max-width: 899px) {
  .mw {
    flex-wrap: wrap;
    align-items: flex-start;
    row-gap: 8px;
    padding: 10px 16px;
  }

  .mw__plate {
    margin-top: 1px;
  }

  .mw__text {
    flex-direction: column;
    flex-wrap: nowrap;
    align-items: stretch;
    height: auto;
    overflow: visible;
    line-height: 1.4;
  }

  .mw__title {
    font-size: 14px;
    line-height: 1.4;
    white-space: normal;
  }

  .mw__short {
    white-space: normal;
  }

  .mw__actions {
    flex-basis: 100%;
    margin-left: 0;
  }

  .mw__btn {
    flex: 1 1 auto;
    justify-content: center;
    min-height: 44px;
    white-space: normal;
    text-align: center;
    line-height: 1.2;
  }
}

/* Toque no desktop (tablet grande): alvo de 44 px também. */
@media (hover: none) {
  .mw__btn {
    min-height: 44px;
  }
}

@media (max-width: 480px) {
  /* O seletor do topo já mostra a placa do modo: aqui o texto fica com a largura toda. */
  .mw__plate {
    display: none;
  }
}
</style>
