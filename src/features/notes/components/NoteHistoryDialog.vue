<script setup lang="ts">
/**
 * Histórico da nota (spec notas-v2-deliciosa, item 12).
 *
 * - À esquerda, as versões por dia, com a hora, "há X" e quem gravou. A API
 *   guarda o texto de ANTES de uma mudança: 10 min depois da versão anterior
 *   ou quando a mudança é grande, e sempre antes de um "Restaurar".
 * - À direita, a versão escolhida lado a lado com a atual (no celular, abas
 *   "Esta versão" e "Agora"). HTML pelo DOMPurify, o mesmo da nota pública.
 * - "Restaurar esta versão" pede confirmação na própria barra e, depois,
 *   mostra "Desfazer" por 6 s (o texto de antes virou versão; o Desfazer
 *   restaura ela).
 *
 * Uso no editor:
 *   <NoteHistoryDialog v-model="historyOpen" :note-id="noteId" :current-title="title"
 *     :current-content="content" :can-restore="canEdit" :before-restore="flush"
 *     @restored="onVersionRestored" />
 * O `restored` traz a nota como o PATCH devolve: o editor hidrata com ela.
 *
 * Ganchos: `note-history`, `note-history-version` (com `data-version-id`),
 * `note-history-restore`, `note-history-confirm`, `note-history-empty`.
 */
import { computed, ref, watch } from 'vue'
import DOMPurify from 'dompurify'
import { useQueryClient } from '@tanstack/vue-query'
import { History, Loader2, RotateCcw, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import { getApiErrorMessage } from '@/service/api'
import notesService from '@/service/notes/notes-service'
import { useToast } from '@/composables/useToast'
import { undoToast } from '@/composables/ux'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { relativeTime } from '@/utils/relative-time'
import { noteKeys, useNoteVersion, useNoteVersions } from '../composables/useNotes'
import type { Note } from '../types'
import type { NoteVersionSummary } from '../organize-types'
import '@/features/notes/styles/note-content.css'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    noteId: string | null | undefined
    /** O que está na tela agora (com o que ainda não foi gravado). */
    currentTitle: string
    currentContent: string
    /** Só quem edita restaura (a API confere de novo). */
    canRestore?: boolean
    /** Chamado antes de restaurar (o editor grava o que está pendente). */
    beforeRestore?: () => unknown
  }>(),
  { canRestore: true, beforeRestore: undefined },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  restored: [note: Note]
}>()

const queryClient = useQueryClient()
const { error: showError } = useToast()
const phone = usePhoneViewport()

const open = computed(() => props.modelValue)
const { data: versions, isPending, isError, refetch } = useNoteVersions(() => props.noteId, open)

const selectedId = ref<string | null>(null)
const confirming = ref(false)
const restoring = ref(false)
const phoneTab = ref<'version' | 'now'>('version')

const { data: version, isPending: versionPending, isError: versionError } = useNoteVersion(
  () => props.noteId,
  () => (open.value ? selectedId.value : null),
)

// Abriu (ou a lista chegou): seleciona a mais recente.
watch(
  [open, versions],
  ([isOpen, list]) => {
    if (!isOpen) {
      confirming.value = false
      return
    }
    if (list?.length && !list.some((v) => v.id === selectedId.value)) selectedId.value = list[0]?.id ?? null
  },
  { immediate: true },
)

watch(selectedId, () => {
  confirming.value = false
  phoneTab.value = 'version'
})

const selected = computed(() => versions.value?.find((v) => v.id === selectedId.value) ?? null)

// ── Rótulos ──────────────────────────────────────────────────────────────────

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
const fullFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

function dayLabel(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (dayKey(d) === dayKey(today)) return 'Hoje'
  if (dayKey(d) === dayKey(yesterday)) return 'Ontem'
  const label = dayFmt.format(d)
  return label.charAt(0).toUpperCase() + label.slice(1)
}

function versionLabel(v: Pick<NoteVersionSummary, 'createdAt'>): string {
  const d = new Date(v.createdAt)
  return `${fullFmt.format(d)} às ${timeFmt.format(d)}`
}

const groups = computed(() => {
  const out: { label: string; items: NoteVersionSummary[] }[] = []
  for (const v of versions.value ?? []) {
    const label = dayLabel(v.createdAt)
    const last = out[out.length - 1]
    if (last && last.label === label) last.items.push(v)
    else out.push({ label, items: [v] })
  }
  return out
})

