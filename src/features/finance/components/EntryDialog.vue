<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ArrowDownRight, ArrowUpRight, Eye, FileText, Megaphone, Receipt, Trash2, X } from 'lucide-vue-next'
import { useQueryClient } from '@tanstack/vue-query'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import DateField from '@/components/ui/DateField.vue'
import { useToast } from '@/composables/useToast'
import { undoToast } from '@/composables/ux'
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
import type { EntriesPage, EntryInput, EntryKind, EntryMarketingInput, EntryStatus, FinanceEntry } from '@/service/finance/finance-types'
import { removeInvoice } from '@/service/marketing/marketing-finance'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import { useFinanceOptions } from '../../marketing/finance/useFinance'
import { formatBytes } from '../../marketing/marketing-labels'
import { asText, selectItems } from '../../marketing/select-items'
import { useFileUploads } from '../composables/useFileUploads'
import { useFinanceInvalidate, useSettings } from '../composables/useFinanceQueries'
import { withoutEntries } from '../entries-trash'
import { dateTimeBr, dayBr, entryStatusLabel, todayYmd } from '../finance-labels'
import { forcedMarketing, type LedgerCompany } from '../ledger-scope'
import EntryMarketingFields, { type MarketingLinksForm } from './EntryMarketingFields.vue'
import FileDrop from './FileDrop.vue'
import FinanceFileViewer, { type ViewerFinanceFile } from './FinanceFileViewer.vue'

/**
 * Criar, editar ou ver um lançamento (spec central/02, tela 2). Anexos por
 * arrastar; num lançamento novo eles sobem logo depois de criar. O lançamento
 * do pagamento de nota fiscal só aceita categoria, centro de custo e
 * observação (o valor e a data são da nota).
 *
 * Livro único (spec central/14, U13 e U14): é também o diálogo do gasto da ala.
 * - Seção "Marketing" (campanha, ativação, parceiro, card, "não precisa de
 *   nota") quando a empresa é marca de um grupo da pessoa. O Responsável da
 *   empresa liga e desliga; quem só tem a ala lança sempre de marketing.
 * - Lançamento de marketing é sempre saída e usa as categorias da ala; o da
 *   empresa usa as da empresa.
 * - O que veio da Meta mostra a origem e não muda valor nem data.
 * - Anexos: os do financeiro e as notas que a ala anexou, juntos.
 */
const props = defineProps<{
  modelValue: boolean
  entry: FinanceEntry | null
  /** Empresas em que a pessoa lança (Responsável, ou Editor da ala na marca). */
  companies: LedgerCompany[]
  /** Todas as empresas da tela (papel e grupos da empresa do lançamento aberto). */
  book: LedgerCompany[]
  /** Pode editar ESTE lançamento (o `canEdit` da linha). */
  canEdit: boolean
  /** Pode mandar ESTE lançamento para a lixeira (o `canDelete` da linha). */
  canDelete?: boolean
  defaultCompanyId?: string | null
  defaultDate?: string | null
  /** Lançamento novo já como de marketing (a tela está em Origem: Marketing). */
  defaultMarketing?: boolean
  /** Grupo da ala do filtro da tela (`?grupo=`). */
  defaultGroupId?: string | null
}>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean]; saved: [] }>()
const toast = useToast()
const invalidate = useFinanceInvalidate()
const queryClient = useQueryClient()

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
/** Seção Marketing (o lançamento é da ala). */
const mkt = reactive({
  on: false,
  groupId: '',
  links: { campaignId: '', activationId: '', partnerId: '', cardId: '' } as MarketingLinksForm,
  noInvoiceNeeded: false,
})
/** Muda a cada abertura: os vínculos remontam e não soltam o que veio da linha. */
const session = ref(0)
const error = ref('')
const saving = ref(false)
const isNew = computed(() => !props.entry)
const fromNote = computed(() => !!props.entry?.fiscalNoteId)
const entryMkt = computed(() => props.entry?.marketing ?? null)
const fromMeta = computed(() => !!entryMkt.value?.fromMeta)
const readonly = computed(() => !props.canEdit)
const title = computed(() => (isNew.value ? 'Novo lançamento' : readonly.value ? 'Lançamento' : 'Editar lançamento'))

