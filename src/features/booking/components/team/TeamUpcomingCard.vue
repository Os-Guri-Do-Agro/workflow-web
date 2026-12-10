<script setup lang="ts">
/**
 * Próximas reuniões com o time em que estou (spec central/06, T15): quem
 * marcou cancela (o Google avisa todos); quem foi convidado acha o Meet. A
 * lista é conferida no Google ao abrir (movida ou apagada lá acompanha).
 */
import { computed, ref } from 'vue'
import { CalendarX2, Loader2, TriangleAlert, Video } from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import type { TeamMeeting } from '@/service/booking/team-meeting-service'
import { useCancelTeamMeeting, useTeamMeetingsList } from '../../composables/useTeamMeetings'
import { dayLabel, firstName, joinNames, rangeLabel } from '../../team-meeting'
import { browserTimeZone } from '../../booking-time'

const props = defineProps<{ meId: string }>()
const meId = computed(() => props.meId)
const tz = browserTimeZone()
const list = useTeamMeetingsList()
const cancel = useCancelTeamMeeting()
const { success: showSuccess, error: showError } = useToast()

const target = ref<TeamMeeting | null>(null)
const confirmOpen = ref(false)

function askCancel(meeting: TeamMeeting) {
  target.value = meeting
  confirmOpen.value = true
}

async function doCancel() {
  if (!target.value) return
  try {
    const result = await cancel.mutateAsync(target.value.id)
    confirmOpen.value = false
    showSuccess(
      result.googleRemoved
        ? 'Reunião cancelada. O Google avisou quem foi convidado.'
        : 'Cancelada no Nevo. Seu Google está desconectado: apague o evento lá para avisar os convidados.',
    )
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível cancelar agora. Tente de novo.'))
  }
}

/** "Você marcou com Letícia e Ana" ou "Nicolas marcou com você e Ana". */
function who(meeting: TeamMeeting): string {
  if (meeting.isOrganizer) {
    return `Você marcou com ${joinNames(meeting.participants.map((p) => firstName(p.name)))}`
  }
  const guests = meeting.participants.map((p) => (p.id === meId.value ? 'você' : firstName(p.name)))
  guests.sort((a, b) => (a === 'você' ? -1 : b === 'você' ? 1 : 0))
  return `${firstName(meeting.organizer.name)} marcou com ${joinNames(guests)}`
}
</script>

<template>
  <section class="bk-card tuc" aria-labelledby="tuc-title">
    <header class="tuc__head">
      <h3 id="tuc-title" class="bk-card__title">Próximas com o time</h3>
      <span v-if="list.data.value?.length" class="tuc__count">{{ list.data.value.length }}</span>
    </header>

    <div v-if="list.isLoading.value" class="tuc__loading">
      <span v-for="n in 2" :key="n" class="bk-skel tuc__skel" />
    </div>

    <div v-else-if="list.isError.value" class="tuc__error">
      <p class="bk-alert bk-alert--err">
        <TriangleAlert :size="15" />
        <span>Não foi possível carregar as reuniões.</span>
      </p>
      <button type="button" class="bk-btn bk-btn--sm" @click="list.refetch()">Tentar de novo</button>
    </div>

    <p v-else-if="!list.data.value?.length" class="tuc__empty">
      Nenhuma reunião com o time marcada. As que você marcar (ou para as quais for convidado) aparecem aqui.
    </p>

    <ul v-else class="tuc__list">
      <li v-for="m in list.data.value" :key="m.id" class="tuc__item" data-team-meeting>
        <div class="tuc__when">
          <span class="tuc__day">{{ dayLabel(m.startAt, tz) }}</span>
          <span class="tuc__time">{{ rangeLabel(m.startAt, m.endAt, tz) }}</span>
        </div>
        <div class="tuc__body">
          <span class="tuc__title">{{ m.title }}</span>
          <span class="tuc__who">{{ who(m) }}</span>
          <span v-if="m.pending" class="bk-chip bk-chip--warn tuc__pending">
            <Loader2 :size="11" class="bk-spin" />
            Confirmando com o Google
          </span>
        </div>
        <div class="tuc__people" aria-hidden="true">
          <PersonAvatar
            v-for="p in [m.organizer, ...m.participants].slice(0, 4)"
            :key="p.id"
            :id="p.id"
            :name="p.name"
            :size="22"
            ring
            decorative
          />
        </div>
        <div class="tuc__actions">
          <a v-if="m.meetLink" :href="m.meetLink" target="_blank" rel="noopener" class="bk-btn bk-btn--sm" data-meet>
            <Video :size="13" />
            Meet
          </a>
          <button
            v-if="m.isOrganizer"
            type="button"
            class="bk-btn bk-btn--sm bk-btn--danger-quiet"
            :aria-label="`Cancelar ${m.title}`"
            data-cancel
            @click="askCancel(m)"
          >
            <CalendarX2 :size="13" />
            Cancelar
          </button>
        </div>
      </li>
    </ul>

    <ConfirmDialog
      v-model="confirmOpen"
      title="Cancelar a reunião?"
      :message="target ? `“${target.title}” sai da agenda de todos e o Google avisa quem foi convidado.` : ''"
      confirm-label="Cancelar reunião"
      cancel-label="Manter"
      :loading="cancel.isPending.value"
      danger
      @confirm="doCancel"
    />
  </section>
</template>

<style scoped>
.tuc {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
}

.tuc__head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.tuc__count {
  min-width: 20px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--text-3);
  font-size: 11px;
  font-weight: 650;
  text-align: center;
}

.tuc__loading {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tuc__skel {
  display: block;
  height: 48px;
}

.tuc__error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.tuc__empty {
  margin: 0;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.5;
}

.tuc__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tuc__item {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr) auto;
  grid-template-areas:
    'when body people'
    'when actions actions';
  align-items: center;
  gap: 4px 10px;
  padding: 10px 0;
  border-top: 1px solid var(--border);
}

.tuc__item:first-child {
  border-top: none;
  padding-top: 2px;
}

.tuc__when {
  display: flex;
  grid-area: when;
  flex-direction: column;
  gap: 1px;
  align-self: start;
}

.tuc__day {
  color: var(--text);
  font-size: 12.5px;
  font-weight: 650;
}

.tuc__time {
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.tuc__body {
  display: flex;
  grid-area: body;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.tuc__title {
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tuc__who {
  overflow: hidden;
  color: var(--text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tuc__pending {
  align-self: flex-start;
  margin-top: 2px;
}

.tuc__people {
  display: flex;
  grid-area: people;
  --pa-ring-color: var(--surface);
}

.tuc__people > * + * {
  margin-left: -6px;
}

.tuc__actions {
  display: flex;
  grid-area: actions;
  flex-wrap: wrap;
  gap: 6px;
}

@media (max-width: 640px) {
  .tuc {
    padding: 14px;
  }

  .tuc__item {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas:
      'when people'
      'body body'
      'actions actions';
  }

  .tuc__when {
    flex-direction: row;
    gap: 8px;
  }

  .tuc__actions .bk-btn {
    min-height: 40px;
  }
}
</style>
