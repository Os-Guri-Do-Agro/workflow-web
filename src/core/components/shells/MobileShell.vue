<script setup lang="ts">
/**
 * Moldura do app em tela pequena (spec v2-mobile-e-home, M1).
 *
 * Abaixo de 900px a moldura de desktop não cabe: a sidebar de 248px comia dois
 * terços de um celular e a topbar empilhava busca, chip, timer, sino, tema e
 * avatar numa linha que transbordava. Aqui o desenho é o de app de celular:
 *
 * - topo compacto com empresa, busca, sequência, sino e avatar;
 * - conteúdo com rolagem própria (a página inteira nunca rola por baixo);
 * - tab bar com as quatro telas de uso diário e "Mais" para o resto do menu.
 *
 * Vale para qualquer variante escolhida em Configurações (command, focus,
 * canvas): a variante é preferência de desktop. O AppShell decide quem monta.
 *
 * `--shell-bottom-inset` vai para o `<html>` enquanto esta moldura existe: o
 * botão do assistente, os recados do Nevo e os toasts sobem acima da tab bar
 * lendo essa variável, sem cada um precisar saber em que moldura está.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import { useRoute } from 'vue-router'
import { ChevronDown, House, Menu, NotebookPen, SquareKanban, Timer } from 'lucide-vue-next'
import BrandMark from './shared/BrandMark.vue'
import ModePlate from './shared/ModePlate.vue'
import MobileContextSheet from './shared/MobileContextSheet.vue'
import UserMenu from './shared/UserMenu.vue'
import CmdKButton from './shared/CmdKButton.vue'
import InboxBell from './shared/InboxBell.vue'
import WhatsNewButton from './shared/WhatsNewButton.vue'
import StreakChip from './shared/StreakChip.vue'
import MobileMoreSheet from './shared/MobileMoreSheet.vue'
import { useTimeTracking } from '@/composables/useTimeTracking'
import { formatTimer } from '@/utils/duration'
import { useUiPreferences } from '@/composables/useUiPreferences'
import { useShellChrome } from '@/composables/useShellChrome'
import { useAppMode } from '@/composables/useAppMode'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { canUseTool, MODES, toolById } from '@/config/nav-catalog'
import ModeWelcome from '@/features/modes/ModeWelcome.vue'
import { launcherOpen } from '@/features/modes/launcher-state'
import { useKeyboardInset } from './shared/keyboard-inset'

defineEmits<{
  'open-command-palette': []
}>()

const route = useRoute()
const app = useAppMode()
const { isRunning, elapsedSec } = useTimeTracking()

const tasksTo = computed(() => app.tasksTo.value ?? '/board')

const moreOpen = ref(false)
const contextOpen = ref(false)
const sheetView = ref<'menu' | 'tools'>('menu')
watch(
  () => route.fullPath,
  () => {
    moreOpen.value = false
    contextOpen.value = false
    tabsAway.value = false
    lastScrollY = 0
  },
)

/**
 * Topo do celular (spec central/13, C1): UM botão de contexto (placa do modo,
 * empresa e modo escritos) no lugar do seletor de modo e do de empresa lado a
 * lado, que espremiam o nome da empresa em "PetJ…". Ele abre a folha "Onde
 * você está" com os modos e as empresas.
 */
const workspace = useWorkspaceStore()
const contextTitle = computed(() =>
  app.mode.value === 'marketing' ? 'Nevo Marketing' : (workspace.activeCompany?.name ?? 'Empresa'),
)
const contextMode = computed(() => `Modo ${app.modeDef.value.title}`)

/**
 * Barra de baixo que sai ao rolar para baixo e volta ao rolar para cima (C2),
 * como a do Safari: só `transform` (o conteúdo não pula; o `main` já reserva o
 * espaço dela embaixo). Perto do topo ou do fim ela fica.
 */
