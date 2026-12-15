<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronRight, PinOff } from 'lucide-vue-next'
import { useUiPreferences } from '@/composables/useUiPreferences'
import { useAppMode } from '@/composables/useAppMode'
import type { MenuItem, MenuSection } from '@/config/nav-catalog'
import { cardOrigin } from '@/features/marketing/marketing-nav'
import { unpinWithUndo } from '@/features/modes/unpin-with-undo'
import { cancelPrefetchRoute, prefetchRoute } from '@/composables/ux/prefetch'
import OpenNowSection from './OpenNowSection.vue'
import TasksYearPicker from './TasksYearPicker.vue'

/**
 * Menu lateral do MODO da aba (spec central/01, M2 e M8). As seções e os itens
 * saem do catálogo único (`config/nav-catalog.ts`, `buildModeMenu`): este
 * componente só desenha. No modo Tudo o menu é o de sempre (Trabalho, Pessoal,
 * Empresa, Ferramentas) mais Marketing e Financeiro quando a pessoa tem acesso;
 * no modo Marketing é o menu da ala (M9). "Fixados" fecha a lista, com o
 * alfinete para tirar no hover.
 *
 * Tela aberta fora do menu do modo: "Aberto agora" no topo (spec central/15,
 * D1, `OpenNowSection`). A folha "Mais" desenha a dela no topo da folha e
 * desliga esta (`open-now=false`).
 *
 * Usado pelo CommandShell e pela folha "Mais" do celular.
 */
withDefaults(defineProps<{ openNow?: boolean }>(), { openNow: true })

const { density } = useUiPreferences()
// v-list aceita 'compact' | 'comfortable' | 'default'. Mapeamos direto.
const listDensity = computed(() => (density.value === 'comfortable' ? 'comfortable' : 'compact'))

const app = useAppMode()
const sections = computed<MenuSection[]>(() => app.menu.value)

// ── Seções recolhíveis ───────────────────────────────────────────────────────
//
// Clicar no nome da seção recolhe ou abre. É preferência de quem usa (fica no
// navegador). Na primeira vez, Empresa e Ferramentas nascem recolhidas: são as
// que se abrem de vez em quando, e o menu fica enxuto. Recolhida, a seção
// ainda mostra o item da tela aberta, para ninguém perder onde está.
const COLLAPSE_KEY = 'nav.collapsed'
const DEFAULT_COLLAPSED: string[] = ['Empresa', 'Ferramentas']

function readCollapsed(): string[] {
  try {
    const raw = localStorage.getItem(COLLAPSE_KEY)
    if (raw === null) return [...DEFAULT_COLLAPSED]
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as string[]) : [...DEFAULT_COLLAPSED]
  } catch {
    return [...DEFAULT_COLLAPSED]
  }
}

const collapsed = ref<string[]>(readCollapsed())
const isCollapsed = (name: string) => collapsed.value.includes(name)

function toggleSection(name: string) {
  collapsed.value = isCollapsed(name) ? collapsed.value.filter((n) => n !== name) : [...collapsed.value, name]
  try {
    localStorage.setItem(COLLAPSE_KEY, JSON.stringify(collapsed.value))
  } catch {
    // Sem storage: vale enquanto a página estiver aberta.
  }
}

const route = useRoute()

/**
 * Card da ala aberto em página própria: acende a seção de onde ele veio (ou
 * Aprovações), como a fita de abas faz (`cardOrigin`, marketing-nav.ts).
 */
const forcedActive = computed<string | null>(() => {
  if (route.name !== 'marketing-card' || app.mode.value !== 'marketing') return null
  const key = cardOrigin.value?.key ?? 'approvals'
  return `mkt-${key}`
})

/** O item (ou um filho dele) é a tela aberta. */
function isCurrent(item: MenuItem): boolean {
  if (forcedActive.value) return forcedActive.value === item.id || (item.children?.some(isCurrent) ?? false)
  if (item.exact) return route.path === item.to
  if (item.to && (route.path === item.to || route.path.startsWith(`${item.to}/`))) return true
  return item.children?.some(isCurrent) ?? false
}

/** O que a seção desenha: tudo, ou só a tela aberta quando recolhida. */
function visibleItems(section: MenuSection): MenuItem[] {
  return isCollapsed(section.name) ? section.items.filter(isCurrent) : section.items
}

/** Ids de DOM estáveis (nome de seção pode ter espaço e acento). */
function slug(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
}

/** Desfixar: sai na hora, com "Desfazer" no aviso (spec central/09, X3). */
function unpin(item: MenuItem) {
  unpinWithUndo(app, item.id, item.title)
}

/** Passar o mouse ou o foco por 80 ms já baixa a tela (spec central/09, X4). */
const prefetch = {
  intent: (to: string | null | undefined) => {
    if (to) prefetchRoute(to)
  },
  cancel: () => cancelPrefetchRoute(),
}
</script>

