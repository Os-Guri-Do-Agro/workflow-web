<script setup lang="ts">
/**
 * Detalhe da reunião para o anfitrião (spec central/03, C14): quando (no fuso
 * dele e no do convidado), tipo, local, convidados, respostas, assunto e as
 * ações: "não compareceu" (depois do início), cancelar com motivo e copiar o
 * link de remarcar (o mesmo do convite, para reenviar a quem perdeu).
 *
 * O detalhe é conferido no Google pela API. Se essa leitura falhar, a tela
 * segue com o que veio da lista (estado parcial) e diz isso.
 */
import { computed, ref, watch } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import {
  CalendarClock,
  Check,
  Copy,
  Globe,
  Loader2,
  MessageSquareText,
  TriangleAlert,
  UserX,
  Users,
  Video,
  X,
} from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import {
  bookingService,
  type HostBooking,
  type HostBookingDetail,
} from '@/service/booking/booking-service'
import BookingAvatar from '../BookingAvatar.vue'
import { bookingKeys } from '../../composables/useBookingSettings'
import {
  browserTimeZone,
  formatDayOf,
  formatDuration,
  formatTime,
  formatTimeRange,
  gmtOffset,
  zoneLabel,
} from '../../booking-time'
import { locationIcon, typeColor } from '../../booking-calendly'

const props = defineProps<{ booking: HostBooking | null }>()
const open = defineModel<boolean>({ required: true })

const queryClient = useQueryClient()
const { success: showSuccess, error: showError } = useToast()
const tz = browserTimeZone()

const detail = ref<HostBookingDetail | null>(null)
const detailError = ref(false)
const loadingDetail = ref(false)
const copied = ref(false)
const busy = ref(false)
const canceling = ref(false)
const reason = ref('')

const current = computed<HostBooking | null>(() => detail.value ?? props.booking)
const started = computed(() => !!current.value && Date.parse(current.value.startAt) <= Date.now())
const ended = computed(() => !!current.value && Date.parse(current.value.endAt) <= Date.now())
const confirmed = computed(() => current.value?.status === 'CONFIRMED')
const otherZone = computed(
  () =>
    !!current.value &&
    gmtOffset(current.value.inviteeTimezone, Date.parse(current.value.startAt)) !==
      gmtOffset(tz, Date.parse(current.value.startAt)),
)
const durationMin = computed(() =>
  current.value ? Math.round((Date.parse(current.value.endAt) - Date.parse(current.value.startAt)) / 60_000) : 0,
)
const LocIcon = computed(() => locationIcon(current.value?.location?.kind))
const locationText = computed(() => {
  const loc = current.value?.location
  if (!loc || loc.kind === 'google_meet') return current.value?.meetLink ?? 'Link no convite (sala sendo criada)'
  return loc.detail ?? loc.title
})

async function load() {
  if (!props.booking) return
  loadingDetail.value = true
  detailError.value = false
  try {
    detail.value = await bookingService.bookingDetail(props.booking.id)
  } catch {
    detailError.value = true
  } finally {
    loadingDetail.value = false
  }
}

/** Quem abriu já trouxe o detalhe conferido (endereço `?reuniao=`, C21)? */
function isDetail(booking: HostBooking): booking is HostBookingDetail {
  return typeof (booking as Partial<HostBookingDetail>).manageUrl === 'string'
}

watch(open, (isOpen) => {
  if (!isOpen) return
  detail.value = null
  detailError.value = false
  canceling.value = false
  reason.value = ''
  copied.value = false
  // Veio do endereço da reunião: o detalhe acabou de chegar da API, não pede de novo.
  if (props.booking && isDetail(props.booking)) {
    detail.value = props.booking
    return
  }
  void load()
})

async function copyManage() {
  if (!detail.value) return
  try {
    await navigator.clipboard.writeText(detail.value.manageUrl)
    copied.value = true
    setTimeout(() => (copied.value = false), 1600)
  } catch {
    showError('Não foi possível copiar. Selecione o link e copie manualmente.')
  }
}

async function toggleNoShow() {
  // Sem `disabled` no botão: desabilitar o elemento focado joga o foco no
  // body, e aí o Esc não fecha mais o diálogo. O clique duplo para aqui.
  if (!current.value || busy.value) return
  busy.value = true
  try {
    const saved = await bookingService.setNoShow(current.value.id, !current.value.noShowAt)
    detail.value = detail.value ? { ...detail.value, noShowAt: saved.noShowAt } : null
    // A lista recarrega por trás; o diálogo já está livre (Esc fecha na hora).
    void queryClient.invalidateQueries({ queryKey: bookingKeys.all })
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível salvar.'))
  } finally {
    busy.value = false
  }
}

