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
 * faixa discreta no topo do conteúdo, com duas linhas do que o modo tem e dois
 * botões. Não é modal nem tour: some no "Entendi" (ou ao abrir o lançador) e
 * não volta, em nenhum aparelho (`modes.seen` na conta).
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
    <ModePlate :mode="mode" :size="28" radius="var(--radius-xs)" class="mw__plate" />
    <div class="mw__text">
      <h2 id="mode-welcome-title" class="mw__title">{{ copy.title }}</h2>
      <p class="mw__line">{{ copy.lines[0] }}</p>
      <p class="mw__line">{{ copy.lines[1] }}</p>
    </div>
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
   Fundo da superfície e um fio embaixo, como um aviso da própria moldura. */
.mw {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 24px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
}

.mw__plate {
  margin-top: 1px;
}

.mw__text {
  flex: 1;
  min-width: 0;
}

.mw__title {
  margin: 0 0 2px;
  font-size: 13.5px;
  font-weight: 700;
  line-height: 1.35;
}

/* Linha de leitura confortável; os botões ficam na ponta direita da faixa. */
.mw__line {
  max-width: 82ch;
  margin: 0;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.45;
}

.mw__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
  align-self: center;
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

/* Janela média: os botões descem para baixo do texto, alinhados com ele. */
@media (max-width: 1180px) {
  .mw {
    flex-wrap: wrap;
  }

  .mw__actions {
    flex-basis: 100%;
    padding-left: 40px;
  }
}

/* Celular e toque: alvo de 44 px, margem do conteúdo do celular. */
@media (max-width: 899px), (hover: none) {
  .mw {
    padding: 12px 16px;
  }

  .mw__btn {
    min-height: 44px;
  }
}

@media (max-width: 480px) {
  /* O seletor do topo já mostra a placa do modo: aqui o texto fica com a largura toda. */
  .mw__plate {
    display: none;
  }

  .mw__actions {
    flex-wrap: wrap;
    padding-left: 0;
  }

  .mw__actions .mw__btn {
    flex: 1 1 auto;
    justify-content: center;
  }
}
</style>
