<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ArrowDownRight, ArrowUpRight, Receipt, Trash2, X } from 'lucide-vue-next'
import { toast as sonner } from 'vue-sonner'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import {
  createEntry,
  deleteEntry,
  deleteFile,
  DEFAULT_SETTINGS,
  entryUploadTicket,
  restoreEntry,
  updateEntry,
} from '@/service/finance/finance-service'
import type { EntryInput, EntryKind, EntryStatus, FinanceEntry, FinanceFileRef } from '@/service/finance/finance-types'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import { asText, selectItems } from '../../marketing/select-items'
import { useFileUploads } from '../composables/useFileUploads'
import { useFinanceInvalidate, useSettings } from '../composables/useFinanceQueries'
import type { ScopeCompany } from '../composables/useFinanceScope'
import { dateTimeBr, dayBr, entryStatusLabel, todayYmd } from '../finance-labels'
import FileDrop from './FileDrop.vue'
import FinanceFileViewer from './FinanceFileViewer.vue'

/**
 * Criar, editar ou ver um lançamento (spec central/02, tela 2). Anexos por
 * arrastar; num lançamento novo eles sobem logo depois de criar. O lançamento
 * do pagamento de nota fiscal só aceita categoria, centro de custo e
 * observação (o valor e a data são da nota).
 */
const props = defineProps<{
  modelValue: boolean
  entry: FinanceEntry | null
  /** Empresas em que a pessoa lança (MANAGER). */
  companies: ScopeCompany[]
  /** Pode editar ESTE lançamento (MANAGER da empresa dele). */
  canEdit: boolean
  defaultCompanyId?: string | null
  defaultDate?: string | null
}>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; saved: [] }>()
const toast = useToast()
const invalidate = useFinanceInvalidate()

const PAYMENT_METHODS = ['Pix', 'Boleto', 'Cartão de crédito', 'Cartão de débito', 'Transferência', 'Débito automático', 'Dinheiro']

const form = reactive({
  companyId: '',
  kind: 'EXPENSE' as EntryKind,
  description: '',
  amountCents: null as number | null,
  date: todayYmd(),
  dueDate: '',
  status: 'PAID' as EntryStatus,
  paidAt: todayYmd(),
  category: '',
  costCenter: '',
  counterparty: '',
  paymentMethod: '',
  documentNumber: '',
  notes: '',
})
const error = ref('')
const saving = ref(false)
const isNew = computed(() => !props.entry)
const fromNote = computed(() => !!props.entry?.fiscalNoteId)
const readonly = computed(() => !props.canEdit)
const title = computed(() => (isNew.value ? 'Novo lançamento' : readonly.value ? 'Lançamento' : 'Editar lançamento'))

const settings = useSettings(() => form.companyId, () => props.modelValue && !!form.companyId)
const categories = computed(() => {
  const s = settings.data.value ?? DEFAULT_SETTINGS
  const list = form.kind === 'INCOME' ? s.incomeCategories : s.expenseCategories
  return form.category && !list.includes(form.category) ? [...list, form.category] : list
})
const costCenters = computed(() => {
  const list = settings.data.value?.costCenters ?? []
  return form.costCenter && !list.includes(form.costCenter) ? [...list, form.costCenter] : list
})
const companyItems = computed(() => selectItems(props.companies, (c) => c.companyId, (c) => c.name))
const categoryItems = computed(() => selectItems(categories.value, (c) => c, (c) => c))
const costCenterItems = computed(() => selectItems(costCenters.value, (c) => c, (c) => c, 'Nenhum'))
const companyName = computed(
  () => props.entry?.companyName ?? props.companies.find((c) => c.companyId === form.companyId)?.name ?? '',
)

const uploads = useFileUploads({
  max: 10,
  ticket: () => (props.entry ? (meta) => entryUploadTicket(props.entry!.id, meta) : null),
})

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const e = props.entry
    form.companyId = e?.companyId ?? props.defaultCompanyId ?? props.companies[0]?.companyId ?? ''
    form.kind = e?.kind ?? 'EXPENSE'
    form.description = e?.description ?? ''
    form.amountCents = e?.amountCents ?? null
    form.date = e?.date ?? props.defaultDate ?? todayYmd()
    form.dueDate = e?.dueDate ?? ''
    form.status = e?.status ?? 'PAID'
    form.paidAt = e?.paidAt ?? (e ? '' : todayYmd())
    form.category = e?.category ?? ''
    form.costCenter = e?.costCenter ?? ''
    form.counterparty = e?.counterparty ?? ''
    form.paymentMethod = e?.paymentMethod ?? ''
    form.documentNumber = e?.documentNumber ?? ''
    form.notes = e?.notes ?? ''
    error.value = ''
    uploads.setExisting(e?.files ?? [])
  },
  { immediate: true },
)

