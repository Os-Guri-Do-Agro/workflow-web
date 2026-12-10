<script setup lang="ts">
/**
 * Confirmar a reunião com o time (spec central/06, T9 e T11): título e
 * descrição editáveis, o horário no fuso de quem marca (e a hora de quem está
 * em outro fuso), quem vem e o aviso de que o Google manda os convites.
 *
 * 409 (alguém ficou ocupado depois da busca) fecha o diálogo e pede para a
 * lista recarregar; 503 fica aqui, com o texto do servidor, sem perder o que
 * foi digitado.
 */
import { computed, nextTick, ref, watch } from 'vue'
import axios from 'axios'
import { CalendarCheck2, Loader2, TriangleAlert, Video, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import BkSheet from '../BkSheet.vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import type {
  TeamAvailability,
  TeamNearSlot,
  TeamSlot,
} from '@/service/booking/team-meeting-service'
import { useCreateTeamMeeting } from '../../composables/useTeamMeetings'
import {
  defaultTitle,
  firstName,
  localTimes,
  missReasonLabel,
  outsideNames,
  rangeLabel,
} from '../../team-meeting'
import { formatDayOf, formatDuration, zoneLabel } from '../../booking-time'

const props = defineProps<{
  choice: TeamSlot | TeamNearSlot | null
  availability: TeamAvailability | null
  meId: string
  /** Google de quem marca conectado e respondendo (é nele que a reunião nasce). */
  canBook: boolean
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{ conflict: []; created: [] }>()

const { success: showSuccess } = useToast()
/** No celular, folha de baixo (puxador, arrastar para fechar); no resto, diálogo. */
const phone = usePhoneViewport()
const create = useCreateTeamMeeting()

const title = ref('')
const titleInput = ref<HTMLInputElement | null>(null)
const description = ref('')
const error = ref<string | null>(null)

const tz = computed(() => props.availability?.timezone ?? 'America/Sao_Paulo')
const guests = computed(() => (props.availability?.people ?? []).filter((p) => !p.isOrganizer))
const near = computed(() => (props.choice && 'missing' in props.choice ? props.choice : null))
const missingName = computed(() => {
  if (!near.value) return null
  if (near.value.missing === props.meId) return 'Você'
  return firstName(guests.value.find((p) => p.id === near.value!.missing)?.name ?? 'Alguém')
})
const outside = computed(() =>
  props.choice && props.availability ? outsideNames(props.choice, props.availability.people, props.meId) : [],
)
const otherZones = computed(() =>
  props.choice && props.availability ? localTimes(props.choice.start, props.availability.people, tz.value) : [],
)

watch(open, (isOpen) => {
  if (!isOpen) return
  title.value = defaultTitle(guests.value.map((p) => p.name))
  description.value = ''
  error.value = null
})

const canSubmit = computed(() => props.canBook && !!title.value.trim() && !create.isPending.value)

async function submit() {
  if (!props.choice || !props.availability || !canSubmit.value) return
  error.value = null
  try {
    await create.mutateAsync({
      participantIds: guests.value.map((p) => p.id),
      startAt: props.choice.start,
      durationMin: props.availability.durationMin,
      title: title.value.trim(),
      description: description.value.trim() || undefined,
      timezone: tz.value,
      acceptBusy: near.value ? [near.value.missing] : undefined,
    })
    showSuccess('Reunião marcada. O Google mandou os convites.')
    open.value = false
    emit('created')
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 409) {
      emit('conflict')
      error.value = getApiErrorMessage(e, 'Alguém ficou ocupado nesse horário. Escolha outro.')
    } else {
      error.value = getApiErrorMessage(e, 'Não foi possível marcar agora. Tente de novo.')
    }
    // O botão ficou desabilitado durante o envio e o foco caiu no body: sem
    // devolver o foco ao diálogo, o Esc deixa de fechar.
    await nextTick()
    titleInput.value?.focus()
  }
}
</script>

