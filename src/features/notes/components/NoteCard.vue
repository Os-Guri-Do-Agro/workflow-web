<script setup lang="ts">
/**
 * Card de nota da listagem. Arrastável para dentro de uma pasta (ou para a
 * Lixeira) e com fixar e mandar para a lixeira direto aqui.
 *
 * Com busca (spec notas-v2, item 16): o termo aparece destacado no título e,
 * quando a nota casou pelo TEXTO, o trecho com o termo entra no lugar da
 * prévia. Destaque por `v-for` de pedaços, nunca `v-html`.
 */
import { computed } from 'vue'
import { Pin, Trash2, Users } from 'lucide-vue-next'
import { stripHtmlPreview } from '@/utils/html-preview'
import { highlightSegments } from '../note-search'
import type { NoteListItem, NoteViewMode } from '../types'

const props = defineProps<{
  note: NoteListItem & { snippet?: string | null }
  mode: NoteViewMode
  /** Termos da busca (já dobrados, de `searchTerms`), para destacar. */
  terms?: string[]
}>()

const emit = defineEmits<{
  open: [string]
  togglePin: [NoteListItem]
  tag: [string]
  trash: [NoteListItem]
}>()

const preview = computed(
  () => props.note.preview || stripHtmlPreview(props.note.content ?? '') || 'Nota vazia',
)

const terms = computed(() => props.terms ?? [])
const titleSegs = computed(() => highlightSegments(props.note.title || 'Sem título', terms.value))
/** Achou no texto: o trecho com o termo; senão, a prévia de sempre. */
const bodySegs = computed(() =>
  props.note.snippet && terms.value.length
    ? highlightSegments(props.note.snippet, terms.value)
    : [{ text: preview.value, hit: false }],
)

/** Compartilhada COMIGO (não sou o dono). */
const sharedWithMe = computed(
  () => !!props.note.accessLevel && props.note.accessLevel !== 'OWNER',
)

const updatedLabel = computed(() =>
  new Date(props.note.updatedAt).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
  }),
)

/** Delete com o card em foco manda para a lixeira (com Desfazer). Backspace não. */
function onKey(event: KeyboardEvent) {
  if (event.key !== 'Delete' || sharedWithMe.value) return
  event.preventDefault()
  emit('trash', props.note)
}

function onDragStart(event: DragEvent) {
  event.dataTransfer?.setData('text/note-id', props.note.id)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}
</script>

<template>
  <article
    class="card"
    :class="[`card--${mode}`, { 'card--accent': !!note.noteColor }]"
    :style="note.noteColor ? { '--card-accent': note.noteColor } : undefined"
    draggable="true"
    tabindex="0"
    role="button"
    :aria-label="`Abrir nota ${note.title}`"
    data-testid="note-card"
    :data-note-id="note.id"
    @click="emit('open', note.id)"
    @keydown.enter="emit('open', note.id)"
    @keydown.self="onKey"
    @dragstart="onDragStart"
  >
    <img v-if="note.coverImage && mode === 'grid'" :src="note.coverImage" alt="" class="card__cover" />

    <div class="card__head">
      <span v-if="note.emoji" class="card__emoji" aria-hidden="true">{{ note.emoji }}</span>
      <h3 class="card__title">
        <span
          v-for="(seg, i) in titleSegs"
          :key="i"
          :class="{ 'card__hit': seg.hit }"
        >{{ seg.text }}</span>
      </h3>
      <button
        v-if="!sharedWithMe"
        type="button"
        class="card__pin"
        :class="{ 'card__pin--on': note.isPinned }"
        :aria-pressed="note.isPinned"
        :aria-label="note.isPinned ? 'Desafixar nota' : 'Fixar nota'"
        @click.stop="emit('togglePin', note)"
      >
        <Pin :size="13" />
      </button>
      <button
        v-if="!sharedWithMe"
        type="button"
        class="card__pin card__trash"
        aria-label="Mover para a lixeira"
        title="Mover para a lixeira"
        data-testid="note-card-trash"
        @click.stop="emit('trash', note)"
      >
        <Trash2 :size="13" />
      </button>
    </div>

    <p class="card__preview" :class="{ 'card__preview--snippet': !!note.snippet && terms.length }" data-testid="note-card-preview">
      <span
        v-for="(seg, i) in bodySegs"
        :key="i"
        :class="{ 'card__hit': seg.hit }"
      >{{ seg.text }}</span>
    </p>

    <footer class="card__foot">
      <span class="card__date">{{ updatedLabel }}</span>
      <span
        v-if="sharedWithMe"
        class="card__shared"
        :title="`Compartilhada por ${note.owner?.name ?? 'outro usuário'}`"
      >
        <Users :size="11" />
        {{ note.owner?.name ?? 'Compartilhada' }}
      </span>
      <span v-if="note.tags?.length" class="card__tags">
        <button
          v-for="tag in note.tags.slice(0, 3)"
          :key="tag"
          type="button"
          class="card__tag"
          @click.stop="emit('tag', tag)"
        >
          {{ tag }}
        </button>
      </span>
    </footer>
  </article>