async function confirmCancel() {
  if (!current.value) return
  busy.value = true
  try {
    const result = await bookingService.cancelBooking(current.value.id, reason.value.trim())
    if (result.googleRemoved === false) {
      showSuccess(
        result.inviteeNotified
          ? 'Reunião cancelada. Seu Google está desconectado: avisamos o convidado por e-mail e o evento sai da sua agenda quando você reconectar.'
          : 'Reunião cancelada no Nevo. Seu Google está desconectado e o e-mail não saiu: avise o convidado.',
      )
    } else {
      showSuccess('Reunião cancelada. O Google avisou o convidado.')
    }
    await queryClient.invalidateQueries({ queryKey: bookingKeys.all })
    open.value = false
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível cancelar agora.'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppDialog v-model="open" label="Detalhe da reunião" size="md" :loading="busy" sheet-on-phone>
    <div v-if="current" class="bk-dialog bd">
      <header class="bk-dialog__head">
        <div class="bd__who">
          <BookingAvatar :name="current.inviteeName" :size="40" />
          <div class="bd__who-text">
            <h2>{{ current.inviteeName }}</h2>
            <a class="bd__email" :href="`mailto:${current.inviteeEmail}`">{{ current.inviteeEmail }}</a>
          </div>
        </div>
        <button type="button" class="bk-icon-btn" aria-label="Fechar" :disabled="busy" @click="open = false">
          <X :size="16" />
        </button>
      </header>

      <div class="bk-dialog__body">
        <p v-if="detailError" class="bk-alert bk-alert--warn" role="status">
          <TriangleAlert :size="15" />
          <span>Não deu para conferir com o Google agora: mostrando o que está salvo no Nevo.</span>
        </p>

        <div class="bd__badges">
          <span v-if="current.status === 'CANCELED'" class="bk-chip bk-chip--err">Cancelada</span>
          <span v-else-if="current.noShowAt" class="bk-chip bk-chip--warn">Não compareceu</span>
          <span v-else-if="started && !ended" class="bk-chip bk-chip--accent">Acontecendo agora</span>
          <span v-else-if="ended" class="bk-chip">Aconteceu</span>
          <span v-else class="bk-chip bk-chip--success">Confirmada</span>
          <span v-if="current.rescheduleCount" class="bk-chip">
            Remarcada {{ current.rescheduleCount }}x
          </span>
          <span v-if="detail?.singleUse" class="bk-chip">Link de uso único</span>
          <span v-if="loadingDetail" class="bd__checking"><Loader2 :size="12" class="bk-spin" /> conferindo no Google</span>
        </div>

        <dl class="bd__facts">
          <div class="bd__fact">
            <dt><CalendarClock :size="15" /><span class="bk-sr">Quando</span></dt>
            <dd>
              <span class="bd__strong bk-first-up">{{ formatDayOf(current.startAt, tz) }}</span>
              <span>{{ formatTimeRange(current.startAt, current.endAt, tz) }} · {{ formatDuration(durationMin) }}</span>
              <span v-if="otherZone" class="bd__note">
                <Globe :size="12" />
                {{ formatTime(current.startAt, current.inviteeTimezone) }} para o convidado ({{ zoneLabel(current.inviteeTimezone, Date.parse(current.startAt)) }})
              </span>
            </dd>
          </div>
          <div class="bd__fact">
            <dt><span class="bk-swatch" :style="{ background: typeColor(current.eventType) }" /><span class="bk-sr">Tipo</span></dt>
            <dd><span class="bd__strong">{{ current.eventType.title }}</span></dd>
          </div>
          <div class="bd__fact">
            <dt><component :is="LocIcon" :size="15" /><span class="bk-sr">Local</span></dt>
            <dd>
              <span class="bd__note">{{ current.location?.title ?? 'Google Meet' }}</span>
              <a
                v-if="current.location?.url || current.meetLink"
                :href="current.location?.url ?? current.meetLink ?? undefined"
                target="_blank"
                rel="noopener noreferrer"
                class="bd__link"
              >{{ locationText }}</a>
              <span v-else>{{ locationText }}</span>
            </dd>
          </div>
          <div v-if="current.guests?.length" class="bd__fact">
            <dt><Users :size="15" /><span class="bk-sr">Convidados</span></dt>
            <dd>
              <span class="bd__note">Convidados extras</span>
              <span v-for="guest in current.guests" :key="guest">{{ guest }}</span>
            </dd>
          </div>
        </dl>

        <section v-if="current.answers?.length || current.notes" class="bd__answers" aria-label="Respostas">
          <h3>Respostas</h3>
          <dl>
            <div v-for="answer in current.answers" :key="answer.id" class="bd__answer">
              <dt>{{ answer.label }}</dt>
              <dd>{{ Array.isArray(answer.value) ? answer.value.join(', ') : answer.value }}</dd>
            </div>
            <div v-if="current.notes" class="bd__answer">
              <dt><MessageSquareText :size="12" /> Assunto</dt>
              <dd class="bd__pre">{{ current.notes }}</dd>
            </div>
          </dl>
        </section>

        <p v-if="current.status === 'CANCELED'" class="bd__canceled">
          Cancelada {{ current.canceledBy === 'INVITEE' ? 'pelo convidado' : 'por você' }}{{
            current.cancelReason ? `: “${current.cancelReason}”` : '.'
          }}
          <template v-if="current.googleCancelPending"> O evento sai do seu Google quando você reconectar.</template>
        </p>

        <div v-if="canceling" class="bd__cancel">
          <label class="bk-field">
            <span class="bk-label">Motivo <span class="bk-label__opt">(opcional, vai junto no aviso)</span></span>
            <textarea v-model="reason" class="bk-input" rows="3" maxlength="500" :disabled="busy" />
          </label>
          <div class="bd__cancel-actions">
            <button type="button" class="bk-btn" :disabled="busy" @click="canceling = false">Manter</button>
            <button type="button" class="bk-btn bk-btn--danger" :disabled="busy" @click="confirmCancel">
              <Loader2 v-if="busy" :size="14" class="bk-spin" />
              Cancelar reunião
            </button>
          </div>
        </div>
      </div>

      <footer v-if="!canceling" class="bk-dialog__foot bd__foot">
        <button
          v-if="confirmed && !ended"
          type="button"
          class="bk-btn"
          :disabled="!detail"
          :title="detail ? 'O mesmo link do convite' : 'Carregando'"
          @click="copyManage"
        >
          <component :is="copied ? Check : Copy" :size="14" />
          {{ copied ? 'Copiado' : 'Copiar link de remarcar' }}
        </button>
        <button v-if="confirmed && started" type="button" class="bk-btn" :aria-busy="busy" @click="toggleNoShow">
          <UserX :size="14" />
          {{ current.noShowAt ? 'Desfazer "não compareceu"' : 'Não compareceu' }}
        </button>
        <a
          v-if="confirmed && !ended && current.meetLink && (current.location?.kind ?? 'google_meet') === 'google_meet'"
          class="bk-btn"
          :href="current.meetLink"
          target="_blank"
          rel="noopener noreferrer"
        >
          <Video :size="14" />
          Meet
        </a>
        <button
          v-if="confirmed && !ended"
          type="button"
          class="bk-btn bk-btn--danger-quiet bd__cancel-btn"
          :disabled="busy"
          @click="canceling = true"
        >
          Cancelar reunião
        </button>
      </footer>
    </div>
  </AppDialog>
</template>

<style scoped>
.bd__who {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.bd__who-text {
  min-width: 0;
}

.bd__who h2 {
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bd__email {
  color: var(--text-3);
  font-size: 12.5px;
  text-decoration: none;
  overflow-wrap: anywhere;
}

.bd__email:hover {
  color: var(--text-2);
  text-decoration: underline;
}

.bd__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.bd__checking {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-3);
  font-size: 11.5px;
}

.bd__facts {
  display: flex;
  flex-direction: column;
  margin: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.bd__fact {
  display: grid;
  grid-template-columns: 18px minmax(0, 1fr);
  gap: 12px;
  padding: 10px 12px;
}

.bd__fact + .bd__fact {
  border-top: 1px solid var(--border);
}

.bd__fact dt {
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 3px;
  color: var(--text-3);
}

.bd__fact dt .bk-swatch {
  margin-top: 2px;
}

.bd__fact dd {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
  margin: 0;
  color: var(--text);
  font-size: 13px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.bd__strong {
  font-weight: 650;
}

.bd__note {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-3);
  font-size: 12px;
}

.bd__link {
  color: var(--accent-ink);
  font-weight: 600;
  text-decoration: none;
}

.bd__link:hover {
  text-decoration: underline;
}

.bd__answers h3 {
  margin: 0 0 8px;
  color: var(--text);
  font-size: 13px;
  font-weight: 700;
}

.bd__answers dl {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
}

.bd__answer dt {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 650;
}

.bd__answer dd {
  margin: 2px 0 0;
  color: var(--text);
  font-size: 13px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.bd__pre {
  white-space: pre-wrap;
}

.bd__canceled {
  margin: 0;
  color: var(--err);
  font-size: 12.5px;
  line-height: 1.5;
}

.bd__cancel {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--border);
}

.bd__cancel-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.bd__foot {
  flex-wrap: wrap;
}

.bd__cancel-btn {
  margin-left: auto;
}

@media (max-width: 520px) {
  .bd__foot > * {
    flex: 1 1 100%;
  }

  .bd__cancel-btn {
    margin-left: 0;
  }
}
</style>