// Categoria padrão quando a lista chega (ou o tipo muda).
watch(
  () => [categories.value, form.kind] as const,
  ([list]) => {
    if (props.modelValue && list.length && !list.includes(form.category)) form.category = list[0]!
  },
)
watch(
  () => form.status,
  (s) => {
    if (s === 'PAID' && !form.paidAt) form.paidAt = todayYmd()
  },
)

function close() {
  if (!saving.value) emit('update:modelValue', false)
}

function validate(): string | null {
  if (!form.companyId) return 'Escolha a empresa.'
  if (!form.description.trim()) return 'Descreva o lançamento.'
  if (!form.amountCents || form.amountCents <= 0) return 'Informe um valor maior que zero.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return 'Informe a data (competência).'
  if (!form.category) return 'Escolha a categoria.'
  if (form.status === 'PAID' && !/^\d{4}-\d{2}-\d{2}$/.test(form.paidAt)) {
    return form.kind === 'INCOME' ? 'Informe quando foi recebido.' : 'Informe quando foi pago.'
  }
  if (uploads.busy.value) return 'Espere os anexos terminarem de subir.'
  return null
}

async function save() {
  error.value = validate() ?? ''
  if (error.value) return
  saving.value = true
  try {
    if (fromNote.value && props.entry) {
      await updateEntry(props.entry.id, {
        category: form.category,
        costCenter: form.costCenter || null,
        notes: form.notes.trim() || null,
      })
    } else {
      const input: EntryInput = {
        companyId: form.companyId,
        kind: form.kind,
        date: form.date,
        dueDate: form.dueDate || null,
        description: form.description.trim(),
        amountCents: form.amountCents!,
        category: form.category,
        costCenter: form.costCenter || null,
        status: form.status,
        paidAt: form.status === 'PAID' ? form.paidAt : null,
        counterparty: form.counterparty.trim() || null,
        paymentMethod: form.paymentMethod.trim() || null,
        documentNumber: form.documentNumber.trim() || null,
        notes: form.notes.trim() || null,
      }
      if (props.entry) {
        const { companyId: _company, ...patch } = input
        void _company
        await updateEntry(props.entry.id, patch)
      } else {
        const created = await createEntry(input)
        // Os anexos da fila sobem agora que o lançamento existe.
        if (uploads.queued.value.length) {
          await uploads.flush((meta) => entryUploadTicket(created.id, meta))
          if (uploads.failed.value.length) {
            toast.warning('Lançado, mas um anexo não subiu. Abra o lançamento e anexe de novo.')
          }
        }
      }
    }
    for (const id of uploads.removedExisting.value) {
      await deleteFile(id).catch(() => toast.warning('Um anexo não saiu. Tente remover de novo.'))
    }
    if (!uploads.failed.value.length || !isNew.value) toast.success(isNew.value ? 'Lançado.' : 'Lançamento salvo.')
    await invalidate()
    emit('saved')
    emit('update:modelValue', false)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Não foi possível salvar o lançamento.')
  } finally {
    saving.value = false
  }
}

// ── Lixeira ──
const confirmTrash = ref(false)
const trashing = ref(false)
async function trash() {
  const e = props.entry
  if (!e || trashing.value) return
  trashing.value = true
  try {
    await deleteEntry(e.id)
    confirmTrash.value = false
    emit('update:modelValue', false)
    await invalidate()
    sonner.success(`"${e.description}" foi para a lixeira.`, {
      action: {
        label: 'Desfazer',
        onClick: () => {
          void restoreEntry(e.id)
            .then(() => invalidate())
            .then(() => toast.success('Lançamento de volta.'))
            .catch((err) => toast.error(getApiErrorMessage(err, 'Não foi possível desfazer.')))
        },
      },
    })
  } catch (err) {
    toast.error(getApiErrorMessage(err, 'Não foi possível mandar para a lixeira.'))
  } finally {
    trashing.value = false
  }
}

