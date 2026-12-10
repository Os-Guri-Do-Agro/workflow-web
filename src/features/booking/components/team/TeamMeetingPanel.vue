<script setup lang="ts">
/**
 * Aba "Com o time" (spec docs/specs/2026/q4/q4-3/central/06-reuniao-com-o-time.md).
 *
 * Escolho quem vem, a duração e a janela; o Nevo devolve os horários em que
 * todos estão livres (Google de cada um, reuniões do Nevo e horário de
 * trabalho), os melhores primeiro. Escolhi: confirmo título e descrição e a
 * reunião nasce no meu Google com Meet, com todos convidados.
 *
 * Não depende da página de agendamento: quem nunca criou a página também
 * marca com o time. Só precisa do Google para MARCAR (a busca funciona sem).
 */
import { computed, nextTick, ref, watch } from 'vue'
import { TriangleAlert, Users } from 'lucide-vue-next'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { getApiErrorMessage } from '@/service/api'
import type { GoogleHealth } from '@/service/booking/booking-service'
import type {
  TeamAvailabilityParams,
  TeamNearSlot,
  TeamSlot,
  TeamWindow,
} from '@/service/booking/team-meeting-service'
import { useTeamAvailability, useTeamPeople } from '../../composables/useTeamMeetings'
import { DURATION_OPTIONS, WINDOW_OPTIONS, rovingIndex } from '../../team-meeting'
import { browserTimeZone } from '../../booking-time'
import TeamPeoplePicker from './TeamPeoplePicker.vue'
import TeamSlotsCard from './TeamSlotsCard.vue'
import TeamConfirmDialog from './TeamConfirmDialog.vue'
import TeamUpcomingCard from './TeamUpcomingCard.vue'

const props = defineProps<{ google: GoogleHealth }>()

const tz = browserTimeZone()
const peopleQuery = useTeamPeople()
const me = computed(() => peopleQuery.data.value?.me ?? null)
const people = computed(() => peopleQuery.data.value?.people ?? [])

const selected = ref<string[]>([])
const duration = ref(30)
const windowKey = ref<TeamWindow>('week')
const workingHours = ref(true)

// Marcar e desmarcar várias pessoas seguidas não dispara uma busca por clique.
const debouncedPeople = ref<string[]>([])
let timer: ReturnType<typeof setTimeout> | undefined
watch(selected, (ids) => {
  clearTimeout(timer)
  timer = setTimeout(() => (debouncedPeople.value = [...ids]), 250)
})

const params = computed<TeamAvailabilityParams>(() => ({
  people: debouncedPeople.value,
  duration: duration.value,
  window: windowKey.value,
  workingHours: workingHours.value,
  timezone: tz,
}))
const availability = useTeamAvailability(params)
const hasSelection = computed(() => debouncedPeople.value.length > 0)
/**
 * A lista na tela não é a da seleção atual: a pessoa marcou ou desmarcou
 * alguém e a busca nova ainda não chegou (o Vue Query mantém a anterior na
 * tela). Escolher um horário agora marcaria a reunião com as pessoas da busca
 * ANTERIOR: a lista fica esmaecida e não aceita clique até atualizar.
 */
const stale = computed(() => {
  const now = [...selected.value].sort().join(',')
  const asked = [...debouncedPeople.value].sort().join(',')
  return now !== asked || availability.isPlaceholderData.value
})
const shownData = computed(() => (hasSelection.value ? availability.data.value : undefined))
const errorMessage = computed(() =>
  availability.isError.value
    ? getApiErrorMessage(availability.error.value, 'Não foi possível procurar os horários agora.')
    : null,
)

const googleOk = computed(() => props.google.connected && props.google.healthy)

// ─── Teclado nos grupos de opção (spec central/09, X8) ────────────────────
/** Setas, Home e End escolhem e levam o foco junto (um só ponto de Tab por grupo). */
function onRadioKey<T>(event: KeyboardEvent, values: readonly T[], current: T, set: (value: T) => void) {
  const next = rovingIndex(event.key, values.indexOf(current), values.length)
  if (next === null) return
  event.preventDefault()
  set(values[next]!)
  const group = event.currentTarget as HTMLElement
  void nextTick(() => group.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus())
}
const DURATION_VALUES = DURATION_OPTIONS.map((d) => d.value)
const WINDOW_VALUES = WINDOW_OPTIONS.map((w) => w.key)

// ─── Confirmar ──────────────────────────────────────────────────────────────
const dialogOpen = ref(false)
const chosen = ref<TeamSlot | TeamNearSlot | null>(null)

function pick(slot: TeamSlot | TeamNearSlot) {
  if (stale.value) return
  chosen.value = slot
  dialogOpen.value = true
}

function onConflict() {
  void availability.refetch()
}
</script>

