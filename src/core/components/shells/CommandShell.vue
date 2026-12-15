<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { FolderPlus } from 'lucide-vue-next'
import { useCompanyCreation } from '@/composables/useCompanyCreation'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { useAppMode } from '@/composables/useAppMode'
import { taskKey } from '@/features/tasks/task-key'
import { quarterTitle } from '@/features/tasks/task-years'
import BrandMark from './shared/BrandMark.vue'
import CompanySwitcher from './shared/CompanySwitcher.vue'
import UserMenu from './shared/UserMenu.vue'
import CmdKButton from './shared/CmdKButton.vue'
import NavList from './shared/NavList.vue'
import InboxBell from './shared/InboxBell.vue'
import WhatsNewButton from './shared/WhatsNewButton.vue'
import TimerWidget from './shared/TimerWidget.vue'
import StreakChip from './shared/StreakChip.vue'
import ModeSwitcher from './shared/ModeSwitcher.vue'
import AppLauncher from './shared/AppLauncher.vue'
import { offMenuLabel, toolForPath } from '@/config/nav-catalog'
import { marketingSectionTitle } from '@/features/marketing/marketing-nav'
import { SHELL_DRAWS_MARKETING_MENU } from '@/features/modes/shell-menu'
import ModeWelcome from '@/features/modes/ModeWelcome.vue'

defineEmits<{
  'open-command-palette': []
}>()

const route = useRoute()
const app = useAppMode()
// O menu lateral desta moldura É o menu da ala no modo Marketing (M9).
provide(
  SHELL_DRAWS_MARKETING_MENU,
  computed(() => app.mode.value === 'marketing'),
)
const { openCreateCompany } = useCompanyCreation()
const workspace = useWorkspaceStore()
// Só ADMIN cria empresa (regra do backend); WORKER veria um botão que sempre 403.
const canCreateCompany = computed(() => workspace.isAdmin)

// O mês aberto pode ser de qualquer ano: o crumb procura em todos (spec tarefas-com-ano).
const { allQuarters, currentYear } = useNavQuarters()

interface Crumb {
  label: string
  /** Com destino, o crumb vira link (ex.: voltar do detalhe para o mês). */
  to?: string
  /** Chave da tarefa: mono, como no card e no painel. */
  mono?: boolean
}

/**
 * Tarefas / Q3 / Setembro / PJ-K7Q2XM (spec board-tarefas-redesign, S2). Antes
 * era "Tarefas > Mês > Detalhes": o crumb não dizia em que mês nem em que
 * tarefa a pessoa estava. O mês e o trimestre saem da mesma lista do menu
 * lateral; a chave, do id da tarefa (da página cheia ou do painel `?task=`).
 */
function taskCrumbs(): Crumb[] {
  const monthId = typeof route.params.month === 'string' ? route.params.month : ''
  const taskId =
    typeof route.params.taskId === 'string' && route.params.taskId
      ? route.params.taskId
      : typeof route.query.task === 'string' && route.query.task
        ? route.query.task
        : ''
  const crumbs: Crumb[] = [{ label: 'Tarefas' }]
  const quarter = allQuarters.value.find((q) => q.months.some((m) => m.id === monthId))
  const month = quarter?.months.find((m) => m.id === monthId)
  // "Q1 2027" fora do ano corrente, como no menu.
  if (quarter) crumbs.push({ label: quarterTitle(quarter, currentYear.value) })
  if (month) crumbs.push({ label: month.name, to: taskId ? `/tasks/${month.id}` : undefined })
  else if (monthId) crumbs.push({ label: 'Mês' })
  if (taskId) {
    const key = taskKey({ id: taskId }, workspace.activeCompany?.name)
    if (key) crumbs.push({ label: key, mono: true })
  }
  return crumbs
}

const breadcrumbs = computed<Crumb[]>(() => {
  const path = route.path
  if (path.startsWith('/tasks/')) return taskCrumbs()
  return plainCrumbs(path).map((label) => ({ label }))
})

/** Telas de detalhe: o crumb da ferramenta mais o nome do que está aberto. */
const DETAIL_CRUMBS: { prefix: string; label: string }[] = [
  { prefix: '/notes/', label: 'Editor' },
  { prefix: '/bug-reports/', label: 'Detalhes' },
  { prefix: '/repos/', label: 'Detalhes' },
  { prefix: '/boards/', label: 'Board' },
]

