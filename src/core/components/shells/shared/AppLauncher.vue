<script setup lang="ts">
import { ref } from 'vue'
import { Grip } from 'lucide-vue-next'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import LauncherPanel from './LauncherPanel.vue'

/**
 * Lançador do topo (spec central/01, M7; épico D6): botão de grade perto do
 * Ctrl K que abre todas as ferramentas, os modos e os arquivos recentes do
 * Drive. Popover do reka com portal: foco preso enquanto aberto, Esc fecha e
 * devolve o foco ao botão.
 */
const open = ref(false)
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger as-child>
      <button
        type="button"
        class="launcher-btn"
        :class="{ 'is-open': open }"
        aria-label="Todas as ferramentas"
        title="Todas as ferramentas"
        data-testid="app-launcher"
      >
        <Grip :size="17" aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        class="launcher-pop"
        side="bottom"
        align="end"
        :side-offset="8"
        :collision-padding="12"
        :trap-focus="true"
        aria-label="Todas as ferramentas"
      >
        <LauncherPanel @close="open = false" />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.launcher-btn {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
}

.launcher-btn:hover,
.launcher-btn.is-open {
  border-color: var(--border);
  background: var(--surface-2);
  color: var(--text);
}

.launcher-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

@media (hover: none) {
  .launcher-btn {
    width: 44px;
    height: 44px;
  }
}
</style>

<style>
/* Portal: fora do escopo do <style scoped>. */
.launcher-pop {
  display: flex;
  flex-direction: column;
  width: 420px;
  max-width: calc(100vw - 24px);
  max-height: min(640px, calc(100vh - 80px));
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--shadow-overlay);
  z-index: 3000;
}

.launcher-pop > .launcher {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}
</style>
