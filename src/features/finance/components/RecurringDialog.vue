<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ArrowDownRight, ArrowUpRight, Repeat, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { createRecurring, DEFAULT_SETTINGS, updateRecurring } from '@/service/finance/finance-service'
import type { EntryKind, FinanceRecurring, RecurringInput } from '@/service/finance/finance-types'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import { asText, selectItems } from '../../marketing/select-items'
import { useFinanceInvalidate, useSettings } from '../composables/useFinanceQueries'
import type { ScopeCompany } from '../composables/useFinanceScope'
import { currentYm } from '../finance-labels'

/** Regra mensal (aluguel, assinatura, salário fixo): gera o lançamento do mês como "a pagar". */
const props = defineProps<{
  modelValue: boolean
  rule: FinanceRecurring | null
  companies: ScopeCompany[]
  canEdit: boolean
  defaultCompanyId?: string | null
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

const settings = useSettings(() => form.companyId, () => props.modelValue && !!form.companyId)
const categories = computed(() => {
  const s = settings.data.value ?? DEFAULT_SETTINGS
  const list = form.kind === 'INCOME' ? s.incomeCategories : s.expenseCategories
  return form.category && !list.includes(form.category) ? [...list, form.category] : list
})
const costCenters = computed(() => settings.data.value?.costCenters ?? [])
const companyItems = computed(() => selectItems(props.companies, (c) => c.companyId, (c) => c.name))
const companyName = computed(() => props.companies.find((c) => c.companyId === form.companyId)?.name ?? '')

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
    error.value = ''
  },
  { immediate: true },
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
  const input: RecurringInput = {
    companyId: form.companyId,
    kind: form.kind,
    description: form.description.trim(),
    amountCents: form.amountCents,
    category: form.category,
    costCenter: form.costCenter || null,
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
              <button v-for="k in (['EXPENSE', 'INCOME'] as EntryKind[])" :key="k" type="button" role="radio" :aria-checked="form.kind === k" @click="form.kind = k">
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
            <input v-model="form.startMonth" type="month" class="mk-input" required />
          </label>
          <label class="mk-field">
            <span class="mk-label">Último mês (opcional)</span>
            <input v-model="form.endMonth" type="month" class="mk-input" />
          </label>
          <label class="fm-checkline fm-span">
            <input v-model="form.active" type="checkbox" />
            Ativa (desligada, a regra para de lançar)
          </label>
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