const companyOf = (id: string) => props.book.find((c) => c.companyId === id) ?? props.companies.find((c) => c.companyId === id) ?? null
const company = computed(() => companyOf(form.companyId))
const role = computed(() => company.value?.role ?? null)
const brandGroups = computed(() => company.value?.groups ?? [])
const group = computed(() => brandGroups.value.find((g) => g.groupId === mkt.groupId) ?? null)
const groupName = computed(() => group.value?.name || entryMkt.value?.groupName || '')

/** Lançamento novo nesta empresa já nasce de marketing? */
function startsMarketing(companyId: string): boolean {
  const c = companyOf(companyId)
  if (!c || !c.groups.length) return false
  return forcedMarketing(c) || !!props.defaultMarketing
}
/** Grupo da ala para a empresa: o do filtro da tela, senão o primeiro em que a pessoa edita. */
function pickGroup(companyId: string): string {
  const groups = companyOf(companyId)?.groups ?? []
  return (
    groups.find((g) => g.groupId === props.defaultGroupId)?.groupId ??
    groups.find((g) => g.canEdit)?.groupId ??
    groups[0]?.groupId ??
    ''
  )
}

/**
 * Quem liga e desliga o Marketing: só o Responsável da empresa (a regra da
 * API). Ligar pede um grupo conhecido; o da Meta e o pagamento de nota não
 * trocam de origem.
 */
const canToggle = computed(
  () => !readonly.value && role.value === 'MANAGER' && !fromNote.value && !fromMeta.value && (mkt.on || brandGroups.value.length > 0),
)
const showMarketing = computed(() => mkt.on || canToggle.value)

// ── Opções e categorias ──
const settings = useSettings(() => form.companyId, () => props.modelValue && !!form.companyId && !!role.value)
/** As opções da ala do grupo (categorias, campanhas...): só para quem vê o financeiro dele. */
const options = useFinanceOptions(
  () => mkt.groupId,
  () => props.modelValue && mkt.on && !!group.value,
)
const optionsData = computed(() => (group.value ? options.data.value : undefined))

/** A categoria do lançamento aberto segue valendo enquanto a origem e o tipo não mudam. */
const keptCategory = computed(() => {
  const e = props.entry
  if (!e?.category || mkt.on !== !!e.marketing || form.kind !== e.kind) return null
  return e.category
})
const categories = computed(() => {
  const s = settings.data.value ?? DEFAULT_SETTINGS
  const base = mkt.on ? (optionsData.value?.categories ?? []) : form.kind === 'INCOME' ? s.incomeCategories : s.expenseCategories
  const keep = keptCategory.value
  return keep && !base.includes(keep) ? [...base, keep] : base
})
/** Centro de custo é da empresa: só quem lê as configurações dela (tem papel). */
const costCenters = computed(() => {
  if (!role.value) return []
  const list = settings.data.value?.costCenters ?? []
  return form.costCenter && !list.includes(form.costCenter) ? [...list, form.costCenter] : list
})
const companyItems = computed(() => selectItems(props.companies, (c) => c.companyId, (c) => c.name))
/** Grupo do lançamento novo: o Responsável escolhe qualquer um; pela ala, só onde a pessoa edita. */
const groupItems = computed(() =>
  selectItems(
    brandGroups.value.filter((g) => role.value === 'MANAGER' || g.canEdit),
    (g) => g.groupId,
    (g) => g.name,
  ),
)
const categoryItems = computed(() => selectItems(categories.value, (c) => c, (c) => c))
const costCenterItems = computed(() => selectItems(costCenters.value, (c) => c, (c) => c, 'Nenhum'))
const companyName = computed(() => props.entry?.companyName ?? company.value?.name ?? '')

