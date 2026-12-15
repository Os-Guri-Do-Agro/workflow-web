<script setup lang="ts">
/**
 * Sumário da nota (spec notas-v2, item 9), com 3 títulos ou mais.
 *
 * - `variant="rail"`: coluna à direita do papel quando a tela tem espaço
 *   (a moldura decide pela largura do `.note-page`, container query);
 * - `variant="menu"`: botão "Sumário" que abre a lista (tela estreita e celular).
 *
 * O título ativo é o último que já passou do topo da área que rola (medido
 * aqui, pelo retângulo de cada título, a cada quadro de rolagem). Clicar rola
 * suave até a seção (direto com "reduzir movimento") sem tirar o foco de quem
 * clicou, para o teclado do celular não abrir.
 */
import { computed } from 'vue'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { ListTree } from 'lucide-vue-next'
import type { TocItem } from '../composables/useNoteEditor'

const props = defineProps<{
  items: TocItem[]
  variant: 'rail' | 'menu'
  activeId: string | null
}>()

const emit = defineEmits<{ go: [TocItem] }>()

const minLevel = computed(() => Math.min(...props.items.map((i) => i.level), 1))
const indent = (item: TocItem) => `${Math.min(item.level - minLevel.value, 3) * 12}px`

const activeLabel = computed(() => props.items.find((i) => i.id === props.activeId)?.text ?? '')
</script>

<template>
  <nav v-if="variant === 'rail'" class="ntoc" aria-label="Sumário da nota" data-testid="note-toc">
    <p class="ntoc__title">Nesta nota</p>
    <ol class="ntoc__list">
      <li v-for="item in items" :key="item.id">
        <a
          :href="`#${item.id}`"
          class="ntoc__link"
          :class="{ 'is-active': item.id === activeId }"
          :style="{ paddingLeft: `calc(10px + ${indent(item)})` }"
          :aria-current="item.id === activeId ? 'location' : undefined"
          @click.prevent="emit('go', item)"
        >{{ item.text }}</a>
      </li>
    </ol>
  </nav>

  <DropdownMenuRoot v-else :modal="false">
    <DropdownMenuTrigger class="ntoc-trigger" aria-label="Sumário da nota" title="Sumário" data-testid="note-toc-trigger">
      <ListTree :size="17" aria-hidden="true" />
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent class="dd-menu ntoc-menu" :side-offset="6" align="end" data-testid="note-toc-menu">
        <p class="ntoc-menu__title">Sumário<span v-if="activeLabel" class="note-sr">, você está em {{ activeLabel }}</span></p>
        <DropdownMenuItem
          v-for="item in items"
          :key="item.id"
          class="dd-item ntoc-menu__item"
          :class="{ 'is-active': item.id === activeId }"
          :style="{ paddingLeft: `calc(10px + ${indent(item)})` }"
          @select="emit('go', item)"
        >
          {{ item.text }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.ntoc {
  max-height: calc(100% - 32px);
  overflow-y: auto;
  scrollbar-width: thin;
}

.ntoc__title {
  margin: 0 0 6px;
  padding-left: 10px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 650;
}

.ntoc__list {
  margin: 0;
  padding: 0;
  list-style: none;
  border-left: 1px solid var(--border);
}

.ntoc__link {
  display: block;
  margin-left: -1px;
  padding: 4px 8px 4px 10px;
  overflow: hidden;
  border-left: 2px solid transparent;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.4;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: color var(--motion-fast) var(--motion-ease);
}

.ntoc__link:hover {
  color: var(--text);
}

.ntoc__link.is-active {
  border-left-color: var(--accent);
  color: var(--accent-ink);
  font-weight: 600;
}

.ntoc__link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.ntoc-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
}

.ntoc-trigger:hover,
.ntoc-trigger[data-state='open'] {
  background: var(--surface-2);
  color: var(--text);
}

.ntoc-trigger:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

@media (max-width: 640px) {
  .ntoc-trigger {
    width: 44px;
    height: 44px;
  }
}
</style>

<style>
.ntoc-menu {
  width: min(300px, calc(100vw - 24px));
  max-height: min(420px, 70vh);
  overflow-y: auto;
}

.ntoc-menu__title {
  margin: 2px 0 4px;
  padding: 4px 10px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 650;
}

.ntoc-menu__item {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ntoc-menu__item.is-active {
  color: var(--accent-ink);
  font-weight: 600;
}

@media (pointer: coarse) {
  .ntoc-menu__item {
    min-height: 44px;
  }
}
</style>
