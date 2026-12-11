<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import {
  Banknote,
  Check,
  CircleAlert,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Maximize2,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-vue-next'
import DateField from '@/components/ui/DateField.vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import SaveStatus from '@/components/ui/SaveStatus.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import type { SaveState } from '@/components/ui/save-state'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import {
  approveNote,
  fileUrl,
  payNote,
  rejectNote,
  reopenNote,
  unpayNote,
  updateNoteInternal,
} from '@/service/finance/finance-service'
import type { FinanceFileRef, FiscalNote, FiscalNoteDetail, NoteStatus, TeamNotes } from '@/service/finance/finance-types'
import { formatBytes } from '../../marketing/marketing-labels'
import { financeKeys, useFinanceInvalidate, useNoteDetail } from '../composables/useFinanceQueries'
import { dateTimeBr, dayBr, formatCents, isoToYmd, monthTitle, personName } from '../finance-labels'
import FinanceFileViewer from './FinanceFileViewer.vue'
import LoadError from './LoadError.vue'
import NoteStatusChip from './NoteStatusChip.vue'
import PayDialog from './PayDialog.vue'
import NoteConference from './pix/NoteConference.vue'
import PixPayBlock from './pix/PixPayBlock.vue'
import RejectDialog from './RejectDialog.vue'

/**
 * Detalhe da nota para quem cuida do financeiro (spec central/02, tela 6):
 * arquivo à vista, ações do fluxo (Conferir, Devolver, Marcar paga, Desfazer),
 * observação interna, previsão de pagamento e histórico.
 *
 * `overlay`: tela estreita, o painel cobre a tela (diálogo modal); larga, ele
 * é uma coluna ao lado da tabela (sem cobrir nada).
 *
 * Spec central/04: as conferências automáticas em destaque logo abaixo do
 * valor e, para a nota Conferida, o bloco "Pagar com Pix" (QR, copia e cola
 * e "Marcar como paga" ali mesmo).
 */
const props = defineProps<{ noteId: string; preview?: FiscalNote | null; overlay?: boolean }>()
const emit = defineEmits<{ close: [] }>()

const toast = useToast()
const invalidate = useFinanceInvalidate()
const detail = useNoteDetail(() => props.noteId)
const note = computed<FiscalNote | null>(() => detail.data.value ?? props.preview ?? null)
const log = computed(() => detail.data.value?.log ?? [])
const entry = computed(() => detail.data.value?.entry ?? null)
/** Dados de recebimento em claro (vêm só no detalhe, só para o Responsável). */
const paymentProfile = computed(() => detail.data.value?.paymentProfile)

// ── Ações (otimistas, spec central/09 X2: a tela muda na hora; se a API recusar, volta e explica) ──
const busy = ref<string | null>(null)
const client = useQueryClient()

/** Aplica o novo status no detalhe e nas listas em cache; devolve o "desfazer". */
function patchNote(id: string, patch: Partial<FiscalNote>): () => void {
  const snapshots: [readonly unknown[], unknown][] = []
  const detailKey = financeKeys.note(id)
  const d = client.getQueryData<FiscalNoteDetail>(detailKey)
  if (d) {
    snapshots.push([detailKey, d])
    client.setQueryData(detailKey, { ...d, ...patch })
  }
  for (const [key, data] of client.getQueriesData<TeamNotes>({ queryKey: ['finance', 'notes'] })) {
    if (!data?.items?.some((n) => n.id === id)) continue
    snapshots.push([key, data])
    client.setQueryData(key, { ...data, items: data.items.map((n) => (n.id === id ? { ...n, ...patch } : n)) })
  }
  return () => snapshots.forEach(([key, value]) => client.setQueryData(key, value))
}

async function act(kind: string, fn: () => Promise<void>, ok: string, status: NoteStatus, extra: Partial<FiscalNote> = {}) {
  if (busy.value) return
  busy.value = kind
  const rollback = patchNote(props.noteId, { status, ...extra })
  try {
    await fn()
    toast.success(ok)
    await invalidate()
  } catch (e) {
    rollback()
    toast.error(getApiErrorMessage(e, 'Não foi possível concluir. Tente de novo.'))
  } finally {
    busy.value = null
  }
}
const approve = () =>
  act('approve', () => approveNote(props.noteId), 'Nota conferida.', 'APPROVED', { reviewedAt: new Date().toISOString() })
const reopen = () =>
  act('reopen', () => reopenNote(props.noteId), 'Conferência reaberta: a nota voltou para Enviada.', 'SENT', { reviewedAt: null })
const unpay = () =>
  act('unpay', () => unpayNote(props.noteId), 'Pagamento desfeito: o lançamento saiu do caixa.', 'APPROVED', { paidAt: null })

const rejectOpen = ref(false)
const rejectError = ref('')
async function doReject(reason: string) {
  rejectError.value = ''
  busy.value = 'reject'
  // Motivo confirmado: a tela já mostra Devolvida; se a API recusar, volta e o diálogo reabre com a frase.
  rejectOpen.value = false
  const rollback = patchNote(props.noteId, { status: 'REJECTED', rejectReason: reason })
  try {
    await rejectNote(props.noteId, reason)
    toast.success('Nota devolvida. A pessoa recebe o motivo.')
    await invalidate()
  } catch (e) {
    rollback()
    rejectError.value = getApiErrorMessage(e, 'Não foi possível devolver a nota.')
    rejectOpen.value = true
  } finally {
    busy.value = null
  }
}

const payOpen = ref(false)
const payError = ref('')
async function doPay(paidAt: string) {
  payError.value = ''
  busy.value = 'pay'
  // Pagar pede a data (não volta sem "Desfazer pagamento"); depois de confirmado, a tela já mostra Paga.
  payOpen.value = false
  const rollback = patchNote(props.noteId, { status: 'PAID', paidAt })
  try {
    await payNote(props.noteId, paidAt)
    toast.success(`Nota paga em ${dayBr(paidAt, true)}. O lançamento de saída já está no caixa.`)
    await invalidate()
  } catch (e) {
    rollback()
    payError.value = getApiErrorMessage(e, 'Não foi possível marcar a nota como paga.')
    payOpen.value = true
  } finally {
    busy.value = null
  }
}

// ── Observação interna e previsão (salvam sozinhas) ──
const internal = ref('')
const due = ref('')
const saveState = ref<SaveState>('idle')
const savedAt = ref<number | null>(null)
const saveError = ref('')
watch(
  () => [props.noteId, detail.data.value?.financeNotes, detail.data.value?.dueDate] as const,
  ([, fn, dd]) => {
    if (saveState.value === 'saving') return
    internal.value = fn ?? ''
    due.value = dd ?? ''
  },
  { immediate: true },
)
watch(
  () => props.noteId,
  () => {
    saveState.value = 'idle'
    savedAt.value = null
  },
)
async function saveInternal() {
  const n = detail.data.value
  if (!n) return
  const patch: { financeNotes?: string | null; dueDate?: string | null } = {}
  if ((n.financeNotes ?? '') !== internal.value.trim()) patch.financeNotes = internal.value.trim() || null
  if ((n.dueDate ?? '') !== due.value) patch.dueDate = due.value || null
  if (!Object.keys(patch).length) return
  saveState.value = 'saving'
  try {
    await updateNoteInternal(props.noteId, patch)
    saveState.value = 'saved'
    savedAt.value = Date.now()
    await invalidate()
  } catch (e) {
    saveState.value = 'error'
    saveError.value = getApiErrorMessage(e, 'Não foi possível salvar.')
  }
}

// ── Arquivos ──
const files = computed<FinanceFileRef[]>(() => note.value?.files ?? [])
const current = ref(0)
watch(
  () => props.noteId,
  () => (current.value = 0),
)
const currentFile = computed(() => files.value[current.value] ?? null)
const previewUrl = ref<string | null>(null)
const previewState = ref<'idle' | 'loading' | 'error'>('idle')
const canPreview = (f: FinanceFileRef | null) => !!f && (f.mimeType === 'application/pdf' || f.mimeType.startsWith('image/'))
let previewToken = 0
watch(
  () => [props.overlay, currentFile.value?.id] as const,
  async ([overlay, id]) => {
    const token = ++previewToken
    previewUrl.value = null
    if (overlay || !id || !canPreview(currentFile.value)) return void (previewState.value = 'idle')
    previewState.value = 'loading'
    try {
      const url = await fileUrl(id)
      if (token === previewToken) {
        previewUrl.value = url
        previewState.value = 'idle'
      }
    } catch {
      if (token === previewToken) previewState.value = 'error'
    }
  },
  { immediate: true },
)
const viewerIndex = ref<number | null>(null)

/** Valor combinado da pessoa (só vem para quem cuida do financeiro). */
const deal = computed(() => note.value?.expectedAmountCents ?? null)
const reviewer = computed(() => personName(note.value?.reviewedBy ?? null))
const payer = computed(() => personName(note.value?.paidBy ?? null))
const actorOf = (l: { actor?: { name: string } | null; actorName?: string | null }) => l.actor?.name ?? l.actorName ?? ''

// ── Foco e Esc no modo sobreposto ──
const root = ref<HTMLElement | null>(null)
let lastFocus: HTMLElement | null = null
/** Um diálogo ou o visualizador por cima do painel cuidam do próprio foco e do Esc. */
const layerAbove = () => !!document.querySelector('.dlg-overlay, .viewer-root')
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), object, [tabindex]:not([tabindex="-1"])'
function focusables(): HTMLElement[] {
  const el = root.value
  if (!el) return []
  return [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement)
}
function onKey(event: KeyboardEvent) {
  if (!props.overlay || layerAbove()) return
  if (event.key === 'Escape') return emit('close')
  if (event.key !== 'Tab') return
  // Folha sobreposta: o Tab circula dentro dela (do último volta ao primeiro).
  const list = focusables()
  const el = root.value
  if (!el) return
  if (!list.length) {
    event.preventDefault()
    el.focus()
    return
  }
  const first = list[0]!
  const last = list[list.length - 1]!
  const active = document.activeElement as HTMLElement | null
  if (!active || !el.contains(active)) {
    event.preventDefault()
    ;(event.shiftKey ? last : first).focus()
  } else if (event.shiftKey && (active === first || active === el)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}
/** Foco que escapou da folha (clique fora, leitor de tela) volta para ela. */
function onFocusIn(event: FocusEvent) {
  if (!props.overlay || layerAbove()) return
  const target = event.target as Node | null
  if (root.value && target && !root.value.contains(target)) root.value.focus()
}
onMounted(() => {
  lastFocus = document.activeElement as HTMLElement | null
  document.addEventListener('keydown', onKey)
  document.addEventListener('focusin', onFocusIn)
  void nextTick(() => root.value?.focus())
})
onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKey)
  document.removeEventListener('focusin', onFocusIn)
  if (props.overlay) lastFocus?.focus?.()
})
</script>

