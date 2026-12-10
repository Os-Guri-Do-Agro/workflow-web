<script setup lang="ts">
/**
 * Criar/editar tipo de reunião (spec central/03). Cinco abas, na ordem em que
 * a pessoa pensa: o que é (nome, durações, link, cor), onde acontece, o que
 * perguntar e quem mais vem, as regras de agenda, e o que acontece depois de
 * marcar (lembretes e redirecionamento). Tudo já nasce com padrões bons: um
 * tipo novo funciona só com o nome.
 *
 * Erro de validação local acende um ponto vermelho na aba que precisa de
 * atenção; o erro do servidor aparece no pé, valendo para qualquer aba.
 */
import { computed, reactive, ref, watch } from 'vue'
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { TAG_COLOR_KEYS } from '@/components/ui/tag-palette'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import type {
  BookingEventType,
  EventTypeInput,
  LocationKind,
  QuestionInput,
  QuestionType,
} from '@/service/booking/booking-service'
import { useBookingSettings } from '../../composables/useBookingSettings'
import { formatDuration } from '../../booking-time'
import { LOCATION_OPTIONS, reminderLabel } from '../../booking-calendly'

const props = defineProps<{ eventType: BookingEventType | null; pageSlug: string }>()
const open = defineModel<boolean>({ required: true })

const { createEventType, updateEventType } = useBookingSettings()
const { success: showSuccess } = useToast()

type Tab = 'geral' | 'local' | 'form' | 'regras' | 'depois'
const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'geral', label: 'Geral' },
  { key: 'local', label: 'Local' },
  { key: 'form', label: 'Formulário' },
  { key: 'regras', label: 'Regras' },
  { key: 'depois', label: 'Depois de marcar' },
]

const DURATIONS = [15, 20, 30, 45, 60, 90, 120]
const STEPS = [10, 15, 20, 30, 60]
const BUFFERS = [0, 5, 10, 15, 30, 60]
const NOTICES = [0, 60, 120, 240, 720, 1440, 2880]
const HORIZONS = [7, 14, 30, 60, 90, 180]
const CUTOFFS = [0, 60, 120, 240, 720, 1440, 2880, 10080]
const REMINDERS = [10, 30, 60, 120, 1440, 2880, 10080]
const MAX_QUESTIONS = 10

const COLOR_NAMES: Record<string, string> = {
  slate: 'Cinza',
  blue: 'Azul',
  cyan: 'Ciano',
  teal: 'Verde-água',
  green: 'Verde',
  lime: 'Lima',
  amber: 'Âmbar',
  orange: 'Laranja',
  red: 'Vermelho',
  pink: 'Rosa',
  purple: 'Roxo',
  indigo: 'Índigo',
}

const QUESTION_TYPES: Array<{ label: string; value: QuestionType }> = [
  { label: 'Texto curto', value: 'short' },
  { label: 'Texto longo', value: 'long' },
  { label: 'Escolha única', value: 'single' },
  { label: 'Múltipla escolha', value: 'multi' },
  { label: 'Telefone', value: 'phone' },
]

function noticeLabel(min: number) {
  if (min === 0) return 'Sem antecedência mínima'
  if (min < 1440) return `${min / 60} h antes`
  return `${min / 1440} ${min === 1440 ? 'dia' : 'dias'} antes`
}

function cutoffItemLabel(min: number) {
  if (min === 0) return 'Até a reunião começar'
  return `Até ${reminderLabel(min)}`
}

/**
 * Opções do select + o valor atual quando ele não está na lista (tipo criado
 * pela API com 25 min, por exemplo): sem isso o select mostraria vazio e o
 * próximo salvar trocaria o valor sem a pessoa ter mexido.
 */
function options(values: number[], current: number, label: (n: number) => string) {
  const all = values.includes(current) ? values : [...values, current].sort((a, b) => a - b)
  return all.map((value) => ({ label: label(value), value }))
}

interface QuestionDraft extends QuestionInput {
  key: string
  options: string[]
}

let keySeq = 0
const newKey = () => `k${++keySeq}`

