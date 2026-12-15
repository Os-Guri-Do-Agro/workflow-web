<script setup lang="ts">
/**
 * `/agendar/:slug/:eventSlug` — escolher horário, se identificar, confirmar.
 *
 * Três passos na mesma rota (`pick` → `form` → `done`), sem query string: o
 * horário escolhido não é algo que faça sentido compartilhar ou recarregar, e
 * um F5 no meio volta ao calendário com horários FRESCOS, que é o certo.
 *
 * Query aceitas: `link` (link de uso único), `embed=1` e `theme` (incorporada
 * num site, spec central/03, C10).
 *
 * Erros do POST têm destinos diferentes porque pedem ações diferentes:
 * - 409 (horário tomado): volta ao calendário recarregado, com o aviso.
 * - 410 (link de uso único gasto ou expirado): estado de link encerrado.
 * - 429 (limite por e-mail) e 503 (Google fora): ficam no formulário para
 *   tentar de novo sem redigitar.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import axios from 'axios'
import {
  ChevronLeft,
  CalendarCheck2,
  CalendarOff,
  Check,
  ExternalLink,
  Globe,
  Link2Off,
  Ticket,
  TriangleAlert,
  Video,
} from 'lucide-vue-next'
import { bookingErrorMessage } from '../booking-errors'
import {
  publicBookingService,
  type CreateBookingInput,
  type PublicBooking,
  type PublicEventTypeView,
} from '@/service/booking/booking-service'
import PublicBookingFrame from '../components/PublicBookingFrame.vue'
import BookingSteps from '../components/BookingSteps.vue'
import SlotPicker from '../components/SlotPicker.vue'
import BookingSummary from '../components/BookingSummary.vue'
import BookingForm from '../components/BookingForm.vue'
import AddToCalendar from '../components/AddToCalendar.vue'
import { useInviteeTimezone } from '../composables/useInviteeTimezone'
import { formatDayOf, formatDuration, formatTimeRange, zoneLabel } from '../booking-time'
import { cutoffLabel, durationsLabel, embedModeOf, embedQuery, postToHost, themeOf, typeColor } from '../booking-calendly'

const route = useRoute()
const slug = String(route.params.slug ?? '')
const eventSlug = String(route.params.eventSlug ?? '')
const linkToken = typeof route.query.link === 'string' ? route.query.link : undefined
const embedMode = embedModeOf(route.query)
/** Em qualquer iframe do script: link de gerenciar abre em aba nova etc. */
const embed = embedMode !== null
const forceTheme = themeOf(route.query)

const info = ref<PublicEventTypeView | null>(null)
const loadError = ref<string | null>(null)
const linkGone = ref(false)
const loading = ref(true)

const timezone = useInviteeTimezone()
const step = ref<'pick' | 'form' | 'done'>('pick')
const chosen = ref<string | null>(null)
const notice = ref<string | null>(null)
const picker = ref<InstanceType<typeof SlotPicker> | null>(null)
const formRef = ref<InstanceType<typeof BookingForm> | null>(null)

const submitting = ref(false)
const formError = ref<string | null>(null)
const booking = ref<PublicBooking | null>(null)
const redirecting = ref<string | null>(null)
let redirectTimer: ReturnType<typeof setTimeout> | null = null

const type = computed(() => info.value?.eventType ?? null)
const durations = computed(() => type.value?.durations?.length ? type.value.durations : [type.value?.durationMin ?? 30])
const duration = ref<number | null>(null)
const chosenDuration = computed(() => duration.value ?? type.value?.durationMin ?? 30)
const color = computed(() => (type.value ? typeColor(type.value) : null))
const locationKind = computed(() => type.value?.location?.kind ?? 'google_meet')

/**
 * "Outros tipos de reunião" só aparece para quem veio da lista. Quem chegou
 * pelo link direto do tipo (o caso comum) não tem lista para onde voltar, e
 * numa página de um tipo só a lista devolveria para cá mesmo.
 */
