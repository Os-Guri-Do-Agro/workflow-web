<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ArrowDownRight, ArrowUpRight, Megaphone, Repeat, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import MonthField from '@/components/ui/MonthField.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { createRecurring, DEFAULT_SETTINGS, updateRecurring } from '@/service/finance/finance-service'
import type { EntryKind, FinanceRecurring, RecurringInput } from '@/service/finance/finance-types'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import { useFinanceOptions } from '../../marketing/finance/useFinance'
import { asText, selectItems } from '../../marketing/select-items'
import { useFinanceInvalidate, useSettings } from '../composables/useFinanceQueries'
import { currentYm } from '../finance-labels'
import { forcedMarketing, type LedgerCompany } from '../ledger-scope'

/**
 * Regra mensal (aluguel, assinatura, salário fixo): gera o lançamento do mês como "a pagar".
 *
 * Livro único (spec central/14, U2): a regra da ala é regra daqui com o grupo
 * (`marketingGroupId`): sempre saída, categorias do Marketing, e o lançamento
 * que ela gera é de marketing. O Responsável da empresa liga e desliga; quem
 * só tem a ala cria sempre do Marketing.
 */
const props = defineProps<{
  modelValue: boolean
  rule: FinanceRecurring | null
  /** Empresas em que a pessoa cria regra (Responsável, ou Editor da ala na marca). */
  companies: LedgerCompany[]
  /** Todas as empresas da tela (papel e grupos da empresa da regra aberta). */
  book: LedgerCompany[]
  canEdit: boolean
  defaultCompanyId?: string | null
  /** Regra nova já do Marketing (a tela está em Origem: Marketing). */
  defaultMarketing?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean] }>()
const toast = useToast()
const invalidate = useFinanceInvalidate()

const form = reactive({
  companyId: '',
  kind: 'EXPENSE' as EntryKind,
  description: '',
  amountCents: null as number | null,
  category: '',
  costCenter: '',
  counterparty: '',
  paymentMethod: '',
  dayOfMonth: 5,
  startMonth: currentYm(),
  endMonth: '',
  active: true,
})
const error = ref('')
const saving = ref(false)
const readonly = computed(() => !props.canEdit)
const title = computed(() => (props.rule ? (readonly.value ? 'Recorrente' : 'Editar recorrente') : 'Novo recorrente'))

/** Marketing: a regra é da ala (grupo). */
const mkt = reactive({ on: false, groupId: '' })
const companyOf = (id: string) => props.book.find((c) => c.companyId === id) ?? props.companies.find((c) => c.companyId === id) ?? null
const company = computed(() => companyOf(form.companyId))
const role = computed(() => company.value?.role ?? null)
const brandGroups = computed(() => company.value?.groups ?? [])
const group = computed(() => brandGroups.value.find((g) => g.groupId === mkt.groupId) ?? null)
const groupName = computed(() => group.value?.name || props.rule?.marketing?.groupName || '')
const canToggle = computed(() => !readonly.value && role.value === 'MANAGER' && (mkt.on || brandGroups.value.length > 0))

function startsMarketing(companyId: string): boolean {
  const c = companyOf(companyId)
  if (!c || !c.groups.length) return false
  return forcedMarketing(c) || !!props.defaultMarketing
}
function pickGroup(companyId: string): string {
  const groups = companyOf(companyId)?.groups ?? []
  return groups.find((g) => g.canEdit)?.groupId ?? groups[0]?.groupId ?? ''
}

