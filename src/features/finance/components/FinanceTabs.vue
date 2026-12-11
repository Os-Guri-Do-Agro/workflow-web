<script setup lang="ts">
import { useRoute } from 'vue-router'
import { tabQuery, type FinanceTabDef } from '../finance-tabs'

/**
 * Abas de uma tela do Financeiro que reúne duas (Lançamentos e Recorrentes,
 * Orçamento Mês e Ano; spec central/14). Cada aba é um link para a MESMA rota
 * com `?aba=`: o pré-carregamento do link já traz o código e a consulta da
 * aba, e o Voltar do navegador volta para a aba anterior. Vai no slot `tabs`
 * do `FinancePage`, logo abaixo do título.
 */
defineProps<{
  tabs: readonly FinanceTabDef[]
  /** `key` da aba aberta (de `tabFrom`). */
  active: string
  /** Nome da faixa para o leitor de tela. */
  label: string
}>()

const route = useRoute()
</script>

<template>
  <div class="ftabs" role="tablist" :aria-label="label">
    <RouterLink
      v-for="t in tabs"
      :key="t.key"
      role="tab"
      class="ftabs__tab"
      :class="{ 'is-active': t.key === active }"
      :aria-selected="t.key === active"
      :data-tab="t.key"
      :to="{ path: route.path, query: tabQuery(route.query, tabs, t.key), hash: route.hash }"
    >
      {{ t.label }}
    </RouterLink>
  </div>
</template>

<style scoped>
.ftabs {
  display: flex;
  gap: 2px;
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
  scrollbar-width: none;
}

.ftabs__tab {
  flex-shrink: 0;
  margin-bottom: -1px;
  padding: 7px 10px;
  border-bottom: 2px solid transparent;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
}

.ftabs__tab:hover {
  color: var(--text);
}

.ftabs__tab.is-active {
  border-bottom-color: var(--accent);
  color: var(--accent-ink);
}

.ftabs__tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

@media (max-width: 640px) {
  .ftabs__tab {
    display: inline-flex;
    align-items: center;
    min-height: 44px;
  }
}
</style>
