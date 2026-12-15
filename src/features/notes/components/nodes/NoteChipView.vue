<script setup lang="ts">
/**
 * Chip de pessoa (`@`), tarefa (`#`) e nota (`[[`) dentro do texto.
 *
 * - Tarefa: chave, título e o status AO VIVO (árvore do seletor de tarefas da
 *   empresa ativa); fora dela, o status gravado na inserção. Abre a tarefa por
 *   `/activity/:id`, que acha empresa e mês sozinho.
 * - Nota: título ao vivo (renomear a nota renomeia o chip) e o emoji dela.
 *   Nota apagada aparece riscada, sem quebrar o texto.
 * - Pessoa: foto ou iniciais e o nome; o clique mostra o cartão da pessoa.
 *
 * Ctrl/⌘ + clique abre em outra aba (o chip é um link de verdade).
 */
import { computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'reka-ui'
import { FileText, FileX } from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import { usePeopleDirectory } from '@/composables/usePeopleDirectory'
import { statusSpec } from '@/features/tasks/task-meta'
import { NOTE_VIEW_CONTEXT } from '../../note-view-context'

const props = defineProps(nodeViewProps)
const ctx = inject(NOTE_VIEW_CONTEXT, null)
const router = useRouter()
const { personFor } = usePeopleDirectory()

const kind = computed(() =>
  props.node.type.name === 'taskLink' ? 'task' : props.node.type.name === 'noteLink' ? 'note' : 'person',
)
const id = computed(() => String(props.node.attrs.id ?? ''))
const storedLabel = computed(() => String(props.node.attrs.label ?? ''))

// ── Tarefa ──
const liveTask = computed(() => (kind.value === 'task' ? ctx?.taskById.value.get(id.value) : undefined))
const status = computed(() => statusSpec(liveTask.value?.status ?? (props.node.attrs.status as string | null)))
const taskTitle = computed(() => liveTask.value?.title ?? storedLabel.value)
const taskKeyText = computed(() => (props.node.attrs.key as string | null) ?? '')
const done = computed(() => status.value.value === 'DONE')

// ── Nota ──
const liveNote = computed(() => (kind.value === 'note' ? ctx?.noteById.value?.get(id.value) : undefined))
const noteMissing = computed(() => kind.value === 'note' && !!ctx?.noteById.value && !liveNote.value)
const noteTitle = computed(() => liveNote.value?.title || storedLabel.value || 'Sem título')

// ── Pessoa ──
const person = computed(() => (kind.value === 'person' ? personFor({ id: id.value, name: storedLabel.value }) : null))
const personName = computed(() => person.value?.name || storedLabel.value || 'Pessoa')

const href = computed(() =>
  kind.value === 'task' ? `/activity/${id.value}` : kind.value === 'note' ? `/notes/${id.value}` : undefined,
)

const ariaLabel = computed(() => {
  if (kind.value === 'task') return `Tarefa ${taskKeyText.value} ${taskTitle.value}, ${status.value.label}`
  if (kind.value === 'note') return noteMissing.value ? `Nota ${noteTitle.value}, apagada` : `Nota ${noteTitle.value}`
  return `Pessoa ${personName.value}`
})

function open(event: MouseEvent) {
  if (!href.value || noteMissing.value) {
    event.preventDefault()
    return
  }
  // Ctrl/⌘/meio: o navegador abre em outra aba.
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) return
  event.preventDefault()
  void router.push(href.value)
}
</script>

<template>
  <NodeViewWrapper
    as="span"
    class="note-chip"
    :class="[`note-chip--${kind}`, { 'note-chip--done': done && kind === 'task', 'note-chip--missing': noteMissing }]"
    :data-type="node.type.name"
    :data-testid="`note-chip-${kind}`"
  >
    <a
      v-if="kind !== 'person'"
      :href="noteMissing ? undefined : href"
      class="note-chip__body"
      :aria-label="ariaLabel"
      :title="noteMissing ? 'Essa nota não existe mais' : ariaLabel"
      contenteditable="false"
      draggable="false"
      @click="open"
    >
      <template v-if="kind === 'task'">
        <component :is="status.icon" :size="13" class="note-chip__status" aria-hidden="true" />
        <span v-if="taskKeyText" class="note-chip__key">{{ taskKeyText }}</span>
        <span class="note-chip__label">{{ taskTitle }}</span>
      </template>
      <template v-else>
        <span v-if="liveNote?.emoji" class="note-chip__emoji" aria-hidden="true">{{ liveNote.emoji }}</span>
        <component :is="noteMissing ? FileX : FileText" v-else :size="13" class="note-chip__icon" aria-hidden="true" />
        <span class="note-chip__label">{{ noteTitle }}</span>
      </template>
    </a>

    <PopoverRoot v-else>
      <PopoverTrigger as-child>
        <button type="button" class="note-chip__body" :aria-label="ariaLabel" contenteditable="false">
          <PersonAvatar :id="id" :name="personName" :size="16" decorative />
          <span class="note-chip__label">{{ personName }}</span>
        </button>
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent class="dd-menu note-person-card" :side-offset="6" align="start">
          <PersonAvatar :id="id" :name="personName" :size="36" decorative />
          <div class="note-person-card__text">
            <strong>{{ personName }}</strong>
            <span v-if="person?.email">{{ person.email }}</span>
            <span v-else class="note-person-card__muted">Mencionada nesta nota, sem aviso</span>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </NodeViewWrapper>
</template>
