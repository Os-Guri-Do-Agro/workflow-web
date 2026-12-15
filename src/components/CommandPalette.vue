<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  Search,
  Settings,
  Sun,
  Moon,
  LogOut,
  Building2,
  CornerDownLeft,
  FileSearch,
  ArrowUp,
  ArrowDown,
  Clock,
  MessageSquare,
  Sparkles,
  Compass,
  ListTodo,
  NotebookPen,
  Plus,
  CircleCheck,
  type LucideIcon,
} from 'lucide-vue-next'
import { useWorkspaceDashboard } from '@/composables/useWorkspaceDashboard'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { currentMonthId } from '@/core/components/shells/shared/current-month'
import { taskKey, matchesTaskKey } from '@/features/tasks/task-key'
import { statusSpec } from '@/features/tasks/task-meta'
import { myDayTaskLink, type WorkspaceActivityLite } from '@/features/dashboard/my-day'
import aiService, { type SearchHit } from '@/service/ai/ai-service'
import notesService from '@/service/notes/notes-service'
import type { NoteListRow } from '@/features/notes/organize-types'
import { requestLogout } from '@/composables/useLogout'
import { useActiveCompanyId } from '@/stores/authStores'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { getInfoAuth } from '@/utils/authContent'
import { useUiPreferences } from '@/composables/useUiPreferences'
import { useAssistant } from '@/composables/useAssistant'
import { useOnboarding } from '@/composables/useOnboarding'
import { MODES, searchableTools, type NavTool } from '@/config/nav-catalog'
import { useAppMode } from '@/composables/useAppMode'
import { hotkeyLabel } from '@/features/modes/mode-hotkeys'

const router = useRouter()
const activeCompanyStore = useActiveCompanyId()
const workspace = useWorkspaceStore()
const { theme, toggleTheme } = useUiPreferences()
const assistant = useAssistant()
const onboarding = useOnboarding()

const isOpen = ref(false)
const query = ref('')
const selectedIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)
const companies = ref<{ id: string; name: string }[]>([])
const recentIds = ref<string[]>(loadRecents())
const workspaceHits = ref<SearchHit[]>([])
/** Notas pela busca da API (título e texto, sem acento; spec notas-v2, item 15). */
const noteHits = ref<NoteListRow[]>([])
const workspaceSearchLoading = ref(false)
let workspaceSearchTimer: number | null = null
let workspaceSearchSeq = 0

const RECENTS_KEY = 'cmdk.recents'
type CompanyCommandSource = {
  id?: string
  name?: string
  company?: {
    id?: string
    name?: string
  }
}

function loadRecents(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]')
  } catch {
    return []
  }
}
function saveRecents() {
  localStorage.setItem(RECENTS_KEY, JSON.stringify(recentIds.value.slice(0, 6)))
}

/** Lista recente da store vale: abrir o Ctrl K não pede `/company` de novo. */
const RECENT_COMPANIES_MS = 60_000

const loadCompanies = async () => {
  try {
    const data = (await workspace.fetchCompanies({ maxAgeMs: RECENT_COMPANIES_MS })) as CompanyCommandSource[]
    companies.value = data
      .map((item) => ({
        id: item.company?.id || item.id,
        name: item.company?.name || item.name,
      }))
      .filter((item): item is { id: string; name: string } => !!item.id && !!item.name)
  } catch {
    /* silent */
  }
}

interface Command {
  id: string
  label: string
  hint?: string
  icon: LucideIcon
  section: string
  action: () => void
  keywords?: string
  /** Sem o destaque letra a letra (tarefa achada pela chave ou pelo título). */
  plainLabel?: boolean
  /** Atalho de teclado que faz o mesmo sem abrir a paleta (troca de modo: Alt+1...). */
  kbd?: string
}