const mainRef = ref<HTMLElement | null>(null)
const tabsAway = ref(false)
let lastScrollY = 0
function onMainScroll() {
  const el = mainRef.value
  if (!el) return
  const y = el.scrollTop
  const dy = y - lastScrollY
  const nearEnd = y >= el.scrollHeight - el.clientHeight - 4
  if (y < 56 || nearEnd) tabsAway.value = false
  else if (dy > 6) tabsAway.value = true
  else if (dy < -6) tabsAway.value = false
  if (Math.abs(dy) > 6 || y < 56) lastScrollY = y
}

/**
 * Toque na aba que já está aberta: volta ao topo (C2), como no iOS. Vale para
 * o `main` e para quem rola por dentro dele (lista, coluna do board).
 */
function onTabClick(tab: Tab) {
  if (activeTab.value !== tab.key) return
  const main = mainRef.value
  if (!main) return
  const behavior: ScrollBehavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
  const scrollers = [main, ...main.querySelectorAll<HTMLElement>('*')].filter((el) => el.scrollTop > 0)
  for (const el of scrollers) el.scrollTo({ top: 0, behavior })
  tabsAway.value = false
}

function toggleMore() {
  sheetView.value = 'menu'
  moreOpen.value = !moreOpen.value
}

/**
 * No celular o lançador mora na folha "Mais" (vista "Todas as ferramentas"):
 * o pedido de abrir o lançador (boas-vindas do modo, v1.1 M17) abre a folha
 * já nela.
 */
watch(
  launcherOpen,
  (wanted) => {
    if (!wanted) return
    launcherOpen.value = false
    sheetView.value = 'tools'
    moreOpen.value = true
  },
  { immediate: true },
)

/**
 * Barra de baixo POR MODO (spec central/01, M10): ela é o menu do celular.
 * Board e Tudo: Início, Tarefas, Tempo e Notas (a de sempre). Marketing:
 * Painel, Aprovações, Calendário e Acervo. Financeiro: Visão geral,
 * Lançamentos e as Notas fiscais da equipe (ou as minhas, para quem não
 * confere). Sempre com "Mais", que abre o menu do modo inteiro.
 */
interface Tab {
  key: string
  label: string
  icon: Component
  to: string
  active: (path: string) => boolean
  /** A aba do cronômetro (relógio no rótulo e a bolinha de gravando). */
  timer?: boolean
}

function catalogTab(id: string, label: string, active: (path: string) => boolean): Tab | null {
  const tool = toolById(id)
  if (!tool || !canUseTool(tool, app.access.value)) return null
  return { key: id, label, icon: tool.icon, to: tool.to, active }
}

const tabs = computed<Tab[]>(() => {
  const mode = app.mode.value
  if (mode === 'marketing') {
    return [
      catalogTab('mkt-home', 'Painel', (p) => p === '/marketing'),
      catalogTab('mkt-approvals', 'Aprovações', (p) => p.startsWith('/marketing/aprovacoes') || p.startsWith('/marketing/cards/')),
      catalogTab('mkt-calendar', 'Calendário', (p) => p.startsWith('/marketing/calendario')),
      catalogTab('mkt-library', 'Acervo', (p) => p.startsWith('/marketing/acervo')),
    ].filter((t): t is Tab => !!t)
  }
  if (mode === 'finance') {
    const notes =
      catalogTab('fin-notes', 'Notas fiscais', (p) => p.startsWith('/financeiro/notas')) ??
      catalogTab('my-fiscal-notes', 'Minhas notas', (p) => p.startsWith('/notas-fiscais'))
    return [
      catalogTab('fin-overview', 'Visão geral', (p) => p === '/financeiro'),
      catalogTab('fin-entries', 'Lançamentos', (p) => p.startsWith('/financeiro/lancamentos')),
      notes,
    ].filter((t): t is Tab => !!t)
  }
  // Board e Tudo: a barra de sempre, com os destinos do catálogo (os ícones
  // de celular continuam os de antes, desenhados para 20px).
  const time = toolById('time')!.to
  const notes = toolById('notes')!.to
  return [
    { key: 'home', label: 'Início', icon: House, to: MODES.board.home, active: (p) => p === '/' || p === '/dashboard' },
    {
      key: 'tasks',
      label: 'Tarefas',
      icon: SquareKanban,
      to: tasksTo.value,
      active: (p) => p.startsWith('/tasks') || p === '/board' || p.startsWith('/activity'),
    },
    { key: 'time', label: 'Tempo', icon: Timer, to: time, active: (p) => p.startsWith(time), timer: true },
    { key: 'notes', label: 'Notas', icon: NotebookPen, to: notes, active: (p) => p.startsWith(notes) },
  ]
})

