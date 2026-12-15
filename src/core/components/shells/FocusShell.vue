<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Settings, ListTodo, ChevronRight, BarChart3, CalendarRange, PinOff } from 'lucide-vue-next'
import BrandMark from './shared/BrandMark.vue'
import CompanySwitcher from './shared/CompanySwitcher.vue'
import UserMenu from './shared/UserMenu.vue'
import CmdKButton from './shared/CmdKButton.vue'
import InboxBell from './shared/InboxBell.vue'
import WhatsNewButton from './shared/WhatsNewButton.vue'
import TimerWidget from './shared/TimerWidget.vue'
import StreakChip from './shared/StreakChip.vue'
import ModeSwitcher from './shared/ModeSwitcher.vue'
import AppLauncher from './shared/AppLauncher.vue'
import OpenNowSection from './shared/OpenNowSection.vue'
import TasksYearPicker from './shared/TasksYearPicker.vue'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { quarterTitle, reportTitle } from '@/features/tasks/task-years'
import { useAppMode } from '@/composables/useAppMode'
import { unpinWithUndo } from '@/features/modes/unpin-with-undo'
import { cancelPrefetchRoute, prefetchRoute } from '@/composables/ux/prefetch'
import { offMenuLabel, toolForPath, type MenuItem } from '@/config/nav-catalog'
import { cardOrigin, marketingSectionTitle } from '@/features/marketing/marketing-nav'
import { SHELL_DRAWS_MARKETING_MENU } from '@/features/modes/shell-menu'
import ModeWelcome from '@/features/modes/ModeWelcome.vue'

defineEmits<{
  'open-command-palette': []
}>()

const route = useRoute()
const router = useRouter()
const app = useAppMode()
/** Passar o mouse ou o foco por 80 ms já baixa a tela (spec central/09, X4). */
const prefetch = {
  intent: (to: string | null | undefined) => {
    if (to) prefetchRoute(to)
  },
  cancel: () => cancelPrefetchRoute(),
}

// O rail e a coluna de contexto desenham o menu do modo; no Marketing, o da ala (M9).
provide(
  SHELL_DRAWS_MARKETING_MENU,
  computed(() => app.mode.value === 'marketing'),
)

// A árvore mostra os trimestres do ANO EM VISTA, com o seletor de ano no topo
// (spec tarefas-com-ano, D7).
const { quarters, currentYear, years: taskYears } = useNavQuarters()

/**
 * Rail e coluna de contexto saem do MESMO menu do modo (catálogo único,
 * `config/nav-catalog.ts`, spec central/01 M11): as mesmas seções, na mesma
 * ordem, com a mesma regra de papel. Tarefas vira um atalho para o mês (a
 * árvore dos trimestres aparece na coluna quando a tela é de tarefas).
 * Grupo sem item não aparece (nem rótulo, nem divisória).
 */
const railSections = computed(() =>
  app.menu.value
    .map((s) => ({
      name: s.name,
      pins: !!s.pins,
      items: s.items
        .map((i) => (i.children ? { ...i, children: undefined, to: i.to ?? app.tasksTo.value ?? undefined } : i))
        .filter((i): i is MenuItem & { to: string } => !!i.to),
    }))
    .filter((s) => s.items.length > 0),
)

/** Card da ala em página própria: acende a seção de onde ele veio (ou Aprovações). */
const forcedActive = computed(() =>
  route.name === 'marketing-card' && app.mode.value === 'marketing'
    ? `mkt-${cardOrigin.value?.key ?? 'approvals'}`
    : null,
)

const isActive = (item: MenuItem & { to: string }) => {
  const path = route.path
  if (forcedActive.value) return item.id === forcedActive.value
  if (item.id === 'dashboard') return path === '/' || path === '/dashboard'
  if (item.id === 'tasks') return path.startsWith('/tasks/') || path.startsWith('/relatorio/')
  // A casa da ala e a do financeiro só acendem nelas mesmas (as áreas têm item próprio).
  if (item.id === 'mkt-home' || item.id === 'fin-overview') return path === item.to
  return path === item.to || path.startsWith(item.to + '/')
}

/**
 * Título da barra: o rótulo do catálogo (o mesmo do menu), as áreas da ala e
 * do financeiro e as telas fora do menu (Configurações, Proteção). Rota sem
 * rótulo cai no nome do produto.
 */
