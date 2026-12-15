<script setup lang="ts">
/**
 * Sumário dentro do texto ("/sumário"): a lista dos títulos da nota, ao vivo.
 * O HTML gravado guarda só o lugar dele (`<div data-type="toc">`).
 */
import { computed, inject } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { ListTree } from 'lucide-vue-next'
import { NOTE_VIEW_CONTEXT } from '../../note-view-context'
import type { TocItem } from '../../composables/useNoteEditor'

defineProps(nodeViewProps)
const ctx = inject(NOTE_VIEW_CONTEXT, null)
const items = computed<TocItem[]>(() => ctx?.toc.value ?? [])

function go(item: TocItem) {
  ctx?.scrollToHeading(item)
}
</script>

<template>
  <NodeViewWrapper class="note-toc-block" :class="{ 'is-selected': selected }" data-testid="note-toc-block">
    <nav contenteditable="false" aria-label="Sumário da nota">
      <p class="note-toc-block__title">
        <ListTree :size="14" aria-hidden="true" />
        Sumário
      </p>
      <ol v-if="items.length" class="note-toc-block__list">
        <li v-for="item in items" :key="item.id" :style="{ paddingLeft: `${(item.level - 1) * 14}px` }">
          <a :href="`#${item.id}`" @click.prevent="go(item)">{{ item.text }}</a>
        </li>
      </ol>
      <p v-else class="note-toc-block__empty">Os títulos da nota aparecem aqui.</p>
    </nav>
  </NodeViewWrapper>
</template>
