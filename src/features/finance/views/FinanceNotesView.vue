<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useMediaQuery } from '@vueuse/core'
import { Banknote, CalendarRange, Check, FileArchive, Paperclip, Receipt, Search, X } from 'lucide-vue-next'
import EmptyState from '@/components/ui/EmptyState.vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { useToast } from '@/composables/useToast'
import { isRefreshingList, useDelayedFlag } from '@/composables/ux'
import { getApiErrorMessage } from '@/service/api'
import { blobErrorMessage, bulkNotes, downloadNotesXlsx, downloadNotesZip } from '@/service/finance/finance-service'
import type { BulkResult, FiscalNote, NoteStatus } from '@/service/finance/finance-types'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import LoadError from '../components/LoadError.vue'
import NoteDetailPanel from '../components/NoteDetailPanel.vue'
import NoteStatusChip from '../components/NoteStatusChip.vue'
import PayDialog from '../components/PayDialog.vue'
import NoteSignals from '../components/pix/NoteSignals.vue'
import PeriodNav from '../components/PeriodNav.vue'
import XlsxExportButton, { type XlsxExportOption } from '../components/XlsxExportButton.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useFinanceInvalidate, useNoteDetail, useTeamNotes } from '../composables/useFinanceQueries'
import { useCompanyScope, useCompetenceParam, useQueryPatch } from '../composables/useFinanceScope'
import { noteStatusFrom } from '../entries-filter'
import { dateTimeBr, daysFromToday, dayBr, formatCents, monthLabel, monthTitle, plural, previousYm, relativeDay } from '../finance-labels'
import { noExpectedText, pendingNoteText, sendersSummary, teamCompanyOf } from '../notes-senders'

/**
 * Notas fiscais da equipe (`/financeiro/notas`, só quem cuida do financeiro;
 * spec central/02, tela 6): competência com setas, esperadas x recebidas com
 * quem falta em destaque, tabela, painel de detalhe e ações em lote.
 * URL: `?competencia=`, `?status=`, `?empresas=`, `?nota=<id>` (painel aberto).
 */
const route = useRoute()
const patch = useQueryPatch()
const toast = useToast()
/** Abaixo de 900 px (celular e tablet) a tabela vira lista de cartões: a coluna do valor nunca some na rolagem. */
const compact = useCompactViewport()
const wide = useMediaQuery('(min-width: 1180px)')
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()

const managerCompanies = computed(() => fin.me.value.companies.filter((c) => c.role === 'MANAGER'))
const scope = useCompanyScope(managerCompanies)
const { month: competence, isDefault, shift, setMonth } = useCompetenceParam()

const STATUS: { value: NoteStatus | ''; label: string }[] = [
  { value: '', label: 'Todas' },
  { value: 'SENT', label: 'Para conferir' },
  { value: 'APPROVED', label: 'Conferidas' },
  { value: 'PAID', label: 'Pagas' },
  { value: 'REJECTED', label: 'Devolvidas' },
]
// Mesma leitura do pré-carregamento da rota (finance-prefetch.ts).
const status = computed<NoteStatus | null>(() => noteStatusFrom(route.query))

const list = useTeamNotes(scope.companyIds, competence, status, () => fin.access.value.manager)
/** Trocar status, competência ou empresa mantém a lista anterior; só o fio discreto no topo. */
const refreshing = useDelayedFlag(isRefreshingList(list), { delay: 150, minDuration: 300 })
const items = computed(() => list.data.value?.items ?? [])
const expected = computed(() => list.data.value?.expected ?? [])

// ── Quadro de esperadas ──
const counts = computed(() => {
  const e = expected.value
  return {
    expected: e.length,
    received: e.filter((x) => x.status !== 'MISSING').length,
    approved: e.filter((x) => x.status === 'APPROVED' || x.status === 'PAID').length,
    paid: e.filter((x) => x.status === 'PAID').length,
  }
})
const missing = computed(() =>
  expected.value.filter((x) => x.status === 'MISSING').sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name)),
)

/**
 * Quem está marcado como "envia nota" (spec central/15, C6): as esperadas só
 * levam quem aceitou e já está na cobrança; o quadro conta também quem espera
 * o aceite e quem só começa depois, e leva à Equipe.
 */