const activeTab = computed<string | null>(() => {
  if (moreOpen.value) return 'more'
  return tabs.value.find((t) => t.active(route.path))?.key ?? null
})

const timerLabel = computed(() => (isRunning.value ? formatTimer(elapsedSec.value) : 'Tempo'))

/**
 * Teclado virtual aberto (spec central/13): o `main` reserva embaixo a altura
 * que ele cobre (a barra de baixo fica atrás dele) e o campo em foco rola para
 * a vista. `--keyboard-inset` fica no `<html>` para painel e folha com
 * rolagem própria fazerem o mesmo.
 */
const { inset: keyboardInsetPx } = useKeyboardInset()
const keyboardOpen = computed(() => keyboardInsetPx.value > 0)

const TABBAR_INSET = 'calc(58px + env(safe-area-inset-bottom, 0px))'

/**
 * A tab bar sai quando alguém pede a altura toda (o editor de nota com o
 * teclado aberto, `useShellChrome`). O `--shell-bottom-inset` acompanha: sem a
 * barra, o rodapé é só a área segura, ou o que ficou no lugar dela (a barra de
 * formatação da nota). A classe no `<html>` é para quem só tem CSS (e para o
 * harness conferir).
 */
const { tabbarHidden, bottomInsetOverride } = useShellChrome()
const bottomInset = computed(() =>
  tabbarHidden.value ? (bottomInsetOverride.value ?? 'env(safe-area-inset-bottom, 0px)') : TABBAR_INSET,
)
watch(
  [bottomInset, tabbarHidden],
  ([inset, hidden]) => {
    document.documentElement.style.setProperty('--shell-bottom-inset', inset)
    document.documentElement.classList.toggle('shell-tabbar-hidden', hidden)
  },
  { immediate: true },
)

/**
 * Barra do sistema (status bar do celular, barra do app instalado) na mesma cor
 * do topo: com o app aberto pela tela inicial, a diferença de cor entre as duas
 * era a primeira coisa que denunciava "site dentro de app".
 */
const topRef = ref<HTMLElement | null>(null)
const { theme, accent } = useUiPreferences()
function syncThemeColor() {
  const el = topRef.value
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (!el || !meta) return
  const color = getComputedStyle(el).backgroundColor
  if (color) meta.content = color
}
watch([theme, accent], () => requestAnimationFrame(syncThemeColor))

onMounted(() => {
  requestAnimationFrame(syncThemeColor)
})
onBeforeUnmount(() => {
  document.documentElement.style.removeProperty('--shell-bottom-inset')
  document.documentElement.classList.remove('shell-tabbar-hidden')
})
</script>

