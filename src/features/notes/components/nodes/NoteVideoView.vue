<script setup lang="ts">
/**
 * Vídeo do YouTube ou do Loom na nota. O iframe é montado só com o id
 * validado e nos dois hosts conhecidos (`videoEmbedUrl`); o YouTube vai pelo
 * domínio sem cookie. A faixa de cima é o lugar de pegar o bloco (o iframe
 * engole o clique) e tem "Abrir" e "Remover".
 */
import { computed, inject } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { ExternalLink, PlaySquare, Trash2 } from 'lucide-vue-next'
import { VIDEO_LABEL, isValidVideo, videoEmbedUrl, videoWatchUrl, type VideoProvider } from '../../extensions/video'
import { NOTE_VIEW_CONTEXT } from '../../note-view-context'

const props = defineProps(nodeViewProps)
const ctx = inject(NOTE_VIEW_CONTEXT, null)

const provider = computed(() => props.node.attrs.provider as VideoProvider)
const id = computed(() => props.node.attrs.videoId as string)
const start = computed(() => (props.node.attrs.start as number | null) ?? null)
const valid = computed(() => isValidVideo(provider.value, id.value))
const label = computed(() => VIDEO_LABEL[provider.value] ?? 'Vídeo')
const editable = computed(() => !ctx?.readOnly.value && props.editor.isEditable)
</script>

<template>
  <NodeViewWrapper class="note-video" :class="{ 'is-selected': selected }" data-testid="note-video" :data-provider="provider">
    <div class="note-video__bar" contenteditable="false" data-drag-handle>
      <PlaySquare :size="14" aria-hidden="true" />
      <span class="note-video__label">{{ label }}</span>
      <a
        v-if="valid"
        class="note-video__act"
        :href="videoWatchUrl(provider, id, start)"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="`Abrir em outra aba: ${label}`"
        title="Abrir em outra aba"
      >
        <ExternalLink :size="14" aria-hidden="true" />
      </a>
      <button
        v-if="editable"
        type="button"
        class="note-video__act"
        aria-label="Remover o vídeo"
        title="Remover"
        @click="deleteNode"
      >
        <Trash2 :size="14" aria-hidden="true" />
      </button>
    </div>
    <div v-if="valid" class="note-video__frame" contenteditable="false">
      <iframe
        :src="videoEmbedUrl(provider, id, start)"
        :title="label"
        loading="lazy"
        allow="fullscreen; picture-in-picture; encrypted-media"
        allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"
      />
    </div>
  </NodeViewWrapper>
</template>
