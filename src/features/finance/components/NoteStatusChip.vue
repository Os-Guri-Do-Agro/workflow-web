<script setup lang="ts">
import { computed } from 'vue'
import { Check, CheckCheck, CircleAlert, Clock, Send } from 'lucide-vue-next'
import type { ExpectedStatus } from '@/service/finance/finance-types'
import { toneStyle } from '../../marketing/marketing-labels'
import { NOTE_STATUS_LABEL, NOTE_STATUS_TONE } from '../finance-labels'

/** Status da nota fiscal: ícone + texto (a cor só aparece onde é sinal). */
const props = defineProps<{ status: ExpectedStatus; late?: boolean }>()

const ICON = { MISSING: Clock, SENT: Send, APPROVED: Check, PAID: CheckCheck, REJECTED: CircleAlert }
const tone = computed(() => (props.status === 'MISSING' && props.late ? 'red' : NOTE_STATUS_TONE[props.status]))
const label = computed(() => (props.status === 'MISSING' && props.late ? 'Atrasada' : NOTE_STATUS_LABEL[props.status]))
</script>

<template>
  <span
    class="mk-chip fm-status"
    :data-tone="tone ? '' : undefined"
    :style="tone ? toneStyle(tone) : undefined"
    :data-status="status"
  >
    <component :is="ICON[status]" :size="12" aria-hidden="true" />
    {{ label }}
  </span>
</template>

<style scoped>
.fm-status {
  flex-shrink: 0;
}
</style>