const form = reactive({
  title: '',
  slug: '',
  description: '',
  durations: [30] as number[],
  durationMin: 30,
  color: null as string | null,
  locationKind: 'google_meet' as LocationKind,
  locationValue: '',
  questions: [] as QuestionDraft[],
  maxGuests: 0,
  slotStepMin: 30,
  bufferBeforeMin: 0,
  bufferAfterMin: 0,
  minNoticeMin: 240,
  maxDaysAhead: 60,
  dailyLimit: '' as string,
  inviteeCutoffMin: 0,
  secret: false,
  reminders: [1440, 60] as number[],
  redirectUrl: '',
  redirectPassParams: false,
})

const tab = ref<Tab>('geral')
const slugTouched = ref(false)
const error = ref<string | null>(null)
const tried = ref(false)

const isEdit = computed(() => !!props.eventType)
const saving = computed(() => createEventType.isPending.value || updateEventType.isPending.value)

const durationChoices = computed(() => [...new Set([...DURATIONS, ...form.durations])].sort((a, b) => a - b))
const defaultItems = computed(() => form.durations.map((d) => ({ label: formatDuration(d), value: d })))
const stepItems = computed(() => options(STEPS, form.slotStepMin, (m) => `A cada ${formatDuration(m)}`))
const bufferBeforeItems = computed(() =>
  options(BUFFERS, form.bufferBeforeMin, (m) => (m ? formatDuration(m) : 'Nenhuma')),
)
const bufferAfterItems = computed(() =>
  options(BUFFERS, form.bufferAfterMin, (m) => (m ? formatDuration(m) : 'Nenhuma')),
)
const noticeItems = computed(() => options(NOTICES, form.minNoticeMin, noticeLabel))
const horizonItems = computed(() => options(HORIZONS, form.maxDaysAhead, (d) => `Até ${d} dias à frente`))
const cutoffItems = computed(() => options(CUTOFFS, form.inviteeCutoffMin, cutoffItemLabel))
/** Acima disso a tela avisa (o máximo continua 10; auditoria de 10/12, M1). */
const RECOMMENDED_MAX_GUESTS = 3
const guestItems = computed(() =>
  Array.from({ length: 11 }, (_, n) => ({
    label:
      n === 0
        ? 'Não permitir'
        : `Até ${n} ${n === 1 ? 'convidado' : 'convidados'}${n === RECOMMENDED_MAX_GUESTS ? ' (recomendado)' : ''}`,
    value: n,
  })),
)
const reminderChoices = computed(() => [...new Set([...REMINDERS, ...form.reminders])].sort((a, b) => a - b))

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

watch(open, (isOpen) => {
  if (!isOpen) return
  const t = props.eventType
  error.value = null
  tried.value = false
  tab.value = 'geral'
  slugTouched.value = !!t
  const durations = t?.durationOptions?.length ? t.durationOptions : [t?.durationMin ?? 30]
  Object.assign(form, {
    title: t?.title ?? '',
    slug: t?.slug ?? '',
    description: t?.description ?? '',
    durations: [...durations],
    durationMin: t?.durationMin ?? 30,
    color: t?.color ?? null,
    locationKind: t?.locationKind ?? 'google_meet',
    locationValue: t?.locationValue ?? '',
    questions: (t?.questions ?? []).map((q) => ({ ...q, key: newKey(), options: [...(q.options ?? [])] })),
    maxGuests: t?.maxGuests ?? 0,
    slotStepMin: t?.slotStepMin ?? 30,
    bufferBeforeMin: t?.bufferBeforeMin ?? 0,
    bufferAfterMin: t?.bufferAfterMin ?? 0,
    minNoticeMin: t?.minNoticeMin ?? 240,
    maxDaysAhead: t?.maxDaysAhead ?? 60,
    dailyLimit: t?.dailyLimit ? String(t.dailyLimit) : '',
    inviteeCutoffMin: t?.inviteeCutoffMin ?? 0,
    secret: t?.secret ?? false,
    reminders: [...(t?.reminderOffsets ?? [1440, 60])],
    redirectUrl: t?.redirectUrl ?? '',
    redirectPassParams: t?.redirectPassParams ?? false,
  })
})

watch(
  () => form.title,
  (title) => {
    if (!slugTouched.value) form.slug = slugify(title)
  },
)

function toggleDuration(d: number) {
  if (form.durations.includes(d)) {
    if (form.durations.length === 1) return
    form.durations = form.durations.filter((x) => x !== d)
    if (form.durationMin === d) form.durationMin = form.durations[0]!
  } else {
    if (form.durations.length >= 6) return
    form.durations = [...form.durations, d].sort((a, b) => a - b)
    if (form.durations.length === 1) form.durationMin = d
  }
}

