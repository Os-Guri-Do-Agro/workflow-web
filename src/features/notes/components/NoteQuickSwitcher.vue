<script setup lang="ts">
/**
 * "Ir para nota" (spec notas-v2-deliciosa, item 15): Ctrl+P (Cmd+P) na tela de
 * notas e na nota aberta. Busca no título e no TEXTO, com o termo destacado
 * no título e no trecho; sem busca, as recentes. Tudo pelo teclado.
 *
 * - Responde na hora pelos títulos da lista em cache (`matchTitles`) e troca
 *   pelo resultado da API (título + texto, sem acento, com trecho) assim que
 *   ele chega. Cada tecla cancela o pedido anterior.
 * - "Recentes": as abertas por último (`notes.recent`, por aparelho) e, para
 *   completar, as editadas por último.
 * - Enter abre; Ctrl+Enter abre em outra aba; "Criar nota" no fim da lista
 *   cria com o texto digitado como título.
 *
 * Montar uma vez por tela (`NotesView` e `NoteEditorView`): o atalho mora aqui
 * e só vale enquanto o componente está montado. Ganchos de roteiro:
 * `note-switcher`, `note-switcher-input`, `note-switcher-item` (com
 * `data-note-id`) e `note-switcher-create`.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { CornerDownLeft, FileText, Loader2, Plus, Search, Users } from 'lucide-vue-next'
import notesService from '@/service/notes/notes-service'
import { getApiErrorMessage } from '@/service/api'
import { useToast } from '@/composables/useToast'
import { safeStorage } from '@/utils/safe-storage'
import { relativeTime } from '@/utils/relative-time'
import { noteKeys } from '../composables/useNotes'
import {
  RECENT_NOTES_KEY,
  highlightSegments,
  matchTitles,
  parseRecents,
  pushRecent,
  recentNotes,
  searchTerms,
} from '../note-search'
import type { NoteListRow } from '../organize-types'

const router = useRouter()
const route = useRoute()
const queryClient = useQueryClient()
const { error: showError } = useToast()

const open = ref(false)
const query = ref('')
const selected = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)
const serverHits = ref<NoteListRow[] | null>(null)
const searching = ref(false)
const creating = ref(false)
const recents = ref<string[]>(parseRecents(safeStorage.getItem(RECENT_NOTES_KEY)))

/** A lista sem filtro: a mesma chave da tela de notas (já em cache lá). */
const { data: allNotes, isPending: listPending } = useQuery({
  queryKey: noteKeys.list({}),
  queryFn: () => notesService.getNotes({}),
  enabled: open,
  staleTime: 1000 * 30,
})

const terms = computed(() => searchTerms(query.value))

type Row = { note: NoteListRow; snippet: string | null }

const rows = computed<Row[]>(() => {
  const list = allNotes.value ?? []
  if (!terms.value.length) {
    return recentNotes(list, recents.value, 8).map((note) => ({ note, snippet: null }))
  }
  if (serverHits.value) return serverHits.value.map((note) => ({ note, snippet: note.snippet ?? null }))
  return matchTitles(list, query.value, 8).map((note) => ({ note, snippet: null }))
})

/** "Criar nota" aparece com texto digitado e nenhum título igual. */
const canCreate = computed(() => {
  const title = query.value.trim()
  if (!title) return false
  return !rows.value.some((r) => (r.note.title || '').trim().toLowerCase() === title.toLowerCase())
})
const total = computed(() => rows.value.length + (canCreate.value ? 1 : 0))
const sectionLabel = computed(() => (terms.value.length ? 'Notas' : 'Recentes'))

// ── Busca na API (com cancelamento) ──────────────────────────────────────────
let timer: ReturnType<typeof setTimeout> | null = null
let controller: AbortController | null = null

function cancelSearch() {
  if (timer) clearTimeout(timer)
  timer = null
  controller?.abort()
  controller = null
}

watch(query, (value) => {
  selected.value = 0
  cancelSearch()
  serverHits.value = null
  const q = value.trim()
  if (!searchTerms(q).length) {
    searching.value = false
    return
  }
  searching.value = true
  timer = setTimeout(async () => {
    const ctrl = new AbortController()
    controller = ctrl
    try {
      const hits = await notesService.searchNotes(q, 20, ctrl.signal)
      if (controller === ctrl) serverHits.value = hits
    } catch {
      // Cancelado ou sem rede: fica o resultado local pelos títulos.
    } finally {
      if (controller === ctrl) {
        searching.value = false
        controller = null
      }
    }
  }, 140)
})

// ── Abrir e fechar ───────────────────────────────────────────────────────────

function show() {
  if (open.value) {
    inputRef.value?.select()
    return
  }
  recents.value = parseRecents(safeStorage.getItem(RECENT_NOTES_KEY))
  open.value = true
  query.value = ''
  selected.value = 0
  void nextTick(() => inputRef.value?.focus())
}

function close() {
  open.value = false
  cancelSearch()
  searching.value = false
  serverHits.value = null
}

function toggle() {
  if (open.value) close()
  else show()
}

