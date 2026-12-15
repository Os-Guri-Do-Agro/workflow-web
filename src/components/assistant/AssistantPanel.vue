<script setup lang="ts">
/**
 * Painel do assistente da plataforma (spec
 * docs/specs/2026/q4/q4-3/central/16-assistente-da-plataforma.md).
 *
 * - Cada pergunta leva o contexto da tela (D7): caminho, rótulo do topo, modo
 *   da aba e a tarefa, o mês ou a nota abertos (`buildAgentContext`).
 * - As propostas do agente aparecem como cartões na bolha do run (D6,
 *   `AssistantProposalCard`); nada é gravado antes do clique.
 * - A conversa volta do reload (D8): por pessoa e empresa, no `localStorage`.
 * - Sugestões pela tela (D11) e links internos da resposta pelo router.
 * - Sem empresa ativa o painel diz que precisa de uma e não envia nada (D12).
 *
 * Visual sóbrio de ferramenta (Jira/Azure): sem gradiente, sem brilho; o
 * assistente aparece com a carinha da marca, a mesma do botão do canto.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DOMPurify from 'dompurify'
import {
  Activity,
  ArrowUp,
  Bug,
  CalendarDays,
  Check,
  ChevronRight,
  CornerDownLeft,
  FileText,
  Milestone,
  Paintbrush,
  Plus,
  RotateCcw,
  Settings2,
  X,
  type LucideIcon,
} from 'lucide-vue-next'
import { useAssistant, type AssistantMessage } from '@/composables/useAssistant'
import { useAppMode } from '@/composables/useAppMode'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { hasSession } from '@/composables/useSession'
import { renderMarkdown } from '@/composables/useMarkdownRenderer'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { offMenuLabel, toolForPath } from '@/config/nav-catalog'
import { marketingSectionTitle } from '@/features/marketing/marketing-nav'
import { quarterTitle } from '@/features/tasks/task-years'
import type { EntityType, SearchHit } from '@/service/ai/ai-service'
import AssistantProposalCard from './AssistantProposalCard.vue'
import { buildAgentContext, classifyHref, suggestionsFor, type AssistantSuggestion } from './assistant-actions'

const route = useRoute()
const router = useRouter()
const app = useAppMode()
const workspace = useWorkspaceStore()
const phone = usePhoneViewport()
// O mês aberto pode ser de outro ano: procura em todos (spec tarefas-com-ano).
const { allQuarters: quarters, currentYear } = useNavQuarters()
const assistant = useAssistant()
const {
  isOpen,
  messages,
  pending,
  width,
  hasConversation,
  hasCompany,
  close,
  send,
  clear,
  retry,
  setWidth,
} = assistant

const QUESTION_MAX = 4000

const draft = ref('')
const inputRef = ref<HTMLTextAreaElement | null>(null)
const scrollRef = ref<HTMLElement | null>(null)

// ─── Dona da conversa: pessoa + empresa ativa (D8) ───────────────────────────
watch([() => workspace.activeCompanyId, hasSession], () => assistant.syncScope(), { immediate: true })
const offAfterEach = router.afterEach(() => assistant.syncScope())

// ─── Contexto da tela (D7) ───────────────────────────────────────────────────
/** O rótulo do caminho do topo (o mesmo catálogo do breadcrumb). */
function screenTitle(path: string): string {
  if (path === '/marketing' || path.startsWith('/marketing/')) {
    return `Marketing / ${marketingSectionTitle(path) ?? 'Painel'}`
  }
  if (path === '/financeiro' || path.startsWith('/financeiro/')) {
    const tool = toolForPath(path)
    return `Financeiro / ${tool && tool.to !== '/financeiro' ? (tool.crumb ?? tool.title) : 'Visão geral'}`
  }
  if (path.startsWith('/tasks/')) {
    const monthId = typeof route.params.month === 'string' ? route.params.month : ''
    const quarter = quarters.value.find((q) => q.months.some((m) => m.id === monthId))
    const month = quarter?.months.find((m) => m.id === monthId)
    return quarter && month ? `Tarefas / ${quarterTitle(quarter, currentYear.value)} / ${month.name}` : 'Tarefas'
  }
  if (path.startsWith('/relatorio/')) return 'Tarefas / Relatório'
  const off = offMenuLabel(path)
  if (off) return off
  const tool = toolForPath(path)
  if (!tool) return ''
  const label = tool.crumb ?? tool.title
  return path.startsWith('/notes/') ? `${label} / Editor` : label
}

