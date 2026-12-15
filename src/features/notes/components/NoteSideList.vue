<script setup lang="ts">
/**
 * Lista de notas ao lado do editor (spec notas-a-vista-e-atualizacao, B6).
 *
 * Estilo Apple Notes/Bear: em tela larga a pessoa troca de nota sem voltar para
 * `/notes`. Quem decide quando mostrar (a partir de 1180 px, fora do modo
 * imersivo, preferência `notes.sideList`) é o pai; aqui só há a lista, com
 * largura fixa de 272 px e altura de 100%.
 *
 * - Dados: a mesma consulta sem filtro da tela de notas (`useNotesList`), então
 *   já vem do cache. A busca é LOCAL (título + trecho, sem acento).
 * - Trocar de nota é navegação de rota (`<a href>`): o editor grava antes de
 *   sair, "abrir em nova aba" e o pré-carregamento de links continuam valendo.
 * - Teclado: no campo de busca, setas movem o destaque, Enter abre, Esc limpa.
 *
 * Ganchos de roteiro: `note-side-list`, `note-side-search`, `note-side-item`
 * (com `data-id`, e `data-active="true"` na aberta), `note-side-new`,
 * `note-side-collapse`.
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { Plus, PanelLeftClose, Search } from 'lucide-vue-next'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useNotesList } from '../composables/useNotes'
import { fold, searchTerms } from '../note-search'
import type { NoteListItem } from '../types'

const props = defineProps<{
  /** Nota aberta no editor (`null` na nota nova). */
  activeId: string | null
}>()

const emit = defineEmits<{
  /** A pessoa clicou em recolher a lista. */
  collapse: []
}>()

const router = useRouter()

const { data, isPending, isError, refetch } = useNotesList(() => ({}))

const rootRef = ref<HTMLElement | null>(null)
const query = ref('')
/** Índice do destaque de teclado na lista visível; -1 = nenhum. */
const cursor = ref(-1)

/** `GET /notes` devolve array; aceita também objeto paginado (`items`/`notes`). */
const notes = computed<NoteListItem[]>(() => {
  const raw: unknown = data.value
  if (Array.isArray(raw)) return raw as NoteListItem[]
  if (raw && typeof raw === 'object') {
    const obj = raw as { items?: unknown; notes?: unknown; data?: unknown }
    for (const candidate of [obj.items, obj.notes, obj.data]) {
      if (Array.isArray(candidate)) return candidate as NoteListItem[]
    }
  }
  return []
})

const byRecent = (a: NoteListItem, b: NoteListItem) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)

const terms = computed(() => searchTerms(query.value))

const filtered = computed(() => {
  if (!terms.value.length) return notes.value
  return notes.value.filter((note) => {
    const haystack = fold(`${note.title || 'Sem título'} ${note.preview ?? ''}`)
    return terms.value.every((term) => haystack.includes(term))
  })
})

const pinned = computed(() => filtered.value.filter((n) => n.isPinned).sort(byRecent))
const recent = computed(() => filtered.value.filter((n) => !n.isPinned).sort(byRecent))
/** Ordem exata em que as linhas aparecem (base do destaque de teclado). */
const flat = computed(() => [...pinned.value, ...recent.value])

const showSkeleton = computed(() => isPending.value && !notes.value.length)
const showError = computed(() => isError.value && !notes.value.length)
const showEmptySearch = computed(
  () => !showSkeleton.value && !showError.value && terms.value.length > 0 && !flat.value.length,
)

watch(query, () => {
  cursor.value = -1
})

// ── Data curta ───────────────────────────────────────────────────────────────

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dayMonthFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
const fullFmt = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

/** Hoje "14:32"; neste ano "15 dez"; antes disso "15/12/2025". */
function shortDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  if (date.toDateString() === now.toDateString()) return timeFmt.format(date)
  if (date.getFullYear() === now.getFullYear()) {
    const parts = dayMonthFmt.formatToParts(date)
    const day = parts.find((p) => p.type === 'day')?.value ?? ''
    const month = (parts.find((p) => p.type === 'month')?.value ?? '').replace('.', '')
    return `${day} ${month}`
  }
  return fullFmt.format(date)
}