function remember(id: string) {
  recents.value = pushRecent(recents.value, id)
  safeStorage.setItem(RECENT_NOTES_KEY, JSON.stringify(recents.value))
}

function openNote(id: string, newTab = false) {
  remember(id)
  close()
  if (newTab) {
    window.open(router.resolve(`/notes/${id}`).href, '_blank', 'noopener')
    return
  }
  void router.push(`/notes/${id}`)
}

async function createNote() {
  const title = query.value.trim()
  if (!title || creating.value) return
  creating.value = true
  try {
    const note = await notesService.createNote({ title, content: '' })
    void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
    openNote(note.id)
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível criar a nota'))
  } finally {
    creating.value = false
  }
}

function runSelected(newTab = false) {
  const row = rows.value[selected.value]
  if (row) openNote(row.note.id, newTab)
  else if (canCreate.value && selected.value === rows.value.length) void createNote()
}

function move(delta: number) {
  if (!total.value) return
  selected.value = (selected.value + delta + total.value) % total.value
  void nextTick(() =>
    listRef.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }),
  )
}

function onInputKey(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    move(1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    move(-1)
  } else if (event.key === 'Enter') {
    event.preventDefault()
    runSelected(event.ctrlKey || event.metaKey)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

/** Ctrl+P / Cmd+P (sem Shift/Alt): o "imprimir" do navegador não abre aqui. */
function onHotkey(event: KeyboardEvent) {
  if (event.key.toLowerCase() !== 'p' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
  event.preventDefault()
  event.stopPropagation()
  show()
}

// A nota aberta pela rota conta como "recente" (o editor não precisa saber disto).
watch(
  () => (route.name === 'note-editor' ? String(route.params.id ?? '') : ''),
  (id) => {
    if (id && id !== 'new') remember(id)
  },
  { immediate: true },
)

onMounted(() => window.addEventListener('keydown', onHotkey, true))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onHotkey, true)
  cancelSearch()
})

const optionId = (i: number) => `note-switcher-opt-${i}`

defineExpose({ open: show, close, toggle })
</script>

<template>
  <Teleport to="body">
    <Transition name="ux-fade">
      <div v-if="open" class="nqs-overlay" @mousedown.self="close">
        <div
          class="nqs"
          role="dialog"
          aria-modal="true"
          aria-label="Ir para nota"
          data-testid="note-switcher"
        >
          <div class="nqs__input-row">
            <Search :size="16" class="nqs__icon" aria-hidden="true" />
            <input
              ref="inputRef"
              v-model="query"
              class="nqs__input"
              type="text"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded="true"
              aria-controls="note-switcher-list"
              :aria-activedescendant="total ? optionId(selected) : undefined"
              placeholder="Ir para nota: título ou texto"
              autocomplete="off"
              spellcheck="false"
              enterkeyhint="go"
              data-testid="note-switcher-input"
              @keydown="onInputKey"
            />
            <Loader2 v-if="searching" :size="14" class="nqs__spin" aria-hidden="true" />
            <button type="button" class="nqs__cancel" @click="close">Cancelar</button>
          </div>

          <div id="note-switcher-list" ref="listRef" class="nqs__list" role="listbox" aria-label="Notas">
            <p v-if="rows.length" class="nqs__section">{{ sectionLabel }}</p>
            <div
              v-for="(row, i) in rows"
              :id="optionId(i)"
              :key="row.note.id"
              class="nqs__item"
              role="option"
              :aria-selected="i === selected"
              data-testid="note-switcher-item"
              :data-note-id="row.note.id"
              @mousemove="selected = i"
              @mousedown.prevent
              @click="openNote(row.note.id, $event.ctrlKey || $event.metaKey)"
            >
              <span class="nqs__glyph" aria-hidden="true">
                <template v-if="row.note.emoji">{{ row.note.emoji }}</template>
                <FileText v-else :size="15" />
              </span>
              <span class="nqs__text">
                <span class="nqs__title">
                  <span
                    v-for="(seg, k) in highlightSegments(row.note.title || 'Sem título', terms)"
                    :key="k"
                    :class="{ nqs__hit: seg.hit }"
                  >{{ seg.text }}</span>
                </span>
                <span v-if="row.snippet" class="nqs__snippet">
                  <span
                    v-for="(seg, k) in highlightSegments(row.snippet, terms)"
                    :key="k"
                    :class="{ nqs__hit: seg.hit }"
                  >{{ seg.text }}</span>
                </span>
              </span>
              <span class="nqs__meta">
                <Users
                  v-if="row.note.accessLevel && row.note.accessLevel !== 'OWNER'"
                  :size="12"
                  :aria-label="`Compartilhada por ${row.note.owner?.name ?? 'outra pessoa'}`"
                />
                {{ relativeTime(row.note.updatedAt) }}
              </span>
              <CornerDownLeft v-if="i === selected" :size="12" class="nqs__enter" aria-hidden="true" />
            </div>

            <div
              v-if="canCreate"
              :id="optionId(rows.length)"
              class="nqs__item nqs__item--create"
              role="option"
              :aria-selected="selected === rows.length"
              data-testid="note-switcher-create"
              @mousemove="selected = rows.length"
              @mousedown.prevent
              @click="createNote"
            >
              <span class="nqs__glyph" aria-hidden="true">
                <Loader2 v-if="creating" :size="15" class="nqs__spin" />
                <Plus v-else :size="15" />
              </span>
              <span class="nqs__text">
                <span class="nqs__title">Criar nota "{{ query.trim() }}"</span>
              </span>
              <CornerDownLeft v-if="selected === rows.length" :size="12" class="nqs__enter" aria-hidden="true" />
            </div>

            <p v-if="!rows.length && !canCreate" class="nqs__empty">
              {{ listPending ? 'Carregando notas...' : 'Nenhuma nota ainda.' }}
            </p>
            <p v-else-if="terms.length && !rows.length && !searching" class="nqs__empty">
              Nenhuma nota com "{{ query.trim() }}".
            </p>
          </div>

          <footer class="nqs__foot">
            <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
            <span><kbd>Enter</kbd> abrir</span>
            <span><kbd>Ctrl</kbd><kbd>Enter</kbd> nova aba</span>
            <span><kbd>Esc</kbd> fechar</span>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.nqs-overlay {
  position: fixed;
  inset: 0;
  z-index: 9998;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 12vh;
  background: var(--scrim);
}

