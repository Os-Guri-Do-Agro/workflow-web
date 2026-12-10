<script setup lang="ts">
/**
 * Campo de escrever comentário (spec central/10-comentarios). O mesmo para o
 * comentário novo, a resposta e a edição.
 *
 * - **@ menciona** pessoas da empresa da entidade: lista com foto e nome,
 *   setas, Enter/Tab escolhe, Esc fecha só a lista (combobox ARIA).
 * - **Markdown leve** com botões (negrito, itálico, código, lista, link),
 *   Ctrl+B / Ctrl+I / Ctrl+E e **Prévia** fiel (o mesmo `CommentBody` da
 *   conversa).
 * - **Anexo** (só em tarefa): colar print (Ctrl+V), arrastar ou o clipe. Sobe
 *   na hora para os arquivos da tarefa, pelo mesmo `POST /activity/:id/attachment`
 *   do painel; o comentário leva os ids. O Ctrl+V aqui não vai para a tarefa
 *   (o `usePasteFiles` dela não recebe: o evento para neste campo).
 * - **Rascunho** por tarefa (e por resposta) no navegador: fechar o painel não
 *   perde o texto nem o print. Só some quando o servidor confirma o envio.
 * - **Ctrl/⌘+Enter envia**; Enter quebra linha.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  AtSign,
  Bold,
  Code,
  Eye,
  FileText,
  Italic,
  Link2,
  List,
  Loader2,
  Paperclip,
  PenLine,
  Send,
  X,
} from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import activityService from '@/service/activities/activity-service'
import { getApiErrorMessage } from '@/service/api'
import { useToast } from '@/composables/useToast'
import { attachableFromPaste, isTouchOnly, pasteShortcutLabel } from '@/utils/clipboard-files'
import type { CommentAttachment } from '@/service/realtime/realtime-service'
import CommentBody from './CommentBody'
import { filterCandidates, mentionAtCaret, resolveMentions, type MentionCandidate } from './comment-mentions'
import { wrapSelection } from './comment-markdown'
import { clearDraft, loadDraft, saveDraft, type DraftFile } from './comment-drafts'

export interface ComposerPayload {
  text: string
  mentions: string[]
  mentionedUsers: Array<{ id: string; name: string }>
  files: CommentAttachment[]
}

type Person = MentionCandidate & { email?: string | null }

const props = withDefaults(
  defineProps<{
    people: readonly Person[]
    /** Quem está escrevendo (sai da lista do "@"). */
    meId: string | null
    mode?: 'new' | 'reply' | 'edit'
    /** Chave do rascunho no navegador; sem ela não guarda (edição). */
    draftKey?: string | null
    initialText?: string
    placeholder?: string
    /** Anexo só existe em tarefa (os arquivos vão para ela). */
    attachTo?: { activityId: string; companyId: string | null } | null
    /** Envia (otimista: o campo limpa na hora). Rejeitar = não enviou. */
    onSubmit: (payload: ComposerPayload) => Promise<void>
    autofocus?: boolean
  }>(),
  { mode: 'new', draftKey: null, initialText: '', placeholder: '', attachTo: null, autofocus: false },
)

const emit = defineEmits<{ cancel: [] }>()

const { error: showError } = useToast()
const text = ref(props.initialText)
const files = ref<DraftFile[]>([])
const uploads = ref<Array<{ id: string; name: string; percent: number }>>([])
const preview = ref(false)
const dragging = ref(false)
const inputRef = ref<HTMLTextAreaElement | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)
const uid = Math.random().toString(36).slice(2, 8)
const menuId = `mention-menu-${uid}`
const hintId = `comment-hint-${uid}`
const sendShortcut = /mac|iphone|ipad/i.test(navigator.platform ?? '') ? '⌘+Enter' : 'Ctrl+Enter'
const touch = isTouchOnly()

/** Resposta parada e vazia: uma linha só, sem a barra (a conversa respira). */
const focused = ref(false)
const idle = computed(() => props.mode === 'reply' && !focused.value && !text.value.trim() && !files.value.length && !uploads.value.length)
function onFocusOut(event: FocusEvent) {
  if (!rootRef.value?.contains(event.relatedTarget as Node | null)) focused.value = false
}