const currentLabel = computed(() => {
  const path = route.path
  if (path === '/marketing' || path.startsWith('/marketing/')) return marketingSectionTitle(path) ?? 'Marketing'
  const tool = toolForPath(path)
  if (tool) return tool.crumb ?? tool.title
  return offMenuLabel(path) ?? 'Nevo'
})

/** Desfixar: sai na hora, com "Desfazer" no aviso (spec central/09, X3). */
function unpin(item: MenuItem) {
  unpinWithUndo(app, item.id, item.title)
}

const openQuarter = ref<string | null>(null)

/**
 * O trimestre da tela aberta, no ano em vista. Primitivo de propósito: o
 * watch abaixo roda quando ele muda (navegar, ou o ano do mês aberto chegar),
 * não a cada refetch da lista, que fecharia o trimestre que a pessoa abriu.
 */
const routeQuarterId = computed(() => {
  const p = route.path
  if (!p.startsWith('/tasks/') && !p.startsWith('/relatorio/')) return null
  const q = quarters.value.find(
    (qq) => qq.months.some((m) => p === `/tasks/${m.id}` || p.startsWith(`/tasks/${m.id}/`)) || p === `/relatorio/${qq.id}`,
  )
  return q?.id ?? null
})

watch(
  routeQuarterId,
  (id) => {
    if (id) openQuarter.value = id
  },
  { immediate: true },
)

const isMonthActive = (monthId: string) => route.path === `/tasks/${monthId}`
const isReportActive = (quarterId: string) => route.path === `/relatorio/${quarterId}`

const showTasks = computed(() =>
  route.path.startsWith('/tasks/') || route.path.startsWith('/relatorio/'),
)
/** Com o seletor, a árvore fica mesmo com o ano escolhido ainda carregando. */
const hasTaskTree = computed(() => quarters.value.length > 0 || taskYears.value.length > 1)
</script>