<template>
  <div class="mobile-shell">
    <header ref="topRef" class="m-top">
      <BrandMark :size="28" :to="app.brand.value.to" :label="app.brand.value.label" />
      <button
        type="button"
        class="m-context"
        data-testid="mobile-context"
        :data-mode="app.mode.value"
        aria-haspopup="dialog"
        :aria-expanded="contextOpen"
        :aria-label="`${contextTitle}, ${contextMode}. Trocar modo ou empresa`"
        @click="contextOpen = true"
      >
        <ModePlate :mode="app.mode.value" :size="28" radius="var(--radius-sm)" />
        <span class="m-context__text">
          <span class="m-context__title">{{ contextTitle }}</span>
          <span class="m-context__mode">{{ contextMode }}</span>
        </span>
        <ChevronDown :size="15" class="m-context__chev" aria-hidden="true" />
      </button>
      <div class="m-actions">
        <CmdKButton variant="icon" @open="$emit('open-command-palette')" />
        <StreakChip compact />
        <WhatsNewButton bare />
        <InboxBell />
        <UserMenu :show-name="false" news />
      </div>
    </header>

    <main
      ref="mainRef"
      class="m-main"
      :class="{ 'm-main--tabs': !tabbarHidden, 'm-main--keyboard': keyboardOpen }"
      @scroll.passive="onMainScroll"
    >
      <ModeWelcome />
      <slot />
    </main>

    <nav
      v-show="!tabbarHidden"
      class="m-tabs"
      :class="{ 'm-tabs--away': tabsAway && !moreOpen }"
      aria-label="Navegação principal"
      :data-mode="app.mode.value"
      :style="{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }"
    >
      <template v-for="tab in tabs" :key="tab.key">
        <RouterLink
          v-if="tab.timer"
          :to="tab.to"
          class="m-tab"
          :data-tab="tab.key"
          :class="{ 'is-active': activeTab === tab.key, 'is-recording': isRunning }"
          :aria-current="activeTab === tab.key ? 'page' : undefined"
          :aria-label="isRunning ? `Meu tempo, cronômetro rodando: ${timerLabel}` : 'Meu tempo'"
          @click="onTabClick(tab)"
        >
          <span class="m-tab-icon">
            <component :is="tab.icon" :size="20" :stroke-width="activeTab === tab.key ? 2.4 : 2" aria-hidden="true" />
            <span v-if="isRunning" class="m-rec-dot" aria-hidden="true" />
          </span>
          <span class="m-tab-label m-tab-label--clock">{{ timerLabel }}</span>
        </RouterLink>
        <RouterLink
          v-else
          :to="tab.to"
          class="m-tab"
          :data-tab="tab.key"
          :class="{ 'is-active': activeTab === tab.key }"
          :aria-current="activeTab === tab.key ? 'page' : undefined"
          @click="onTabClick(tab)"
        >
          <span class="m-tab-icon">
            <component :is="tab.icon" :size="20" :stroke-width="activeTab === tab.key ? 2.4 : 2" aria-hidden="true" />
          </span>
          <span class="m-tab-label">{{ tab.label }}</span>
        </RouterLink>
      </template>
      <button
        type="button"
        class="m-tab"
        :class="{ 'is-active': activeTab === 'more' }"
        :aria-expanded="moreOpen"
        aria-haspopup="dialog"
        @click="toggleMore"
      >
        <span class="m-tab-icon"><Menu :size="20" aria-hidden="true" /></span>
        <span class="m-tab-label">Mais</span>
      </button>
    </nav>

    <MobileMoreSheet v-model:open="moreOpen" :start-view="sheetView" />
    <MobileContextSheet v-model:open="contextOpen" />
  </div>
</template>

<style scoped>
.mobile-shell {
  display: grid;
  /* Coluna presa à largura da tela. Sem isto a coluna implícita (auto) crescia
     até o min-content do topo (o nome inteiro da empresa conta, mesmo com
     reticências) e TODO o conteúdo ficava ~8px mais largo que a tela, cortado
     na direita pelo overflow abaixo. */
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  height: 100vh;
  height: 100dvh;
  color: var(--text);
  /* Fundo próprio: o Modo XP deixa body e #app transparentes sobre o papel de
     parede, e sem isto o conteúdo do celular ficava em cima da imagem. */
  background: var(--bg);
  overflow: hidden;
  position: relative;
  isolation: isolate;
}