const submitLabel = computed(() => (props.mode === 'edit' ? 'Salvar' : props.mode === 'reply' ? 'Responder' : 'Comentar'))
const busy = computed(() => uploads.value.length > 0)
const canSend = computed(() => (text.value.trim().length > 0 || files.value.length > 0) && !busy.value)

// ─── Rascunho ──────────────────────────────────────────────────────────────
/** Enviado e ainda sem confirmação: o rascunho guardado espera o servidor. */
let holdingDraft = false
let saveTimer: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  if (props.draftKey && props.mode !== 'edit') {
    const draft = loadDraft(props.draftKey)
    if (draft) {
      text.value = draft.text
      files.value = draft.files
    }
  }
  if (props.autofocus) void focus()
  autoGrow()
})

function persist() {
  if (!props.draftKey) return
  if (holdingDraft && !text.value.trim() && !files.value.length) return
  saveDraft(props.draftKey, text.value, files.value)
}

watch([text, files], () => {
  // Escreveu de novo: o campo volta a mandar no rascunho.
  if (text.value.trim() || files.value.length) holdingDraft = false
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(persist, 250)
  void nextTick(autoGrow)
})

onBeforeUnmount(() => {
  if (saveTimer) clearTimeout(saveTimer)
  persist()
})

// ─── Campo ────────────────────────────────────────────────────────────────
function autoGrow() {
  const el = inputRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${Math.min(el.scrollHeight + 2, 260)}px`
}

async function focus(atEnd = true) {
  preview.value = false
  await nextTick()
  const el = inputRef.value
  if (!el) return
  el.focus({ preventScroll: false })
  if (atEnd) el.setSelectionRange(text.value.length, text.value.length)
}

/** "Citar": põe o bloco de citação no começo do que já está escrito. */
async function insertQuote(block: string) {
  text.value = block + text.value
  await focus()
}

/** "Responder" a uma resposta já começa com "@Nome ". */
async function prefill(value: string) {
  if (!text.value.trim()) text.value = value
  await focus()
}

/** Texto de volta para o campo (o "Editar" de um envio que falhou). */
async function restoreText(value: string) {
  text.value = text.value.trim() ? `${text.value}\n${value}` : value
  await focus()
}

defineExpose({ focus, insertQuote, prefill, restoreText })

// ─── "@" no texto ──────────────────────────────────────────────────────────
const mention = ref<{ start: number; query: string } | null>(null)
const highlight = ref(0)
const menuUp = ref(true)
const suggestions = computed(() =>
  mention.value ? filterCandidates(props.people.filter((p) => p.id !== props.meId), mention.value.query) : [],
)
const menuOpen = computed(() => !!mention.value && suggestions.value.length > 0)

function readCaret() {
  const el = inputRef.value
  if (!el) return
  const next = mentionAtCaret(text.value, el.selectionStart ?? text.value.length)
  if (next?.start !== mention.value?.start) highlight.value = 0
  mention.value = next
  if (next) {
    // Abre para cima quando cabe (o campo fica no fim da conversa).
    const rect = el.getBoundingClientRect()
    menuUp.value = rect.top > 280
  }
}

async function pick(person: MentionCandidate) {
  const el = inputRef.value
  const at = mention.value
  if (!el || !at) return
  const caret = el.selectionStart ?? text.value.length
  const insert = `@${person.name} `
  text.value = text.value.slice(0, at.start) + insert + text.value.slice(caret)
  mention.value = null
  await nextTick()
  const pos = at.start + insert.length
  el.focus()
  el.setSelectionRange(pos, pos)
}

/** Botão "@": põe a arroba no cursor e abre a lista (no celular é mais fácil que achar o @ no teclado). */
async function startMention() {
  preview.value = false
  await nextTick()
  const el = inputRef.value
  if (!el) return
  const caret = el.selectionStart ?? text.value.length
  const before = text.value.slice(0, caret)
  const glue = before && !/\s$/.test(before) ? ' @' : '@'
  text.value = before + glue + text.value.slice(caret)
  await nextTick()
  const pos = caret + glue.length
  el.focus()
  el.setSelectionRange(pos, pos)
  readCaret()
}

const mentioned = computed(() => resolveMentions(text.value, props.people))
const mentionedNames = computed(() =>
  props.people.filter((p) => mentioned.value.includes(p.id)).map((p) => p.name),
)

// ─── Formatação ────────────────────────────────────────────────────────────
async function format(kind: 'bold' | 'italic' | 'code' | 'list' | 'link') {
  preview.value = false
  await nextTick()
  const el = inputRef.value
  if (!el) return
  const res = wrapSelection(text.value, el.selectionStart ?? 0, el.selectionEnd ?? 0, kind)
  text.value = res.value
  await nextTick()
  el.focus()
  el.setSelectionRange(res.start, res.end)
}

function onKeydown(e: KeyboardEvent) {
  const mod = e.ctrlKey || e.metaKey
  if (mod && e.key === 'Enter') {
    e.preventDefault()
    void submit()
    return
  }
  if (mod && !e.shiftKey && !e.altKey) {
    const k = e.key.toLowerCase()
    if (k === 'b' || k === 'i' || k === 'e') {
      e.preventDefault()
      void format(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'code')
      return
    }
  }
  if (menuOpen.value) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      highlight.value = (highlight.value + 1) % suggestions.value.length
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      highlight.value = (highlight.value - 1 + suggestions.value.length) % suggestions.value.length
      return
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault()
      const person = suggestions.value[highlight.value]
      if (person) void pick(person)
      return
    }
    if (e.key === 'Escape') {
      // Fecha só a lista: o Esc não pode fechar o painel da tarefa por trás.
      e.preventDefault()
      e.stopPropagation()
      mention.value = null
      return
    }
  }
  if (e.key === 'Escape' && props.mode !== 'new') {
    e.preventDefault()
    e.stopPropagation()
    emit('cancel')
  }
}

// ─── Anexo ─────────────────────────────────────────────────────────────────
let uploadSeq = 0

async function uploadFiles(list: File[]) {
  if (!props.attachTo || !list.length) return
  const room = 10 - files.value.length - uploads.value.length
  if (room <= 0) {
    showError('Um comentário leva até 10 arquivos.')
    return
  }
  await Promise.all(list.slice(0, room).map((file) => uploadOne(file)))
}

async function uploadOne(file: File) {
  const target = props.attachTo
  if (!target) return
  const entry = { id: `up-${uid}-${uploadSeq++}`, name: file.name, percent: 0 }
  uploads.value = [...uploads.value, entry]
  try {
    const data = new FormData()
    data.append('file', file)
    const att = (await activityService.postActivityAttachment(target.activityId, data, {
      companyId: target.companyId ?? undefined,
      // `.md` no comentário é arquivo (a escolha "virar documento" é da seção Arquivos).
      asFile: /\.(md|markdown)$/i.test(file.name),
      onProgress: (percent) => {
        const found = uploads.value.find((u) => u.id === entry.id)
        if (found) found.percent = percent
      },
    })) as { id: string; url: string; filename: string; mimeType?: string | null; size?: number | null }
    files.value = [
      ...files.value,
      { id: att.id, url: att.url, filename: att.filename, mimeType: att.mimeType ?? file.type ?? null, size: att.size ?? file.size },
    ]
  } catch (err) {
    showError(getApiErrorMessage(err, `Não foi possível enviar "${file.name}"`))
  } finally {
    uploads.value = uploads.value.filter((u) => u.id !== entry.id)
  }
}

/** Tirar o arquivo do comentário também tira da tarefa: ele só subiu para isto. */
async function removeFile(file: DraftFile) {
  files.value = files.value.filter((f) => f.id !== file.id)
  try {
    await activityService.deleteAttachment(file.id, props.attachTo?.companyId ?? undefined)
  } catch {
    /* ficou na tarefa: a pessoa ainda pode remover pela seção Arquivos */
  }
}

function onPaste(event: ClipboardEvent) {
  if (!props.attachTo) return
  const pasted = attachableFromPaste(event)
  if (!pasted.length) return
  // Este campo é o destino: o print não vai também para a tarefa.
  event.preventDefault()
  event.stopPropagation()
  void uploadFiles(pasted)
}

function onDragOver(event: DragEvent) {
  if (!props.attachTo || !event.dataTransfer?.types.includes('Files')) return
  event.preventDefault()
  event.stopPropagation()
  dragging.value = true
}

function onDragLeave(event: DragEvent) {
  // Passar por cima de um filho também dispara `dragleave`: só sai de verdade fora do campo.
  if (!rootRef.value?.contains(event.relatedTarget as Node | null)) dragging.value = false
}

function onDrop(event: DragEvent) {
  if (!props.attachTo) return
  const dropped = Array.from(event.dataTransfer?.files ?? [])
  dragging.value = false
  if (!dropped.length) return
  event.preventDefault()
  event.stopPropagation()
  void uploadFiles(dropped)
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = Array.from(input.files ?? [])
  input.value = ''
  void uploadFiles(picked)
}

function isImage(f: { mimeType: string | null; filename: string }) {
  return (f.mimeType ?? '').startsWith('image/') || /\.(png|jpe?g|gif|webp|avif)$/i.test(f.filename)
}

// ─── Enviar ────────────────────────────────────────────────────────────────
async function submit() {
  if (!canSend.value) return
  const payload: ComposerPayload = {
    text: text.value.trim(),
    mentions: mentioned.value,
    mentionedUsers: props.people.filter((p) => mentioned.value.includes(p.id)).map((p) => ({ id: p.id, name: p.name })),
    files: files.value.map((f) => ({ ...f })),
  }
  const key = props.draftKey
  // Otimista: o campo limpa na hora. O rascunho guardado só sai quando o
  // servidor confirma: falhou e recarregou a página, o texto continua aqui.
  // Grava já o que vai sair (o último salvamento pode ter 250 ms de atraso).
  if (key) saveDraft(key, payload.text, payload.files)
  holdingDraft = !!key
  text.value = ''
  files.value = []
  mention.value = null
  preview.value = false
  try {
    await props.onSubmit(payload)
    holdingDraft = false
    if (key && !text.value.trim() && !files.value.length) clearDraft(key)
  } catch {
    // Falhou: o rascunho guardado é o texto que não saiu, até a pessoa
    // escrever outra coisa. O "Tentar de novo" que der certo limpa
    // (`clearDraftIfSent` no painel).
  }
}
</script>

<template>
  <form
    ref="rootRef"
    class="composer"
    :class="[`composer--${mode}`, { 'composer--drag': dragging, 'composer--idle': idle }]"
    @focusin="focused = true"
    @focusout="onFocusOut"
    @submit.prevent="submit"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <div class="composer-box">
      <div v-show="!preview" class="composer-input-wrap">
        <textarea
          ref="inputRef"
          v-model="text"
          class="composer-input"
          :rows="mode === 'new' ? 2 : 1"
          :placeholder="placeholder || (mode === 'reply' ? 'Responder… use @ para mencionar' : 'Escreva um comentário… use @ para mencionar')"
          :aria-label="mode === 'edit' ? 'Editar comentário' : mode === 'reply' ? 'Responder' : 'Novo comentário'"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="menuOpen"
          :aria-controls="menuOpen ? menuId : undefined"
          :aria-activedescendant="menuOpen ? `${menuId}-${highlight}` : undefined"
          :aria-describedby="hintId"
          @input="readCaret"
          @click="readCaret"
          @keyup.left="readCaret"
          @keyup.right="readCaret"
          @keydown="onKeydown"
          @paste="onPaste"
          @blur="mention = null"
        />
        <ul
          v-if="menuOpen"
          :id="menuId"
          class="mention-menu"
          :class="{ 'mention-menu--up': menuUp }"
          role="listbox"
          aria-label="Pessoas para mencionar"
        >
          <li
            v-for="(person, i) in suggestions"
            :id="`${menuId}-${i}`"
            :key="person.id"
            class="mention-option"
            :class="{ active: i === highlight }"
            role="option"
            :aria-selected="i === highlight"
            @mouseenter="highlight = i"
            @mousedown.prevent="pick(person)"
          >
            <PersonAvatar :id="person.id" :name="person.name" :size="24" decorative />
            <span class="mention-name">{{ person.name }}</span>
            <span v-if="person.email" class="mention-email">{{ person.email }}</span>
          </li>
        </ul>
      </div>
      <div v-if="preview" class="composer-preview" aria-live="polite">
        <CommentBody v-if="text.trim()" :body="text" :names="mentionedNames" />
        <p v-else class="composer-preview-empty">Nada para mostrar ainda.</p>
      </div>

      <ul v-if="files.length || uploads.length" class="composer-files" aria-label="Arquivos do comentário">
        <li v-for="f in files" :key="f.id" class="composer-file">
          <img v-if="isImage(f)" :src="f.url" alt="" class="composer-thumb" loading="lazy" decoding="async" />
          <FileText v-else :size="14" aria-hidden="true" />
          <span class="composer-file-name" :title="f.filename">{{ f.filename }}</span>
          <button type="button" class="composer-file-x" :aria-label="`Tirar ${f.filename}`" @click="removeFile(f)">
            <X :size="12" />
          </button>
        </li>
        <li v-for="u in uploads" :key="u.id" class="composer-file composer-file--up" :aria-label="`Enviando ${u.name}`">
          <Loader2 :size="14" class="spin" aria-hidden="true" />
          <span class="composer-file-name">{{ u.name }}</span>
          <span class="composer-file-pct">{{ u.percent }}%</span>
        </li>
      </ul>

      <div class="composer-tools">
        <div class="composer-fmt" role="toolbar" aria-label="Formatação">
          <button type="button" class="tool" title="Mencionar (@)" aria-label="Mencionar alguém" @click="startMention">
            <AtSign :size="15" />
          </button>
          <button
            v-if="attachTo"
            type="button"
            class="tool"
            :title="touch ? 'Anexar arquivo' : `Anexar arquivo (ou cole um print com ${pasteShortcutLabel()})`"
            aria-label="Anexar arquivo"
            @click="fileInput?.click()"
          >
            <Paperclip :size="15" />
          </button>
          <span class="tool-sep" aria-hidden="true" />
          <button type="button" class="tool tool--fmt" title="Negrito (Ctrl+B)" aria-label="Negrito" @click="format('bold')">
            <Bold :size="14" />
          </button>
          <button type="button" class="tool tool--fmt" title="Itálico (Ctrl+I)" aria-label="Itálico" @click="format('italic')">
            <Italic :size="14" />
          </button>
          <button type="button" class="tool tool--fmt" title="Código (Ctrl+E)" aria-label="Código" @click="format('code')">
            <Code :size="14" />
          </button>
          <button type="button" class="tool tool--fmt" title="Lista" aria-label="Lista" @click="format('list')">
            <List :size="14" />
          </button>
          <button type="button" class="tool tool--fmt" title="Link" aria-label="Link" @click="format('link')">
            <Link2 :size="14" />
          </button>
          <button
            type="button"
            class="tool tool--preview"
            :aria-pressed="preview"
            :title="preview ? 'Voltar a escrever' : 'Prévia'"
            @click="preview ? focus() : (preview = true)"
          >
            <PenLine v-if="preview" :size="14" />
            <Eye v-else :size="14" />
            <span>{{ preview ? 'Escrever' : 'Prévia' }}</span>
          </button>
        </div>
        <p :id="hintId" class="composer-hint" aria-live="polite">
          <template v-if="busy">Enviando arquivo…</template>
          <template v-else-if="mentionedNames.length">Vai avisar {{ mentionedNames.map((n) => n.split(' ')[0]).join(', ') }}</template>
          <template v-else-if="!touch">{{ sendShortcut }} envia</template>
        </p>
        <button v-if="mode !== 'new'" type="button" class="composer-ghost press" @click="emit('cancel')">Cancelar</button>
        <button class="composer-send press" type="submit" :disabled="!canSend">
          <Send v-if="mode !== 'edit'" :size="14" aria-hidden="true" />
          {{ submitLabel }}
        </button>
      </div>
    </div>
    <input
      v-if="attachTo"
      ref="fileInput"
      type="file"
      multiple
      class="composer-file-input"
      tabindex="-1"
      aria-hidden="true"
      @change="onPick"
    />
  </form>
</template>

<style scoped>
.composer {
  position: relative;
}

.composer-box {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  transition: border-color var(--motion-fast) var(--motion-ease), box-shadow var(--motion-fast) var(--motion-ease);
}

.composer-box:focus-within {
  border-color: var(--border-strong);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
}

.composer--drag .composer-box {
  border-color: var(--accent);
  border-style: dashed;
  background: var(--accent-wash);
}

.composer-input-wrap {
  position: relative;
}

.composer-input {
  display: block;
  width: 100%;
  min-height: 40px;
  max-height: 260px;
  resize: none;
  padding: 9px 12px 4px;
  border: 0;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  line-height: 1.5;
  outline: none;
}

.composer--new .composer-input {
  min-height: 58px;
}

.composer-preview {
  min-height: 58px;
  max-height: 260px;
  overflow-y: auto;
  padding: 9px 12px 4px;
}

.composer-preview-empty {
  margin: 0;
  color: var(--text-3);
  font-size: 13px;
}

.composer-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 4px 10px 2px;
  list-style: none;
}

.composer-file {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 220px;
  min-height: 30px;
  padding: 3px 4px 3px 4px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
}

.composer-file--up {
  padding-right: 8px;
  color: var(--text-3);
}

.composer-thumb {
  width: 22px;
  height: 22px;
  border-radius: var(--radius-xs);
  object-fit: cover;
}

.composer-file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.composer-file-pct {
  font-variant-numeric: tabular-nums;
}

.composer-file-x {
  position: relative;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.composer-file-x:hover {
  background: var(--surface-3);
  color: var(--text);
}

.composer--idle .composer-tools {
  display: none;
}

.composer--idle .composer-input {
  padding-bottom: 9px;
}

.composer-tools {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px 6px;
}

.composer-fmt {
  display: flex;
  align-items: center;
  gap: 1px;
  min-width: 0;
}

.tool {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-width: 28px;
  height: 28px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.tool:hover,
.tool[aria-pressed='true'] {
  background: var(--surface-2);
  color: var(--text);
}

.tool:active {
  transform: scale(0.96);
}

.tool:focus-visible,
.composer-file-x:focus-visible,
.composer-send:focus-visible,
.composer-ghost:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.tool-sep {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--border);
}

.composer-hint {
  flex: 1;
  min-width: 0;
  margin: 0 4px;
  color: var(--text-3);
  font-size: 12px;
  text-align: right;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.composer-send {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid var(--accent);
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: var(--accent-fg);
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.composer-send:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.composer-ghost {
  flex-shrink: 0;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.composer-file-input {
  display: none;
}

/* ─── Lista do "@" ─── */
.mention-menu {
  position: absolute;
  z-index: 30;
  top: calc(100% + 4px);
  left: 6px;
  min-width: 240px;
  max-width: calc(100% - 12px);
  max-height: 248px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  list-style: none;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius);
  box-shadow: var(--shadow-overlay);
}

.mention-menu--up {
  top: auto;
  bottom: calc(100% + 4px);
}

.mention-option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 5px 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.mention-option.active {
  background: var(--accent-soft);
}

.mention-name {
  flex-shrink: 0;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.mention-email {
  min-width: 0;
  overflow: hidden;
  color: var(--text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.spin {
  animation: composer-spin 0.8s linear infinite;
}

@keyframes composer-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Celular: os botões de formatação saem da linha (o texto cabe) e os alvos têm 44 px. */
@media (max-width: 640px) {
  .tool--fmt,
  .tool-sep {
    display: none;
  }
  .composer-hint {
    display: none;
  }
  .composer-tools {
    justify-content: space-between;
  }
  .composer-fmt {
    flex: 1;
  }
}

@media (pointer: coarse) {
  .tool,
  .composer-send,
  .composer-ghost {
    min-height: 44px;
  }
  .tool {
    min-width: 44px;
  }
  .composer-file-x::after {
    content: '';
    position: absolute;
    inset: -11px;
  }
  .mention-option {
    min-height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .composer-box {
    transition: none;
  }
  .spin {
    animation: none;
  }
}
</style>
