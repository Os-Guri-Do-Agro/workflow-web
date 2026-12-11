<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Maximize2, Megaphone, Plus } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import DateField from '@/components/ui/DateField.vue'
import { optimisticErrorMessage, useOptimisticMutation } from '@/composables/ux'
import { useToast } from '@/composables/useToast'
import { createEntry, DEFAULT_SETTINGS } from '@/service/finance/finance-service'
import type { EntriesPage, EntryFilter, EntryInput, EntryKind, EntryStatus, FinanceEntry } from '@/service/finance/finance-types'
import { safeStorage } from '@/utils/safe-storage'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import { useFinanceOptions } from '../../marketing/finance/useFinance'
import { asText, selectItems } from '../../marketing/select-items'
import { financeKeys, useSettings } from '../composables/useFinanceQueries'
import { ENTRIES_PAGE_SIZE } from '../entries-filter'
import {
  matchesFilter,
  PENDING_ENTRY_PREFIX,
  provisionalEntry,
  quickCompanies,
  replaceEntry,
  withEntry,
  withoutProvisional,
} from '../entries-quick'
import { dayBr, entryStatusLabel } from '../finance-labels'
import type { LedgerCompany } from '../ledger-scope'

/**
 * Lançamento rápido da tela única de Lançamentos (spec central/14, acabamento):
 * a linha de planilha que a aba antiga da ala tinha, agora para o livro único.
 * Data, descrição, categoria, empresa (quando há mais de uma na tela),
 * situação e valor; Enter grava.
 *
 * - Otimista (spec 09, X2): a linha aparece na lista na hora e, se a API
 *   recusar, some e a frase dela aparece aqui embaixo, com o que foi digitado de
 *   volta nos campos (se eles ainda estiverem vazios).
 * - Quem grava o quê (U8, a mesma regra do `EntryDialog`, em `quickTargetFor`):
 *   quem só tem a ala grava de marketing (o grupo vem da marca); o Responsável
 *   grava da empresa, a menos que a tela esteja no Marketing (aí grava de
 *   marketing). Com o filtro de uma campanha ou ativação da mesma marca, o
 *   lançamento já nasce ligado a ela.
 * - Mesma função de criar do diálogo (`createEntry`); o "Lançamento completo"
 *   abre o diálogo para fornecedor, vínculos e anexos.
 * - Quem só lê não vê a linha (a tela nem monta sem empresa em que lançar).
 */
const props = defineProps<{
  /** Empresas da tela (papel e marcas da ala). */
  book: LedgerCompany[]
  /** Empresas escolhidas na tela. */
  companyIds: string[]
  /** A única empresa escolhida nos chips (vence a última usada). */
  preferredCompanyId: string | null
  /** A tela está no Marketing (origem, filtro da ala ou quem só tem a ala). */
  marketing: boolean
  /** Filtros da ala na URL. */
  groupId: string | null
  campaignId: string | null
  activationId: string | null
  /** Filtro Tipo e Categoria da tela. */
  kind: EntryKind | null
  category: string | null
  defaultDate: string
  /** O filtro da lista aberta: a chave que recebe a linha e a regra de ela caber ali. */
  filter: EntryFilter
}>()
const emit = defineEmits<{ full: [] }>()
const toast = useToast()

const LAST_COMPANY = 'finance.quick.company'

const candidates = computed(() =>
  quickCompanies(props.book, props.companyIds, { marketing: props.marketing, groupId: props.groupId }),
)

const quick = reactive({
  companyId: '',
  date: props.defaultDate,
  description: '',
  amountCents: null as number | null,
  category: '',
  status: 'PAID' as EntryStatus,
})
const quickError = ref('')
const descEl = ref<HTMLInputElement | null>(null)
const moneyEl = ref<InstanceType<typeof MoneyInput> | null>(null)

