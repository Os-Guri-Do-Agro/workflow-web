<script setup lang="ts">
import { useCompactViewport } from '@/composables/useCompactViewport'

/**
 * Esqueleto da moldura enquanto a escolha decide (spec central/01 v1.1, M16).
 * Na primeira entrada (sem a cópia local), `/modos` espera a ala e o
 * financeiro responderem para saber se há escolha de verdade. Antes a tela
 * ficava em branco nesse meio tempo; agora mostra a forma da moldura em que a
 * maioria entra (topo, menu e conteúdo), sem brilho nem animação. Quem tem
 * escolha vê os cartões no lugar dele; quem não tem segue para a moldura de
 * verdade, que ocupa o mesmo lugar.
 */
const compact = useCompactViewport()
const ROWS = [64, 52, 58, 46, 0, 60, 48, 70, 54]
</script>

<template>
  <div class="mfs" :class="{ 'mfs--compact': compact }" data-testid="mode-frame-skeleton" aria-hidden="true">
    <div class="mfs__top">
      <img src="/brand/marca.svg" alt="" class="mfs__brand" width="28" height="28" />
      <span class="mfs__bar mfs__bar--pill" />
      <span v-if="!compact" class="mfs__bar mfs__bar--pill mfs__bar--wide" />
      <span class="mfs__spacer" />
      <span v-if="!compact" class="mfs__bar mfs__bar--search" />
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
    <div v-if="compact" class="mfs__tabs">
      <span v-for="i in 5" :key="i" class="mfs__tab" />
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

.mfs--compact {
  grid-template-rows: auto minmax(0, 1fr) auto;
}

.mfs__top {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 14px;
  background: var(--accent-wash);
  border-bottom: 1px solid var(--border);
}

.mfs--compact .mfs__top {
  min-height: 52px;
  padding: calc(6px + env(safe-area-inset-top, 0px)) 10px 6px;
}

.mfs__brand {
  flex: none;
  border-radius: 8px;
}

.mfs__spacer {
  flex: 1;
}

/* Blocos neutros, um tom acima do fundo (o `--surface-2` puro sumia sobre a
   moldura tingida do acento). Sem brilho nem animação. */
.mfs__bar,
.mfs__dot,
.mfs__block,
.mfs__tab {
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

.mfs__body {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  min-height: 0;
}

.mfs--compact .mfs__body {
  grid-template-columns: minmax(0, 1fr);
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

.mfs--compact .mfs__main {
  padding: 20px 16px;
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

.mfs__tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 12px;
  padding: 12px 18px calc(12px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--border);
  background: var(--surface);
}

.mfs__tab {
  height: 34px;
  border-radius: var(--radius-md);
}
</style>