</template>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  cursor: pointer;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    transform var(--motion-fast) var(--motion-ease),
    box-shadow var(--motion-fast) var(--motion-ease);
}

.card:hover {
  border-color: var(--border-strong);
  transform: translateY(-2px);
  box-shadow: var(--shadow);
}

.card:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.card--accent {
  border-left: 3px solid var(--card-accent);
}

.card--list {
  flex-direction: row;
  align-items: center;
  gap: 14px;
  padding: 10px 14px;
  border-radius: var(--radius);
}

.card--list .card__head {
  width: 240px;
  flex-shrink: 0;
}

.card--list .card__preview {
  flex: 1;
  -webkit-line-clamp: 1;
  line-clamp: 1;
  margin: 0;
}

.card--list .card__foot {
  margin-top: 0;
}

.card__cover {
  width: calc(100% + 28px);
  height: 96px;
  margin: -14px -14px 2px;
  object-fit: cover;
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
}

.card__head {
  display: flex;
  align-items: center;
  gap: 7px;
}

.card__emoji {
  font-size: 15px;
  line-height: 1;
}

.card__title {
  flex: 1;
  margin: 0;
  overflow: hidden;
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: -0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card__pin {
  display: inline-flex;
  flex-shrink: 0;
  padding: 4px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-4);
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--motion-fast) var(--motion-ease);
}

.card:hover .card__pin,
.card:focus-within .card__pin,
.card__pin--on {
  opacity: 1;
}

.card__pin--on {
  color: var(--accent);
}

.card__pin:hover {
  background: var(--surface-2);
  color: var(--text);
}

.card__trash:hover {
  color: var(--err);
}

/* Termo da busca: marca-texto discreto, legível no claro e no escuro. */
.card__hit {
  background: color-mix(in srgb, var(--warn) 30%, transparent);
  color: var(--text);
  border-radius: 2px;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--warn) 30%, transparent);
}

.card__preview--snippet {
  color: var(--text-2);
}

.card__preview {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  margin: 0;
  overflow: hidden;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.55;
}

.card__foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 4px;
}

.card__date {
  color: var(--text-4);
  font-size: 11px;
  white-space: nowrap;
}

.card__shared {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 130px;
  overflow: hidden;
  color: var(--accent);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.card__shared svg {
  flex-shrink: 0;
}

.card__tags {
  display: flex;
  gap: 4px;
  overflow: hidden;
}

.card__tag {
  padding: 2px 7px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-3);
  font-family: inherit;
  font-size: 10.5px;
  white-space: nowrap;
  cursor: pointer;
}

.card__tag:hover {
  border-color: var(--accent);
  color: var(--accent);
}

/* Celular (spec v2-celular-roadmap-notas, C2): mais notas por tela. Duas
   linhas de prévia em vez de três e menos respiro; o card não "sobe" no toque. */
@media (max-width: 640px) {
  .card {
    gap: 6px;
    padding: 12px;
    border-radius: var(--radius);
  }

  .card:hover {
    transform: none;
    box-shadow: none;
  }

  .card__preview {
    -webkit-line-clamp: 2;
    line-clamp: 2;
    font-size: 13px;
    line-height: 1.5;
  }

  .card__cover {
    width: calc(100% + 24px);
    height: 80px;
    margin: -12px -12px 2px;
    border-radius: var(--radius) var(--radius) 0 0;
  }
}

/* Toque não tem hover: o fixar ficava invisível e mesmo assim tocável. À vista
   (apagado quando não fixada) e com alvo de 44px sem engordar o card. */
@media (hover: none) {
  .card__pin {
    position: relative;
    opacity: 1;
  }

  .card__pin::after {
    content: '';
    position: absolute;
    inset: -10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card {
    transition-duration: 1ms;
  }
  .card:hover {
    transform: none;
  }
}
</style>