const flat = computed(() => versions.value ?? [])

// ── Prévia ───────────────────────────────────────────────────────────────────

const sanitize = (html: string) => DOMPurify.sanitize(html ?? '')
const versionHtml = computed(() => (version.value ? sanitize(version.value.content) : ''))
const currentHtml = computed(() => sanitize(props.currentContent))
const sameAsNow = computed(
  () =>
    !!version.value &&
    version.value.content === props.currentContent &&
    (version.value.title ?? '') === (props.currentTitle ?? ''),
)

// ── Teclado na lista ─────────────────────────────────────────────────────────

const listRef = ref<HTMLElement | null>(null)

function onListKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const list = flat.value
  if (!list.length) return
  const i = list.findIndex((v) => v.id === selectedId.value)
  const next = event.key === 'ArrowDown' ? Math.min(i + 1, list.length - 1) : Math.max(i - 1, 0)
  selectedId.value = list[next]?.id ?? selectedId.value
  listRef.value
    ?.querySelector<HTMLElement>(`[data-version-id="${selectedId.value}"]`)
    ?.focus()
}

// ── Restaurar ────────────────────────────────────────────────────────────────

function close() {
  if (!restoring.value) emit('update:modelValue', false)
}

/** Nota nova nos caches: detalhe, listas e o próprio histórico. */
function applyRestored(note: Note) {
  if (!props.noteId) return
  queryClient.setQueryData(noteKeys.detail(props.noteId), (old: Note | undefined) =>
    old ? { ...old, ...note } : note,
  )
  void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
  void queryClient.invalidateQueries({ queryKey: noteKeys.versions(props.noteId) })
  emit('restored', note)
}

async function restore() {
  const noteId = props.noteId
  const target = selected.value
  if (!noteId || !target || restoring.value) return
  restoring.value = true
  try {
    await props.beforeRestore?.()
    const result = await notesService.restoreVersion(noteId, target.id)
    applyRestored(result.note)
    confirming.value = false
    emit('update:modelValue', false)
    const saved = result.savedVersionId
    undoToast({
      message: 'Versão restaurada',
      description: `de ${versionLabel(target)}`,
      undo: async () => {
        if (!saved) return
        const back = await notesService.restoreVersion(noteId, saved)
        applyRestored(back.note)
      },
    })
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível restaurar esta versão'))
  } finally {
    restoring.value = false
  }
}
</script>

