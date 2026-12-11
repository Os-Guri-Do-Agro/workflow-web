<script setup lang="ts">
import { useCompactViewport } from '@/composables/useCompactViewport'

/**
 * Esqueleto da moldura enquanto a escolha decide (spec central/01 v1.1, M16).
 * Na primeira entrada (sem a cópia local), `/modos` espera a ala e o
 * financeiro responderem para saber se há escolha de verdade. Antes a tela
 * ficava em branco nesse meio tempo; agora mostra a forma da moldura em que a
 * maioria entra (topo, menu e conteúdo), sem brilho nem animação (nada se
 * move, então não há o que desligar com `prefers-reduced-motion`). Quem tem
 * escolha vê os cartões no lugar dele; quem não tem segue para a moldura de
 * verdade, que ocupa o mesmo lugar.
 *
 * No celular (spec central/13, "próximo passo") o esqueleto copia o topo e a
 * barra de baixo do `MobileShell` (C1 e C2) com as MESMAS medidas: botão de
 * contexto (placa de 28 px, empresa e modo, seta), busca, sequência, sino e
 * avatar em alvos de 44 px, marca só a partir de 600 px, barra de baixo
 * por cima do conteúdo com a área segura. A troca esqueleto para moldura não
 * desloca nada. Se o topo ou a barra do `MobileShell` mudar de medida, mude
 * aqui junto.
 */
const compact = useCompactViewport()
const ROWS = [64, 52, 58, 46, 0, 60, 48, 70, 54]
</script>

<template>
  <div class="mfs" :class="{ 'mfs--compact': compact }" data-testid="mode-frame-skeleton" aria-hidden="true">
    <!-- Celular: o topo novo (`.m-top` do MobileShell). -->
    <div v-if="compact" class="mfs__top mfs__top--phone">
      <img src="/brand/marca.svg" alt="" class="mfs__brand mfs__brand--tablet" width="28" height="28" />
      <span class="mfs__context">
        <span class="mfs__plate" />
        <span class="mfs__context-text">
          <span class="mfs__bar mfs__bar--company" />
          <span class="mfs__bar mfs__bar--mode" />
        </span>
        <span class="mfs__chev" />
      </span>
      <span class="mfs__actions">
        <span class="mfs__slot"><span class="mfs__icon" /></span>
        <span class="mfs__slot mfs__slot--streak"><span class="mfs__icon mfs__icon--round" /><span class="mfs__num" /></span>
        <span class="mfs__slot"><span class="mfs__icon" /></span>
        <span class="mfs__slot"><span class="mfs__dot mfs__dot--avatar" /></span>
      </span>
    </div>
    <!-- Computador: topo de sempre. -->
    <div v-else class="mfs__top">
      <img src="/brand/marca.svg" alt="" class="mfs__brand" width="28" height="28" />
      <span class="mfs__bar mfs__bar--modes" />
      <span class="mfs__bar mfs__bar--pill mfs__bar--wide" />
      <span class="mfs__spacer" />
      <span class="mfs__bar mfs__bar--search" />
      <span class="mfs__dot" />
    </div>
    <div class="mfs__body">
      <div v-if="!compact" class="mfs__side">
        <template v-for="(w, i) in ROWS" :key="i">
          <span v-if="w === 0" class="mfs__gap" />
          <span v-else class="mfs__bar mfs__bar--row" :style="{ width: `${w}%` }" />
        </template>
      </div>
      <div class="mfs__main">
        <span class="mfs__bar mfs__bar--title" />
        <span class="mfs__bar mfs__bar--sub" />
        <span class="mfs__block" />
        <span class="mfs__block mfs__block--short" />
      </div>
    </div>
    <!-- Celular: a barra de baixo (`.m-tabs`), quatro abas e "Mais". -->
    <div v-if="compact" class="mfs__tabs">
      <span v-for="i in 5" :key="i" class="mfs__tab">
        <span class="mfs__tab-icon" />
        <span class="mfs__tab-label" />
      </span>
    </div>
  </div>
</template>

<style scoped>
.mfs {
  display: grid;
  grid-template-rows: 56px minmax(0, 1fr);
  height: 100vh;
  height: 100dvh;
  background: var(--bg);
}

/* Celular: como o `.mobile-shell`, a coluna presa à largura da tela e a barra
   de baixo por cima do conteúdo (o conteúdo reserva o espaço dela). */
.mfs--compact {
  position: relative;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  overflow: hidden;
}

.mfs__top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 14px;
  background: var(--accent-wash);
  border-bottom: 1px solid var(--border);
}

/* Mesmas medidas do `.m-top`: alvos de 44 px + 6 px em cima e embaixo + a área
   segura (entalhe e barra de status com o app instalado). */
.mfs__top--phone {
  gap: 6px;
  min-height: 52px;
  padding: calc(6px + env(safe-area-inset-top, 0px)) max(10px, env(safe-area-inset-right, 0px)) 6px
    max(10px, env(safe-area-inset-left, 0px));
}