const title = computed(() => screenTitle(route.path))
const context = computed(() =>
  buildAgentContext({
    path: route.path,
    params: route.params,
    query: route.query,
    mode: app.mode.value,
    title: title.value,
    activeCompanyId: workspace.activeCompanyId,
  }),
)
assistant.setContextProvider(() => context.value)

const hasTask = computed(() => !!context.value.taskId)
const suggestions = computed(() => suggestionsFor({ mode: app.mode.value, hasTask: hasTask.value }))
const taskSuggestions = computed(() => (hasTask.value ? suggestions.value.slice(0, 2) : []))

onBeforeUnmount(() => {
  offAfterEach()
  assistant.setContextProvider(null)
})

// ─── Fontes ──────────────────────────────────────────────────────────────────
const entityIcon: Record<EntityType, LucideIcon> = {
  ACTIVITY: Activity,
  ROADMAP_MONTH: Milestone,
  ROADMAP_ENTRY: Milestone,
  EVENT: CalendarDays,
  BOARD: Paintbrush,
  BUG_REPORT: Bug,
}

function iconFor(hit: SearchHit): LucideIcon {
  return entityIcon[hit.entityType] ?? FileText
}

function openSource(hit: SearchHit) {
  if (!hit.link) return
  void router.push(hit.link)
  if (phone.value) close()
}

// ─── Resposta em markdown com links decorados ────────────────────────────────
const decorated = new Map<string, string>()
const DECORATED_LIMIT = 80

/**
 * O HTML do `renderMarkdown` (já sanitizado) com os links marcados: externo
 * abre em aba nova com `rel="noopener noreferrer"`; interno ganha
 * `data-internal` e o clique vai pelo router. Passa de novo pelo DOMPurify, só
 * liberando o `target` (que ele tira por padrão). Memorizado: roda no template.
 */
function renderAnswer(md: string): string {
  const html = renderMarkdown(md)
  if (!html.includes('<a')) return html
  const hit = decorated.get(html)
  if (hit !== undefined) return hit
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    const kind = classifyHref(a.getAttribute('href'), window.location.origin)
    if (kind.type === 'external') {
      a.setAttribute('target', '_blank')
      a.setAttribute('rel', 'noopener noreferrer')
    } else if (kind.type === 'internal') {
      a.setAttribute('href', kind.path)
      a.setAttribute('data-internal', '')
    }
  }
  const out = DOMPurify.sanitize(doc.body.innerHTML, { ADD_ATTR: ['target'] })
  if (decorated.size >= DECORATED_LIMIT) {
    const oldest = decorated.keys().next().value
    if (oldest !== undefined) decorated.delete(oldest)
  }
  decorated.set(html, out)
  return out
}

/** Link interno da resposta (`/tasks/...`) abre pelo router, sem recarregar. */
function onAnswerClick(e: MouseEvent) {
  const target = e.target as Element | null
  const anchor = target?.closest?.('a')
  if (!anchor) return
  const kind = classifyHref(anchor.getAttribute('href'), window.location.origin)
  if (kind.type !== 'internal') return
  // Ctrl/⌘ ou botão do meio: a pessoa quer outra aba, o navegador resolve.
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  void router.push(kind.path)
  if (phone.value) close()
}

// ─── Composer ────────────────────────────────────────────────────────────────
const canSend = computed(() => hasCompany.value && !pending.value && !!draft.value.trim())

function submit() {
  const text = draft.value.trim()
  if (!text || pending.value || !hasCompany.value) return
  draft.value = ''
  void send(text.slice(0, QUESTION_MAX))
  nextTick(autosize)
}

function onSuggestion(s: AssistantSuggestion) {
  if (pending.value || !hasCompany.value) return
  if (s.fill) {
    draft.value = s.prompt
    nextTick(() => {
      const el = inputRef.value
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
      autosize()
    })
    return
  }
  void send(s.prompt)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    submit()
  }
}

