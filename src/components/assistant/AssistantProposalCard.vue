<script setup lang="ts">
/**
 * Cartão de proposta do assistente (spec central/16, D5 e D6).
 *
 * O agente nunca grava: ele propõe, o cartão mostra os campos já resolvidos
 * (nomes, não ids) e editáveis, e o botão do verbo chama a MESMA rota que a
 * tela usa para a mesma ação (`assistant-execute.ts`). Estados:
 * - pendente: campos editáveis, verbo + "Descartar";
 * - enviando: tudo travado;
 * - feito: uma linha com o link para o item (tarefa, nota, link curto);
 * - erro: a mensagem do servidor no cartão, que continua editável;
 * - descartado: recolhido numa linha, com "Reabrir".
 *
 * Visual de ferramenta de trabalho (Jira/Azure): denso, rótulo curto, sem
 * gradiente nem brilho. O acento marca só o que está ativo (o verbo, a borda
 * do cartão esperando conferência).
 *
 * O estado mora na conversa (`useAssistant`), não aqui: o `v-model` edita o
 * rascunho gravado, e o reload devolve o cartão como estava.
 */
import { computed, ref, watch } from 'vue'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import {
  ArrowRight,
  Check,
  Copy,
  Link2,
  ListTodo,
  MessageSquare,
  PencilLine,
  StickyNote,
  Timer,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import DateField from '@/components/ui/DateField.vue'
import { useAssistant } from '@/composables/useAssistant'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { useTimeTracking } from '@/composables/useTimeTracking'
import { useTimerSounds } from '@/composables/useTimerSounds'
import { useIdleAlerts } from '@/composables/useIdleAlerts'
import { openProtectionDialog } from '@/composables/idle-protection-dialog'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import companiesServices from '@/service/companies/companies-services'
import { getApiErrorMessage } from '@/service/api'
import type { AssistantPerson, AssistantProposalKind } from '@/service/ai/ai-service'
import type { StartTimerInput } from '@/service/time/time-service'
import { formatDateOnly } from '@/utils/date'
import {
  TASK_STATUSES,
  UPDATE_FIELD_LABELS,
  changedFields,
  confirmationText,
  doneTitleFor,
  draftProblem,
  htmlToText,
  kindTitle,
  proposalMonthItems,
  proposalMonthLabel,
  sendingVerbFor,
  statusLabel,
  verbFor,
  type ProposalEntry,
  type UpdateField,
} from './assistant-actions'
import { executeProposal } from './assistant-execute'

const props = defineProps<{ messageId: string; proposalId: string }>()

const assistant = useAssistant()
const queryClient = useQueryClient()
const workspace = useWorkspaceStore()
const phone = usePhoneViewport()
// Os meses de todos os anos: a tarefa pode ser de janeiro de 2027 (spec tarefas-com-ano).
const { allQuarters: quarters, currentYear } = useNavQuarters()

const entry = computed<ProposalEntry | undefined>(() => assistant.findProposal(props.messageId, props.proposalId))
const kind = computed<AssistantProposalKind | null>(() => entry.value?.proposal.kind ?? null)
const status = computed(() => entry.value?.status ?? 'pending')
const editable = computed(() => status.value === 'pending' || status.value === 'error')
const sending = computed(() => status.value === 'sending')

// Cronômetro: o mesmo caminho do play da tarefa (useTaskTimer), só neste cartão.
const initialKind = assistant.findProposal(props.messageId, props.proposalId)?.proposal.kind
const timer = initialKind === 'start_timer' ? useTimeTracking() : null
const sounds = initialKind === 'start_timer' ? useTimerSounds() : null
const idleAlerts = initialKind === 'start_timer' ? useIdleAlerts() : null

const KIND_ICON: Record<AssistantProposalKind, LucideIcon> = {
  create_task: ListTodo,
  update_task: PencilLine,
  add_comment: MessageSquare,
  create_note: StickyNote,
  create_short_link: Link2,
  start_timer: Timer,
}

// ── Atualização: o que muda (antes do resto, que depende disto) ─────────────
const fields = computed<UpdateField[]>(() => {
  const p = entry.value?.proposal
  return p?.kind === 'update_task' ? changedFields(p) : []
})

const before = computed(() => {
  const p = entry.value?.proposal
  return p?.kind === 'update_task' ? p.data.before : null
})

// ── Pessoas da empresa (responsáveis e @menção) ─────────────────────────────
interface MemberRow {
  id?: string
  name?: string
  user?: { id?: string; name?: string }
}

const companyId = computed(() => assistant.scope.value.companyId)
// Chave própria: `['company', 'members', id]` guarda a linha crua da API
// (BalanceAdjustDialog); aqui o dado já vem achatado em `{ id, name }`.
const membersKey = computed(() => ['assistant', 'people', companyId.value])

async function fetchMembers(): Promise<AssistantPerson[]> {
  const id = companyId.value
  if (!id) return []
  const raw = (await companiesServices.getCompanyMembers(id)) as MemberRow[] | { data?: MemberRow[] }
  const list = Array.isArray(raw) ? raw : (raw?.data ?? [])
  return list
    .map((m) => ({ id: m.user?.id ?? m.id ?? '', name: m.user?.name ?? m.name ?? '' }))
    .filter((p) => p.id && p.name)
}

const needsPeople = computed(
  () =>
    editable.value &&
    (kind.value === 'create_task' ||
      (kind.value === 'update_task' && fields.value.includes('responsibles'))),
)
const membersQuery = useQuery({
  queryKey: membersKey,
  queryFn: fetchMembers,
  enabled: computed(() => !!companyId.value && needsPeople.value),
  staleTime: 300_000,
})

/** Quem já veio resolvido na proposta entra mesmo antes da lista chegar. */
const proposalPeople = computed<AssistantPerson[]>(() => {
  const p = entry.value?.proposal
  if (!p) return []
  if (p.kind === 'create_task') return p.data.responsibles ?? []
  if (p.kind === 'update_task') return [...(p.data.changes.responsibles ?? []), ...(p.data.before.responsibles ?? [])]
  return []
})

const people = computed<AssistantPerson[]>(() => {
  const byId = new Map<string, AssistantPerson>()
  for (const p of [...proposalPeople.value, ...(membersQuery.data.value ?? [])]) byId.set(p.id, p)
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
})
const peopleItems = computed(() => people.value.map((p) => ({ label: p.name, value: p.id })))

// ── Opções dos selects ──────────────────────────────────────────────────────
const statusItems = TASK_STATUSES.map((s) => ({ label: statusLabel(s), value: s }))

/** Meses agrupados por ano, com o ano no rótulo fora do ano corrente. */
const monthItems = computed(() => {
  const p = entry.value?.proposal
  return proposalMonthItems(
    quarters.value,
    currentYear.value,
    p?.kind === 'create_task' ? { monthId: p.data.monthId, monthLabel: p.data.monthLabel } : null,
  )
})

/** "Dezembro" no ano corrente, "Janeiro de 2027" fora dele; `null` fora da lista. */
function monthName(monthId: string): string | null {
  const label = proposalMonthLabel(quarters.value, monthId, '', currentYear.value)
  return label || null
}

const scopeItems = computed(() => [
  { label: workspace.activeCompany?.name ? `Empresa (${workspace.activeCompany.name})` : 'Empresa', value: 'company' },
  { label: 'Pessoal (só você vê)', value: 'personal' },
])

// ── Atualização: o "antes" de cada campo ────────────────────────────────────
function beforeText(field: UpdateField): string {
  const b = before.value
  if (!b) return ''
  switch (field) {
    case 'title':
      return b.title || 'Sem título'
    case 'description':
      return htmlToText(b.description) || 'Sem descrição'
    case 'dueDate':
      return b.dueDate ? formatDateOnly(b.dueDate) : 'Sem prazo'
    case 'status':
      return statusLabel(b.status) || 'Sem status'
    case 'responsibles':
      return (b.responsibles ?? []).map((r) => r.name).join(', ') || 'Ninguém'
  }
}

const showFullBefore = ref(false)

// ── Cabeçalho ───────────────────────────────────────────────────────────────
const subject = computed(() => {
  const p = entry.value?.proposal
  if (!p) return ''
  switch (p.kind) {
    case 'create_task':
      return monthName(entry.value!.draft.monthId) ?? p.data.monthLabel
    case 'update_task':
      return p.data.taskTitle
    case 'add_comment':
      return p.data.entityTitle
    case 'create_note':
      return ''
    case 'create_short_link':
      return entry.value!.draft.scope === 'personal' ? 'Pessoal' : 'Empresa'
    case 'start_timer':
      return p.data.taskTitle
  }
})

const statusChip = computed(() => {
  switch (status.value) {
    case 'sending':
      return 'Enviando'
    case 'error':
      return 'Erro'
    default:
      return 'Para conferir'
  }
})

/** Já tem cronômetro ligado: avisar que ele para (a API troca sozinha). */
const runningElsewhere = computed(() => {
  const p = entry.value?.proposal
  if (p?.kind !== 'start_timer' || !timer) return false
  return timer.isRunning.value && timer.running.value?.activityId !== p.data.taskId
})

// ── Ações ───────────────────────────────────────────────────────────────────
const localProblem = ref<string | null>(null)
// A conferência local some assim que a pessoa mexe no campo.
watch(
  () => entry.value?.draft,
  () => (localProblem.value = null),
  { deep: true },
)
const errorText = computed(() => localProblem.value ?? (status.value === 'error' ? (entry.value?.error ?? '') : ''))

async function startTimer(input: StartTimerInput) {
  if (!timer) throw new Error('Não deu para ligar o cronômetro.')
  if (idleAlerts?.needsAttention.value) openProtectionDialog()
  const started = await timer.start.mutateAsync(input)
  sounds?.playStart()
  return started
}

async function confirm() {
  const current = entry.value
  if (!current || !editable.value) return
  const problem = draftProblem(current)
  localProblem.value = problem
  if (problem) return
  const startedIn = assistant.scope.value
  assistant.updateProposal(props.messageId, props.proposalId, { status: 'sending' })
  try {
    const result = await executeProposal(current, {
      queryClient,
      companyId: companyId.value,
      people: () =>
        queryClient.ensureQueryData({ queryKey: membersKey.value, queryFn: fetchMembers, staleTime: 300_000 }),
      monthName,
      startTimer,
    })
    // Trocou de empresa no meio: o cartão e a conversa já são outros.
    if (assistant.scope.value !== startedIn) return
    assistant.updateProposal(props.messageId, props.proposalId, { status: 'done', result })
    assistant.addConfirmation(confirmationText(current, result))
    if (current.proposal.kind === 'create_short_link' && result.shortUrl) void copy(result.shortUrl)
  } catch (err) {
    if (assistant.scope.value !== startedIn) return
    assistant.updateProposal(props.messageId, props.proposalId, {
      status: 'error',
      error: getApiErrorMessage(err, 'Não deu para concluir agora. Confira os campos e tente de novo.'),
    })
  }
}

function discard() {
  localProblem.value = null
  assistant.updateProposal(props.messageId, props.proposalId, { status: 'discarded' })
}

function reopen() {
  assistant.updateProposal(props.messageId, props.proposalId, { status: 'pending' })
}

/** Link do "Feito": no celular o painel cobre a tela, então ele fecha. */
function followResult() {
  if (phone.value) assistant.close()
}

const copied = ref(false)
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = true
    window.setTimeout(() => (copied.value = false), 1600)
  } catch {
    // Área de transferência bloqueada: o link segue à vista para copiar na mão.
  }
}

