<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CircleAlert, Info, Send, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { createMyNote, myNoteUploadTicket, updateMyNote } from '@/service/finance/finance-service'
import type { FinanceFileRef, FinanceMeNoteCompany, FiscalNote } from '@/service/finance/finance-types'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import { asText, selectItems } from '../../marketing/select-items'
import { useFileUploads } from '../composables/useFileUploads'
import { useFinanceInvalidate, useMyNotes } from '../composables/useFinanceQueries'
import { formatCents, isYm, monthLabel, previousYm } from '../finance-labels'
import FileDrop from './FileDrop.vue'
import FinanceFileViewer from './FinanceFileViewer.vue'

/**
 * Enviar, editar ou corrigir e reenviar a própria nota fiscal (spec central/02,
 * tela 9). Os arquivos sobem assim que entram (upload direto assinado) e o
 * formulário nunca se perde num erro de arquivo ou da API.
 */
const props = defineProps<{
  modelValue: boolean
  companies: FinanceMeNoteCompany[]
  /** Nota existente (editar; devolvida = "Corrigir e reenviar"). */
  note: FiscalNote | null
  presetCompanyId?: string | null
  presetCompetence?: string | null
}>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean]; saved: [note: FiscalNote] }>()
const toast = useToast()
const invalidate = useFinanceInvalidate()

const form = reactive({
  companyId: '',
  competence: previousYm(),
  amountCents: null as number | null,
  number: '',
  issueDate: '',
  description: '',
  notes: '',
})
const error = ref('')
const saving = ref(false)
const isEdit = computed(() => !!props.note)
const isFix = computed(() => props.note?.status === 'REJECTED')
const title = computed(() => (isFix.value ? 'Corrigir e reenviar' : isEdit.value ? 'Editar nota fiscal' : 'Enviar nota fiscal'))

const uploads = useFileUploads({
  ticket: () => (form.companyId ? (meta) => myNoteUploadTicket(form.companyId, meta) : null),
})

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const n = props.note
    form.companyId = n?.companyId ?? props.presetCompanyId ?? (props.companies.length === 1 ? props.companies[0]!.companyId : '')
    form.competence = n?.competence ?? props.presetCompetence ?? previousYm()
    form.amountCents = n?.amountCents ?? null
    form.number = n?.number ?? ''
    form.issueDate = n?.issueDate ?? ''
    form.description = n?.description ?? ''
    form.notes = n?.notes ?? ''
    error.value = ''
    uploads.setExisting(n?.files ?? [])
  },
  { immediate: true },
)

// Outra empresa: os arquivos já enviados eram dela; sobem de novo para a nova.
watch(
  () => form.companyId,
  (now, before) => {
    if (props.modelValue && before && now !== before) uploads.restart()
  },
)

const companyItems = computed(() => selectItems(props.companies, (c) => c.companyId, (c) => c.name))
const company = computed(() => props.companies.find((c) => c.companyId === form.companyId) ?? null)

// Competência repetida: a pessoa pode mandar duas, mas é avisada antes.
const competenceYear = computed(() => (isYm(form.competence) ? Number(form.competence.slice(0, 4)) : 0))
const sameYear = useMyNotes(competenceYear, () => props.modelValue && competenceYear.value > 0)
const duplicate = computed(() =>
  (sameYear.data.value?.items ?? []).find(
    (n) => n.companyId === form.companyId && n.competence === form.competence && n.id !== props.note?.id,
  ) ?? null,
)

const submitLabel = computed(() => {
  if (saving.value) return isEdit.value ? 'Salvando...' : 'Enviando...'
  if (isFix.value) return 'Reenviar'
  if (isEdit.value) return 'Salvar'
  return duplicate.value ? 'Enviar outra nota' : 'Enviar nota'
})

function close() {
  if (!saving.value) emit('update:modelValue', false)
}

function validate(): string | null {
  if (!form.companyId) return 'Escolha a empresa que vai receber a nota.'
  if (!isYm(form.competence)) return 'Informe o mês do serviço (competência).'
  if (!form.amountCents || form.amountCents <= 0) return 'Informe o valor da nota.'
  if (uploads.busy.value) return 'Espere os arquivos terminarem de subir.'
  if (uploads.failed.value.length) return 'Um arquivo não subiu: tente de novo ou remova antes de enviar.'
  if (uploads.keptCount.value < 1) return 'Anexe o arquivo da nota (PDF, XML ou foto).'
  return null
}

async function save() {
  error.value = validate() ?? ''
  if (error.value) return
  saving.value = true
  const fields = {
    competence: form.competence,
    amountCents: form.amountCents!,
    number: form.number.trim() || null,
    issueDate: form.issueDate || null,
    description: form.description.trim() || null,
    notes: form.notes.trim() || null,
  }
  try {
    let saved: FiscalNote
    if (props.note) {
      saved = await updateMyNote(props.note.id, {
        ...fields,
        fileIds: uploads.newIds.value.length ? uploads.newIds.value : undefined,
        removeFileIds: uploads.removedExisting.value.length ? uploads.removedExisting.value : undefined,
      })
      toast.success(isFix.value ? 'Nota reenviada para o financeiro.' : 'Nota atualizada.')
    } else {
      saved = await createMyNote({ companyId: form.companyId, ...fields, fileIds: uploads.newIds.value })
      toast.success(
        company.value && !company.value.hasManager
          ? 'Nota guardada. Chega a quem cuidar do financeiro da empresa.'
          : 'Nota enviada para o financeiro.',
      )
    }
    await invalidate()
    emit('saved', saved)
    emit('update:modelValue', false)
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Não foi possível enviar a nota. Tente de novo.')
  } finally {
    saving.value = false
  }
}