const backState = window.history.state as { back?: unknown } | null
const cameFromList =
  !linkToken &&
  typeof backState?.back === 'string' &&
  /^\/agendar\/[^/]+\/?$/.test(backState.back.split('?')[0]!)

const endOfChosen = computed(() =>
  chosen.value ? new Date(Date.parse(chosen.value) + chosenDuration.value * 60_000).toISOString() : '',
)

const inviteHint = computed(() => {
  const host = info.value?.host.name ?? ''
  if (locationKind.value === 'google_meet') return `Seus dados vão só para ${host} e para o convite do Google Calendar, com o link do Meet.`
  return `Seus dados vão só para ${host} e para o convite do Google Calendar.`
})

const doneLead = computed(() => {
  if (!booking.value) return ''
  const host = booking.value.host.name
  switch (booking.value.location?.kind) {
    case 'phone_invitee':
      return `${host} vai ligar para ${booking.value.location.phone ?? 'o seu número'} no horário.`
    case 'phone_host':
      return `Ligue para ${host} no horário: o número está abaixo e no convite.`
    case 'in_person':
      return `O endereço está abaixo e no convite.`
    case 'custom_link':
      return `O link da sala está abaixo e no convite.`
    default:
      return `A reunião já está na agenda de ${host}, com o link do Google Meet.`
  }
})

const calendarEvent = computed(() => {
  const b = booking.value
  if (!b) return null
  const where = b.location && b.location.kind !== 'google_meet' ? b.location.detail : b.meetLink
  return {
    title: `${b.eventType.title} com ${b.host.name}`,
    start: b.startAt,
    end: b.endAt,
    details: [
      b.meetLink ? `Google Meet: ${b.meetLink}` : null,
      `Remarcar ou cancelar: ${window.location.origin}/reuniao/${b.manageToken}`,
    ]
      .filter(Boolean)
      .join('\n'),
    location: where ?? null,
  }
})

const manageHref = computed(() => (booking.value ? `/reuniao/${booking.value.manageToken}` : ''))

onMounted(async () => {
  try {
    info.value = await publicBookingService.eventType(slug, eventSlug, linkToken)
    duration.value = info.value.eventType.durationMin
    document.title = `${info.value.eventType.title} · ${info.value.host.name}`
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 410) linkGone.value = true
    loadError.value = bookingErrorMessage(e, 'Não foi possível abrir esta agenda agora.')
  } finally {
    loading.value = false
  }
})

onBeforeUnmount(() => {
  if (redirectTimer) clearTimeout(redirectTimer)
})

function loadSlots(range: { start: string; end: string }) {
  return publicBookingService.slots(slug, eventSlug, range, {
    duration: chosenDuration.value,
    link: linkToken,
  })
}

async function pickDuration(value: number) {
  if (value === chosenDuration.value) return
  duration.value = value
  notice.value = null
  await nextTick()
  await picker.value?.refresh()
}

async function onPick(startAt: string) {
  chosen.value = startAt
  notice.value = null
  formError.value = null
  step.value = 'form'
  await nextTick()
  if (!embed) window.scrollTo({ top: 0 })
  formRef.value?.focus()
}

function backToPick() {
  step.value = 'pick'
  formError.value = null
}

async function submit(input: Omit<CreateBookingInput, 'startAt' | 'timezone' | 'durationMin' | 'link'>) {
  if (!chosen.value) return
  submitting.value = true
  formError.value = null
  try {
    booking.value = await publicBookingService.book(slug, eventSlug, {
      ...input,
      startAt: chosen.value,
      timezone: timezone.value,
      durationMin: chosenDuration.value,
      link: linkToken,
    })
    step.value = 'done'
    if (!embed) window.scrollTo({ top: 0 })
    postToHost({
      type: 'nevo-agenda:booked',
      start: booking.value.startAt,
      end: booking.value.endAt,
      eventType: booking.value.eventType.title,
    })
    if (booking.value.redirectTo) startRedirect(booking.value.redirectTo)
  } catch (e) {
    const status = axios.isAxiosError(e) ? e.response?.status : undefined
    const message = bookingErrorMessage(e, 'Não foi possível confirmar agora. Tente de novo.')
    if (status === 409) {
      notice.value = message
      chosen.value = null
      step.value = 'pick'
      await nextTick()
      await picker.value?.refresh()
    } else if (status === 410) {
      linkGone.value = true
      loadError.value = message
    } else {
      formError.value = message
    }
  } finally {
    submitting.value = false
  }
}