const icon = computed(() => (kind.value ? KIND_ICON[kind.value] : ListTodo))
const fieldId = (name: string) => `pc-${props.proposalId}-${name}`
</script>

<template>
  <div v-if="entry && kind" class="pc" :data-status="status" :data-kind="kind" data-testid="assistant-proposal">
    <!-- Feito: uma linha com o link para o item -->
    <template v-if="status === 'done'">
      <div class="pc-line pc-line--done" role="status">
        <Check :size="14" class="pc-line-ic" aria-hidden="true" />
        <span class="pc-line-text">
          <strong>{{ doneTitleFor(kind) }}:</strong>
          {{ ' ' }}
          <RouterLink v-if="entry.result?.to" :to="entry.result.to" class="pc-link" @click="followResult">{{
            entry.result?.label
          }}</RouterLink>
          <span v-else>{{ entry.result?.label }}</span>
          <template v-if="kind === 'create_task' && entry.result?.monthLabel"> em {{ entry.result.monthLabel }}</template>
        </span>
        <button
          v-if="entry.result?.shortUrl"
          type="button"
          class="pc-icon-btn"
          :aria-label="copied ? 'Link copiado' : 'Copiar link curto'"
          :title="copied ? 'Copiado' : 'Copiar'"
          @click="copy(entry.result.shortUrl)"
        >
          <Check v-if="copied" :size="13" />
          <Copy v-else :size="13" />
        </button>
      </div>
      <p v-if="entry.result?.shortUrl" class="pc-short">
        <span class="pc-mono">{{ entry.result.shortUrl }}</span>
      </p>
    </template>

    <!-- Descartado: recolhido -->
    <div v-else-if="status === 'discarded'" class="pc-line pc-line--muted">
      <span class="pc-line-text">Descartado: {{ kindTitle(kind) }}<template v-if="entry.proposal.summary"> ({{ entry.proposal.summary }})</template></span>
      <button type="button" class="pc-text-btn" @click="reopen">Reabrir</button>
    </div>

    <!-- Pendente, enviando ou erro: o cartão inteiro -->
    <template v-else>
      <header class="pc-head">
        <component :is="icon" :size="14" class="pc-head-ic" aria-hidden="true" />
        <span class="pc-head-title">{{ kindTitle(kind) }}</span>
        <span v-if="subject" class="pc-head-sub" :title="subject">{{ subject }}</span>
        <span class="pc-chip">{{ statusChip }}</span>
      </header>
      <p v-if="entry.proposal.summary" class="pc-summary">{{ entry.proposal.summary }}</p>

      <fieldset class="pc-body" :disabled="!editable">
        <!-- Nova tarefa -->
        <template v-if="kind === 'create_task'">
          <label class="pc-field" :for="fieldId('title')">
            <span class="pc-label">Título</span>
            <input :id="fieldId('title')" v-model="entry.draft.title" class="pc-input" maxlength="300" />
          </label>
          <div class="pc-grid">
            <div class="pc-field">
              <span class="pc-label">Mês</span>
              <AppSelect
                v-model="entry.draft.monthId"
                :items="monthItems"
                density="compact"
                label="Mês da tarefa"
                :disabled="!editable"
              />
            </div>
            <div class="pc-field">
              <span class="pc-label">Prazo</span>
              <DateField v-model="entry.draft.dueDate" aria-label="Prazo da tarefa" :disabled="!editable" />
            </div>
            <div class="pc-field">
              <span class="pc-label">Status</span>
              <AppSelect
                v-model="entry.draft.status"
                :items="statusItems"
                density="compact"
                label="Status da tarefa"
                :disabled="!editable"
              />
            </div>
            <div class="pc-field">
              <span class="pc-label">Responsáveis</span>
              <AppSelect
                v-model="entry.draft.responsibleIds"
                :items="peopleItems"
                multiple
                chip-avatars
                density="compact"
                label="Responsáveis"
                placeholder="Ninguém"
                :disabled="!editable"
              />
            </div>
          </div>
          <label class="pc-field" :for="fieldId('desc')">
            <span class="pc-label">Descrição</span>
            <textarea :id="fieldId('desc')" v-model="entry.draft.description" class="pc-input pc-textarea" rows="4" />
          </label>
        </template>

        <!-- Atualizar tarefa: antes e depois de cada campo que muda -->
        <template v-else-if="kind === 'update_task'">
          <div v-for="f in fields" :key="f" class="pc-change">
            <span class="pc-label">{{ UPDATE_FIELD_LABELS[f] }}</span>
            <div class="pc-change-row" :class="{ 'pc-change-row--block': f === 'description' }">
              <div class="pc-before" :class="{ 'pc-before--clamp': f === 'description' && !showFullBefore }">
                <span class="pc-before-tag">Antes</span>
                <span class="pc-before-text">{{ beforeText(f) }}</span>
              </div>
              <ArrowRight v-if="f !== 'description'" :size="13" class="pc-change-arrow" aria-hidden="true" />
              <div class="pc-after">
                <input
                  v-if="f === 'title'"
                  v-model="entry.draft.title"
                  class="pc-input"
                  maxlength="300"
                  aria-label="Título novo"
                />
                <DateField
                  v-else-if="f === 'dueDate'"
                  v-model="entry.draft.dueDate"
                  aria-label="Prazo novo"
                  :disabled="!editable"
                />
                <AppSelect
                  v-else-if="f === 'status'"
                  v-model="entry.draft.status"
                  :items="statusItems"
                  density="compact"
                  label="Status novo"
                  :disabled="!editable"
                />
                <AppSelect
                  v-else-if="f === 'responsibles'"
                  v-model="entry.draft.responsibleIds"
                  :items="peopleItems"
                  multiple
                  chip-avatars
                  density="compact"
                  label="Responsáveis novos"
                  placeholder="Ninguém"
                  :disabled="!editable"
                />
                <textarea
                  v-else-if="f === 'description'"
                  v-model="entry.draft.description"
                  class="pc-input pc-textarea"
                  rows="6"
                  aria-label="Descrição nova"
                />
              </div>
            </div>
            <button
              v-if="f === 'description' && beforeText(f).length > 160"
              type="button"
              class="pc-text-btn pc-text-btn--sm"
              @click="showFullBefore = !showFullBefore"
            >
              {{ showFullBefore ? 'Mostrar menos do antes' : 'Ver o antes inteiro' }}
            </button>
          </div>
        </template>

        <!-- Comentário -->
        <template v-else-if="kind === 'add_comment'">
          <label class="pc-field" :for="fieldId('body')">
            <span class="pc-label">Comentário</span>
            <textarea :id="fieldId('body')" v-model="entry.draft.body" class="pc-input pc-textarea" rows="4" />
          </label>
        </template>

        <!-- Nota -->
        <template v-else-if="kind === 'create_note'">
          <label class="pc-field" :for="fieldId('ntitle')">
            <span class="pc-label">Título</span>
            <input :id="fieldId('ntitle')" v-model="entry.draft.title" class="pc-input" maxlength="300" />
          </label>
          <label class="pc-field" :for="fieldId('content')">
            <span class="pc-label">Conteúdo</span>
            <textarea :id="fieldId('content')" v-model="entry.draft.content" class="pc-input pc-textarea" rows="6" />
          </label>
        </template>

        <!-- Link curto -->
        <template v-else-if="kind === 'create_short_link'">
          <label class="pc-field" :for="fieldId('url')">
            <span class="pc-label">Destino</span>
            <input
              :id="fieldId('url')"
              v-model="entry.draft.targetUrl"
              class="pc-input pc-mono"
              inputmode="url"
              autocomplete="off"
              spellcheck="false"
            />
          </label>
          <div class="pc-grid">
            <label class="pc-field" :for="fieldId('label')">
              <span class="pc-label">Rótulo</span>
              <input :id="fieldId('label')" v-model="entry.draft.label" class="pc-input" maxlength="120" />
            </label>
            <div class="pc-field">
              <span class="pc-label">Escopo</span>
              <AppSelect
                v-model="entry.draft.scope"
                :items="scopeItems"
                density="compact"
                label="Escopo do link"
                :disabled="!editable"
              />
            </div>
            <label class="pc-field" :for="fieldId('src')">
              <span class="pc-label">Origem</span>
              <input :id="fieldId('src')" v-model="entry.draft.utmSource" class="pc-input" placeholder="instagram" />
            </label>
            <label class="pc-field" :for="fieldId('med')">
              <span class="pc-label">Meio</span>
              <input :id="fieldId('med')" v-model="entry.draft.utmMedium" class="pc-input" placeholder="social" />
            </label>
            <label class="pc-field" :for="fieldId('camp')">
              <span class="pc-label">Campanha</span>
              <input :id="fieldId('camp')" v-model="entry.draft.utmCampaign" class="pc-input" />
            </label>
            <label class="pc-field" :for="fieldId('term')">
              <span class="pc-label">Termo</span>
              <input :id="fieldId('term')" v-model="entry.draft.utmTerm" class="pc-input" />
            </label>
            <label class="pc-field" :for="fieldId('cont')">
              <span class="pc-label">Conteúdo</span>
              <input :id="fieldId('cont')" v-model="entry.draft.utmContent" class="pc-input" />
            </label>
          </div>
        </template>

        <!-- Cronômetro -->
        <template v-else-if="kind === 'start_timer' && entry.proposal.kind === 'start_timer'">
          <div class="pc-field">
            <span class="pc-label">Tarefa</span>
            <span class="pc-static">{{ entry.proposal.data.taskTitle }}</span>
          </div>
          <p v-if="runningElsewhere" class="pc-hint">O cronômetro que está ligado agora para quando este ligar.</p>
        </template>
      </fieldset>

      <p v-if="errorText" class="pc-error" role="alert">
        <TriangleAlert :size="13" class="pc-error-ic" aria-hidden="true" />
        <span>{{ errorText }}</span>
      </p>

      <footer class="pc-foot">
        <button type="button" class="pc-btn pc-btn--primary" :disabled="sending" @click="confirm">
          {{ sending ? sendingVerbFor(kind) : verbFor(kind) }}
        </button>
        <button type="button" class="pc-btn" :disabled="sending" @click="discard">Descartar</button>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.pc {
  margin-top: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md, 8px);
  background: var(--surface);
  font-size: 12.5px;
  color: var(--text);
}
/* Esperando conferência: o acento marca o cartão vivo, na borda esquerda. */
.pc[data-status='pending'],
.pc[data-status='sending'] {
  border-left: 3px solid var(--accent);
}
.pc[data-status='error'] {
  border-left: 3px solid var(--err);
}
.pc[data-status='done'],
.pc[data-status='discarded'] {
  border-color: var(--border);
  background: var(--surface-2);
}

