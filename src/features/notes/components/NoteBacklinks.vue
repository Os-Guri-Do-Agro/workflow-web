<script setup lang="ts">
/**
 * "Mencionada em" (spec notas-v2-deliciosa, item 14): as notas que ligam a
 * esta (chip `[[` ou link para `/notes/<id>`), no fim da nota. Só as que a
 * pessoa pode ler (regra da API). Sem nenhuma, não ocupa espaço; carregando
 * ou com erro, também não (é um complemento, não pode empurrar o texto).
 *
 * Uso no fim do editor: `<NoteBacklinks :note-id="noteId" />`.
 * Ganchos: `note-backlinks`, `note-backlink` (com `data-note-id`).
 */
import { computed, ref } from 'vue'
import { FileText, Link2 } from 'lucide-vue-next'
import { relativeTime } from '@/utils/relative-time'
import { useNoteBacklinks } from '../composables/useNotes'

const props = defineProps<{
  noteId: string | null | undefined
}>()

/** Até 5 à vista; o resto atrás de "Ver todas". */
const VISIBLE = 5

const { data } = useNoteBacklinks(() => props.noteId)
const expanded = ref(false)

const items = computed(() => data.value ?? [])
const shown = computed(() => (expanded.value ? items.value : items.value.slice(0, VISIBLE)))
</script>

<template>
  <section v-if="items.length" class="nbl" data-testid="note-backlinks" aria-labelledby="note-backlinks-title">
    <h2 id="note-backlinks-title" class="nbl__title">
      <Link2 :size="14" aria-hidden="true" />
      Mencionada em
      <span class="nbl__count">{{ items.length }}</span>
    </h2>
    <ul class="nbl__list">
      <li v-for="item in shown" :key="item.id">
        <RouterLink
          :to="`/notes/${item.id}`"
          class="nbl__item"
          data-testid="note-backlink"
          :data-note-id="item.id"
        >
          <span class="nbl__glyph" aria-hidden="true">
            <template v-if="item.emoji">{{ item.emoji }}</template>
            <FileText v-else :size="14" />
          </span>
          <span class="nbl__text">
            <span class="nbl__name">{{ item.title || 'Sem título' }}</span>
            <span v-if="item.snippet" class="nbl__snippet">{{ item.snippet }}</span>
          </span>
          <span class="nbl__when">{{ relativeTime(item.updatedAt) }}</span>
        </RouterLink>
      </li>
    </ul>
    <button
      v-if="items.length > VISIBLE"
      type="button"
      class="nbl__more"
      :aria-expanded="expanded"
      @click="expanded = !expanded"
    >
      {{ expanded ? 'Mostrar menos' : `Ver todas (${items.length})` }}
    </button>
  </section>
</template>

<style scoped>
.nbl {
  margin-top: 40px;
  padding-top: 16px;
  border-top: 1px solid var(--border);
}

.nbl__title {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 8px;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 650;
}

.nbl__count {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.nbl__list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.nbl__item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  color: var(--text);
  text-decoration: none;
  transition: background var(--motion-fast) var(--motion-ease);
}

.nbl__item:hover {
  background: var(--surface-2);
}

.nbl__item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.nbl__glyph {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  color: var(--text-3);
  font-size: 14px;
  line-height: 1;
}

.nbl__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.nbl__name,
.nbl__snippet {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nbl__name {
  font-size: 13px;
  font-weight: 550;
}

.nbl__snippet {
  color: var(--text-3);
  font-size: 12px;
}

.nbl__when {
  flex-shrink: 0;
  color: var(--text-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.nbl__more {
  margin-top: 4px;
  padding: 6px 8px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.nbl__more:hover {
  background: var(--surface-2);
}

@media (max-width: 640px) {
  .nbl__item {
    min-height: 48px;
  }

  .nbl__more {
    min-height: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .nbl__item {
    transition-duration: 1ms;
  }
}
</style>
