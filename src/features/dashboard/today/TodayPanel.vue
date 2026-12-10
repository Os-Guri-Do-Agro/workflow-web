<script setup lang="ts">
/**
 * "Hoje" (spec docs/specs/2026/q4/q4-3/central/05-hoje.md): a casa dos modos
 * Board e Tudo responde "o que precisa de mim agora", em ordem de urgência,
 * com a ação a um clique em cada item. Um pedido só (`GET /user/today`), que
 * se refaz a cada 60 s com a aba visível e quando a pessoa age.
 *
 * Estados: carregando (esqueleto), erro (com "Tentar de novo"), parcial (faixa
 * dizendo o que não veio, o resto aparece), cheio, vazio honesto ("Tudo em
 * dia" só quando todas as fontes responderam, com o resumo de amanhã) e o
 * primeiro dia da pessoa (três passos).
 */
import { computed, ref, watch } from 'vue'
import {
  ArrowRight,
  AtSign,
  Bell,
  CalendarCheck,
  CalendarDays,
  Camera,
  Check,
  Film,
  FileCheck2,
  FileText,
  FileUp,
  FileX2,
  Flag,
  Image as ImageIcon,
  KanbanSquare,
  MapPin,
  MessageSquare,
  Pause,
  Phone,
  Play,
  Printer,
  Receipt,
  RefreshCw,
  Timer,
  Video,
} from 'lucide-vue-next'
import Skeleton from '@/components/ui/Skeleton.vue'
import LottiePlayer from '@/components/ui/LottiePlayer.vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { formatTimer } from '@/utils/duration'
import type { TodayMeeting, TodayTask } from '@/service/today/today-service'
import { myDayTaskLink } from '../my-day'
import TodayTaskRow from './TodayTaskRow.vue'
import TodayItemRow from './TodayItemRow.vue'
import { useToday } from './useToday'
import { useTodayActions } from './useTodayActions'
import {
  agoLabel,
  buildToday,
  dueLabel,
  duration,
  headerSummary,
  isLive,
  meetingWhen,
  clock,
  money,
  monthName,
  publishLabel,
  sinceLabel,
  SOURCE_LABEL,
  timeRange,
  tomorrowSentence,
  type FinanceItem,
} from './today-model'

const { data, now, isLoading, isError, isFetching, manualRefreshing, refetch } = useToday()
const actions = useTodayActions()
const { me } = useCurrentUser()

const emit = defineEmits<{
  /** A primeira resposta chegou (dado ou erro): a casa pode desenhar o que fica embaixo (CLS, X5). */
  (e: 'ready'): void
}>()
watch(
  () => !!data.value || isError.value,
  (settled) => {
    if (settled) emit('ready')
  },
  { immediate: true },
)

/** Conversa dada por vista: respostas vistas neste aparelho e menções na janela do "Desfazer". */
const hiddenComments = computed(() => new Set([...actions.seenReplies.value, ...actions.pendingMentions.value]))
const view = computed(() => (data.value ? buildToday(data.value, now.value, hiddenComments.value) : null))
/** Já tinha dado e a atualização falhou: o que está na tela pode estar velho. */
const stale = computed(() => !!data.value && isError.value)
const updatedAt = computed(() => (data.value ? clock(data.value.now) : ''))
const today = computed(() => data.value?.date ?? '')

const partialText = computed(() => {
  const errs = data.value?.errors ?? []
  if (!errs.length) return ''
  const names = errs.map((e) => SOURCE_LABEL[e])
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]
  return `Não deu para carregar ${list}. O resto está atualizado.`
})

const summary = computed(() => {
  const v = view.value
  if (!v) return ''
  if (v.clean && !stale.value) return 'Nada pendente para hoje'
  return headerSummary(v)
})

