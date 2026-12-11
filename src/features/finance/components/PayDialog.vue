<script setup lang="ts">
import { ref, watch } from 'vue'
import { Banknote, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import DateField from '@/components/ui/DateField.vue'
import { todayYmd } from '../finance-labels'

/** Data do pagamento (nota ou lançamento, um ou vários). */
const props = withDefaults(
  defineProps<{ modelValue: boolean; title: string; message?: string; confirmLabel?: string; loading?: boolean; error?: string }>(),
  { message: '', confirmLabel: 'Marcar paga', loading: false, error: '' },
)
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; confirm: [paidAt: string] }>()

const paidAt = ref(todayYmd())
const local = ref('')
watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      paidAt.value = todayYmd()
      local.value = ''
    }
  },
)

function submit() {
  local.value = ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(paidAt.value)) return void (local.value = 'Informe a data do pagamento.')
  if (paidAt.value > todayYmd()) return void (local.value = 'O pagamento não pode ser numa data futura.')
  emit('confirm', paidAt.value)
}
</script>

<template>
  <AppDialog :model-value="modelValue" :label="title" size="sm" :loading="loading" @update:model-value="emit('update:modelValue', $event)">
    <form novalidate data-testid="pay-dialog" @submit.prevent="submit">
      <header class="fm-dlg-head">
        <Banknote :size="18" aria-hidden="true" />
        <h2>{{ title }}</h2>
        <button type="button" class="mk-icon-btn" aria-label="Fechar" :disabled="loading" @click="emit('update:modelValue', false)"><X :size="16" /></button>
      </header>
      <div class="fm-dlg-body">
        <p v-if="message" class="fm-sub pd-msg">{{ message }}</p>
        <label class="mk-field">
          <span class="mk-label">Pago em</span>
          <DateField v-model="paidAt" class="mk-input" :max="todayYmd()" required />
        </label>
        <p v-if="local || error" class="mk-error" role="alert">{{ local || error }}</p>
      </div>
      <footer class="fm-dlg-foot">
        <button type="button" class="mk-btn mk-btn--ghost" :disabled="loading" @click="emit('update:modelValue', false)">Cancelar</button>
        <button type="submit" class="mk-btn mk-btn--primary" :disabled="loading">{{ loading ? 'Salvando...' : confirmLabel }}</button>
      </footer>
    </form>
  </AppDialog>
</template>

<style scoped>
.pd-msg {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
}
</style>
