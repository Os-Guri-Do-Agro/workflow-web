<script setup lang="ts">
/**
 * Menu flutuante da seleção (spec notas-v2, item 7).
 *
 * - "Transformar em": texto, títulos, listas, citação, destaque e código;
 * - formatação (negrito, itálico, sublinhado, tachado, código);
 * - link editado ali mesmo (Ctrl+K abre; colar uma URL com texto selecionado
 *   já vira link, pelo `linkOnPaste` do StarterKit);
 * - cor do texto e realce pelos tokens da paleta (`--tag-*`), gravados como
 *   `var(--tag-x)`: a cor acompanha o tema claro e o escuro.
 *
 * Os painéis abrem DENTRO do menu (não em portal): com o foco no menu ele
 * continua de pé. Teclado: Alt+F10 leva o foco do texto para o menu, as setas
 * andam entre os botões e o Esc volta ao texto.
 *
 * No toque ele não abre (spec v2-celular-roadmap-notas, D3): o menu nativo de
 * seleção já ocupa aquele lugar e a formatação mora na barra acima do teclado.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from 'vue'
import { useEventListener } from '@vueuse/core'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import { isTextSelection, type Editor } from '@tiptap/vue-3'
import type { Editor as CoreEditor } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import {
  Baseline,
  Bold,
  Check,
  ChevronDown,
  Code,
  Code2,
  ExternalLink,
  Heading1,
  Heading2,
  Heading3,
  Info,
  Italic,
  Link as LinkIcon,
  List,
  ListChecks,
  ListOrdered,
  Pilcrow,
  Quote,
  Strikethrough,
  Underline as UnderlineIcon,
  Unlink,
  X,
} from 'lucide-vue-next'
import { usePhoneViewport } from '@/composables/usePhoneViewport'

const props = defineProps<{
  editor: Editor | undefined
  /** Sobe a cada Ctrl+K (pedido de editar o link). */
  linkRequest: number
}>()

type Mode = 'main' | 'turn' | 'link' | 'color'
const mode = ref<Mode>('main')
const root = ref<HTMLElement | null>(null)

