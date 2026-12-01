<script setup lang="ts">
/**
 * "Colar print": pega a imagem que está na área de transferência e entrega
 * como arquivo, sem a pessoa precisar salvar o print antes.
 *
 * O Ctrl+V já faz isso (`usePasteFiles`), mas é invisível: quem não sabe do
 * atalho continua abrindo o Paint para salvar a captura. O botão é a porta
 * visível. Ele usa a API assíncrona da área de transferência, que precisa de
 * permissão (o Chrome pergunta uma vez; Safari e Firefox mostram um "Colar"
 * junto do cursor). Quando o navegador não deixa, a mensagem ensina o atalho,
 * que funciona em todos sem pedir nada.
 *
 * Quem usa decide como mostrar o erro (`fail`): toast no painel, texto no
 * formulário.
 */
import { ref } from 'vue'
import { ClipboardPaste, Loader2 } from 'lucide-vue-next'
import { pasteShortcutLabel, readClipboardImages } from '@/utils/clipboard-files'

withDefaults(defineProps<{ label?: string; disabled?: boolean }>(), {
  label: 'Colar print',
  disabled: false,
})

const emit = defineEmits<{ files: [files: File[]]; fail: [message: string] }>()

const busy = ref(false)

async function paste() {
  if (busy.value) return
  busy.value = true
  try {
    const result = await readClipboardImages()
    if (result.ok) {
      emit('files', result.files)
      return
    }
    const shortcut = pasteShortcutLabel()
    const mac = shortcut.startsWith('⌘')
    emit(
      'fail',
      result.reason === 'empty'
        ? `Não tem imagem copiada. Tire o print (${mac ? '⌘⇧⌃4' : 'Win+Shift+S'}) e clique de novo.`
        : `O navegador não deixou o botão ler a área de transferência. Aperte ${shortcut} aqui, que funciona igual.`,
    )
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <button
    type="button"
    class="paste-btn"
    :disabled="disabled || busy"
    :title="`Anexa a imagem copiada (o mesmo que ${pasteShortcutLabel()})`"
    @click="paste"
  >
    <Loader2 v-if="busy" :size="13" class="paste-btn__spin" />
    <ClipboardPaste v-else :size="13" />
    <span>{{ label }}</span>
  </button>
</template>

<style scoped>
.paste-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.paste-btn:hover:not(:disabled) {
  border-color: var(--border-strong);
  background: var(--surface-3);
  color: var(--text);
}

.paste-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.paste-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.paste-btn__spin {
  animation: paste-btn-spin 0.8s linear infinite;
}

@keyframes paste-btn-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