<template>
  <div class="tmp">
    <section class="bk-card tmp__form" aria-labelledby="tmp-title">
      <header>
        <h3 id="tmp-title" class="bk-card__title">Marcar com o time</h3>
        <p class="bk-card__sub">Escolha quem vem e o Nevo acha um horário que serve para todos.</p>
      </header>

      <div v-if="peopleQuery.isLoading.value" class="tmp__loading">
        <Skeleton height="44px" />
        <Skeleton height="44px" />
        <Skeleton height="44px" />
      </div>
      <div v-else-if="peopleQuery.isError.value" class="tmp__error">
        <p class="bk-alert bk-alert--err">
          <TriangleAlert :size="15" />
          <span>Não foi possível carregar as pessoas do time.</span>
        </p>
        <button type="button" class="bk-btn bk-btn--sm" @click="peopleQuery.refetch()">Tentar de novo</button>
      </div>
      <EmptyState
        v-else-if="me && !people.length"
        :icon="Users"
        title="Ninguém do time por aqui ainda"
        description="Quando alguém entrar numa das suas empresas, aparece aqui para marcar reunião."
      />
      <TeamPeoplePicker v-else-if="me" v-model="selected" :me="me" :people="people" />

      <div class="bk-field">
        <span id="tmp-duration" class="bk-label">Duração</span>
        <div
          class="bk-seg tmp__seg tmp__seg--duration"
          role="radiogroup"
          aria-labelledby="tmp-duration"
          @keydown="onRadioKey($event, DURATION_VALUES, duration, (v) => (duration = v))"
        >
          <button
            v-for="d in DURATION_OPTIONS"
            :key="d.value"
            type="button"
            role="radio"
            class="bk-seg__btn"
            :class="{ 'is-active': duration === d.value }"
            :aria-checked="duration === d.value"
            :tabindex="duration === d.value ? 0 : -1"
            @click="duration = d.value"
          >
            {{ d.label }}
          </button>
        </div>
      </div>

      <div class="bk-field">
        <span id="tmp-window" class="bk-label">Quando</span>
        <div
          class="bk-seg tmp__seg tmp__seg--window"
          role="radiogroup"
          aria-labelledby="tmp-window"
          @keydown="onRadioKey($event, WINDOW_VALUES, windowKey, (v) => (windowKey = v))"
        >
          <button
            v-for="w in WINDOW_OPTIONS"
            :key="w.key"
            type="button"
            role="radio"
            class="bk-seg__btn"
            :class="{ 'is-active': windowKey === w.key }"
            :aria-checked="windowKey === w.key"
            :tabindex="windowKey === w.key ? 0 : -1"
            @click="windowKey = w.key"
          >
            {{ w.label }}
          </button>
        </div>
      </div>

      <label class="tmp__switch">
        <span class="bk-switch">
          <input v-model="workingHours" type="checkbox" data-working-hours />
          <span />
        </span>
        <span class="tmp__switch-text">
          <strong>Só no horário de trabalho</strong>
          <small>
            {{
              workingHours
                ? 'O horário da página de cada um; sem página, das 9h às 18h, de segunda a sexta.'
                : 'Vale das 7h às 22h de cada um, avisando quem fica fora do horário.'
            }}
          </small>
        </span>
      </label>

      <p v-if="!googleOk" class="bk-alert bk-alert--warn" data-needs-google>
        <TriangleAlert :size="15" />
        <span>Dá para procurar horários, mas para marcar você precisa do Google conectado: a reunião nasce na sua agenda, com Meet.</span>
      </p>
    </section>

    <TeamSlotsCard
      class="tmp__results"
      :data="shownData"
      :loading="availability.isLoading.value || (hasSelection && availability.isFetching.value && !availability.data.value)"
      :fetching="availability.isFetching.value"
      :stale="stale"
      :error-message="errorMessage"
      :has-selection="hasSelection"
      :me-id="me?.id ?? ''"
      @pick="pick"
      @retry="availability.refetch()"
    />

    <TeamUpcomingCard class="tmp__upcoming" :me-id="me?.id ?? ''" />

    <TeamConfirmDialog
      v-model="dialogOpen"
      :choice="chosen"
      :availability="availability.data.value ?? null"
      :me-id="me?.id ?? ''"
      :can-book="googleOk"
      @conflict="onConflict"
    />
  </div>
</template>

<style scoped>
.tmp {
  display: grid;
  grid-template-columns: minmax(300px, 360px) minmax(0, 1fr);
  grid-template-areas:
    'form results'
    'upcoming results';
  grid-template-rows: auto 1fr;
  align-items: start;
  gap: 14px;
  padding-top: 4px;
}

.tmp__form {
  display: flex;
  grid-area: form;
  flex-direction: column;
  gap: 16px;
  padding: 16px 18px;
}

.tmp__results {
  grid-area: results;
}

.tmp__upcoming {
  grid-area: upcoming;
}

.tmp__loading {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tmp__error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.tmp__seg {
  display: grid;
  align-self: stretch;
}

.tmp__seg--duration {
  grid-template-columns: repeat(6, minmax(0, 1fr));
}

.tmp__seg--window {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.tmp__seg .bk-seg__btn {
  padding: 0 4px;
}

.tmp__switch {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  cursor: pointer;
}

.tmp__switch .bk-switch {
  margin-top: 1px;
}

.tmp__switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.tmp__switch-text strong {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.tmp__switch-text small {
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.45;
}

@media (max-width: 900px) {
  .tmp {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'form'
      'results'
      'upcoming';
    grid-template-rows: none;
  }
}

@media (max-width: 640px) {
  .tmp__form {
    padding: 14px;
  }

  .tmp__seg .bk-seg__btn {
    min-height: 40px;
  }
}
</style>
