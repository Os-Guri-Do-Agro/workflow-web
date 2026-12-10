<script setup lang="ts">
/**
 * Horários em comum (spec central/06, T6 a T8): os melhores primeiro, depois
 * todos por dia; com menos de 3 em comum, os horários em que falta só uma
 * pessoa, dizendo quem e por quê. Quem não tem a agenda do Google aparece
 * marcado. Só "livre" ou "ocupado": a API não manda compromisso de ninguém.
 */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { CalendarSearch, ChevronRight, Loader2, TriangleAlert, UserRoundX, Users } from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import type {
  TeamAvailability,
  TeamNearSlot,
  TeamSlot,
} from '@/service/booking/team-meeting-service'
import {
  calendarNote,
  calendarSentence,
  dayLabel,
  firstName,
  groupByDay,
  missReasonLabel,
  outsideNames,
  rangeLabel,
} from '../../team-meeting'
import { formatTime, zoneLabel } from '../../booking-time'

const props = defineProps<{
  data: TeamAvailability | undefined
  loading: boolean
  fetching: boolean
  /** A lista na tela é de uma seleção anterior: esmaecida e sem clique. */
  stale: boolean
  errorMessage: string | null
  hasSelection: boolean
  meId: string
}>()
const emit = defineEmits<{
  pick: [slot: TeamSlot | TeamNearSlot]
  retry: []
}>()

/**
 * Esqueleto só depois de 200 ms (spec central/09, X5): rede rápida não pisca.
 * Antes disso o espaço já fica reservado (as barras existem, invisíveis).
 */
const showSkeleton = ref(false)
let skeletonTimer: ReturnType<typeof setTimeout> | undefined
watch(
  () => props.loading && !props.data,
  (waiting) => {
    clearTimeout(skeletonTimer)
    if (waiting) skeletonTimer = setTimeout(() => (showSkeleton.value = true), 200)
    else showSkeleton.value = false
  },
  { immediate: true },
)
onBeforeUnmount(() => clearTimeout(skeletonTimer))

const DAYS_SHOWN = 4
const showAllDays = ref(false)
watch(
  () => props.data?.generatedAt,
  () => (showAllDays.value = false),
)

const tz = computed(() => props.data?.timezone ?? 'America/Sao_Paulo')
const people = computed(() => props.data?.people ?? [])
const days = computed(() => groupByDay(props.data?.slots ?? [], tz.value))
const visibleDays = computed(() => (showAllDays.value ? days.value : days.value.slice(0, DAYS_SHOWN)))
const showNear = computed(() => !!props.data && props.data.slots.length < 3 && props.data.near.length > 0)
const notes = computed(() =>
  people.value
    .map((p) => ({ id: p.id, text: calendarSentence(p.calendar, p.name, p.isOrganizer) }))
    .filter((n): n is { id: string; text: string } => !!n.text),
)

const personOf = (id: string) => people.value.find((p) => p.id === id)
const nameOf = (id: string) => (id === props.meId ? 'Você' : firstName(personOf(id)?.name ?? 'Alguém'))

function slotMeta(slot: TeamSlot): string {
  const outside = outsideNames(slot, people.value, props.meId)
  return outside.length ? `Fora do horário de ${outside.join(', ')}` : 'Todos livres'
}

function nearText(slot: TeamNearSlot): string {
  const who = nameOf(slot.missing)
  const reason = missReasonLabel(slot.reason)
  return slot.missing === props.meId ? `Falta você (${reason})` : `Falta ${who} (${reason})`
}

const summary = computed(() => {
  const d = props.data
  if (!d) return ''
  const count = d.slots.length
  const tail = `no seu fuso (${zoneLabel(d.timezone)})`
  if (!count) return `Nenhum horário com todos livres, ${tail}.`
  return `${count} ${count === 1 ? 'horário' : 'horários'} com todos livres, ${tail}.`
})
</script>