const settings = useSettings(() => form.companyId, () => props.modelValue && !!form.companyId && !!role.value)
const options = useFinanceOptions(() => mkt.groupId, () => props.modelValue && mkt.on && !!group.value)
/** A categoria da regra aberta segue valendo enquanto a origem e o tipo não mudam. */
const keptCategory = computed(() => {
  const r = props.rule
  if (!r?.category || mkt.on !== !!r.marketing || form.kind !== r.kind) return null
  return r.category
})
const categories = computed(() => {
  const s = settings.data.value ?? DEFAULT_SETTINGS
  const base = mkt.on ? (group.value ? (options.data.value?.categories ?? []) : []) : form.kind === 'INCOME' ? s.incomeCategories : s.expenseCategories
  const keep = keptCategory.value
  return keep && !base.includes(keep) ? [...base, keep] : base
})
const costCenters = computed(() => (role.value ? (settings.data.value?.costCenters ?? []) : []))
const companyItems = computed(() => selectItems(props.companies, (c) => c.companyId, (c) => c.name))
const companyName = computed(() => props.rule?.companyName ?? company.value?.name ?? '')

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const r = props.rule
    form.companyId = r?.companyId ?? props.defaultCompanyId ?? props.companies[0]?.companyId ?? ''
    form.kind = r?.kind ?? 'EXPENSE'
    form.description = r?.description ?? ''
    form.amountCents = r?.amountCents ?? null
    form.category = r?.category ?? ''
    form.costCenter = r?.costCenter ?? ''
    form.counterparty = r?.counterparty ?? ''
    form.paymentMethod = r?.paymentMethod ?? ''
    form.dayOfMonth = r?.dayOfMonth ?? 5
    form.startMonth = r?.startMonth ?? currentYm()
    form.endMonth = r?.endMonth ?? ''
    form.active = r?.active ?? true
    mkt.on = r ? !!r.marketing : startsMarketing(form.companyId)
    mkt.groupId = r?.marketing?.groupId ?? pickGroup(form.companyId)
    error.value = ''
  },
  { immediate: true },
)
// Regra nova: trocar de empresa refaz a origem (marca só da ala é sempre do Marketing).
watch(
  () => form.companyId,
  (id) => {
    if (!props.modelValue || props.rule) return
    mkt.on = startsMarketing(id)
    mkt.groupId = pickGroup(id)
  },
)
watch(
  () => mkt.on,
  (on) => {
    if (on) form.kind = 'EXPENSE'
    if (on && !mkt.groupId) mkt.groupId = pickGroup(form.companyId)
  },
)
watch(categories, (list) => {
  if (props.modelValue && list.length && !list.includes(form.category)) form.category = list[0]!
})

function close() {
  if (!saving.value) emit('update:modelValue', false)
}

