<script setup lang="ts">
/**
 * Imagem da nota (spec notas-v2, item 5): prévia e progresso enquanto sobe,
 * largura ajustável (alça à direita, ou P, M e G pelo teclado e pelo toque),
 * legenda opcional e ampliação.
 *
 * - Clique seleciona (é assim que se apaga ou arrasta); duplo clique e o botão
 *   "Ampliar" abrem a imagem grande. Só leitura: um clique já amplia.
 * - Imagem do Drive: a URL gravada vence em ~1 h. A tela usa a URL nova do
 *   Drive pelo id (`previewUrlFor`/`renewPreviewUrl`) e NÃO mexe no documento:
 *   abrir a nota não pode virar gravação.
 * - A largura grava no `width` do `<img>`; "G" volta ao tamanho natural.
 */
import { computed, defineAsyncComponent, inject, nextTick, ref } from 'vue'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { ImageOff, Maximize2, MessageSquareText, Trash2 } from 'lucide-vue-next'
import { previewUrlFor, renewPreviewUrl } from '@/features/drive/composables/usePreviewUrl'
import { uploadPreview, uploadProgress } from '../../composables/note-uploads'
import { NOTE_VIEW_CONTEXT } from '../../note-view-context'

// O visualizador só desce quando alguém amplia (fica fora da rota do editor).
const FileViewer = defineAsyncComponent(() => import('@/components/ui/FileViewer.vue'))

const props = defineProps(nodeViewProps)
const ctx = inject(NOTE_VIEW_CONTEXT, null)

const editable = computed(() => !ctx?.readOnly.value && props.editor.isEditable)
const uploadId = computed(() => (props.node.attrs.uploadId as string | null) ?? null)
const uploading = computed(() => !!uploadId.value)
const progress = computed(() => (uploadId.value ? (uploadProgress.get(uploadId.value) ?? 0) : 100))
const driveId = computed(() => (props.node.attrs.driveId as string | null) ?? null)
const caption = computed(() => (props.node.attrs.title as string | null) ?? '')

const broken = ref(false)
const src = computed(() => {
  if (uploadId.value) return uploadPreview.get(uploadId.value) ?? null
  const stored = (props.node.attrs.src as string | null) ?? null
  if (driveId.value) return previewUrlFor(driveId.value, stored) ?? stored
  return stored
})

async function onError() {
  const current = src.value
  if (uploading.value || !current) return
  if (driveId.value && (await renewPreviewUrl(driveId.value, current))) return
  broken.value = true
}

// ── Largura ──
const img = ref<HTMLImageElement | null>(null)
const dragWidth = ref<number | null>(null)
const width = computed(() => dragWidth.value ?? ((props.node.attrs.width as number | null) || null))
const boxStyle = computed(() => (width.value ? { width: `${width.value}px` } : undefined))

function maxWidth(): number {
  return Math.max(120, (props.editor.view.dom as HTMLElement).clientWidth - 4)
}

function setWidth(value: number | null) {
  const max = maxWidth()
  const next = value && value < max - 2 ? Math.round(Math.max(80, value)) : null
  props.updateAttributes({ width: next })
}

function setPreset(fraction: number) {
  setWidth(fraction >= 1 ? null : maxWidth() * fraction)
}

function startResize(event: PointerEvent) {
  if (!editable.value || !img.value) return
  event.preventDefault()
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  const startX = event.clientX
  const startW = img.value.getBoundingClientRect().width
  const max = maxWidth()
  const move = (e: PointerEvent) => {
    dragWidth.value = Math.min(max, Math.max(80, startW + (e.clientX - startX)))
  }
  const up = () => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', up)
    handle.removeEventListener('pointercancel', up)
    const final = dragWidth.value
    dragWidth.value = null
    if (final !== null) setWidth(final)
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
  handle.addEventListener('pointercancel', up)
}

// ── Legenda ──
const captionOpen = ref(false)
const captionDraft = ref('')
const captionInput = ref<HTMLInputElement | null>(null)

async function editCaption() {
  captionDraft.value = caption.value
  captionOpen.value = true
  await nextTick()
  captionInput.value?.focus()
}