function plainCrumbs(path: string): string[] {
  // Rótulos do CATÁLOGO (config/nav-catalog.ts), os mesmos do menu: o crumb
  // confirma onde a pessoa clicou, e nome diferente do menu parece outra tela
  // (spec central/01, M12).
  if (path.startsWith('/relatorio/')) return ['Tarefas', 'Relatório']
  // Ala Marketing: o rótulo da área vem da lista de seções da própria ala.
  if (path === '/marketing' || path.startsWith('/marketing/')) {
    const area = marketingSectionTitle(path)
    return area ? ['Marketing', area] : ['Marketing']
  }
  // Financeiro: o módulo e a área (a Visão geral é a casa, como o Painel da ala).
  if (path === '/financeiro' || path.startsWith('/financeiro/')) {
    const area = toolForPath(path)
    return area && area.to !== '/financeiro' ? ['Financeiro', area.crumb ?? area.title] : ['Financeiro']
  }
  const off = offMenuLabel(path)
  if (off) {
    const detail = DETAIL_CRUMBS.find((d) => path.startsWith(d.prefix))
    return detail ? [off, detail.label] : [off]
  }
  const tool = toolForPath(path)
  if (tool) {
    const detail = path !== tool.to && DETAIL_CRUMBS.find((d) => path.startsWith(d.prefix))
    const label = tool.crumb ?? tool.title
    return detail ? [label, detail.label] : [label]
  }
  // Nome do produto (o mesmo do título da aba e do BrandMark), para rota sem
  // rótulo próprio, como a página de "não encontrado".
  return ['Nevo']
}

// Glossário de jargão em PT-BR simples (acessibilidade 50+). Quando um crumb é
// um termo técnico, mostramos uma explicação amigável no tooltip (title).
const JARGON_GLOSSARY: Record<string, string> = {
  Board: 'Quadro de tarefas no estilo Kanban: organize o trabalho em colunas (a fazer, fazendo, feito).',
  Backlog: 'Lista de tudo o que ainda está por fazer, esperando para ser priorizado.',
  Sprint: 'Ciclo curto de trabalho (geralmente 1 a 2 semanas) com metas definidas.',
  Roadmap: 'Planejamento do que será entregue ao longo do tempo.',
  'Bug reports': 'Relatos de erro enviados pelo time, com vídeo, para acompanhar até a correção.',
  'OCR Digital': 'Leitura automática do texto de documentos e imagens.',
}

function crumbTooltip(crumb: string): string | undefined {
  return JARGON_GLOSSARY[crumb]
}

/**
 * Caminho do topo que nunca corta (spec central/15, D2). Antes ele encolhia
 * com reticências e virava "Fin... / Lançame...": pior do que não mostrar.
 * Agora ele aparece só se couber INTEIRO no espaço que sobra na barra; se não
 * couber, fica só o último nível; se nem ele couber, some (a tela tem título e
 * o menu acende onde a pessoa está).
 *
 * Como mede: `.crumbs-slot` ocupa todo o espaço livre da barra (base 0,
 * cresce), então a largura dele não depende do que está dentro e a troca de
 * variante não realimenta a medida. Duas cópias invisíveis (`.crumbs-measure`,
 * `aria-hidden`) dão a largura natural do caminho inteiro e do último nível;
 * um `ResizeObserver` olha o espaço e as cópias (a fonte que chega depois
 * também muda a largura).
 */
type CrumbFit = 'full' | 'last' | 'none'

const crumbsSlot = ref<HTMLElement | null>(null)
const measureFull = ref<HTMLElement | null>(null)
const measureLast = ref<HTMLElement | null>(null)
const crumbFit = ref<CrumbFit>('full')

const lastCrumb = computed(() => breadcrumbs.value[breadcrumbs.value.length - 1] ?? null)

/** O que aparece: o caminho inteiro, só o último nível ou nada. O índice é o do caminho inteiro. */
const shownCrumbs = computed<{ crumb: Crumb; index: number }[]>(() => {
  const all = breadcrumbs.value.map((crumb, index) => ({ crumb, index }))
  if (crumbFit.value === 'full') return all
  if (crumbFit.value === 'last') return all.slice(-1)
  return []
})

