<script setup lang="ts">
/**
 * Comentários de uma entidade (tarefa, board, bug report, mês do roadmap).
 * Spec: docs/specs/2026/q4/q4-3/central/10-comentarios.md (sobre a 08, que
 * trouxe o "@" no texto e as reações só usadas).
 *
 * Como uma conversa de Slack/Linear, densa:
 * - **Conversa em ordem** (mais antigo em cima) e o campo NO FIM, como em todo
 *   chat; sem rolagem dentro da rolagem (a lista não tem altura máxima: o
 *   painel da tarefa é quem rola). Conversa longa mostra as 12 últimas e
 *   "Mostrar N anteriores".
 * - **Responder** (um nível): as respostas ficam embaixo do comentário, com
 *   "N respostas" para recolher; acima de 3, nascem recolhidas, a não ser que
 *   tenha novidade lá dentro.
 * - **Novos desde a última visita:** "N novos" no topo (leva ao primeiro), a
 *   linha "Novos" antes do primeiro comentário novo e o rótulo "novo". Abrir
 *   marca como lido (`POST /comments/read`); o board conta pelo
 *   `useCommentUnread`.
 * - **Link do aviso** (`?comment=<id>`): rola até o comentário e destaca.
 * - **Otimista** (X2) e **Desfazer** ao apagar (X3), pelo `useComments`.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useRoute, useRouter } from 'vue-router'
import { toast as sonner } from 'vue-sonner'
import { ChevronDown, ChevronUp, MessageSquare } from 'lucide-vue-next'
import { currentCommentUser, useComments } from '@/composables/useComments'
import type { CommentEntityType } from '@/service/collaboration/collaboration-service'
import { useToast } from '@/composables/useToast'
import { undoToast } from '@/composables/ux/undo-toast'
import { useDelayedFlag } from '@/composables/ux/useDelayedFlag'
import companiesServices from '@/service/companies/companies-services'
import { getApiErrorMessage } from '@/service/api'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import FileViewer, { type ViewerFile } from '@/components/ui/FileViewer.vue'
import CommentItemView from './CommentItem.vue'
import CommentComposer, { type ComposerPayload } from './CommentComposer.vue'
import { quoteFor } from './comment-markdown'
import { clearDraft, draftKey, loadDraft, purgeOldDrafts } from './comment-drafts'
import {
  buildThreads,
  dividerBefore,
  firstUnread,
  isUnread,
  unreadCount,
  type CommentItem,
  type Thread,
} from './comment-thread'
import type { MentionCandidate } from './comment-mentions'

const props = defineProps<{
  entityType: CommentEntityType
  entityId: string
  /** Empresa da entidade quando a tela mistura empresas (o /board agregado). */
  companyId?: string | null
  title?: string
  compact?: boolean
}>()

const { error: showError, success: showSuccess, info: showInfo } = useToast()
const route = useRoute()
const router = useRouter()
const me = currentCommentUser()
const meId = me?.id ?? null

const {
  comments,
  loading,
  fetching,
  error,
  lastIncoming,
  create,
  retry,
  discard,
  update,
  remove,
  restore,
  toggleReaction,
  markRead,
} = useComments(
  () => props.entityType,
  () => props.entityId,
  () => props.companyId,
)
const showSkeleton = useDelayedFlag(loading)

// ─── Pessoas da empresa da entidade (mesma chave do painel da tarefa) ───────
const workspace = useWorkspaceStore()
const memberCompany = computed(
  () => props.companyId ?? workspace.activeCompanyId ?? safeActiveCompany(),
)
type MemberRow = { id?: string; name?: string; email?: string; user?: { id: string; name: string; email?: string } }
const membersQuery = useQuery({
  queryKey: computed(() => ['company-members', memberCompany.value]),
  queryFn: async (): Promise<MemberRow[]> => {
    // O endpoint responde ora com array, ora com `{ data: [...] }`.
    const raw: unknown = await companiesServices.getCompanyMembers(memberCompany.value!)
    if (Array.isArray(raw)) return raw as MemberRow[]
    return ((raw as { data?: MemberRow[] } | null)?.data ?? []) as MemberRow[]
  },
  enabled: computed(() => !!memberCompany.value),
  staleTime: 60_000,
})
const people = computed<Array<MentionCandidate & { email: string | null }>>(() =>
  (membersQuery.data.value ?? [])
    .map((m) => ({
      id: (m.user?.id ?? m.id ?? '') as string,
      name: (m.user?.name ?? m.name ?? '') as string,
      email: (m.user?.email ?? m.email ?? null) as string | null,
    }))
    .filter((p) => p.id && p.name),
)