<template>
  <component
    :is="phone ? BkSheet : AppDialog"
    v-model="open"
    label="Marcar reunião com o time"
    size="md"
    :loading="create.isPending.value"
    persistent
  >
    <form
      v-if="choice && availability"
      class="bk-dialog tcd"
      @submit.prevent="submit"
      @keydown.ctrl.enter.prevent="submit"
      @keydown.meta.enter.prevent="submit"
    >
      <header class="bk-dialog__head">
        <div>
          <h2>Marcar reunião</h2>
          <p class="tcd__when" data-when>
            <span class="bk-first-up">{{ formatDayOf(choice.start, tz) }}</span>, {{ rangeLabel(choice.start, choice.end, tz) }}
          </p>
          <p class="tcd__zone">{{ formatDuration(availability.durationMin) }} · {{ zoneLabel(tz) }}</p>
        </div>
        <button type="button" class="bk-icon-btn" aria-label="Fechar" :disabled="create.isPending.value" @click="open = false">
          <X :size="16" />
        </button>
      </header>

      <div class="bk-dialog__body">
        <p v-if="near" class="bk-alert bk-alert--warn" data-near-warning>
          <TriangleAlert :size="15" />
          <span>
            {{ missingName === 'Você' ? 'Você está' : `${missingName} está` }} {{ missReasonLabel(near.reason) }} nesse horário.
            {{ missingName === 'Você' ? 'A reunião entra na sua agenda mesmo assim.' : 'Recebe o convite mesmo assim e decide.' }}
          </span>
        </p>
        <p v-else-if="outside.length" class="bk-alert bk-alert--warn">
          <TriangleAlert :size="15" />
          <span>Fora do horário de trabalho de {{ outside.join(', ') }}.</span>
        </p>

        <label class="bk-field">
          <span class="bk-label">Título</span>
          <input ref="titleInput" v-model="title" class="bk-input" maxlength="200" required data-title />
        </label>
        <label class="bk-field">
          <span class="bk-label">Descrição <span class="bk-label__opt">(opcional)</span></span>
          <textarea
            v-model="description"
            class="bk-input tcd__desc"
            rows="3"
            maxlength="4000"
            placeholder="Pauta, links, o que cada um traz."
            data-description
          />
        </label>

        <div class="tcd__who">
          <span class="bk-label">Quem vem</span>
          <ul class="tcd__people">
            <li v-for="p in availability.people" :key="p.id">
              <PersonAvatar :id="p.id" :name="p.name" :size="24" decorative />
              <span class="tcd__name">{{ p.isOrganizer ? 'Você' : p.name }}</span>
              <span v-if="otherZones.find((z) => z.id === p.id)" class="tcd__local">
                {{ otherZones.find((z) => z.id === p.id)!.time }} no horário local
              </span>
            </li>
          </ul>
        </div>

        <p class="tcd__meet">
          <Video :size="14" aria-hidden="true" />
          <span>Com Google Meet, na sua agenda. O Google manda o convite para cada um, e quem está no Nevo também recebe o aviso no sino.</span>
        </p>

        <p v-if="!canBook" class="bk-alert bk-alert--warn">
          <TriangleAlert :size="15" />
          <span>Conecte seu Google Calendar para marcar: é nele que a reunião nasce e de onde saem os convites.</span>
        </p>

        <p v-if="error" class="bk-alert bk-alert--err" role="alert" data-error>
          <TriangleAlert :size="15" />
          <span>{{ error }}</span>
        </p>
      </div>

      <footer class="bk-dialog__foot">
        <button type="button" class="bk-btn bk-btn--ghost" :disabled="create.isPending.value" @click="open = false">
          Voltar
        </button>
        <button type="submit" class="bk-btn bk-btn--primary" :disabled="!canSubmit" data-confirm>
          <Loader2 v-if="create.isPending.value" :size="14" class="bk-spin" />
          <CalendarCheck2 v-else :size="14" />
          {{ create.isPending.value ? 'Marcando' : 'Marcar e convidar' }}
        </button>
      </footer>
    </form>
  </component>
</template>

<style scoped>
.tcd__when {
  margin: 4px 0 0;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 600;
}

.tcd__zone {
  margin: 2px 0 0;
  color: var(--text-3);
  font-size: 12px;
}

.tcd__desc {
  min-height: 76px;
  padding: 9px 12px;
  line-height: 1.45;
  resize: vertical;
}

.tcd__who {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tcd__people {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tcd__people li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-size: 13px;
}

.tcd__name {
  overflow: hidden;
  color: var(--text);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tcd__local {
  flex-shrink: 0;
  color: var(--text-3);
  font-size: 12px;
}

.tcd__meet {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.tcd__meet svg {
  flex-shrink: 0;
  margin-top: 2px;
}
</style>