// ── Teclado ──────────────────────────────────────────────────────────────────

function onSearchKeydown(event: KeyboardEvent) {
  const count = flat.value.length
  if (event.key === 'ArrowDown' && count) {
    event.preventDefault()
    cursor.value = cursor.value >= count - 1 ? 0 : cursor.value + 1
    scrollTo(`[data-kbd="true"]`)
  } else if (event.key === 'ArrowUp' && count) {
    event.preventDefault()
    cursor.value = cursor.value <= 0 ? count - 1 : cursor.value - 1
    scrollTo(`[data-kbd="true"]`)
  } else if (event.key === 'Enter') {
    const target = flat.value[cursor.value] ?? (terms.value.length ? flat.value[0] : undefined)
    if (target) {
      event.preventDefault()
      router.push(`/notes/${target.id}`)
    }
  } else if (event.key === 'Escape' && query.value) {
    event.preventDefault()
    query.value = ''
  }
}

// ── Rolagem até a nota aberta ────────────────────────────────────────────────

function scrollTo(selector: string) {
  void nextTick(() => {
    rootRef.value?.querySelector<HTMLElement>(selector)?.scrollIntoView({ block: 'nearest' })
  })
}

function scrollToActive() {
  scrollTo('[data-active="true"]')
}

onMounted(scrollToActive)
watch(() => props.activeId, scrollToActive)
// A lista chega depois do primeiro quadro: rola quando as linhas existirem.
watch(showSkeleton, (loading, wasLoading) => {
  if (wasLoading && !loading) scrollToActive()
})

function newNote() {
  router.push('/notes/new')
}
</script>

<template>
  <aside ref="rootRef" class="side-list" data-testid="note-side-list" aria-label="Lista de notas">
    <div class="side-top">
      <label class="side-search">
        <Search :size="13" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          class="side-search-input"
          placeholder="Buscar notas"
          aria-label="Buscar notas"
          autocomplete="off"
          spellcheck="false"
          data-testid="note-side-search"
          @keydown="onSearchKeydown"
        />
      </label>
      <button
        type="button"
        class="side-icon-btn"
        aria-label="Nova nota"
        title="Nova nota"
        data-testid="note-side-new"
        @click="newNote"
      >
        <Plus :size="16" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="side-icon-btn"
        aria-label="Recolher lista de notas"
        title="Recolher lista de notas"
        data-testid="note-side-collapse"
        @click="emit('collapse')"
      >
        <PanelLeftClose :size="16" aria-hidden="true" />
      </button>
    </div>

    <div class="side-scroll">
      <!-- Carregando: 6 linhas com a forma final (mesma altura, nada pula). -->
      <div v-if="showSkeleton" class="side-skeletons" aria-busy="true">
        <div v-for="i in 6" :key="i" class="side-skeleton-row">
          <Skeleton type="block" height="12px" :style="{ width: i % 2 ? '62%' : '48%' }" />
          <Skeleton type="block" height="10px" :style="{ width: i % 3 ? '84%' : '70%' }" />
        </div>
      </div>

      <div v-else-if="showError" class="side-message" role="alert">
        <p>Não deu para carregar as notas</p>
        <button type="button" class="side-retry" @click="refetch()">Tentar de novo</button>
      </div>

      <div v-else-if="showEmptySearch" class="side-message" role="status">
        <p>Nenhuma nota com esse texto</p>
      </div>

      <template v-else>
        <section v-if="pinned.length" class="side-section" aria-label="Fixadas">
          <h2 class="side-label">Fixadas</h2>
          <RouterLink
            v-for="(note, i) in pinned"
            :key="note.id"
            :to="`/notes/${note.id}`"
            class="side-item"
            :class="{ 'is-active': note.id === activeId }"
            :aria-current="note.id === activeId ? 'page' : undefined"
            data-testid="note-side-item"
            :data-id="note.id"
            :data-active="note.id === activeId ? 'true' : undefined"
            :data-kbd="cursor === i ? 'true' : undefined"
          >
            <span class="side-main">
              <span class="side-title">
                <span v-if="note.emoji" class="side-emoji" aria-hidden="true">{{ note.emoji }}</span>
                <span class="side-title-text">{{ note.title || 'Sem título' }}</span>
              </span>
              <span class="side-preview">{{ note.preview }}</span>
            </span>
            <span class="side-date">{{ shortDate(note.updatedAt) }}</span>
          </RouterLink>
        </section>

        <section v-if="recent.length" class="side-section" aria-label="Recentes">
          <h2 class="side-label">Recentes</h2>
          <RouterLink
            v-for="(note, i) in recent"
            :key="note.id"
            :to="`/notes/${note.id}`"
            class="side-item"
            :class="{ 'is-active': note.id === activeId }"
            :aria-current="note.id === activeId ? 'page' : undefined"
            data-testid="note-side-item"
            :data-id="note.id"
            :data-active="note.id === activeId ? 'true' : undefined"
            :data-kbd="cursor === pinned.length + i ? 'true' : undefined"
          >
            <span class="side-main">
              <span class="side-title">
                <span v-if="note.emoji" class="side-emoji" aria-hidden="true">{{ note.emoji }}</span>
                <span class="side-title-text">{{ note.title || 'Sem título' }}</span>
              </span>
              <span class="side-preview">{{ note.preview }}</span>
            </span>
            <span class="side-date">{{ shortDate(note.updatedAt) }}</span>
          </RouterLink>
        </section>
      </template>
    </div>
  </aside>