// ─── Relógio da hora relativa ("há 5 min") ─────────────────────────────────
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | null = null

// ─── Conversas ─────────────────────────────────────────────────────────────
const threads = computed(() => buildThreads(comments.value))
const visibleCount = computed(() => comments.value.filter((c) => !c.deletedAt).length)

/** De onde vale o "novo" nesta visita (fica parado enquanto o painel está aberto). */
const newSince = ref<string | null>(null)
const divider = computed(() => dividerBefore(threads.value, meId, newSince.value))
const unreadTotal = computed(() => unreadCount(comments.value, meId, newSince.value))
const unread = (c: CommentItem) => isUnread(c, meId, newSince.value)

/** Recolhido/aberto por conversa (o que a pessoa escolheu vale até fechar o painel). */
const expanded = reactive(new Map<string, boolean>())
const REPLIES_OPEN_UPTO = 3
function isOpen(t: Thread): boolean {
  const chosen = expanded.get(t.root.id)
  if (chosen !== undefined) return chosen
  if (t.replies.length <= REPLIES_OPEN_UPTO) return true
  return t.replies.some((r) => unread(r) || r.id === targetId.value || r.status || r.authorId === meId)
}
function toggleThread(t: Thread) {
  expanded.set(t.root.id, !isOpen(t))
}
function repliers(t: Thread) {
  const seen = new Map<string, string>()
  for (const r of t.replies) {
    const id = r.authorId ?? r.author?.id
    if (id && !seen.has(id)) seen.set(id, r.author?.name || 'Colaborador')
  }
  return [...seen.entries()].slice(0, 3).map(([id, name]) => ({ id, name }))
}

/** Conversa longa: as últimas 12 e "Mostrar anteriores". */
const PAGE = 12
const shown = ref(PAGE)
const hiddenCount = computed(() => Math.max(0, threads.value.length - shown.value))
const visibleThreads = computed(() => threads.value.slice(hiddenCount.value))
function showOlder() {
  shown.value = threads.value.length
}
/** Garante que a conversa de um comentário está na tela (e aberta). */
function reveal(id: string) {
  const index = threads.value.findIndex((t) => t.root.id === id || t.replies.some((r) => r.id === id))
  if (index < 0) return false
  const fromEnd = threads.value.length - index
  if (fromEnd > shown.value) shown.value = fromEnd
  const t = threads.value[index]!
  if (t.root.id !== id) expanded.set(t.root.id, true)
  return true
}

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

