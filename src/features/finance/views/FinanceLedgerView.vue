<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { LEDGER_TABS, tabFrom } from '../finance-tabs'
import FinanceEntriesView from './FinanceEntriesView.vue'
import FinanceRecurringView from './FinanceRecurringView.vue'

/**
 * Lançamentos (`/financeiro/lancamentos`) com duas abas (spec central/14, T1.1):
 * "Lançamentos" (padrão) e "Recorrentes" (`?aba=recorrentes`). Só a aba aberta
 * monta. Cada aba desenha o próprio `FinancePage` (título, ações, filtros) e põe
 * a faixa `FinanceTabs` no slot `tabs`; esta tela só escolhe qual. As consultas
 * de cada aba continuam as mesmas (a consulta principal da rota sai por
 * `prefetchEntries`, que olha o mesmo `?aba=`).
 *
 * `/financeiro/recorrentes` redireciona para cá (`routes.ts`).
 */
const route = useRoute()
const tab = computed(() => tabFrom(route.query, LEDGER_TABS))
</script>

<template>
  <FinanceRecurringView v-if="tab === 'recorrentes'" />
  <FinanceEntriesView v-else />
</template>
