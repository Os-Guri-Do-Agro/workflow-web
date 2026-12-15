<script setup lang="ts">
/**
 * Barra do editor de notas (spec notas-a-vista, B1). Substitui, só nas notas,
 * a fileira de 25 ícones do `TipTapToolbar` (que continua no relatório):
 *
 *   Texto ▾ | B I U S destaque código link | listas | + Inserir | Mais ▾      Buscar
 *
 * O "+ Inserir" tem rótulo de propósito: é a porta de entrada visível para o
 * catálogo do "/" (tabela, destaque, código, vídeo, fórmula, sumário,
 * menções). Ele abre o MESMO menu, na posição do cursor.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { Editor } from '@tiptap/vue-3'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, Check, ChevronDown, Code, Code2,
  Heading1, Heading2, Heading3, Highlighter, Image as ImageIcon, Italic, Link as LinkIcon,
  List, ListChecks, ListOrdered, Minus, MoreHorizontal, Pilcrow, Plus, Quote, Search,
  Strikethrough, Table as TableIcon, Underline as UnderlineIcon,
} from 'lucide-vue-next'
import type { LucideIcon } from 'lucide-vue-next'

const props = defineProps<{ editor: Editor | undefined }>()
const emit = defineEmits<{ insert: []; link: []; image: []; table: []; find: [] }>()

/** O `Editor` não é reativo: o contador ligado às transações redesenha a barra. */
const tick = ref(0)
let detach: (() => void) | null = null
watch(
  () => props.editor,
  (editor) => {
    detach?.()
    detach = null
    if (!editor) return
    const bump = () => { tick.value += 1 }
    editor.on('transaction', bump)
    editor.on('selectionUpdate', bump)
    detach = () => {
      editor.off('transaction', bump)
      editor.off('selectionUpdate', bump)
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => detach?.())

const isActive = (name: string, attrs?: Record<string, unknown>) => {
  void tick.value
  return props.editor?.isActive(name, attrs) ?? false
}
const isAlign = (align: string) => {
  void tick.value
  return props.editor?.isActive({ textAlign: align }) ?? false
}
const chain = () => props.editor?.chain().focus()

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
/** Atalhos escritos como no teclado de quem usa (os mesmos da ajuda da nota). */
const keysLabel = (keys: string) => (isMac ? keys.replace(/Ctrl/g, '⌘').replace(/Alt/g, '⌥') : keys)

interface StyleOption {
  id: string
  label: string
  icon: LucideIcon
  keys?: string
  active: () => boolean
  apply: () => void
}

const PARAGRAPH: StyleOption = {
  id: 'paragraph', label: 'Texto', icon: Pilcrow, keys: 'Ctrl+Alt+0',
  active: () => isActive('paragraph') && !isActive('blockquote'),
  apply: () => chain()?.setParagraph().run(),
}

const STYLES: StyleOption[] = [
  PARAGRAPH,
  ...([1, 2, 3] as const).map((level) => ({
    id: `h${level}`,
    label: `Título ${level}`,
    icon: level === 1 ? Heading1 : level === 2 ? Heading2 : Heading3,
    keys: `Ctrl+Alt+${level}`,
    active: () => isActive('heading', { level }),
    apply: () => chain()?.setNode('heading', { level }).run(),
  })),
  {
    id: 'blockquote', label: 'Citação', icon: Quote, keys: 'Ctrl+Shift+B',
    active: () => isActive('blockquote'),
    apply: () => chain()?.toggleBlockquote().run(),
  },
  {
    id: 'codeBlock', label: 'Bloco de código', icon: Code2, keys: 'Ctrl+Alt+C',
    active: () => isActive('codeBlock'),
    apply: () => chain()?.toggleCodeBlock().run(),
  },
]

/** Rótulo do "Texto ▾": o estilo do bloco onde está o cursor. */
const currentStyle = computed(() => {
  void tick.value
  // Citação ganha do parágrafo de dentro dela; o resto, o primeiro que bate.
  return STYLES.find((s) => s.id === 'blockquote' && s.active())
    ?? STYLES.find((s) => s.id !== 'paragraph' && s.active())
    ?? PARAGRAPH
})

interface MarkButton {
  name: string
  label: string
  keys: string
  icon: LucideIcon
  run: () => void
}

const MARKS: MarkButton[] = [
  { name: 'bold', label: 'Negrito', keys: 'Ctrl+B', icon: Bold, run: () => chain()?.toggleBold().run() },
  { name: 'italic', label: 'Itálico', keys: 'Ctrl+I', icon: Italic, run: () => chain()?.toggleItalic().run() },
  { name: 'underline', label: 'Sublinhado', keys: 'Ctrl+U', icon: UnderlineIcon, run: () => chain()?.toggleUnderline().run() },
  { name: 'strike', label: 'Tachado', keys: 'Ctrl+Shift+S', icon: Strikethrough, run: () => chain()?.toggleStrike().run() },
  { name: 'highlight', label: 'Destaque', keys: 'Ctrl+Shift+H', icon: Highlighter, run: () => chain()?.toggleHighlight().run() },
  { name: 'code', label: 'Código', keys: 'Ctrl+E', icon: Code, run: () => chain()?.toggleCode().run() },
]

const LISTS: MarkButton[] = [
  { name: 'bulletList', label: 'Lista', keys: 'Ctrl+Shift+8', icon: List, run: () => chain()?.toggleBulletList().run() },
  { name: 'orderedList', label: 'Lista numerada', keys: 'Ctrl+Shift+7', icon: ListOrdered, run: () => chain()?.toggleOrderedList().run() },
  { name: 'taskList', label: 'Lista de tarefas', keys: 'Ctrl+Shift+9', icon: ListChecks, run: () => chain()?.toggleTaskList().run() },
]

const ALIGNS = [
  { id: 'left', label: 'Alinhar à esquerda', icon: AlignLeft },
  { id: 'center', label: 'Centralizar', icon: AlignCenter },
  { id: 'right', label: 'Alinhar à direita', icon: AlignRight },
  { id: 'justify', label: 'Justificar', icon: AlignJustify },
] as const
</script>

<template>
  <div v-if="editor" class="ntb" role="toolbar" aria-label="Formatação da nota" data-testid="note-toolbar">
    <DropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <button type="button" class="ntb__style" data-testid="note-toolbar-style" :title="`Estilo do bloco: ${currentStyle.label}`">
          <component :is="currentStyle.icon" :size="14" aria-hidden="true" />
          <span>{{ currentStyle.label }}</span>
          <ChevronDown :size="13" aria-hidden="true" class="ntb__caret" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="dd-menu ntb-menu" :side-offset="6" align="start">
          <DropdownMenuItem
            v-for="style in STYLES"
            :key="style.id"
            class="dd-item ntb-menu__item"
            :data-testid="`note-style-${style.id}`"
            @select="style.apply()"
          >
            <component :is="style.icon" :size="15" aria-hidden="true" />
            <span class="ntb-menu__label">{{ style.label }}</span>
            <Check v-if="currentStyle.id === style.id" :size="14" class="ntb-menu__check" aria-hidden="true" />
            <kbd v-else-if="style.keys" class="ntb-menu__keys">{{ keysLabel(style.keys) }}</kbd>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <span class="ntb__sep" aria-hidden="true" />

    <button
      v-for="mark in MARKS"
      :key="mark.name"
      type="button"
      class="ntb__btn"
      :class="{ 'ntb__btn--on': isActive(mark.name) }"
      :aria-label="mark.label"
      :aria-pressed="isActive(mark.name)"
      :title="`${mark.label} (${keysLabel(mark.keys)})`"
      @click="mark.run()"
    >
      <component :is="mark.icon" :size="15" aria-hidden="true" />
    </button>
    <button
      type="button"
      class="ntb__btn"
      :class="{ 'ntb__btn--on': isActive('link') }"
      aria-label="Link"
      :aria-pressed="isActive('link')"
      :title="`Link (${keysLabel('Ctrl+K')})`"
      @click="emit('link')"
    >
      <LinkIcon :size="15" aria-hidden="true" />
    </button>

    <span class="ntb__sep" aria-hidden="true" />

    <button
      v-for="list in LISTS"
      :key="list.name"
      type="button"
      class="ntb__btn"
      :class="{ 'ntb__btn--on': isActive(list.name) }"
      :aria-label="list.label"
      :aria-pressed="isActive(list.name)"
      :title="`${list.label} (${keysLabel(list.keys)})`"
      @click="list.run()"
    >
      <component :is="list.icon" :size="15" aria-hidden="true" />
    </button>

    <span class="ntb__sep" aria-hidden="true" />

    <button
      type="button"
      class="ntb__insert"
      data-testid="note-toolbar-insert"
      title="Inserir bloco: tabela, destaque, código, imagem, vídeo, fórmula, menção (ou digite /)"
      @click="emit('insert')"
    >
      <Plus :size="15" aria-hidden="true" />
      <span>Inserir</span>
    </button>

    <DropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <button type="button" class="ntb__btn" aria-label="Mais opções de formatação" title="Mais" data-testid="note-toolbar-more">
          <MoreHorizontal :size="15" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="dd-menu ntb-menu" :side-offset="6" align="start">
          <DropdownMenuItem class="dd-item ntb-menu__item" @select="emit('image')">
            <ImageIcon :size="15" aria-hidden="true" />
            <span class="ntb-menu__label">Imagem</span>
          </DropdownMenuItem>
          <DropdownMenuItem class="dd-item ntb-menu__item" @select="emit('table')">
            <TableIcon :size="15" aria-hidden="true" />
            <span class="ntb-menu__label">Tabela</span>
          </DropdownMenuItem>
          <DropdownMenuItem class="dd-item ntb-menu__item" @select="chain()?.setHorizontalRule().run()">
            <Minus :size="15" aria-hidden="true" />
            <span class="ntb-menu__label">Divisória</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator class="dd-sep" />
          <DropdownMenuItem
            v-for="align in ALIGNS"
            :key="align.id"
            class="dd-item ntb-menu__item"
            @select="chain()?.setTextAlign(align.id).run()"
          >
            <component :is="align.icon" :size="15" aria-hidden="true" />
            <span class="ntb-menu__label">{{ align.label }}</span>
            <Check v-if="isAlign(align.id)" :size="14" class="ntb-menu__check" aria-hidden="true" />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>

    <span class="ntb__spacer" />

    <button type="button" class="ntb__btn" aria-label="Buscar na nota" :title="`Buscar e substituir (${keysLabel('Ctrl+F')})`" data-testid="note-toolbar-find" @click="emit('find')">
      <Search :size="15" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.ntb {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
  width: 100%;
}

.ntb__btn,
.ntb__style,
.ntb__insert {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  height: 30px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  font-family: inherit;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.ntb__btn {
  width: 30px;
}

.ntb__btn:hover,
.ntb__style:hover,
.ntb__style[data-state='open'],
.ntb__btn[data-state='open'] {
  background: var(--surface-2);
  color: var(--text);
}

.ntb__btn--on {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.ntb__btn--on:hover {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.ntb__style {
  gap: 6px;
  min-width: 128px;
  padding: 0 8px;
  justify-content: flex-start;
  color: var(--text);
  font-size: 13px;
  font-weight: 550;
}

.ntb__caret {
  margin-left: auto;
  color: var(--text-3);
}

.ntb__insert {
  gap: 5px;
  margin-left: 2px;
  padding: 0 11px 0 8px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 13px;
  font-weight: 600;
}

.ntb__insert:hover {
  background: color-mix(in srgb, var(--accent) 22%, transparent);
  color: var(--accent-ink);
}

.ntb__btn:focus-visible,
.ntb__style:focus-visible,
.ntb__insert:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.ntb__sep {
  flex-shrink: 0;
  width: 1px;
  height: 18px;
  margin: 0 6px;
  background: var(--border);
}

.ntb__spacer {
  flex: 1;
  min-width: 8px;
}

@media (prefers-reduced-motion: reduce) {
  .ntb__btn,
  .ntb__style,
  .ntb__insert {
    transition-duration: 1ms;
  }
}
</style>

<style>
/* O menu vai para o body (portal): estilo global, preso ao .ntb-menu. */
.ntb-menu {
  min-width: 220px;
}

.ntb-menu .ntb-menu__item {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ntb-menu .ntb-menu__label {
  flex: 1;
}

.ntb-menu .ntb-menu__keys {
  color: var(--text-3);
  font-family: inherit;
  font-size: 11.5px;
}

.ntb-menu .ntb-menu__check {
  color: var(--accent-ink);
}
</style>