function toggleReminder(m: number) {
  if (form.reminders.includes(m)) form.reminders = form.reminders.filter((x) => x !== m)
  else if (form.reminders.length < 5) form.reminders = [...form.reminders, m]
}

// ─── Perguntas ──────────────────────────────────────────────────────────────

function addQuestion() {
  if (form.questions.length >= MAX_QUESTIONS) return
  form.questions.push({ key: newKey(), label: '', type: 'short', required: false, options: [] })
}

function moveQuestion(index: number, delta: number) {
  const target = index + delta
  if (target < 0 || target >= form.questions.length) return
  const list = [...form.questions]
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item!)
  form.questions = list
}

function setQuestionType(q: QuestionDraft, type: QuestionType) {
  q.type = type
  if ((type === 'single' || type === 'multi') && !q.options.length) q.options = ['', '']
}

const isChoice = (q: QuestionDraft) => q.type === 'single' || q.type === 'multi'

// ─── Validação local ────────────────────────────────────────────────────────

const PHONE = /^\+?[\d\s().-]+$/

const problems = computed(() => {
  const out: Partial<Record<Tab, string>> = {}
  if (!form.title.trim()) out.geral = 'Dê um nome ao tipo de reunião.'
  const value = form.locationValue.trim()
  if (form.locationKind === 'phone_host') {
    const digits = value.replace(/\D/g, '').length
    if (!PHONE.test(value) || digits < 8 || digits > 15) out.local = 'Informe o seu telefone com DDD.'
  } else if (form.locationKind === 'in_person' && value.length < 3) {
    out.local = 'Informe o endereço da reunião.'
  } else if (form.locationKind === 'custom_link' && !/^https:\/\/[^\s/]+\.[^\s]+$/.test(value)) {
    out.local = 'O link precisa começar com https://.'
  }
  for (const [i, q] of form.questions.entries()) {
    if (!q.label.trim()) {
      out.form = `Escreva a pergunta ${i + 1}.`
      break
    }
    if (isChoice(q) && !q.options.some((o) => o.trim())) {
      out.form = `A pergunta ${i + 1} precisa de pelo menos uma opção.`
      break
    }
  }
  if (form.redirectUrl.trim() && !/^https:\/\/[^\s/]+\.[^\s]+/.test(form.redirectUrl.trim())) {
    out.depois = 'O endereço de destino precisa começar com https://.'
  }
  return out
})

const dailyLimitValue = computed(() => {
  const n = Number.parseInt(form.dailyLimit, 10)
  return Number.isFinite(n) && n > 0 ? Math.min(n, 50) : null
})

async function save() {
  tried.value = true
  const firstProblem = TABS.find((t) => problems.value[t.key])
  if (firstProblem) {
    tab.value = firstProblem.key
    return
  }
  error.value = null
  const needsValue = form.locationKind === 'phone_host' || form.locationKind === 'in_person' || form.locationKind === 'custom_link'
  const input: EventTypeInput = {
    title: form.title.trim(),
    slug: form.slug.trim() || undefined,
    description: form.description.trim() || null,
    durationMin: form.durationMin,
    durationOptions: form.durations.length > 1 ? form.durations : [],
    color: form.color,
    locationKind: form.locationKind,
    locationValue: needsValue ? form.locationValue.trim() : null,
    questions: form.questions.map((q) => ({
      id: q.id,
      label: q.label.trim(),
      type: q.type,
      required: q.required,
      ...(isChoice(q) ? { options: q.options.map((o) => o.trim()).filter(Boolean) } : {}),
    })),
    maxGuests: form.maxGuests,
    slotStepMin: form.slotStepMin,
    bufferBeforeMin: form.bufferBeforeMin,
    bufferAfterMin: form.bufferAfterMin,
    minNoticeMin: form.minNoticeMin,
    maxDaysAhead: form.maxDaysAhead,
    dailyLimit: dailyLimitValue.value,
    inviteeCutoffMin: form.inviteeCutoffMin,
    secret: form.secret,
    reminderOffsets: [...form.reminders].sort((a, b) => b - a),
    redirectUrl: form.redirectUrl.trim() || null,
    redirectPassParams: form.redirectPassParams,
  }
  try {
    if (props.eventType) {
      await updateEventType.mutateAsync({ id: props.eventType.id, input })
      showSuccess('Tipo de reunião atualizado')
    } else {
      await createEventType.mutateAsync(input)
      showSuccess('Tipo de reunião criado')
    }
    open.value = false
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Não foi possível salvar.')
  }
}
</script>