function pickCompany(): string {
  const ids = candidates.value.map((c) => c.company.companyId)
  if (props.preferredCompanyId && ids.includes(props.preferredCompanyId)) return props.preferredCompanyId
  if (ids.includes(quick.companyId)) return quick.companyId
  const last = safeStorage.getItem(LAST_COMPANY)
  if (last && ids.includes(last)) return last
  return ids[0] ?? ''
}
watch(
  () => [candidates.value, props.preferredCompanyId] as const,
  () => (quick.companyId = pickCompany()),
  { immediate: true },
)
watch(
  () => props.defaultDate,
  (d) => (quick.date = d),
)

const current = computed(() => candidates.value.find((c) => c.company.companyId === quick.companyId) ?? null)
const target = computed(() => current.value?.target ?? null)
/** Marketing é sempre saída; na empresa, segue o filtro Tipo da tela. */
const kindNow = computed<EntryKind>(() => (target.value?.marketing ? 'EXPENSE' : props.kind === 'INCOME' ? 'INCOME' : 'EXPENSE'))

// ── Categorias: as da ala no de marketing, as da empresa no da empresa (U14) ──
const companyTarget = computed(() => (target.value && !target.value.marketing ? quick.companyId : ''))
const settings = useSettings(companyTarget, () => !!companyTarget.value && !!current.value?.company.role)
const options = useFinanceOptions(
  () => target.value?.groupId ?? '',
  () => !!target.value?.marketing,
)
const categories = computed<string[]>(() => {
  const t = target.value
  if (!t) return []
  if (t.marketing) return options.data.value?.categories ?? []
  const s = settings.data.value ?? DEFAULT_SETTINGS
  return kindNow.value === 'INCOME' ? s.incomeCategories : s.expenseCategories
})
watch(
  categories,
  (list) => {
    if (!list.length || list.includes(quick.category)) return
    quick.category = props.category && list.includes(props.category) ? props.category : list[0]!
  },
  { immediate: true },
)
// Filtrou por uma categoria: o lançamento rápido nasce nela (e fica na lista).
watch(
  () => props.category,
  (c) => {
    if (c && categories.value.includes(c)) quick.category = c
  },
)

/** Campanha ou ativação do filtro, se forem da marca do lançamento: ele já nasce ligado. */
const links = computed(() => {
  const t = target.value
  const o = options.data.value
  if (!t?.marketing || !o) return { campaign: null, activation: null }
  const campaign = props.campaignId ? (o.campaigns.find((c) => c.id === props.campaignId && c.companyId === t.companyId) ?? null) : null
  const activation = props.activationId ? (o.activations.find((a) => a.id === props.activationId && a.companyId === t.companyId) ?? null) : null
  return { campaign, activation }
})
const groupName = computed(() => current.value?.company.groups.find((g) => g.groupId === target.value?.groupId)?.name ?? '')
const destLabel = computed(() => links.value.campaign?.name ?? links.value.activation?.title ?? 'Marketing')
const destTitle = computed(() => {
  const parts = [groupName.value ? `Grava como gasto do Marketing (${groupName.value})` : 'Grava como gasto do Marketing']
  if (links.value.campaign) parts.push(`na campanha ${links.value.campaign.name}`)
  if (links.value.activation) parts.push(`na ativação ${links.value.activation.title}`)
  return parts.join(', ')
})

const companyItems = computed(() => selectItems(candidates.value, (c) => c.company.companyId, (c) => c.company.name))
const categoryItems = computed(() => selectItems(categories.value, (c) => c, (c) => c))
const statusItems = computed(() => (['PAID', 'PLANNED'] as EntryStatus[]).map((s) => ({ value: s, label: entryStatusLabel(kindNow.value, s) })))
const placeholder = computed(() => {
  if (target.value?.marketing) return 'Novo gasto do Marketing: descrição'
  return kindNow.value === 'INCOME' ? 'Nova entrada: descrição' : 'Nova saída: descrição'
})

// ── Gravar (otimista) ──
interface Vars {
  input: EntryInput
  entry: FinanceEntry
  filter: EntryFilter
  /** A linha entra na lista aberta (casa com o filtro). */
  show: boolean
}
let seq = 0