<template>
  <Teleport to="body" :disabled="!overlay">
    <section
      ref="root"
      class="ndp"
      :class="{ 'is-overlay': overlay }"
      :role="overlay ? 'dialog' : 'region'"
      :aria-modal="overlay ? 'true' : undefined"
      :aria-label="note ? `Nota de ${note.user.name}` : 'Nota fiscal'"
      tabindex="-1"
      data-testid="note-panel"
    >
      <header class="ndp-head">
        <template v-if="note">
          <PersonAvatar :id="note.user.id" :name="note.user.name" :avatar-url="note.user.avatarUrl ?? null" :size="32" decorative />
          <div class="ndp-head__text">
            <strong>{{ note.user.name }}</strong>
            <span class="fm-sub">{{ note.companyName }} · {{ monthTitle(note.competence) }}</span>
          </div>
        </template>
        <button type="button" class="mk-icon-btn ndp-close" aria-label="Fechar detalhe" title="Fechar" @click="emit('close')">
          <X :size="16" />
        </button>
      </header>

      <div v-if="!note && detail.isLoading.value" class="ndp-body"><Skeleton type="text" :lines="6" /></div>
      <div v-else-if="!note" class="ndp-body">
        <LoadError :error="detail.error.value" fallback="Não foi possível abrir a nota." :busy="detail.isFetching.value" @retry="detail.refetch()" />
      </div>

      <div v-else class="ndp-body">
        <!-- Valor, status e dados -->
        <div class="ndp-amount">
          <span class="mk-num">{{ formatCents(note.amountCents) }}</span>
          <NoteStatusChip :status="note.status" />
        </div>
        <!-- Valor diferente do combinado aparece nas conferências logo abaixo (com a diferença); aqui só o "bateu". -->
        <p v-if="deal !== null && deal === note.amountCents" class="ndp-deal" data-testid="note-deal">
          Combinado: <span class="mk-num">{{ formatCents(deal) }}</span>, igual ao valor da nota
        </p>

        <!-- Conferências automáticas e o que foi lido do arquivo (spec central/04) -->
        <NoteConference
          :checks="note.checks"
          :issuer-doc="note.issuerDoc"
          :taker-doc="note.takerDoc"
          :verification-code="note.verificationCode"
          :reading="note.reading ?? null"
          :company-name="note.companyName"
        />

        <div v-if="note.status === 'REJECTED'" class="fm-note fm-note--err" role="note">
          <CircleAlert :size="16" aria-hidden="true" />
          <p><strong>Devolvida{{ reviewer ? ` por ${reviewer}` : '' }}:</strong> {{ note.rejectReason }}</p>
        </div>

        <!-- Ações do fluxo -->
        <div class="ndp-actions" role="group" aria-label="Ações da nota">
          <template v-if="note.status === 'SENT'">
            <button type="button" class="mk-btn mk-btn--primary" :disabled="!!busy" @click="approve">
              <Check :size="15" aria-hidden="true" /> {{ busy === 'approve' ? 'Conferindo...' : 'Conferir' }}
            </button>
            <button type="button" class="mk-btn" :disabled="!!busy" @click="rejectOpen = true">
              <CircleAlert :size="15" aria-hidden="true" /> Devolver
            </button>
          </template>
          <template v-else-if="note.status === 'APPROVED'">
            <button type="button" class="mk-btn" :disabled="!!busy" @click="payOpen = true">
              <Banknote :size="15" aria-hidden="true" /> Marcar paga
            </button>
            <button type="button" class="mk-btn" :disabled="!!busy" @click="reopen">
              <RotateCcw :size="15" aria-hidden="true" /> {{ busy === 'reopen' ? 'Reabrindo...' : 'Reabrir conferência' }}
            </button>
            <button type="button" class="mk-btn mk-btn--ghost" :disabled="!!busy" @click="rejectOpen = true">
              <CircleAlert :size="15" aria-hidden="true" /> Devolver
            </button>
          </template>
          <template v-else-if="note.status === 'PAID'">
            <button type="button" class="mk-btn" :disabled="!!busy" @click="unpay">
              <Undo2 :size="15" aria-hidden="true" /> {{ busy === 'unpay' ? 'Desfazendo...' : 'Desfazer pagamento' }}
            </button>
          </template>
          <p v-else class="fm-sub ndp-wait">Esperando {{ note.user.name.split(' ')[0] }} corrigir e reenviar.</p>
        </div>

        <!-- Pagar com Pix: só a nota Conferida (o Pix leva o valor da nota) -->
        <PixPayBlock
          v-if="note.status === 'APPROVED' && detail.data.value"
          :note-id="note.id"
          :person-name="note.user.name"
          :amount-cents="note.amountCents"
          :payment="paymentProfile"
          :busy="!!busy"
          :hold="busy === 'approve'"
          @pay="payOpen = true"
        />

        <dl class="ndp-facts">
          <div><dt>Número</dt><dd>{{ note.number || '-' }}</dd></div>
          <div><dt>Emissão</dt><dd>{{ note.issueDate ? dayBr(note.issueDate, true) : '-' }}</dd></div>
          <div><dt>Enviada</dt><dd>{{ dateTimeBr(note.createdAt) }}</dd></div>
          <div v-if="note.reviewedAt && note.status !== 'REJECTED'"><dt>Conferida</dt><dd>{{ dateTimeBr(note.reviewedAt) }}{{ reviewer ? ` por ${reviewer}` : '' }}</dd></div>
          <div v-if="note.paidAt"><dt>Paga</dt><dd>{{ dayBr(isoToYmd(note.paidAt), true) }}{{ payer ? ` por ${payer}` : '' }}</dd></div>
          <div v-if="note.description" class="ndp-facts__wide"><dt>Descrição</dt><dd>{{ note.description }}</dd></div>
          <div v-if="note.notes" class="ndp-facts__wide"><dt>Observação de quem enviou</dt><dd class="ndp-pre">{{ note.notes }}</dd></div>
        </dl>

        <!-- Lançamento do pagamento -->
        <div v-if="note.status === 'PAID'" class="fm-note" data-testid="note-entry">
          <Banknote :size="16" aria-hidden="true" />
          <p>
            <template v-if="entry">
              Saída de {{ formatCents(entry.amountCents) }} em {{ dayBr(entry.date, true) }} ({{ entry.category }}) nos lançamentos.
            </template>
            <template v-else>O pagamento entrou como saída nos lançamentos.</template>
            <RouterLink
              class="fm-link"
              :to="{ name: 'finance-entries', query: { mes: (entry?.date ?? isoToYmd(note.paidAt)).slice(0, 7), q: note.number || note.user.name, empresas: note.companyId } }"
            >
              Ver lançamento
            </RouterLink>
          </p>
        </div>

        <!-- Arquivos -->
        <section class="ndp-section" aria-label="Arquivos">
          <h3 class="fm-section-title">Arquivos</h3>
          <p v-if="!files.length" class="fm-sub">Sem arquivo.</p>
          <ul v-else class="ndp-files">
            <li v-for="(f, i) in files" :key="f.id">
              <button
                type="button"
                class="ndp-file"
                :class="{ 'is-current': !overlay && i === current }"
                :aria-pressed="!overlay ? i === current : undefined"
                @click="overlay ? (viewerIndex = i) : (current = i)"
              >
                <component :is="f.mimeType.startsWith('image/') ? ImageIcon : FileText" :size="14" aria-hidden="true" />
                <span class="ndp-file__name">{{ f.name }}</span>
                <span class="fm-sub">{{ formatBytes(f.size) }}</span>
              </button>
            </li>
          </ul>
          <div v-if="!overlay && currentFile" class="ndp-preview" data-testid="note-preview">
            <div class="ndp-preview__bar">
              <span class="fm-sub">{{ currentFile.name }}</span>
              <button type="button" class="mk-btn mk-btn--ghost" @click="viewerIndex = current">
                <Maximize2 :size="14" aria-hidden="true" /> Tela cheia
              </button>
            </div>
            <div v-if="!canPreview(currentFile)" class="ndp-preview__empty fm-sub">
              Sem prévia para este tipo. Abra em tela cheia para baixar.
            </div>
            <Skeleton v-else-if="previewState === 'loading'" type="block" height="360px" />
            <div v-else-if="previewState === 'error'" class="ndp-preview__empty fm-sub">Não foi possível carregar a prévia.</div>
            <img v-else-if="previewUrl && currentFile.mimeType.startsWith('image/')" :src="previewUrl" :alt="currentFile.name" class="ndp-preview__img" />
            <object v-else-if="previewUrl" :data="previewUrl" type="application/pdf" class="ndp-preview__pdf" :aria-label="currentFile.name">
              <a :href="previewUrl" target="_blank" rel="noopener" class="fm-link">
                <ExternalLink :size="13" aria-hidden="true" /> Abrir o PDF
              </a>
            </object>
          </div>
        </section>

        <!-- Interno do financeiro -->
        <section class="ndp-section" aria-label="Interno do financeiro">
          <div class="ndp-section__head">
            <h3 class="fm-section-title">Interno do financeiro</h3>
            <SaveStatus v-if="saveState !== 'idle'" :state="saveState" :saved-at="savedAt" :message="saveError" compact @retry="saveInternal" />
          </div>
          <label class="mk-field">
            <span class="mk-label">Previsão de pagamento</span>
            <DateField v-model="due" class="mk-input ndp-date" @change="saveInternal" />
          </label>
          <label class="mk-field">
            <span class="mk-label">Observação interna (a pessoa não vê)</span>
            <textarea v-model="internal" class="mk-textarea" rows="3" maxlength="2000" @blur="saveInternal" />
          </label>
        </section>

        <!-- Histórico -->
        <section class="ndp-section" aria-label="Histórico">
          <h3 class="fm-section-title">Histórico</h3>
          <Skeleton v-if="detail.isLoading.value" type="text" :lines="3" />
          <p v-else-if="!log.length" class="fm-sub">Sem registros.</p>
          <ol v-else class="ndp-log">
            <li v-for="l in log" :key="l.id">
              <span class="ndp-log__text">{{ l.summary }}</span>
              <span class="fm-sub">{{ dateTimeBr(l.createdAt) }}<template v-if="actorOf(l)"> · {{ actorOf(l) }}</template></span>
            </li>
          </ol>
        </section>
      </div>
    </section>
    <div v-if="overlay" class="ndp-scrim" aria-hidden="true" @click="emit('close')" />
  </Teleport>

  <RejectDialog v-model="rejectOpen" :who="note?.user.name ?? 'A pessoa'" :loading="busy === 'reject'" :error="rejectError" @confirm="doReject" />
  <PayDialog
    v-model="payOpen"
    title="Marcar a nota como paga"
    :message="note ? `${formatCents(note.amountCents)} para ${note.user.name}. O pagamento entra como saída nos lançamentos.` : ''"
    :loading="busy === 'pay'"
    :error="payError"
    @confirm="doPay"
  />
  <FinanceFileViewer v-if="viewerIndex !== null && files.length" :files="files" :index="viewerIndex" @close="viewerIndex = null" />