const uploads = useFileUploads({
  max: 10,
  ticket: () => (props.entry ? (meta) => entryUploadTicket(props.entry!.id, meta) : null),
})

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const e = props.entry
    const fallback = props.companies.find((c) => c.companyId === props.defaultCompanyId)?.companyId ?? props.companies[0]?.companyId ?? ''
    form.companyId = e?.companyId ?? fallback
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
    const m = e?.marketing ?? null
    mkt.on = e ? !!m : startsMarketing(form.companyId)
    mkt.groupId = m?.groupId ?? pickGroup(form.companyId)
    mkt.links = {
      campaignId: m?.campaignId ?? '',
      activationId: m?.activationId ?? '',
      partnerId: m?.partnerId ?? '',
      cardId: m?.cardId ?? '',
    }
    mkt.noInvoiceNeeded = m?.noInvoiceNeeded ?? false
    error.value = ''
    session.value++
    uploads.setExisting(e?.files ?? [])
  },
  { immediate: true },
)

// Lançamento novo: trocar de empresa refaz a origem (marca só da ala é sempre de marketing).
watch(
  () => form.companyId,
  (id) => {
    if (!props.modelValue || !isNew.value) return
    mkt.on = startsMarketing(id)
    mkt.groupId = pickGroup(id)
  },
)
// Lançamento de marketing é sempre saída.
watch(
  () => mkt.on,
  (on) => {
    if (on) form.kind = 'EXPENSE'
    if (on && !mkt.groupId) mkt.groupId = pickGroup(form.companyId)
  },
)
// Categoria padrão quando a lista chega (ou o tipo e a origem mudam).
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
  if (mkt.on && !mkt.groupId) return 'Escolha o grupo da ala Marketing.'
  if (!form.description.trim()) return 'Descreva o lançamento.'
  if (!form.amountCents || form.amountCents <= 0) return 'Informe um valor maior que zero.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) return 'Informe a data (competência).'
  if (!form.category) return mkt.on && !optionsData.value ? 'As categorias do Marketing ainda não chegaram. Espere um instante.' : 'Escolha a categoria.'
  if (form.status === 'PAID' && !/^\d{4}-\d{2}-\d{2}$/.test(form.paidAt)) {
    return form.kind === 'INCOME' ? 'Informe quando foi recebido.' : 'Informe quando foi pago.'
  }
  if (uploads.busy.value) return 'Espere os anexos terminarem de subir.'
  return null
}

/** Seção Marketing no pedido: vínculos (vazio limpa) e a troca de origem (só o Responsável). */
function marketingPayload(): EntryMarketingInput {
  const e = props.entry
  if (!mkt.on) return e?.marketing ? { marketingGroupId: null } : {}
  const link = (v: string) => v || null
  return {
    ...(!e?.marketing || e.marketing.groupId !== mkt.groupId ? { marketingGroupId: mkt.groupId } : {}),
    campaignId: link(mkt.links.campaignId),
    activationId: link(mkt.links.activationId),
    partnerId: link(mkt.links.partnerId),
    cardId: link(mkt.links.cardId),
    noInvoiceNeeded: mkt.noInvoiceNeeded,
  }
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
        // Sem papel na empresa o centro de custo nem aparece: não mexe no que o Responsável pôs.
        ...(role.value ? { costCenter: form.costCenter || null } : {}),
        status: form.status,
        paidAt: form.status === 'PAID' ? form.paidAt : null,
        counterparty: form.counterparty.trim() || null,
        paymentMethod: form.paymentMethod.trim() || null,
        documentNumber: form.documentNumber.trim() || null,
        notes: form.notes.trim() || null,
        ...marketingPayload(),
      }
      if (props.entry) {
        const { companyId: _company, amountCents, date, ...rest } = input
        void _company
        // Valor e data do que veio da Meta seguem a Meta (U13): nem vão no pedido.
        await updateEntry(props.entry.id, fromMeta.value ? rest : { ...rest, amountCents, date })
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
    await afterWrite()
    emit('saved')
    emit('update:modelValue', false)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Não foi possível salvar o lançamento.')
  } finally {
    saving.value = false
  }
}

