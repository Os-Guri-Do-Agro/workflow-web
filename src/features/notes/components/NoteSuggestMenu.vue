<script setup lang="ts">
/**
 * O menu de TODAS as sugestões da nota: "/" (blocos, com grupos e atalhos),
 * "@" (pessoas), "#" (tarefas), "[[" (notas) e ":" (emoji). A extensão só
 * publica o estado (`extensions/suggestion.ts`); aqui fica o desenho e a
 * posição, sem montar Vue dentro do ProseMirror.
 *
 * Teclado: o foco nunca sai do texto. Setas, Enter/Tab e Esc são tratados na
 * extensão, e o campo editável aponta para a opção ativa
 * (`aria-activedescendant`), que é o que o leitor de tela anuncia.
 *
 * Posição: logo abaixo do cursor; sem espaço embaixo (contando o teclado do
 * celular e a barra acima dele), abre para cima. Acompanha a rolagem.
 */
import { computed, nextTick, onBeforeUnmount, ref, watch, type Component } from 'vue'
import {
  AtSign,
  CalendarDays,
  ChevronRight,
  Code2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  ImageUp,
  Info,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  ListTree,
  Minus,
  OctagonAlert,
  Paperclip,
  Pilcrow,
  Quote,
  Sigma,
  Smile,
  SquareCheck,
  Table as TableIcon,
  TriangleAlert,
  Video,
} from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import { statusSpec } from '@/features/tasks/task-meta'
import { optionId, type MenuEntry, type SuggestState } from '../extensions/suggestion'

const props = withDefaults(defineProps<{ state: SuggestState; width?: number; hint?: boolean }>(), {
  width: 300,
  hint: false,
})

/** O índice ativo é de quem criou o estado; aqui só avisamos o mouse por cima. */
const emit = defineEmits<{ hover: [number] }>()

const ICONS: Record<string, Component> = {
  AtSign,
  CalendarDays,
  ChevronRight,
  Code2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Image: ImageIcon,
  ImageUp,
  Info,
  Lightbulb,
  List,
  ListChecks,
  ListOrdered,
  ListTree,
  Minus,
  OctagonAlert,
  Paperclip,
  Pilcrow,
  Quote,
  Sigma,
  Smile,
  SquareCheck,
  Table: TableIcon,
  TriangleAlert,
  Video,
}

const list = ref<HTMLElement | null>(null)
const rect = ref<DOMRect | null>(null)
const MAX_HEIGHT = 340
const GAP = 6

/** Relê a posição do cursor (rolagem e mudança de tamanho com o menu aberto). */
function remeasure() {
  rect.value = props.state.clientRect?.() ?? props.state.rect
}

watch(
  () => [props.state.open, props.state.rect] as const,
  ([open]) => {
    if (open) remeasure()
  },
  { immediate: true },
)

let raf = 0
const onMove = () => {
  if (!props.state.open) return
  cancelAnimationFrame(raf)
  raf = requestAnimationFrame(remeasure)
}
window.addEventListener('scroll', onMove, true)
window.addEventListener('resize', onMove)
window.visualViewport?.addEventListener('resize', onMove)
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  window.removeEventListener('scroll', onMove, true)
  window.removeEventListener('resize', onMove)
  window.visualViewport?.removeEventListener('resize', onMove)
})

const position = computed(() => {
  const r = rect.value
  if (!r) return { display: 'none' }
  const vv = window.visualViewport
  const top = vv ? vv.offsetTop : 0
  // A barra de formatação do celular (52 px) mora acima do teclado.
  const bar = document.querySelector('[data-note-keyboard-bar]') ? 56 : 0
  const bottom = (vv ? vv.offsetTop + vv.height : window.innerHeight) - bar
  const width = Math.min(props.width, window.innerWidth - 16)
  const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8))
  const below = bottom - r.bottom - GAP
  const above = r.top - top - GAP
  const openUp = below < Math.min(MAX_HEIGHT, 220) && above > below
  const maxHeight = Math.max(120, Math.min(MAX_HEIGHT, openUp ? above : below))
  return openUp
    ? { left: `${left}px`, width: `${width}px`, maxHeight: `${maxHeight}px`, bottom: `${window.innerHeight - r.top + GAP}px` }
    : { left: `${left}px`, width: `${width}px`, maxHeight: `${maxHeight}px`, top: `${r.bottom + GAP}px` }
})

watch(
  () => props.state.index,
  async () => {
    await nextTick()
    list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  },
)

const showGroups = computed(() => props.state.items.some((e) => e.group))

