<script setup lang="ts">
import { computed, ref } from 'vue'
import { toast as sonner } from 'vue-sonner'
import { ArrowDownRight, ArrowUpRight, Plus, Repeat, Trash2 } from 'lucide-vue-next'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { deleteRecurring, restoreRecurring } from '@/service/finance/finance-service'
import type { FinanceRecurring } from '@/service/finance/finance-types'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import LoadError from '../components/LoadError.vue'
import RecurringDialog from '../components/RecurringDialog.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useFinanceInvalidate, useRecurring } from '../composables/useFinanceQueries'
import { useCompanyScope } from '../composables/useFinanceScope'
import { formatCents, monthShort, signedCents } from '../finance-labels'

/**
 * Recorrentes (`/financeiro/recorrentes`, spec central/02, tela 3): as regras
 * mensais de cada empresa. O lançamento do mês nasce sozinho (cron das 6h e na
 * criação da regra), como "a pagar" ou "a receber".
 */
const toast = useToast()
/** Abaixo de 900 px (celular e tablet) a tabela vira lista de cartões: a coluna do valor nunca some na rolagem. */
const compact = useCompactViewport()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()
const scope = useCompanyScope(() => fin.me.value.companies)

const roleOf = (companyId: string) => fin.me.value.companies.find((c) => c.companyId === companyId)?.role ?? null
const managerCompanies = computed(() =>
  fin.me.value.companies.filter((c) => c.role === 'MANAGER' && scope.companyIds.value.includes(c.companyId)),
)
const list = useRecurring(scope.companyIds, () => fin.access.value.ledger)
const nameOf = (id: string) => fin.me.value.companies.find((c) => c.companyId === id)?.name ?? ''

const rules = computed(() =>
  [...(list.data.value ?? [])].sort(
    (a, b) => Number(b.active) - Number(a.active) || a.kind.localeCompare(b.kind) || a.dayOfMonth - b.dayOfMonth,
  ),
)
const monthly = computed(() => {
  const active = rules.value.filter((r) => r.active)
  return {
    out: active.filter((r) => r.kind === 'EXPENSE').reduce((a, r) => a + r.amountCents, 0),
    in: active.filter((r) => r.kind === 'INCOME').reduce((a, r) => a + r.amountCents, 0),
  }
})

const dialogOpen = ref(false)
const editing = ref<FinanceRecurring | null>(null)
function openNew() {
  editing.value = null
  dialogOpen.value = true
}
function openRule(r: FinanceRecurring) {
  editing.value = r
  dialogOpen.value = true
}

const removeTarget = ref<FinanceRecurring | null>(null)
const removing = ref(false)
async function remove() {
  const r = removeTarget.value
  if (!r || removing.value) return
  removing.value = true
  try {
    await deleteRecurring(r.id)
    removeTarget.value = null
    await invalidate()
    sonner.success(`${r.description} foi para a lixeira. Os lançamentos já gerados ficam.`, {
      action: {
        label: 'Desfazer',
        onClick: () => {
          void restoreRecurring(r.id)
            .then(() => invalidate())
            .then(() => toast.success('Recorrente de volta.'))
            .catch((err) => toast.error(getApiErrorMessage(err, 'Não foi possível desfazer.')))
        },
      },
    })
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível apagar o recorrente.'))
  } finally {
    removing.value = false
  }
}

const MONTH_STATE: Record<string, string> = {
  LAUNCHED: 'Lançado',
  PENDING: 'Ainda não lançado',
  TRASHED: 'Lançamento na lixeira',
  OUT: 'Fora do período',
}
const monthStateLabel = (r: FinanceRecurring) => (r.monthState ? (MONTH_STATE[r.monthState] ?? '') : '')
const period = (r: FinanceRecurring) => (r.endMonth ? `${monthShort(r.startMonth)} a ${monthShort(r.endMonth)}` : `desde ${monthShort(r.startMonth)}`)
</script>

