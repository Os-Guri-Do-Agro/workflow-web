<script setup lang="ts">
/**
 * Arquivo solto na nota (PDF, planilha...): chip com nome e tamanho que abre
 * no visualizador do app (URL assinada nova a cada abertura, porque o Drive é
 * privado). Enquanto sobe, mostra o progresso.
 */
import { computed, defineAsyncComponent, ref } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { Loader2, Paperclip } from 'lucide-vue-next'
import type { ViewerFile } from '@/components/ui/FileViewer.vue'
import driveService from '@/service/drive/drive-service'
import { uploadProgress } from '../../composables/note-uploads'
import { formatBytes } from '../../note-upload-rules'

// O visualizador só desce quando alguém abre o arquivo.
const FileViewer = defineAsyncComponent(() => import('@/components/ui/FileViewer.vue'))

const props = defineProps(nodeViewProps)

const uploadId = computed(() => (props.node.attrs.uploadId as string | null) ?? null)
const progress = computed(() => (uploadId.value ? (uploadProgress.get(uploadId.value) ?? 0) : 100))
const name = computed(() => (props.node.attrs.name as string | null) ?? 'Arquivo')
const size = computed(() => formatBytes(Number(props.node.attrs.size) || 0))
const driveId = computed(() => (props.node.attrs.driveId as string | null) ?? null)

const open = ref(false)
const items = computed<ViewerFile[]>(() => [
  { filename: name.value, mimeType: (props.node.attrs.mime as string | null) ?? null, size: Number(props.node.attrs.size) || null },
])

async function resolveUrl() {
  if (!driveId.value) throw new Error('sem arquivo')
  return { url: await driveService.fileUrl(driveId.value) }
}

function onOpen(event: MouseEvent) {
  event.preventDefault()
  if (!uploadId.value && driveId.value) open.value = true
}
</script>

<template>
  <NodeViewWrapper as="span" class="note-file" :class="{ 'is-uploading': !!uploadId, 'is-selected': selected }" data-testid="note-file">
    <button
      type="button"
      class="note-file__body"
      contenteditable="false"
      :aria-label="uploadId ? `Enviando ${name}, ${progress}%` : `Abrir ${name}`"
      :disabled="!!uploadId || !driveId"
      @click="onOpen"
    >
      <Loader2 v-if="uploadId" :size="13" class="note-file__spin" aria-hidden="true" />
      <Paperclip v-else :size="13" aria-hidden="true" />
      <span class="note-file__name">{{ name }}</span>
      <span class="note-file__meta">{{ uploadId ? `${progress}%` : size }}</span>
    </button>
    <FileViewer v-if="open" :items="items" :start-index="0" :resolve-url="resolveUrl" @close="open = false" />
  </NodeViewWrapper>
</template>
