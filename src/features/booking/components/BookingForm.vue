<script setup lang="ts">
/**
 * "Seus dados" da página pública: nome, e-mail, telefone (quando o anfitrião
 * liga para o convidado), as perguntas do tipo, convidados extras e o assunto.
 *
 * A validação daqui é só para a pessoa não descobrir o erro depois do clique:
 * quem decide é o servidor, que confere as respostas contra as perguntas do
 * TIPO. Cada campo inválido diz o que falta embaixo dele, e o envio foca o
 * primeiro com problema.
 */
import { computed, nextTick, reactive, ref } from 'vue'
import { Loader2, Lock, Plus, TriangleAlert, X } from 'lucide-vue-next'
import type { BookingQuestion, CreateBookingInput } from '@/service/booking/booking-service'

const props = defineProps<{
  hostName: string
  questions: BookingQuestion[]
  maxGuests: number
  needsPhone: boolean
  /** Texto do canal do convite ("O convite com o link do Google Meet..."). */
  inviteHint: string
  submitting: boolean
  error: string | null
}>()

const emit = defineEmits<{
  submit: [input: Omit<CreateBookingInput, 'startAt' | 'timezone' | 'durationMin' | 'link'>]
}>()

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const form = reactive({ name: '', email: '', phone: '', notes: '' })
const answers = reactive<Record<string, string | string[]>>({})
const guests = ref<string[]>([])
const guestDraft = ref('')
const guestError = ref<string | null>(null)
const showGuests = ref(false)
const touched = ref(false)
const nameInput = ref<HTMLInputElement | null>(null)
const root = ref<HTMLFormElement | null>(null)

for (const q of props.questions) answers[q.id] = q.type === 'multi' ? [] : ''

function phoneOk(text: string) {
  const digits = text.replace(/\D/g, '').length
  return /^\+?[\d\s().-]+$/.test(text.trim()) && digits >= 8 && digits <= 15
}

function answerEmpty(q: BookingQuestion) {
  const v = answers[q.id]
  return Array.isArray(v) ? v.length === 0 : !String(v ?? '').trim()
}

const errors = computed(() => {
  const out: Record<string, string> = {}
  const name = form.name.trim().replace(/\s+/g, ' ')
  if (name.length < 2) out.name = 'Informe seu nome.'
  // A mesma regra do servidor: o nome vai no título do convite do Google.
  else if (name.length > 80) out.name = 'Nome muito longo: use até 80 caracteres.'
  else if (
    !/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} '’.,()&/-]*$/u.test(name) ||
    /[\p{L}\p{N}]\.\p{L}{2,}/u.test(name) ||
    /https?:|www|@/iu.test(name) ||
    /\p{N}{4,}/u.test(name)
  ) {
    // Mesma regra do servidor (`isPlainInviteeName`): sem link, domínio, "@" nem telefone.
    out.name = 'Use só o seu nome, sem link, e-mail ou telefone.'
  }
  if (!EMAIL.test(form.email.trim())) out.email = 'Confira o e-mail: é para ele que o convite vai.'
  if (props.needsPhone && !phoneOk(form.phone)) out.phone = 'Informe um telefone com DDD.'
  for (const q of props.questions) {
    if (q.required && answerEmpty(q)) out[q.id] = 'Resposta obrigatória.'
    else if (q.type === 'phone' && !answerEmpty(q) && !phoneOk(String(answers[q.id]))) {
      out[q.id] = 'Telefone inválido.'
    }
  }
  return out
})

const show = (key: string) => touched.value && !!errors.value[key]

function toggleMulti(id: string, option: string) {
  const list = (answers[id] as string[]) ?? []
  answers[id] = list.includes(option) ? list.filter((o) => o !== option) : [...list, option]
}

function addGuest() {
  const email = guestDraft.value.trim().replace(/[,;]+$/, '').toLowerCase()
  guestError.value = null
  if (!email) return
  if (!EMAIL.test(email)) {
    guestError.value = 'E-mail inválido.'
    return
  }
  if (email === form.email.trim().toLowerCase() || guests.value.includes(email)) {
    guestDraft.value = ''
    return
  }
  if (guests.value.length >= props.maxGuests) {
    guestError.value = `No máximo ${props.maxGuests} ${props.maxGuests === 1 ? 'convidado' : 'convidados'}.`
    return
  }
  guests.value = [...guests.value, email]
  guestDraft.value = ''
}