</template>

<style scoped>
.ndp {
  position: sticky;
  top: 12px;
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-height: calc(100vh - 120px);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  outline: none;
}

.ndp.is-overlay {
  position: fixed;
  inset: 0 0 0 auto;
  z-index: 4500;
  width: min(560px, 100vw);
  max-height: none;
  border-width: 0 0 0 1px;
  border-radius: 0;
  box-shadow: var(--shadow-overlay);
}

.ndp-scrim {
  position: fixed;
  inset: 0;
  z-index: 4499;
  background: var(--scrim);
}

.ndp-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--border);
}

.ndp-head__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.ndp-head__text strong {
  overflow: hidden;
  font-size: 14px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ndp-close {
  margin-left: auto;
}

.ndp-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  padding: 12px;
  overflow-y: auto;
}

.ndp-amount {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.ndp-amount .mk-num {
  font-size: 22px;
  font-weight: 700;
}

.ndp-deal {
  margin: -8px 0 0;
  color: var(--text-3);
  font-size: 12.5px;
}


.ndp-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ndp-wait {
  margin: 0;
}

.ndp-facts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px 12px;
  margin: 0;
}

.ndp-facts > div {
  min-width: 0;
}

.ndp-facts__wide {
  grid-column: 1 / -1;
}

.ndp-facts dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.ndp-facts dd {
  margin: 0;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}

.ndp-pre {
  white-space: pre-wrap;
}

.ndp-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ndp-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ndp-files {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ndp-file {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 36px;
  padding: 6px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.ndp-file.is-current {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.ndp-file:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.ndp-file__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ndp-preview {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ndp-preview__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.ndp-preview__bar .fm-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ndp-preview__pdf,
.ndp-preview__img {
  display: block;
  width: 100%;
  height: 420px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  object-fit: contain;
}

.ndp-preview__empty {
  display: grid;
  place-items: center;
  min-height: 120px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
}

.ndp-date {
  max-width: 200px;
}

.ndp-log {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0 0 0 12px;
  border-left: 1px solid var(--border);
  list-style: none;
}

.ndp-log li {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.ndp-log__text {
  font-size: 13px;
}

@media (max-width: 640px) {
  .ndp.is-overlay {
    width: 100vw;
    border-left: 0;
  }

  .ndp-head {
    padding-top: calc(10px + env(safe-area-inset-top, 0px));
  }

  .ndp-body {
    padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  }

  .ndp-actions .mk-btn {
    flex: 1 1 auto;
  }

  .ndp-file {
    min-height: 44px;
  }

  .ndp-date {
    max-width: none;
  }
}
</style>