const senders = computed(() => sendersSummary(list.data.value?.senders ?? [], competence.value))
const pendingLine = computed(() => pendingNoteText(senders.value))
const teamLink = computed(() => {
  const id = teamCompanyOf(senders.value) ?? (scope.companyIds.value.length === 1 ? scope.companyIds.value[0] : null)
  return { name: 'finance-settings', query: id ? { empresa: id } : {} }
})

// ── Seleção e lote ──
const selected = ref<Set<string>>(new Set())
watch([competence, status, () => scope.companyIds.value.join(',')], () => (selected.value = new Set()))
watch(items, (now) => {
  const ids = new Set(now.map((n) => n.id))
  const kept = [...selected.value].filter((id) => ids.has(id))
  if (kept.length !== selected.value.size) selected.value = new Set(kept)
})
const allChecked = computed(() => items.value.length > 0 && items.value.every((n) => selected.value.has(n.id)))
const someChecked = computed(() => selected.value.size > 0 && !allChecked.value)
function toggleAll() {
  selected.value = allChecked.value ? new Set() : new Set(items.value.map((n) => n.id))
}
function toggle(id: string) {
  const next = new Set(selected.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  selected.value = next
}
const selectedNotes = computed(() => items.value.filter((n) => selected.value.has(n.id)))
const canApproveSel = computed(() => selectedNotes.value.some((n) => n.status === 'SENT'))
const canPaySel = computed(() => selectedNotes.value.some((n) => n.status === 'APPROVED'))

const bulkBusy = ref<string | null>(null)
function bulkMessage(r: BulkResult, verb: string) {
  const skipped = Array.isArray(r.skipped) ? r.skipped.length : r.skipped
  return skipped ? `${plural(r.done, `nota ${verb}`, `notas ${verb}s`)}; ${plural(skipped, 'ficou de fora', 'ficaram de fora')} (status não permite).` : `${plural(r.done, `nota ${verb}`, `notas ${verb}s`)}.`
}
async function bulkApprove() {
  if (bulkBusy.value) return
  bulkBusy.value = 'approve'
  try {
    const r = await bulkNotes([...selected.value], 'approve')
    toast.success(bulkMessage(r, 'conferida'))
    selected.value = new Set()
    await invalidate()
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível conferir as notas.'))
  } finally {
    bulkBusy.value = null
  }
}
const payOpen = ref(false)
const payError = ref('')
async function bulkPay(paidAt: string) {
  payError.value = ''
  bulkBusy.value = 'pay'
  try {
    const r = await bulkNotes([...selected.value], 'pay', paidAt)
    toast.success(bulkMessage(r, 'paga'))
    payOpen.value = false
    selected.value = new Set()
    await invalidate()
  } catch (e) {
    payError.value = getApiErrorMessage(e, 'Não foi possível marcar as notas como pagas.')
  } finally {
    bulkBusy.value = null
  }
}
async function downloadZip() {
  if (bulkBusy.value) return
  const ids = selected.value.size ? [...selected.value] : items.value.map((n) => n.id)
  if (!ids.length) return
  if (ids.length > 100) return void toast.error('O zip leva até 100 notas por vez. Selecione menos.')
  bulkBusy.value = 'zip'
  try {
    const name = await downloadNotesZip(ids, `Notas fiscais ${competence.value}.zip`)
    toast.success(`${name} baixado.`)
  } catch (e) {
    toast.error(await blobErrorMessage(e, 'Não foi possível gerar o zip.'))
  } finally {
    bulkBusy.value = null
  }
}

// ── Excel: a competência da tela (o clique direto) ou todos os meses (spec central/17, D4) ──
const exportingXlsx = ref<'competence' | 'all' | null>(null)
const xlsxOptions = computed<XlsxExportOption[]>(() => [
  {
    key: 'competence',
    label: 'Esta competência',
    hint: `${monthTitle(competence.value)}: quem mandou, quanto e a situação`,
    testid: 'notes-export-competence',
  },
  {
    key: 'all',
    label: 'Todos os meses',
    hint: 'Pessoa x competência com valor, situação e o que falta, mais a lista',
    icon: CalendarRange,
    testid: 'notes-export-all',
  },
])
async function exportXlsx(kind: string) {
  if (exportingXlsx.value) return
  const which = kind === 'all' ? 'all' : 'competence'
  exportingXlsx.value = which
  try {
    const range = which === 'all' ? {} : { from: competence.value, to: competence.value }
    const name = await downloadNotesXlsx(scope.companyIds.value, range)
    toast.success(`${name} baixado.`)
  } catch (e) {
    toast.error(await blobErrorMessage(e, 'Não foi possível gerar a planilha das notas.'))
  } finally {
    exportingXlsx.value = null
  }
}

// ── Painel de detalhe (?nota=) ──
const openId = computed(() => (typeof route.query.nota === 'string' ? route.query.nota : null))
const openPreview = computed(() => items.value.find((n) => n.id === openId.value) ?? null)
/** Link do aviso (`?nota=`) de outra competência: a lista vai para a competência da nota. */
const openDetail = useNoteDetail(openId)
watch(
  () => openDetail.data.value?.competence,
  (c) => {
    if (c && c !== competence.value && typeof route.query.competencia !== 'string') setMonth(c)
  },
)
function openNote(n: FiscalNote) {
  void patch({ nota: n.id })
}
function closeNote() {
  void patch({ nota: null })
}

const pendingCount = (n: FiscalNote) => n.files.length
const sentLate = (n: FiscalNote) => n.dueDate && n.status !== 'PAID' && daysFromToday(n.dueDate) < 0
</script>

<template>
  <FinancePage title="Notas fiscais" need="manager">
    <template #actions>
      <XlsxExportButton
        :options="xlsxOptions"
        :busy="exportingXlsx"
        :disabled="!scope.companyIds.value.length"
        title="Notas da competência em Excel"
        main-testid="notes-export"
        menu-testid="notes-export-menu"
        @pick="exportXlsx"
      />
    </template>
    <template #filters>
      <CompanyChips :companies="managerCompanies" :selected="scope.selected.value" @all="scope.setAll" @toggle="scope.toggle" />
      <PeriodNav
        :label="monthTitle(competence)"
        prev-label="Competência anterior"
        next-label="Próxima competência"
        :current="isDefault"
        current-text="Mês passado"
        group-label="Competência"
        @prev="shift(-1)"
        @next="shift(1)"
        @today="setMonth(previousYm())"
      />
    </template>

    <div class="fnv" :class="{ 'has-panel': openId && wide }">
      <div class="fnv-main">
        <!-- Esperadas x recebidas -->
        <section class="mk-panel fnv-expected" aria-labelledby="fnv-exp-title" data-testid="expected-board">
          <header class="mk-panel__head">
            <h2 id="fnv-exp-title" class="fm-section-title">Notas de {{ monthLabel(competence) }}</h2>
          </header>
          <div class="mk-panel__body">
            <Skeleton v-if="list.isLoading.value" type="row" />
            <template v-else-if="list.data.value">
              <dl class="fnv-counts">
                <div><dt>Esperadas</dt><dd class="mk-num">{{ counts.expected }}</dd></div>
                <div><dt>Recebidas</dt><dd class="mk-num">{{ counts.received }}</dd></div>
                <div><dt>Conferidas</dt><dd class="mk-num">{{ counts.approved }}</dd></div>
                <div><dt>Pagas</dt><dd class="mk-num">{{ counts.paid }}</dd></div>
              </dl>
              <div v-if="missing.length" class="fnv-missing" data-testid="missing">
                <span class="fnv-missing__label">Falta enviar</span>
                <ul>
                  <li v-for="m in missing" :key="`${m.userId}-${m.companyId}`" :class="{ 'is-late': daysFromToday(m.dueDate) < 0 }">
                    <PersonAvatar :id="m.userId" :name="m.name" :avatar-url="m.avatarUrl ?? null" :size="22" decorative />
                    <span class="fnv-missing__name">{{ m.name }}</span>
                    <span class="fm-sub">
                      {{ scope.multi.value ? `${m.companyName} · ` : '' }}até {{ dayBr(m.dueDate) }}
                      <span v-if="daysFromToday(m.dueDate) < 0" class="fm-late">({{ relativeDay(m.dueDate) }})</span>
                    </span>
                  </li>
                </ul>
              </div>
              <p v-else-if="counts.expected" class="fm-sub fnv-allin">Todo mundo que envia nota já mandou a de {{ monthLabel(competence) }}.</p>
              <p v-else class="fm-sub fnv-allin" data-testid="senders-state" :data-marked="senders.marked" :data-pending="senders.pending.length">
                {{ noExpectedText(senders, competence) }}
                <RouterLink class="fm-link" :to="teamLink">{{ senders.marked ? 'Ver na Equipe' : 'Marcar na Equipe' }}</RouterLink>
              </p>
              <p v-if="counts.expected && pendingLine" class="fm-sub fnv-allin" data-testid="senders-pending">
                {{ pendingLine }}
                <RouterLink class="fm-link" :to="teamLink">Ver na Equipe</RouterLink>
              </p>
            </template>
          </div>
        </section>

        <!-- Status -->
        <div class="fnv-toolbar">
          <div class="fm-seg" role="group" aria-label="Filtrar por status">
            <button
              v-for="s in STATUS"
              :key="s.value || 'all'"
              type="button"
              :aria-pressed="(status ?? '') === s.value"
              @click="patch({ status: s.value || null, nota: null })"
            >
              {{ s.label }}
            </button>
          </div>
          <span class="fm-spacer" />
          <button type="button" class="mk-btn" :disabled="!items.length || bulkBusy === 'zip'" @click="downloadZip">
            <FileArchive :size="15" aria-hidden="true" />
            {{ bulkBusy === 'zip' ? 'Gerando...' : selected.size ? `Baixar ${selected.size} (.zip)` : 'Baixar todas (.zip)' }}
          </button>
        </div>

        <!-- Lote -->
        <div v-if="selected.size" class="fm-bulk" role="region" aria-label="Ações em lote" data-testid="notes-bulk">
          <strong>{{ plural(selected.size, 'nota selecionada', 'notas selecionadas') }}</strong>
          <button type="button" class="mk-btn" :disabled="!canApproveSel || !!bulkBusy" @click="bulkApprove">
            <Check :size="14" aria-hidden="true" /> {{ bulkBusy === 'approve' ? 'Conferindo...' : 'Conferir' }}
          </button>
          <button type="button" class="mk-btn" :disabled="!canPaySel || !!bulkBusy" @click="payOpen = true">
            <Banknote :size="14" aria-hidden="true" /> Marcar pagas
          </button>
          <span class="fm-spacer" />
          <button type="button" class="mk-btn mk-btn--ghost" @click="selected = new Set()">
            <X :size="14" aria-hidden="true" /> Limpar seleção
          </button>
        </div>

        <!-- Lista -->
        <div v-if="refreshing" class="fm-refresh" role="progressbar" aria-label="Atualizando a lista" />
        <div v-if="list.isLoading.value" class="fnv-loading" aria-busy="true">
          <Skeleton type="row" />
          <Skeleton type="row" />
          <Skeleton type="row" />
        </div>
        <LoadError
          v-else-if="list.isError.value && !list.data.value"
          :error="list.error.value"
          fallback="Não foi possível carregar as notas."
          :busy="list.isFetching.value"
          @retry="list.refetch()"
        />
        <EmptyState
          v-else-if="!items.length"
          :icon="status ? Search : Receipt"
          :title="status ? 'Nenhuma nota com esse status' : `Nenhuma nota de ${monthLabel(competence)} ainda`"
          :description="status ? 'Troque o filtro ou a competência.' : 'Quando alguém enviar a nota, ela aparece aqui e você recebe o aviso.'"
        />

        <!-- Celular: cartões -->
        <ul v-else-if="compact" class="fm-cards" data-testid="notes-cards">
          <li v-for="n in items" :key="n.id" class="fnv-cardrow" :class="{ 'is-selected': selected.has(n.id) }">
            <label class="fnv-cardcheck">
              <input type="checkbox" class="fm-check" :checked="selected.has(n.id)" :aria-label="`Selecionar a nota de ${n.user.name}`" @change="toggle(n.id)" />
            </label>
            <button type="button" class="fm-card" @click="openNote(n)">
              <span class="fm-card__line">
                <span class="fm-card__title">{{ n.user.name }}</span>
                <span class="mk-num">{{ formatCents(n.amountCents) }}</span>
              </span>
              <span class="fm-card__meta">
                <NoteStatusChip :status="n.status" />
                <NoteSignals :checks="n.checks" :payment="n.payment" :status="n.status" />
                <span v-if="scope.multi.value">{{ n.companyName }}</span>
                <span>{{ dateTimeBr(n.createdAt) }}</span>
                <span v-if="n.files.length"><Paperclip :size="11" aria-hidden="true" /> {{ n.files.length }}</span>
              </span>
            </button>
          </li>
        </ul>

        <!-- Desktop: tabela -->
        <div v-else class="fm-table-wrap" data-testid="notes-table-wrap">
          <table class="mk-table fin-table fm-table fnv-table">
            <thead>
              <tr>
                <th class="fm-col-check">
                  <input
                    type="checkbox"
                    class="fm-check"
                    :checked="allChecked"
                    :indeterminate="someChecked"
                    aria-label="Selecionar todas"
                    @change="toggleAll"
                  />
                </th>
                <th>Pessoa</th>
                <th v-if="scope.multi.value">Empresa</th>
                <th>Nº</th>
                <th>Status</th>
                <th>Arquivos</th>
                <th>Enviada</th>
                <th class="mk-num">Valor</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="n in items"
                :key="n.id"
                :class="{ 'is-selected': selected.has(n.id) || openId === n.id }"
                tabindex="0"
                :aria-label="`Nota de ${n.user.name}, ${formatCents(n.amountCents)}`"
                :data-note="n.id"
                @click="openNote(n)"
                @keydown.enter.self="openNote(n)"
              >
                <td class="fm-col-check" @click.stop>
                  <input type="checkbox" class="fm-check" :checked="selected.has(n.id)" :aria-label="`Selecionar a nota de ${n.user.name}`" @change="toggle(n.id)" />
                </td>
                <td>
                  <span class="fnv-person">
                    <PersonAvatar :id="n.user.id" :name="n.user.name" :avatar-url="n.user.avatarUrl ?? null" :size="22" decorative />
                    {{ n.user.name }}
                  </span>
                </td>
                <td v-if="scope.multi.value">{{ n.companyName }}</td>
                <td class="mk-num fnv-left">{{ n.number || '-' }}</td>
                <td>
                  <NoteStatusChip :status="n.status" />
                  <NoteSignals :checks="n.checks" :payment="n.payment" :status="n.status" />
                  <span v-if="sentLate(n)" class="fm-late fnv-due"> vence {{ dayBr(n.dueDate!) }}</span>
                </td>
                <td class="fin-muted"><Paperclip :size="12" aria-hidden="true" /> {{ pendingCount(n) }}</td>
                <td class="mk-num fnv-left fin-muted">{{ dateTimeBr(n.createdAt) }}</td>
                <td class="mk-num"><strong>{{ formatCents(n.amountCents) }}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <NoteDetailPanel
        v-if="openId"
        :key="openId"
        :note-id="openId"
        :preview="openPreview"
        :overlay="!wide"
        @close="closeNote"
      />
    </div>

    <PayDialog
      v-model="payOpen"
      title="Marcar as notas como pagas"
      :message="`As notas conferidas da seleção ficam pagas nesta data e entram como saída nos lançamentos.`"
      confirm-label="Marcar pagas"
      :loading="bulkBusy === 'pay'"
      :error="payError"
      @confirm="bulkPay"
    />
  </FinancePage>
</template>

<style scoped>
.fnv {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: start;
  gap: 14px;
}

.fnv.has-panel {
  grid-template-columns: minmax(0, 1fr) 480px;
}

.fnv-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.fnv-counts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 28px;
  margin: 0;
}

.fnv-counts dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.fnv-counts dd {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  text-align: left;
}

.fnv-missing {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.fnv-missing__label {
  color: var(--warn);
  font-size: 12px;
  font-weight: 700;
}

.fnv-missing ul {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fnv-missing li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
}

.fnv-missing__name {
  font-weight: 600;
}

.fnv-allin {
  margin: 10px 0 0;
}

.fnv-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.fnv-loading {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.fnv-person {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  white-space: nowrap;
}

.fnv-left {
  text-align: left;
}

.fnv-due {
  font-size: 12px;
}

.fnv-cardrow {
  display: flex;
  align-items: stretch;
}

.fnv-cardrow.is-selected {
  background: var(--accent-soft);
}

.fnv-cardcheck {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 44px;
  cursor: pointer;
}

.fnv-cardrow .fm-card {
  flex: 1;
  min-width: 0;
  padding-left: 0;
}

@media (max-width: 640px) {
  .fnv-counts {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
  }

  .fnv-counts dd {
    font-size: 17px;
  }

  .fnv-toolbar .fm-seg {
    width: 100%;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .fnv-toolbar .mk-btn {
    width: 100%;
  }

  .fm-bulk .mk-btn {
    flex: 1 1 auto;
  }
}
</style>