// ── Estado reativo do editor (o objeto Editor não é reativo) ──
const tick = ref(0)
let detach: (() => void) | null = null
watch(
  () => props.editor,
  (editor) => {
    detach?.()
    detach = null
    if (!editor) return
    const bump = () => (tick.value += 1)
    const reset = () => {
      if (mode.value !== 'link') mode.value = 'main'
    }
    editor.on('transaction', bump)
    editor.on('selectionUpdate', bump)
    editor.on('blur', reset)
    detach = () => {
      editor.off('transaction', bump)
      editor.off('selectionUpdate', bump)
      editor.off('blur', reset)
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => detach?.())

const is = (name: string, attrs?: Record<string, unknown>) => {
  void tick.value
  return props.editor?.isActive(name, attrs) ?? false
}
const chain = () => props.editor?.chain().focus()

// ── Transformar em ──
interface TurnOption {
  key: string
  label: string
  icon: Component
  active: () => boolean
  run: () => void
}

const TURN: TurnOption[] = [
  { key: 'paragraph', label: 'Texto', icon: Pilcrow, active: () => is('paragraph') && !is('bulletList') && !is('orderedList') && !is('taskList') && !is('blockquote') && !is('callout'), run: () => chain()?.clearNodes().setParagraph().run() },
  { key: 'h1', label: 'Título 1', icon: Heading1, active: () => is('heading', { level: 1 }), run: () => chain()?.clearNodes().setHeading({ level: 1 }).run() },
  { key: 'h2', label: 'Título 2', icon: Heading2, active: () => is('heading', { level: 2 }), run: () => chain()?.clearNodes().setHeading({ level: 2 }).run() },
  { key: 'h3', label: 'Título 3', icon: Heading3, active: () => is('heading', { level: 3 }), run: () => chain()?.clearNodes().setHeading({ level: 3 }).run() },
  { key: 'bulletList', label: 'Lista', icon: List, active: () => is('bulletList'), run: () => chain()?.clearNodes().toggleBulletList().run() },
  { key: 'orderedList', label: 'Lista numerada', icon: ListOrdered, active: () => is('orderedList'), run: () => chain()?.clearNodes().toggleOrderedList().run() },
  { key: 'taskList', label: 'Lista de tarefas', icon: ListChecks, active: () => is('taskList'), run: () => chain()?.clearNodes().toggleTaskList().run() },
  { key: 'blockquote', label: 'Citação', icon: Quote, active: () => is('blockquote'), run: () => chain()?.clearNodes().toggleBlockquote().run() },
  { key: 'callout', label: 'Destaque', icon: Info, active: () => is('callout'), run: () => chain()?.clearNodes().setCallout({ tone: 'note' }).run() },
  { key: 'codeBlock', label: 'Código', icon: Code2, active: () => is('codeBlock'), run: () => chain()?.clearNodes().toggleCodeBlock().run() },
]

const currentTurn = computed(() => {
  void tick.value
  return [...TURN].reverse().find((o) => o.key !== 'paragraph' && o.active()) ?? TURN[0]!
})

function turnInto(option: TurnOption) {
  option.run()
  mode.value = 'main'
}

// ── Formatação ──
const MARKS = [
  { key: 'bold', label: 'Negrito', hint: 'Ctrl+B', icon: Bold, run: () => chain()?.toggleBold().run() },
  { key: 'italic', label: 'Itálico', hint: 'Ctrl+I', icon: Italic, run: () => chain()?.toggleItalic().run() },
  { key: 'underline', label: 'Sublinhado', hint: 'Ctrl+U', icon: UnderlineIcon, run: () => chain()?.toggleUnderline().run() },
  { key: 'strike', label: 'Tachado', hint: 'Ctrl+Shift+S', icon: Strikethrough, run: () => chain()?.toggleStrike().run() },
  { key: 'code', label: 'Código', hint: 'Ctrl+E', icon: Code, run: () => chain()?.toggleCode().run() },
]

// ── Cores (tokens da paleta; ver tokens.ts) ──
const COLORS = [
  { key: 'slate', label: 'Cinza' },
  { key: 'red', label: 'Vermelho' },
  { key: 'orange', label: 'Laranja' },
  { key: 'amber', label: 'Âmbar' },
  { key: 'green', label: 'Verde' },
  { key: 'blue', label: 'Azul' },
  { key: 'purple', label: 'Roxo' },
  { key: 'pink', label: 'Rosa' },
] as const
const textColor = (key: string) => `var(--tag-${key})`
const markColor = (key: string) => `color-mix(in srgb, var(--tag-${key}) 26%, transparent)`

const activeText = computed(() => {
  void tick.value
  return (props.editor?.getAttributes('textStyle').color as string | undefined) ?? ''
})
const activeMark = computed(() => {
  void tick.value
  return (props.editor?.getAttributes('highlight').color as string | undefined) ?? ''
})

function setText(color: string | null) {
  if (color) chain()?.setColor(color).run()
  else chain()?.unsetColor().run()
}
function setMark(color: string | null) {
  if (color) chain()?.setHighlight({ color }).run()
  else chain()?.unsetHighlight().run()
}

// ── Link ──
const linkUrl = ref('')
const linkInput = ref<HTMLInputElement | null>(null)
const hadLink = ref(false)

async function openLink() {
  if (!props.editor) return
  const href = (props.editor.getAttributes('link').href as string | undefined) ?? ''
  hadLink.value = !!href
  linkUrl.value = href
  mode.value = 'link'
  await nextTick()
  linkInput.value?.focus()
  linkInput.value?.select()
}

function normalizeUrl(raw: string): string {
  const url = raw.trim()
  if (!url) return ''
  if (/^(https?:|mailto:|tel:|\/|#)/i.test(url)) return url
  if (/^[\w.+-]+@[\w-]+\.[\w.]+$/.test(url)) return `mailto:${url}`
  return `https://${url}`
}

function applyLink() {
  const href = normalizeUrl(linkUrl.value)
  const c = props.editor?.chain().focus().extendMarkRange('link')
  if (href) c?.setLink({ href }).run()
  else c?.unsetLink().run()
  closeLink()
}

function removeLink() {
  props.editor?.chain().focus().extendMarkRange('link').unsetLink().run()
  closeLink()
}

function closeLink() {
  mode.value = 'main'
  linkUrl.value = ''
}

function cancelLink() {
  closeLink()
  props.editor?.commands.focus()
}

watch(
  () => props.linkRequest,
  () => {
    const ed = props.editor
    if (!ed || phone.value || ed.state.selection.empty) return
    void openLink()
  },
)

// ── Teclado: Alt+F10 entra, setas andam, Esc volta ──
function buttons(): HTMLElement[] {
  return Array.from(root.value?.querySelectorAll<HTMLElement>('[data-bubble-btn]') ?? [])
}

function onKeydown(event: KeyboardEvent) {
  if (mode.value === 'link') return
  const list = buttons()
  const at = list.indexOf(document.activeElement as HTMLElement)
  const vertical = mode.value === 'turn'
  const next = vertical ? 'ArrowDown' : 'ArrowRight'
  const prev = vertical ? 'ArrowUp' : 'ArrowLeft'
  if (event.key === 'Escape') {
    event.preventDefault()
    if (mode.value !== 'main') {
      mode.value = 'main'
      void nextTick(() => buttons()[0]?.focus())
    } else props.editor?.commands.focus()
    return
  }
  if (event.key !== next && event.key !== prev && event.key !== 'Home' && event.key !== 'End') return
  event.preventDefault()
  if (!list.length) return
  let i = at
  if (event.key === next) i = (at + 1) % list.length
  else if (event.key === prev) i = (at - 1 + list.length) % list.length
  else if (event.key === 'Home') i = 0
  else i = list.length - 1
  list[i]?.focus()
}

useEventListener(document, 'keydown', (event: KeyboardEvent) => {
  if (event.key !== 'F10' || !event.altKey) return
  const ed = props.editor
  if (!ed || !ed.view.hasFocus() || ed.state.selection.empty) return
  event.preventDefault()
  buttons()[0]?.focus()
})

watch(mode, async (m) => {
  if (m === 'turn' || m === 'color') {
    await nextTick()
    // Abriu pelo teclado (foco no menu): o foco entra no painel.
    if (root.value?.contains(document.activeElement)) buttons()[0]?.focus()
  }
})

// ── Só com mouse, caneta ou teclado ──
const phone = usePhoneViewport()
let lastPointer = 'mouse'
useEventListener(
  document,
  'pointerdown',
  (e: PointerEvent) => {
    lastPointer = e.pointerType || 'mouse'
  },
  { capture: true, passive: true },
)

function shouldShow({
  editor,
  element,
  view,
  state,
  from,
  to,
}: {
  editor: CoreEditor
  element: HTMLElement
  view: EditorView
  state: EditorState
  from: number
  to: number
}): boolean {
  if (phone.value || lastPointer === 'touch') return false
  const { doc, selection } = state
  const isEmptyTextBlock = !doc.textBetween(from, to).length && isTextSelection(selection)
  const hasEditorFocus = view.hasFocus() || element.contains(document.activeElement)
  // Imagem, vídeo e chip selecionados têm a própria barra.
  if (!isTextSelection(selection)) return false
  if (editor.isActive('codeBlock')) return false
  return hasEditorFocus && !selection.empty && !isEmptyTextBlock && editor.isEditable
}
</script>

<template>
  <BubbleMenu v-if="editor" :editor="editor" :should-show="shouldShow" class="note-bubble" data-testid="note-bubble">
    <div ref="root" class="nb" role="toolbar" aria-label="Formatar a seleção" @keydown="onKeydown">
      <!-- Link -->
      <div v-if="mode === 'link'" class="nb-link">
        <input
          ref="linkInput"
          v-model="linkUrl"
          type="text"
          inputmode="url"
          class="nb-link__input"
          placeholder="Cole ou digite o endereço"
          aria-label="Endereço do link"
          data-testid="note-link-input"
          @keydown.enter.prevent="applyLink"
          @keydown.esc.prevent="cancelLink"
        />
        <button type="button" class="nb-btn" aria-label="Aplicar o link" title="Aplicar (Enter)" @click="applyLink">
          <Check :size="15" />
        </button>
        <a
          v-if="hadLink && linkUrl"
          class="nb-btn"
          :href="normalizeUrl(linkUrl)"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Abrir o link em outra aba"
          title="Abrir"
        >
          <ExternalLink :size="15" />
        </a>
        <button v-if="hadLink" type="button" class="nb-btn" aria-label="Tirar o link" title="Tirar o link" @click="removeLink">
          <Unlink :size="15" />
        </button>
        <button type="button" class="nb-btn" aria-label="Cancelar" title="Cancelar (Esc)" @click="cancelLink">
          <X :size="15" />
        </button>
      </div>

      <!-- Transformar em -->
      <div v-else-if="mode === 'turn'" class="nb-panel" role="menu" aria-label="Transformar em">
        <button
          v-for="option in TURN"
          :key="option.key"
          type="button"
          class="nb-row"
          role="menuitemradio"
          :aria-checked="currentTurn.key === option.key"
          data-bubble-btn
          @mousedown.prevent
          @click="turnInto(option)"
        >
          <component :is="option.icon" :size="15" aria-hidden="true" />
          <span>{{ option.label }}</span>
          <Check v-if="currentTurn.key === option.key" :size="14" class="nb-row__check" aria-hidden="true" />
        </button>
      </div>

      <!-- Cores -->
      <div v-else-if="mode === 'color'" class="nb-panel nb-colors">
        <p class="nb-colors__title">Cor do texto</p>
        <div class="nb-swatches" role="group" aria-label="Cor do texto">
          <button
            type="button"
            class="nb-swatch"
            :class="{ 'is-on': !activeText }"
            aria-label="Texto na cor padrão"
            title="Padrão"
            data-bubble-btn
            @mousedown.prevent
            @click="setText(null)"
          >
            <span class="nb-swatch__a">A</span>
          </button>
          <button
            v-for="c in COLORS"
            :key="c.key"
            type="button"
            class="nb-swatch"
            :class="{ 'is-on': activeText === textColor(c.key) }"
            :aria-label="`Texto ${c.label.toLowerCase()}`"
            :title="c.label"
            data-bubble-btn
            @mousedown.prevent
            @click="setText(textColor(c.key))"
          >
            <span class="nb-swatch__a" :style="{ color: textColor(c.key) }">A</span>
          </button>
        </div>
        <p class="nb-colors__title">Realce</p>
        <div class="nb-swatches" role="group" aria-label="Realce">
          <button
            type="button"
            class="nb-swatch"
            :class="{ 'is-on': !activeMark && !is('highlight') }"
            aria-label="Sem realce"
            title="Sem realce"
            data-bubble-btn
            @mousedown.prevent
            @click="setMark(null)"
          >
            <X :size="13" />
          </button>
          <button
            v-for="c in COLORS"
            :key="c.key"
            type="button"
            class="nb-swatch"
            :class="{ 'is-on': activeMark === markColor(c.key) }"
            :aria-label="`Realce ${c.label.toLowerCase()}`"
            :title="c.label"
            data-bubble-btn
            @mousedown.prevent
            @click="setMark(markColor(c.key))"
          >
            <span class="nb-swatch__fill" :style="{ background: markColor(c.key) }" />
          </button>
        </div>
      </div>

      <!-- Principal -->
      <div v-else class="nb-main">
        <button
          type="button"
          class="nb-btn nb-btn--turn"
          aria-haspopup="menu"
          :aria-label="`Transformar em. Agora: ${currentTurn.label}`"
          title="Transformar em"
          data-bubble-btn
          @mousedown.prevent
          @click="mode = 'turn'"
        >
          <span>{{ currentTurn.label }}</span>
          <ChevronDown :size="13" aria-hidden="true" />
        </button>
        <span class="nb-sep" aria-hidden="true" />
        <button
          v-for="m in MARKS"
          :key="m.key"
          type="button"
          class="nb-btn"
          :class="{ 'is-on': is(m.key) }"
          :aria-label="m.label"
          :aria-pressed="is(m.key)"
          :title="`${m.label} (${m.hint})`"
          :data-action="m.key"
          data-bubble-btn
          @mousedown.prevent
          @click="m.run()"
        >
          <component :is="m.icon" :size="15" />
        </button>
        <span class="nb-sep" aria-hidden="true" />
        <button
          type="button"
          class="nb-btn"
          :class="{ 'is-on': is('link') }"
          aria-label="Link"
          :aria-pressed="is('link')"
          title="Link (Ctrl+K)"
          data-action="link"
          data-bubble-btn
          @mousedown.prevent
          @click="openLink"
        >
          <LinkIcon :size="15" />
        </button>
        <button
          type="button"
          class="nb-btn"
          :class="{ 'is-on': !!activeText || is('highlight') }"
          aria-haspopup="true"
          aria-label="Cor do texto e realce"
          title="Cor e realce"
          data-action="color"
          data-bubble-btn
          @mousedown.prevent
          @click="mode = 'color'"
        >
          <Baseline :size="15" :style="activeText ? { color: activeText } : undefined" />
        </button>
      </div>
    </div>
  </BubbleMenu>
</template>

<style scoped>
.note-bubble {
  z-index: 2500;
}

.nb {
  padding: 3px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md, 8px);
  box-shadow: var(--shadow-overlay);
  font-family: var(--font-family);
}

.nb-main,
.nb-link {
  display: flex;
  align-items: center;
  gap: 1px;
}

.nb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 30px;
  height: 30px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.nb-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.nb-btn.is-on {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.nb-btn:focus-visible,
.nb-row:focus-visible,
.nb-swatch:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.nb-btn--turn {
  padding: 0 6px 0 8px;
  color: var(--text);
}

.nb-sep {
  width: 1px;
  height: 18px;
  margin: 0 3px;
  background: var(--border);
}

.nb-link__input {
  width: 260px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}

.nb-link__input:focus {
  outline: none;
  border-color: var(--accent);
}

.nb-panel {
  display: flex;
  flex-direction: column;
  min-width: 196px;
  padding: 2px;
}

.nb-row {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.nb-row:hover {
  background: var(--surface-2);
}

.nb-row[aria-checked='true'] {
  color: var(--accent-ink);
}

.nb-row__check {
  margin-left: auto;
}

.nb-colors {
  gap: 4px;
  min-width: 0;
  padding: 4px;
}

.nb-colors__title {
  margin: 2px 2px 0;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 650;
}

.nb-swatches {
  display: grid;
  grid-template-columns: repeat(9, 28px);
  gap: 3px;
}

.nb-swatch {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  cursor: pointer;
}

.nb-swatch:hover {
  border-color: var(--border-strong);
}

.nb-swatch.is-on {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.nb-swatch__a {
  font-size: 14px;
  font-weight: 700;
  line-height: 1;
}

.nb-swatch__fill {
  width: 18px;
  height: 18px;
  border-radius: var(--radius-xs, 4px);
}
</style>