.m-top {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: calc(6px + env(safe-area-inset-top, 0px)) max(10px, env(safe-area-inset-right, 0px)) 6px
    max(10px, env(safe-area-inset-left, 0px));
  min-height: 52px;
  background: var(--accent-wash);
  border-bottom: 1px solid var(--border);
  position: relative;
  z-index: 3;
}

/* Botão de contexto: placa do modo, empresa e modo. Ocupa o que sobra da
   linha; o nome só encurta em tela muito estreita (320 px). */
.m-context {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
  min-height: 44px;
  padding: 2px 6px 2px 2px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.m-context:active {
  background: color-mix(in srgb, var(--text) 6%, transparent);
}

.m-context:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.m-context__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  line-height: 1.2;
}

.m-context__title {
  overflow: hidden;
  font-size: 15px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.m-context__mode {
  overflow: hidden;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.m-context__chev {
  flex: none;
  color: var(--text-3);
}

.m-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

/* Celular: a placa do modo é a identidade do topo e a aba Início leva para a
   home; a marca só aparece no tablet, onde sobra espaço. */
@media (max-width: 599px) {
  .m-top > .brand-mark {
    display: none;
  }
}

.m-main {
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  position: relative;
  z-index: 1;
}

/* O espaço da barra de baixo fica reservado no fim do conteúdo: ela sair ao
   rolar não muda a altura de nada (sem pulo). */
.m-main--tabs {
  padding-bottom: calc(58px + env(safe-area-inset-bottom, 0px));
}

/* Teclado aberto: a barra de baixo e a área segura ficam atrás dele; o espaço
   reservado passa a ser a altura que ele cobre, para o último campo da tela
   (comentário, formulário) poder rolar até acima do teclado. */
.m-main--keyboard,
.m-main--tabs.m-main--keyboard {
  padding-bottom: var(--keyboard-inset, 0px);
}

/* App instalado (tela cheia) deitado: o entalhe fica na lateral. O topo e a
   barra de baixo já desviam; o conteúdo também. */
@media (orientation: landscape) {
  .m-main {
    padding-left: env(safe-area-inset-left, 0px);
    padding-right: env(safe-area-inset-right, 0px);
  }
}

.m-tabs {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 4px max(4px, env(safe-area-inset-right, 0px)) calc(4px + env(safe-area-inset-bottom, 0px))
    max(4px, env(safe-area-inset-left, 0px));
  background: var(--surface);
  border-top: 1px solid var(--border);
  z-index: 3;
  transition: transform var(--motion, 200ms) var(--motion-ease-sheet, cubic-bezier(0.32, 0.72, 0, 1));
}

.m-tabs--away {
  transform: translateY(100%);
}

.m-tab {
  appearance: none;
  border: 0;
  background: transparent;
  font: inherit;
  color: var(--text-3);
  text-decoration: none;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  min-height: 50px;
  padding: 4px 2px;
  border-radius: var(--radius-md);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: color var(--motion-fast) var(--motion-ease);
}

.m-tab-icon {
  position: relative;
  display: grid;
  place-items: center;
  width: 52px;
  height: 28px;
  border-radius: 999px;
  transition: background var(--motion-fast) var(--motion-ease);
}

.m-tab-label {
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.m-tab-label--clock {
  font-variant-numeric: tabular-nums;
}

.m-tab.is-active {
  color: var(--accent-ink);
}

.m-tab.is-active .m-tab-label {
  font-weight: 700;
}

.m-tab.is-active .m-tab-icon {
  background: var(--accent-soft);
}

.m-tab.is-recording:not(.is-active) {
  color: var(--text);
}

.m-rec-dot {
  position: absolute;
  top: 3px;
  right: 12px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--err);
  box-shadow: 0 0 0 2px var(--surface);
}

.m-tab:active .m-tab-icon {
  background: var(--accent-soft);
}

.m-tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

@media (prefers-reduced-motion: reduce) {
  .m-tabs,
  .m-tab,
  .m-tab-icon {
    transition: none;
  }
}
</style>
