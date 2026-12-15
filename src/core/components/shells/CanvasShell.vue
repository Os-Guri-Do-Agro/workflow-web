<script setup lang="ts">
import { computed, onBeforeUnmount, ref, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Sparkles,
  Plus,
  ListTodo,
  BarChart3,
  CalendarRange,
  ChevronDown,
} from 'lucide-vue-next'
import BrandMark from './shared/BrandMark.vue'
import CompanySwitcher from './shared/CompanySwitcher.vue'
import UserMenu from './shared/UserMenu.vue'
import CmdKButton from './shared/CmdKButton.vue'
import InboxBell from './shared/InboxBell.vue'
import WhatsNewButton from './shared/WhatsNewButton.vue'
import TimerWidget from './shared/TimerWidget.vue'
import StreakChip from './shared/StreakChip.vue'
import TasksYearPicker from './shared/TasksYearPicker.vue'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { useAppMode } from '@/composables/useAppMode'
import { canUseTool, toolById } from '@/config/nav-catalog'
import { quarterTitle, reportTitle } from '@/features/tasks/task-years'

const emit = defineEmits<{
  'open-command-palette': []
}>()

const route = useRoute()
const router = useRouter()
const app = useAppMode()

// O menu de Tarefas mostra o ANO EM VISTA, com o seletor no topo (spec tarefas-com-ano, D7).
const { quarters, currentYear, years: taskYears } = useNavQuarters()
const hasTaskTree = computed(() => quarters.value.length > 0 || taskYears.value.length > 1)

type TabItem = { to: string; icon: Component; label: string }
type TabGroup = { name: string; items: TabItem[] }

/**
 * A faixa de abas lê o catálogo único no modo Tudo (spec central/01, M11),
 * sem mudança visual: as mesmas seções do menu, na mesma ordem, como grupos
 * separados por um traço (o Canvas não tem rótulo de seção). Tarefas fica
 * fixa ao lado da faixa (ver o comentário no template) e as entradas de modo
 * (Marketing, Financeiro) ficam para o Ctrl K, como antes. Mesma regra de papel
 * de todo menu; grupo sem item não aparece.
 */
const tabGroups = computed<TabGroup[]>(() =>
  app.allMenu.value
    .map((section) => ({
      name: section.name,
      items: section.items
        .filter((i) => i.id !== 'tasks' && !toolById(i.id)?.modeEntry && !!i.to)
        .map((i) => ({ to: i.to!, icon: i.icon, label: i.title })),
    }))
    .filter((g) => g.items.length > 0),
)

/**
 * Dock: atalhos mais usados, na ordem das seções e com o mesmo traço entre
 * grupos (Trabalho, depois Pessoal, depois Empresa). Ids do catálogo.
 */
const DOCK_IDS: string[][] = [['dashboard', 'board', 'canvas', 'tasks', 'roadmap'], ['notes'], ['drive', 'variables']]

const dockGroups = computed<TabItem[][]>(() =>
  DOCK_IDS.map((group) =>
    group.flatMap((id): TabItem[] => {
      const tool = toolById(id)
      if (!tool || !canUseTool(tool, app.access.value)) return []
      if (tool.special === 'tasks') {
        const to = app.tasksTo.value
        return to ? [{ to, icon: tool.icon, label: tool.title }] : []
      }
      return [{ to: tool.to, icon: tool.icon, label: tool.title }]
    }),
  ).filter((group) => group.length > 0),
)

const isActive = (to: string) => {
  if (to === '/dashboard') return route.path === '/' || route.path === '/dashboard'
  if (to.startsWith('/tasks/')) return route.path.startsWith('/tasks/') || route.path.startsWith('/relatorio/')
  return route.path === to || route.path.startsWith(to + '/')
}

const tasksActive = computed(
  () => route.path.startsWith('/tasks/') || route.path.startsWith('/relatorio/'),
)

const tasksOpen = ref(false)
const tasksWrap = ref<HTMLElement | null>(null)

const handleDocClick = (e: MouseEvent) => {
  if (!tasksOpen.value) return
  if (tasksWrap.value && !tasksWrap.value.contains(e.target as Node)) tasksOpen.value = false
}
document.addEventListener('mousedown', handleDocClick)
onBeforeUnmount(() => document.removeEventListener('mousedown', handleDocClick))

const goTask = (to: string) => {
  tasksOpen.value = false
  router.push(to)
}

const handleNew = () => {
  // Opens the command palette (where user can quick-create / navigate)
  emit('open-command-palette')
}

