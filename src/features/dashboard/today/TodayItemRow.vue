<script setup lang="ts">
/**
 * Linha de item do "Hoje" que não é tarefa (peça para aprovar, conta, nota,
 * reunião). Mesma gramática da linha de tarefa: o link (ícone e título) se
 * estica sobre a linha, a meta e as ações ficam por cima. Classes `ti-*` (as
 * `row-*` são das tarefas). Estilo em `today.css`.
 */
import type { Component } from 'vue'
import { useRouter } from 'vue-router'

const props = withDefaults(
  defineProps<{
    kind: string
    to: string
    icon: Component
    title: string
    /** Complemento do título em cinza ("de Ana Beatriz"). */
    sub?: string
    iconTone?: '' | 'late' | 'now'
    now?: boolean
    past?: boolean
    busy?: boolean
    /**
     * Abrir com efeito (a conversa marca como vista e leva ao comentário).
     * Com ele, o clique no link e na meta chama `@open` em vez de só navegar.
     */
    onOpen?: () => void
  }>(),
  { sub: '', iconTone: '', now: false, past: false, busy: false, onOpen: undefined },
)

const router = useRouter()
function open() {
  if (props.onOpen) props.onOpen()
  else void router.push(props.to)
}
function onLinkClick(event: MouseEvent) {
  // Ctrl/Cmd e botão do meio continuam abrindo em outra aba, sem o efeito.
  if (!props.onOpen || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return
  event.preventDefault()
  props.onOpen()
}
</script>

<template>
  <li
    class="ti"
    :data-kind="kind"
    :class="{ 'ti--now': now, 'ti--past': past, 'ti--busy': busy }"
  >
    <RouterLink :to="to" class="ti-main" @click="onLinkClick">
      <component :is="icon" class="ti-icon" :class="iconTone ? `ti-icon--${iconTone}` : ''" aria-hidden="true" />
      <span class="ti-title">{{ title }}<span v-if="sub" class="ti-sub"> {{ sub }}</span></span>
    </RouterLink>
    <span class="ti-meta" @click="open"><slot name="meta" /></span>
    <div v-if="$slots.actions" class="ti-actions" role="group" :aria-label="`Ações de ${title}`">
      <slot name="actions" />
    </div>
  </li>
</template>