<template>
  <AppDialog
    v-model="open"
    :label="isEdit ? 'Editar tipo de reunião' : 'Novo tipo de reunião'"
    size="lg"
    :loading="saving"
    persistent
  >
    <form class="bk-dialog et" @submit.prevent="save">
      <header class="bk-dialog__head">
        <h2>{{ isEdit ? 'Editar tipo de reunião' : 'Novo tipo de reunião' }}</h2>
        <button type="button" class="bk-icon-btn" aria-label="Fechar" :disabled="saving" @click="open = false">
          <X :size="16" />
        </button>
      </header>

      <nav class="bk-tabs et__tabs" role="tablist" aria-label="Seções do tipo de reunião">
        <button
          v-for="t in TABS"
          :key="t.key"
          type="button"
          role="tab"
          class="bk-tab"
          :class="{ 'is-active': tab === t.key }"
          :aria-selected="tab === t.key"
          @click="tab = t.key"
        >
          {{ t.label }}
          <span v-if="tried && problems[t.key]" class="bk-tab__dot" aria-label="precisa de atenção" />
        </button>
      </nav>

      <div class="bk-dialog__body et__body" role="tabpanel">
        <!-- Geral -->
        <template v-if="tab === 'geral'">
          <label class="bk-field">
            <span class="bk-label">Nome</span>
            <input
              v-model="form.title"
              class="bk-input"
              maxlength="80"
              placeholder="Ex.: Reunião de alinhamento"
              :aria-invalid="tried && !!problems.geral"
            />
            <small v-if="tried && problems.geral" class="bk-hint bk-hint--err">{{ problems.geral }}</small>
          </label>

          <div class="bk-field">
            <span id="et-duration" class="bk-label">
              Durações <span class="bk-label__opt">(o convidado escolhe quando houver mais de uma)</span>
            </span>
            <div class="bk-choices" role="group" aria-labelledby="et-duration">
              <button
                v-for="d in durationChoices"
                :key="d"
                type="button"
                class="bk-choice"
                :class="{ 'is-active': form.durations.includes(d) }"
                :aria-pressed="form.durations.includes(d)"
                @click="toggleDuration(d)"
              >
                {{ formatDuration(d) }}
              </button>
            </div>
          </div>

          <div v-if="form.durations.length > 1" class="bk-field et__narrow">
            <span class="bk-label">Já vem escolhida</span>
            <AppSelect v-model="form.durationMin" :items="defaultItems" label="Duração pré-escolhida" />
          </div>

          <label class="bk-field">
            <span class="bk-label">Link</span>
            <span class="bk-affix">
              <span class="bk-affix__prefix">…/{{ pageSlug }}/</span>
              <input v-model="form.slug" type="text" spellcheck="false" maxlength="60" @input="slugTouched = true" />
            </span>
          </label>

          <label class="bk-field">
            <span class="bk-label">Descrição <span class="bk-label__opt">(aparece para quem vai marcar)</span></span>
            <textarea
              v-model="form.description"
              class="bk-input"
              rows="3"
              maxlength="2000"
              placeholder="O que vai ser tratado, o que preparar antes..."
            />
          </label>

          <div class="bk-field">
            <span id="et-color" class="bk-label">Cor <span class="bk-label__opt">(marca o tipo nas listas)</span></span>
            <div class="et__colors" role="radiogroup" aria-labelledby="et-color">
              <button
                type="button"
                role="radio"
                class="bk-choice et__color-auto"
                :class="{ 'is-active': form.color === null }"
                :aria-checked="form.color === null"
                @click="form.color = null"
              >
                Automática
              </button>
              <button
                v-for="key in TAG_COLOR_KEYS"
                :key="key"
                type="button"
                role="radio"
                class="et__color"
                :class="{ 'is-active': form.color === key }"
                :style="{ '--swatch': `var(--tag-${key})` }"
                :aria-checked="form.color === key"
                :aria-label="COLOR_NAMES[key] ?? key"
                :title="COLOR_NAMES[key] ?? key"
                @click="form.color = key"
              />
            </div>
          </div>
        </template>

        <!-- Local -->
        <template v-else-if="tab === 'local'">
          <div class="bk-field">
            <span id="et-location" class="bk-label">Onde a reunião acontece</span>
            <div class="et__locations" role="radiogroup" aria-labelledby="et-location">
              <label v-for="opt in LOCATION_OPTIONS" :key="opt.kind" class="bk-check">
                <input v-model="form.locationKind" type="radio" name="et-location" :value="opt.kind" />
                <span>
                  {{ opt.label }}
                  <span class="bk-check__sub">{{ opt.hint }}</span>
                </span>
              </label>
            </div>
          </div>

          <label v-if="form.locationKind === 'phone_host'" class="bk-field">
            <span class="bk-label">Seu telefone</span>
            <input
              v-model="form.locationValue"
              class="bk-input"
              type="tel"
              inputmode="tel"
              maxlength="30"
              placeholder="+55 11 98888-7777"
              :aria-invalid="tried && !!problems.local"
            />
          </label>
          <label v-else-if="form.locationKind === 'in_person'" class="bk-field">
            <span class="bk-label">Endereço</span>
            <input
              v-model="form.locationValue"
              class="bk-input"
              maxlength="300"
              placeholder="Rua, número, sala, cidade"
              :aria-invalid="tried && !!problems.local"
            />
          </label>
          <label v-else-if="form.locationKind === 'custom_link'" class="bk-field">
            <span class="bk-label">Link da sala</span>
            <input
              v-model="form.locationValue"
              class="bk-input"
              type="url"
              inputmode="url"
              maxlength="500"
              placeholder="https://zoom.us/j/..."
              :aria-invalid="tried && !!problems.local"
            />
          </label>
          <small v-if="tried && problems.local" class="bk-hint bk-hint--err">{{ problems.local }}</small>
          <p class="bk-hint">
            {{
              form.locationKind === 'google_meet'
                ? 'O Google cria a sala do Meet e manda o link no convite.'
                : 'Sem sala do Meet: o local vai no convite do Google e só aparece para quem marcou.'
            }}
          </p>
        </template>

        <!-- Formulário -->
        <template v-else-if="tab === 'form'">
          <p class="bk-hint et__lead">
            Nome e e-mail são sempre pedidos. O campo "O que você quer tratar?" continua, opcional.
          </p>

          <div v-if="!form.questions.length" class="et__empty">
            Nenhuma pergunta extra. Pergunte o que ajuda a preparar a reunião (empresa, objetivo, telefone).
          </div>

          <ol v-else class="et__questions">
            <li v-for="(q, i) in form.questions" :key="q.key" class="et__question">
              <div class="et__q-head">
                <span class="et__q-num">{{ i + 1 }}</span>
                <input
                  v-model="q.label"
                  class="bk-input et__q-label"
                  maxlength="200"
                  :placeholder="`Pergunta ${i + 1}`"
                  :aria-label="`Texto da pergunta ${i + 1}`"
                  :aria-invalid="tried && !q.label.trim()"
                />
                <div class="et__q-actions">
                  <button type="button" class="bk-icon-btn" :disabled="i === 0" :aria-label="`Subir a pergunta ${i + 1}`" @click="moveQuestion(i, -1)">
                    <ArrowUp :size="14" />
                  </button>
                  <button
                    type="button"
                    class="bk-icon-btn"
                    :disabled="i === form.questions.length - 1"
                    :aria-label="`Descer a pergunta ${i + 1}`"
                    @click="moveQuestion(i, 1)"
                  >
                    <ArrowDown :size="14" />
                  </button>
                  <button
                    type="button"
                    class="bk-icon-btn bk-icon-btn--danger"
                    :aria-label="`Tirar a pergunta ${i + 1}`"
                    @click="form.questions.splice(i, 1)"
                  >
                    <Trash2 :size="14" />
                  </button>
                </div>
              </div>
              <div class="et__q-meta">
                <div class="et__q-type">
                  <AppSelect
                    :model-value="q.type"
                    :items="QUESTION_TYPES"
                    density="compact"
                    :label="`Tipo de resposta da pergunta ${i + 1}`"
                    @update:model-value="setQuestionType(q, $event as QuestionType)"
                  />
                </div>
                <label class="et__q-required">
                  <input v-model="q.required" type="checkbox" />
                  Obrigatória
                </label>
              </div>
              <div v-if="isChoice(q)" class="et__options">
                <div v-for="(_, oi) in q.options" :key="oi" class="et__option">
                  <input
                    v-model="q.options[oi]"
                    class="bk-input"
                    maxlength="100"
                    :placeholder="`Opção ${oi + 1}`"
                    :aria-label="`Opção ${oi + 1} da pergunta ${i + 1}`"
                  />
                  <button
                    type="button"
                    class="bk-icon-btn"
                    :disabled="q.options.length <= 1"
                    :aria-label="`Tirar a opção ${oi + 1}`"
                    @click="q.options.splice(oi, 1)"
                  >
                    <X :size="14" />
                  </button>
                </div>
                <button
                  v-if="q.options.length < 20"
                  type="button"
                  class="bk-link et__add-option"
                  @click="q.options.push('')"
                >
                  <Plus :size="13" />
                  Opção
                </button>
              </div>
            </li>
          </ol>
          <small v-if="tried && problems.form" class="bk-hint bk-hint--err">{{ problems.form }}</small>

          <button
            type="button"
            class="bk-btn bk-btn--sm et__add"
            :disabled="form.questions.length >= MAX_QUESTIONS"
            @click="addQuestion"
          >
            <Plus :size="14" />
            {{ form.questions.length >= MAX_QUESTIONS ? 'Limite de 10 perguntas' : 'Adicionar pergunta' }}
          </button>

          <div class="bk-field et__narrow et__guests">
            <span class="bk-label">Convidados extras</span>
            <AppSelect v-model="form.maxGuests" :items="guestItems" label="Convidados extras" />
            <span class="bk-hint">Quem marca pode trazer outras pessoas; elas entram no convite do Google.</span>
            <span v-if="form.maxGuests > RECOMMENDED_MAX_GUESTS" class="bk-hint bk-hint--err" data-guests-warning>
              Cada convidado extra recebe um convite do Google em seu nome. Com mais de {{ RECOMMENDED_MAX_GUESTS }},
              qualquer pessoa com o link pode mandar convites seus para muitos e-mails de uma vez.
            </span>
          </div>
        </template>

        <!-- Regras -->
        <template v-else-if="tab === 'regras'">
          <div class="et-grid">
            <div class="bk-field">
              <span class="bk-label">Horários oferecidos</span>
              <AppSelect v-model="form.slotStepMin" :items="stepItems" label="Intervalo entre horários" />
              <span class="bk-hint">09:00, 09:30, 10:00… com "a cada 30 min".</span>
            </div>
            <div class="bk-field">
              <span class="bk-label">Antecedência mínima</span>
              <AppSelect v-model="form.minNoticeMin" :items="noticeItems" label="Antecedência mínima" />
            </div>
            <div class="bk-field">
              <span class="bk-label">Folga antes</span>
              <AppSelect v-model="form.bufferBeforeMin" :items="bufferBeforeItems" label="Folga antes" />
            </div>
            <div class="bk-field">
              <span class="bk-label">Folga depois</span>
              <AppSelect v-model="form.bufferAfterMin" :items="bufferAfterItems" label="Folga depois" />
            </div>
            <div class="bk-field">
              <span class="bk-label">Janela de agendamento</span>
              <AppSelect v-model="form.maxDaysAhead" :items="horizonItems" label="Janela de agendamento" />
            </div>
            <label class="bk-field">
              <span class="bk-label">Máximo por dia</span>
              <input
                v-model="form.dailyLimit"
                class="bk-input"
                type="number"
                min="1"
                max="50"
                inputmode="numeric"
                placeholder="Sem limite"
              />
            </label>
            <div class="bk-field">
              <span class="bk-label">Convidado remarca ou cancela</span>
              <AppSelect v-model="form.inviteeCutoffMin" :items="cutoffItems" label="Prazo do convidado" />
              <span class="bk-hint">Pelo link do convite. Você sempre pode, pelo painel.</span>
            </div>
          </div>
          <p class="bk-hint">
            As folgas valem contra qualquer compromisso da sua agenda, não só contra outras reuniões desta página.
          </p>
          <label class="bk-check et__secret">
            <input v-model="form.secret" type="checkbox" />
            <span>
              Secreto
              <span class="bk-check__sub">Fica fora da sua página; só abre por quem tiver o link direto ou um link de uso único.</span>
            </span>
          </label>
        </template>

        <!-- Depois de marcar -->
        <template v-else>
          <div class="bk-field">
            <span id="et-reminders" class="bk-label">
              Lembrete por e-mail ao convidado <span class="bk-label__opt">(até 5, com o link de remarcar)</span>
            </span>
            <div class="bk-choices" role="group" aria-labelledby="et-reminders">
              <button
                v-for="m in reminderChoices"
                :key="m"
                type="button"
                class="bk-choice bk-choice--soft"
                :class="{ 'is-active': form.reminders.includes(m) }"
                :aria-pressed="form.reminders.includes(m)"
                :disabled="!form.reminders.includes(m) && form.reminders.length >= 5"
                @click="toggleReminder(m)"
              >
                {{ reminderLabel(m) }}
              </button>
            </div>
            <span class="bk-hint">
              {{ form.reminders.length ? 'Você recebe um aviso no celular junto.' : 'Sem lembrete do Nevo: fica só o do Google.' }}
            </span>
          </div>

          <label class="bk-field">
            <span class="bk-label">Depois de confirmar, levar para <span class="bk-label__opt">(opcional)</span></span>
            <input
              v-model="form.redirectUrl"
              class="bk-input"
              type="url"
              inputmode="url"
              maxlength="500"
              placeholder="https://suaempresa.com/obrigado"
              :aria-invalid="tried && !!problems.depois"
            />
            <small v-if="tried && problems.depois" class="bk-hint bk-hint--err">{{ problems.depois }}</small>
            <span v-else class="bk-hint">Sem endereço, o convidado fica na confirmação do Nevo.</span>
          </label>
          <label class="bk-check" :class="{ 'et__muted': !form.redirectUrl.trim() }">
            <input v-model="form.redirectPassParams" type="checkbox" :disabled="!form.redirectUrl.trim()" />
            <span>
              Repassar nome, e-mail e horário
              <span class="bk-check__sub">Parâmetros invitee_full_name, invitee_email, event_start_time, event_end_time e event_type_name.</span>
            </span>
          </label>
        </template>

        <p v-if="error" class="bk-alert bk-alert--err" role="alert">{{ error }}</p>
      </div>

      <footer class="bk-dialog__foot">
        <button type="button" class="bk-btn" :disabled="saving" @click="open = false">Cancelar</button>
        <button type="submit" class="bk-btn bk-btn--primary" :disabled="saving">
          <Loader2 v-if="saving" :size="14" class="bk-spin" />
          {{ isEdit ? 'Salvar' : 'Criar' }}
        </button>
      </footer>
    </form>
  </AppDialog>
