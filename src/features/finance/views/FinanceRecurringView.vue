<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDownRight, ArrowUpRight, Megaphone, Plus, Repeat, Trash2 } from 'lucide-vue-next'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { isRefreshingList, useDelayedFlag, useOptimisticMutation } from '@/composables/ux'
import { useToast } from '@/composables/useToast'
import { deleteRecurring, generateRecurringNow, restoreRecurring } from '@/service/finance/finance-service'
import type { FinanceRecurring } from '@/service/finance/finance-types'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import FinanceTabs from '../components/FinanceTabs.vue'
import LoadError from '../components/LoadError.vue'
import RecurringDialog from '../components/RecurringDialog.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { financeKeys, useFinanceInvalidate, useRecurring } from '../composables/useFinanceQueries'
import { useCompanyScope } from '../composables/useFinanceScope'
import { entriesOrigin } from '../entries-filter'
import { launchableRules, launchStatusText, markLaunched, pendingRules } from '../entries-quick'
import { currentYm, formatCents, monthLabel, monthShort, plural, signedCents } from '../finance-labels'
import { LEDGER_TABS } from '../finance-tabs'
import { canCreateIn, ledgerCompanies, onlyMarketing } from '../ledger-scope'

/**
 * Recorrentes (aba `?aba=recorrentes` de `/financeiro/lancamentos`; antes era
 * `/financeiro/recorrentes`, que hoje redireciona; spec central/02, tela 3, e
 * central/14, T1.1): as regras mensais de cada empresa. O lançamento do mês
 * nasce sozinho (cron das 6h e na criação da regra), como "a pagar" ou "a
 * receber". Quem monta esta aba é a `FinanceLedgerView`; o título da tela é o
 * mesmo da outra aba ("Lançamentos").
 *
 * Livro único (spec central/14, U2): a regra da ala é regra daqui, com o grupo
 * (`marketing`), e gera lançamento de marketing. As empresas da tela são as
 * com papel mais as marcas da ala; o que a pessoa pode em cada regra vem da
 * linha (`canEdit`, `canDelete`). Com `?origem=marketing` a lista fica só nas
 * regras do Marketing (a mesma URL da aba Lançamentos).
 *
 * "Lançar pendentes do mês" (spec central/15, D8): uma regra só. O botão chama
 * `POST /finance/recurring/generate`, que lança o mês corrente das regras que
 * a pessoa edita (Responsável na empresa, ou Editor da ala na marca) com a
 * MESMA função do cron das 6h: a pagar (ou a receber), na data da regra. É
 * idempotente, e o aviso diz quantos lançou e quantos já estavam lançados. As
 * regras que a pessoa só lê esperam o cron, e o aviso diz isso.
 */
/** Abaixo de 900 px (celular e tablet) a tabela vira lista de cartões: a coluna do valor nunca some na rolagem. */
const compact = useCompactViewport()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()
const route = useRoute()
/** Empresas com papel e marcas da ala (a mesma lista do pré-carregamento da rota). */
const book = computed(() => ledgerCompanies(fin.me.value))
const scope = useCompanyScope(book)

const roleOf = (companyId: string) => book.value.find((c) => c.companyId === companyId)?.role ?? null
/** Empresas da tela em que a pessoa cria regra (Responsável, ou Editor da ala na marca). */
const creatable = computed(() => book.value.filter((c) => scope.companyIds.value.includes(c.companyId) && canCreateIn(c)))
const marketingOnly = computed(() => onlyMarketing(book.value, scope.companyIds.value))
const onlyMarketingRules = computed(() => marketingOnly.value || entriesOrigin(route.query) === 'marketing')
const ruleCanEdit = (r: FinanceRecurring) => r.canEdit ?? roleOf(r.companyId) === 'MANAGER'
const ruleCanDelete = (r: FinanceRecurring) => r.canDelete ?? roleOf(r.companyId) === 'MANAGER'
const list = useRecurring(scope.companyIds, () => fin.access.value.book)
/** Trocar de empresa mantém a lista anterior; só o fio discreto no topo. */
const refreshing = useDelayedFlag(isRefreshingList(list), { delay: 150, minDuration: 300 })
const nameOf = (id: string) => book.value.find((c) => c.companyId === id)?.name ?? ''