// ── Cronômetro ──────────────────────────────────────────────────────────────
const running = computed(() => (actions.timer.isRunning.value ? actions.timer.running.value : null))
const runningTitle = computed(() => {
  const r = running.value
  if (!r) return ''
  return r.activity?.title || r.description || 'Sem tarefa'
})
const runningLink = computed(() => {
  const r = running.value
  if (!r?.activityId) return null
  return myDayTaskLink({ id: r.activityId, title: runningTitle.value, status: '', companyId: r.companyId ?? undefined })
})
/** A tarefa para "Continuar": a última do cronômetro; sem ela, a primeira em andamento, do dia ou da semana. */
const suggestion = computed(() => {
  const last = data.value?.timer?.last
  if (last) return { id: last.activityId, title: last.title, companyId: last.companyId, companyName: last.companyName }
  const v = view.value
  const t: TodayTask | undefined = v?.doing[0] ?? v?.overdue[0] ?? v?.dueToday[0] ?? v?.soon[0]
  return t ? { id: t.id, title: t.title, companyId: t.companyId, companyName: t.companyName } : null
})
const todayTotal = computed(() => {
  const closed = data.value?.timer?.todaySec ?? 0
  return closed + (running.value ? actions.timer.elapsedSec.value : 0)
})
const showTimer = computed(() => !!running.value || (!!data.value && data.value.timer !== null))

// ── Agenda ──────────────────────────────────────────────────────────────────
const showPast = ref(false)

function meetingIcon(m: TodayMeeting) {
  if (m.meetLink) return Video
  if (m.source === 'booking') return CalendarCheck
  if (m.type === 'DEADLINE') return Flag
  if (m.type === 'REMINDER') return Bell
  return CalendarDays
}

const TYPE_LABEL: Record<string, string> = {
  DEADLINE: 'Prazo',
  REMINDER: 'Lembrete',
  SPRINT: 'Sprint',
  RETROSPECTIVE: 'Retrospectiva',
  TASK: 'Tarefa',
  PERSONAL: 'Pessoal',
}

function locationIcon(m: TodayMeeting) {
  return m.locationKind === 'in_person' ? MapPin : Phone
}

// ── Aprovações ──────────────────────────────────────────────────────────────
function cardIcon(kind: string) {
  if (kind === 'REEL' || kind === 'VIDEO' || kind === 'STORY') return Film
  if (kind === 'PRINT') return Printer
  if (kind === 'ARTICLE' || kind === 'EMAIL') return FileText
  return ImageIcon
}

// ── Financeiro ──────────────────────────────────────────────────────────────
function financeTo(item: FinanceItem): string {
  if (item.kind === 'payable') return item.payable.link
  if (item.kind === 'review') return item.note.link
  return item.mine.link
}

const financeMoreLink = computed(() => (data.value?.finance?.notesToReview ? '/financeiro' : '/notas-fiscais'))

// ── Fila ────────────────────────────────────────────────────────────────────
const LIMIT = 5
type QueueKey = 'testing' | 'soon' | 'later'
const expanded = ref<Set<string>>(new Set())
function visible<T>(key: string, items: T[]): T[] {
  return expanded.value.has(key) ? items : items.slice(0, LIMIT)
}
function expand(key: string) {
  expanded.value = new Set([...expanded.value, key])
}
const queue = computed(() => {
  const v = view.value
  if (!v) return []
  const groups: { key: QueueKey; label: string; items: TodayTask[] }[] = [
    { key: 'testing', label: 'Em teste', items: v.testing },
    { key: 'soon', label: 'Próximos 7 dias', items: v.soon },
    { key: 'later', label: 'Depois', items: v.later },
  ]
  return groups.filter((g) => g.items.length > 0)
})
const hiddenTasks = computed(() => {
  const t = data.value?.tasks
  return t ? Math.max(0, t.total - t.items.length) : 0
})

// ── Primeiro dia ────────────────────────────────────────────────────────────
const firstSteps = computed(() => [
  {
    key: 'photo',
    icon: Camera,
    title: 'Coloque sua foto',
    hint: 'O time te reconhece no board e nos comentários.',
    to: '/settings#perfil',
    done: !!me.value?.avatarUrl,
  },
  {
    key: 'board',
    icon: KanbanSquare,
    title: 'Conheça o board',
    hint: 'Todas as tarefas das suas empresas num quadro só.',
    to: '/board',
    done: false,
  },
  {
    key: 'timer',
    icon: Timer,
    title: 'Ligue o cronômetro',
    hint: 'Trinta minutos de foco já garantem o seu dia na sequência.',
    to: '/time',
    done: false,
  },
])
</script>