/* Cabeçalho */
.pc-head {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 8px 10px 0;
}
.pc-head-ic {
  flex-shrink: 0;
  color: var(--accent-ink, var(--accent));
}
.pc-head-title {
  font-weight: 700;
  white-space: nowrap;
}
.pc-head-sub {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}
.pc-chip {
  margin-left: auto;
  flex-shrink: 0;
  padding: 1px 7px;
  border-radius: var(--radius-xs, 4px);
  background: var(--accent-soft, var(--surface-2));
  color: var(--accent-ink, var(--text-2));
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
}
.pc[data-status='error'] .pc-chip {
  background: color-mix(in srgb, var(--err) 12%, transparent);
  color: var(--err);
}
.pc-summary {
  margin: 4px 10px 0;
  color: var(--text-2);
  line-height: 1.45;
}

/* Corpo */
.pc-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 10px;
  border: none;
  min-width: 0;
}
.pc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 8px;
}
.pc-field {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.pc-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-2);
}
.pc-input {
  width: 100%;
  min-height: 32px;
  padding: 6px 8px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  line-height: 1.4;
  outline: none;
  transition: border-color var(--motion-fast) var(--motion-ease);
}
.pc-input:focus-visible,
.pc-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 1px var(--accent);
}
.pc-input:disabled {
  opacity: 0.6;
}
.pc-textarea {
  resize: vertical;
  min-height: 64px;
}
.pc-mono {
  font-family: var(--font-mono);
  font-size: 12px;
}
.pc-static {
  padding: 6px 0;
  font-weight: 600;
}
.pc-hint {
  margin: 0;
  color: var(--text-3);
}