/**
 * Roda do mouse anda a faixa de navegação na horizontal.
 *
 * Faixa que rola para o lado é inalcançável com mouse comum: o gesto natural é
 * girar a roda, que sem isto rola a página e deixa a navegação parada. Só
 * intercepta quando há de fato o que rolar, senão a página deixaria de rolar
 * com o cursor sobre a barra.
 */
const onTabsWheel = (event: WheelEvent) => {
  const el = event.currentTarget as HTMLElement
  if (el.scrollWidth <= el.clientWidth) return
  // Trackpad já manda deltaX: nesse caso o navegador resolve sozinho.
  if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
  event.preventDefault()
  el.scrollLeft += event.deltaY
}
</script>

<template>
  <div class="canvas-shell">
    <!-- Top nav -->
    <header class="topnav">
      <div class="topnav-inner">
        <div class="brand">
          <BrandMark />
          <CompanySwitcher variant="inline" />
        </div>

        <!-- A faixa rola; "Tarefas" fica fixa ao lado dela. O menu de Tarefas
             abre para fora da barra e seria recortado por um container com
             overflow, então ele não pode viver dentro da faixa rolável. Por
             ser de Trabalho, ela encosta no fim visível da faixa, que começa
             justamente pelos itens de Trabalho. -->
        <div class="nav-row">
          <nav class="tabs" aria-label="Navegação principal" @wheel="onTabsWheel">
            <div
              v-for="group in tabGroups"
              :key="group.name"
              class="tab-group"
              role="group"
              :aria-label="group.name"
            >
              <button
                v-for="tab in group.items"
                :key="tab.to"
                class="tab"
                :class="{ 'tab--active': isActive(tab.to) }"
                :aria-current="isActive(tab.to) ? 'page' : undefined"
                @click="router.push(tab.to)"
              >
                <component :is="tab.icon" :size="14" />
                <span>{{ tab.label }}</span>
              </button>
            </div>
          </nav>

          <!-- Tarefas with quarter/month dropdown -->
          <div
            v-if="hasTaskTree"
            ref="tasksWrap"
            class="tab-wrap"
          >
            <button
              class="tab"
              :class="{ 'tab--active': tasksActive || tasksOpen }"
              @click="tasksOpen = !tasksOpen"
            >
              <ListTodo :size="14" />
              <span>Tarefas</span>
              <ChevronDown :size="11" class="tab-chev" :class="{ 'tab-chev--open': tasksOpen }" />
            </button>

            <div v-if="tasksOpen" class="tasks-pop">
              <TasksYearPicker class="pop-year" />
              <div v-for="q in quarters" :key="q.id" class="pop-group">
                <div class="pop-head">
                  <span class="pop-q">{{ quarterTitle(q, currentYear) }}</span>
                  <span class="pop-q-meta">{{ q.monthsLabel }}</span>
                </div>
                <button
                  class="pop-item"
                  :class="{ 'pop-item--active': route.path === `/relatorio/${q.id}` }"
                  @click="goTask(`/relatorio/${q.id}`)"
                >
                  <BarChart3 :size="12" class="pop-icon" />
                  <span>{{ reportTitle(q, currentYear) }}</span>
                </button>
                <button
                  v-for="m in q.months"
                  :key="m.id"
                  class="pop-item"
                  :class="{ 'pop-item--active': route.path === `/tasks/${m.id}` }"
                  @click="goTask(`/tasks/${m.id}`)"
                >
                  <CalendarRange :size="12" class="pop-icon" />
                  <span>{{ m.name }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Grupo que NUNCA encolhe: era ele que sumia da barra quando a
             navegação crescia (empresa com muitos itens, tela de 1280). -->
        <div class="nav-actions">
          <CmdKButton variant="full" placeholder="Buscar ou pular…" @open="emit('open-command-palette')" />
          <button class="new-btn" title="Novo (Ctrl+K)" @click="handleNew">
            <Plus :size="14" />
            <span>Novo</span>
          </button>
          <!-- Compacto: este grupo não encolhe, e cada pixel dele sai das abas.
               Ajuda, Tema e Modo XP moram no menu do avatar (spec central/15, D3). -->
          <StreakChip compact />
          <TimerWidget />
          <WhatsNewButton />
          <InboxBell />
          <UserMenu :show-name="false" />
        </div>
      </div>
    </header>

    <!-- Main -->
    <main class="main">
      <slot />
    </main>

    <!-- Floating dock -->
    <div class="dock">
      <template v-for="(group, gi) in dockGroups" :key="gi">
        <div v-if="gi > 0" class="dock-sep" aria-hidden="true" />
        <button
          v-for="item in group"
          :key="item.to"
          class="dock-btn"
          :class="{ 'dock-btn--active': isActive(item.to) }"
          :title="item.label"
          :aria-label="item.label"
          :aria-current="isActive(item.to) ? 'page' : undefined"
          @click="router.push(item.to)"
        >
          <component :is="item.icon" :size="15" />
        </button>
      </template>
      <div class="dock-sep" aria-hidden="true" />
      <button class="dock-btn dock-btn--accent" title="Assistente" @click="emit('open-command-palette')">
        <Sparkles :size="15" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.canvas-shell {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--bg);
  color: var(--text);
  position: relative;
  overflow: hidden;
}

