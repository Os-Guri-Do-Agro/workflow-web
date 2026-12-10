<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CircleAlert, FileText, Image as ImageIcon, Info, Pencil, Receipt, Send, Trash2 } from 'lucide-vue-next'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { getNote, withdrawMyNote } from '@/service/finance/finance-service'
import type { FinanceFileRef, FiscalNote, MyExpected } from '@/service/finance/finance-types'
import FinanceFileViewer from '../components/FinanceFileViewer.vue'
import FinancePage from '../components/FinancePage.vue'
import FiscalNoteDialog from '../components/FiscalNoteDialog.vue'
import LoadError from '../components/LoadError.vue'
import NoteStatusChip from '../components/NoteStatusChip.vue'
import NoteTimeline from '../components/NoteTimeline.vue'
import PeriodNav from '../components/PeriodNav.vue'
import InvoiceRequests from '../components/pix/InvoiceRequests.vue'
import PaymentProfileCard from '../components/pix/PaymentProfileCard.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useFinanceInvalidate, useMyNotes } from '../composables/useFinanceQueries'
import { useYearParam } from '../composables/useFinanceScope'
import { daysFromToday, dayBr, formatCents, monthTitle, relativeDay } from '../finance-labels'

/**
 * Minhas notas fiscais (`/notas-fiscais`, spec central/02, tela 9): qualquer
 * membro de empresa envia a nota do mês para a empresa, acompanha Enviada,
 * Conferida e Paga, e corrige a devolvida. Feita para o celular também: o
 * time manda nota pelo telefone.
 */
const toast = useToast()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()
const { year, isDefault: isThisYear, shift: shiftYear, setYear } = useYearParam()

const companies = computed(() => fin.me.value.noteCompanies)
const notes = useMyNotes(year, () => fin.access.value.myNotes)
const items = computed(() => notes.data.value?.items ?? [])

/** Esperadas: as que faltam e as devolvidas primeiro, depois as mais recentes. */
const expected = computed(() =>
  [...(notes.data.value?.expected ?? [])].sort((a, b) => {
    const rank = (e: MyExpected) => (e.status === 'MISSING' || e.status === 'REJECTED' ? 0 : 1)
    return rank(a) - rank(b) || b.competence.localeCompare(a.competence)
  }),
)
const sendsInvoice = computed(() => companies.value.some((c) => c.sendsInvoice) || expected.value.length > 0)
const noManager = computed(() => companies.value.filter((c) => !c.hasManager))

const rejected = computed(() => items.value.filter((n) => n.status === 'REJECTED'))
/** O resto, por competência (mais recente em cima). */
const groups = computed(() => {
  const map = new Map<string, FiscalNote[]>()
  for (const n of items.value) {
    if (n.status === 'REJECTED') continue
    const list = map.get(n.competence) ?? []
    list.push(n)
    map.set(n.competence, list)
  }
  return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([competence, list]) => ({ competence, list }))
})

// ── Enviar, editar, corrigir ──
const dialogOpen = ref(false)
const editing = ref<FiscalNote | null>(null)
const preset = ref<{ companyId: string | null; competence: string | null }>({ companyId: null, competence: null })

function openNew(e?: MyExpected) {
  editing.value = null
  preset.value = { companyId: e?.companyId ?? null, competence: e?.competence ?? null }
  dialogOpen.value = true
}
function openEdit(n: FiscalNote) {
  editing.value = n
  dialogOpen.value = true
}
function openExpected(e: MyExpected) {
  const n = e.status === 'REJECTED' ? items.value.find((x) => x.companyId === e.companyId && x.competence === e.competence && x.status === 'REJECTED') : null
  if (n) openEdit(n)
  else openNew(e)
}
function onSaved(n: FiscalNote) {
  const y = Number(n.competence.slice(0, 4))
  if (y && y !== year.value) setYear(y)
}

// ── Retirar ──
const withdrawTarget = ref<FiscalNote | null>(null)
const withdrawing = ref(false)
async function confirmWithdraw() {
  const n = withdrawTarget.value
  if (!n || withdrawing.value) return
  withdrawing.value = true
  try {
    await withdrawMyNote(n.id)
    toast.success('Nota retirada.')
    withdrawTarget.value = null
    await invalidate()
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível retirar a nota.'))
  } finally {
    withdrawing.value = false
  }
}

