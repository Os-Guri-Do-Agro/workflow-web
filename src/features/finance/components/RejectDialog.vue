<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { CircleAlert, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'

/** Devolver a nota com motivo (5 a 500 caracteres; a pessoa recebe o motivo). */
const props = withDefaults(defineProps<{ modelValue: boolean; who: string; loading?: boolean; error?: string }>(), {
  loading: false,
  error: '',
})
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; confirm: [reason: string] }>()

const reason = ref('')
const local = ref('')
watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      reason.value = ''
      local.value = ''
    }
  },
)
const len = computed(() => reason.value.trim().length)

function submit() {
  local.value = ''
  if (len.value < 5) return void (local.value = 'Explique o motivo em pelo menos 5 letras.')
  if (len.value > 500) return void (local.value = 'O motivo passa de 500 caracteres.')
  emit('confirm', reason.value.trim())
}
</script>

<template>
  <AppDialog :model-value="modelValue" label="Devolver a nota" size="md" :loading="loading" persistent @update:model-value="emit('update:modelValue', $event)">
    <form novalidate data-testid="reject-dialog" @submit.prevent="submit">
      <header class="fm-dlg-head">
        <CircleAlert :size="18" aria-hidden="true" />
        <h2>Devolver a nota</h2>
        <button type="button" class="mk-icon-btn" aria-label="Fechar" :disabled="loading" @click="emit('update:modelValue', false)"><X :size="16" /></button>
      </header>
      <div class="fm-dlg-body">
        <p class="fm-sub rd-msg">{{ who }} recebe o aviso com o motivo e corrige pela tela de notas fiscais.</p>
        <label class="mk-field">
          <span class="mk-label">Motivo</span>
          <textarea
            v-model="reason"
            class="mk-textarea"
            rows="3"
            maxlength="500"
            placeholder="Ex.: o valor não bate com o combinado; o CNPJ do tomador está errado."
            required
          />
          <span class="fm-sub rd-count" aria-live="polite">{{ len }}/500</span>
        </label>
        <p v-if="local || error" class="mk-error" role="alert">{{ local || error }}</p>
      </div>
      <footer class="fm-dlg-foot">
        <button type="button" class="mk-btn mk-btn--ghost" :disabled="loading" @click="emit('update:modelValue', false)">Cancelar</button>
        <button type="submit" class="mk-btn mk-btn--primary" :disabled="loading">{{ loading ? 'Devolvendo...' : 'Devolver' }}</button>
      </footer>
    </form>
  </AppDialog>
</template>

<style scoped>
.rd-msg {
  margin: 0;
  font-size: 13px;
}

.rd-count {
  align-self: flex-end;
  font-variant-numeric: tabular-nums;
}
</style>