const create = useOptimisticMutation<FinanceEntry, Vars>({
  mutationFn: (v) => createEntry(v.input),
  optimistic: (v) =>
    v.show
      ? [
          {
            queryKey: financeKeys.entries(v.filter),
            exact: true,
            update: (page: EntriesPage) =>
              withEntry(page, v.entry, v.filter.sort ?? '-date', v.filter.pageSize ?? ENTRIES_PAGE_SIZE, (v.filter.page ?? 1) === 1),
            rollback: (page: EntriesPage) => withoutProvisional(page, v.entry),
          },
        ]
      : [],
  // O módulo inteiro (somas, Visão geral, contadores do menu), quando a última linha rápida volta.
  invalidate: [financeKeys.all],
  // A frase vai na própria linha (abaixo), não num aviso solto.
  error: false,
  onSuccess: (real, v, queryClient) => {
    queryClient.setQueriesData<EntriesPage>({ queryKey: ['finance', 'entries'] }, (old) => (old ? replaceEntry(old, v.entry.id, real) : old))
    // O gasto de marketing aparece na campanha e no painel da ala.
    if (v.input.marketingGroupId) void queryClient.invalidateQueries({ queryKey: ['marketing', v.input.marketingGroupId] })
    if (!v.show) toast.info(`Lançado em ${dayBr(v.input.date, true)}. Não aparece nesta lista por causa do período ou dos filtros.`)
  },
  onError: (error, v) => {
    quickError.value = `"${v.input.description}" não foi lançado: ${optimisticErrorMessage(error, 'Não foi possível lançar.')}`
    // O que foi digitado volta para os campos, se a pessoa ainda não começou o próximo.
    if (!quick.description.trim() && quick.amountCents === null) {
      quick.description = v.input.description
      quick.amountCents = v.input.amountCents
      quick.date = v.input.date
    }
  },
})

function fail(message: string, focus?: () => void) {
  quickError.value = message
  focus?.()
}

function submit() {
  quickError.value = ''
  const t = target.value
  const company = current.value?.company
  if (!t || !company) return
  const description = quick.description.trim()
  if (!description) return fail('Descreva o lançamento.', () => descEl.value?.focus())
  if (!quick.amountCents || quick.amountCents <= 0) return fail('Informe um valor maior que zero.', () => moneyEl.value?.focus())
  if (!/^\d{4}-\d{2}-\d{2}$/.test(quick.date)) return fail('Informe a data.')
  if (!quick.category || !categories.value.includes(quick.category)) {
    return fail(t.marketing && !options.data.value ? 'As categorias do Marketing ainda não chegaram. Espere um instante.' : 'Escolha a categoria.')
  }
  const { campaign, activation } = links.value
  const input: EntryInput = {
    companyId: t.companyId,
    kind: kindNow.value,
    date: quick.date,
    description,
    amountCents: quick.amountCents,
    category: quick.category,
    status: quick.status,
    ...(t.marketing && t.groupId
      ? {
          marketingGroupId: t.groupId,
          ...(campaign ? { campaignId: campaign.id } : {}),
          ...(activation ? { activationId: activation.id } : {}),
        }
      : {}),
  }
  const entry = provisionalEntry(`${PENDING_ENTRY_PREFIX}${Date.now().toString(36)}${++seq}`, input, {
    companyName: company.name,
    groupName: groupName.value,
    campaign: campaign ? { id: campaign.id, name: campaign.name } : null,
    activation: activation ? { id: activation.id, title: activation.title } : null,
  })
  const filter = { ...props.filter }
  create.mutate({ input, entry, filter, show: matchesFilter(entry, filter) })
  safeStorage.setItem(LAST_COMPANY, t.companyId)
  // Data, categoria, empresa e situação ficam: o próximo da sequência é só descrição e valor.
  quick.description = ''
  quick.amountCents = null
  void nextTick(() => descEl.value?.focus())
}

/**
 * Enter grava, menos em cima de um select (ali o Enter abre a lista) e de um
 * botão (o Enter é o clique dele: "Lançar" grava, "Lançamento completo" abre o
 * diálogo, a situação troca).
 */
function onEnter(event: KeyboardEvent) {
  if (event.isComposing) return
  if ((event.target as HTMLElement).closest('[role="combobox"], button')) return
  event.preventDefault()
  submit()
}
</script>