// ── Ver anexo ──
const viewer = ref<{ files: FinanceFileRef[]; index: number } | null>(null)
function openFile(key: string) {
  const ready = uploads.items.value.filter((x) => x.status === 'ready' && x.ref)
  const index = ready.findIndex((x) => x.key === key)
  if (index >= 0) viewer.value = { files: ready.map((x) => x.ref!), index }
}

const statusItems = computed(() =>
  (['PLANNED', 'PAID'] as EntryStatus[]).map((s) => ({ value: s, label: entryStatusLabel(form.kind, s) })),
)
</script>

<template>
  <AppDialog :model-value="modelValue" :label="title" size="lg" :loading="saving" persistent @update:model-value="close">
    <form class="fm-sheet fed" novalidate data-testid="entry-dialog" @submit.prevent="save">
      <header class="fm-dlg-head">
        <Receipt :size="18" aria-hidden="true" />
        <h2>{{ title }}</h2>
        <button type="button" class="mk-icon-btn" aria-label="Fechar" :disabled="saving" @click="close"><X :size="16" /></button>
      </header>

      <div class="fm-dlg-body">
        <div v-if="fromNote && entry?.fiscalNote" class="fm-note" role="note">
          <Receipt :size="16" aria-hidden="true" />
          <p>
            Pagamento da nota fiscal de {{ entry.fiscalNote.userName }}. Valor e data seguem a nota: para mudar, desfaça o
            pagamento na nota.
            <RouterLink class="fm-link" :to="{ name: 'finance-notes', query: { nota: entry.fiscalNote.id } }">Abrir a nota</RouterLink>
          </p>
        </div>

        <fieldset class="fed-fields" :disabled="readonly">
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
                  :disabled="readonly || fromNote"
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
                v-if="isNew && companies.length > 1"
                :model-value="form.companyId"
                :items="companyItems"
                label="Empresa"
                density="compact"
                @update:model-value="form.companyId = asText($event)"
              />
              <span v-else class="fed-fixed">{{ companyName }}</span>
            </div>

            <label class="mk-field fm-span">
              <span class="mk-label">Descrição</span>
              <input v-model="form.description" class="mk-input" maxlength="200" placeholder="Ex.: Servidor de dezembro" :disabled="readonly || fromNote" required />
            </label>

            <div class="mk-field">
              <label class="mk-label" for="fed-amount">Valor</label>
              <MoneyInput id="fed-amount" v-model="form.amountCents" label="Valor" :disabled="readonly || fromNote" />
            </div>
            <label class="mk-field">
              <span class="mk-label">Data (competência)</span>
              <input v-model="form.date" type="date" class="mk-input" :disabled="readonly || fromNote" required />
            </label>

            <div class="mk-field">
              <span class="mk-label">Situação</span>
              <div class="fm-seg" role="radiogroup" aria-label="Situação">
                <button
                  v-for="s in statusItems"
                  :key="s.value"
                  type="button"
                  role="radio"
                  :aria-checked="form.status === s.value"
                  :disabled="readonly || fromNote"
                  @click="form.status = s.value"
                >
                  {{ s.label }}
                </button>
              </div>
            </div>
            <label v-if="form.status === 'PAID'" class="mk-field">
              <span class="mk-label">{{ form.kind === 'INCOME' ? 'Recebido em' : 'Pago em' }}</span>
              <input v-model="form.paidAt" type="date" class="mk-input" :disabled="readonly || fromNote" />
            </label>
            <label v-else class="mk-field">
              <span class="mk-label">Vencimento</span>
              <input v-model="form.dueDate" type="date" class="mk-input" :disabled="readonly || fromNote" />
            </label>

            <div class="mk-field">
              <span class="mk-label">Categoria</span>
              <AppSelect
                :model-value="form.category"
                :items="categoryItems"
                label="Categoria"
                density="compact"
                :disabled="readonly"
                @update:model-value="form.category = asText($event)"
              />
            </div>
            <div v-if="costCenters.length" class="mk-field">
              <span class="mk-label">Centro de custo</span>
              <AppSelect
                :model-value="form.costCenter"
                :items="costCenterItems"
                label="Centro de custo"
                density="compact"
                :disabled="readonly"
                @update:model-value="form.costCenter = asText($event)"
              />
            </div>

            <label class="mk-field">
              <span class="mk-label">{{ form.kind === 'INCOME' ? 'Cliente' : 'Fornecedor' }}</span>
              <input v-model="form.counterparty" class="mk-input" maxlength="120" :disabled="readonly || fromNote" />
            </label>
            <label class="mk-field">
              <span class="mk-label">Forma de pagamento</span>
              <!-- Texto livre com sugestões: o <datalist> é o nativo permitido (src/CLAUDE.md, regra 9 da ala). -->
              <input v-model="form.paymentMethod" class="mk-input" maxlength="60" list="fed-methods" :disabled="readonly || fromNote" />
              <datalist id="fed-methods">
                <option v-for="m in PAYMENT_METHODS" :key="m" :value="m" />
              </datalist>
            </label>
            <label class="mk-field">
              <span class="mk-label">Número do documento</span>
              <input v-model="form.documentNumber" class="mk-input" maxlength="80" :disabled="readonly || fromNote" />
            </label>

            <label class="mk-field fm-span">
              <span class="mk-label">Observação</span>
              <textarea v-model="form.notes" class="mk-textarea" rows="2" maxlength="2000" />
            </label>
          </div>
        </fieldset>

        <div v-if="!fromNote" class="mk-field">
          <span class="mk-label">Anexos (comprovante, boleto, nota)</span>
          <FileDrop
            :items="uploads.items.value"
            :max="uploads.max"
            :notice="uploads.notice.value"
            :disabled="saving"
            :readonly="readonly"
            :hint="isNew ? 'PDF, XML, JPG ou PNG até 10 MB. Sobem ao lançar.' : 'PDF, XML, JPG ou PNG, até 10 MB cada.'"
            label="Anexos do lançamento"
            @add="uploads.add"
            @remove="uploads.remove"
            @retry="uploads.retry"
            @open="openFile"
          />
          <p v-if="readonly && !uploads.items.value.length" class="fm-sub">Sem anexos.</p>
        </div>

        <p v-if="entry?.createdBy" class="fm-sub fed-meta">
          Lançado por {{ entry.createdBy.name }}<template v-if="entry.createdAt"> em {{ dateTimeBr(entry.createdAt) }}</template>.
          <template v-if="entry.status === 'PAID' && entry.paidAt"> {{ entry.kind === 'INCOME' ? 'Recebido' : 'Pago' }} em {{ dayBr(entry.paidAt, true) }}.</template>
        </p>
        <p v-if="error" class="mk-error" role="alert" data-testid="entry-error">{{ error }}</p>
      </div>

      <footer class="fm-dlg-foot">
        <button
          v-if="entry && canEdit && !fromNote"
          type="button"
          class="mk-btn mk-btn--ghost mk-btn--danger fed-trash"
          :disabled="saving"
          @click="confirmTrash = true"
        >
          <Trash2 :size="14" aria-hidden="true" /> Lixeira
        </button>
        <span class="fm-spacer" />
        <button type="button" class="mk-btn mk-btn--ghost" :disabled="saving" @click="close">{{ readonly ? 'Fechar' : 'Cancelar' }}</button>
        <button v-if="!readonly" type="submit" class="mk-btn mk-btn--primary" :disabled="saving">
          {{ saving ? 'Salvando...' : isNew ? 'Lançar' : 'Salvar' }}
        </button>
      </footer>
    </form>
  </AppDialog>

  <ConfirmDialog
    v-model="confirmTrash"
    title="Mandar para a lixeira?"
    :message="`O lançamento sai das somas e volta pela Lixeira em até 30 dias.`"
    confirm-label="Mandar para a lixeira"
    danger
    :loading="trashing"
    @confirm="trash"
  />
  <FinanceFileViewer v-if="viewer" :files="viewer.files" :index="viewer.index" @close="viewer = null" />
</template>

<style scoped>
.fed {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: calc(100vh - 40px);
}

.fed-fields {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.fed-fixed {
  display: flex;
  align-items: center;
  min-height: 34px;
  font-size: 14px;
  font-weight: 600;
}

.fed-meta {
  margin: 0;
}

@media (max-width: 640px) {
  .fed {
    max-height: none;
  }

  .fed-trash {
    flex: 0 0 auto !important;
  }
}
</style>