.mfs__brand {
  flex: none;
  border-radius: 8px;
}

/* A marca só aparece no tablet (600 px ou mais), como no MobileShell. */
.mfs__brand--tablet {
  display: none;
}

@media (min-width: 600px) {
  .mfs__brand--tablet {
    display: block;
  }
}

.mfs__spacer {
  flex: 1;
}

/* Blocos neutros, um tom acima do fundo (o `--surface-2` puro sumia sobre a
   moldura tingida do acento). Sem brilho nem animação. */
.mfs__bar,
.mfs__dot,
.mfs__block,
.mfs__plate,
.mfs__chev,
.mfs__icon,
.mfs__num,
.mfs__tab-icon,
.mfs__tab-label {
  display: block;
  background: color-mix(in srgb, var(--text) 7%, transparent);
  border-radius: var(--radius-xs);
}

.mfs__bar--pill {
  width: 92px;
  height: 26px;
  border-radius: var(--radius-sm);
}

.mfs__bar--wide {
  width: 120px;
}

/* O segmentado de modos (`ModeSwitcher`): Board e Tudo com o nome, e só os
   ícones abaixo de 1180 px, como o de verdade. */
.mfs__bar--modes {
  flex: none;
  width: 180px;
  height: 34px;
  border-radius: var(--radius-md);
}

@media (max-width: 1179.98px) {
  .mfs__bar--modes {
    width: 92px;
  }
}

.mfs__bar--search {
  width: 280px;
  height: 30px;
  border-radius: var(--radius-sm);
}

.mfs__dot {
  width: 30px;
  height: 30px;
  border-radius: 50%;
}

/* ── Topo do celular ───────────────────────────────────────────────────── */

/* Botão de contexto (`.m-context`): ocupa o que sobra da linha. */
.mfs__context {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 2px 6px 2px 2px;
}

/* Placa do modo (`ModePlate` de 28 px). */
.mfs__plate {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
}

/* Empresa (15 px, 700) em cima e "Modo X" (12 px) embaixo. */
.mfs__context-text {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
  min-width: 0;
}

.mfs__bar--company {
  width: 132px;
  max-width: 100%;
  height: 13px;
}

.mfs__bar--mode {
  width: 72px;
  max-width: 80%;
  height: 10px;
}

.mfs__chev {
  flex: none;
  width: 12px;
  height: 12px;
  border-radius: 3px;
}

/* Busca, sequência, sino e avatar (`.m-actions`). */
.mfs__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.mfs__slot {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
}

/* Sequência compacta: chama de 20 px e o número, 8 px de cada lado. */
.mfs__slot--streak {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  width: auto;
  padding: 0 8px;
}

.mfs__icon {
  width: 18px;
  height: 18px;
  border-radius: 5px;
}

.mfs__icon--round {
  width: 20px;
  height: 20px;
  border-radius: 50%;
}

.mfs__num {
  width: 10px;
  height: 14px;
  border-radius: 3px;
}

/* Avatar de 32 px dentro do alvo de 44. */
.mfs__dot--avatar {
  width: 32px;
  height: 32px;
}

/* ── Corpo ─────────────────────────────────────────────────────────────── */

.mfs__body {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  min-height: 0;
}

.mfs--compact .mfs__body {
  grid-template-columns: minmax(0, 1fr);
  overflow: hidden;
}

.mfs__side {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 22px 16px;
  background: var(--accent-wash);
  border-right: 1px solid var(--border);
}

.mfs__bar--row {
  height: 12px;
}

.mfs__gap {
  height: 10px;
}

.mfs__main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 28px;
}

/* O conteúdo reserva o espaço da barra de baixo, como o `.m-main--tabs`. */
.mfs--compact .mfs__main {
  padding: 20px 16px calc(20px + 58px + env(safe-area-inset-bottom, 0px));
}

.mfs__bar--title {
  width: 240px;
  max-width: 70%;
  height: 22px;
}

.mfs__bar--sub {
  width: 160px;
  max-width: 50%;
  height: 12px;
  margin-bottom: 12px;
}

.mfs__block {
  height: 180px;
  max-width: 760px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
}

.mfs__block--short {
  height: 120px;
}

/* ── Barra de baixo do celular (`.m-tabs` e `.m-tab`) ──────────────────── */

.mfs__tabs {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 4px max(4px, env(safe-area-inset-right, 0px)) calc(4px + env(safe-area-inset-bottom, 0px))
    max(4px, env(safe-area-inset-left, 0px));
  background: var(--surface);
  border-top: 1px solid var(--border);
}

.mfs__tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 50px;
  padding: 4px 2px;
}

/* Ícone de 20 px no lugar da pílula de 52 x 28 da aba. */
.mfs__tab-icon {
  width: 20px;
  height: 20px;
  margin: 4px 16px;
  border-radius: 5px;
}

/* Rótulo de 11 px. */
.mfs__tab-label {
  width: 32px;
  height: 11px;
  border-radius: 3px;
}
</style>
