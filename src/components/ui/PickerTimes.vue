<script setup lang="ts">
/**
 * Lista de horários do TimeField (spec central/15, D6): "Agora" no topo e as
 * sugestões no passo do campo. Peça interna; o TimeField guarda o horário em
 * destaque e trata o teclado. Abre rolada até o horário do campo (ou o mais
 * perto dele).
 */
import { nextTick, onMounted, ref, watch } from 'vue'
import { Clock3 } from 'lucide-vue-next'

const props = defineProps<{
  options: readonly string[]
  /** Horário gravado ('' sem). */
  selected: string
  /** Horário em destaque (teclado) ou o mais perto do campo. */
  active: string | null
  /** id da lista; cada horário é `${idBase}-t${hhmm}`. */
  idBase: string
  variant: 'popover' | 'sheet'
  showActive: boolean
  showNow: boolean
  /** Agora, 'HH:MM'. */
  now: string
  /** "Limpar" no pé (só com horário gravado). */
  clearable?: boolean
}>()

const emit = defineEmits<{
  pick: [value: string]
  now: []
  clear: []
  key: [event: KeyboardEvent]
  keyFocus: []
}>()

const listEl = ref<HTMLElement | null>(null)

const optionId = (t: string) => `${props.idBase}-t${t.replace(':', '')}`

/** Rola a lista até o horário: no meio ao abrir, o mínimo ao andar com o teclado. */
function reveal(center: boolean) {
  const list = listEl.value
  const target = props.active ?? props.selected
  if (!list || !target) return
  const el = list.querySelector<HTMLElement>(`[data-time="${target}"]`)
  if (!el) return
  if (center) {
    list.scrollTop = el.offsetTop - list.clientHeight / 2 + el.offsetHeight / 2
  } else if (el.offsetTop < list.scrollTop) {
    list.scrollTop = el.offsetTop
  } else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight
  }
}

onMounted(() => void nextTick(() => reveal(true)))
watch(
  () => props.active,
  () => reveal(false),
  { flush: 'post' },
)

function onListFocus(event: FocusEvent) {
  if ((event.target as HTMLElement).matches(':focus-visible')) emit('keyFocus')
}
</script>

<template>
  <div class="dtf-times" :class="`dtf-times--${variant}`">
    <button v-if="showNow" type="button" class="dtf-times__now" @click="emit('now')">
      <Clock3 :size="14" aria-hidden="true" />
      Agora
      <span class="dtf-times__now-value">{{ now }}</span>
    </button>
    <ul
      :id="idBase"
      ref="listEl"
      class="dtf-times__list"
      role="listbox"
      aria-label="Horários"
      :tabindex="variant === 'sheet' ? 0 : undefined"
      :aria-activedescendant="variant === 'sheet' && showActive && active ? optionId(active) : undefined"
      @keydown="emit('key', $event)"
      @focus="onListFocus"
    >
      <li
        v-for="t in options"
        :id="optionId(t)"
        :key="t"
        role="option"
        class="dtf-time"
        :class="{ 'is-selected': t === selected, 'is-active': showActive && t === active }"
        :aria-selected="t === selected"
        :data-time="t"
        @click="emit('pick', t)"
      >
        {{ t }}
      </li>
    </ul>
    <div v-if="clearable && selected" class="dtf-times__foot">
      <button v-if="variant === 'popover'" type="button" class="dtf-preset" @click="emit('clear')">Limpar</button>
      <button v-else type="button" class="dtf-chip dtf-chip--clear" @click="emit('clear')">Limpar</button>
    </div>
  </div>
</template>