.topnav {
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  padding: 10px 20px;
  position: relative;
  z-index: 40;
}

.topnav-inner {
  max-width: 1440px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

/* A navegação é a ÚNICA parte elástica da barra: marca e ações são fixas.
   Sem `min-width: 0` um item de flex não encolhe abaixo do próprio conteúdo, e
   era isso que empurrava busca, "Novo" e o menu do usuário para fora da barra
   assim que a empresa tinha itens de menu demais. */
.nav-row {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  margin-left: 12px;
}

.tabs {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
  /* Esmaece a borda direita quando há mais item do que cabe. Sem transbordo, o
     conteúdo termina antes da faixa esmaecida e nada muda. */
  -webkit-mask-image: linear-gradient(to right, #000 calc(100% - 22px), transparent);
  mask-image: linear-gradient(to right, #000 calc(100% - 22px), transparent);
}

.tabs::-webkit-scrollbar {
  display: none;
}

.tab-group {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

/* Divisória entre seções: traço vertical curto e neutro, só entre grupos. */
.tab-group + .tab-group::before {
  content: '';
  flex: none;
  width: 1px;
  height: 16px;
  margin: 0 6px;
  background: var(--border);
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-left: auto;
  flex: none;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  /* Rótulo em duas linhas inflava a barra de 52px para 71px e ainda assim
     transbordava. Item de navegação não quebra: ou cabe, ou rola. */
  white-space: nowrap;
  padding: 7px 12px;
  border-radius: 7px;
  background: transparent;
  border: none;
  color: var(--text-3);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.tab:hover {
  background: var(--surface-2);
  color: var(--text-2);
}

.tab--active {
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
}

.tab-chev {
  color: var(--text-4);
  transition: transform var(--motion-fast) var(--motion-ease);
}

.tab-chev--open {
  transform: rotate(180deg);
  color: var(--text-2);
}

.tab-wrap {
  position: relative;
  flex: none;
}

.tasks-pop {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  min-width: 240px;
  max-height: 64vh;
  overflow-y: auto;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  box-shadow: var(--shadow-overlay);
  padding: 6px;
  z-index: 50;
}

.pop-year {
  padding: 2px 4px 6px;
  border-bottom: 1px solid var(--border);
}

.pop-group {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px 0;
  border-bottom: 1px solid var(--border);
}

.pop-group:last-child {
  border-bottom: none;
}

.pop-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 4px 10px 6px;
}

.pop-q {
  font-size: 12px;
  font-weight: 700;
  color: var(--text-2);
}

.pop-q-meta {
  font-size: 12px;
  color: var(--text-4);
  font-weight: 500;
}

.pop-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  background: transparent;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  font-size: 12.5px;
  color: var(--text-2);
  transition: background var(--motion-fast) var(--motion-ease);
  text-align: left;
  width: 100%;
}

.pop-item:hover {
  background: var(--surface-2);
  color: var(--text);
}

.pop-item--active {
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
}

.pop-icon {
  color: var(--text-3);
  flex-shrink: 0;
}

.pop-item--active .pop-icon {
  color: var(--text);
}

.new-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  height: 32px;
  border-radius: 8px;
  background: var(--accent);
  color: var(--accent-fg);
  border: none;
  cursor: pointer;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  transition: filter var(--motion-fast) var(--motion-ease);
}

.new-btn:hover {
  filter: brightness(1.06);
}

/* Respiro embaixo do tamanho do canto do mascote (spec central/15, D4). */
.main {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: var(--launcher-clearance, 0px);
}

.dock {
  position: absolute;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-overlay);
  z-index: 50;
}

.dock-btn {
  width: 36px;
  height: 36px;
  border: none;
  background: transparent;
  border-radius: 8px;
  color: var(--text-3);
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: inherit;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.dock-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.dock-btn--active {
  background: var(--surface-2);
  color: var(--text);
}

.dock-btn--accent {
  background: var(--accent);
  color: var(--accent-fg);
}

.dock-btn--accent:hover {
  background: var(--accent);
  color: var(--accent-fg);
  opacity: 0.92;
}

.dock-sep {
  width: 1px;
  height: 20px;
  background: var(--border);
  margin: 0 4px;
}
</style>