<template>
  <div class="focus-shell">
    <!-- Rail -->
    <aside class="rail">
      <BrandMark class="rail-brand" :to="app.brand.value.to" :label="app.brand.value.label" />
      <!-- Um grupo por seção do menu, separados por um traço discreto: o rail
           não tem espaço para rótulo, e a divisória é o que diz onde termina
           Trabalho e começa Pessoal. -->
      <nav class="rail-nav" aria-label="Navegação principal">
        <div
          v-for="section in railSections"
          :key="section.name"
          class="rail-group"
          role="group"
          :aria-label="section.name"
        >
          <button
            v-for="item in section.items"
            :key="item.id"
            class="rail-btn"
            :class="{ 'rail-btn--active': isActive(item) }"
            :data-tool="item.id"
            :title="item.title"
            :aria-label="item.title"
            :aria-current="isActive(item) ? 'page' : undefined"
            @click="router.push(item.to)"
            @pointerenter="prefetch.intent(item.to)"
            @pointerleave="prefetch.cancel()"
            @focus="prefetch.intent(item.to)"
          >
            <component :is="item.icon" :size="16" />
            <span v-if="isActive(item)" class="rail-indicator" />
          </button>
        </div>
      </nav>
      <div class="rail-footer">
        <button class="rail-btn" title="Configurações" @click="router.push('/settings')">
          <Settings :size="16" />
        </button>
        <UserMenu :show-name="false" />
      </div>
    </aside>

    <!-- Context column -->
    <aside class="context">
      <div class="context-header">
        <ModeSwitcher fill />
        <CompanySwitcher variant="full" />
      </div>
      <div class="context-scroll">
        <!-- Tasks drill-down (when in /tasks or /relatorio) -->
        <template v-if="showTasks && hasTaskTree">
          <div class="eyebrow">
            <ListTodo :size="11" />
            Tarefas
          </div>
          <TasksYearPicker class="tree-year" />
          <div class="tree">
            <div v-for="q in quarters" :key="q.id" class="tree-group">
              <button
                class="tree-head"
                :class="{ 'tree-head--open': openQuarter === q.id }"
                @click="openQuarter = openQuarter === q.id ? null : q.id"
              >
                <ChevronRight :size="11" class="tree-chev" />
                <span class="tree-q">{{ quarterTitle(q, currentYear) }}</span>
                <span class="tree-q-meta">{{ q.monthsLabel }}</span>
              </button>
              <div v-if="openQuarter === q.id" class="tree-children">
                <button
                  class="tree-item"
                  :class="{ 'tree-item--active': isReportActive(q.id) }"
                  @click="router.push(`/relatorio/${q.id}`)"
                >
                  <BarChart3 :size="11" class="tree-icon" />
                  <span>{{ reportTitle(q, currentYear) }}</span>
                </button>
                <button
                  v-for="m in q.months"
                  :key="m.id"
                  class="tree-item"
                  :class="{ 'tree-item--active': isMonthActive(m.id) }"
                  @click="router.push(`/tasks/${m.id}`)"
                >
                  <CalendarRange :size="11" class="tree-icon" />
                  <span>{{ m.name }}</span>
                </button>
              </div>
            </div>
          </div>
        </template>

        <!-- Default atalhos: mesma fonte do rail, para as duas listas nunca
             divergirem. Todas as seções, Ferramentas inclusive (antes só o rail
             mostrava as ferramentas). -->
        <template v-else>
          <!-- Tela aberta fora do menu do modo (spec central/15, D1). -->
          <OpenNowSection class="focus-open-now" />
          <template v-for="(section, si) in railSections" :key="section.name">
            <div
              :id="`focus-eyebrow-${section.name}`"
              class="eyebrow"
              :class="{ 'eyebrow--spaced': si > 0 }"
            >
              {{ section.name }}
            </div>
            <div
              class="quick-list"
              role="group"
              :aria-labelledby="`focus-eyebrow-${section.name}`"
            >
              <div v-for="item in section.items" :key="item.id" class="quick-row">
                <button
                  class="quick-item"
                  :class="{ 'quick-item--active': isActive(item) }"
                  :data-tool="item.id"
                  :aria-current="isActive(item) ? 'page' : undefined"
                  @click="router.push(item.to)"
                  @pointerenter="prefetch.intent(item.to)"
                  @pointerleave="prefetch.cancel()"
                  @focus="prefetch.intent(item.to)"
                >
                  <component :is="item.icon" :size="12" class="quick-icon" />
                  <span class="quick-label">{{ item.title }}</span>
                </button>
                <button
                  v-if="item.pinned"
                  type="button"
                  class="quick-unpin"
                  :aria-label="`Tirar ${item.title} do menu`"
                  title="Tirar do menu"
                  @click="unpin(item)"
                >
                  <PinOff :size="12" aria-hidden="true" />
                </button>
              </div>
            </div>
          </template>
        </template>
      </div>
      <div class="context-footer">
        <CmdKButton variant="compact" placeholder="Buscar…" @open="$emit('open-command-palette')" />
      </div>
    </aside>

    <!-- Main -->
    <main class="main">
      <header class="slim-top">
        <span class="slim-label">{{ currentLabel }}</span>
        <div class="spacer" />
        <!-- Ajuda, Tema e Modo XP moram no menu do avatar (spec central/15, D3). -->
        <AppLauncher />
        <StreakChip />
        <TimerWidget />
        <WhatsNewButton />
        <InboxBell />
      </header>
      <div class="main-scroll">
        <ModeWelcome />
        <slot />
      </div>
    </main>
  </div>
</template>

<style scoped>
.focus-shell {
  display: grid;
  grid-template-columns: 56px 240px 1fr;
  height: 100vh;
  background: var(--bg);
  color: var(--text);
  overflow: hidden;
}

/* `min-height: 0`: sem ele a linha do grid crescia até caber o rail inteiro, e
   numa janela baixa a tela toda passava da altura da janela (rodapé do rail e
   fim do conteúdo cortados). Com ele, quem rola é o `.rail-nav`. */
.rail {
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 0;
  padding: 12px 0;
  gap: 6px;
}

.rail-brand {
  margin-bottom: 6px;
}

/* Rola por dentro quando a janela é baixa (notebook de 768px): sem isso os
   grupos empurravam Configurações e o avatar para fora da tela. Largura cheia
   do rail para o indicador do item ativo, que fica 10px à esquerda do botão,
   não ser cortado pelo recorte da rolagem. */
.rail-nav {
  display: flex;
  flex-direction: column;
  align-items: center;
  align-self: stretch;
  gap: 4px;
  flex: 1;
  min-height: 0;
  margin-top: 4px;
  overflow-y: auto;
  scrollbar-width: none;
}

.rail-nav::-webkit-scrollbar {
  display: none;
}

