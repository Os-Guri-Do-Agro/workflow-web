import { computed, ref, watch } from 'vue'
import aiService, { type AssistantScreenContext } from '@/service/ai/ai-service'
import collaborationService from '@/service/collaboration/collaboration-service'
import realtimeService from '@/service/realtime/realtime-service'
import { getApiErrorMessage } from '@/service/api'
import { getUserToken } from '@/utils/authContent'
import {
  buildHistory,
  conversationKey,
  newEntry,
  restoreConversation,
  serializeConversation,
  type AssistantMessage,
  type ProposalEntry,
} from '@/components/assistant/assistant-actions'

/**
 * Estado global (singleton de módulo) do Assistente de IA.
 *
 * Vive fora de qualquer componente para que a Command Palette, o atalho global,
 * o launcher flutuante e o próprio painel compartilhem a MESMA conversa e o
 * mesmo estado de abertura. Padrão alinhado a `useUiPreferences` (composable
 * com refs em escopo de módulo); ver src/CLAUDE.md.
 *
 * Spec central/16 (assistente da plataforma):
 * - D5/D6: as propostas do agente (`assistant:proposal`) ficam presas à bolha do
 *   run; confirmar no cartão grava pela rota da tela e acrescenta um turno
 *   sintético ("Ação confirmada: ...") para o histórico do próximo envio.
 * - D7: cada pergunta leva o `context` da tela (o painel registra quem monta).
 * - D8: a conversa é por pessoa e por empresa ativa, no `localStorage` (últimas
 *   40 mensagens, com os cartões e o estado deles). Pendente no reload volta
 *   como "interrompida".
 * - D12: sem empresa ativa nada é enviado (o copiloto exige `x-company-id`).
 */

export type AssistantRole = 'user' | 'assistant'
export type { AssistantMessage, ProposalEntry }

const WIDTH_KEY = 'assistant.width'
const MIN_WIDTH = 360
const MAX_WIDTH = 680
const DEFAULT_WIDTH = 420