</template>

<style scoped>
.et__tabs {
  padding: 0 20px;
}

.et__body {
  min-height: 360px;
  padding-top: 18px;
}

.et__narrow {
  max-width: 280px;
}

.et-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.et__colors {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.et__color-auto {
  min-height: 30px;
}

.et__color {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 50%;
  background: var(--swatch);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 12%, transparent);
  cursor: pointer;
}

.et__color.is-active {
  border-color: var(--surface);
  box-shadow: 0 0 0 2px var(--text);
}

.et__color:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.et__locations {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}

.et__lead {
  margin: 0;
}

.et__empty {
  padding: 16px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.et__questions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.et__question {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}

.et__q-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.et__q-num {
  flex-shrink: 0;
  width: 20px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.et__q-label {
  flex: 1;
  min-width: 0;
}

.et__q-actions {
  display: flex;
  gap: 2px;
}

.et__q-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 16px;
  padding-left: 28px;
}

.et__q-type {
  width: 200px;
}

.et__q-required {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-2);
  font-size: 12.5px;
  cursor: pointer;
}

.et__q-required input {
  accent-color: var(--accent);
}

.et__options {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-left: 28px;
}

.et__option {
  display: flex;
  align-items: center;
  gap: 6px;
}

.et__add-option {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  font-size: 12.5px;
}

.et__add {
  align-self: flex-start;
}

.et__guests {
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

.et__secret {
  margin-top: 4px;
}

.et__muted {
  opacity: 0.6;
}

@media (max-width: 560px) {
  .et__tabs {
    padding: 0 12px;
  }

  .et-grid,
  .et__locations {
    grid-template-columns: 1fr;
  }

  .et__q-meta,
  .et__options {
    padding-left: 0;
  }

  .et__q-type {
    width: 100%;
  }
}
</style>