.rail-group {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

/* Divisória entre seções: traço curto e neutro, só entre grupos. */
.rail-group + .rail-group::before {
  content: '';
  width: 20px;
  height: 1px;
  margin: 3px 0;
  background: var(--border);
}

.rail-btn {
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
  position: relative;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
  font-family: inherit;
}

.rail-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.rail-btn--active {
  background: var(--surface-2);
  color: var(--text);
}

.rail-indicator {
  position: absolute;
  left: -10px;
  top: 8px;
  bottom: 8px;
  width: 2px;
  border-radius: 2px;
  background: var(--text);
}

.rail-footer {
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
}

.context {
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.context-header {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid var(--border);
}

.context-header > :last-child {
  align-self: stretch;
}

.context-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-4);
  padding: 4px 8px 6px;
}

.eyebrow--spaced {
  padding-top: 14px;
}

.focus-open-now {
  margin-bottom: 8px;
}

.quick-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.quick-row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.quick-unpin {
  display: grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  opacity: 0;
}

.quick-row:hover .quick-unpin,
.quick-unpin:focus-visible {
  opacity: 1;
}

.quick-unpin:hover {
  background: var(--surface-2);
  color: var(--text);
}

.quick-unpin:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.quick-item {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 8px;
  background: transparent;
  border: none;
  border-radius: 6px;
  font-family: inherit;
  font-size: 12.5px;
  color: var(--text-2);
  cursor: pointer;
  text-align: left;
  width: 100%;
  transition: background var(--motion-fast) var(--motion-ease);
}

.quick-item:hover {
  background: var(--surface-2);
  color: var(--text);
}

.quick-item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.quick-item--active {
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
}

.quick-item--active .quick-icon {
  color: var(--text);
}

.quick-icon {
  color: var(--text-3);
  flex-shrink: 0;
}

.quick-label {
  flex: 1;
}

/* ── Tasks tree ── */
.tree-year {
  padding: 0 4px 6px;
}

.tree {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tree-group {
  display: flex;
  flex-direction: column;
}

.tree-head {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  background: transparent;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-family: inherit;
  color: var(--text-2);
  transition: background var(--motion-fast) var(--motion-ease);
  text-align: left;
}

.tree-head:hover {
  background: var(--surface-2);
  color: var(--text);
}

.tree-chev {
  color: var(--text-4);
  transition: transform var(--motion-fast) var(--motion-ease);
  flex-shrink: 0;
}

.tree-head--open .tree-chev {
  transform: rotate(90deg);
  color: var(--text-2);
}

.tree-q {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
}

.tree-q-meta {
  font-size: 12px;
  color: var(--text-4);
  margin-left: auto;
  font-weight: 500;
}

.tree-children {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 2px 0 4px 12px;
  border-left: 1px solid var(--border);
  margin-left: 12px;
}

.tree-item {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 6px 8px;
  background: transparent;
  border: none;
  border-radius: 5px;
  cursor: pointer;
  font-family: inherit;
  font-size: 12px;
  color: var(--text-2);
  transition: background var(--motion-fast) var(--motion-ease);
  text-align: left;
  width: 100%;
}

.tree-item:hover {
  background: var(--surface-2);
  color: var(--text);
}

.tree-item--active {
  background: var(--surface-2);
  color: var(--text);
  font-weight: 600;
}

.tree-icon {
  color: var(--text-3);
  flex-shrink: 0;
}

.tree-item--active .tree-icon {
  color: var(--text);
}

.context-footer {
  padding: 10px 12px;
  border-top: 1px solid var(--border);
}

.main {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--bg);
}

/* Altura mínima 56px, não 44px fixo: os botões do topo têm alvo de 44px
   (a11y 50+), e 44 de barra com 44 de botão deixava os ícones colados nas
   bordas, sem respiro vertical. */
.slim-top {
  min-height: 56px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  padding: 6px 16px;
  gap: 10px;
}

.slim-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
}

.spacer {
  flex: 1;
}

.slim-btn {
  width: 30px;
  height: 30px;
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--text-2);
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: background var(--motion-fast) var(--motion-ease);
  font-family: inherit;
}

.slim-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

/* Respiro embaixo do tamanho do canto do mascote (spec central/15, D4): a
   última linha rola até acima dele. */
.main-scroll {
  flex: 1;
  overflow-y: auto;
  padding-bottom: var(--launcher-clearance, 0px);
}
</style>