<template>
  <div v-if="candidates.length" class="feq-wrap">
    <div
      class="feq"
      :class="{ 'feq--company': candidates.length > 1, 'feq--mkt': target?.marketing }"
      role="group"
      aria-label="Lançamento rápido"
      data-testid="quick-entry"
      @keydown.enter="onEnter"
    >
      <span v-if="target?.marketing" class="fm-origin feq__dest" :title="destTitle" data-testid="quick-marketing">
        <Megaphone :size="11" aria-hidden="true" /><span class="fm-origin__text">{{ destLabel }}</span>
      </span>
      <DateField v-model="quick.date" class="mk-input feq__date" aria-label="Data do lançamento" data-quick="date" />
      <input
        ref="descEl"
        v-model="quick.description"
        class="mk-input feq__desc"
        maxlength="200"
        :placeholder="placeholder"
        aria-label="Descrição do lançamento"
        data-quick="description"
      />
      <div class="feq__sel" data-quick="category">
        <AppSelect
          :model-value="quick.category"
          :items="categoryItems"
          label="Categoria do lançamento"
          density="compact"
          @update:model-value="quick.category = asText($event)"
        />
      </div>
      <div v-if="candidates.length > 1" class="feq__sel" data-quick="company">
        <AppSelect
          :model-value="quick.companyId"
          :items="companyItems"
          label="Empresa do lançamento"
          density="compact"
          @update:model-value="quick.companyId = asText($event)"
        />
      </div>
      <div class="fm-seg feq__status" role="radiogroup" aria-label="Situação do lançamento" data-quick="status">
        <button
          v-for="s in statusItems"
          :key="s.value"
          type="button"
          role="radio"
          :aria-checked="quick.status === s.value"
          @click="quick.status = s.value"
        >
          {{ s.label }}
        </button>
      </div>
      <div class="feq__money" data-quick="amount">
        <MoneyInput ref="moneyEl" v-model="quick.amountCents" label="Valor do lançamento" />
      </div>
      <button type="button" class="mk-btn mk-btn--primary feq__go" data-testid="quick-submit" @click="submit">
        <Plus :size="15" aria-hidden="true" /> Lançar
      </button>
      <button
        type="button"
        class="mk-icon-btn feq__full"
        aria-label="Lançamento completo"
        title="Lançamento completo (fornecedor, vínculos, anexos)"
        @click="emit('full')"
      >
        <Maximize2 :size="15" aria-hidden="true" />
      </button>
    </div>
    <p v-if="quickError" class="mk-error feq__error" role="alert" data-testid="quick-error">{{ quickError }}</p>
  </div>
</template>

<style scoped>
/* A linha se arruma pela largura DESTA área (com ou sem o menu lateral), não pela da janela. */
.feq-wrap {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  container-type: inline-size;
}

.feq {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  padding: 6px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.feq > * {
  min-width: 0;
}

.feq__dest {
  max-width: 150px;
}

.feq__date {
  flex: 0 0 136px;
}

.feq__desc {
  flex: 1 1 200px;
}

.feq__sel {
  flex: 0 1 180px;
}

.feq__sel :deep(.app-select__trigger) {
  min-height: 34px;
}

.feq__status {
  flex: 0 0 auto;
}

.feq__status button {
  white-space: nowrap;
}

.feq__money {
  flex: 0 0 128px;
}

.feq__go,
.feq__full {
  flex: 0 0 auto;
}

.feq__full {
  border-color: var(--border);
  background: var(--surface);
}

.feq__error {
  margin: 0;
}

/* Área estreita (1024 px com o menu lateral): a descrição ganha a linha de
   cima e o resto quebra embaixo, sem passar da largura. */
@container (max-width: 1060px) {
  .feq {
    flex-wrap: wrap;
  }

  .feq__desc {
    flex-basis: calc(100% - 160px);
    order: -1;
  }

  .feq__dest {
    order: -2;
  }

  .feq__sel {
    flex: 1 1 150px;
  }

  .feq__money {
    flex: 1 1 120px;
  }
}
</style>