<template>
  <AppDialog
    :model-value="modelValue"
    label="Histórico da nota"
    size="xl"
    :loading="restoring"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="nh" data-testid="note-history">
      <header class="nh__head">
        <span class="nh__head-icon" aria-hidden="true"><History :size="16" /></span>
        <h2 class="nh__title">Histórico da nota</h2>
        <button type="button" class="nh__close" aria-label="Fechar" :disabled="restoring" @click="close">
          <X :size="16" />
        </button>
      </header>

      <div v-if="isPending" class="nh__state">
        <Loader2 :size="18" class="nh__spin" aria-hidden="true" />
        Carregando versões...
      </div>

      <div v-else-if="isError" class="nh__state">
        Não deu para carregar o histórico.
        <button type="button" class="nh__btn" @click="refetch()">Tentar de novo</button>
      </div>

      <div v-else-if="!flat.length" class="nh__state nh__state--empty" data-testid="note-history-empty">
        <strong>Ainda não há versões desta nota.</strong>
        <span>
          O Nevo guarda o texto de antes a cada 10 minutos de edição e antes de mudanças grandes, como
          apagar ou colar por cima. Elas aparecem aqui.
        </span>
      </div>

      <div v-else class="nh__body">
        <nav
          ref="listRef"
          class="nh__list"
          aria-label="Versões"
          @keydown="onListKey"
        >
          <section v-for="group in groups" :key="group.label" class="nh__group">
            <h3 class="nh__day">{{ group.label }}</h3>
            <button
              v-for="v in group.items"
              :key="v.id"
              type="button"
              class="nh__version"
              :class="{ 'nh__version--on': v.id === selectedId }"
              :aria-current="v.id === selectedId ? 'true' : undefined"
              data-testid="note-history-version"
              :data-version-id="v.id"
              @click="selectedId = v.id"
            >
              <span class="nh__version-time">{{ timeFmt.format(new Date(v.createdAt)) }}</span>
              <span class="nh__version-meta">
                {{ relativeTime(v.createdAt) }}<template v-if="v.author"> · {{ v.author.name }}</template>
              </span>
              <span v-if="v.title" class="nh__version-title">{{ v.title }}</span>
            </button>
          </section>
        </nav>

        <div class="nh__compare">
          <div v-if="phone" class="nh__tabs" role="tablist" aria-label="Comparar">
            <button
              type="button"
              role="tab"
              :aria-selected="phoneTab === 'version'"
              class="nh__tab"
              @click="phoneTab = 'version'"
            >
              Esta versão
            </button>
            <button
              type="button"
              role="tab"
              :aria-selected="phoneTab === 'now'"
              class="nh__tab"
              @click="phoneTab = 'now'"
            >
              Agora
            </button>
          </div>

          <article v-show="!phone || phoneTab === 'version'" class="nh__pane" aria-label="Esta versão">
            <p class="nh__pane-label">
              Esta versão
              <span v-if="selected">· {{ versionLabel(selected) }}</span>
            </p>
            <div class="nh__paper">
              <p v-if="versionPending" class="nh__muted">Carregando...</p>
              <p v-else-if="versionError" class="nh__muted">Não deu para abrir esta versão.</p>
              <template v-else-if="version">
                <h1 class="nh__doc-title">{{ version.title || 'Sem título' }}</h1>
                <!-- eslint-disable-next-line vue/no-v-html -- sanitizado pelo DOMPurify (sanitize) -->
                <div class="nh__doc note-prose" v-html="versionHtml" />
              </template>
            </div>
          </article>

          <article v-show="!phone || phoneTab === 'now'" class="nh__pane nh__pane--now" aria-label="Agora">
            <p class="nh__pane-label">Agora</p>
            <div class="nh__paper">
              <h1 class="nh__doc-title">{{ currentTitle || 'Sem título' }}</h1>
              <!-- eslint-disable-next-line vue/no-v-html -- sanitizado pelo DOMPurify (sanitize) -->
              <div class="nh__doc note-prose" v-html="currentHtml" />
            </div>
          </article>
        </div>
      </div>

      <footer v-if="flat.length && !isPending" class="nh__foot">
        <template v-if="!confirming">
          <span class="nh__foot-info">
            <template v-if="sameAsNow">Esta versão é igual ao texto de agora.</template>
            <template v-else-if="selected">
              Versão de {{ versionLabel(selected) }}<template v-if="selected.author">, por {{ selected.author.name }}</template>
            </template>
          </span>
          <button type="button" class="nh__btn" @click="close">Fechar</button>
          <button
            type="button"
            class="nh__btn nh__btn--primary"
            data-testid="note-history-restore"
            :disabled="!canRestore || !selected || sameAsNow || !version"
            :title="canRestore ? undefined : 'Só quem pode editar a nota restaura uma versão'"
            @click="confirming = true"
          >
            <RotateCcw :size="14" aria-hidden="true" />
            Restaurar esta versão
          </button>
        </template>
        <template v-else>
          <span class="nh__foot-info nh__foot-info--ask" role="alert">
            Restaurar a versão de {{ selected ? versionLabel(selected) : '' }}? O texto de agora vira uma
            versão no histórico, então dá para voltar.
          </span>
          <button type="button" class="nh__btn" :disabled="restoring" @click="confirming = false">Cancelar</button>
          <button
            type="button"
            class="nh__btn nh__btn--primary"
            data-testid="note-history-confirm"
            :disabled="restoring"
            @click="restore"
          >
            <Loader2 v-if="restoring" :size="14" class="nh__spin" aria-hidden="true" />
            Restaurar
          </button>
        </template>
      </footer>
    </div>
  </AppDialog>
</template>

<style>
/* Mais largo que o xl (900): lista + duas colunas de texto. Global de
   propósito: o `.dlg` é do AppDialog (teleportado) e o scoped não alcança. */
.dlg.dlg--xl:has(> .nh),
.dlg.dlg--xl:has(.nh[data-testid='note-history']) {
  --dlg-w: 1180px;
}
</style>

<style scoped>
.nh {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: min(760px, calc(100vh - 40px));
}

.nh__head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
}