async function scrollTo(id: string, block: ScrollLogicalPosition = 'center') {
  if (!reveal(id)) return
  await nextTick()
  document
    .getElementById(`comment-${id}`)
    ?.scrollIntoView({ block, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

function goToFirstUnread() {
  const id = firstUnread(threads.value, meId, newSince.value)
  if (id) void scrollTo(id)
}

// ─── Lido ──────────────────────────────────────────────────────────────────
let readTimer: ReturnType<typeof setTimeout> | null = null
let readEntity: string | null = null

async function openRead() {
  const entity = `${props.entityType}:${props.entityId}`
  readEntity = entity
  const res = await markRead()
  // Trocou de tarefa (J/K) no meio: a resposta é da anterior.
  if (readEntity !== entity) return
  newSince.value = res.available ? res.newSince : null
}

/** Chegou comentário com o painel aberto e a aba visível: já está lido. */
function readSoon() {
  if (readTimer) clearTimeout(readTimer)
  readTimer = setTimeout(() => {
    if (document.visibilityState === 'visible') void markRead()
  }, 1500)
}

function onVisibility() {
  if (document.visibilityState === 'visible') readSoon()
}

watch(lastIncoming, (v) => {
  if (v) readSoon()
})

watch(
  () => [props.entityType, props.entityId] as const,
  () => {
    newSince.value = null
    expanded.clear()
    shown.value = PAGE
    replyingTo.value = null
    void openRead()
  },
)

// ─── Link do aviso: `?comment=<id>` ────────────────────────────────────────
const targetId = ref<string | null>(null)
let targetTimer: ReturnType<typeof setTimeout> | null = null

function dropCommentQuery() {
  if (route.query.comment === undefined) return
  const query = { ...route.query }
  delete query.comment
  void router.replace({ query })
}

let handling: string | null = null

async function handleDeepLink() {
  const id = typeof route.query.comment === 'string' ? route.query.comment : null
  if (!id || loading.value || handling === id) return
  if (!comments.value.length && error.value) return
  if (!reveal(id)) {
    // O cache pode ser de antes do comentário: espera a busca por trás.
    if (fetching.value) return
    showInfo('Esse comentário foi apagado.')
    dropCommentQuery()
    return
  }
  targetId.value = id
  handling = id
  // Deixa o painel da tarefa terminar de entrar antes de rolar.
  await new Promise((r) => setTimeout(r, 250))
  await scrollTo(id)
  dropCommentQuery()
  handling = null
  if (targetTimer) clearTimeout(targetTimer)
  targetTimer = setTimeout(() => (targetId.value = null), 2400)
}

watch([() => route.query.comment, loading, fetching], () => void handleDeepLink())

onMounted(() => {
  purgeOldDrafts()
  void openRead()
  void handleDeepLink()
  clock = setInterval(() => (now.value = new Date()), 60_000)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  if (clock) clearInterval(clock)
  if (readTimer) clearTimeout(readTimer)
  if (targetTimer) clearTimeout(targetTimer)
  document.removeEventListener('visibilitychange', onVisibility)
})

// ─── Escrever ──────────────────────────────────────────────────────────────
const composerRef = ref<InstanceType<typeof CommentComposer> | null>(null)
const replyRefs = new Map<string, InstanceType<typeof CommentComposer>>()
const replyingTo = ref<string | null>(null)

const scopeCompany = computed(() => props.companyId ?? workspace.activeCompanyId ?? safeActiveCompany())
const attachTo = computed(() =>
  props.entityType === 'ACTIVITY' ? { activityId: props.entityId, companyId: props.companyId ?? null } : null,
)
const mainDraftKey = computed(() =>
  draftKey({ userId: meId, companyId: scopeCompany.value, entityType: props.entityType, entityId: props.entityId }),
)
function replyDraftKey(rootId: string) {
  return draftKey({
    userId: meId,
    companyId: scopeCompany.value,
    entityType: props.entityType,
    entityId: props.entityId,
    parentId: rootId,
  })
}

async function send(payload: ComposerPayload, parentId: string | null = null) {
  try {
    await create({
      body: payload.text,
      mentions: payload.mentions,
      mentionedUsers: payload.mentionedUsers,
      parentId,
      attachments: payload.files,
    })
  } catch (err) {
    showError(getApiErrorMessage(err, 'O comentário não foi enviado. Tente de novo.'))
    throw err
  }
}

const sendMain = (payload: ComposerPayload) => send(payload)
function sendReplyTo(rootId: string) {
  return (payload: ComposerPayload) => send(payload, rootId)
}

async function startReply(comment: CommentItem) {
  const rootId = comment.parentId ?? comment.id
  replyingTo.value = rootId
  expanded.set(rootId, true)
  await nextTick()
  const composer = replyRefs.get(rootId)
  const author = comment.author?.name
  // Respondendo a uma resposta: já começa chamando quem escreveu.
  if (comment.parentId && author && (comment.authorId ?? comment.author?.id) !== meId) {
    await composer?.prefill(`@${author} `)
  } else {
    await composer?.focus()
  }
}

function setReplyRef(rootId: string, el: unknown) {
  if (el) replyRefs.set(rootId, el as InstanceType<typeof CommentComposer>)
  else replyRefs.delete(rootId)
}

function quote(comment: CommentItem, text: string) {
  void composerRef.value?.insertQuote(quoteFor(comment.author?.name ?? 'Alguém', text))
}

// ─── Ações de um comentário ────────────────────────────────────────────────
async function react(comment: CommentItem, emoji: string) {
  try {
    await toggleReaction(comment, emoji)
  } catch {
    showError('Não foi possível reagir agora. Tente de novo.')
  }
}

async function saveEdit(comment: CommentItem, payload: ComposerPayload) {
  if (payload.text === comment.body.trim()) return
  try {
    await update(comment.id, payload.text, payload.mentions, payload.mentionedUsers)
  } catch (err) {
    showError(getApiErrorMessage(err, 'A edição não foi salva. O texto voltou ao que era.'))
  }
}

async function removeComment(comment: CommentItem) {
  try {
    const { undoable, item } = await remove(comment.id)
    if (undoable && item) {
      undoToast({
        message: 'Comentário apagado',
        undo: () => restore(item),
        undoErrorMessage: 'Não deu para desfazer. O comentário continua apagado.',
      })
    } else {
      showSuccess('Comentário apagado')
    }
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível apagar o comentário.'))
  }
}

/** O que falhou e agora saiu não pode voltar ao campo como rascunho. */
function clearDraftIfSent(comment: CommentItem) {
  const key = comment.parentId ? replyDraftKey(comment.parentId) : mainDraftKey.value
  const draft = loadDraft(key)
  if (draft && draft.text.trim() === comment.body.trim()) clearDraft(key)
}

async function retrySend(comment: CommentItem) {
  if (!comment.clientId) return
  try {
    await retry(comment.clientId)
    clearDraftIfSent(comment)
  } catch (err) {
    showError(getApiErrorMessage(err, 'Ainda não foi. Confira a conexão e tente de novo.'))
  }
}

/** "Editar" do que não saiu: o texto volta para o campo e o item sai da conversa. */
function editFailed(comment: CommentItem) {
  if (!comment.clientId) return
  discard(comment.clientId)
  if (comment.parentId) {
    replyingTo.value = comment.parentId
    void nextTick(() => replyRefs.get(comment.parentId!)?.restoreText(comment.body))
  } else {
    void composerRef.value?.restoreText(comment.body)
  }
}

async function copyLink(comment: CommentItem) {
  const href = router.resolve({ path: route.path, query: { ...route.query, comment: comment.id } }).href
  const url = new URL(href, window.location.origin).href
  try {
    await navigator.clipboard.writeText(url)
    showSuccess('Link do comentário copiado')
  } catch {
    sonner.info(url, { description: 'Copie o link acima.' })
  }
}

// ─── Arquivos ──────────────────────────────────────────────────────────────
const viewer = ref<{ items: ViewerFile[]; index: number } | null>(null)
function openFile(comment: CommentItem, index: number) {
  const items = (comment.attachments ?? []).map((f) => ({
    filename: f.filename,
    mimeType: f.mimeType,
    size: f.size,
    url: f.url,
    uploadedBy: comment.author ? { name: comment.author.name } : null,
  }))
  if (items.length) viewer.value = { items, index }
}

function safeActiveCompany(): string | null {
  try {
    return localStorage.getItem('activeCompany')
  } catch {
    return null
  }
}
</script>

<template>
  <section class="comments-panel" :class="{ 'comments-panel--compact': compact }" aria-label="Comentários">
    <header class="comments-head">
      <h2>{{ title || 'Comentários' }}</h2>
      <span v-if="visibleCount" class="comments-count" :aria-label="`${visibleCount} comentários`">{{ visibleCount }}</span>
      <button
        v-if="unreadTotal"
        type="button"
        class="comments-new-chip press"
        :aria-label="`${unreadTotal} ${unreadTotal === 1 ? 'comentário novo' : 'comentários novos'}: ir para o primeiro`"
        @click="goToFirstUnread"
      >
        {{ unreadTotal === 1 ? '1 novo' : `${unreadTotal} novos` }}
      </button>
    </header>

    <div v-if="showSkeleton" class="comments-skeleton" aria-hidden="true">
      <div v-for="i in 2" :key="i" class="sk-row">
        <span class="sk-avatar" />
        <span class="sk-lines"><span class="sk-line sk-line--short" /><span class="sk-line" /></span>
      </div>
    </div>
    <p v-else-if="loading" class="comments-sr" role="status">Carregando comentários</p>

    <div v-else-if="error" class="comments-state comments-state--error" role="alert">{{ error }}</div>

    <div v-else-if="!threads.length" class="comments-empty">
      <MessageSquare :size="16" aria-hidden="true" />
      <span>Nenhum comentário ainda. Escreva abaixo e use @ para chamar alguém.</span>
    </div>

    <div v-else class="comments-list">
      <button v-if="hiddenCount" type="button" class="comments-older press" @click="showOlder">
        <ChevronUp :size="14" aria-hidden="true" />
        Mostrar {{ hiddenCount === 1 ? '1 comentário anterior' : `${hiddenCount} comentários anteriores` }}
      </button>

      <div v-for="t in visibleThreads" :key="t.root.id" class="thread">
        <div v-if="divider === t.root.id" class="comments-divider" role="separator" aria-label="Novos">
          <span>Novos</span>
        </div>
        <CommentItemView
          :comment="t.root"
          :me-id="meId"
          :unread="unread(t.root) && divider !== t.root.id"
          :target="targetId === t.root.id"
          :people="people"
          :now="now"
          :on-save="saveEdit"
          @reply="startReply"
          @quote="quote"
          @react="react"
          @remove="removeComment"
          @retry="retrySend"
          @edit-failed="editFailed"
          @copy-link="copyLink"
          @open-file="openFile"
        />

        <div v-if="t.replies.length || replyingTo === t.root.id" class="thread-replies">
          <button
            v-if="t.replies.length > 1"
            type="button"
            class="thread-toggle"
            :aria-expanded="isOpen(t)"
            @click="toggleThread(t)"
          >
            <span v-if="!isOpen(t)" class="thread-faces" aria-hidden="true">
              <PersonAvatar v-for="p in repliers(t)" :id="p.id" :key="p.id" :name="p.name" :size="18" ring decorative />
            </span>
            <span>{{ isOpen(t) ? 'Recolher respostas' : `${t.replies.length} respostas` }}</span>
            <span v-if="!isOpen(t) && t.replies.some((r) => unread(r))" class="thread-new">
              {{ t.replies.filter((r) => unread(r)).length }} novas
            </span>
            <ChevronDown v-if="!isOpen(t)" :size="13" aria-hidden="true" />
            <ChevronUp v-else :size="13" aria-hidden="true" />
          </button>
          <template v-if="isOpen(t) || t.replies.length === 1">
            <CommentItemView
              v-for="r in t.replies"
              :key="r.id"
              :comment="r"
              reply
              :me-id="meId"
              :unread="unread(r)"
              :target="targetId === r.id"
              :people="people"
              :now="now"
              :on-save="saveEdit"
              @reply="startReply"
              @quote="quote"
              @react="react"
              @remove="removeComment"
              @retry="retrySend"
              @edit-failed="editFailed"
              @copy-link="copyLink"
              @open-file="openFile"
            />
          </template>
          <CommentComposer
            v-if="replyingTo === t.root.id && !t.root.deletedAt"
            :ref="(el) => setReplyRef(t.root.id, el)"
            class="thread-composer"
            mode="reply"
            :people="people"
            :me-id="meId"
            :draft-key="replyDraftKey(t.root.id)"
            :attach-to="attachTo"
            :on-submit="sendReplyTo(t.root.id)"
            autofocus
            @cancel="replyingTo = null"
          />
        </div>
      </div>
    </div>

    <CommentComposer
      ref="composerRef"
      :key="`${entityType}:${entityId}`"
      class="comments-composer"
      :people="people"
      :me-id="meId"
      :draft-key="mainDraftKey"
      :attach-to="attachTo"
      :on-submit="sendMain"
    />

    <FileViewer v-if="viewer" :items="viewer.items" :start-index="viewer.index" @close="viewer = null" />
  </section>
</template>

<style scoped>
.comments-panel {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--text);
  padding: 14px 16px 16px;
}

.comments-panel--compact {
  padding: 12px;
}

.comments-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.comments-head h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}

.comments-count {
  color: var(--text-3);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.comments-new-chip {
  margin-left: auto;
  min-height: 24px;
  padding: 0 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 45%, var(--border));
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.comments-new-chip:focus-visible,
.comments-older:focus-visible,
.thread-toggle:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.comments-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 12px;
}

.comments-older {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 6px;
  min-height: 28px;
  margin-bottom: 4px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.comments-older:hover {
  background: var(--surface-2);
}

.comments-divider {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 6px 0 2px;
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 700;
}

.comments-divider::after {
  content: '';
  flex: 1;
  height: 1px;
  background: color-mix(in srgb, var(--accent) 55%, transparent);
}

.thread-replies {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 0 0 4px 13px;
  padding-left: 15px;
  border-left: 1px solid var(--border);
}

.thread-toggle {
  display: inline-flex;
  align-items: center;
  align-self: flex-start;
  gap: 6px;
  min-height: 26px;
  margin: 2px 0;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  cursor: pointer;
}

.thread-toggle:hover {
  background: var(--surface-2);
}

.thread-faces {
  display: inline-flex;
  --pa-ring-color: var(--surface);
}

.thread-faces > * + * {
  margin-left: -5px;
}

.thread-new {
  color: var(--text-3);
  font-weight: 600;
}

.thread-composer {
  margin: 6px 0 6px;
}

.comments-composer {
  margin-top: 4px;
}

.comments-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 2px 0 12px;
  color: var(--text-3);
  font-size: 13px;
}

.comments-state {
  margin: 4px 0 12px;
  color: var(--text-3);
  font-size: 13px;
}

.comments-state--error {
  color: var(--err);
}

.comments-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

/* Esqueleto com a forma da conversa (X5): só aparece depois de 200 ms. */
.comments-skeleton {
  display: grid;
  gap: 12px;
  margin: 6px 0 14px;
}

.sk-row {
  display: grid;
  grid-template-columns: 28px 1fr;
  gap: 10px;
}

.sk-avatar {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: var(--surface-2);
}

.sk-lines {
  display: grid;
  gap: 6px;
  padding-top: 2px;
}

.sk-line {
  height: 10px;
  border-radius: 4px;
  background: var(--surface-2);
}

.sk-line--short {
  width: 30%;
}

@media (pointer: coarse) {
  .comments-new-chip,
  .comments-older,
  .thread-toggle {
    min-height: 44px;
  }
}
</style>