/** Auto-grow do textarea (até 6 linhas). */
function autosize() {
  const el = inputRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight, 150)}px`
}

const nearLimit = computed(() => draft.value.length > QUESTION_MAX - 400)

function scrollToBottom() {
  nextTick(() => {
    const el = scrollRef.value
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  })
}

watch(
  () => messages.value.length,
  () => scrollToBottom(),
)
watch(
  () => messages.value[messages.value.length - 1]?.pending,
  () => scrollToBottom(),
)
// Cartão novo chegando no meio do run também desce a conversa.
watch(
  () => messages.value.reduce((n, m) => n + (m.proposals?.length ?? 0), 0),
  () => scrollToBottom(),
)

watch(isOpen, (open) => {
  if (open) {
    assistant.syncScope()
    nextTick(() => inputRef.value?.focus())
    scrollToBottom()
  }
})

function onPanelKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    close()
  }
}

// ─── Resize (arrasta a borda esquerda do painel) ──────────────────────────────
const resizing = ref(false)
function startResize(e: PointerEvent) {
  resizing.value = true
  const startX = e.clientX
  const startW = width.value
  const move = (ev: PointerEvent) => setWidth(startW + (startX - ev.clientX))
  const up = () => {
    resizing.value = false
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}
onBeforeUnmount(() => {
  resizing.value = false
})

const panelStyle = computed(() => ({ '--panel-w': `${width.value}px` }))

function isUser(m: AssistantMessage) {
  return m.role === 'user'
}
</script>

<template>
  <Teleport to="body">
    <!-- Scrim só no mobile (no desktop o painel coexiste com o conteúdo) -->
    <Transition name="assist-scrim">
      <div v-if="isOpen" class="assist-scrim" @click="close" />
    </Transition>

    <Transition name="assist-panel">
      <aside
        v-if="isOpen"
        class="assist glass-strong"
        :style="panelStyle"
        role="complementary"
        aria-label="Assistente do Nevo"
        @keydown="onPanelKeydown"
      >
        <div class="assist-resize" :class="{ active: resizing }" @pointerdown="startResize" />

        <header class="assist-head">
          <span class="assist-brand">
            <span class="assist-mark" aria-hidden="true">
              <img src="/brand/marca.svg" alt="" draggable="false" />
            </span>
            <span class="assist-titles">
              <strong class="assist-title">Assistente</strong>
              <span class="assist-sub" :title="title ? `Contexto enviado: ${title}` : undefined">
                {{ title ? `Nesta tela: ${title}` : 'Assistente do Nevo' }}
              </span>
            </span>
          </span>
          <div class="assist-head-actions">
            <button
              v-if="hasConversation"
              class="icon-btn"
              type="button"
              :disabled="pending"
              aria-label="Nova conversa"
              title="Nova conversa"
              @click="clear"
            >
              <Plus :size="16" />
            </button>
            <button class="icon-btn" type="button" aria-label="Fechar assistente" title="Fechar (Esc)" @click="close">
              <X :size="16" />
            </button>
          </div>
        </header>

        <div ref="scrollRef" class="assist-scroll">
          <!-- Sem empresa ativa: diz com honestidade e não envia nada -->
          <div v-if="!hasCompany" class="assist-empty" data-testid="assistant-no-company">
            <h2 class="assist-empty-title">Precisa de uma empresa</h2>
            <p class="assist-empty-desc">
              O assistente trabalha dentro de uma empresa: é dela que ele lê tarefas, pessoas e o resto. Esta aba
              ainda não tem uma empresa ativa. Escolha uma empresa no topo e volte aqui.
            </p>
          </div>

          <!-- Estado vazio -->
          <div v-else-if="!hasConversation" class="assist-empty">
            <h2 class="assist-empty-title">Como posso ajudar?</h2>
            <p class="assist-empty-desc">
              O assistente tira dúvidas do Nevo, cria e atualiza tarefas com a sua confirmação, encurta links e
              melhora textos.
            </p>
            <ul class="assist-suggestions" aria-label="Sugestões">
              <li v-for="s in suggestions" :key="s.label">
                <button class="suggestion" type="button" :disabled="pending" @click="onSuggestion(s)">
                  <span class="suggestion-text">{{ s.label }}</span>
                  <ChevronRight :size="14" class="suggestion-ic" aria-hidden="true" />
                </button>
              </li>
            </ul>
          </div>

          <!-- Conversa -->
          <ul v-else class="assist-thread">
            <li
              v-for="m in messages"
              :key="m.id"
              class="msg"
              :class="m.synthetic ? 'msg--note' : isUser(m) ? 'msg--user' : 'msg--ai'"
            >
              <div v-if="m.synthetic" class="note-line">
                <Check :size="13" class="note-line-ic" aria-hidden="true" />
                <span>{{ m.content }}</span>
              </div>

              <div v-else-if="isUser(m)" class="bubble bubble--user">{{ m.content }}</div>

              <div v-else class="ai-row">
                <span class="ai-avatar" aria-hidden="true">
                  <img src="/brand/marca.svg" alt="" draggable="false" />
                </span>
                <div class="ai-body">
                  <!-- erro -->
                  <div v-if="m.error" class="ai-error" role="alert">
                    <p>{{ m.error }}</p>
                    <button v-if="m.retryOf" class="retry" type="button" :disabled="pending" @click="retry(m)">
                      <RotateCcw :size="13" /> Tentar de novo
                    </button>
                  </div>

                  <template v-else>
                    <!-- progresso: enquanto pende e ainda não chegou texto -->
                    <div v-if="m.pending && !m.content" class="ai-progress" aria-live="polite">
                      <span v-if="m.toolLabel" class="tool-chip">
                        <Settings2 :size="12" class="tool-chip-ic" />
                        {{ m.toolLabel }}
                      </span>
                      <div v-else class="typing" aria-label="Gerando resposta">
                        <span /><span /><span />
                      </div>
                    </div>

                    <!-- resposta (renderiza incrementalmente enquanto streama) -->
                    <!-- eslint-disable-next-line vue/no-v-html -->
                    <div v-if="m.content" class="ai-md" @click="onAnswerClick" v-html="renderAnswer(String(m.content))" />
                  </template>

                  <!-- ações propostas: conferir e confirmar (nada grava antes) -->
                  <AssistantProposalCard
                    v-for="p in m.proposals ?? []"
                    :key="p.proposal.id"
                    :message-id="m.id"
                    :proposal-id="p.proposal.id"
                  />

                  <!-- fontes só quando o run termina -->
                  <div v-if="m.sources?.length && !m.pending && !m.error" class="sources">
                    <span class="sources-label">Fontes</span>
                    <div class="sources-list">
                      <button
                        v-for="src in m.sources"
                        :key="`${src.entityType}-${src.entityId}`"
                        class="source"
                        type="button"
                        :title="src.snippet"
                        @click="openSource(src)"
                      >
                        <component :is="iconFor(src)" :size="12" class="source-ic" />
                        <span class="source-title">{{ src.title }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </li>
          </ul>
        </div>

        <footer class="assist-foot">
          <!-- Tarefa aberta: os atalhos dela continuam à mão no meio da conversa -->
          <div v-if="hasConversation && hasCompany && taskSuggestions.length" class="quick-row">
            <button
              v-for="s in taskSuggestions"
              :key="s.label"
              class="quick"
              type="button"
              :disabled="pending"
              @click="onSuggestion(s)"
            >
              {{ s.label }}
            </button>
          </div>
          <form class="composer" :class="{ disabled: pending || !hasCompany }" @submit.prevent="submit">
            <textarea
              ref="inputRef"
              v-model="draft"
              class="composer-input"
              rows="1"
              :maxlength="QUESTION_MAX"
              aria-label="Mensagem para o assistente"
              :placeholder="
                !hasCompany ? 'Escolha uma empresa para conversar' : pending ? 'Pensando…' : 'Pergunte ou peça uma ação…'
              "
              :disabled="pending || !hasCompany"
              @input="autosize"
              @keydown="onKeydown"
            />
            <button class="send" type="submit" :disabled="!canSend" aria-label="Enviar">
              <ArrowUp :size="16" />
            </button>
          </form>
          <p class="composer-hint">
            <template v-if="nearLimit">{{ draft.length }} de {{ QUESTION_MAX }} caracteres</template>
            <span v-else class="composer-keys">
              <CornerDownLeft :size="11" /> enviar
              <span class="dot">·</span>
              <kbd>Shift</kbd>+<kbd>Enter</kbd> quebra linha
            </span>
          </p>
        </footer>
      </aside>
    </Transition>
  </Teleport>
</template>

<style scoped>
.assist {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 9998;
  width: min(var(--panel-w, 420px), 100vw);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-left: 1px solid var(--border-strong);
  box-shadow: var(--shadow-overlay);
}

.assist-resize {
  position: absolute;
  left: -3px;
  top: 0;
  bottom: 0;
  width: 6px;
  cursor: ew-resize;
  z-index: 2;
}
.assist-resize::after {
  content: '';
  position: absolute;
  left: 2px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: transparent;
  transition: background var(--motion-fast) var(--motion-ease);
}
.assist-resize:hover::after,
.assist-resize.active::after {
  background: var(--accent);
}

/* Cabeçalho */
.assist-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 10px 10px 14px;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
}
.assist-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
/* A carinha da marca num disco creme, como o botão do canto (sem brilho). */
.assist-mark,
.ai-avatar {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  overflow: hidden;
  border-radius: 50%;
  background: var(--brand-body, var(--surface-2));
  box-shadow: 0 0 0 1px var(--border);
}
.assist-mark {
  width: 28px;
  height: 28px;
}
.assist-mark img,
.ai-avatar img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  transform: scale(1.12);
}
.assist-titles {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
  min-width: 0;
}
.assist-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}
.assist-sub {
  font-size: 12px;
  color: var(--text-3);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.assist-head-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.icon-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  border: none;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}
.icon-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}
.icon-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.icon-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

/* Área de rolagem */
.assist-scroll {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 14px;
  padding-bottom: calc(14px + var(--keyboard-inset, 0px));
}

/* Vazio */
.assist-empty {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 4px;
}
.assist-empty-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}
.assist-empty-desc {
  margin: 0 0 6px;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--text-2);
}
.assist-suggestions {
  list-style: none;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-md, 8px);
  overflow: hidden;
}
.assist-suggestions li + li {
  border-top: 1px solid var(--border);
}
.suggestion {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 38px;
  padding: 8px 10px 8px 12px;
  border: none;
  background: var(--surface);
  color: var(--text);
  font-size: 12.5px;
  font-weight: 500;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--motion-fast) var(--motion-ease);
}
.suggestion:hover:not(:disabled) {
  background: var(--accent-soft, var(--surface-2));
}
.suggestion:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.suggestion:disabled {
  opacity: 0.6;
  cursor: progress;
}
.suggestion-text {
  flex: 1;
  min-width: 0;
}
.suggestion-ic {
  color: var(--text-4);
  flex-shrink: 0;
}

/* Conversa */
.assist-thread {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.msg {
  display: flex;
}
.msg--user {
  justify-content: flex-end;
}
.bubble--user {
  max-width: 88%;
  padding: 8px 12px;
  border-radius: var(--radius-md, 8px);
  background: var(--accent-soft, var(--surface-2));
  border: 1px solid color-mix(in srgb, var(--accent) 22%, transparent);
  color: var(--text);
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}
.note-line {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  width: 100%;
  padding: 0 2px 0 32px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-3);
}
.note-line-ic {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--success);
}
.ai-row {
  display: flex;
  gap: 9px;
  width: 100%;
  min-width: 0;
}
.ai-avatar {
  width: 23px;
  height: 23px;
  margin-top: 1px;
}
.ai-body {
  min-width: 0;
  flex: 1;
  font-size: 13px;
  color: var(--text);
}

/* Markdown */
.ai-md :deep(p) {
  margin: 0 0 8px;
  line-height: 1.6;
}
.ai-md :deep(p:last-child) {
  margin-bottom: 0;
}
.ai-md :deep(ul) {
  margin: 4px 0 8px;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ai-md :deep(li) {
  line-height: 1.5;
}
.ai-md :deep(strong) {
  font-weight: 700;
}
.ai-md :deep(code) {
  font-family: var(--font-mono);
  font-size: 11.5px;
  background: var(--surface-3);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 5px;
}
.ai-md :deep(a) {
  color: var(--accent-ink, var(--accent));
  text-decoration: underline;
  text-underline-offset: 2px;
}
.ai-md :deep(a:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
  border-radius: 2px;
}
.ai-md :deep(h1),
.ai-md :deep(h2),
.ai-md :deep(h3) {
  font-weight: 700;
  color: var(--text);
  line-height: 1.3;
  margin: 14px 0 6px;
}
.ai-md :deep(h1) {
  font-size: 15px;
}
.ai-md :deep(h2) {
  font-size: 14px;
}
.ai-md :deep(h3) {
  font-size: 13px;
}
.ai-md :deep(h1:first-child),
.ai-md :deep(h2:first-child),
.ai-md :deep(h3:first-child) {
  margin-top: 0;
}
.ai-md :deep(ol) {
  margin: 4px 0 8px;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.ai-md :deep(blockquote) {
  margin: 8px 0;
  padding: 4px 12px;
  border-left: 3px solid var(--border-strong);
  background: var(--surface-2);
  color: var(--text-2);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}
.ai-md :deep(blockquote p:last-child) {
  margin-bottom: 0;
}
.ai-md :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: 8px 0;
  font-size: 12px;
  display: block;
  overflow-x: auto;
}
.ai-md :deep(th),
.ai-md :deep(td) {
  border: 1px solid var(--border);
  padding: 6px 9px;
  text-align: left;
  vertical-align: top;
}
.ai-md :deep(th) {
  background: var(--surface-2);
  font-weight: 700;
  color: var(--text);
}
.ai-md :deep(pre) {
  margin: 8px 0;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  overflow-x: auto;
}
.ai-md :deep(pre code) {
  display: block;
  padding: 0;
  border: none;
  background: transparent;
  font-family: var(--font-mono);
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--text);
}
/* Tokens do hljs: cores neutras dos tokens do design system */
.ai-md :deep(.hljs-comment),
.ai-md :deep(.hljs-quote) {
  color: var(--text-4);
  font-style: italic;
}
.ai-md :deep(.hljs-keyword),
.ai-md :deep(.hljs-selector-tag),
.ai-md :deep(.hljs-built_in),
.ai-md :deep(.hljs-literal) {
  color: var(--accent-ink, var(--accent));
}
.ai-md :deep(.hljs-string),
.ai-md :deep(.hljs-regexp),
.ai-md :deep(.hljs-attr) {
  color: var(--success);
}
.ai-md :deep(.hljs-number),
.ai-md :deep(.hljs-symbol),
.ai-md :deep(.hljs-meta) {
  color: var(--warn);
}
.ai-md :deep(.hljs-title),
.ai-md :deep(.hljs-title.function_),
.ai-md :deep(.hljs-section),
.ai-md :deep(.hljs-name),
.ai-md :deep(.hljs-type),
.ai-md :deep(.hljs-class .hljs-title) {
  color: var(--info);
}
.ai-md :deep(.hljs-emphasis) {
  font-style: italic;
}
.ai-md :deep(.hljs-strong) {
  font-weight: 700;
}

/* Progresso (chip de ferramenta) */
.ai-progress {
  display: flex;
  align-items: center;
  min-height: 22px;
}
.tool-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  border-radius: var(--radius-xs, 4px);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 500;
}
.tool-chip-ic {
  color: var(--accent-ink, var(--accent));
  animation: tool-spin 2s linear infinite;
}
@keyframes tool-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Digitando */
.typing {
  display: inline-flex;
  gap: 4px;
  padding: 6px 2px;
}
.typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--text-4);
  animation: blink 1.3s ease infinite;
}
.typing span:nth-child(2) {
  animation-delay: 0.18s;
}
.typing span:nth-child(3) {
  animation-delay: 0.36s;
}
@keyframes blink {
  0%,
  60%,
  100% {
    opacity: 0.25;
  }
  30% {
    opacity: 1;
  }
}

/* Erro */
.ai-error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 11px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--err) 7%, transparent);
  border: 1px solid color-mix(in srgb, var(--err) 24%, transparent);
}
.ai-error p {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-2);
}
.retry {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  font-family: inherit;
  cursor: pointer;
}
.retry:hover:not(:disabled) {
  background: var(--surface-2);
}
.retry:disabled {
  opacity: 0.6;
  cursor: progress;
}

/* Fontes */
.sources {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}
.sources-label {
  display: block;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  margin-bottom: 6px;
}
.sources-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}
.source {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 3px 8px;
  border-radius: var(--radius-xs, 4px);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 500;
  font-family: inherit;
  cursor: pointer;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}
.source:hover {
  border-color: var(--border-strong);
  color: var(--text);
}
.source:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.source-ic {
  color: var(--text-3);
  flex-shrink: 0;
}
.source-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 200px;
}

/* Rodapé / composer */
.assist-foot {
  flex-shrink: 0;
  padding: 10px 12px 12px;
  padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--border);
  background: var(--surface);
}
.quick-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}
.quick {
  padding: 4px 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs, 4px);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}
.quick:hover:not(:disabled) {
  border-color: var(--border-strong);
  color: var(--text);
}
.quick:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.quick:disabled {
  opacity: 0.6;
  cursor: progress;
}
.composer {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding: 6px 6px 6px 10px;
  border-radius: var(--radius-md, 8px);
  border: 1px solid var(--border-strong);
  background: var(--surface);
  transition: border-color var(--motion-fast) var(--motion-ease);
}
.composer:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.composer.disabled {
  opacity: 0.7;
}
.composer-input {
  flex: 1;
  resize: none;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
  line-height: 1.5;
  max-height: 150px;
  padding: 4px 0;
  caret-color: var(--accent);
}
.composer-input::placeholder {
  color: var(--text-4);
}
.send {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  border: none;
  background: var(--accent);
  color: var(--accent-fg);
  cursor: pointer;
  transition: opacity var(--motion-fast) var(--motion-ease);
}
.send:disabled {
  background: var(--surface-3);
  color: var(--text-4);
  cursor: not-allowed;
}
.send:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.composer-hint {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 6px 2px 0;
  font-size: 11px;
  color: var(--text-4);
}
.composer-hint .dot {
  opacity: 0.6;
}
.composer-keys {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
/* Tela de toque não tem Shift nem Enter de teclado: a dica só atrapalha. */
@media (hover: none) and (pointer: coarse) {
  .composer-keys {
    display: none;
  }
}
.composer-hint kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 3px;
  padding: 0 4px;
}

/* Scrim (mobile) */
.assist-scrim {
  position: fixed;
  inset: 0;
  z-index: 9997;
  background: var(--scrim);
  display: none;
}

/* Transições */
.assist-panel-enter-active {
  transition: transform var(--motion) var(--motion-ease);
}
.assist-panel-leave-active {
  transition: transform var(--motion-fast) var(--motion-ease);
}
.assist-panel-enter-from,
.assist-panel-leave-to {
  transform: translateX(100%);
}
.assist-scrim-enter-active,
.assist-scrim-leave-active {
  transition: opacity var(--motion) var(--motion-ease);
}
.assist-scrim-enter-from,
.assist-scrim-leave-to {
  opacity: 0;
}

@media (max-width: 640px) {
  .assist {
    width: 100vw;
    border-left: none;
  }
  .assist-resize {
    display: none;
  }
  .assist-scrim {
    display: block;
  }
  .composer-input {
    font-size: 16px;
  }
  .icon-btn,
  .send {
    width: 40px;
    height: 40px;
  }
  .suggestion {
    min-height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .assist-panel-enter-active,
  .assist-panel-leave-active,
  .assist-scrim-enter-active,
  .assist-scrim-leave-active {
    transition: none;
  }
  .typing span {
    animation: none;
  }
  .tool-chip-ic {
    animation: none;
  }
}
</style>