function commitCaption() {
  if (!captionOpen.value) return
  captionOpen.value = false
  const value = captionDraft.value.trim()
  if (value === caption.value) return
  props.updateAttributes({ title: value || null, alt: value })
}

function cancelCaption() {
  captionOpen.value = false
  props.editor.commands.focus()
}

// ── Ampliar ──
const zoomOpen = ref(false)
const viewerItems = computed(() => [
  { filename: caption.value || 'Imagem da nota', mimeType: 'image/png', url: src.value },
])

function onClick() {
  if (!editable.value && src.value && !broken.value) zoomOpen.value = true
}
</script>

<template>
  <NodeViewWrapper
    as="span"
    class="note-img"
    :class="{ 'is-selected': selected, 'is-uploading': uploading, 'is-editable': editable }"
    :style="boxStyle"
    data-testid="note-image"
    :data-drive-id="driveId || undefined"
  >
    <span v-if="broken" class="note-img__broken" contenteditable="false">
      <ImageOff :size="18" aria-hidden="true" />
      Imagem indisponível
    </span>
    <img
      v-else-if="src"
      ref="img"
      :src="src"
      :alt="(node.attrs.alt as string) || caption || ''"
      draggable="false"
      decoding="async"
      loading="lazy"
      @error="onError"
      @click="onClick"
      @dblclick="zoomOpen = true"
    />
    <span v-else class="note-img__placeholder" contenteditable="false" />

    <span
      v-if="uploading"
      class="note-img__progress"
      role="progressbar"
      aria-label="Enviando a imagem para o Drive"
      :aria-valuenow="progress"
      aria-valuemin="0"
      aria-valuemax="100"
      contenteditable="false"
    >
      <span class="note-img__bar" :style="{ transform: `scaleX(${progress / 100})` }" />
    </span>

    <span
      v-if="editable && !uploading && !broken"
      class="note-img__handle"
      contenteditable="false"
      title="Arraste para mudar o tamanho"
      aria-hidden="true"
      data-drag-handle-ignore
      @pointerdown="startResize"
    />

    <span v-if="selected && !uploading" class="note-img__tools" contenteditable="false" role="toolbar" aria-label="Imagem">
      <button type="button" class="note-img__tool" title="Ampliar" aria-label="Ampliar a imagem" @click="zoomOpen = true">
        <Maximize2 :size="14" />
      </button>
      <template v-if="editable">
        <button type="button" class="note-img__tool" title="Legenda" aria-label="Escrever a legenda" @click="editCaption">
          <MessageSquareText :size="14" />
        </button>
        <span class="note-img__sep" aria-hidden="true" />
        <button type="button" class="note-img__tool note-img__tool--text" aria-label="Imagem pequena" @click="setPreset(1 / 3)">P</button>
        <button type="button" class="note-img__tool note-img__tool--text" aria-label="Imagem média" @click="setPreset(0.5)">M</button>
        <button type="button" class="note-img__tool note-img__tool--text" aria-label="Imagem grande" @click="setPreset(1)">G</button>
        <span class="note-img__sep" aria-hidden="true" />
        <button type="button" class="note-img__tool" title="Remover" aria-label="Remover a imagem" @click="deleteNode">
          <Trash2 :size="14" />
        </button>
      </template>
    </span>

    <span v-if="captionOpen" class="note-img__caption" contenteditable="false">
      <input
        ref="captionInput"
        v-model="captionDraft"
        type="text"
        class="note-img__caption-input"
        placeholder="Legenda da imagem"
        aria-label="Legenda da imagem"
        maxlength="200"
        @keydown.enter.prevent="commitCaption"
        @keydown.esc.prevent="cancelCaption"
        @blur="commitCaption"
      />
    </span>
    <span
      v-else-if="caption"
      class="note-img__caption"
      contenteditable="false"
      @dblclick="editable && editCaption()"
    >{{ caption }}</span>

    <FileViewer v-if="zoomOpen && src" :items="viewerItems" :start-index="0" @close="zoomOpen = false" />
  </NodeViewWrapper>
</template>