// ─── Tarefas pela chave ou pelo título (spec v2-uteis, U1) ───────────────────
// "PJ-K7Q2XM", "k7q2" ou "cadastro do pet" abrem a tarefa no painel, de
// qualquer empresa. Vem do mesmo /dashboard/workspace do Meu dia (cacheado),
// pedido só com a paleta aberta.
const { data: workspaceData } = useWorkspaceDashboard(isOpen)
// O mês do ANO corrente: procura em todos os anos carregados (spec tarefas-com-ano).
const { allQuarters: navQuarters } = useNavQuarters()
const tasksMonthPath = computed(() => {
  const id = currentMonthId(navQuarters.value)
  return id ? `/tasks/${id}` : '/board'
})

const normalizeText = (t: string) =>
  t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

const taskCommands = computed<Command[]>(() => {
  const q = query.value.trim()
  if (q.length < 2) return []
  const nq = normalizeText(q)
  const list = ((workspaceData.value as { activities?: WorkspaceActivityLite[] } | undefined)?.activities ?? [])
  const hits: { item: WorkspaceActivityLite; key: string | null; rank: number }[] = []
  for (const item of list) {
    const key = taskKey({ id: item.id }, item.companyName)
    const byKey = matchesTaskKey(key, q)
    const title = normalizeText(item.title)
    const byTitle = title.includes(nq)
    if (!byKey && !byTitle) continue
    const closed = item.status === 'DONE'
    // Chave exata primeiro, depois chave parcial, depois título que começa
    // com o termo; as abertas antes das concluídas.
    const rank = (key && key === q.toUpperCase() ? 0 : byKey ? 1 : title.startsWith(nq) ? 2 : 3) + (closed ? 10 : 0)
    hits.push({ item, key, rank })
  }
  return hits
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 8)
    .map(({ item, key }) => ({
      id: `task-${item.id}`,
      label: item.title,
      hint: [key, item.companyName, statusSpec(item.status).label].filter(Boolean).join(' · '),
      icon: item.status === 'DONE' ? CircleCheck : ListTodo,
      section: 'Tarefas',
      plainLabel: true,
      action: () => go(myDayTaskLink(item)),
    }))
})

// ─── Ferramentas e modos (catálogo único, spec central/01, M11) ──────────────
// O Ctrl K é a busca de TUDO: lista toda ferramenta que a pessoa pode abrir,
// não só as do modo da aba (esconder aqui puniria quem sabe o nome). A paleta
// vazia mostra as de sempre; a ala e o financeiro entram na busca e nos recentes.
const app = useAppMode()

/** Ids de antes do catálogo: os recentes guardados continuam valendo. */
const LEGACY_ID: Record<string, string> = {
  dashboard: 'nav-dash',
  board: 'nav-board',
  tasks: 'nav-tasks',
  time: 'nav-time',
  notes: 'nav-notes',
  booking: 'nav-booking',
  roadmap: 'nav-roadmap',
  canvas: 'nav-canvas',
  drive: 'nav-drive',
  variables: 'nav-vars',
  users: 'nav-users',
}
/** Rótulo da paleta quando diz mais que o do menu. */
const PALETTE_LABEL: Record<string, string> = { tasks: 'Tarefas do mês', users: 'Usuários / Empresas' }

function toolCommand(tool: NavTool): Command {
  const inArea = tool.group === 'Marketing' || tool.group === 'Financeiro'
  return {
    id: tool.group === 'Marketing' ? tool.id : (LEGACY_ID[tool.id] ?? `nav-${tool.id}`),
    label: PALETTE_LABEL[tool.id] ?? tool.title,
    hint: tool.hint ?? tool.group,
    icon: tool.icon,
    section: inArea ? tool.group : 'Navegação',
    keywords: `${tool.keywords ?? ''} ${tool.group.toLowerCase()}`,
    action: () => go(tool.special === 'tasks' ? tasksMonthPath.value : tool.to),
  }
}

const toolCommands = computed<Command[]>(() => searchableTools(app.access.value).map(toolCommand))
/** Paleta vazia: as ferramentas de sempre (a ala e o financeiro só na busca). */
const baseToolCommands = computed(() => toolCommands.value.filter((c) => c.section === 'Navegação'))