function groupStart(i: number): string | null {
  const entry = props.state.items[i]
  if (!showGroups.value || !entry?.group) return null
  return i === 0 || props.state.items[i - 1]?.group !== entry.group ? entry.group : null
}

function statusOf(entry: MenuEntry) {
  return entry.leading?.kind === 'status' ? statusSpec(entry.leading.status) : null
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="state.open"
      :id="state.id"
      ref="list"
      class="note-suggest-menu"
      :class="{ 'note-suggest-menu--grouped': showGroups }"
      :style="position"
      role="listbox"
      :aria-label="state.label"
      :data-testid="state.id"
      @mousedown.prevent
    >
      <template v-for="(entry, i) in state.items" :key="entry.key">
        <div v-if="groupStart(i)" class="nsm-group" role="presentation">{{ groupStart(i) }}</div>
        <div
          :id="optionId(state, i)"
          class="nsm-item"
          :class="{ 'nsm-item--active': i === state.index }"
          role="option"
          :aria-selected="i === state.index"
          :data-key="entry.key"
          @mouseenter="emit('hover', i)"
          @mousedown.prevent="state.select(entry)"
        >
          <span class="nsm-lead" :class="`nsm-lead--${entry.leading?.kind ?? 'none'}`" aria-hidden="true">
            <component :is="ICONS[entry.leading.icon]" v-if="entry.leading?.kind === 'icon'" :size="16" />
            <span v-else-if="entry.leading?.kind === 'emoji'" class="nsm-emoji">{{ entry.leading.char }}</span>
            <PersonAvatar
              v-else-if="entry.leading?.kind === 'person'"
              :id="entry.leading.id"
              :name="entry.leading.name"
              :size="22"
              decorative
            />
            <component :is="statusOf(entry)!.icon" v-else-if="entry.leading?.kind === 'status'" :size="15" />
            <template v-else-if="entry.leading?.kind === 'note'">
              <span v-if="entry.leading.emoji" class="nsm-emoji">{{ entry.leading.emoji }}</span>
              <FileText v-else :size="15" />
            </template>
          </span>
          <span class="nsm-text">
            <span class="nsm-title">{{ entry.label }}</span>
            <span v-if="entry.description" class="nsm-desc">{{ entry.description }}</span>
          </span>
          <kbd v-if="entry.shortcut" class="nsm-kbd">{{ entry.shortcut }}</kbd>
          <span v-if="statusOf(entry)" class="note-sr">, {{ statusOf(entry)!.label }}</span>
        </div>
      </template>
      <div v-if="!state.items.length" class="nsm-empty" role="option" aria-disabled="true" aria-selected="false">
        {{ state.loading ? 'Procurando' : state.emptyText }}
      </div>
      <div v-if="hint && state.items.length" class="nsm-hint" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> navegar</span>
        <span><kbd>Enter</kbd> inserir</span>
        <span><kbd>Esc</kbd> fechar</span>
      </div>
    </div>
  </Teleport>
</template>

<style>
/* Global: o menu é teleportado para o body. */
.note-suggest-menu {
  position: fixed;
  z-index: 2600;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 4px;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md, 8px);
  box-shadow: var(--shadow-overlay);
  font-family: var(--font-family);
}

.nsm-group {
  padding: 8px 8px 4px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 650;
}

.nsm-group:first-child {
  padding-top: 4px;
}

.nsm-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 36px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  color: var(--text);
  cursor: pointer;
}

.nsm-item--active {
  background: var(--surface-2);
}

.nsm-lead {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--text-2);
}

.nsm-lead--icon {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
}

.nsm-item--active .nsm-lead--icon {
  border-color: var(--border-strong);
  color: var(--accent-ink);
}

.nsm-emoji {
  font-size: 18px;
  line-height: 1;
}

.nsm-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.nsm-title,
.nsm-desc {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nsm-title {
  font-size: 13px;
  font-weight: 550;
  line-height: 1.3;
}

.nsm-desc {
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.3;
}

.nsm-kbd,
.nsm-hint kbd {
  flex: none;
  padding: 1px 5px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs, 4px);
  background: var(--surface-2);
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11px;
  line-height: 1.5;
}

.nsm-empty {
  padding: 10px;
  color: var(--text-3);
  font-size: 12.5px;
}

.nsm-hint {
  display: flex;
  gap: 12px;
  margin: 4px -4px -4px;
  padding: 6px 10px;
  border-top: 1px solid var(--border);
  color: var(--text-3);
  font-size: 12px;
}

.nsm-hint kbd {
  margin-right: 2px;
}

@media (pointer: coarse) {
  .nsm-item {
    min-height: 44px;
  }
  .nsm-hint {
    display: none;
  }
}
</style>
