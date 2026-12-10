<script setup lang="ts">
import { computed, ref } from 'vue'
import { Eye, FileText, Image as ImageIcon, RotateCcw, Upload, X } from 'lucide-vue-next'
import { FINANCE_ACCEPT } from '@/service/finance/finance-upload'
import { formatBytes } from '../../marketing/marketing-labels'
import type { UploadItem } from '../composables/useFileUploads'

/**
 * Área de arquivos do formulário: arrastar e soltar, escolher (no celular abre
 * a galeria, a câmera ou os arquivos), lista com progresso e erro por arquivo.
 * Quem guarda o estado é o `useFileUploads`; aqui só desenha e repassa.
 */
const props = withDefaults(
  defineProps<{
    items: UploadItem[]
    max: number
    notice?: string
    disabled?: boolean
    readonly?: boolean
    label?: string
    hint?: string
  }>(),
  {
    notice: '',
    disabled: false,
    readonly: false,
    label: 'Arquivos',
    hint: 'PDF, XML, JPG ou PNG, até 10 MB cada.',
  },
)

const emit = defineEmits<{ add: [files: File[]]; remove: [key: string]; retry: [key: string]; open: [key: string] }>()

const input = ref<HTMLInputElement | null>(null)
const over = ref(false)
const full = computed(() => props.items.filter((x) => x.status !== 'error' || x.existing).length >= props.max)

function hasFiles(dt: DataTransfer | null) {
  return !!dt && Array.from(dt.types ?? []).includes('Files')
}

function onDragOver(event: DragEvent) {
  if (props.disabled || props.readonly || !hasFiles(event.dataTransfer)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  over.value = true
}

function onDragLeave(event: DragEvent) {
  const to = event.relatedTarget as Node | null
  if (to && (event.currentTarget as HTMLElement).contains(to)) return
  over.value = false
}

function onDrop(event: DragEvent) {
  over.value = false
  if (props.disabled || props.readonly || !hasFiles(event.dataTransfer)) return
  event.preventDefault()
  // O arquivo solto aqui não pode subir até a página (o navegador abriria o arquivo).
  event.stopPropagation()
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (files.length) emit('add', files)
}

function onPick(event: Event) {
  const el = event.target as HTMLInputElement
  const files = Array.from(el.files ?? [])
  el.value = ''
  if (files.length) emit('add', files)
}

const isImage = (item: UploadItem) => item.mimeType.startsWith('image/')
const statusText = (item: UploadItem) => {
  if (item.status === 'uploading') return `Enviando ${item.progress}%`
  if (item.status === 'queued') return 'Sobe ao salvar'
  if (item.status === 'error') return item.error ?? 'Não subiu'
  return formatBytes(item.size)
}
</script>

<template>
  <div class="fd" :class="{ 'is-over': over, 'is-disabled': disabled }" data-testid="file-drop">
    <div
      v-if="!readonly"
      class="fd-zone"
      @dragenter="onDragOver"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <Upload :size="18" aria-hidden="true" class="fd-zone__icon" />
      <div class="fd-zone__text">
        <span class="fd-zone__title">
          <span class="fd-desk">Arraste os arquivos aqui ou{{ ' ' }}</span>
          <button
            type="button"
            class="fm-link fd-pick"
            :disabled="disabled || full"
            @click="input?.click()"
          >
            <span class="fd-desk">escolha no computador</span>
            <span class="fd-phone">Escolher arquivo ou foto</span>
          </button>
        </span>
        <span class="fd-zone__hint">{{ full ? `Limite de ${max} arquivos.` : hint }}</span>
      </div>
      <input
        ref="input"
        class="fd-input"
        type="file"
        multiple
        :accept="FINANCE_ACCEPT"
        :aria-label="label"
        tabindex="-1"
        @change="onPick"
      />
    </div>
    <p v-if="notice" class="mk-error" role="alert">{{ notice }}</p>

    <ul v-if="items.length" class="fd-list" :aria-label="label">
      <li v-for="item in items" :key="item.key" class="fd-item" :class="`is-${item.status}`" :data-status="item.status">
        <component :is="isImage(item) ? ImageIcon : FileText" :size="16" aria-hidden="true" class="fd-item__icon" />
        <div class="fd-item__body">
          <span class="fd-item__name" :title="item.name">{{ item.name }}</span>
          <span class="fd-item__status" :class="{ 'mk-error': item.status === 'error' }" :role="item.status === 'error' ? 'alert' : undefined">
            {{ statusText(item) }}
          </span>
          <span
            v-if="item.status === 'uploading'"
            class="fd-bar"
            role="progressbar"
            :aria-valuenow="item.progress"
            aria-valuemin="0"
            aria-valuemax="100"
            :aria-label="`Enviando ${item.name}`"
          >
            <span class="fd-bar__fill" :style="{ width: `${item.progress}%` }" />
          </span>
        </div>
        <button
          v-if="item.status === 'ready' && item.ref"
          type="button"
          class="mk-icon-btn"
          :aria-label="`Abrir ${item.name}`"
          title="Abrir"
          @click="emit('open', item.key)"
        >
          <Eye :size="15" aria-hidden="true" />
        </button>
        <button
          v-if="item.status === 'error' && item.file && !readonly"
          type="button"
          class="mk-icon-btn"
          :aria-label="`Tentar de novo ${item.name}`"
          title="Tentar de novo"
          @click="emit('retry', item.key)"
        >
          <RotateCcw :size="15" aria-hidden="true" />
        </button>
        <button
          v-if="!readonly"
          type="button"
          class="mk-icon-btn"
          :aria-label="`Remover ${item.name}`"
          title="Remover"
          :disabled="disabled"
          @click="emit('remove', item.key)"
        >
          <X :size="15" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.fd {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.fd-zone {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  transition: border-color var(--motion-fast) var(--motion-ease), background var(--motion-fast) var(--motion-ease);
}

.fd.is-over .fd-zone {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.fd-zone__icon {
  flex-shrink: 0;
  color: var(--text-3);
}

.fd-zone__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.fd-zone__title {
  font-size: 13px;
  color: var(--text-2);
}

.fd-zone__hint {
  color: var(--text-3);
  font-size: 12px;
}

.fd-pick:disabled {
  color: var(--text-3);
  text-decoration: none;
  cursor: not-allowed;
}

.fd-phone {
  display: none;
}

.fd-input {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.fd-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.fd-item {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 6px 6px 6px 10px;
  border-bottom: 1px solid var(--border);
}

.fd-item:last-child {
  border-bottom: 0;
}

.fd-item__icon {
  flex-shrink: 0;
  color: var(--text-3);
}

.fd-item.is-error .fd-item__icon {
  color: var(--err);
}

.fd-item__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.fd-item__name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fd-item__status {
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.fd-bar {
  display: block;
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--surface-3);
}

.fd-bar__fill {
  display: block;
  height: 100%;
  background: var(--accent);
  transition: width var(--motion) var(--motion-ease);
}

@media (max-width: 640px) {
  .fd-zone {
    padding: 0;
    border-style: solid;
  }

  .fd-zone__icon {
    display: none;
  }

  .fd-zone__text {
    flex: 1;
    padding-bottom: 8px;
    text-align: center;
  }

  .fd-desk {
    display: none;
  }

  .fd-phone {
    display: inline;
  }

  /* No celular o botão de escolher ocupa a largura (alvo de 52px). */
  .fd-pick {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 52px;
    text-decoration: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .fd-bar__fill {
    transition: none;
  }
}
</style>