/**
 * Destino do anfitrião depois de marcar. Incorporada, a própria página leva a
 * janela de cima e, se o navegador barrar, fica o botão "Continuar" (que abre
 * no topo). A mensagem para a página de fora só AVISA que houve
 * redirecionamento: a URL pode levar nome e e-mail do convidado (repassar
 * dados) e o `postMessage` vai para qualquer origem (auditoria de 10/12, B7).
 */
function startRedirect(url: string) {
  redirecting.value = url
  redirectTimer = setTimeout(() => {
    if (embed) {
      postToHost({ type: 'nevo-agenda:redirect' })
      try {
        if (window.top && window.top !== window) window.top.location.href = url
      } catch {
        /* o navegador barrou: o botão continua na tela */
      }
      return
    }
    window.location.assign(url)
  }, 1600)
}
</script>

<template>
  <PublicBookingFrame v-if="loading" loading :embed="embedMode === 'inline'" :popup="embedMode === 'popup'" :force-theme="forceTheme" />

  <PublicBookingFrame v-else-if="loadError || !info" compact :embed="embedMode === 'inline'" :popup="embedMode === 'popup'" :force-theme="forceTheme">
    <div class="ev-state">
      <span class="ev-state__icon"><component :is="linkGone ? Link2Off : CalendarOff" :size="24" :stroke-width="1.75" /></span>
      <h1>{{ linkGone ? 'Link encerrado' : 'Agenda indisponível' }}</h1>
      <p>{{ loadError }}</p>
    </div>
  </PublicBookingFrame>

  <PublicBookingFrame
    v-else
    :host-name="info.host.name"
    :headline="info.host.headline"
    :avatar-url="info.host.avatarUrl"
    :brand="info.brand"
    :title="info.eventType.title"
    :duration-min="chosenDuration"
    :duration-text="step === 'pick' && durations.length > 1 ? durationsLabel(durations) : formatDuration(chosenDuration)"
    :description="step === 'pick' ? info.eventType.description : null"
    :location="info.eventType.location ?? null"
    :color="color"
    :embed="embedMode === 'inline'"
    :popup="embedMode === 'popup'"
    :force-theme="forceTheme"
  >
    <template v-if="step !== 'pick' && chosen" #facts>
      <li class="bk-fact bk-fact--key">
        <CalendarCheck2 :size="16" />
        <span>
          <span class="bk-fact__line bk-first-up">{{ formatDayOf(chosen, timezone) }}</span>
          <span class="bk-fact__line bk-fact__time">{{ formatTimeRange(chosen, endOfChosen, timezone) }}</span>
        </span>
      </li>
      <li class="bk-fact">
        <Globe :size="16" />
        <span>{{ zoneLabel(timezone, Date.parse(chosen)) }}</span>
      </li>
    </template>

    <template v-if="step === 'pick' && (info.singleUse || info.eventType.inviteeCutoffMin)" #aside>
      <ul class="bk-facts ev-extra">
        <li v-if="info.singleUse" class="bk-fact">
          <Ticket :size="16" />
          <span>
            Link de uso único
            <span class="bk-fact__sub">Vale para uma reunião até {{ new Date(info.singleUse.expiresAt).toLocaleDateString('pt-BR') }}</span>
          </span>
        </li>
        <li v-if="info.eventType.inviteeCutoffMin" class="bk-fact">
          <CalendarCheck2 :size="16" />
          <span>
            Remarque ou cancele {{ cutoffLabel(info.eventType.inviteeCutoffMin) }}
            <span class="bk-fact__sub">pelo link do convite</span>
          </span>
        </li>
      </ul>
    </template>

    <template v-if="step === 'pick' && cameFromList" #aside-foot>
      <RouterLink class="bk-back" :to="{ name: 'public-booking', params: { slug: info.slug }, query: embedQuery(route.query) }">
        <ChevronLeft :size="20" :stroke-width="2.25" />
        Outros tipos de reunião
      </RouterLink>
    </template>

    <!-- Indisponível (anfitrião sem Google) -->
    <div v-if="!info.accepting" class="ev-state">
      <span class="ev-state__icon"><CalendarOff :size="24" :stroke-width="1.75" /></span>
      <h2>Agenda temporariamente indisponível</h2>
      <p>{{ info.host.name }} não está recebendo agendamentos por aqui no momento.</p>
    </div>

    <!-- 1. Escolher -->
    <template v-else-if="step === 'pick'">
      <header class="ev-head">
        <BookingSteps :current="1" />
        <h2>Escolha dia e horário</h2>
      </header>
      <div v-if="durations.length > 1" class="ev-durations">
        <span id="ev-duration" class="bk-label">Duração</span>
        <div class="bk-choices" role="radiogroup" aria-labelledby="ev-duration">
          <button
            v-for="d in durations"
            :key="d"
            type="button"
            role="radio"
            class="bk-choice bk-choice--soft"
            :class="{ 'is-active': chosenDuration === d }"
            :aria-checked="chosenDuration === d"
            @click="pickDuration(d)"
          >
            {{ formatDuration(d) }}
          </button>
        </div>
      </div>
      <p v-if="notice" class="bk-alert bk-alert--warn ev-notice" role="alert">
        <TriangleAlert :size="15" />
        <span>{{ notice }}</span>
      </p>
      <SlotPicker
        ref="picker"
        v-model:timezone="timezone"
        :loader="loadSlots"
        :max-days-ahead="info.eventType.maxDaysAhead"
        @confirm="onPick"
      />
    </template>

    <!-- 2. Identificar -->
    <div v-else-if="step === 'form'" class="ev-form">
      <header class="ev-head">
        <BookingSteps :current="2" />
        <button type="button" class="bk-back ev-back" :disabled="submitting" @click="backToPick">
          <ChevronLeft :size="20" :stroke-width="2.25" />
          Trocar horário
        </button>
        <h2>Seus dados</h2>
        <p class="ev-sub">O convite vai para o e-mail que você informar.</p>
      </header>
      <BookingForm
        ref="formRef"
        :host-name="info.host.name"
        :questions="info.eventType.questions ?? []"
        :max-guests="info.eventType.maxGuests ?? 0"
        :needs-phone="locationKind === 'phone_invitee'"
        :invite-hint="inviteHint"
        :submitting="submitting"
        :error="formError"
        @submit="submit"
      />
    </div>

    <!-- 3. Confirmado -->
    <div v-else-if="booking" class="ev-done">
      <span class="ev-done__icon"><Check :size="32" :stroke-width="3" /></span>
      <h2>Reunião confirmada</h2>
      <p class="ev-done__lead">{{ doneLead }}</p>
      <p v-if="redirecting" class="bk-alert bk-alert--info ev-redirect" role="status">
        <ExternalLink :size="15" />
        <span>Levando você para a próxima página...</span>
        <a class="bk-link" :href="redirecting" target="_top" rel="noopener">Continuar</a>
      </p>
      <BookingSummary
        class="ev-done__summary"
        :start-at="booking.startAt"
        :end-at="booking.endAt"
        :timezone="timezone"
        :host-name="booking.host.name"
        :host-timezone="booking.host.timezone"
        :meet-link="booking.meetLink"
        :location="booking.location ?? null"
        :guests="booking.guests"
      />
      <AddToCalendar
        v-if="calendarEvent"
        class="ev-done__calendar"
        :event="calendarEvent"
        :ics-url="publicBookingService.icsUrl(booking.manageToken)"
        :email="booking.inviteeEmail"
        :timezone="timezone"
      />
      <div class="ev-done__actions">
        <a
          v-if="booking.meetLink && (booking.location?.kind ?? 'google_meet') === 'google_meet'"
          :href="booking.meetLink"
          target="_blank"
          rel="noopener noreferrer"
          class="bk-btn bk-btn--primary bk-btn--lg press"
        >
          <Video :size="16" />
          Abrir o Google Meet
        </a>
        <a v-if="embed" class="bk-btn bk-btn--lg" :href="manageHref" target="_blank" rel="noopener">
          Remarcar ou cancelar
        </a>
        <RouterLink v-else class="bk-btn bk-btn--lg" :to="{ name: 'public-booking-manage', params: { token: booking.manageToken } }">
          Remarcar ou cancelar
        </RouterLink>
      </div>
      <p class="ev-done__tip">O convite que chegou no seu e-mail também traz o link para remarcar ou cancelar.</p>
    </div>
  </PublicBookingFrame>