<template>
  <FinancePage title="Recorrentes" need="ledger">
    <template #actions>
      <button v-if="managerCompanies.length" type="button" class="mk-btn mk-btn--primary" data-testid="new-recurring" @click="openNew">
        <Plus :size="15" aria-hidden="true" /> Novo recorrente
      </button>
    </template>
    <template #filters>
      <CompanyChips :companies="fin.me.value.companies" :selected="scope.selected.value" @all="scope.setAll" @toggle="scope.toggle" />
    </template>

    <div v-if="list.isLoading.value" class="frv-loading" aria-busy="true">
      <Skeleton type="row" />
      <Skeleton type="row" />
      <Skeleton type="row" />
    </div>
    <LoadError
      v-else-if="list.isError.value && !list.data.value"
      :error="list.error.value"
      fallback="Não foi possível carregar os recorrentes."
      :busy="list.isFetching.value"
      @retry="list.refetch()"
    />
    <EmptyState
      v-else-if="!rules.length"
      :icon="Repeat"
      title="Nenhum recorrente"
      :description="managerCompanies.length ? 'Cadastre o que se repete todo mês (aluguel, assinatura, mensalidade) e o lançamento nasce sozinho.' : 'Quando quem cuida do financeiro cadastrar, aparece aqui.'"
    >
      <template v-if="managerCompanies.length" #action>
        <button type="button" class="mk-btn mk-btn--primary" @click="openNew"><Plus :size="15" aria-hidden="true" /> Novo recorrente</button>
      </template>
    </EmptyState>

    <template v-else>
      <dl class="frv-sums" data-testid="recurring-sums">
        <div><dt>Saídas por mês</dt><dd class="mk-num">{{ formatCents(monthly.out) }}</dd></div>
        <div><dt>Entradas por mês</dt><dd class="mk-num">{{ formatCents(monthly.in) }}</dd></div>
      </dl>

      <ul v-if="compact" class="fm-cards" data-testid="recurring-cards">
        <li v-for="r in rules" :key="r.id">
          <button type="button" class="fm-card" :class="{ 'is-off': !r.active }" @click="openRule(r)">
            <span class="fm-card__line">
              <span class="fm-card__title">{{ r.description }}</span>
              <span class="fm-amount">{{ signedCents(r.kind, r.amountCents) }}</span>
            </span>
            <span class="fm-card__meta">
              <span>todo dia {{ r.dayOfMonth }}</span>
              <span>{{ r.category }}</span>
              <span v-if="scope.multi.value">{{ nameOf(r.companyId) }}</span>
              <span>{{ period(r) }}</span>
              <span v-if="monthStateLabel(r)">{{ monthStateLabel(r) }}</span>
              <span v-if="!r.active">desligada</span>
            </span>
          </button>
        </li>
      </ul>

      <div v-else class="fm-table-wrap" data-testid="recurring-table-wrap">
        <table class="mk-table fin-table fm-table">
          <thead>
            <tr>
              <th>Descrição</th>
              <th v-if="scope.multi.value">Empresa</th>
              <th>Categoria</th>
              <th class="mk-num">Dia</th>
              <th>Período</th>
              <th>Este mês</th>
              <th>Situação</th>
              <th class="mk-num">Valor por mês</th>
              <th><span class="frv-sr">Ações</span></th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in rules"
              :key="r.id"
              :class="{ 'frv-off': !r.active }"
              tabindex="0"
              :aria-label="`${r.description}, ${signedCents(r.kind, r.amountCents)} todo dia ${r.dayOfMonth}`"
              @click="openRule(r)"
              @keydown.enter.self="openRule(r)"
            >
              <td>
                <span class="frv-desc">
                  <component :is="r.kind === 'INCOME' ? ArrowUpRight : ArrowDownRight" :size="13" class="fin-muted" :aria-label="r.kind === 'INCOME' ? 'Entrada' : 'Saída'" />
                  {{ r.description }}
                </span>
                <span v-if="r.counterparty" class="fin-sub">{{ r.counterparty }}</span>
              </td>
              <td v-if="scope.multi.value">{{ nameOf(r.companyId) }}</td>
              <td>{{ r.category }}</td>
              <td class="mk-num">{{ r.dayOfMonth }}</td>
              <td>{{ period(r) }}</td>
              <td class="fin-muted" :data-month-state="r.monthState">{{ monthStateLabel(r) }}</td>
              <td><span class="mk-chip">{{ r.active ? 'Ativa' : 'Desligada' }}</span></td>
              <td class="mk-num"><strong>{{ signedCents(r.kind, r.amountCents) }}</strong></td>
              <td class="frv-actions" @click.stop>
                <button
                  v-if="roleOf(r.companyId) === 'MANAGER'"
                  type="button"
                  class="mk-icon-btn"
                  :aria-label="`Apagar ${r.description}`"
                  title="Mandar para a lixeira"
                  @click="removeTarget = r"
                >
                  <Trash2 :size="15" aria-hidden="true" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>

    <RecurringDialog
      v-model="dialogOpen"
      :rule="editing"
      :companies="editing ? fin.me.value.companies : managerCompanies"
      :can-edit="editing ? roleOf(editing.companyId) === 'MANAGER' : managerCompanies.length > 0"
      :default-company-id="scope.selected.value.length === 1 ? scope.selected.value[0] : null"
    />
    <ConfirmDialog
      :model-value="!!removeTarget"
      title="Apagar o recorrente?"
      :message="removeTarget ? `O recorrente ${removeTarget.description} para de gerar lançamentos. Os que já foram gerados ficam como estão.` : ''"
      confirm-label="Mandar para a lixeira"
      danger
      :loading="removing"
      @update:model-value="(v: boolean) => { if (!v) removeTarget = null }"
      @confirm="remove"
    />
  </FinancePage>
</template>

<style scoped>
.frv-loading {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.frv-sums {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 24px;
  margin: 0;
}

.frv-sums dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.frv-sums dd {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  text-align: left;
}

.frv-desc {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-weight: 600;
}

.frv-off td {
  color: var(--text-3);
}

.frv-actions {
  width: 44px;
  text-align: right;
}

.frv-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.fm-card.is-off {
  opacity: 0.7;
}
</style>