const modeCommands = computed<Command[]>(() =>
  app.availableModes.value.length > 1
    ? app.availableModes.value.map((m) => ({
        id: `mode-${m}`,
        label: `Ir para o modo ${MODES[m].title}`,
        hint: m === app.mode.value ? 'Modo desta aba' : MODES[m].blurb,
        icon: MODES[m].icon,
        section: 'Modos',
        keywords: `modo trocar ${MODES[m].title.toLowerCase()} ${MODES[m].blurb.toLowerCase()} atalho alt`,
        kbd: hotkeyLabel(m),
        action: () => {
          close()
          app.switchMode(m)
        },
      }))
    : [],
)

const staticCommands = computed<Command[]>(() => [
  ...baseToolCommands.value,
  ...modeCommands.value,
  { id: 'act-new-task', label: 'Nova tarefa', hint: 'No mês atual da empresa ativa', icon: Plus, section: 'Ações', keywords: 'criar tarefa nova atividade', action: () => go(currentMonthId(navQuarters.value) ? `${tasksMonthPath.value}?new=1` : '/board') },
  { id: 'act-new-note', label: 'Nova nota', hint: 'Abrir o editor', icon: NotebookPen, section: 'Ações', keywords: 'criar nota nova anotacao', action: () => go('/notes/new') },
  { id: 'nav-settings', label: 'Configurações', hint: 'Aparência e preferências', icon: Settings, section: 'Navegação', keywords: 'tema shell accent ajustes', action: () => go('/settings') },
  { id: 'ai-ask', label: 'Pergunte ao workspace', hint: 'Assistente de IA', icon: Sparkles, section: 'IA', keywords: 'copilot pergunta inteligencia artificial bloquear entregas ctrl i', action: () => { close(); assistant.open() } },
  { id: 'ai-digest', label: 'Resumo da semana', hint: 'Digest IA da timeline', icon: MessageSquare, section: 'IA', keywords: 'copilot digest resumo timeline semana status report', action: () => { close(); assistant.open(); assistant.runDigest() } },
  { id: 'help-onboarding', label: 'Primeiros passos', hint: 'Guia de uso do Nevo', icon: Compass, section: 'Ajuda', keywords: 'onboarding tour guia ajuda comecar tutorial bem vindo como usar', action: () => { close(); onboarding.open() } },
  {
    id: 'act-theme',
    label: theme.value === 'dark' ? 'Modo Claro' : 'Modo Escuro',
    hint: 'Alternar tema',
    icon: theme.value === 'dark' ? Sun : Moon,
    section: 'Ações',
    keywords: 'dark light dia noite',
    action: () => {
      toggleTheme()
      close()
    },
  },
  { id: 'act-logout', label: 'Sair', hint: 'Encerrar sessão', icon: LogOut, section: 'Ações', keywords: 'logout exit', action: logout },
])

const companyCommands = computed<Command[]>(() =>
  companies.value.map((c) => ({
    id: `company-${c.id}`,
    label: c.name,
    hint: 'Trocar empresa',
    icon: Building2,
    section: 'Empresas',
    action: () => switchCompany(c.id),
  })),
)

const allCommands = computed(() => [...staticCommands.value, ...companyCommands.value])

/** Busca: tudo, inclusive as áreas da ala e do financeiro (as mesmas do menu e do lançador). */
const searchableCommands = computed(() => [
  ...allCommands.value,
  ...toolCommands.value.filter((c) => c.section !== 'Navegação'),
])

const workspaceCommands = computed<Command[]>(() =>
  workspaceHits.value.map((hit) => ({
    id: `workspace-${hit.entityType}-${hit.entityId}`,
    label: hit.title,
    hint: hit.snippet,
    icon: FileSearch,
    section: 'Busca no workspace',
    keywords: `${hit.entityType} ${hit.snippet}`,
    // Achado por sentido (busca semântica), não por letra: destacar letras
    // soltas do título ("P" e "j" para "pj-") só confunde.
    plainLabel: true,
    action: () => go(hit.link),
  })),
)

function shortHint(text: string, max = 56): string | undefined {
  const clean = text.replace(/^…/, '').trim()
  if (!clean) return undefined
  return clean.length > max ? `${clean.slice(0, max).trimEnd()}…` : clean
}