/* Antes e depois */
.pc-change {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.pc-change-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1.3fr);
  align-items: center;
  gap: 6px;
}
.pc-change-row--block {
  grid-template-columns: minmax(0, 1fr);
}
.pc-change-arrow {
  color: var(--text-4);
}
.pc-before {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 5px 8px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-3);
}
.pc-before-tag {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-4);
}
.pc-before-text {
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.4;
}
.pc-before--clamp .pc-before-text {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.pc-after {
  min-width: 0;
}

/* Erro */
.pc-error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 0 10px 8px;
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  background: color-mix(in srgb, var(--err) 8%, transparent);
  color: var(--text);
  line-height: 1.4;
}
.pc-error-ic {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--err);
}

/* Rodapé */
.pc-foot {
  display: flex;
  gap: 6px;
  padding: 8px 10px;
  border-top: 1px solid var(--border);
}
.pc-btn {
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background var(--motion-fast) var(--motion-ease);
}
.pc-btn:hover:not(:disabled) {
  background: var(--surface-2);
}
.pc-btn--primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-fg);
}
.pc-btn--primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--accent) 88%, var(--text));
}
.pc-btn:disabled {
  opacity: 0.6;
  cursor: progress;
}
.pc-btn:focus-visible,
.pc-icon-btn:focus-visible,
.pc-text-btn:focus-visible,
.pc-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* Linhas recolhidas (feito, descartado) */
.pc-line {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 34px;
  padding: 6px 10px;
}
.pc-line-ic {
  flex-shrink: 0;
  color: var(--success);
}
.pc-line-text {
  flex: 1;
  min-width: 0;
  line-height: 1.4;
  word-break: break-word;
}
.pc-line--muted .pc-line-text {
  color: var(--text-3);
}
.pc-link {
  color: var(--accent-ink, var(--accent));
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.pc-short {
  margin: 0;
  padding: 0 10px 8px 31px;
  color: var(--text-2);
  word-break: break-all;
}
.pc-icon-btn {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  cursor: pointer;
}
.pc-icon-btn:hover {
  color: var(--text);
  background: var(--surface-3);
}
.pc-text-btn {
  flex-shrink: 0;
  padding: 4px 6px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent-ink, var(--accent));
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.pc-text-btn:hover {
  background: var(--surface-3);
}
.pc-text-btn--sm {
  align-self: flex-start;
  padding: 2px 4px;
}

@media (max-width: 640px) {
  .pc-change-row {
    grid-template-columns: minmax(0, 1fr);
  }
  .pc-change-arrow {
    display: none;
  }
  .pc-input,
  .pc-btn {
    min-height: 40px;
    font-size: 16px;
  }
}
</style>