<template>
  <div class="nav-sections" :class="`nav-sections--${density}`" :data-mode="app.mode.value">
    <OpenNowSection v-if="openNow" :touch="density === 'comfortable'" />
    <!-- A ordem vem do catálogo (por modo). O rótulo "Empresa" não leva o nome
         da empresa ativa: o seletor do topo já mostra qual é. -->
    <div
      v-for="section in sections"
      :key="section.name"
      class="nav-section"
      :class="{ 'nav-section--collapsed': isCollapsed(section.name), 'nav-section--pins': section.pins }"
      :data-section="section.name"
    >
      <!-- O nome da seção é o botão de recolher: alvo grande e sem ícone a
           mais competindo com os itens. -->
      <button
        :id="`nav-eyebrow-${slug(section.name)}`"
        type="button"
        class="nav-eyebrow"
        :aria-expanded="!isCollapsed(section.name)"
        :aria-controls="`nav-list-${slug(section.name)}`"
        :title="isCollapsed(section.name) ? `Mostrar ${section.name}` : `Recolher ${section.name}`"
        @click="toggleSection(section.name)"
      >
        <span class="nav-eyebrow__label">{{ section.name }}</span>
        <span v-if="isCollapsed(section.name)" class="nav-eyebrow__count">
          {{ section.items.length }}
        </span>
        <ChevronRight
          :size="13"
          class="nav-eyebrow__chev"
          :class="{ 'nav-eyebrow__chev--open': !isCollapsed(section.name) }"
          aria-hidden="true"
        />
      </button>
      <v-list
        v-if="visibleItems(section).length"
        :id="`nav-list-${slug(section.name)}`"
        nav
        :density="listDensity"
        class="nav-list"
        :aria-labelledby="`nav-eyebrow-${slug(section.name)}`"
      >
        <template v-for="item in visibleItems(section)" :key="item.id">
          <v-list-item
            v-if="!item.children"
            :to="item.to"
            :value="item.id"
            :active="forcedActive ? forcedActive === item.id : undefined"
            :exact="item.exact"
            rounded="lg"
            class="nav-item"
            :class="{ 'nav-item--pinned': item.pinned }"
            :data-tool="item.id"
            color="secondary"
            @pointerenter="prefetch.intent(item.to)"
            @pointerleave="prefetch.cancel()"
            @focusin="prefetch.intent(item.to)"
          >
            <template #prepend>
              <component :is="item.icon" :size="15" class="nav-icon" />
            </template>
            <v-list-item-title class="nav-label">{{ item.title }}</v-list-item-title>
            <template v-if="item.pinned" #append>
              <button
                type="button"
                class="nav-unpin"
                :aria-label="`Tirar ${item.title} do menu`"
                title="Tirar do menu"
                @click.stop.prevent="unpin(item)"
              >
                <PinOff :size="13" aria-hidden="true" />
              </button>
            </template>
          </v-list-item>

          <v-list-group v-else :value="item.id">
            <template #activator="{ props }">
              <v-list-item v-bind="props" rounded="lg" class="nav-item" :data-tool="item.id" color="secondary">
                <template #prepend>
                  <component :is="item.icon" :size="15" class="nav-icon" />
                </template>
                <v-list-item-title class="nav-label">{{ item.title }}</v-list-item-title>
              </v-list-item>
            </template>

            <!-- Tarefas com mais de um ano: o seletor no topo da árvore
                 (spec tarefas-com-ano, D7). -->
            <TasksYearPicker
              v-if="item.yearPicker"
              class="nav-year"
              :class="{ 'nav-year--touch': density === 'comfortable' }"
              :touch="density === 'comfortable'"
            />

            <template v-for="subItem in item.children" :key="subItem.id">
              <v-list-item
                v-if="!subItem.children"
                :to="subItem.to"
                :value="subItem.id"
                class="nav-item nav-item--sub"
                rounded="lg"
                color="secondary"
                @pointerenter="prefetch.intent(subItem.to)"
                @pointerleave="prefetch.cancel()"
                @focusin="prefetch.intent(subItem.to)"
              >
                <template #prepend>
                  <component :is="subItem.icon" :size="14" class="nav-icon" />
                </template>
                <v-list-item-title class="nav-label">{{ subItem.title }}</v-list-item-title>
              </v-list-item>

              <v-list-group v-else :value="subItem.id" no-action>
                <template #activator="{ props }">
                  <v-list-item v-bind="props" class="nav-item nav-item--sub" rounded="lg">
                    <template #prepend>
                      <component :is="subItem.icon" :size="14" class="nav-icon" />
                    </template>
                    <v-list-item-title class="nav-label">{{ subItem.title }}</v-list-item-title>
                  </v-list-item>
                </template>

                <v-list-item
                  v-for="child in subItem.children"
                  :key="child.id"
                  :to="child.to"
                  :value="child.id"
                  class="nav-item nav-item--deep"
                  rounded="lg"
                  color="secondary"
                  @pointerenter="prefetch.intent(child.to)"
                  @pointerleave="prefetch.cancel()"
                  @focusin="prefetch.intent(child.to)"
                >
                  <template #prepend>
                    <component :is="child.icon" :size="13" class="nav-icon" />
                  </template>
                  <v-list-item-title class="nav-label">{{ child.title }}</v-list-item-title>
                </v-list-item>
              </v-list-group>
            </template>
          </v-list-group>
        </template>
      </v-list>
    </div>
  </div>
