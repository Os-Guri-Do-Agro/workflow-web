<script setup lang="ts">
import { computed } from 'vue'
import { Megaphone } from 'lucide-vue-next'
import type { MarketingBrand } from '@/service/marketing/marketing-core'
import FinanceBudgetTab from '../../marketing/finance/FinanceBudgetTab.vue'
import { useFinanceSummary } from '../../marketing/finance/useFinance'
import { monthLabel } from '../finance-labels'

/**
 * Bloco "Marketing" do Orçamento (spec central/14, U3): o orçado da ala x o
 * realizado dos lançamentos de marketing, de UMA marca e UM mês.
 *
 * O orçamento da ala não fundiu (o "total do mês" de lá é o teto de marketing
 * da marca, não o da empresa): continua na API da ala (`MarketingBudget`), e o
 * resumo de lá já lê o realizado do livro único. Por isso este bloco é a aba de
 * orçamento da ala (`FinanceBudgetTab`) como ela é: Admin da ala edita o
 * orçado na célula, o resto lê.
 */
const props = defineProps<{
  groupId: string
  groupName: string
  /** A marca (empresa) do bloco. */
  brand: MarketingBrand
  /** Mês 'YYYY-MM'. */
  month: string
  /** Admin da ala no grupo: edita o orçado. */
  canAdmin: boolean
  /** Mais de um grupo na marca: o título leva o nome do grupo. */
  showGroup?: boolean
}>()

const summary = useFinanceSummary(
  () => props.groupId,
  () => props.month,
  () => props.brand.companyId,
  () => !!props.groupId,
)
const brands = computed(() => [props.brand])
const entriesLink = computed(() => ({
  name: 'finance-entries',
  query: { origem: 'marketing', grupo: props.groupId, empresas: props.brand.companyId, mes: props.month },
}))
</script>

<template>
  <section class="mk-panel bmb" :aria-labelledby="`bmb-${groupId}`" data-testid="budget-marketing" :data-group="groupId">
    <header class="mk-panel__head bmb-head">
      <Megaphone :size="14" aria-hidden="true" />
      <h2 :id="`bmb-${groupId}`" class="fm-section-title">
        Marketing em {{ monthLabel(month) }}<template v-if="showGroup"> ({{ groupName }})</template>
      </h2>
      <RouterLink class="fm-link bmb-link" :to="entriesLink">Ver os lançamentos</RouterLink>
    </header>
    <div class="mk-panel__body">
      <FinanceBudgetTab
        :group-id="groupId"
        :month="month"
        :brand-filter="brand.companyId"
        :brands="brands"
        :can-admin="canAdmin"
        :summary="summary.data.value"
        :loading="summary.isLoading.value"
        :error="summary.isError.value ? summary.error.value : null"
        @retry="summary.refetch()"
      />
    </div>
  </section>
</template>

<style scoped>
.bmb-head svg {
  color: var(--tag-orange, var(--text-3));
}

.bmb-link {
  margin-left: auto;
  font-size: 12.5px;
}
</style>
