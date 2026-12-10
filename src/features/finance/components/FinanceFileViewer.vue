<script setup lang="ts">
import { computed, toRaw } from 'vue'
import FileViewer, { type ResolvedFileUrl, type ViewerFile } from '@/components/ui/FileViewer.vue'
import { fileUrl } from '@/service/finance/finance-service'
import type { FinanceFileRef } from '@/service/finance/finance-types'

/**
 * Visualizador dos arquivos do Financeiro: a URL é assinada NA HORA, depois de
 * o servidor conferir o acesso (dono da nota ou quem cuida do financeiro).
 */
const props = defineProps<{ files: FinanceFileRef[]; index: number }>()
const emit = defineEmits<{ close: [] }>()

const items = computed<ViewerFile[]>(() =>
  props.files.map((f) => ({ filename: f.name, mimeType: f.mimeType, size: f.size })),
)

async function resolveUrl(item: ViewerFile): Promise<ResolvedFileUrl> {
  const i = items.value.findIndex((x) => toRaw(x) === toRaw(item))
  const file = props.files[i]
  if (!file) throw new Error('Arquivo não encontrado.')
  // Abrir (inline) e baixar (com o nome do arquivo) são URLs diferentes.
  const [url, downloadUrl] = await Promise.all([fileUrl(file.id, true), fileUrl(file.id, false)])
  return { url, downloadUrl }
}
</script>

<template>
  <FileViewer :items="items" :start-index="index" :resolve-url="resolveUrl" @close="emit('close')" />
</template>