.nqs {
  display: flex;
  flex-direction: column;
  width: 640px;
  max-width: calc(100% - 32px);
  max-height: min(560px, 76vh);
  overflow: hidden;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-overlay);
}

.nqs__input-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border);
}

.nqs__icon {
  flex-shrink: 0;
  color: var(--text-3);
}

.nqs__input {
  flex: 1;
  min-width: 0;
  background: transparent;
  border: none;
  outline: none;
  color: var(--text);
  caret-color: var(--accent);
  font: inherit;
  font-size: 14px;
}

.nqs__input::placeholder {
  color: var(--text-4);
}

.nqs__spin {
  flex-shrink: 0;
  color: var(--text-3);
  animation: nqs-spin 0.9s linear infinite;
}

@keyframes nqs-spin {
  to {
    transform: rotate(360deg);
  }
}

/* "Cancelar" só no celular (sem Esc no teclado virtual). */
.nqs__cancel {
  display: none;
}

.nqs__list {
  flex: 1;
  overflow-y: auto;
  padding: 4px 6px 6px;
  overscroll-behavior: contain;
}

.nqs__section {
  margin: 0;
  padding: 8px 8px 4px;
  color: var(--text-4);
  font-size: 12px;
  font-weight: 700;
}

.nqs__item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.nqs__item[aria-selected='true'] {
  background: var(--accent-soft);
}

.nqs__glyph {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  color: var(--text-3);
  font-size: 14px;
  line-height: 1;
}

.nqs__item[aria-selected='true'] .nqs__glyph {
  color: var(--accent-ink);
}

.nqs__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.nqs__title,
.nqs__snippet {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nqs__title {
  color: var(--text);
  font-size: 13px;
  font-weight: 550;
}

.nqs__snippet {
  color: var(--text-3);
  font-size: 12px;
}

.nqs__hit {
  background: color-mix(in srgb, var(--warn) 30%, transparent);
  color: var(--text);
  border-radius: 2px;
}

.nqs__meta {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
  color: var(--text-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.nqs__enter {
  flex-shrink: 0;
  color: var(--text-3);
}

.nqs__item--create .nqs__title {
  color: var(--text-2);
  font-weight: 500;
}

.nqs__empty {
  margin: 0;
  padding: 18px 10px;
  color: var(--text-3);
  font-size: 12.5px;
  text-align: center;
}

.nqs__foot {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  padding: 8px 14px;
  border-top: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 11px;
}

.nqs__foot kbd {
  margin-right: 3px;
  padding: 0 4px;
  border: 1px solid var(--border);
  border-radius: 3px;
  background: var(--surface);
  font-family: var(--font-mono);
  font-size: 10px;
}

@media (max-width: 640px) {
  .nqs-overlay {
    padding: 0;
    align-items: stretch;
    background: var(--surface);
  }

  .nqs {
    width: 100%;
    max-width: none;
    max-height: none;
    border: none;
    border-radius: 0;
    box-shadow: none;
  }

  .nqs__input-row {
    padding: calc(6px + env(safe-area-inset-top)) 14px 6px;
    min-height: 56px;
  }

  /* 16 px: abaixo disso o Safari do iPhone dá zoom ao focar. */
  .nqs__input {
    min-height: 44px;
    font-size: 16px;
  }

  .nqs__cancel {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 6px;
    border: none;
    background: transparent;
    color: var(--accent-ink);
    font: inherit;
    font-size: 15px;
    font-weight: 600;
    cursor: pointer;
  }

  .nqs__item {
    min-height: 48px;
  }

  .nqs__foot {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .nqs__spin {
    animation: none;
  }
}
</style>