</template>

<style scoped>
.ev-head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin-bottom: 24px;
}

.ev-head h2 {
  margin: 18px 0 0;
  color: var(--text);
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.025em;
}

.ev-back {
  margin: 16px 0 -8px -4px;
}

.ev-sub {
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: 15px;
  line-height: 1.5;
}

.ev-durations {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin: -8px 0 24px;
}

.ev-notice {
  margin-bottom: 20px;
}

.ev-extra {
  padding-top: 20px;
  border-top: 1px solid var(--border);
}

/* Formulário não estica até a largura do passo: campo largo demais é difícil de ler. */
.ev-form {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 560px;
}

.ev-form .ev-head {
  margin-bottom: 24px;
}

/* ─── Confirmado ──────────────────────────────────────────────────────────── */

.ev-done {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  max-width: 520px;
  margin: 0 auto;
  padding: 16px 0;
  text-align: center;
}

/* O check verde cheio do iOS. */
.ev-done__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  margin-bottom: 20px;
  border-radius: 50%;
  background: var(--success);
  color: #ffffff;
  animation: ev-pop var(--motion-slow) var(--motion-ease);
}

.ev-done h2 {
  margin: 0;
  color: var(--text);
  font-size: 26px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.025em;
}

.ev-done__lead {
  max-width: 420px;
  margin: 10px 0 0;
  color: var(--text-2);
  font-size: 16px;
  line-height: 1.5;
}