</template>

<style scoped>
.side-list {
  display: flex;
  flex-direction: column;
  flex: none;
  width: 272px;
  height: 100%;
  min-height: 0;
  background: var(--surface);
  border-right: 1px solid var(--border);
}

/* ── Topo compacto ── */
.side-top {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 8px;
  border-bottom: 1px solid var(--border);
}

.side-search {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  color: var(--text-3);
  background: var(--surface-2);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  transition: border-color var(--motion-fast) var(--motion-ease);
}

.side-search:focus-within {
  border-color: var(--accent);
}

.side-search-input {
  flex: 1;
  min-width: 0;
  padding: 0;
  font: inherit;
  font-size: 13px;
  color: var(--text);
  background: transparent;
  border: 0;
  outline: none;
  appearance: none;
}

.side-search-input::placeholder {
  color: var(--text-3);
}

.side-search-input::-webkit-search-cancel-button {
  display: none;
}

.side-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--text-2);
  background: transparent;
  border: 0;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background-color var(--motion-fast) var(--motion-ease);
}

.side-icon-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.side-icon-btn:focus-visible,
.side-retry:focus-visible,
.side-item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* ── Rolagem e seções ── */
.side-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-bottom: 8px;
}

.side-label {
  margin: 0;
  padding: 10px 12px 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}

/* ── Linha ── */
.side-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  height: 52px;
  padding: 8px 12px;
  box-sizing: border-box;
  color: var(--text);
  text-decoration: none;
  border-radius: 0;
  transition: background-color var(--motion-fast) var(--motion-ease);
}

.side-item:hover,
.side-item[data-kbd='true'] {
  background: var(--surface-2);
}

.side-item.is-active {
  background: var(--accent-soft);
}

.side-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.side-title {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 13px;
  font-weight: 500;
  line-height: 18px;
}

.side-emoji {
  flex: none;
  font-size: 13px;
  line-height: 18px;
}

.side-title-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.side-item.is-active .side-title {
  color: var(--accent-ink);
}

.side-preview {
  overflow: hidden;
  font-size: 12px;
  line-height: 16px;
  color: var(--text-3);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.side-date {
  flex: none;
  padding-top: 2px;
  font-size: 11.5px;
  line-height: 16px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
}

/* ── Estados ── */
.side-skeletons {
  display: flex;
  flex-direction: column;
}

.side-skeleton-row {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  height: 52px;
  padding: 0 12px;
  box-sizing: border-box;
}

.side-message {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 16px 12px;
  font-size: 13px;
  color: var(--text-2);
}

.side-message p {
  margin: 0;
}

.side-retry {
  height: 28px;
  padding: 0 10px;
  font: inherit;
  font-size: 13px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background-color var(--motion-fast) var(--motion-ease);
}

.side-retry:hover {
  background: var(--surface-2);
}
</style>