function measureCrumbs() {
  const slot = crumbsSlot.value
  const full = measureFull.value
  const last = measureLast.value
  if (!slot || !full || !last) return
  const room = slot.getBoundingClientRect().width
  // Meio pixel de folga para arredondamento de subpixel, nunca mais que isso.
  if (full.getBoundingClientRect().width <= room + 0.5) crumbFit.value = 'full'
  else if (last.getBoundingClientRect().width <= room + 0.5) crumbFit.value = 'last'
  else crumbFit.value = 'none'
}

let crumbsObserver: ResizeObserver | null = null
onMounted(() => {
  measureCrumbs()
  if (typeof ResizeObserver === 'undefined') return
  crumbsObserver = new ResizeObserver(() => measureCrumbs())
  for (const el of [crumbsSlot.value, measureFull.value, measureLast.value]) if (el) crumbsObserver.observe(el)
})
onBeforeUnmount(() => crumbsObserver?.disconnect())
// Caminho novo com a mesma largura não dispara o observador: mede de novo.
watch(breadcrumbs, () => void nextTick(measureCrumbs))
</script>

<template>
  <div class="command-shell">
    <header class="topbar">
      <BrandMark :to="app.brand.value.to" :label="app.brand.value.label" />
      <ModeSwitcher />
      <CompanySwitcher variant="compact" />
      <!-- Espaço livre da barra: o caminho entra aqui só se couber inteiro (D2). -->
      <div ref="crumbsSlot" class="crumbs-slot" :data-crumbs="crumbFit">
        <template v-if="shownCrumbs.length">
          <div class="topbar-sep" />
          <nav class="breadcrumbs" aria-label="Você está em">
            <template v-for="(item, i) in shownCrumbs" :key="item.index">
              <span v-if="i > 0" class="crumb-sep" aria-hidden="true">/</span>
              <RouterLink v-if="item.crumb.to" :to="item.crumb.to" class="crumb crumb--link">
                {{ item.crumb.label }}
              </RouterLink>
              <span
                v-else
                class="crumb"
                :class="{
                  'crumb--active': item.index === breadcrumbs.length - 1,
                  'crumb--glossary': crumbTooltip(item.crumb.label),
                  'crumb--mono': item.crumb.mono,
                }"
                :title="crumbTooltip(item.crumb.label)"
                :aria-current="item.index === breadcrumbs.length - 1 ? 'page' : undefined"
              >
                {{ item.crumb.label }}
              </span>
            </template>
          </nav>
        </template>
        <!-- Réguas invisíveis: a largura natural do caminho inteiro e do último nível. -->
        <div class="crumbs-measure" aria-hidden="true">
          <div ref="measureFull" class="crumbs-measure__row">
            <div class="topbar-sep" />
            <div class="crumbs-box">
              <template v-for="(crumb, i) in breadcrumbs" :key="i">
                <span v-if="i > 0" class="crumb-sep">/</span>
                <span class="crumb" :class="{ 'crumb--active': i === breadcrumbs.length - 1, 'crumb--mono': crumb.mono }">
                  {{ crumb.label }}
                </span>
              </template>
            </div>
          </div>
          <div ref="measureLast" class="crumbs-measure__row">
            <div class="topbar-sep" />
            <div class="crumbs-box">
              <span v-if="lastCrumb" class="crumb crumb--active" :class="{ 'crumb--mono': lastCrumb.mono }">
                {{ lastCrumb.label }}
              </span>
            </div>
          </div>
        </div>
      </div>
      <CmdKButton variant="full" @open="$emit('open-command-palette')" />
      <AppLauncher />
      <!-- Ajuda, Tema e Modo XP moram no menu do avatar (spec central/15, D3). -->
      <StreakChip />
      <TimerWidget />
      <WhatsNewButton />
      <InboxBell />
      <UserMenu />
    </header>

    <div class="body">
      <aside class="sidebar">
        <div class="sidebar-scroll">
          <NavList />
        </div>
        <div v-if="canCreateCompany" class="sidebar-footer">
          <button class="new-project-btn press" type="button" @click="openCreateCompany">
            <FolderPlus :size="15" class="new-project-icon" />
            <span>Começar outro projeto</span>
          </button>
        </div>
      </aside>

      <main class="main">
        <ModeWelcome />
        <slot />
      </main>
    </div>
  </div>