function clampWidth(v: number): number {
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(v)))
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | null): boolean {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

function loadWidth(): number {
  const raw = Number(readStorage(WIDTH_KEY))
  return raw ? clampWidth(raw) : DEFAULT_WIDTH
}

let seq = 0
function nextId(): string {
  seq += 1
  return `m${Date.now()}_${seq}`
}

// ─── Estado de módulo (compartilhado) ────────────────────────────────────────
const isOpen = ref(false)
const messages = ref<AssistantMessage[]>([])
const pending = ref(false)
const width = ref(loadWidth())

/** Dona da conversa na tela: pessoa logada + empresa ativa. */
const scope = ref<{ userId: string | null; companyId: string | null }>({ userId: null, companyId: null })

const hasConversation = computed(() => messages.value.length > 0)
const hasCompany = computed(() => !!scope.value.companyId)

/** Quem sabe a tela atual (o painel, que tem a rota e o modo). */
let contextProvider: (() => AssistantScreenContext | undefined) | null = null

function setContextProvider(fn: (() => AssistantScreenContext | undefined) | null) {
  contextProvider = fn
}

function currentContext(): AssistantScreenContext | undefined {
  try {
    return contextProvider?.() ?? undefined
  } catch {
    return undefined
  }
}

// ─── Conversa por pessoa e empresa (D8) ──────────────────────────────────────

function storageKeyOf(s: { userId: string | null; companyId: string | null }): string | null {
  return s.userId && s.companyId ? conversationKey(s.userId, s.companyId) : null
}

function persistNow() {
  const key = storageKeyOf(scope.value)
  if (!key) return
  if (!messages.value.length) {
    writeStorage(key, null)
    return
  }
  // Cota cheia: tenta com a metade mais nova antes de desistir.
  if (!writeStorage(key, serializeConversation(messages.value))) {
    writeStorage(key, serializeConversation(messages.value.slice(-20)))
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null
function schedulePersist() {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    persistTimer = null
    persistNow()
  }, 400)
}

function flushPersist() {
  if (!persistTimer) return
  clearTimeout(persistTimer)
  persistTimer = null
  persistNow()
}

// Cada delta do stream mexe no conteúdo: o `debounce` junta tudo numa escrita.
watch(messages, schedulePersist, { deep: true })
if (typeof window !== 'undefined') window.addEventListener('pagehide', flushPersist)

function readScope(): { userId: string | null; companyId: string | null } {
  const userId = (getUserToken()?.sub as string | undefined) ?? null
  const companyId = userId ? readStorage('activeCompany') : null
  return { userId, companyId: companyId || null }
}

/**
 * Troca de pessoa ou de empresa: grava a conversa de antes e carrega a da
 * dupla nova. O run que estava no ar continua no servidor, mas os eventos dele
 * não acham mais a bolha (e a conversa de antes volta como "interrompida").
 */
function bindScope(next: { userId: string | null; companyId: string | null }) {
  const current = scope.value
  if (current.userId === next.userId && current.companyId === next.companyId) return
  flushPersist()
  for (const timer of runTimers.values()) clearTimeout(timer)
  runTimers.clear()
  pending.value = false
  scope.value = { ...next }
  const key = storageKeyOf(next)
  messages.value = key ? restoreConversation(readStorage(key)) : []
}

/** Relê a pessoa e a empresa ativa (sessão, troca de empresa, antes de enviar). */
function syncScope() {
  bindScope(readScope())
}

// ─── Streaming do agente via socket ──────────────────────────────────────────
/** Silêncio máximo de um run (cada evento do socket reinicia a conta). */
const RUN_IDLE_TIMEOUT = 90_000
const runTimers = new Map<string, ReturnType<typeof setTimeout>>()
let realtimeReady = false

function msgByRun(runId: string) {
  return messages.value.find((m) => m.runId === runId)
}

/** Encerra um run: limpa timeout e libera o pending global. */
function finishRun(runId: string) {
  const t = runTimers.get(runId)
  if (t) {
    clearTimeout(t)
    runTimers.delete(runId)
  }
  pending.value = false
}

/** Arma (ou rearma) o relógio de silêncio do run: "carregando" nunca é eterno. */
function armRunTimer(runId: string) {
  const old = runTimers.get(runId)
  if (old) clearTimeout(old)
  runTimers.set(
    runId,
    setTimeout(() => {
      const m = msgByRun(runId)
      if (m?.pending) {
        m.error = 'A resposta demorou demais. Tente de novo.'
        m.pending = false
        m.toolLabel = undefined
      }
      finishRun(runId)
    }, RUN_IDLE_TIMEOUT),
  )
}

/** Bolha do run ainda esperando (evento atrasado de run morto é ignorado). */
function liveMsg(runId: string) {
  const m = msgByRun(runId)
  return m?.pending ? m : undefined
}

/** Assina os eventos assistant:* uma única vez (reusa o socket singleton). */
function ensureRealtime() {
  if (realtimeReady) return
  const off = realtimeService.connect({
    assistantDelta: ({ runId, text }) => {
      const m = liveMsg(runId)
      if (!m) return
      m.content += text
      m.toolLabel = undefined // já começou a responder
      armRunTimer(runId)
    },
    assistantTool: ({ runId, label }) => {
      const m = liveMsg(runId)
      if (!m) return
      m.toolLabel = label
      armRunTimer(runId)
    },
    assistantProposal: ({ runId, proposal }) => {
      const m = liveMsg(runId)
      if (!m || !proposal?.id) return
      const list = m.proposals ?? (m.proposals = [])
      if (list.some((p) => p.proposal.id === proposal.id)) return
      list.push(newEntry(proposal))
      armRunTimer(runId)
    },
    assistantDone: ({ runId, sources }) => {
      const m = liveMsg(runId)
      if (m) {
        m.sources = sources
        m.pending = false
        m.toolLabel = undefined
      }
      finishRun(runId)
    },
    assistantError: ({ runId, message }) => {
      const m = liveMsg(runId)
      if (m) {
        m.error = message
        m.content = ''
        m.pending = false
        m.toolLabel = undefined
      }
      finishRun(runId)
    },
  })
  // Sem token não há socket: tenta de novo no próximo envio.
  realtimeReady = !!off
}

function setWidth(v: number) {
  width.value = clampWidth(v)
  writeStorage(WIDTH_KEY, String(width.value))
}

function open() {
  isOpen.value = true
}
function close() {
  isOpen.value = false
}
function toggle() {
  isOpen.value = !isOpen.value
}

/** "Nova conversa": limpa a tela e o que estava gravado desta pessoa e empresa. */
function clear() {
  if (pending.value) return
  messages.value = []
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = null
  persistNow()
}

/**
 * Pergunta ao copiloto AGENTE (copilot/agent). O POST só dispara o run e retorna
 * { runId }; a resposta real (deltas, ferramentas, propostas, fontes) chega via
 * socket.
 */
async function send(text: string) {
  const question = text.trim()
  if (!question || pending.value) return

  if (question === '__digest__') {
    await runDigest()
    return
  }

  syncScope()
  // Sem empresa ativa o copiloto recusa (x-company-id): o painel explica.
  if (!scope.value.companyId) return

  ensureRealtime()

  // Histórico: turnos terminados (com os sintéticos de "Ação confirmada").
  const history = buildHistory(messages.value)
  const context = currentContext()

  const runId = `run_${Date.now()}_${(seq += 1)}`
  const userMsg: AssistantMessage = { id: nextId(), role: 'user', content: question }
  const aiMsg: AssistantMessage = {
    id: nextId(),
    role: 'assistant',
    content: '',
    pending: true,
    runId,
    retryOf: question,
  }
  messages.value.push(userMsg, aiMsg)
  pending.value = true
  armRunTimer(runId)

  try {
    await aiService.askAgent(question, runId, history, context)
    // Sucesso do POST NÃO finaliza o run: aguardamos assistant:done/error via socket.
  } catch (err) {
    const m = msgByRun(runId)
    if (m) {
      m.error = getApiErrorMessage(err, 'Não consegui iniciar a resposta agora.')
      m.content = ''
      m.pending = false
    }
    finishRun(runId)
  }
}

/** Digest IA da timeline da empresa (copilot/digest). */
async function runDigest() {
  if (pending.value) return
  syncScope()
  if (!scope.value.companyId) return
  const userMsg: AssistantMessage = { id: nextId(), role: 'user', content: 'Resumo da semana' }
  const aiMsg: AssistantMessage = { id: nextId(), role: 'assistant', content: '', pending: true }
  messages.value.push(userMsg, aiMsg)
  pending.value = true
  // A bolha reativa (a do array), para a escrita depois do await aparecer na tela.
  const live = () => messages.value.find((m) => m.id === aiMsg.id)

  try {
    const res = await collaborationService.digest(7)
    const m = live()
    if (m) m.content = res.summary || (res.events === 0 ? 'Sem atividade relevante nos últimos 7 dias.' : 'Resumo indisponível.')
  } catch (err) {
    const m = live()
    if (m) {
      m.error = getApiErrorMessage(err, 'Não consegui gerar o resumo agora.')
      m.retryOf = '__digest__'
      m.content = ''
    }
  } finally {
    const m = live()
    if (m) m.pending = false
    pending.value = false
  }
}

/** Reenvia a última pergunta que falhou (remove a bolha de erro e refaz). */
async function retry(msg: AssistantMessage) {
  if (!msg.retryOf || pending.value) return
  const idx = messages.value.findIndex((m) => m.id === msg.id)
  if (idx >= 0) {
    // remove a bolha de erro da IA e a pergunta do usuário que a antecede
    const removeFrom = idx > 0 && messages.value[idx - 1]?.role === 'user' ? idx - 1 : idx
    messages.value.splice(removeFrom)
  }
  await send(msg.retryOf)
}

/** Abre o painel e já dispara uma pergunta (usado pela Command Palette). */
function ask(prompt: string) {
  open()
  void send(prompt)
}

// ─── Cartões de proposta (D6) ────────────────────────────────────────────────

/** O cartão reativo (o do array), para o `v-model` dos campos editar direto. */
function findProposal(messageId: string, proposalId: string): ProposalEntry | undefined {
  const m = messages.value.find((x) => x.id === messageId)
  return m?.proposals?.find((p) => p.proposal.id === proposalId)
}

function updateProposal(messageId: string, proposalId: string, patch: Partial<ProposalEntry>) {
  const entry = findProposal(messageId, proposalId)
  if (!entry) return
  Object.assign(entry, patch)
  if (patch.status && patch.status !== 'error') delete entry.error
}

/** Turno sintético do assistente: entra no histórico do próximo envio. */
function addConfirmation(text: string) {
  messages.value.push({ id: nextId(), role: 'assistant', content: text, synthetic: true })
}

export function useAssistant() {
  return {
    // state
    isOpen,
    messages,
    pending,
    width,
    hasConversation,
    hasCompany,
    scope,
    // bounds
    MIN_WIDTH,
    MAX_WIDTH,
    // actions
    open,
    close,
    toggle,
    clear,
    send,
    ask,
    runDigest,
    retry,
    setWidth,
    syncScope,
    setContextProvider,
    findProposal,
    updateProposal,
    addConfirmation,
  }
}