/** O módulo inteiro e, no lançamento de marketing, a ala do grupo (gasto da campanha, painel). */
async function afterWrite() {
  const groups = new Set([mkt.on ? mkt.groupId : '', entryMkt.value?.groupId ?? ''].filter(Boolean))
  for (const g of groups) void queryClient.invalidateQueries({ queryKey: ['marketing', g] })
  await invalidate()
}

// ── Lixeira ──
// Volta pela Lixeira (spec 09, X3): não pergunta antes; o toast oferece "Desfazer".
const trashing = ref(false)
const showTrash = computed(() => !!props.entry && !fromNote.value && (props.canDelete ?? props.canEdit))
async function trash() {
  const e = props.entry
  if (!e || trashing.value) return
  trashing.value = true
  try {
    await deleteEntry(e.id)
    emit('update:modelValue', false)
    // Some da lista já (linha, total e somas); a busca de volta confirma.
    queryClient.setQueriesData<EntriesPage>({ queryKey: ['finance', 'entries'] }, (old) => (old ? withoutEntries(old, [e.id]) : old))
    void afterWrite()
    undoToast({
      message: 'Lançamento na lixeira',
      description: e.description,
      undo: async () => {
        await restoreEntry(e.id)
        await invalidate()
      },
    })
  } catch (err) {
    toast.error(getApiErrorMessage(err, 'Não foi possível mandar para a lixeira.'))
  } finally {
    trashing.value = false
  }
}

// ── Anexos: os do financeiro e as notas da ala, juntos ──
const alaInvoices = computed(() => entryMkt.value?.invoices ?? [])
const viewer = ref<{ files: ViewerFinanceFile[]; index: number } | null>(null)
function viewerFiles(): ViewerFinanceFile[] {
  const id = props.entry?.id ?? ''
  const ala = alaInvoices.value.map((a) => ({ ...a, alaEntryId: id }))
  const own = uploads.items.value.filter((x) => x.status === 'ready' && x.ref).map((x) => x.ref!)
  return [...ala, ...own]
}
function openFile(key: string) {
  const ready = uploads.items.value.filter((x) => x.status === 'ready' && x.ref)
  const index = ready.findIndex((x) => x.key === key)
  if (index >= 0) viewer.value = { files: viewerFiles(), index: alaInvoices.value.length + index }
}
function openInvoice(index: number) {
  viewer.value = { files: viewerFiles(), index }
}

/** Pago sem nota (o aviso "sem nota" da ala), contando o que está subindo agora. */
const missingInvoice = computed(
  () =>
    mkt.on &&
    form.status === 'PAID' &&
    !mkt.noInvoiceNeeded &&
    alaInvoices.value.length === 0 &&
    !uploads.items.value.some((x) => x.status !== 'error'),
)