<template>
  <section class="today-list" aria-labelledby="today-title" :aria-busy="isLoading">
    <header class="tl-head">
      <div>
        <h2 id="today-title" class="tl-title">O que precisa de você</h2>
        <p v-if="summary" class="tl-sum" data-today-summary>{{ summary }}</p>
      </div>
      <div class="tl-head-actions">
        <button
          type="button"
          class="tl-icon-btn"
          :disabled="manualRefreshing"
          :aria-label="manualRefreshing ? 'Atualizando' : 'Atualizar'"
          title="Atualizar"
          @click="refetch()"
        >
          <RefreshCw :size="15" :class="{ 'tl-spin': manualRefreshing }" aria-hidden="true" />
        </button>
        <RouterLink to="/board" class="tl-link">
          <span>Abrir o board</span>
          <ArrowRight :size="14" aria-hidden="true" />
        </RouterLink>
      </div>
    </header>

    <!--
      Carregando, com a forma da lista (faixa do cronômetro, cabeçalho de seção e linhas).
      O esqueleto está no lugar desde o primeiro quadro, invisível, e só aparece depois de
      200 ms (o `delay` do Skeleton): a caixa não cresce aos 200 ms e não empurra a tela (X5).
    -->
    <div v-if="isLoading && !data" class="tl-skel" aria-label="Carregando o seu dia" data-today-state="loading">
      <Skeleton type="row" height="32px" />
      <div v-for="sec in 2" :key="sec" class="tl-skel-sec">
        <Skeleton type="row" height="14px" />
        <Skeleton v-for="n in 3" :key="n" type="row" height="24px" />
      </div>
    </div>

    <!-- Erro (nada chegou) -->
    <div v-else-if="isError && !data" class="tl-error" role="alert" data-today-state="error">
      <p>Não deu para carregar o seu dia.</p>
      <button type="button" class="tl-btn" @click="refetch()">Tentar de novo</button>
    </div>

    <template v-else-if="view">
      <!-- Parcial -->
      <div v-if="partialText" class="tl-partial" role="status" data-today-state="partial">
        <p>{{ partialText }}</p>
        <button type="button" class="tl-btn" :disabled="isFetching" @click="refetch()">Tentar de novo</button>
      </div>

      <div v-if="stale" class="tl-partial" role="status" data-today-state="stale">
        <p>Não deu para atualizar agora. Mostrando o que veio às {{ updatedAt }}.</p>
        <button type="button" class="tl-btn" :disabled="isFetching" @click="refetch()">Tentar de novo</button>
      </div>

      <!-- Cronômetro -->
      <div v-if="showTimer" class="tl-timer" :class="{ 'tl-timer--on': running }" data-today-timer>
        <template v-if="running">
          <button
            type="button"
            class="act act--on"
            :disabled="actions.timer.busy.value"
            aria-label="Parar o cronômetro"
            @click="actions.timer.stopNow()"
          >
            <Pause :size="14" aria-hidden="true" />
            <span>Parar</span>
          </button>
          <span class="tl-timer-copy">
            <span class="tl-timer-clock">{{ formatTimer(actions.timer.elapsedSec.value) }}</span>
            <RouterLink v-if="runningLink" :to="runningLink" class="tl-timer-task">{{ runningTitle }}</RouterLink>
            <span v-else class="tl-timer-task">{{ runningTitle }}</span>
          </span>
        </template>
        <template v-else-if="suggestion">
          <button
            type="button"
            class="act"
            :disabled="actions.timer.busy.value"
            :aria-label="`Continuar ${suggestion.title} no cronômetro`"
            @click="actions.toggleTimer(suggestion)"
          >
            <Play :size="14" aria-hidden="true" />
            <span>Continuar</span>
          </button>
          <span class="tl-timer-copy">
            <span class="tl-timer-label">Cronômetro parado.</span>
            <span class="tl-timer-task" :title="suggestion.title">{{ suggestion.title }}</span>
          </span>
        </template>
        <template v-else>
          <RouterLink to="/time" class="act">
            <Timer :size="14" aria-hidden="true" />
            <span>Meu tempo</span>
          </RouterLink>
          <span class="tl-timer-copy"><span class="tl-timer-label">Cronômetro parado.</span></span>
        </template>
        <span class="tl-timer-total">{{ duration(todayTotal) }} hoje</span>
      </div>

      <!-- Primeiro dia -->
      <div v-if="view.newcomer" data-today-state="newcomer">
        <p class="tl-clean-desc">Ainda não tem nada seu por aqui. Três passos para começar:</p>
        <ol class="tl-steps">
          <li v-for="s in firstSteps" :key="s.key">
            <RouterLink :to="s.to" class="tl-step">
              <component :is="s.icon" :size="18" class="tl-step-icon" aria-hidden="true" />
              <span class="tl-step-copy">
                <span class="tl-step-title">{{ s.title }}</span>
                <span class="tl-step-hint">{{ s.hint }}</span>
              </span>
              <span v-if="s.done" class="tl-step-done">Feito</span>
              <ArrowRight v-else :size="16" aria-hidden="true" />
            </RouterLink>
          </li>
        </ol>
      </div>

      <!-- Tudo em dia (de verdade: todas as fontes responderam) -->
      <div v-else-if="view.clean && !stale" class="tl-clean" data-today-state="clean">
        <LottiePlayer src="/lottie/nevo-tudo-em-dia.json" :size="96" label="" />
        <div>
          <p class="tl-clean-title">Tudo em dia</p>
          <p class="tl-clean-desc">Nada atrasado, nada vencendo hoje e nada esperando você.</p>
          <p class="tl-tomorrow" data-today-tomorrow>{{ tomorrowSentence(view.tomorrow) }}</p>
        </div>
      </div>
      <div v-else-if="view.cleanButPartial || (view.clean && stale)" class="tl-clean" data-today-state="clean-partial">
        <div>
          <p class="tl-clean-title">Nada pendente no que carregou</p>
          <p class="tl-clean-desc">Quando o resto voltar, ele aparece aqui.</p>
        </div>
      </div>

      <div class="tl-sections">
        <!-- 1. Agora -->
        <section v-if="view.nowMeetings.length" class="tl-sec" data-today-section="now" aria-labelledby="tl-now">
          <h3 id="tl-now" class="tl-sec-head tl-sec-head--now">
            Agora <span class="tl-count">{{ view.nowMeetings.length }}</span>
          </h3>
          <ul class="rows">
            <TodayItemRow
              v-for="m in view.nowMeetings"
              :key="m.key"
              kind="meeting"
              :to="m.link"
              :icon="meetingIcon(m)"
              icon-tone="now"
              :title="m.title"
              :sub="m.withName ? `com ${m.withName}` : ''"
              now
            >
              <template #meta>
                <span class="m-strong">{{ timeRange(m) }}</span>
                <span class="m-now">{{ meetingWhen(m, now) }}</span>
                <span v-if="m.companyName" class="m-company">{{ m.companyName }}</span>
              </template>
              <template #actions>
                <a
                  v-if="m.meetLink"
                  :href="m.meetLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="act act--primary"
                  :aria-label="`Entrar em ${m.title}`"
                >
                  <Video :size="14" aria-hidden="true" />
                  <span>Entrar</span>
                </a>
                <RouterLink :to="m.link" class="act">Abrir</RouterLink>
              </template>
            </TodayItemRow>
          </ul>
        </section>

        <!-- 2. Atrasadas -->
        <section v-if="view.overdue.length" class="tl-sec" data-today-section="overdue" aria-labelledby="tl-overdue">
          <h3 id="tl-overdue" class="tl-sec-head tl-sec-head--late">
            Atrasadas <span class="tl-count">{{ view.overdue.length }}</span>
          </h3>
          <ul class="rows">
            <TodayTaskRow v-for="t in view.overdue" :key="t.id" :task="t" :actions="actions" :today="today" />
          </ul>
        </section>

        <!-- 3. Vence hoje -->
        <section v-if="view.dueToday.length" class="tl-sec" data-today-section="today" aria-labelledby="tl-today">
          <h3 id="tl-today" class="tl-sec-head">
            Vence hoje <span class="tl-count">{{ view.dueToday.length }}</span>
          </h3>
          <ul class="rows">
            <TodayTaskRow v-for="t in view.dueToday" :key="t.id" :task="t" :actions="actions" :today="today" />
          </ul>
        </section>

        <!-- 4. Conversa -->
        <section
          v-if="view.conversations.length"
          class="tl-sec"
          data-today-section="conversations"
          aria-labelledby="tl-conversations"
        >
          <h3 id="tl-conversations" class="tl-sec-head">
            Conversa <span class="tl-count">{{ view.conversationsTotal }}</span>
          </h3>
          <ul class="rows">
            <TodayItemRow
              v-for="c in view.conversations"
              :key="c.key"
              :kind="c.kind === 'MENTION' ? 'mention' : 'reply'"
              :to="c.link"
              :icon="c.kind === 'MENTION' ? AtSign : MessageSquare"
              :icon-tone="c.kind === 'MENTION' ? 'now' : ''"
              :title="c.excerpt || 'Comentário sem texto'"
              :busy="actions.pending.value.has(c.key)"
              @open="actions.openConversation(c)"
            >
              <template #meta>
                <span class="m-person">
                  <PersonAvatar :id="c.author.id" :name="c.author.name" :avatar-url="c.author.avatarUrl" :size="18" decorative />
                  <span>{{ c.author.name.split(' ')[0] }}</span>
                </span>
                <span>{{ c.kind === 'MENTION' ? 'mencionou você' : c.count > 1 ? `${c.count} respostas` : 'respondeu' }}</span>
                <span class="m-company" :title="`${c.taskTitle} (${c.companyName})`">em {{ c.taskTitle }}</span>
                <span class="m-num">{{ agoLabel(c.createdAt, now, today) }}</span>
              </template>
              <template #actions>
                <button type="button" class="act" :aria-label="`Abrir ${c.taskTitle} no comentário`" @click="actions.openConversation(c)">
                  Abrir
                </button>
                <button
                  type="button"
                  class="act act--icon"
                  :disabled="actions.pending.value.has(c.key)"
                  :aria-label="`Marcar como visto: ${c.excerpt}`"
                  title="Marcar como visto"
                  @click="actions.markSeen(c)"
                >
                  <Check :size="14" aria-hidden="true" />
                </button>
              </template>
            </TodayItemRow>
          </ul>
        </section>

        <!-- 5. Para aprovar (ala) -->
        <section v-if="view.approvals.length" class="tl-sec" data-today-section="approvals" aria-labelledby="tl-approvals">
          <h3 id="tl-approvals" class="tl-sec-head">
            Para aprovar <span class="tl-count">{{ view.approvalsTotal }}</span>
            <RouterLink
              v-if="view.approvalsTotal > view.approvals.length"
              to="/marketing/aprovacoes"
              class="tl-sec-more"
            >
              Ver todas
            </RouterLink>
          </h3>
          <ul class="rows">
            <TodayItemRow
              v-for="a in view.approvals"
              :key="a.id"
              kind="approval"
              :to="a.link"
              :icon="cardIcon(a.kind)"
              :title="a.title"
            >
              <template #meta>
                <span class="m-company">{{ a.brandName }}</span>
                <span v-if="a.person" class="m-person">
                  <PersonAvatar :id="a.person.id" :name="a.person.name" :avatar-url="a.person.avatarUrl" :size="18" decorative />
                  <span>{{ a.person.name.split(' ')[0] }}</span>
                </span>
                <span
                  v-if="publishLabel(a.publishAt, today, now)"
                  :class="publishLabel(a.publishAt, today, now)?.late ? 'm-late' : ''"
                >
                  {{ publishLabel(a.publishAt, today, now)?.text }}
                </span>
                <span v-else>{{ sinceLabel(a.updatedAt, today, 'esperando desde') }}</span>
              </template>
              <template #actions>
                <RouterLink :to="a.link" class="act" :aria-label="`Revisar ${a.title}`">Revisar</RouterLink>
              </template>
            </TodayItemRow>
          </ul>
        </section>

        <!-- 6. Financeiro -->
        <section v-if="view.finance.length" class="tl-sec" data-today-section="finance" aria-labelledby="tl-finance">
          <h3 id="tl-finance" class="tl-sec-head">
            Financeiro <span class="tl-count">{{ view.financeTotal }}</span>
            <RouterLink v-if="view.financeTotal > view.finance.length" :to="financeMoreLink" class="tl-sec-more">
              Ver todos
            </RouterLink>
          </h3>
          <ul class="rows">
            <template v-for="item in view.finance" :key="item.key">
              <TodayItemRow
                v-if="item.kind === 'payable'"
                kind="payable"
                :to="financeTo(item)"
                :icon="Receipt"
                :icon-tone="item.payable.lateDays > 0 ? 'late' : ''"
                :title="item.payable.description"
                :sub="item.payable.counterparty ?? ''"
                :busy="actions.pending.value.has(`payable:${item.payable.id}`)"
              >
                <template #meta>
                  <span class="m-company">{{ item.payable.companyName }}</span>
                  <span class="m-strong">{{ money(item.payable.amountCents) }}</span>
                  <span class="m-late">{{ dueLabel(-item.payable.lateDays, item.payable.dueDay) }}</span>
                </template>
                <template #actions>
                  <button
                    type="button"
                    class="act"
                    :disabled="actions.pending.value.has(`payable:${item.payable.id}`)"
                    :aria-label="`Marcar ${item.payable.description} como paga`"
                    @click="actions.pay(item.payable)"
                  >
                    <span class="act-label">Marcar como paga</span>
                    <span class="act-label-short" aria-hidden="true">Paga</span>
                  </button>
                  <RouterLink :to="item.payable.link" class="act">Abrir</RouterLink>
                </template>
              </TodayItemRow>

              <TodayItemRow
                v-else-if="item.kind === 'review'"
                kind="note-review"
                :to="financeTo(item)"
                :icon="FileCheck2"
                :title="`Nota de ${monthName(item.note.competence, today)}`"
                :sub="`de ${item.note.person.name}`"
              >
                <template #meta>
                  <span class="m-company">{{ item.note.companyName }}</span>
                  <span class="m-person">
                    <PersonAvatar :id="item.note.person.id" :name="item.note.person.name" :avatar-url="item.note.person.avatarUrl" :size="18" decorative />
                  </span>
                  <span class="m-strong">{{ money(item.note.amountCents) }}</span>
                  <span>{{ sinceLabel(item.note.sentAt, today) }}</span>
                </template>
                <template #actions>
                  <RouterLink :to="item.note.link" class="act" :aria-label="`Conferir a nota de ${item.note.person.name}`">Conferir</RouterLink>
                </template>
              </TodayItemRow>

              <TodayItemRow
                v-else
                :kind="item.mine.kind === 'REJECTED' ? 'my-note-rejected' : 'my-note-missing'"
                :to="financeTo(item)"
                :icon="item.mine.kind === 'REJECTED' ? FileX2 : FileUp"
                :icon-tone="item.mine.kind === 'REJECTED' || (item.mine.dueInDays ?? 0) < 0 ? 'late' : ''"
                :title="
                  item.mine.kind === 'REJECTED'
                    ? `Sua nota de ${monthName(item.mine.competence, today)} voltou para correção`
                    : `Sua nota de ${monthName(item.mine.competence, today)} ainda não foi enviada`
                "
              >
                <template #meta>
                  <span class="m-company">{{ item.mine.companyName }}</span>
                  <span v-if="item.mine.kind === 'REJECTED' && item.mine.reason" class="m-company" :title="item.mine.reason">
                    {{ item.mine.reason }}
                  </span>
                  <span
                    v-else-if="item.mine.dueInDays !== null"
                    :class="item.mine.dueInDays <= 0 ? 'm-late' : item.mine.dueInDays <= 2 ? 'm-soon' : ''"
                  >
                    {{ dueLabel(item.mine.dueInDays, item.mine.dueDate) }}
                  </span>
                </template>
                <template #actions>
                  <RouterLink :to="item.mine.link" class="act">
                    {{ item.mine.kind === 'REJECTED' ? 'Corrigir' : 'Enviar nota' }}
                  </RouterLink>
                </template>
              </TodayItemRow>
            </template>
          </ul>
        </section>

        <!-- 7. Agenda de hoje: some quando não sobra nada para hoje (o que já passou fica recolhido dentro dela). -->
        <section
          v-if="view.agenda.length"
          class="tl-sec"
          data-today-section="agenda"
          aria-labelledby="tl-agenda"
        >
          <h3 id="tl-agenda" class="tl-sec-head">
            Agenda de hoje <span class="tl-count">{{ view.agenda.length }}</span>
          </h3>
          <ul class="rows">
            <TodayItemRow
              v-for="m in view.agenda"
              :key="m.key"
              kind="meeting"
              :to="m.link"
              :icon="meetingIcon(m)"
              :title="m.title"
              :sub="m.withName ? `com ${m.withName}` : ''"
            >
              <template #meta>
                <span v-if="m.allDay" class="m-strong">Dia todo</span>
                <template v-else>
                  <span class="m-strong">{{ timeRange(m) }}</span>
                  <span v-if="m.key === view.nextKey" class="m-tag">Próxima</span>
                  <span :class="isLive(m, now) ? 'm-now' : ''">{{ meetingWhen(m, now) }}</span>
                </template>
                <span v-if="TYPE_LABEL[m.type]">{{ TYPE_LABEL[m.type] }}</span>
                <span v-if="m.location" class="m-person m-company" :title="m.location">
                  <component :is="locationIcon(m)" :size="12" aria-hidden="true" />
                  <span>{{ m.location }}</span>
                </span>
                <span v-if="m.companyName" class="m-company">{{ m.companyName }}</span>
              </template>
              <template #actions>
                <a
                  v-if="m.meetLink"
                  :href="m.meetLink"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="act"
                  :aria-label="`Entrar em ${m.title}`"
                >
                  <Video :size="14" aria-hidden="true" />
                  <span>Entrar</span>
                </a>
                <RouterLink :to="m.link" class="act">Abrir</RouterLink>
              </template>
            </TodayItemRow>
            <template v-if="showPast">
              <TodayItemRow
                v-for="m in view.agendaPast"
                :key="m.key"
                kind="meeting-past"
                :to="m.link"
                :icon="meetingIcon(m)"
                :title="m.title"
                :sub="m.withName ? `com ${m.withName}` : ''"
                past
              >
                <template #meta>
                  <span class="m-num">{{ timeRange(m) }}</span>
                  <span>já passou</span>
                </template>
              </TodayItemRow>
            </template>
          </ul>
          <button
            v-if="view.agendaPast.length"
            type="button"
            class="tl-more"
            :aria-expanded="showPast"
            @click="showPast = !showPast"
          >
            {{ showPast ? 'Esconder as que já passaram' : `Mostrar ${view.agendaPast.length} que já ${view.agendaPast.length === 1 ? 'passou' : 'passaram'}` }}
          </button>
        </section>

        <!-- 8. Em andamento -->
        <section v-if="view.doing.length" class="tl-sec" data-today-section="doing" aria-labelledby="tl-doing">
          <h3 id="tl-doing" class="tl-sec-head">
            Em andamento <span class="tl-count">{{ view.doing.length }}</span>
          </h3>
          <ul class="rows">
            <TodayTaskRow v-for="t in visible('doing', view.doing)" :key="t.id" :task="t" :actions="actions" :today="today" />
          </ul>
          <button
            v-if="view.doing.length > LIMIT && !expanded.has('doing')"
            type="button"
            class="tl-more"
            @click="expand('doing')"
          >
            Mostrar mais {{ view.doing.length - LIMIT }}
          </button>
        </section>

        <!-- A fila: o resto das tarefas da pessoa -->
        <template v-if="queue.length">
          <h3 class="tl-divider" data-today-section="queue">Sua fila</h3>
          <section
            v-for="g in queue"
            :key="g.key"
            class="tl-sec"
            :data-today-section="g.key"
            :aria-labelledby="`tl-q-${g.key}`"
          >
            <h3 :id="`tl-q-${g.key}`" class="tl-sec-head">
              {{ g.label }} <span class="tl-count">{{ g.items.length }}</span>
            </h3>
            <ul class="rows">
              <TodayTaskRow v-for="t in visible(g.key, g.items)" :key="t.id" :task="t" :actions="actions" :today="today" />
            </ul>
            <button
              v-if="g.items.length > LIMIT && !expanded.has(g.key)"
              type="button"
              class="tl-more"
              @click="expand(g.key)"
            >
              Mostrar mais {{ g.items.length - LIMIT }}
            </button>
          </section>
        </template>
        <RouterLink v-if="hiddenTasks" to="/board" class="tl-more">
          E mais {{ hiddenTasks }} no board
        </RouterLink>
      </div>
    </template>
  </section>
</template>

<style src="./today.css"></style>