const noteCommands = computed<Command[]>(() =>
  noteHits.value.map((note) => ({
    id: `note-${note.id}`,
    label: note.title || 'Sem título',
    // A dica não encolhe na linha: trecho curto para o título caber.
    hint: shortHint(note.snippet ?? note.preview ?? ''),
    icon: NotebookPen,
    section: 'Notas',
    // Achada no texto também: destacar letras soltas do título confundiria.
    plainLabel: true,
    action: () => go(`/notes/${note.id}`),
  })),
)

// Fuzzy subsequence match with score (lower = better)
function fuzzyScore(text: string, q: string): number | null {
  const t = text.toLowerCase()
  const query = q.toLowerCase()
  if (!query) return 0
  let ti = 0
  let prev = -1
  let score = 0
  for (const ch of query) {
    const idx = t.indexOf(ch, ti)
    if (idx === -1) return null
    if (prev !== -1) score += idx - prev - 1
    prev = idx
    ti = idx + 1
  }
  // prefix bonus
  if (t.startsWith(query)) score -= 20
  // exact contains bonus
  if (t.includes(query)) score -= 5
  return score
}

const filtered = computed(() => {
  const q = query.value.trim()
  if (!q) return allCommands.value
  const scored: { cmd: Command; score: number }[] = []
  for (const cmd of searchableCommands.value) {
    const target = `${cmd.label} ${cmd.hint || ''} ${cmd.keywords || ''} ${cmd.section}`
    const s = fuzzyScore(target, q)
    if (s !== null) scored.push({ cmd, score: s })
  }
  return scored.sort((a, b) => a.score - b.score).map((x) => x.cmd)
})

const groups = computed(() => {
  const q = query.value.trim()
  const groupsMap = new Map<string, Command[]>()
  // Tarefa achada pela chave ou título vem primeiro: é o que se procura mais.
  if (taskCommands.value.length) groupsMap.set('Tarefas', taskCommands.value)
  if (q && noteCommands.value.length) groupsMap.set('Notas', noteCommands.value)
  if (!q && recentIds.value.length) {
    const recents = recentIds.value
      .map((id) => searchableCommands.value.find((c) => c.id === id))
      .filter((x): x is Command => !!x)
    if (recents.length) groupsMap.set('Recentes', recents)
  }
  for (const cmd of filtered.value) {
    if (!groupsMap.has(cmd.section)) groupsMap.set(cmd.section, [])
    groupsMap.get(cmd.section)!.push(cmd)
  }
  if (workspaceCommands.value.length) {
    groupsMap.set('Busca no workspace', workspaceCommands.value)
  }
  return groupsMap
})

const flatList = computed(() => {
  const list: Command[] = []
  for (const arr of groups.value.values()) list.push(...arr)
  return list
})

function trackRecent(id: string) {
  recentIds.value = [id, ...recentIds.value.filter((x) => x !== id)].slice(0, 6)
  saveRecents()
}

function go(path: string) {
  close()
  router.push(path)
}

function logout() {
  close()
  // Com envio da ala Marketing subindo, pergunta antes (o `LogoutGuard` do App).
  requestLogout(router)
}

function switchCompany(id: string) {
  activeCompanyStore.setCompanyId(id)
  localStorage.setItem('activeCompany', id)
  getInfoAuth()
  close()
  router.push('/')
}

function open() {
  isOpen.value = true
  query.value = ''
  selectedIndex.value = 0
  loadCompanies()
  nextTick(() => inputRef.value?.focus())
}

function close() {
  isOpen.value = false
  query.value = ''
  workspaceHits.value = []
  noteHits.value = []
  workspaceSearchLoading.value = false
  if (workspaceSearchTimer) window.clearTimeout(workspaceSearchTimer)
}

function runSelected() {
  const cmd = flatList.value[selectedIndex.value]
  if (cmd) {
    trackRecent(cmd.id)
    cmd.action()
  }
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    selectedIndex.value = Math.min(selectedIndex.value + 1, flatList.value.length - 1)
    scrollToSelected()
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
    scrollToSelected()
  } else if (e.key === 'Enter') {
    e.preventDefault()
    runSelected()
  } else if (e.key === 'Escape') {
    close()
  }
}

