<script setup lang="ts">
import type { ScopeCompany } from '../composables/useFinanceScope'

/**
 * Seletor de empresas em chips ("Todas" + uma por empresa). Vários ligados ao
 * mesmo tempo; `single` vira escolha de uma só (sem "Todas"). Com uma empresa
 * só, mostra o nome sem botão (não há o que escolher).
 */
const props = withDefaults(
  defineProps<{
    companies: ScopeCompany[]
    selected: string[]
    single?: boolean
    label?: string
  }>(),
  { single: false, label: 'Empresas' },
)

const emit = defineEmits<{ all: []; toggle: [id: string] }>()

const isOn = (id: string) => (props.single ? props.selected[0] === id : props.selected.includes(id))
</script>

<template>
  <span v-if="companies.length === 1" class="fm-company-one" data-testid="company-one">{{ companies[0]!.name }}</span>
  <div v-else-if="companies.length > 1" class="fm-chips" role="group" :aria-label="label" data-testid="company-chips">
    <button
      v-if="!single"
      type="button"
      class="fm-chip"
      :class="{ 'is-active': selected.length === 0 }"
      :aria-pressed="selected.length === 0"
      @click="emit('all')"
    >
      Todas
    </button>
    <button
      v-for="c in companies"
      :key="c.companyId"
      type="button"
      class="fm-chip"
      :class="{ 'is-active': isOn(c.companyId) }"
      :aria-pressed="isOn(c.companyId)"
      :data-company="c.companyId"
      @click="emit('toggle', c.companyId)"
    >
      {{ c.name }}
    </button>
  </div>
</template>

<style scoped>
.fm-company-one {
  color: var(--text-3);
  font-size: 13px;
  font-weight: 600;
}

.fm-chips {
  display: flex;
  flex: 0 1 auto;
  gap: 4px;
  min-width: 0;
  max-width: 100%;
  padding: 3px;
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  scrollbar-width: none;
}

.fm-chips::-webkit-scrollbar {
  display: none;
}

.fm-chip {
  flex-shrink: 0;
  padding: 4px 10px;
  border: 0;
  border-radius: calc(var(--radius-sm) - 2px);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.fm-chip:hover {
  color: var(--text);
}

.fm-chip.is-active {
  background: var(--surface);
  color: var(--accent-ink);
  box-shadow: var(--shadow-sm), inset 0 0 0 1px var(--accent);
}

.fm-chip:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

@media (max-width: 640px) {
  .fm-chips {
    width: 100%;
  }

  .fm-chip {
    min-height: 44px;
    padding: 4px 12px;
  }
}
</style>
