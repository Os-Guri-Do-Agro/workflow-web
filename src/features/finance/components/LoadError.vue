<script setup lang="ts">
import axios from 'axios'
import { computed } from 'vue'
import { getApiErrorMessage } from '@/service/api'

/** Falha ao carregar (rede, 5xx): a frase e "Tentar de novo". Nunca "nenhum" quando nem chegou. */
const props = withDefaults(defineProps<{ error?: unknown; fallback?: string; busy?: boolean }>(), {
  error: undefined,
  fallback: 'Não foi possível carregar.',
  busy: false,
})
const emit = defineEmits<{ retry: [] }>()
const message = computed(() => {
  // Sem resposta: o servidor nem foi alcançado (fora do ar ou sem internet).
  if (axios.isAxiosError(props.error) && !props.error.response) {
    return `${props.fallback} O servidor não respondeu; confira a conexão.`
  }
  const status = axios.isAxiosError(props.error) ? (props.error.response?.status ?? 0) : 0
  if (status >= 500) return `${props.fallback} O servidor teve um problema.`
  return getApiErrorMessage(props.error, props.fallback)
})
</script>

<template>
  <div class="mk-load-error" role="alert" data-testid="load-error">
    <p>{{ message }}</p>
    <button type="button" class="mk-btn" :disabled="busy" @click="emit('retry')">
      {{ busy ? 'Tentando...' : 'Tentar de novo' }}
    </button>
  </div>
</template>