// ── Ver o arquivo ──
const viewer = ref<{ files: FinanceFileRef[]; index: number } | null>(null)
function openFile(key: string) {
  const ready = uploads.items.value.filter((x) => x.status === 'ready' && x.ref)
  const index = ready.findIndex((x) => x.key === key)
  if (index >= 0) viewer.value = { files: ready.map((x) => x.ref!), index }
}
</script>

<template>
  <AppDialog :model-value="modelValue" :label="title" size="lg" :loading="saving" persistent @update:model-value="close">
    <form class="fm-sheet fnd" novalidate data-testid="note-dialog" @submit.prevent="save">
      <header class="fm-dlg-head">
        <Send :size="18" aria-hidden="true" />
        <h2>{{ title }}</h2>
        <button type="button" class="mk-icon-btn" aria-label="Fechar" :disabled="saving" @click="close"><X :size="16" /></button>
      </header>

      <div class="fm-dlg-body">
        <div v-if="isFix && note?.rejectReason" class="fm-note fm-note--err" role="note">
          <CircleAlert :size="16" aria-hidden="true" />
          <p><strong>Motivo da devolução:</strong> {{ note.rejectReason }}</p>
        </div>

        <div class="fm-grid2">
          <div class="mk-field fm-span">
            <span class="mk-label">Empresa</span>
            <AppSelect
              v-if="companies.length > 1 && !isEdit"
              :model-value="form.companyId"
              :items="companyItems"
              label="Empresa"
              placeholder="Escolha a empresa"
              density="compact"
              @update:model-value="form.companyId = asText($event)"
            />
            <span v-else class="fnd-fixed">{{ company?.name ?? note?.companyName }}</span>
          </div>

          <div v-if="company && !company.hasManager" class="fm-note fm-note--warn fm-span" role="note" data-testid="no-manager">
            <Info :size="16" aria-hidden="true" />
            <p>
              A {{ company.name }} ainda não tem ninguém no financeiro. Sua nota fica guardada e chega a quem cuidar do
              financeiro.
            </p>
          </div>

          <label class="mk-field">
            <span class="mk-label">Mês do serviço (competência)</span>
            <input v-model="form.competence" type="month" class="mk-input" required />
          </label>
          <div class="mk-field">
            <label class="mk-label" for="fnd-amount">Valor da nota</label>
            <MoneyInput id="fnd-amount" v-model="form.amountCents" label="Valor da nota" />
          </div>

          <div v-if="duplicate" class="fm-note fm-note--warn fm-span" role="status" data-testid="duplicate-warning">
            <Info :size="16" aria-hidden="true" />
            <p>
              Você já enviou uma nota de {{ monthLabel(form.competence) }} para a {{ duplicate.companyName }}
              ({{ formatCents(duplicate.amountCents) }}). Se é outro serviço, pode enviar; se é a mesma, corrija a que já
              está lá.
            </p>
          </div>

          <label class="mk-field">
            <span class="mk-label">Número da nota (opcional)</span>
            <input v-model="form.number" class="mk-input" maxlength="60" inputmode="numeric" autocomplete="off" />
          </label>
          <label class="mk-field">
            <span class="mk-label">Data de emissão (opcional)</span>
            <input v-model="form.issueDate" type="date" class="mk-input" />
          </label>
          <label class="mk-field fm-span">
            <span class="mk-label">Descrição (opcional)</span>
            <input v-model="form.description" class="mk-input" maxlength="200" placeholder="Ex.: Desenvolvimento do app, novembro" />
          </label>

          <div class="mk-field fm-span">
            <span class="mk-label">Arquivos da nota</span>
            <FileDrop
              :items="uploads.items.value"
              :max="uploads.max"
              :notice="uploads.notice.value"
              :disabled="saving || !form.companyId"
              :hint="form.companyId ? 'PDF, XML, JPG ou PNG, até 10 MB cada (até 5).' : 'Escolha a empresa antes de anexar.'"
              label="Arquivos da nota"
              @add="uploads.add"
              @remove="uploads.remove"
              @retry="uploads.retry"
              @open="openFile"
            />
          </div>

          <label class="mk-field fm-span">
            <span class="mk-label">Observação para o financeiro (opcional)</span>
            <textarea v-model="form.notes" class="mk-textarea" maxlength="2000" rows="2" />
          </label>
        </div>

        <p v-if="error" class="mk-error" role="alert" data-testid="note-error">{{ error }}</p>
      </div>

      <footer class="fm-dlg-foot">
        <button type="button" class="mk-btn mk-btn--ghost" :disabled="saving" @click="close">Cancelar</button>
        <button type="submit" class="mk-btn mk-btn--primary" :disabled="saving">{{ submitLabel }}</button>
      </footer>
    </form>
  </AppDialog>

  <FinanceFileViewer v-if="viewer" :files="viewer.files" :index="viewer.index" @close="viewer = null" />
</template>

<style scoped>
.fnd {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: calc(100vh - 40px);
}

.fnd-fixed {
  display: flex;
  align-items: center;
  min-height: 34px;
  font-size: 14px;
  font-weight: 600;
}

@media (max-width: 640px) {
  .fnd {
    max-height: none;
  }
}
</style>