// ── Arquivos ──
const viewer = ref<{ files: FinanceFileRef[]; index: number } | null>(null)
const isImage = (f: FinanceFileRef) => f.mimeType.startsWith('image/')

// ── Link do aviso: `?nota=<id>` abre o ano da nota e a destaca ──
const route = useRoute()
const focusId = ref<string | null>(null)
let handled = ''
watch(
  () => [route.query.nota, notes.data.value] as const,
  async ([id, data]) => {
    if (typeof id !== 'string' || !data || id === handled) return
    if (!data.items.some((n) => n.id === id)) {
      // Outro ano: a nota diz qual (a pessoa é dona, a API deixa ler).
      const n = await getNote(id).catch(() => null)
      const y = n ? Number(n.competence.slice(0, 4)) : 0
      if (y && y !== year.value) setYear(y)
      return
    }
    handled = id
    focusId.value = id
    await nextTick()
    document.querySelector(`[data-note="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center' })
    window.setTimeout(() => (focusId.value = null), 2600)
  },
  { immediate: true },
)

// `?recebimento=1` (aviso "pediram seus dados"): a seção de dados de recebimento em foco.
const focusPayment = computed(() => route.query.recebimento === '1')

const canChange = (n: FiscalNote) => n.status === 'SENT' || n.status === 'REJECTED'
const lateOf = (e: MyExpected) => e.status === 'MISSING' && daysFromToday(e.dueDate) < 0
</script>

<template>
  <FinancePage title="Minhas notas fiscais" need="myNotes">
    <template #actions>
      <button type="button" class="mk-btn mk-btn--primary" data-testid="send-note" @click="openNew()">
        <Send :size="15" aria-hidden="true" /> Enviar nota
      </button>
    </template>
    <template #filters>
      <PeriodNav
        :label="String(year)"
        prev-label="Ano anterior"
        next-label="Próximo ano"
        :current="isThisYear"
        current-text="Este ano"
        group-label="Ano"
        @prev="shiftYear(-1)"
        @next="shiftYear(1)"
        @today="setYear(null)"
      />
    </template>

    <div class="mfn">
      <!-- Coluna principal: devolvidas e a lista por competência -->
      <div class="mfn-main">
        <!-- Pedidos "envie nota todo mês" esperando o aceite (sem aceite nada é cobrado) -->
        <InvoiceRequests :companies="companies" />

        <div v-if="notes.isLoading.value" class="mfn-loading" aria-busy="true">
          <Skeleton type="card" />
          <Skeleton type="card" />
          <Skeleton type="card" />
        </div>

        <LoadError
          v-else-if="notes.isError.value && !notes.data.value"
          :error="notes.error.value"
          fallback="Não foi possível carregar as suas notas."
          :busy="notes.isFetching.value"
          @retry="notes.refetch()"
        />

        <template v-else>
          <!-- Devolvidas em destaque -->
          <section v-if="rejected.length" class="mfn-rejected" aria-labelledby="mfn-rejected-title" data-testid="rejected-notes">
            <h2 id="mfn-rejected-title" class="fm-section-title">
              <CircleAlert :size="15" aria-hidden="true" />
              {{ rejected.length === 1 ? 'Uma nota voltou para você corrigir' : `${rejected.length} notas voltaram para você corrigir` }}
            </h2>
            <article v-for="n in rejected" :key="n.id" class="mfn-card is-rejected" :class="{ 'is-focus': focusId === n.id }" :data-note="n.id">
              <div class="mfn-card__top">
                <div class="mfn-card__who">
                  <strong>{{ monthTitle(n.competence) }}</strong>
                  <span class="fm-sub">{{ n.companyName }}<template v-if="n.number"> · nº {{ n.number }}</template></span>
                </div>
                <span class="mk-num mfn-card__value">{{ formatCents(n.amountCents) }}</span>
              </div>
              <p class="mfn-reason"><strong>Motivo:</strong> {{ n.rejectReason || 'O financeiro não deixou o motivo.' }}</p>
              <div class="mfn-card__actions">
                <button type="button" class="mk-btn mk-btn--primary" @click="openEdit(n)">
                  <Pencil :size="14" aria-hidden="true" /> Corrigir e reenviar
                </button>
                <button type="button" class="mk-btn mk-btn--ghost mk-btn--danger" @click="withdrawTarget = n">
                  <Trash2 :size="14" aria-hidden="true" /> Retirar
                </button>
              </div>
            </article>
          </section>

          <EmptyState
            v-if="!items.length"
            :icon="Receipt"
            :title="`Nenhuma nota em ${year}`"
            :description="isThisYear ? 'Envie a nota do mês por aqui: ela chega direto a quem cuida do financeiro da empresa.' : 'Troque o ano nas setas acima para ver outras notas.'"
          >
            <template #action>
              <button type="button" class="mk-btn mk-btn--primary" @click="openNew()">
                <Send :size="15" aria-hidden="true" /> Enviar nota
              </button>
            </template>
          </EmptyState>

          <section v-for="g in groups" :key="g.competence" class="mfn-group" :aria-label="monthTitle(g.competence)">
            <h2 class="fm-section-title mfn-group__title">{{ monthTitle(g.competence) }}</h2>
            <article v-for="n in g.list" :key="n.id" class="mfn-card" :class="{ 'is-focus': focusId === n.id }" :data-note="n.id" :data-status="n.status">
              <div class="mfn-card__top">
                <div class="mfn-card__who">
                  <strong>{{ n.companyName }}</strong>
                  <span class="fm-sub">
                    <template v-if="n.number">nº {{ n.number }}</template>
                    <template v-if="n.number && n.description"> · </template>
                    {{ n.description }}
                  </span>
                </div>
                <div class="mfn-card__right">
                  <span class="mk-num mfn-card__value">{{ formatCents(n.amountCents) }}</span>
                  <NoteStatusChip :status="n.status" />
                </div>
              </div>
              <NoteTimeline :note="n" />
              <div class="mfn-card__foot">
                <ul v-if="n.files.length" class="mfn-files" aria-label="Arquivos">
                  <li v-for="(f, i) in n.files" :key="f.id">
                    <button type="button" class="mfn-file" :title="`Abrir ${f.name}`" @click="viewer = { files: n.files, index: i }">
                      <component :is="isImage(f) ? ImageIcon : FileText" :size="13" aria-hidden="true" />
                      <span>{{ f.name }}</span>
                    </button>
                  </li>
                </ul>
                <span class="fm-spacer" />
                <template v-if="canChange(n)">
                  <button type="button" class="mk-btn mk-btn--ghost" @click="openEdit(n)">
                    <Pencil :size="14" aria-hidden="true" /> Editar
                  </button>
                  <button type="button" class="mk-btn mk-btn--ghost mk-btn--danger" @click="withdrawTarget = n">
                    <Trash2 :size="14" aria-hidden="true" /> Retirar
                  </button>
                </template>
              </div>
            </article>
          </section>
        </template>
      </div>

      <!-- Lado: o que se espera da pessoa e os avisos -->
      <aside class="mfn-side">
        <div v-if="noManager.length" class="fm-note fm-note--warn" role="note" data-testid="no-manager">
          <Info :size="16" aria-hidden="true" />
          <p>
            {{ noManager.length === 1 ? `A ${noManager[0]!.name} ainda não tem` : `${noManager.map((c) => c.name).join(', ')} ainda não têm` }}
            ninguém no financeiro: sua nota fica guardada e chega a quem cuidar do financeiro.
          </p>
        </div>

        <section v-if="sendsInvoice" class="mk-panel" aria-labelledby="mfn-expected-title" data-testid="expected">
          <header class="mk-panel__head">
            <h2 id="mfn-expected-title" class="fm-section-title">Esperado de você</h2>
          </header>
          <div v-if="notes.isLoading.value" class="mk-panel__body"><Skeleton type="text" :lines="3" /></div>
          <p v-else-if="!expected.length" class="mk-panel__body fm-sub">Nada pendente em {{ year }}.</p>
          <ul v-else class="mfn-expected">
            <li v-for="e in expected" :key="`${e.companyId}-${e.competence}`" class="mfn-expected__row" :data-status="e.status">
              <div class="mfn-expected__text">
                <strong>{{ monthTitle(e.competence) }}</strong>
                <span class="fm-sub">
                  {{ e.companyName }} · até {{ dayBr(e.dueDate) }}
                  <span v-if="lateOf(e)" class="fm-late">({{ relativeDay(e.dueDate) }})</span>
                </span>
              </div>
              <NoteStatusChip :status="e.status" :late="lateOf(e)" />
              <button
                v-if="e.status === 'MISSING' || e.status === 'REJECTED'"
                type="button"
                class="mk-btn"
                :aria-label="`${e.status === 'REJECTED' ? 'Corrigir' : 'Enviar'} a nota de ${monthTitle(e.competence)} para ${e.companyName}`"
                @click="openExpected(e)"
              >
                {{ e.status === 'REJECTED' ? 'Corrigir' : 'Enviar' }}
              </button>
            </li>
          </ul>
        </section>

        <PaymentProfileCard :focus="focusPayment" />

        <p class="fm-sub mfn-privacy">
          Só você e quem cuida do financeiro da empresa veem as suas notas e os valores.
        </p>
      </aside>
    </div>

    <FiscalNoteDialog
      v-model="dialogOpen"
      :companies="companies"
      :note="editing"
      :preset-company-id="preset.companyId"
      :preset-competence="preset.competence"
      @saved="onSaved"
    />
    <ConfirmDialog
      :model-value="!!withdrawTarget"
      title="Retirar a nota?"
      :message="withdrawTarget ? `A nota de ${monthTitle(withdrawTarget.competence)} para a ${withdrawTarget.companyName} sai do financeiro, com os arquivos. Você pode enviar de novo depois.` : ''"
      confirm-label="Retirar"
      danger
      :loading="withdrawing"
      @update:model-value="(v: boolean) => { if (!v) withdrawTarget = null }"
      @confirm="confirmWithdraw"
    />
    <FinanceFileViewer v-if="viewer" :files="viewer.files" :index="viewer.index" @close="viewer = null" />
  </FinancePage>
</template>

<style scoped>
.mfn {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  align-items: start;
  gap: 16px;
}

.mfn-main {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}

.mfn-side {
  position: sticky;
  top: 12px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.mfn-loading {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.mfn-rejected,
.mfn-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.mfn-rejected > h2 {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--err);
}

.mfn-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.mfn-card.is-focus {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.mfn-card.is-rejected {
  border-color: color-mix(in srgb, var(--err) 45%, var(--border));
  box-shadow: inset 3px 0 0 var(--err);
}

.mfn-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.mfn-card__who {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.mfn-card__who strong {
  font-size: 14px;
}

.mfn-card__right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
}

.mfn-card__value {
  font-size: 15px;
  font-weight: 700;
}

.mfn-reason {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
}

.mfn-card__actions,
.mfn-card__foot {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.mfn-files {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
  min-width: 0;
}

.mfn-file {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 220px;
  padding: 3px 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.mfn-file span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mfn-file:hover {
  color: var(--text);
  border-color: var(--border-strong);
}

.mfn-file:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.mfn-expected {
  margin: 0;
  padding: 0;
  list-style: none;
}

.mfn-expected__row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border-bottom: 1px solid var(--border);
}

.mfn-expected__row:last-child {
  border-bottom: 0;
}

.mfn-expected__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
  font-size: 13px;
}

.mfn-privacy {
  margin: 0;
}

@media (max-width: 1100px) {
  .mfn {
    grid-template-columns: minmax(0, 1fr);
  }

  /* No celular e no tablet, o que se espera da pessoa vem antes da lista. */
  .mfn-side {
    position: static;
    order: -1;
  }
}

@media (max-width: 640px) {
  .mfn-card {
    padding: 12px;
  }

  .mfn-card__foot .mk-btn,
  .mfn-card__actions .mk-btn {
    flex: 1 1 auto;
  }

  .mfn-file {
    min-height: 40px;
    max-width: 100%;
  }

  .mfn-expected__row {
    flex-wrap: wrap;
    padding: 10px 12px;
  }
}
</style>