.nh__head-icon {
  display: inline-flex;
  padding: 6px;
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.nh__title {
  flex: 1;
  margin: 0;
  color: var(--text);
  font-size: 15px;
  font-weight: 650;
}

.nh__close {
  display: inline-flex;
  padding: 6px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.nh__close:hover {
  background: var(--surface-2);
  color: var(--text);
}

.nh__state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 40px 24px;
  color: var(--text-3);
  font-size: 13px;
  text-align: center;
}

.nh__state--empty strong {
  color: var(--text);
  font-size: 14px;
}

.nh__state--empty span {
  max-width: 440px;
  line-height: 1.55;
}

.nh__body {
  display: grid;
  flex: 1;
  grid-template-columns: 236px minmax(0, 1fr);
  min-height: 0;
}

.nh__list {
  overflow-y: auto;
  padding: 8px;
  border-right: 1px solid var(--border);
  background: var(--surface-2);
}

.nh__group + .nh__group {
  margin-top: 6px;
}

.nh__day {
  margin: 0;
  padding: 8px 8px 4px;
  color: var(--text-4);
  font-size: 12px;
  font-weight: 700;
}

.nh__version {
  display: grid;
  grid-template-columns: auto 1fr;
  column-gap: 8px;
  align-items: baseline;
  width: 100%;
  padding: 7px 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.nh__version:hover {
  background: var(--surface-3);
  color: var(--text);
}

.nh__version:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.nh__version--on,
.nh__version--on:hover {
  background: var(--accent-soft);
  color: var(--text);
}

.nh__version-time {
  font-size: 13px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.nh__version-meta {
  overflow: hidden;
  color: var(--text-3);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nh__version-title {
  grid-column: 1 / -1;
  overflow: hidden;
  color: var(--text-3);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nh__compare {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  min-height: 0;
}

.nh__pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}

.nh__pane--now {
  border-left: 1px solid var(--border);
}

.nh__pane-label {
  margin: 0;
  padding: 10px 18px 8px;
  border-bottom: 1px solid var(--border);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 650;
}

.nh__pane--now .nh__pane-label {
  color: var(--accent-ink);
}

.nh__paper {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 24px;
}

.nh__doc-title {
  margin: 0 0 12px;
  color: var(--text);
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.01em;
  line-height: 1.25;
}

.nh__doc {
  font-size: 14px;
  line-height: 1.65;
}

/* Prévia: dá para selecionar e copiar, mas não marca checklist nem navega. */
.nh__doc :deep(input),
.nh__doc :deep(a) {
  pointer-events: none;
}

.nh__muted {
  color: var(--text-3);
  font-size: 13px;
}

.nh__foot {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--border);
}

.nh__foot-info {
  flex: 1;
  min-width: 0;
  color: var(--text-3);
  font-size: 12.5px;
}

.nh__foot-info--ask {
  color: var(--text);
}

.nh__btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
}

.nh__btn:hover:not(:disabled) {
  background: var(--surface-2);
}

.nh__btn--primary {
  border-color: transparent;
  background: var(--accent);
  color: var(--accent-fg);
}

.nh__btn--primary:hover:not(:disabled) {
  background: var(--accent);
  filter: brightness(1.08);
}

.nh__btn:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.nh__spin {
  animation: nh-spin 0.9s linear infinite;
}

@keyframes nh-spin {
  to {
    transform: rotate(360deg);
  }
}

.nh__tabs {
  display: flex;
  gap: 4px;
  padding: 8px 12px 0;
}

.nh__tab {
  flex: 1;
  min-height: 44px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.nh__tab[aria-selected='true'] {
  border-color: transparent;
  background: var(--accent-soft);
  color: var(--accent-ink);
}

/* Celular: lista de versões em faixa rolável no topo, comparação por abas. */
@media (max-width: 640px) {
  .nh {
    height: calc(100dvh - 40px);
  }

  .nh__body {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
  }

  .nh__list {
    display: flex;
    gap: 6px;
    overflow-x: auto;
    overflow-y: hidden;
    border-right: none;
    border-bottom: 1px solid var(--border);
  }

  .nh__group {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: 4px;
  }

  .nh__group + .nh__group {
    margin-top: 0;
  }

  .nh__day {
    padding: 0 4px;
    white-space: nowrap;
  }

  .nh__version {
    width: auto;
    min-height: 44px;
    white-space: nowrap;
  }

  .nh__version-title {
    display: none;
  }

  .nh__compare {
    display: flex;
    flex-direction: column;
  }

  .nh__pane {
    flex: 1;
  }

  .nh__pane--now {
    border-left: none;
  }

  .nh__foot {
    flex-wrap: wrap;
  }

  .nh__foot-info {
    flex-basis: 100%;
  }

  .nh__btn {
    min-height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .nh__spin {
    animation: none;
  }
}
</style>
