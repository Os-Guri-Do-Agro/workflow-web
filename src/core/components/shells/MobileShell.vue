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
import { House, Menu, NotebookPen, SquareKanban, Timer } from 'lucide-vue-next'
import BrandMark from './shared/BrandMark.vue'
import CompanySwitcher from './shared/CompanySwitcher.vue'
import UserMenu from './shared/UserMenu.vue'
import CmdKButton from './shared/CmdKButton.vue'
import InboxBell from './shared/InboxBell.vue'
import StreakChip from './shared/StreakChip.vue'
import MobileMoreSheet from './shared/MobileMoreSheet.vue'
import ModeSwitcher from './shared/ModeSwitcher.vue'
import { useTimeTracking } from '@/composables/useTimeTracking'
import { formatTimer } from '@/utils/duration'
import { useUiPreferences } from '@/composables/useUiPreferences'
import { useShellChrome } from '@/composables/useShellChrome'
import { useAppMode } from '@/composables/useAppMode'
import { canUseTool, MODES, toolById } from '@/config/nav-catalog'

defineEmits<{
  'open-command-palette': []
}>()

const route = useRoute()
const app = useAppMode()
const { isRunning, elapsedSec } = useTimeTracking()

const tasksTo = computed(() => app.tasksTo.value ?? '/board')

const moreOpen = ref(false)
watch(
  () => route.fullPath,
  () => {
    moreOpen.value = false
  },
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
      <ModeSwitcher variant="compact" />
      <div class="m-company">
        <CompanySwitcher variant="compact" />
      </div>
      <div class="m-actions">
        <CmdKButton variant="icon" @open="$emit('open-command-palette')" />
        <StreakChip compact />
        <InboxBell />
        <UserMenu :show-name="false" />
      </div>
    </header>

    <main class="m-main">
      <slot />
    </main>

    <nav
      v-show="!tabbarHidden"
      class="m-tabs"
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
        >
          <span class="m-tab-icon">
            <component :is="tab.icon" :size="20" aria-hidden="true" />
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
        >
          <span class="m-tab-icon"><component :is="tab.icon" :size="20" aria-hidden="true" /></span>
          <span class="m-tab-label">{{ tab.label }}</span>
        </RouterLink>
      </template>
      <button
        type="button"
        class="m-tab"
        :class="{ 'is-active': activeTab === 'more' }"
        :aria-expanded="moreOpen"
        aria-haspopup="dialog"
        @click="moreOpen = !moreOpen"
      >
        <span class="m-tab-icon"><Menu :size="20" aria-hidden="true" /></span>
        <span class="m-tab-label">Mais</span>
      </button>
    </nav>

    <MobileMoreSheet v-model:open="moreOpen" />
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
  grid-template-rows: auto minmax(0, 1fr) auto;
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

.m-company {
  min-width: 0;
  flex: 1;
  display: flex;
}

/* O nome da empresa encolhe antes de qualquer botão sumir. */
.m-company :deep(.switch-btn) {
  min-width: 0;
  max-width: 100%;
}

.m-company :deep(.switch-btn span) {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.m-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

/* Tela estreita (iPhone SE e mini, Android de 360px): a marca sai antes do nome
   da empresa virar "PetJou...". O avatar da empresa fica ao lado e a aba
   Início leva para a home; os alvos de toque de 44px não encolhem. */
@media (max-width: 389px) {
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

.m-tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 4px max(4px, env(safe-area-inset-right, 0px)) calc(4px + env(safe-area-inset-bottom, 0px))
    max(4px, env(safe-area-inset-left, 0px));
  background: var(--surface);
  border-top: 1px solid var(--border);
  position: relative;
  z-index: 3;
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
  .m-tab,
  .m-tab-icon {
    transition: none;
  }
}
</style>
