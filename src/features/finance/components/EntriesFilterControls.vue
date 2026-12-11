<script setup lang="ts">
import { AlertTriangle, FileWarning } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import type { EntryKind, EntryStatus } from '@/service/finance/finance-types'
import { asText, type SelectItem } from '../../marketing/select-items'

/**
 * Os filtros de Lançamentos além da busca e do período (spec central/15, C1):
 * Tipo, Vencidos, Sem nota (só no Marketing), Origem, Situação, Categoria e
 * Centro de custo. Um componente, dois lugares:
 * - `layout="row"` (computador): na linha de filtros, como sempre, cada
 *   controle direto no fluxo da linha (os invólucros são `display: contents`);
 * - `layout="sheet"` (celular): na folha "Filtros", um embaixo do outro, com
 *   rótulo e alvo de 44 px.
 * Tudo vai para a URL na hora (`patch`), então a lista atrás já muda.
 */
type Patch = Record<string, string | null>

const props = defineProps<{
  layout: 'row' | 'sheet'
  /** Quem só tem a ala: tudo já é Marketing (sem Tipo nem Origem). */
  marketingOnly: boolean
  /** A tela está no Marketing: aparece o "Sem nota". */
  inMarketing: boolean
  kind: EntryKind | null
  overdue: boolean
  missingInvoice: boolean
  /** Valor da Origem na URL ('' = todas). */
  origin: string
  status: EntryStatus | null
  category: string
  costCenter: string
  showCostCenter: boolean
  categoryItems: SelectItem[]
  costCenterItems: SelectItem[]
}>()

const emit = defineEmits<{ patch: [changes: Patch] }>()

const STATUS_ITEMS: SelectItem[] = [
  { label: 'Pago e a pagar', value: '' },
  { label: 'Só pagos ou recebidos', value: 'PAID' },
  { label: 'Só a pagar ou a receber', value: 'PLANNED' },
]
/** Origem (spec central/14): o mesmo livro, recortado. Valor da URL em português. */
const ORIGIN_ITEMS: SelectItem[] = [
  { label: 'Todas as origens', value: '' },
  { label: 'Marketing', value: 'marketing' },
  { label: 'Notas fiscais', value: 'notas' },
  { label: 'Manual', value: 'manual' },
]

const sheet = () => props.layout === 'sheet'

function setKind(kind: EntryKind | null) {
  emit('patch', { tipo: kind, categoria: null, pagina: null })
}

function setOrigin(value: string) {
  // Sair do Marketing leva junto os filtros que só valem lá.
  const leaving = value !== 'marketing'
  emit('patch', {
    origem: value || null,
    pagina: null,
    ...(leaving ? { grupo: null, campanha: null, ativacao: null, semNota: null } : {}),
  })
}
</script>

<template>
  <div v-if="!marketingOnly" class="fef-field" :class="`fef-field--${layout}`">
    <span v-if="sheet()" class="mk-label">Tipo</span>
    <div class="fm-seg fef-seg" role="group" aria-label="Tipo">
      <button type="button" :aria-pressed="!kind" @click="setKind(null)">Todos</button>
      <button type="button" :aria-pressed="kind === 'EXPENSE'" @click="setKind('EXPENSE')">Saídas</button>
      <button type="button" :aria-pressed="kind === 'INCOME'" @click="setKind('INCOME')">Entradas</button>
    </div>
  </div>
  <div class="fef-field fef-toggles" :class="`fef-field--${layout}`">
    <span v-if="sheet()" class="mk-label">Só o que pede atenção</span>
    <div class="fef-toggles__row">
      <button
        type="button"
        class="mk-btn fen-overdue"
        :class="{ 'is-on': overdue }"
        :aria-pressed="overdue"
        @click="emit('patch', { vencidos: overdue ? null : '1', pagina: null })"
      >
        <AlertTriangle :size="14" aria-hidden="true" /> Vencidos
      </button>
      <button
        v-if="inMarketing"
        type="button"
        class="mk-btn fen-overdue fen-missing"
        :class="{ 'is-on': missingInvoice }"
        :aria-pressed="missingInvoice"
        title="Gastos do Marketing pagos sem nota fiscal"
        data-testid="filter-missing-invoice"
        @click="emit('patch', { semNota: missingInvoice ? null : '1', pagina: null })"
      >
        <FileWarning :size="14" aria-hidden="true" /> Sem nota
      </button>
    </div>
  </div>
  <div v-if="!marketingOnly" class="fen-filter" :class="`fen-filter--${layout}`" data-filter="origem">
    <span v-if="sheet()" class="mk-label">Origem</span>
    <AppSelect :model-value="origin" :items="ORIGIN_ITEMS" label="Origem" density="compact" @update:model-value="setOrigin(asText($event))" />
  </div>
  <div class="fen-filter" :class="`fen-filter--${layout}`" data-filter="situacao">
    <span v-if="sheet()" class="mk-label">Situação</span>
    <AppSelect
      :model-value="status ?? ''"
      :items="STATUS_ITEMS"
      label="Situação"
      density="compact"
      @update:model-value="emit('patch', { situacao: asText($event) || null, pagina: null })"
    />
  </div>
  <div class="fen-filter" :class="`fen-filter--${layout}`" data-filter="categoria">
    <span v-if="sheet()" class="mk-label">Categoria</span>
    <AppSelect
      :model-value="category"
      :items="categoryItems"
      label="Categoria"
      density="compact"
      @update:model-value="emit('patch', { categoria: asText($event) || null, pagina: null })"
    />
  </div>
  <div v-if="showCostCenter" class="fen-filter" :class="`fen-filter--${layout}`" data-filter="centro">
    <span v-if="sheet()" class="mk-label">Centro de custo</span>
    <AppSelect
      :model-value="costCenter"
      :items="costCenterItems"
      label="Centro de custo"
      density="compact"
      @update:model-value="emit('patch', { centro: asText($event) || null, pagina: null })"
    />
  </div>
</template>

<style scoped>
/* Linha (computador): os invólucros somem do layout; cada controle é um item da linha. */
.fef-field--row,
.fef-field--row .fef-toggles__row {
  display: contents;
}

.fen-filter--row {
  width: 190px;
}

/* Folha (celular): um campo por linha, com rótulo. */
.fef-field--sheet,
.fen-filter--sheet {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.fef-field--sheet .fef-seg {
  display: flex;
}

.fef-field--sheet .fef-seg button {
  flex: 1;
  justify-content: center;
  min-height: 44px;
}

.fef-field--sheet .fef-toggles__row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.fef-field--sheet .fef-toggles__row .mk-btn {
  flex: 1 1 auto;
  min-height: 44px;
}

.fen-filter--sheet :deep(.app-select__trigger) {
  min-height: 44px;
}

.fen-overdue.is-on {
  border-color: var(--err);
  color: var(--err);
}

.fen-missing.is-on {
  border-color: var(--warn);
  color: var(--text);
}
</style>