.ev-redirect {
  align-self: stretch;
  align-items: center;
  margin-top: 20px;
  text-align: left;
}

.ev-redirect span {
  flex: 1;
}

.ev-done__summary {
  align-self: stretch;
  margin-top: 28px;
}

.ev-done__calendar {
  align-self: stretch;
  margin-top: 12px;
  text-align: left;
}

.ev-done__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin-top: 24px;
}

.ev-done__tip {
  max-width: 380px;
  margin: 18px 0 0;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.5;
}

/* ─── Estados ─────────────────────────────────────────────────────────────── */

.ev-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 8px;
  text-align: center;
}

.ev-state__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-bottom: 10px;
  border-radius: 50%;
  background: var(--pb-fill);
  color: var(--text-3);
}

.ev-state h1,
.ev-state h2 {
  margin: 0;
  color: var(--text);
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.018em;
}

.ev-state p {
  max-width: 360px;
  margin: 0;
  color: var(--text-3);
  font-size: 15px;
  line-height: 1.5;
}

@keyframes ev-pop {
  from {
    opacity: 0;
    transform: scale(0.7);
  }
}

@media (prefers-reduced-motion: reduce) {
  .ev-done__icon {
    animation: none;
  }
}

@media (max-width: 520px) {
  .ev-done__actions {
    flex-direction: column;
    align-self: stretch;
  }
}

@container bk-step (min-width: 820px) {
  .ev-head h2 {
    font-size: 28px;
  }

  .ev-done h2 {
    font-size: 30px;
  }
}
</style>