/** Tirar a nota da ala apaga o arquivo de vez (pela API da ala): pede confirmação. */
const canRemoveAlaInvoice = computed(() => {
  const g = entryMkt.value ? brandGroups.value.find((x) => x.groupId === entryMkt.value!.groupId) : null
  return props.canEdit && !!g?.canEdit
})
const confirmRemove = ref<{ id: string; name: string } | null>(null)
const removing = ref(false)
async function doRemoveInvoice() {
  const e = props.entry
  const target = confirmRemove.value
  if (!e?.marketing || !target) return
  removing.value = true
  try {
    await removeInvoice(e.marketing.groupId, e.id, target.id)
    toast.success('Nota fiscal tirada do lançamento.')
    confirmRemove.value = null
    await afterWrite()
  } catch (err) {
    toast.error(getApiErrorMessage(err, 'Não foi possível tirar a nota.'))
  } finally {
    removing.value = false
  }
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
        <div v-else-if="fromMeta" class="fm-note" role="note" data-testid="entry-meta">
          <Megaphone :size="16" aria-hidden="true" />
          <p>
            Veio dos anúncios da Meta<template v-if="entryMkt?.campaign"> (campanha {{ entryMkt.campaign.name }})</template>. Valor e data
            seguem a Meta: para atualizar, use "Atualizar valor" na campanha.
            <RouterLink
              v-if="entryMkt?.campaign && group"
              class="fm-link"
              :to="{ name: 'marketing-campaigns', query: { campanha: entryMkt.campaign.id } }"
            >Abrir a campanha</RouterLink>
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
                  :disabled="readonly || fromNote || (mkt.on && k === 'INCOME')"
                  :title="mkt.on && k === 'INCOME' ? 'Lançamento do Marketing é sempre saída' : undefined"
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
              <MoneyInput id="fed-amount" v-model="form.amountCents" label="Valor" :disabled="readonly || fromNote || fromMeta" />
            </div>
            <label class="mk-field">
              <span class="mk-label">Data (competência)</span>
              <DateField v-model="form.date" class="mk-input" :disabled="readonly || fromNote || fromMeta" required />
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
              <DateField v-model="form.paidAt" class="mk-input" :disabled="readonly || fromNote" />
            </label>
            <label v-else class="mk-field">
              <span class="mk-label">Vencimento</span>
              <DateField v-model="form.dueDate" class="mk-input" :disabled="readonly || fromNote" />
            </label>

            <div class="mk-field">
              <span class="mk-label">Categoria<template v-if="mkt.on"> do Marketing</template></span>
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
              <span class="mk-label">{{ mkt.on ? 'Nº da nota fiscal' : 'Número do documento' }}</span>
              <input v-model="form.documentNumber" class="mk-input" maxlength="60" :disabled="readonly || fromNote" />
            </label>

            <label class="mk-field fm-span">
              <span class="mk-label">Observação</span>
              <textarea v-model="form.notes" class="mk-textarea" rows="2" maxlength="2000" />
            </label>
          </div>

          <!-- Marketing (livro único, U13): o gasto da ala é lançamento da empresa da marca. -->
          <section v-if="showMarketing" class="fed-mkt" :class="{ 'is-on': mkt.on }" aria-labelledby="fed-mkt-title" data-testid="entry-marketing">
            <header class="fed-mkt__head">
              <Megaphone :size="14" aria-hidden="true" />
              <h3 id="fed-mkt-title">Marketing</h3>
              <span v-if="mkt.on && groupName && !(isNew && groupItems.length > 1)" class="fm-sub">{{ groupName }}</span>
              <span class="fm-spacer" />
              <label v-if="canToggle" class="fm-checkline fed-switch">
                <input v-model="mkt.on" type="checkbox" role="switch" data-testid="entry-marketing-toggle" />
                Lançamento do Marketing
              </label>
            </header>
            <template v-if="mkt.on">
              <div v-if="isNew && groupItems.length > 1" class="mk-field fed-group">
                <span class="mk-label">Grupo da ala</span>
                <AppSelect :model-value="mkt.groupId" :items="groupItems" label="Grupo da ala" density="compact" @update:model-value="mkt.groupId = asText($event)" />
              </div>
              <EntryMarketingFields
                :key="session"
                v-model="mkt.links"
                :company-id="form.companyId"
                :options="optionsData"
                :current="entryMkt"
                :disabled="readonly"
              />
              <label class="fm-checkline">
                <input v-model="mkt.noInvoiceNeeded" type="checkbox" data-testid="entry-no-invoice" />
                Não precisa de nota
              </label>
            </template>
            <p v-else class="fm-sub fed-mkt__hint">
              Ligue para escolher campanha, ativação, parceiro e card. O lançamento passa a usar as categorias do Marketing e
              aparece na ala.
            </p>
          </section>
        </fieldset>

        <div v-if="!fromNote" class="mk-field">
          <div class="fed-files-head">
            <span class="mk-label">Anexos (comprovante, boleto, nota)</span>
            <span v-if="missingInvoice" class="mk-chip" data-tone :style="{ '--mk-tone': 'var(--warn)' }" data-testid="entry-missing-invoice">Sem nota</span>
          </div>
          <ul v-if="alaInvoices.length" class="fed-ala" aria-label="Notas fiscais enviadas pela ala" data-testid="entry-ala-invoices">
            <li v-for="(a, i) in alaInvoices" :key="a.id">
              <FileText :size="16" aria-hidden="true" class="fed-ala__icon" />
              <span class="fed-ala__body">
                <span class="fed-ala__name" :title="a.name">{{ a.name }}</span>
                <span class="fm-sub">Nota da ala · {{ formatBytes(a.size) }}</span>
              </span>
              <button type="button" class="mk-icon-btn" :aria-label="`Abrir ${a.name}`" title="Abrir" @click="openInvoice(i)">
                <Eye :size="15" aria-hidden="true" />
              </button>
              <button
                v-if="canRemoveAlaInvoice"
                type="button"
                class="mk-icon-btn"
                :aria-label="`Tirar ${a.name}`"
                title="Tirar"
                @click="confirmRemove = { id: a.id, name: a.name }"
              >
                <Trash2 :size="15" aria-hidden="true" />
              </button>
            </li>
          </ul>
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
          <p v-if="readonly && !uploads.items.value.length && !alaInvoices.length" class="fm-sub">Sem anexos.</p>
        </div>

        <p v-if="entry?.createdBy" class="fm-sub fed-meta">
          Lançado por {{ entry.createdBy.name }}<template v-if="entry.createdAt"> em {{ dateTimeBr(entry.createdAt) }}</template>.
          <template v-if="entry.status === 'PAID' && entry.paidAt"> {{ entry.kind === 'INCOME' ? 'Recebido' : 'Pago' }} em {{ dayBr(entry.paidAt, true) }}.</template>
        </p>
        <p v-if="error" class="mk-error" role="alert" data-testid="entry-error">{{ error }}</p>
      </div>

      <footer class="fm-dlg-foot">
        <button
          v-if="showTrash"
          type="button"
          class="mk-btn mk-btn--ghost mk-btn--danger fed-trash"
          :disabled="saving || trashing"
          @click="trash"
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
    :model-value="!!confirmRemove"
    title="Tirar a nota fiscal?"
    :message="`${confirmRemove?.name ?? ''} sai do lançamento e é apagada de vez.`"
    confirm-label="Tirar"
    danger
    :loading="removing"
    @update:model-value="(v: boolean) => !v && (confirmRemove = null)"
    @confirm="doRemoveInvoice"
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
  display: flex;
  flex-direction: column;
  gap: 12px;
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

/* Seção Marketing: caixa fina, sem cor de fundo forte; o ícone leva a cor do modo. */
.fed-mkt {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.fed-mkt__head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  min-height: 32px;
}

.fed-mkt__head svg {
  color: var(--tag-orange, var(--text-3));
}

.fed-mkt__head h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
}

.fed-mkt__hint {
  margin: 0;
}

.fed-switch {
  min-height: 28px;
}

.fed-group {
  max-width: 320px;
}

.fed-files-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.fed-ala {
  display: flex;
  flex-direction: column;
  margin: 0 0 8px;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.fed-ala li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 6px 6px 6px 10px;
  border-bottom: 1px solid var(--border);
}

.fed-ala li:last-child {
  border-bottom: 0;
}

.fed-ala__icon {
  flex-shrink: 0;
  color: var(--text-3);
}

.fed-ala__body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.fed-ala__name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .fed {
    max-height: none;
  }

  .fed-trash {
    flex: 0 0 auto !important;
  }

  .fed-switch {
    min-height: 44px;
  }

  .fed-group {
    max-width: none;
  }
}
</style>
