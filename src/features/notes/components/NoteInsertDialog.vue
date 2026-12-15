<script setup lang="ts">
/**
 * Diálogo dos itens do "/" que pedem um dado: link do vídeo, endereço da
 * imagem e a fórmula (LaTeX, com a prévia do KaTeX enquanto digita). Clicar
 * numa fórmula da nota abre aqui também, para editar; apagar o texto e salvar
 * remove a fórmula.
 */
import { computed, nextTick, ref, watch } from 'vue'
import { Image as ImageIcon, Sigma, Video, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import type { NoteDialog } from '../composables/useNoteEditor'

const props = defineProps<{
  dialog: NoteDialog | null
  /** Devolve a frase de erro, ou `null` quando deu certo. */
  submit: (dialog: NoteDialog, value: string) => string | null
}>()
const emit = defineEmits<{ close: [] }>()

const value = ref('')
const error = ref('')
const field = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)
const preview = ref<HTMLElement | null>(null)
const previewError = ref('')

const open = computed({
  get: () => !!props.dialog,
  set: (v) => {
    if (!v) emit('close')
  },
})

const meta = computed(() => {
  const d = props.dialog
  if (d?.kind === 'video')
    return {
      title: 'Inserir vídeo',
      icon: Video,
      label: 'Link do vídeo',
      placeholder: 'https://www.youtube.com/watch?v=... ou https://www.loom.com/share/...',
      hint: 'YouTube (inclusive Shorts) e Loom. O vídeo toca dentro da nota.',
      action: 'Inserir',
    }
  if (d?.kind === 'imageUrl')
    return {
      title: 'Imagem por link',
      icon: ImageIcon,
      label: 'Endereço da imagem',
      placeholder: 'https://...',
      hint: 'Para imagem do computador, cole (Ctrl+V) ou arraste para a nota: ela vai para o seu Drive.',
      action: 'Inserir',
    }
  const editing = d?.kind === 'math' && d.editing
  return {
    title: editing ? 'Editar fórmula' : d?.kind === 'math' && d.mathKind === 'inline' ? 'Fórmula em linha' : 'Fórmula',
    icon: Sigma,
    label: 'Fórmula em LaTeX',
    placeholder: 'E = mc^2',
    hint: editing ? 'Apague tudo e salve para remover a fórmula. Ctrl+Enter salva.' : 'Escrita em LaTeX, desenhada pelo KaTeX. Ctrl+Enter insere.',
    action: editing ? 'Salvar' : 'Inserir',
  }
})

const isMath = computed(() => props.dialog?.kind === 'math')

watch(
  () => props.dialog,
  async (d) => {
    value.value = d?.kind === 'math' ? d.latex : ''
    error.value = ''
    previewError.value = ''
    if (!d) return
    await nextTick()
    field.value?.focus()
    field.value?.select()
    void renderPreview()
  },
)

let katexRender: ((latex: string, el: HTMLElement, opts: Record<string, unknown>) => void) | null = null
async function renderPreview() {
  const d = props.dialog
  if (!d || d.kind !== 'math' || !preview.value) return
  if (!katexRender) katexRender = (await import('katex')).default.render
  const el = preview.value
  if (!value.value.trim()) {
    el.textContent = ''
    previewError.value = ''
    return
  }
  try {
    katexRender(value.value, el, { displayMode: d.mathKind === 'block', throwOnError: true })
    previewError.value = ''
  } catch (err) {
    el.textContent = ''
    previewError.value = err instanceof Error ? err.message.replace(/^KaTeX parse error: /, '') : 'Fórmula com erro'
  }
}
watch(value, () => {
  error.value = ''
  void renderPreview()
})

function confirm() {
  const d = props.dialog
  if (!d) return
  if (d.kind !== 'math' && !value.value.trim()) {
    error.value = d.kind === 'video' ? 'Cole o link do vídeo.' : 'Cole o endereço da imagem.'
    return
  }
  const problem = props.submit(d, value.value)
  if (problem) {
    error.value = problem
    return
  }
  emit('close')
}