function scrollToSelected() {
  nextTick(() => {
    const el = document.querySelector('.cmd-item.selected')
    el?.scrollIntoView({ block: 'nearest' })
  })
}

watch(query, (value) => {
  selectedIndex.value = 0
  scheduleWorkspaceSearch(value)
})

function scheduleWorkspaceSearch(value: string) {
  if (workspaceSearchTimer) window.clearTimeout(workspaceSearchTimer)

  const q = value.trim()
  if (q.length < 2) {
    workspaceHits.value = []
    noteHits.value = []
    workspaceSearchLoading.value = false
    return
  }

  workspaceSearchLoading.value = true
  const seq = ++workspaceSearchSeq
  workspaceSearchTimer = window.setTimeout(async () => {
    // As notas vêm em paralelo e por conta própria: uma busca falhar não apaga a outra.
    const notes = notesService
      .searchNotes(q, 6)
      .then((hits) => {
        if (seq === workspaceSearchSeq) noteHits.value = hits
      })
      .catch(() => {
        if (seq === workspaceSearchSeq) noteHits.value = []
      })
    try {
      const hits = await aiService.search(q, 8)
      if (seq === workspaceSearchSeq) workspaceHits.value = hits
    } catch {
      if (seq === workspaceSearchSeq) workspaceHits.value = []
    } finally {
      await notes
      if (seq === workspaceSearchSeq) workspaceSearchLoading.value = false
    }
  }, 250)
}

/** O Ctrl K mora no AppShell (a paleta só monta no primeiro pedido). */
function toggle() {
  if (isOpen.value) close()
  else open()
}

// ─── Celular: tela cheia que acompanha o teclado (spec central/13, A6) ───────
// No celular a paleta ocupa a tela inteira e a altura dela é a da área VISÍVEL
// (`visualViewport`): com o teclado virtual aberto, a lista termina logo acima
// dele em vez de ficar escondida atrás. Sem teclado, é a tela toda.
const PHONE_QUERY = '(max-width: 640px)'
const phone = ref(false)
const viewportHeight = ref<number | null>(null)
const viewportTop = ref(0)
let phoneQuery: MediaQueryList | null = null

function readViewport() {
  const vv = window.visualViewport
  if (!vv) return
  viewportHeight.value = Math.round(vv.height)
  viewportTop.value = Math.max(0, Math.round(vv.offsetTop))
}
function onPhoneChange() {
  phone.value = !!phoneQuery?.matches
}
function bindViewport(on: boolean) {
  const vv = window.visualViewport
  if (!vv) return
  if (on) {
    readViewport()
    vv.addEventListener('resize', readViewport)
    vv.addEventListener('scroll', readViewport)
  } else {
    vv.removeEventListener('resize', readViewport)
    vv.removeEventListener('scroll', readViewport)
    viewportHeight.value = null
    viewportTop.value = 0
  }
}
watch(
  () => isOpen.value && phone.value,
  (on) => bindViewport(on),
)
const overlayStyle = computed(() =>
  phone.value && viewportHeight.value
    ? { height: `${viewportHeight.value}px`, top: `${viewportTop.value}px`, bottom: 'auto' }
    : undefined,
)

onMounted(() => {
  phoneQuery = window.matchMedia(PHONE_QUERY)
  onPhoneChange()
  phoneQuery.addEventListener('change', onPhoneChange)
})
onUnmounted(() => {
  phoneQuery?.removeEventListener('change', onPhoneChange)
  bindViewport(false)
})

// Highlight fuzzy match as segmented array (rendered via v-for in template)
type HlSeg = { text: string; match: boolean }

function highlightSegments(text: string, q: string): HlSeg[] {
  if (!q) return [{ text, match: false }]
  const low = text.toLowerCase()
  const query = q.toLowerCase()
  const segs: HlSeg[] = []
  let ti = 0
  for (const ch of query) {
    const idx = low.indexOf(ch, ti)
    if (idx === -1) {
      if (ti < text.length) segs.push({ text: text.slice(ti), match: false })
      return segs
    }
    if (idx > ti) segs.push({ text: text.slice(ti, idx), match: false })
    segs.push({ text: text[idx] || '', match: true })
    ti = idx + 1
  }
  if (ti < text.length) segs.push({ text: text.slice(ti), match: false })
  return segs
}