function onGuestKey(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
    event.preventDefault()
    addGuest()
  } else if (event.key === 'Backspace' && !guestDraft.value && guests.value.length) {
    guests.value = guests.value.slice(0, -1)
  }
}

async function submit() {
  touched.value = true
  if (guestDraft.value.trim()) addGuest()
  const keys = Object.keys(errors.value)
  if (keys.length) {
    await nextTick()
    root.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
    return
  }
  const cleanAnswers: Record<string, string | string[]> = {}
  for (const q of props.questions) {
    const v = answers[q.id]
    if (Array.isArray(v) ? v.length : String(v ?? '').trim()) cleanAnswers[q.id] = Array.isArray(v) ? v : String(v).trim()
  }
  emit('submit', {
    name: form.name.trim(),
    email: form.email.trim(),
    phone: props.needsPhone ? form.phone.trim() : undefined,
    notes: form.notes.trim() || undefined,
    answers: Object.keys(cleanAnswers).length ? cleanAnswers : undefined,
    guests: guests.value.length ? guests.value : undefined,
  })
}

defineExpose({ focus: () => nameInput.value?.focus({ preventScroll: true }) })
</script>

<template>
  <form ref="root" class="bf" novalidate @submit.prevent="submit">
    <label class="bk-field">
      <span class="bk-label">Nome</span>
      <input
        ref="nameInput"
        v-model="form.name"
        class="bk-input bk-input--lg"
        type="text"
        autocomplete="name"
        maxlength="80"
        :aria-invalid="show('name')"
        :disabled="submitting"
      />
      <small v-if="show('name')" class="bk-hint bk-hint--err">{{ errors.name }}</small>
    </label>

    <label class="bk-field">
      <span class="bk-label">E-mail</span>
      <input
        v-model="form.email"
        class="bk-input bk-input--lg"
        type="email"
        autocomplete="email"
        inputmode="email"
        maxlength="254"
        :aria-invalid="show('email')"
        :disabled="submitting"
      />
      <small v-if="show('email')" class="bk-hint bk-hint--err">{{ errors.email }}</small>
    </label>

    <label v-if="needsPhone" class="bk-field">
      <span class="bk-label">Telefone <span class="bk-label__opt">({{ hostName }} liga para este número)</span></span>
      <input
        v-model="form.phone"
        class="bk-input bk-input--lg"
        type="tel"
        autocomplete="tel"
        inputmode="tel"
        maxlength="30"
        placeholder="+55 11 98888-7777"
        :aria-invalid="show('phone')"
        :disabled="submitting"
      />
      <small v-if="show('phone')" class="bk-hint bk-hint--err">{{ errors.phone }}</small>
    </label>

    <!-- Perguntas do tipo -->
    <template v-for="q in questions" :key="q.id">
      <label v-if="q.type === 'short' || q.type === 'phone'" class="bk-field">
        <span class="bk-label">{{ q.label }} <span v-if="!q.required" class="bk-label__opt">(opcional)</span></span>
        <input
          v-model="answers[q.id] as string"
          class="bk-input bk-input--lg"
          :type="q.type === 'phone' ? 'tel' : 'text'"
          :inputmode="q.type === 'phone' ? 'tel' : undefined"
          :maxlength="q.type === 'phone' ? 30 : 300"
          :aria-invalid="show(q.id)"
          :disabled="submitting"
        />
        <small v-if="show(q.id)" class="bk-hint bk-hint--err">{{ errors[q.id] }}</small>
      </label>

      <label v-else-if="q.type === 'long'" class="bk-field">
        <span class="bk-label">{{ q.label }} <span v-if="!q.required" class="bk-label__opt">(opcional)</span></span>
        <textarea
          v-model="answers[q.id] as string"
          class="bk-input bk-input--lg"
          rows="3"
          maxlength="2000"
          :aria-invalid="show(q.id)"
          :disabled="submitting"
        />
        <small v-if="show(q.id)" class="bk-hint bk-hint--err">{{ errors[q.id] }}</small>
      </label>

      <fieldset v-else class="bk-field bf__group" :aria-invalid="show(q.id)" tabindex="-1">
        <legend class="bk-label">
          {{ q.label }} <span v-if="!q.required" class="bk-label__opt">(opcional)</span>
          <span v-if="q.type === 'multi'" class="bk-label__opt">· pode marcar mais de uma</span>
        </legend>
        <div class="bf__options">
          <label v-for="option in q.options" :key="option" class="bk-check">
            <input
              v-if="q.type === 'single'"
              type="radio"
              :name="`q-${q.id}`"
              :value="option"
              :checked="answers[q.id] === option"
              :disabled="submitting"
              @change="answers[q.id] = option"
            />
            <input
              v-else
              type="checkbox"
              :checked="(answers[q.id] as string[]).includes(option)"
              :disabled="submitting"
              @change="toggleMulti(q.id, option)"
            />
            <span>{{ option }}</span>
          </label>
        </div>
        <small v-if="show(q.id)" class="bk-hint bk-hint--err">{{ errors[q.id] }}</small>
      </fieldset>
    </template>

    <!-- Convidados extras -->
    <div v-if="maxGuests > 0" class="bk-field">
      <button
        v-if="!showGuests"
        type="button"
        class="bk-link bf__add-guests"
        :disabled="submitting"
        @click="showGuests = true"
      >
        <Plus :size="16" />
        Adicionar convidados
      </button>
      <template v-else>
        <span class="bk-label">
          Convidados <span class="bk-label__opt">(até {{ maxGuests }}, recebem o convite também)</span>
        </span>
        <div class="bf__guests bk-input" :aria-invalid="!!guestError">
          <span v-for="guest in guests" :key="guest" class="bk-chip bf__guest">
            {{ guest }}
            <button
              type="button"
              class="bf__guest-x"
              :aria-label="`Tirar ${guest}`"
              :disabled="submitting"
              @click="guests = guests.filter((g) => g !== guest)"
            >
              <X :size="12" />
            </button>
          </span>
          <input
            v-model="guestDraft"
            type="email"
            inputmode="email"
            autocomplete="off"
            aria-label="E-mail do convidado"
            :placeholder="guests.length ? '' : 'nome@empresa.com e Enter'"
            :disabled="submitting || guests.length >= maxGuests"
            @keydown="onGuestKey"
            @blur="addGuest"
          />
        </div>
        <small v-if="guestError" class="bk-hint bk-hint--err">{{ guestError }}</small>
      </template>
    </div>

    <label class="bk-field">
      <span class="bk-label">
        {{ questions.length ? 'Algo mais que ajude a preparar a reunião?' : 'O que você quer tratar?' }}
        <span class="bk-label__opt">(opcional)</span>
      </span>
      <textarea
        v-model="form.notes"
        class="bk-input bk-input--lg"
        rows="3"
        maxlength="2000"
        placeholder="Contexto que ajude a preparar a reunião"
        :disabled="submitting"
      />
    </label>

    <p v-if="error" class="bk-alert bk-alert--err" role="alert">
      <TriangleAlert :size="15" />
      <span>{{ error }}</span>
    </p>

    <button type="submit" class="bk-btn bk-btn--primary bk-btn--lg bk-btn--block press" :disabled="submitting">
      <Loader2 v-if="submitting" :size="16" class="bk-spin" />
      {{ submitting ? 'Confirmando...' : 'Confirmar reunião' }}
    </button>
    <p class="bf__privacy">
      <Lock :size="13" />
      {{ inviteHint }}
    </p>
  </form>
</template>

<style scoped>
.bf {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 480px;
}

.bf__group {
  margin: 0;
  padding: 0;
  border: none;
}

.bf__group:focus {
  outline: none;
}

.bf__options {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bf__add-guests {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  align-self: flex-start;
  font-size: 15px;
}

.bf .bf__guests {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  min-height: 50px;
  height: auto;
  padding: 7px 10px;
}

.bf__guests input {
  flex: 1;
  min-width: 160px;
  height: 34px;
  border: none;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 16px;
  outline: none;
}

.bf__guest {
  gap: 4px;
  padding-right: 4px;
}

.bf__guest-x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.bf__guest-x:hover {
  background: var(--pb-fill-strong, var(--surface-3));
}

.bf__privacy {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: -6px 0 0;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.45;
}

.bf__privacy :deep(svg) {
  flex-shrink: 0;
  margin-top: 2px;
}
</style>
