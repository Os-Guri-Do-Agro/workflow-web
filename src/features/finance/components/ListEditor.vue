<script setup lang="ts">
import { ref } from 'vue'
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-vue-next'

/**
 * Lista editável de textos (categorias, centros de custo): renomear na linha,
 * subir e descer (teclado e toque), tirar e acrescentar. Quem grava é a tela.
 */
const props = withDefaults(
  defineProps<{
    modelValue: string[]
    label: string
    placeholder?: string
    /** Itens que não saem (ex.: a categoria do pagamento de nota). */
    locked?: string[]
    lockedHint?: string
    disabled?: boolean
  }>(),
  { placeholder: 'Novo item', locked: () => [], lockedHint: '', disabled: false },
)
const emit = defineEmits<{ 'update:modelValue': [v: string[]] }>()

const draft = ref('')
const error = ref('')

function set(list: string[]) {
  emit('update:modelValue', list)
}
function move(i: number, d: number) {
  const j = i + d
  if (j < 0 || j >= props.modelValue.length) return
  const list = [...props.modelValue]
  ;[list[i], list[j]] = [list[j]!, list[i]!]
  set(list)
}
function rename(i: number, value: string) {
  const list = [...props.modelValue]
  list[i] = value
  set(list)
}
function remove(i: number) {
  set(props.modelValue.filter((_, k) => k !== i))
}
function add() {
  error.value = ''
  const text = draft.value.trim()
  if (!text) return
  if (props.modelValue.some((x) => x.trim().toLowerCase() === text.toLowerCase())) {
    error.value = `"${text}" já está na lista.`
    return
  }
  set([...props.modelValue, text])
  draft.value = ''
}
const isLocked = (v: string) => props.locked.includes(v)
</script>

<template>
  <div class="le">
    <ol class="le-list" :aria-label="label">
      <li v-for="(item, i) in modelValue" :key="i" class="le-row">
        <span class="le-n mk-num" aria-hidden="true">{{ i + 1 }}</span>
        <input
          class="mk-input le-input"
          :value="item"
          maxlength="60"
          :aria-label="`${label}: item ${i + 1}`"
          :disabled="disabled"
          @input="rename(i, ($event.target as HTMLInputElement).value)"
        />
        <button type="button" class="mk-icon-btn" :aria-label="`Subir ${item}`" title="Subir" :disabled="disabled || i === 0" @click="move(i, -1)">
          <ArrowUp :size="14" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="mk-icon-btn"
          :aria-label="`Descer ${item}`"
          title="Descer"
          :disabled="disabled || i === modelValue.length - 1"
          @click="move(i, 1)"
        >
          <ArrowDown :size="14" aria-hidden="true" />
        </button>
        <button
          type="button"
          class="mk-icon-btn"
          :aria-label="`Tirar ${item}`"
          :title="isLocked(item) ? lockedHint : 'Tirar'"
          :disabled="disabled || isLocked(item)"
          @click="remove(i)"
        >
          <X :size="14" aria-hidden="true" />
        </button>
      </li>
      <li v-if="!modelValue.length" class="le-empty fm-sub">Lista vazia.</li>
    </ol>
    <form class="le-add" @submit.prevent="add">
      <input v-model="draft" class="mk-input" maxlength="60" :placeholder="placeholder" :aria-label="`Acrescentar em ${label}`" :disabled="disabled" />
      <button type="submit" class="mk-btn" :disabled="disabled || !draft.trim()">
        <Plus :size="14" aria-hidden="true" /> Acrescentar
      </button>
    </form>
    <p v-if="error" class="mk-error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.le {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.le-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.le-row {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 6px 4px 10px;
  border-bottom: 1px solid var(--border);
}

.le-row:last-child {
  border-bottom: 0;
}

.le-n {
  width: 18px;
  color: var(--text-4);
  font-size: 11.5px;
  text-align: right;
}

.le-input {
  flex: 1;
  min-width: 0;
  border-color: transparent;
  background: transparent;
}

.le-input:hover {
  border-color: var(--border);
}

.le-empty {
  padding: 10px 12px;
}

.le-add {
  display: flex;
  gap: 6px;
}

.le-add .mk-input {
  flex: 1;
  min-width: 0;
}

.mk-icon-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
</style>