function onKey(event: KeyboardEvent) {
  if (event.key !== 'Enter') return
  if (isMath.value && !(event.ctrlKey || event.metaKey)) return
  event.preventDefault()
  confirm()
}
</script>

<template>
  <AppDialog v-model="open" :label="meta.title" size="sm" sheet-on-phone>
    <form class="nid" data-testid="note-insert-dialog" @submit.prevent="confirm">
      <header class="nid-head">
        <span class="nid-icon"><component :is="meta.icon" :size="17" aria-hidden="true" /></span>
        <h2 class="nid-title">{{ meta.title }}</h2>
        <button type="button" class="nid-close" aria-label="Fechar" @click="emit('close')">
          <X :size="16" />
        </button>
      </header>

      <label class="nid-label" for="nid-field">{{ meta.label }}</label>
      <textarea
        v-if="isMath"
        id="nid-field"
        ref="field"
        v-model="value"
        class="nid-input nid-input--math"
        rows="3"
        spellcheck="false"
        :placeholder="meta.placeholder"
        :aria-invalid="!!error || !!previewError"
        aria-describedby="nid-hint"
        @keydown="onKey"
      />
      <input
        v-else
        id="nid-field"
        ref="field"
        v-model="value"
        type="text"
        inputmode="url"
        class="nid-input"
        :placeholder="meta.placeholder"
        :aria-invalid="!!error"
        aria-describedby="nid-hint"
        @keydown="onKey"
      />
      <p id="nid-hint" class="nid-hint">{{ meta.hint }}</p>

      <div v-if="isMath" class="nid-preview" aria-label="Prévia da fórmula">
        <div ref="preview" class="nid-preview__math" />
        <p v-if="!value.trim()" class="nid-preview__empty">A prévia aparece aqui.</p>
        <p v-if="previewError" class="nid-preview__error">{{ previewError }}</p>
      </div>

      <p v-if="error" class="nid-error" role="alert">{{ error }}</p>

      <footer class="nid-actions">
        <button type="button" class="nid-btn" @click="emit('close')">Cancelar</button>
        <button type="submit" class="nid-btn nid-btn--primary" data-testid="note-insert-confirm">{{ meta.action }}</button>
      </footer>
    </form>
  </AppDialog>
</template>

<style scoped>
.nid {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 16px;
}

.nid-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.nid-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
}

.nid-title {
  flex: 1;
  margin: 0;
  color: var(--text);
  font-size: 15px;
  font-weight: 650;
}

.nid-close {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.nid-close:hover {
  background: var(--surface-2);
  color: var(--text);
}

.nid-label {
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
}

.nid-input {
  width: 100%;
  height: 36px;
  padding: 0 10px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
}

.nid-input--math {
  height: auto;
  min-height: 76px;
  padding: 8px 10px;
  font-family: var(--font-mono);
  font-size: 13px;
  resize: vertical;
}

.nid-input:focus {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}

.nid-input[aria-invalid='true'] {
  border-color: var(--err);
}

.nid-hint {
  margin: 0;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.45;
}

.nid-preview {
  min-height: 56px;
  margin-top: 6px;
  padding: 10px 12px;
  overflow-x: auto;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text);
}

.nid-preview__empty {
  margin: 0;
  color: var(--text-3);
  font-size: 12.5px;
}

.nid-preview__error,
.nid-error {
  margin: 0;
  color: var(--err);
  font-size: 12.5px;
}

.nid-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}

.nid-btn {
  min-height: 34px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.nid-btn--primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-fg);
}

.nid-btn:focus-visible,
.nid-close:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

@media (pointer: coarse) {
  .nid-btn {
    min-height: 44px;
  }
  .nid-close {
    width: 44px;
    height: 44px;
  }
  .nid-input {
    height: 44px;
    font-size: 16px;
  }
  .nid-input--math {
    height: auto;
  }
}
</style>