<template>
  <section
    class="bk-card tsr"
    :class="{ 'is-stale': stale && !!data }"
    aria-labelledby="tsr-title"
    :aria-busy="fetching || stale"
    :data-ready="data && hasSelection && !stale && !fetching ? '' : undefined"
  >
    <header class="tsr__head">
      <div>
        <h3 id="tsr-title" class="bk-card__title">Horários em comum</h3>
        <p v-if="data && hasSelection" class="bk-card__sub" data-summary>{{ summary }}</p>
        <p v-else class="bk-card__sub">O Nevo cruza a agenda do Google de cada um, as reuniões do Nevo e o horário de trabalho.</p>
      </div>
      <span v-if="(fetching || stale) && data && hasSelection" class="tsr__refresh" aria-live="polite">
        <Loader2 :size="13" class="bk-spin" />
        Atualizando
      </span>
    </header>

    <Transition name="tsr-swap" mode="out-in">
    <EmptyState
      v-if="!hasSelection"
      :icon="Users"
      title="Escolha quem vem"
      description="Marque quem vem e o Nevo mostra os horários em que todos estão livres."
    />

    <div v-else-if="loading && !data" class="tsr__loading" aria-label="Procurando horários">
      <span v-for="n in 5" :key="n" class="bk-skel tsr__skel" :class="{ 'is-waiting': !showSkeleton }" />
    </div>

    <div v-else-if="errorMessage && !data" class="tsr__error">
      <p class="bk-alert bk-alert--err">
        <TriangleAlert :size="15" />
        <span>{{ errorMessage }}</span>
      </p>
      <button type="button" class="bk-btn" @click="emit('retry')">Tentar de novo</button>
    </div>

    <div v-else-if="data" class="tsr__content" :inert="stale || undefined">
      <p v-if="errorMessage" class="bk-alert bk-alert--err">
        <TriangleAlert :size="15" />
        <span>{{ errorMessage }} Mostrando a última busca.</span>
      </p>

      <ul class="tsr__people" aria-label="Agenda de cada pessoa">
        <li v-for="p in people" :key="p.id" class="tsr__person" :class="`is-${p.calendar}`">
          <PersonAvatar :id="p.id" :name="p.name" :size="22" decorative />
          <span>{{ p.isOrganizer ? 'Você' : firstName(p.name) }}</span>
          <span class="bk-dot" :title="calendarNote(p.calendar) ?? 'Agenda do Google'" aria-hidden="true" />
        </li>
      </ul>
      <ul v-if="notes.length" class="tsr__notes">
        <li v-for="n in notes" :key="n.id" class="bk-alert bk-alert--warn" data-calendar-note>
          <UserRoundX :size="15" />
          <span>{{ n.text }}</span>
        </li>
      </ul>

      <div v-if="data.best.length" class="tsr__block">
        <h4 class="tsr__label">Melhores horários</h4>
        <ul class="tsr__best">
          <li v-for="slot in data.best" :key="slot.start">
            <button type="button" class="tsr__best-btn" data-best :data-start="slot.start" @click="emit('pick', slot)">
              <span class="tsr__when">
                <span class="tsr__day">{{ dayLabel(slot.start, tz) }}</span>
                <span class="tsr__time">{{ rangeLabel(slot.start, slot.end, tz) }}</span>
              </span>
              <span class="tsr__meta" :class="{ 'is-warn': slot.outside.length }">{{ slotMeta(slot) }}</span>
              <ChevronRight :size="16" class="tsr__go" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>

      <div v-if="days.length" class="tsr__block">
        <h4 class="tsr__label">Todos os horários</h4>
        <div v-for="day in visibleDays" :key="day.key" class="tsr__day-row">
          <span class="tsr__day-name" :title="day.long">{{ day.label }}</span>
          <ul class="tsr__chips" :aria-label="day.long">
            <li v-for="slot in day.slots" :key="slot.start">
              <button
                type="button"
                class="tsr__chip"
                :class="{ 'is-outside': slot.outside.length }"
                :title="slotMeta(slot)"
                data-slot
                :data-start="slot.start"
                @click="emit('pick', slot)"
              >
                {{ formatTime(slot.start, tz) }}
              </button>
            </li>
          </ul>
        </div>
        <button
          v-if="days.length > DAYS_SHOWN"
          type="button"
          class="bk-link tsr__more"
          @click="showAllDays = !showAllDays"
        >
          {{ showAllDays ? 'Mostrar menos' : `Mostrar mais ${days.length - DAYS_SHOWN} ${days.length - DAYS_SHOWN === 1 ? 'dia' : 'dias'}` }}
        </button>
      </div>

      <div v-if="showNear" class="tsr__block" data-near>
        <h4 class="tsr__label">Falta só 1 pessoa</h4>
        <p class="tsr__hint">Dá para marcar assim mesmo: a pessoa recebe o convite e decide.</p>
        <ul class="tsr__near">
          <li v-for="slot in data.near" :key="`${slot.start}-${slot.missing}`">
            <button type="button" class="tsr__near-btn" data-near-slot :data-start="slot.start" @click="emit('pick', slot)">
              <span class="tsr__when">
                <span class="tsr__day">{{ dayLabel(slot.start, tz) }}</span>
                <span class="tsr__time">{{ rangeLabel(slot.start, slot.end, tz) }}</span>
              </span>
              <span class="tsr__missing">
                <PersonAvatar :id="slot.missing" :name="personOf(slot.missing)?.name ?? 'Alguém'" :size="20" decorative />
                {{ nearText(slot) }}
              </span>
              <ChevronRight :size="16" class="tsr__go" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>

      <EmptyState
        v-if="!data.slots.length && !data.near.length"
        :icon="CalendarSearch"
        title="Ninguém está livre junto nesse período"
        description="Tente uma janela maior, uma duração menor ou desligue o “só no horário de trabalho”."
      />
    </div>
    </Transition>
  </section>
