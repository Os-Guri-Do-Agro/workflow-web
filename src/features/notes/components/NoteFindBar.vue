<script setup lang="ts">
/**
 * Buscar e substituir na nota (spec notas-v2, item 8). Ctrl+F abre a busca,
 * Ctrl+H (ou Ctrl+Alt+F) já abre com o substituir.
 *
 * - A busca ignora acento e caixa; "Aa" passa a diferenciar os dois.
 * - Enter vai para a próxima, Shift+Enter para a anterior; no campo de troca,
 *   Enter troca a atual e Ctrl+Alt+Enter troca todas (um passo só de desfazer).
 * - A contagem ("3 de 12") é anunciada pelo leitor de tela.
 * - Esc fecha, apaga as marcas e devolve o foco ao texto, no lugar achado.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import { CaseSensitive, ChevronDown, ChevronUp, Replace, ReplaceAll, X } from 'lucide-vue-next'
import { getFindState } from '../extensions/search-replace'

const props = defineProps<{ editor: Editor | undefined; readOnly?: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const replaceOpen = defineModel<boolean>('replace', { default: false })

const query = ref('')
const replacement = ref('')
const matchCase = ref(false)
const findInput = ref<HTMLInputElement | null>(null)
const replaceInput = ref<HTMLInputElement | null>(null)

const tick = ref(0)
let detach: (() => void) | null = null
watch(
  () => props.editor,
  (ed) => {
    detach?.()
    detach = null
    if (!ed) return
    const bump = () => (tick.value += 1)
    ed.on('transaction', bump)
    detach = () => ed.off('transaction', bump)
  },
  { immediate: true },
)

const find = computed(() => {
  void tick.value
  return props.editor ? getFindState(props.editor.state) : null
})
const total = computed(() => find.value?.matches.length ?? 0)
const current = computed(() => (total.value ? (find.value?.current ?? 0) + 1 : 0))
const counter = computed(() => {
  if (!query.value) return ''
  return total.value ? `${current.value} de ${total.value}` : 'Nenhum resultado'
})

function run() {
  if (props.editor && !props.editor.isDestroyed) props.editor.commands.setFindQuery(query.value, { matchCase: matchCase.value })
}

watch([query, matchCase], run)

async function focusFind(selectAll = true) {
  await nextTick()
  findInput.value?.focus()
  if (selectAll) findInput.value?.select()
}

watch(
  open,
  async (isOpen) => {
    if (!isOpen) {
      if (props.editor && !props.editor.isDestroyed) props.editor.commands.clearFind()
      return
    }
    // Texto selecionado vira a busca (uma linha só).
    const ed = props.editor
    if (ed) {
      const { from, to, empty } = ed.state.selection
      const selected = empty ? '' : ed.state.doc.textBetween(from, to, ' ')
      if (selected && !selected.includes('\n') && selected.length <= 80) query.value = selected
    }
    run()
    await focusFind()
  },
  { immediate: true },
)

watch(replaceOpen, async (on) => {
  if (on && open.value) {
    await nextTick()
    if (query.value) replaceInput.value?.focus()
    else findInput.value?.focus()
  }
})

function next() {
  props.editor?.commands.findNext()
}
function prev() {
  props.editor?.commands.findPrevious()
}
function replaceOne() {
  if (props.readOnly) return
  props.editor?.commands.replaceCurrent(replacement.value)
}
function replaceEvery() {
  if (props.readOnly) return
  props.editor?.commands.replaceAll(replacement.value)
}

function close() {
  open.value = false
  replaceOpen.value = false
  props.editor?.commands.focus()
}

function onFindKey(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    if (event.shiftKey) prev()
    else next()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

function onReplaceKey(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault()
    if ((event.ctrlKey || event.metaKey) && event.altKey) replaceEvery()
    else replaceOne()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    close()
  }
}

defineExpose({ focusFind })
onBeforeUnmount(() => {
  detach?.()
  // O editor é destruído antes (o gancho do pai roda primeiro).
  if (props.editor && !props.editor.isDestroyed) props.editor.commands.clearFind()
})
</script>

<template>
  <div v-if="open" class="nf" role="search" aria-label="Buscar na nota" data-testid="note-find">
    <div class="nf-row">
      <input
        ref="findInput"
        v-model="query"
        type="text"
        class="nf-input"
        placeholder="Buscar na nota"
        aria-label="Buscar na nota"
        data-testid="note-find-input"
        @keydown="onFindKey"
      />
      <span class="nf-count" aria-live="polite" data-testid="note-find-count">{{ counter }}</span>
      <button
        type="button"
        class="nf-btn"
        :class="{ 'is-on': matchCase }"
        :aria-pressed="matchCase"
        aria-label="Diferenciar maiúsculas e acentos"
        title="Diferenciar maiúsculas e acentos"
        @click="matchCase = !matchCase"
      >
        <CaseSensitive :size="16" />
      </button>
      <button type="button" class="nf-btn" :disabled="!total" aria-label="Anterior" title="Anterior (Shift+Enter)" @click="prev">
        <ChevronUp :size="16" />
      </button>
      <button type="button" class="nf-btn" :disabled="!total" aria-label="Próximo" title="Próximo (Enter)" @click="next">
        <ChevronDown :size="16" />
      </button>
      <button
        v-if="!readOnly"
        type="button"
        class="nf-btn"
        :class="{ 'is-on': replaceOpen }"
        :aria-pressed="replaceOpen"
        aria-label="Substituir"
        title="Substituir (Ctrl+H)"
        data-testid="note-find-toggle-replace"
        @click="replaceOpen = !replaceOpen"
      >
        <Replace :size="16" />
      </button>
      <button type="button" class="nf-btn" aria-label="Fechar a busca" title="Fechar (Esc)" @click="close">
        <X :size="16" />
      </button>
    </div>
    <div v-if="replaceOpen && !readOnly" class="nf-row">
      <input
        ref="replaceInput"
        v-model="replacement"
        type="text"
        class="nf-input"
        placeholder="Trocar por"
        aria-label="Trocar por"
        data-testid="note-replace-input"
        @keydown="onReplaceKey"
      />
      <button type="button" class="nf-btn nf-btn--text" :disabled="!total" data-testid="note-replace-one" @click="replaceOne">
        <Replace :size="15" aria-hidden="true" />
        Trocar
      </button>
      <button
        type="button"
        class="nf-btn nf-btn--text"
        :disabled="!total"
        title="Trocar todas (Ctrl+Alt+Enter)"
        data-testid="note-replace-all"
        @click="replaceEvery"
      >
        <ReplaceAll :size="15" aria-hidden="true" />
        Todas
      </button>
    </div>
  </div>
</template>

<style scoped>
.nf {
  position: absolute;
  top: 8px;
  right: 16px;
  z-index: 30;
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: min(440px, calc(100% - 32px));
  padding: 6px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md, 8px);
  box-shadow: var(--shadow-overlay);
}

.nf-row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.nf-input {
  flex: 1;
  min-width: 0;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}

.nf-input:focus {
  outline: none;
  border-color: var(--accent);
}

.nf-count {
  flex: none;
  min-width: 64px;
  padding: 0 6px;
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  text-align: right;
  white-space: nowrap;
}

.nf-btn {
  position: relative;
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 5px;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.nf-btn--text {
  width: auto;
  padding: 0 10px;
  border: 1px solid var(--border);
}

.nf-btn:hover:not(:disabled) {
  background: var(--surface-2);
  color: var(--text);
}

.nf-btn.is-on {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.nf-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.nf-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

@media (pointer: coarse) {
  .nf-btn::after {
    content: '';
    position: absolute;
    inset: -6px;
  }
  .nf-input {
    height: 40px;
    font-size: 16px;
  }
}

@media (max-width: 640px) {
  .nf {
    left: 8px;
    right: 8px;
    width: auto;
  }
  .nf-count {
    min-width: 0;
  }
}
</style>
