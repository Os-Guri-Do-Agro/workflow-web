<script setup lang="ts">
import { computed } from 'vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import type { ScopeCompany } from '../composables/useFinanceScope'

/**
 * Empresas da tela num select (celular, spec central/15, C1): "Todas as
 * empresas" e uma por empresa, na mesma linha do mês. A escolha de várias (que
 * veio do computador ou da URL) aparece como "N empresas" até trocar. Com uma
 * empresa só, o nome, sem select (não há o que escolher). No computador segue
 * o `CompanyChips`, com a escolha de várias.
 */
const props = withDefaults(defineProps<{ companies: ScopeCompany[]; selected: string[]; label?: string }>(), {
  label: 'Empresas',
})

const emit = defineEmits<{ all: []; only: [id: string] }>()

const MANY = '__varias'
const value = computed(() => (props.selected.length === 0 ? '' : props.selected.length === 1 ? props.selected[0]! : MANY))
const items = computed(() => [
  { label: 'Todas as empresas', value: '' },
  ...(props.selected.length > 1 ? [{ label: `${props.selected.length} empresas`, value: MANY }] : []),
  ...props.companies.map((c) => ({ label: c.name, value: c.companyId })),
])

function pick(v: unknown) {
  const id = typeof v === 'string' ? v : ''
  if (id === MANY) return
  if (id) emit('only', id)
  else emit('all')
}
</script>

<template>
  <span v-if="companies.length === 1" class="fcs-one" data-testid="company-one">{{ companies[0]!.name }}</span>
  <div v-else-if="companies.length > 1" class="fcs" data-testid="company-select">
    <AppSelect :model-value="value" :items="items" :label="label" density="compact" @update:model-value="pick" />
  </div>
</template>

<style scoped>
.fcs {
  min-width: 0;
}

.fcs-one {
  overflow: hidden;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