</template>

<style scoped>
.tsr {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 16px 18px;
}

.tsr__content {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  transition: opacity var(--motion-fast) var(--motion-ease);
}

.tsr.is-stale .tsr__content {
  opacity: 0.45;
}

.tsr__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.tsr__refresh {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  color: var(--text-3);
  font-size: 12px;
}

.tsr__loading {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tsr__skel {
  display: block;
  height: 44px;
}

.tsr__skel.is-waiting {
  visibility: hidden;
}

/* Troca de estado (vazio, procurando, erro, horários): o conteúdo novo assenta. */
.tsr-swap-enter-active {
  transition:
    opacity var(--motion) var(--motion-ease),
    transform var(--motion) var(--motion-ease);
}

.tsr-swap-leave-active {
  transition: opacity var(--motion-fast) var(--motion-ease);
}

.tsr-swap-enter-from {
  opacity: 0;
  transform: translateY(4px);
}

.tsr-swap-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .tsr-swap-enter-active,
  .tsr-swap-leave-active,
  .tsr__content {
    transition-duration: 1ms;
  }

  .tsr-swap-enter-from {
    transform: none;
  }
}

.tsr__error {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

.tsr__people {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tsr__person {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 2px 9px 2px 3px;
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.tsr__person .bk-dot {
  color: var(--success);
}

.tsr__person.is-none .bk-dot,
.tsr__person.is-unavailable .bk-dot {
  color: var(--warn);
}

.tsr__notes {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tsr__notes .bk-alert {
  padding: 8px 11px;
}

.tsr__block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tsr__label {
  margin: 0;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 650;
}

.tsr__hint {
  margin: -4px 0 0;
  color: var(--text-3);
  font-size: 12px;
}

.tsr__best,
.tsr__near {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  list-style: none;
}

.tsr__best > li + li,
.tsr__near > li + li {
  border-top: 1px solid var(--border);
}

.tsr__best-btn,
.tsr__near-btn {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 48px;
  padding: 8px 12px;
  border: none;
  background: var(--surface);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--motion-fast) var(--motion-ease);
}

.tsr__best-btn:hover,
.tsr__near-btn:hover {
  background: var(--surface-2);
}

.tsr__best-btn:active,
.tsr__near-btn:active {
  background: var(--surface-3);
}

.tsr__chip:active {
  transform: scale(0.97);
}

@media (prefers-reduced-motion: reduce) {
  .tsr__chip:active {
    transform: none;
  }
}

.tsr__best-btn:focus-visible,
.tsr__near-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.tsr__when {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.tsr__day {
  min-width: 96px;
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
}

.tsr__time {
  color: var(--text);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.tsr__meta {
  color: var(--success);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.tsr__meta.is-warn {
  color: var(--warn);
}

.tsr__missing {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.tsr__go {
  color: var(--text-3);
}

.tsr__day-row {
  display: grid;
  grid-template-columns: 110px minmax(0, 1fr);
  align-items: start;
  gap: 10px;
  padding: 6px 0;
  border-top: 1px solid var(--border);
}

.tsr__day-row:first-of-type {
  border-top: none;
}

.tsr__day-name {
  padding-top: 6px;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 650;
}

.tsr__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.tsr__chip {
  min-width: 62px;
  min-height: 32px;
  padding: 0 10px;
  border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border));
  border-radius: var(--radius-sm);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-family: inherit;
  font-size: 13px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease),
    transform var(--motion-fast) var(--motion-ease);
}

.tsr__chip:hover {
  border-color: var(--accent);
}

.tsr__chip:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.tsr__chip.is-outside {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--warn) 55%, var(--border));
  background: transparent;
  color: var(--text-2);
}

.tsr__more {
  align-self: flex-start;
}

@media (max-width: 640px) {
  .tsr {
    padding: 14px;
  }

  .tsr__best-btn,
  .tsr__near-btn {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 10px;
  }

  .tsr__best-btn .tsr__meta,
  .tsr__near-btn .tsr__missing {
    grid-row: 2;
    grid-column: 1;
    white-space: normal;
  }

  .tsr__go {
    grid-row: 1 / span 2;
    grid-column: 2;
  }

  .tsr__day {
    min-width: 0;
  }

  .tsr__day-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 6px;
  }

  .tsr__day-name {
    padding-top: 2px;
  }

  .tsr__chips {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .tsr__chip {
    min-width: 0;
    min-height: 44px;
  }
}
</style>