</template>

<style scoped>
.nav-sections {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 0 8px;
}

/* Density real (acessibilidade 50+): "confortável" abre os itens e o respiro
   entre seções de forma visível; "compacta" adensa. */
.nav-sections--comfortable {
  gap: 18px;
}

/* 44px: alvo de toque mínimo do modo pensado para quem precisa de mais área. */
.nav-sections--comfortable .nav-item {
  min-height: 44px !important;
}

.nav-sections--compact .nav-item {
  min-height: 32px !important;
}

.nav-section {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.nav-eyebrow {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  min-height: 28px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-4);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.nav-sections--comfortable .nav-eyebrow {
  min-height: 36px;
}

.nav-eyebrow:hover {
  color: var(--text-2);
  background: var(--surface-2);
}

.nav-eyebrow:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.nav-eyebrow__label {
  flex: 1;
  min-width: 0;
}

/* Recolhida: quantos itens tem lá dentro, sem precisar abrir. */
.nav-eyebrow__count {
  min-width: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

/* Aberta, a seta só aparece quando a mão chega (hover, foco): o menu fica
   quieto. Recolhida, fica sempre à vista, junto da contagem. */
.nav-eyebrow__chev {
  flex: none;
  color: var(--text-4);
  opacity: 0;
  transition:
    transform var(--motion-fast) var(--motion-ease),
    opacity var(--motion-fast) var(--motion-ease);
}

.nav-eyebrow:hover .nav-eyebrow__chev,
.nav-eyebrow:focus-visible .nav-eyebrow__chev,
.nav-section--collapsed .nav-eyebrow__chev {
  opacity: 1;
}

@media (hover: none) {
  .nav-eyebrow__chev {
    opacity: 1;
  }
}

.nav-eyebrow__chev--open {
  transform: rotate(90deg);
}

@media (prefers-reduced-motion: reduce) {
  .nav-eyebrow__chev {
    transition: none;
  }
}

.nav-list {
  background: transparent !important;
  padding: 0 !important;
}

.nav-item {
  min-height: 32px !important;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}

.nav-item--sub {
  padding-left: 28px !important;
}

.nav-item--deep {
  padding-left: 44px !important;
}

/* Seletor de ano no alinhamento dos trimestres (o texto do item --sub). */
.nav-year {
  padding: 2px 8px 4px 22px;
}

.nav-year--touch {
  padding: 4px 8px 6px 22px;
}

.nav-icon {
  color: var(--text-3);
  margin-right: 2px;
  flex-shrink: 0;
}

.nav-label {
  font-size: 12.5px !important;
  font-weight: 500 !important;
  color: var(--text-2) !important;
}

/* Alfinete do fixado: aparece com a mão (hover) ou o foco no item; no toque
   fica sempre à vista. */
.nav-unpin {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  margin-right: -4px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  opacity: 0;
}

.nav-item--pinned:hover .nav-unpin,
.nav-item--pinned:focus-within .nav-unpin,
.nav-unpin:focus-visible {
  opacity: 1;
}

@media (hover: none) {
  .nav-unpin {
    opacity: 1;
    width: 36px;
    height: 36px;
  }
}

.nav-unpin:hover {
  background: var(--surface-3);
  color: var(--text);
}

.nav-unpin:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* Tela aberta na cor escolhida em Configurações: fundo tingido e ícone e texto
   no tom legível do acento (misturado ao texto, nunca o acento puro, que no
   tema claro lê como neon). */
.v-list-item--active .nav-icon {
  color: var(--accent-ink);
}

.v-list-item--active .nav-label {
  color: var(--accent-ink) !important;
  font-weight: 600 !important;
}

.v-list-item--active {
  background: var(--accent-soft) !important;
}

/* O overlay do Vuetify (cor "secondary") escurecia o tom por cima e deixava o
   fundo cinza-esverdeado. O tom é só o nosso. */
.v-list-item--active :deep(.v-list-item__overlay) {
  opacity: 0 !important;
}
</style>
