<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { BUDGET_TABS, tabFrom } from '../finance-tabs'
import FinanceBudgetView from './FinanceBudgetView.vue'
import FinanceYearView from './FinanceYearView.vue'

/**
 * Orçamento (`/financeiro/orcamento`) com duas abas (spec central/14, T1.2):
 * "Mês" (padrão, a grade de orçado x realizado) e "Ano" (`?aba=ano`, a matriz
 * de meses x categorias). Só a aba aberta monta; cada uma desenha o próprio
 * `FinancePage` com a faixa `FinanceTabs` no slot `tabs`. O `?ano=` serve às
 * duas e segue na troca de aba.
 *
 * `/financeiro/ano` redireciona para cá (`routes.ts`).
 */
const route = useRoute()
const tab = computed(() => tabFrom(route.query, BUDGET_TABS))
</script>

<template>
  <FinanceYearView v-if="tab === 'ano'" />
  <FinanceBudgetView v-else />
</template>