async function save() {
  error.value = ''
  const day = Number(form.dayOfMonth)
  if (!form.companyId) return void (error.value = 'Escolha a empresa.')
  if (!form.description.trim()) return void (error.value = 'Descreva a regra.')
  if (!form.amountCents || form.amountCents <= 0) return void (error.value = 'Informe um valor maior que zero.')
  if (!Number.isInteger(day) || day < 1 || day > 31) return void (error.value = 'Dia do mês: de 1 a 31.')
  if (!form.startMonth) return void (error.value = 'Escolha o primeiro mês.')
  if (form.endMonth && form.endMonth < form.startMonth) return void (error.value = 'O último mês não pode ser antes do primeiro.')
  if (mkt.on && !mkt.groupId) return void (error.value = 'Escolha o grupo da ala Marketing.')
  if (!form.category) return void (error.value = 'Escolha a categoria.')
  const r = props.rule
  const marketing: Pick<RecurringInput, 'marketingGroupId'> = mkt.on
    ? !r?.marketing || r.marketing.groupId !== mkt.groupId
      ? { marketingGroupId: mkt.groupId }
      : {}
    : r?.marketing
      ? { marketingGroupId: null }
      : {}
  const input: RecurringInput = {
    companyId: form.companyId,
    kind: form.kind,
    description: form.description.trim(),
    amountCents: form.amountCents,
    category: form.category,
    // Sem papel na empresa o centro de custo nem aparece: não mexe no que o Responsável pôs.
    ...(role.value ? { costCenter: form.costCenter || null } : {}),
    ...marketing,
    counterparty: form.counterparty.trim() || null,
    paymentMethod: form.paymentMethod.trim() || null,
    dayOfMonth: day,
    startMonth: form.startMonth,
    endMonth: form.endMonth || null,
    active: form.active,
  }
  saving.value = true
  try {
    if (props.rule) {
      const { companyId: _c, ...patch } = input
      void _c
      await updateRecurring(props.rule.id, patch)
    } else {
      await createRecurring(input)
    }
    toast.success(props.rule ? 'Recorrente salvo.' : 'Recorrente criado. O lançamento do mês já entra como a pagar.')
    await invalidate()
    emit('update:modelValue', false)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Não foi possível salvar o recorrente.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppDialog :model-value="modelValue" :label="title" size="md" :loading="saving" persistent @update:model-value="close">
    <form class="fm-sheet frd" novalidate data-testid="recurring-dialog" @submit.prevent="save">
      <header class="fm-dlg-head">
        <Repeat :size="18" aria-hidden="true" />
        <h2>{{ title }}</h2>
        <button type="button" class="mk-icon-btn" aria-label="Fechar" :disabled="saving" @click="close"><X :size="16" /></button>
      </header>
      <fieldset class="fm-dlg-body frd-fields" :disabled="readonly">
        <div class="fm-grid2">
          <div class="mk-field">
            <span class="mk-label">Tipo</span>
            <div class="fm-seg" role="radiogroup" aria-label="Tipo">
              <button
                v-for="k in (['EXPENSE', 'INCOME'] as EntryKind[])"
                :key="k"
                type="button"
                role="radio"
                :aria-checked="form.kind === k"
                :disabled="mkt.on && k === 'INCOME'"
                :title="mkt.on && k === 'INCOME' ? 'Recorrente do Marketing é sempre saída' : undefined"
                @click="form.kind = k"
              >
                <component :is="k === 'INCOME' ? ArrowUpRight : ArrowDownRight" :size="14" aria-hidden="true" />
                {{ k === 'INCOME' ? 'Entrada' : 'Saída' }}
              </button>
            </div>
          </div>
          <div class="mk-field">
            <span class="mk-label">Empresa</span>
            <AppSelect
              v-if="!rule && companies.length > 1"
              :model-value="form.companyId"
              :items="companyItems"
              label="Empresa"
              density="compact"
              @update:model-value="form.companyId = asText($event)"
            />
            <span v-else class="frd-fixed">{{ companyName }}</span>
          </div>
          <label class="mk-field fm-span">
            <span class="mk-label">Descrição</span>
            <input v-model="form.description" class="mk-input" maxlength="200" placeholder="Ex.: Aluguel do escritório" required />
          </label>
          <div class="mk-field">
            <label class="mk-label" for="frd-amount">Valor por mês</label>
            <MoneyInput id="frd-amount" v-model="form.amountCents" label="Valor por mês" :disabled="readonly" />
          </div>
          <label class="mk-field">
            <span class="mk-label">Dia do mês</span>
            <input v-model.number="form.dayOfMonth" type="number" min="1" max="31" class="mk-input mk-num" />
          </label>
          <div class="mk-field">
            <span class="mk-label">Categoria</span>
            <AppSelect :model-value="form.category" :items="selectItems(categories, (c) => c, (c) => c)" label="Categoria" density="compact" :disabled="readonly" @update:model-value="form.category = asText($event)" />
          </div>
          <div v-if="costCenters.length" class="mk-field">
            <span class="mk-label">Centro de custo</span>
            <AppSelect
              :model-value="form.costCenter"
              :items="selectItems(costCenters, (c) => c, (c) => c, 'Nenhum')"
              label="Centro de custo"
              density="compact"
              :disabled="readonly"
              @update:model-value="form.costCenter = asText($event)"
            />
          </div>
          <label class="mk-field">
            <span class="mk-label">{{ form.kind === 'INCOME' ? 'Cliente' : 'Fornecedor' }}</span>
            <input v-model="form.counterparty" class="mk-input" maxlength="120" />
          </label>
          <label class="mk-field">
            <span class="mk-label">Primeiro mês</span>
            <MonthField v-model="form.startMonth" class="mk-input" required />
          </label>
          <label class="mk-field">
            <span class="mk-label">Último mês (opcional)</span>
            <MonthField v-model="form.endMonth" class="mk-input" />
          </label>
          <label class="fm-checkline fm-span">
            <input v-model="form.active" type="checkbox" />
            Ativa (desligada, a regra para de lançar)
          </label>
          <div v-if="mkt.on || canToggle" class="fm-span frd-mkt" data-testid="recurring-marketing">
            <Megaphone :size="14" aria-hidden="true" />
            <span class="frd-mkt__title">Marketing</span>
            <span v-if="mkt.on && groupName" class="fm-sub">{{ groupName }}</span>
            <span class="fm-spacer" />
            <label v-if="canToggle" class="fm-checkline">
              <input v-model="mkt.on" type="checkbox" role="switch" />
              Recorrente do Marketing
            </label>
          </div>
        </div>
        <p class="fm-sub frd-hint">
          O lançamento do mês entra como "a pagar" (ou "a receber") no dia escolhido; mês mais curto usa o último dia.
        </p>
        <p v-if="error" class="mk-error" role="alert">{{ error }}</p>
      </fieldset>
      <footer class="fm-dlg-foot">
        <button type="button" class="mk-btn mk-btn--ghost" :disabled="saving" @click="close">{{ readonly ? 'Fechar' : 'Cancelar' }}</button>
        <button v-if="!readonly" type="submit" class="mk-btn mk-btn--primary" :disabled="saving">{{ saving ? 'Salvando...' : 'Salvar' }}</button>
      </footer>
    </form>
  </AppDialog>
</template>

<style scoped>
.frd-mkt {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-height: 32px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.frd-mkt svg {
  color: var(--tag-orange, var(--text-3));
}

.frd-mkt__title {
  font-size: 13px;
  font-weight: 700;
}

.frd {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: calc(100vh - 40px);
}

.frd-fields {
  margin: 0;
  border: 0;
}

.frd-fixed {
  display: flex;
  align-items: center;
  min-height: 34px;
  font-size: 14px;
  font-weight: 600;
}

.frd-hint {
  margin: 0;
}

@media (max-width: 640px) {
  .frd {
    max-height: none;
  }
}
</style>
