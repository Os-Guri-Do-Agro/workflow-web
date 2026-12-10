<script setup lang="ts">
import { computed } from 'vue'
import { CircleCheck, FileCheck } from 'lucide-vue-next'
import { formatDoc, LAYOUT_LABEL, type NoteCheck, type ReadLayout, type ReadSource } from '@/service/finance/finance-pix'
import NoteChecks from './NoteChecks.vue'

/**
 * Conferência da nota no detalhe (spec central/04): as conferências
 * automáticas em destaque e o que foi lido do arquivo (tomador, prestador,
 * chave ou código), para o Responsável bater o olho antes de conferir.
 */
const props = defineProps<{
  checks: NoteCheck[] | undefined
  issuerDoc?: string | null
  takerDoc?: string | null
  verificationCode?: string | null
  reading?: { source: ReadSource; layout: ReadLayout } | null
  companyName: string
}>()

const list = computed(() => props.checks ?? [])
const read = computed(() => !!props.reading && props.reading.source !== 'none')
const origin = computed(() => {
  const r = props.reading
  if (!r || r.source === 'none') return ''
  const layout = r.layout ? LAYOUT_LABEL[r.layout] : ''
  return `${r.source === 'xml' ? 'Lido do XML' : 'Lido do PDF'}${layout ? ` (${layout})` : ''}`
})
const keyLabel = computed(() => {
  const v = String(props.verificationCode ?? '').replace(/\D/g, '')
  return v.length === 44 || v.length === 50 ? 'Chave de acesso' : 'Código de verificação'
})
const keyText = computed(() => {
  const v = String(props.verificationCode ?? '')
  return /^\d{44}$|^\d{50}$/.test(v) ? v.replace(/(\d{4})(?=\d)/g, '$1 ') : v
})
</script>

<template>
  <section class="ncf" aria-label="Conferência automática" data-testid="note-conference">
    <NoteChecks v-if="list.length" :checks="list" title="Conferências automáticas" />
    <p v-else-if="read" class="ncf-ok" data-testid="note-conference-ok">
      <CircleCheck :size="14" aria-hidden="true" />
      Conferido com o arquivo (tomador, nota repetida e datas): nada fora do lugar.
    </p>

    <dl v-if="read || takerDoc || issuerDoc || verificationCode" class="ncf-facts">
      <div v-if="origin" class="ncf-wide ncf-origin">
        <dt class="ncf-sr">Origem</dt>
        <dd><FileCheck :size="12" aria-hidden="true" /> {{ origin }}</dd>
      </div>
      <div v-if="takerDoc"><dt>Tomador</dt><dd class="ncf-mono">{{ formatDoc(takerDoc) }}</dd></div>
      <div v-if="issuerDoc"><dt>Prestador</dt><dd class="ncf-mono">{{ formatDoc(issuerDoc) }}</dd></div>
      <div v-if="verificationCode" class="ncf-wide">
        <dt>{{ keyLabel }}</dt>
        <dd class="ncf-mono ncf-key">{{ keyText }}</dd>
      </div>
    </dl>
    <p v-else class="fm-sub ncf-none">
      Arquivo sem leitura automática (foto ou PDF sem texto): confira {{ companyName ? `o CNPJ da ${companyName}` : 'o tomador' }} no arquivo.
    </p>
  </section>
</template>

<style scoped>
.ncf {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ncf-ok {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--text-2);
  font-size: 13px;
}

.ncf-ok svg {
  color: var(--success);
}

.ncf-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  margin: 0;
}

.ncf-facts > div {
  min-width: 0;
}

.ncf-wide {
  grid-column: 1 / -1;
}

.ncf-facts dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.ncf-facts dd {
  margin: 0;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.ncf-origin dd {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--text-3);
  font-size: 12px;
}

.ncf-mono {
  font-variant-numeric: tabular-nums;
}

.ncf-key {
  font-size: 12px;
}

.ncf-none {
  margin: 0;
}

.ncf-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}
</style>