const rules = computed(() =>
  [...(list.data.value ?? [])].filter((r) => !onlyMarketingRules.value || !!r.marketing).sort(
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

/**
 * Apagar um recorrente (spec 09, X3): vai para a lixeira e volta por ela, então
 * não pergunta antes. Some da lista na hora e o toast oferece "Desfazer".
 */
const removeMutation = useOptimisticMutation({
  mutationFn: (r: FinanceRecurring) => deleteRecurring(r.id),
  optimistic: (r) => [
    { queryKey: ['finance', 'recurring'], update: (rows: FinanceRecurring[]) => rows.filter((x) => x.id !== r.id) },
  ],
  invalidate: [financeKeys.all],
  error: 'Não deu para apagar o recorrente. A lista voltou como estava.',
  undo: {
    message: (r) => `Recorrente ${r.description} na lixeira`,
    run: async (r) => {
      // O apagar ainda correndo: espera chegar, senão a volta chega antes da ida.
      await inFlight.get(r)
      await restoreRecurring(r.id)
      await invalidate()
    },
  },
})

const inFlight = new Map<FinanceRecurring, Promise<unknown>>()

function remove(r: FinanceRecurring) {
  const sent = removeMutation.mutateAsync(r).catch(() => undefined)
  inFlight.set(r, sent)
  void sent.finally(() => setTimeout(() => inFlight.delete(r), 10_000))
}

// ── Pendentes do mês ──
const toast = useToast()
/** O mês da situação das regras (o "hoje" da API, em Brasília). */
const month = currentYm()
const pending = computed(() => pendingRules(rules.value))
/** As pendentes que a pessoa edita: é o que o botão lança (a regra U8 da linha). */
const launchable = computed(() => launchableRules(rules.value))
const launchCount = computed(() => launchable.value.length)
const pendingNames = computed(() => {
  const names = pending.value.map((r) => r.description)
  return names.length > 3 ? `${names.slice(0, 3).join(', ')} e mais ${names.length - 3}` : names.join(', ')
})
const pendingHint = computed(() => {
  if (!launchCount.value) return 'Eles entram sozinhos no lançamento automático das 6h.'
  const as = launchStatusText(launchable.value)
  if (launchCount.value < pending.value.length) return `O botão lança os que você edita, como ${as}; os outros entram sozinhos às 6h.`
  return `Entram como ${as}, igual ao lançamento automático das 6h.`
})

interface LaunchInput {
  ids: Set<string>
  kinds: Pick<FinanceRecurring, 'kind'>[]
  groups: string[]
}

/**
 * Otimista (X2): a situação vira "Lançado" na hora; se a API recusar, volta e
 * explica. A rota lança o mês corrente das regras que a pessoa edita, nas
 * empresas da tela (as que ela edita) e, com `?origem=marketing`, só as do
 * Marketing: é o mesmo recorte da lista.
 */
const launch = useOptimisticMutation({
  mutationFn: (_v: LaunchInput) =>
    generateRecurringNow({
      companyIds: creatable.value.map((c) => c.companyId),
      origin: onlyMarketingRules.value ? 'marketing' : undefined,
    }),
  optimistic: (v) => [{ queryKey: ['finance', 'recurring'], update: (rows: FinanceRecurring[]) => markLaunched(rows, v.ids) }],
  // Os lançamentos novos mudam a lista, as somas e a Visão geral.
  invalidate: [financeKeys.all],
  error: 'Não deu para lançar os recorrentes. A lista voltou como estava.',
  onSuccess: (r, v, queryClient) => {
    // O Painel e o Orçamento da ala leem o mesmo livro.
    for (const g of v.groups) void queryClient.invalidateQueries({ queryKey: ['marketing', g] })
    const when = monthLabel(r.month || month)
    const already = r.existing ? `; ${plural(r.existing, 'já estava lançado', 'já estavam lançados')}` : ''
    toast.success(
      r.created
        ? `${plural(r.created, 'recorrente lançado', 'recorrentes lançados')} em ${when}, como ${launchStatusText(v.kinds)}${already}.`
        : `Os recorrentes de ${when} já estavam lançados. Nada foi duplicado.`,
    )
  },
})

function launchPending() {
  const list = launchable.value
  if (!list.length || launch.isPending.value) return
  launch.mutate({
    ids: new Set(list.map((r) => r.id)),
    kinds: list.map((r) => ({ kind: r.kind })),
    groups: [...new Set(list.map((r) => r.marketing?.groupId).filter((g): g is string => !!g))],
  })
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
  <FinancePage title="Lançamentos" need="book">
    <!-- Abas da tela: Lançamentos | Recorrentes (a troca é a FinanceLedgerView). -->
    <template #tabs>
      <FinanceTabs :tabs="LEDGER_TABS" active="recorrentes" label="Lançamentos e recorrentes" />
    </template>
    <template #actions>
      <button v-if="creatable.length" type="button" class="mk-btn mk-btn--primary" data-testid="new-recurring" @click="openNew">
        <Plus :size="15" aria-hidden="true" /> Novo recorrente
      </button>
    </template>
    <template #filters>
      <CompanyChips :companies="book" :selected="scope.selected.value" @all="scope.setAll" @toggle="scope.toggle" />
    </template>

    <div v-if="refreshing" class="fm-refresh" role="progressbar" aria-label="Atualizando a lista" />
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
      :description="creatable.length ? 'Cadastre o que se repete todo mês (aluguel, assinatura, mensalidade) e o lançamento nasce sozinho.' : 'Quando quem cuida do financeiro cadastrar, aparece aqui.'"
    >
      <template v-if="creatable.length" #action>
        <button type="button" class="mk-btn mk-btn--primary" @click="openNew"><Plus :size="15" aria-hidden="true" /> Novo recorrente</button>
      </template>
    </EmptyState>

    <template v-else>
      <!-- Regras que ainda não lançaram o mês (o cron gera às 6h) -->
      <div v-if="pending.length" class="frv-pending" role="status" data-testid="recurring-pending">
        <Repeat :size="15" aria-hidden="true" />
        <p class="frv-pending__text">
          <strong>{{ plural(pending.length, 'recorrente ainda não lançado', 'recorrentes ainda não lançados') }}</strong>
          em {{ monthLabel(month) }}: {{ pendingNames }}.
          <template v-if="pendingHint"> {{ pendingHint }}</template>
        </p>
        <button
          v-if="launchCount"
          type="button"
          class="mk-btn mk-btn--primary"
          data-testid="launch-pending"
          :disabled="launch.isPending.value"
          @click="launchPending"
        >
          {{ launch.isPending.value ? 'Lançando...' : 'Lançar pendentes do mês' }}
        </button>
      </div>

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
              <span v-if="r.marketing" class="fm-origin" :title="`Marketing (${r.marketing.groupName})`" data-origin="marketing">
                <Megaphone :size="11" aria-hidden="true" /><span class="fm-origin__text">Marketing</span>
              </span>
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
                  <span v-if="r.marketing" class="fm-origin" :title="`Marketing (${r.marketing.groupName})`" data-origin="marketing">
                    <Megaphone :size="11" aria-hidden="true" /><span class="fm-origin__text">Marketing</span>
                  </span>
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
                  v-if="ruleCanDelete(r)"
                  type="button"
                  class="mk-icon-btn"
                  :aria-label="`Apagar ${r.description}`"
                  title="Mandar para a lixeira"
                  @click="remove(r)"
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
      :companies="creatable"
      :book="book"
      :can-edit="editing ? ruleCanEdit(editing) : creatable.length > 0"
      :default-marketing="onlyMarketingRules"
      :default-company-id="scope.selected.value.length === 1 ? scope.selected.value[0] : null"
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

.frv-pending {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--warn) 8%, var(--surface));
}

.frv-pending > svg {
  flex-shrink: 0;
  color: var(--warn);
}

.frv-pending__text {
  flex: 1 1 260px;
  margin: 0;
  font-size: 13px;
}

@media (max-width: 640px) {
  .frv-pending .mk-btn {
    flex: 1 1 100%;
    min-height: 44px;
  }
}
</style>