defineExpose({ open, toggle })
</script>

<template>
  <Teleport to="body">
    <Transition name="palette">
      <div
        v-if="isOpen"
        class="palette-overlay"
        :class="{ 'palette-overlay--phone': phone }"
        :style="overlayStyle"
        @mousedown.self="close"
      >
        <!-- Diálogo modal de verdade (role + aria-modal): quem espera o
             caminho livre, como a festa da sequência, enxerga a paleta aberta
             e não abre por baixo dela roubando o foco da busca. -->
        <div class="palette-container" role="dialog" aria-modal="true" aria-label="Paleta de comandos">
          <div class="palette-input-row">
            <Search :size="16" class="palette-search-icon" />
            <input
              ref="inputRef"
              v-model="query"
              class="palette-input"
              inputmode="search"
              enterkeyhint="go"
              autocomplete="off"
              placeholder="Buscar comandos, páginas, empresas…"
              @keydown="onKeydown"
            />
            <kbd v-if="!phone" class="palette-kbd">esc</kbd>
            <!-- Celular: sem Esc no teclado virtual; "Cancelar" como a busca do iOS. -->
            <button v-else type="button" class="palette-cancel" @click="close">Cancelar</button>
          </div>

          <div class="palette-results">
            <div v-if="flatList.length === 0" class="palette-empty">
              <Search :size="22" class="empty-icon" />
              <span>{{ workspaceSearchLoading ? 'Buscando no workspace...' : `Nenhum resultado para "${query}"` }}</span>
            </div>

            <template v-for="[section, commands] in groups" :key="section">
              <div class="palette-section-label">
                <Clock v-if="section === 'Recentes'" :size="10" class="section-icon" />
                {{ section }}
              </div>
              <button
                v-for="cmd in commands"
                :key="cmd.id"
                class="cmd-item"
                :class="{ selected: flatList.indexOf(cmd) === selectedIndex }"
                @mouseenter="selectedIndex = flatList.indexOf(cmd)"
                @click="() => { trackRecent(cmd.id); cmd.action() }"
              >
                <component :is="cmd.icon" :size="15" class="cmd-icon" />
                <span class="cmd-label">
                  <span
                    v-for="(seg, si) in highlightSegments(cmd.label, cmd.plainLabel ? '' : query)"
                    :key="si"
                    :class="{ 'cmd-match': seg.match }"
                  >{{ seg.text }}</span>
                </span>
                <span v-if="cmd.hint" class="cmd-hint">{{ cmd.hint }}</span>
                <kbd v-if="cmd.kbd" class="cmd-kbd" :data-hotkey="cmd.id">{{ cmd.kbd }}</kbd>
                <CornerDownLeft
                  v-if="flatList.indexOf(cmd) === selectedIndex"
                  :size="12"
                  class="cmd-enter-icon"
                />
              </button>
            </template>
          </div>

          <div v-if="!phone" class="palette-footer">
            <span class="footer-item"><ArrowUp :size="10" /><ArrowDown :size="10" />navegar</span>
            <span class="footer-item"><CornerDownLeft :size="10" />selecionar</span>
            <span class="footer-item"><kbd>esc</kbd>fechar</span>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* Sem preto puro nem desfoque (spec central/13, A6): o mesmo `--scrim` dos
   diálogos e folhas. */
.palette-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  background: var(--scrim);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 13vh;
}

.palette-container {
  width: 600px;
  max-width: calc(100% - 32px);
  max-height: 520px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-overlay);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.palette-input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 15px 18px;
  border-bottom: 1px solid var(--border);
}

.palette-search-icon {
  color: var(--text-3);
  flex-shrink: 0;
}

.palette-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  font-size: 14px;
  color: var(--text);
  caret-color: var(--accent);
  font-family: inherit;
}

.palette-input::placeholder {
  color: var(--text-4);
}

.palette-kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--text-3);
  background: var(--surface-2);
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid var(--border);
}

.palette-results {
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}

.palette-section-label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-4);
  padding: 10px 10px 4px;
}

