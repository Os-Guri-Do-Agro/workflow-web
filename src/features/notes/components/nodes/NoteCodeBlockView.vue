<script setup lang="ts">
/**
 * Bloco de código (spec notas-v2, item 6): linguagem escolhida numa lista,
 * "Copiar" e o realce do lowlight, cujas cores saem dos tokens (acompanham o
 * tema claro e o escuro). Sem linguagem, o realce detecta sozinho.
 */
import { computed, inject, onBeforeUnmount, ref } from 'vue'
import { NodeViewContent, NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { Check, Copy } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import { NOTE_VIEW_CONTEXT } from '../../note-view-context'

const props = defineProps(nodeViewProps)
const ctx = inject(NOTE_VIEW_CONTEXT, null)

const NAMES: Record<string, string> = {
  bash: 'Bash',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  css: 'CSS',
  diff: 'Diff',
  go: 'Go',
  graphql: 'GraphQL',
  ini: 'INI',
  java: 'Java',
  javascript: 'JavaScript',
  json: 'JSON',
  kotlin: 'Kotlin',
  less: 'Less',
  lua: 'Lua',
  makefile: 'Makefile',
  markdown: 'Markdown',
  objectivec: 'Objective-C',
  perl: 'Perl',
  php: 'PHP',
  'php-template': 'PHP (modelo)',
  plaintext: 'Texto',
  python: 'Python',
  'python-repl': 'Python (console)',
  r: 'R',
  ruby: 'Ruby',
  rust: 'Rust',
  scss: 'SCSS',
  shell: 'Terminal',
  sql: 'SQL',
  swift: 'Swift',
  typescript: 'TypeScript',
  vbnet: 'VB.NET',
  wasm: 'WebAssembly',
  xml: 'HTML e XML',
  yaml: 'YAML',
}

// O lowlight vem das opções da própria extensão (mora no pedaço pesado).
const languages = computed(() => [
  { label: 'Detectar sozinho', value: '' },
  ...((props.extension.options.lowlight as { listLanguages: () => string[] } | undefined)?.listLanguages() ?? [])
    .map((value) => ({ label: NAMES[value] ?? value, value }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
])

const language = computed(() => (props.node.attrs.language as string | null) ?? '')
const editable = computed(() => !ctx?.readOnly.value && props.editor.isEditable)
const languageLabel = computed(() => (language.value ? (NAMES[language.value] ?? language.value) : 'Código'))

function setLanguage(value: unknown) {
  props.updateAttributes({ language: value ? String(value) : null })
}

const copied = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null
async function copy() {
  try {
    await navigator.clipboard.writeText(props.node.textContent)
    copied.value = true
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => (copied.value = false), 1600)
  } catch {
    copied.value = false
  }
}
onBeforeUnmount(() => timer && clearTimeout(timer))
</script>

<template>
  <NodeViewWrapper class="note-code" :data-language="language || undefined" data-testid="note-code">
    <div class="note-code__bar" contenteditable="false">
      <div v-if="editable" class="note-code__lang">
        <AppSelect
          :model-value="language"
          :items="languages"
          label="Linguagem do código"
          density="compact"
          @update:model-value="setLanguage"
        />
      </div>
      <span v-else class="note-code__label">{{ languageLabel }}</span>
      <button
        type="button"
        class="note-code__copy"
        :aria-label="copied ? 'Código copiado' : 'Copiar o código'"
        @click="copy"
      >
        <component :is="copied ? Check : Copy" :size="13" aria-hidden="true" />
        <span>{{ copied ? 'Copiado' : 'Copiar' }}</span>
      </button>
      <span class="note-sr" aria-live="polite">{{ copied ? 'Código copiado' : '' }}</span>
    </div>
    <pre spellcheck="false"><NodeViewContent as="code" :class="language ? `language-${language}` : undefined" /></pre>
  </NodeViewWrapper>
</template>