</template>

<style scoped>
.command-shell {
  display: grid;
  grid-template-rows: 56px 1fr;
  /* minmax(0, ...): conteúdo largo (a barra de cima com um caminho longo, uma
     tabela) não empurra a moldura para fora da janela; quem é largo rola ou
     encolhe dentro dela. Com `1fr` puro, em 1024 px a moldura passava da tela
     e cortava a ponta direita de toda página (abas, marcas, botões). */
  grid-template-columns: minmax(0, 1fr);
  height: 100vh;
  color: var(--text);
  overflow: hidden;
  position: relative;
  isolation: isolate;
}

.topbar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 0 14px;
  /* O mesmo fio da cor escolhida do menu: barra e menu formam a moldura do
     app, e o conteúdo continua neutro. */
  background: var(--accent-wash);
  border-bottom: 1px solid var(--border);
  position: relative;
  z-index: 2;
}

.topbar-sep {
  flex: none;
  width: 1px;
  height: 22px;
  background: linear-gradient(to bottom, transparent, var(--border), transparent);
  margin: 0 2px;
}

/* Todo o espaço livre da barra (base 0, cresce): a largura não depende do
   caminho, então mostrar ou esconder o caminho não muda a medida (D2). */
.crumbs-slot {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
}

/* O caminho nunca encolhe nem corta: ou cabe inteiro, ou não aparece. */
.breadcrumbs,
.crumbs-box {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  font-size: 12.5px;
  padding: 5px 10px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--surface-2) 65%, transparent);
  border: 1px solid color-mix(in srgb, var(--border) 60%, transparent);
  white-space: nowrap;
}

/* Réguas: fora do fluxo, invisíveis e na largura natural. */
.crumbs-measure {
  position: absolute;
  top: 0;
  left: 0;
  display: flex;
  flex-direction: column;
  visibility: hidden;
  pointer-events: none;
}

.crumbs-measure__row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: max-content;
}

.crumb-sep {
  color: var(--text-4);
}

.crumb--link {
  color: var(--text-3);
  text-decoration: none;
  border-radius: var(--radius-xs);
}

.crumb--link:hover {
  color: var(--text);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.crumb--link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.crumb--mono {
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 500;
}

.crumb,
.crumb--link,
.crumb-sep {
  flex: none;
  white-space: nowrap;
}

.crumb {
  color: var(--text-3);
  font-weight: 500;
}

.crumb--active {
  color: var(--text);
  font-weight: 600;
}

/* Termo técnico com explicação no tooltip (acessibilidade 50+). */
.crumb--glossary {
  cursor: help;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
  text-decoration-color: var(--text-4);
}

/* A busca também cede um pouco em janela estreita (1024 px com menu lateral). */
.topbar :deep(.cmdk-btn--full) {
  flex: 0 1 auto;
  min-width: 150px;
}

.body {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  min-height: 0;
  overflow: hidden;
  position: relative;
  z-index: 1;
}

.sidebar {
  display: flex;
  flex-direction: column;
  /* Um fio da cor escolhida em Configurações no fundo do menu: dá identidade
     sem pintar nada de conteúdo (5% do acento sobre a superfície). */
  background: var(--accent-wash);
  border-right: 1px solid var(--border);
  min-height: 0;
}

.sidebar-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 14px 0;
  scrollbar-width: thin;
}

.sidebar-footer {
  border-top: 1px solid var(--border);
  padding: 12px;
}

.new-project-btn {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 10px 12px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text-2);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.new-project-btn:hover {
  background: var(--surface-3);
  border-color: var(--border-strong);
  color: var(--text);
}

.new-project-icon {
  color: var(--accent);
  flex-shrink: 0;
}

/* Respiro embaixo do tamanho do canto do mascote (spec central/15, D4): no
   fim da rolagem a última linha fica acima dele. Fora do desktop a variável
   não existe (0). */
.main {
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  position: relative;
  padding-bottom: var(--launcher-clearance, 0px);
}
</style>