.section-icon {
  color: var(--text-4);
}

.cmd-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border-radius: 8px;
  border: none;
  background: transparent;
  cursor: pointer;
  transition: background var(--motion-fast) var(--motion-ease);
  text-align: left;
  font-family: inherit;
  position: relative;
}

.cmd-item.selected {
  background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 28%, transparent);
}

.cmd-icon {
  color: var(--text-3);
  flex-shrink: 0;
}

.cmd-item.selected .cmd-icon {
  color: var(--accent);
}

.cmd-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cmd-label :deep(.cmd-match) {
  color: var(--accent);
  background: transparent;
  font-weight: 700;
}

.cmd-hint {
  font-size: 11.5px;
  color: var(--text-4);
  flex-shrink: 0;
}

.cmd-kbd {
  flex-shrink: 0;
  padding: 1px 5px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface-2);
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
}

.cmd-enter-icon {
  color: var(--text-3);
  opacity: 0.85;
  flex-shrink: 0;
}

.palette-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 44px 20px;
  font-size: 12.5px;
  color: var(--text-3);
}

.empty-icon {
  color: var(--text-4);
}

.palette-footer {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 16px;
  border-top: 1px solid var(--border);
  font-size: 11px;
  color: var(--text-3);
  background: color-mix(in srgb, var(--surface-2) 70%, transparent);
}

.footer-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.footer-item kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  background: var(--surface-2);
  padding: 1px 5px;
  border-radius: 3px;
  border: 1px solid var(--border);
}

.palette-enter-active {
  transition: opacity var(--motion) var(--motion-ease);
}

.palette-enter-active .palette-container {
  transition:
    transform var(--motion) var(--motion-ease),
    opacity var(--motion) var(--motion-ease);
}

.palette-leave-active {
  transition: opacity var(--motion-fast) var(--motion-ease);
}

.palette-leave-active .palette-container {
  transition:
    transform var(--motion-fast) var(--motion-ease),
    opacity var(--motion-fast) var(--motion-ease);
}

.palette-enter-from {
  opacity: 0;
}

.palette-enter-from .palette-container {
  transform: scale(0.95) translateY(-12px);
  opacity: 0;
}

.palette-leave-to {
  opacity: 0;
}

.palette-leave-to .palette-container {
  transform: scale(0.98);
  opacity: 0;
}

/* ─── Celular: tela cheia, rente ao teclado (altura vem do visualViewport) ── */
.palette-cancel {
  flex-shrink: 0;
  min-height: 44px;
  min-width: 44px;
  margin-right: -6px;
  padding: 0 6px;
  border: none;
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}

.palette-overlay--phone {
  padding: 0;
  align-items: stretch;
  background: var(--surface);
}

.palette-overlay--phone .palette-container {
  width: 100%;
  max-width: none;
  max-height: none;
  height: 100%;
  border: none;
  border-radius: 0;
  box-shadow: none;
}

.palette-overlay--phone .palette-input-row {
  gap: 8px;
  min-height: 56px;
  padding: calc(6px + env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) 6px
    max(14px, env(safe-area-inset-left));
}

/* 16 px: abaixo disso o Safari do iPhone dá zoom ao focar. */
.palette-overlay--phone .palette-input {
  min-height: 44px;
  font-size: 16px;
}

.palette-overlay--phone .palette-results {
  padding: 6px max(8px, env(safe-area-inset-right)) calc(8px + env(safe-area-inset-bottom))
    max(8px, env(safe-area-inset-left));
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.palette-overlay--phone .cmd-item {
  min-height: 48px;
  padding: 10px 12px;
}

.palette-overlay--phone .cmd-label {
  font-size: 15px;
}

.palette-overlay--phone .cmd-hint {
  max-width: 42%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Atalho de teclado não existe no celular. */
.palette-overlay--phone .cmd-kbd,
.palette-overlay--phone .cmd-enter-icon {
  display: none;
}

.palette-overlay--phone.palette-enter-from .palette-container {
  transform: translateY(16px);
}

.palette-overlay--phone.palette-leave-to .palette-container {
  transform: translateY(8px);
}
</style>
