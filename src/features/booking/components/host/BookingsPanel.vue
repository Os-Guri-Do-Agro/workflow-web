<script setup lang="ts">
/**
 * Reuniões marcadas pela página (spec central/03, C14): escopo com contador
 * (próximas, passadas, canceladas), busca por nome ou e-mail, filtro por tipo
 * e páginas de 50. Agrupadas por dia, uma linha por reunião, e a linha abre o
 * detalhe (respostas, convidados, local, "não compareceu", cancelar, link de
 * remarcar).
 *
 * A hora aparece no fuso do NAVEGADOR do anfitrião (onde ele está agora,
 * igual ao /calendar), e o fuso do convidado aparece ao lado quando é outro:
 * "10:00 · 14:00 em Lisboa" é o lembrete que evita cumprimentar com "bom dia"
 * às 18h dela.
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import {
  CalendarCheck2,
  CalendarX2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Globe,
  History,
  MessageSquareText,
  Search,
  SearchX,
  UserX,
  Users,
  Video,
  X,
} from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useToast } from '@/composables/useToast'
import { isRefreshingList, useDelayedFlag } from '@/composables/ux'
import { getApiErrorMessage } from '@/service/api'
import {
  bookingService,
  type BookingEventType,
  type BookingSearchParams,
  type HostBooking,
  type SearchScope,
} from '@/service/booking/booking-service'
import BookingAvatar from '../BookingAvatar.vue'
import BookingDetailDialog from './BookingDetailDialog.vue'
import { bookingKeys, useBookingSearch } from '../../composables/useBookingSettings'
import { MEETING_PARAM, findCachedBooking, meetingIdFrom } from '../../booking-deeplink'
import {
  addDays,
  browserTimeZone,
  dateKeyInZone,
  formatDateKey,
  formatTime,
  gmtOffset,
  todayKey,
  zoneCity,
  zoneLabel,
} from '../../booking-time'
import { locationIcon, typeColor } from '../../booking-calendly'

const props = defineProps<{ publicUrl: string; eventTypes: BookingEventType[] }>()

const PAGE_SIZE = 50
const scope = ref<Exclude<SearchScope, 'all'>>('upcoming')
const typeFilter = ref<string>('')
const query = ref('')
const debounced = ref('')
const page = ref(1)
let debounceTimer: ReturnType<typeof setTimeout> | null = null

watch(query, (value) => {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounced.value = value.trim()
    page.value = 1
  }, 250)
})
watch([scope, typeFilter], () => (page.value = 1))

const params = computed<BookingSearchParams>(() => ({
  scope: scope.value,
  eventTypeId: typeFilter.value || undefined,
  q: debounced.value || undefined,
  page: page.value,
  pageSize: PAGE_SIZE,
}))
const search = useBookingSearch(params)
const { data, isLoading, isError, refetch } = search
/** Fio discreto só enquanto a lista do filtro anterior espera a nova (X4); a atualização sozinha não anima. */
const refreshing = isRefreshingList(search)
const { error: showError } = useToast()
const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()

const tz = browserTimeZone()
const today = todayKey(tz)
const tzName = zoneLabel(tz)

const SCOPES: Array<{ key: Exclude<SearchScope, 'all'>; label: string }> = [
  { key: 'upcoming', label: 'Próximas' },
  { key: 'past', label: 'Passadas' },
  { key: 'canceled', label: 'Canceladas' },
]

const typeItems = computed(() => [
  { label: 'Todos os tipos', value: '' },
  ...props.eventTypes.map((t) => ({ label: t.title, value: t.id })),
])

const filtered = computed(() => !!debounced.value || !!typeFilter.value)
const items = computed(() => data.value?.items ?? [])
const total = computed(() => data.value?.total ?? 0)
const pages = computed(() => Math.max(1, Math.ceil(total.value / PAGE_SIZE)))
const range = computed(() => {
  const start = (page.value - 1) * PAGE_SIZE + 1
  return `${Math.min(start, total.value)}–${Math.min(page.value * PAGE_SIZE, total.value)} de ${total.value}`
})

const groups = computed(() => {
  const map = new Map<string, HostBooking[]>()
  for (const booking of items.value) {
    const key = dateKeyInZone(booking.startAt, tz)
    const list = map.get(key)
    if (list) list.push(booking)
    else map.set(key, [booking])
  }
  return [...map.entries()]
})

function dayTitle(key: string) {
  if (key === today) return 'Hoje'
  if (key === addDays(today, 1)) return 'Amanhã'
  if (key === addDays(today, -1)) return 'Ontem'
  const weekday = formatDateKey(key, { weekday: 'long' })
  return weekday.charAt(0).toUpperCase() + weekday.slice(1)
}

function dayDate(key: string) {
  const sameYear = key.slice(0, 4) === today.slice(0, 4)
  const date = formatDateKey(key, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) })
  const near = key === today || key === addDays(today, 1) || key === addDays(today, -1)
  return near ? `${formatDateKey(key, { weekday: 'long' })}, ${date}` : date
}

function otherZone(booking: HostBooking) {
  return gmtOffset(booking.inviteeTimezone, Date.parse(booking.startAt)) !== gmtOffset(tz, Date.parse(booking.startAt))
}

const isLive = (b: HostBooking) =>
  b.status === 'CONFIRMED' && Date.parse(b.startAt) <= Date.now() && Date.parse(b.endAt) > Date.now()

const answersCount = (b: HostBooking) => (b.answers?.length ?? 0) + (b.notes ? 1 : 0)

const emptyTitle = computed(() => {
  if (filtered.value) return 'Nada encontrado'
  return scope.value === 'upcoming'
    ? 'Nenhuma reunião marcada'
    : scope.value === 'past'
      ? 'Nenhuma reunião passada'
      : 'Nenhuma reunião cancelada'
})

function clearFilters() {
  query.value = ''
  debounced.value = ''
  typeFilter.value = ''
}

// ─── Detalhe ────────────────────────────────────────────────────────────────
// O detalhe aberto mora na URL (`?reuniao=<id>`, spec central/03, C21): o
// "Abrir" do Hoje cai direto nele, recarregar a página mantém, e fechar tira.
const detailOpen = ref(false)
const selected = ref<HostBooking | null>(null)
const opening = ref(false)
/** "abrindo a reunião..." só se a espera passar de 200 ms (X5). */
const openingShown = useDelayedFlag(opening, { delay: 200 })
let openSeq = 0

function setMeetingParam(id: string | null) {
  if (meetingIdFrom(route.query) === id) return
  void router.replace({ query: { ...route.query, [MEETING_PARAM]: id ?? undefined } })
}

function openDetail(booking: HostBooking) {
  openSeq++
  opening.value = false
  selected.value = booking
  detailOpen.value = true
  setMeetingParam(booking.id)
}

async function openById(id: string) {
  if (detailOpen.value && selected.value?.id === id) return
  const seq = ++openSeq
  // Na lista à vista ou em outra lista do cache (as "próximas" do resumo): abre na hora.
  const known =
    items.value.find((b) => b.id === id) ??
    findCachedBooking<HostBooking>(queryClient.getQueriesData({ queryKey: bookingKeys.all }), id)
  if (known) {
    selected.value = known
    detailOpen.value = true
    return
  }
  // Fora da lista (passada, cancelada, outra página): o detalhe vem da API e o diálogo não pede de novo.
  opening.value = true
  try {
    const detail = await bookingService.bookingDetail(id)
    if (seq !== openSeq || meetingIdFrom(route.query) !== id) return
    selected.value = detail
    detailOpen.value = true
  } catch (e) {
    if (seq !== openSeq) return
    showError(getApiErrorMessage(e, 'Não foi possível abrir essa reunião. Ela pode ter sido apagada ou ser de outra agenda.'))
    setMeetingParam(null)
  } finally {
    if (seq === openSeq) opening.value = false
  }
}

watch(
  () => meetingIdFrom(route.query),
  (id) => {
    if (id) {
      void openById(id)
      return
    }
    // O parâmetro saiu (voltar do navegador, outro link): o diálogo fecha junto.
    openSeq++
    opening.value = false
    if (detailOpen.value) detailOpen.value = false
  },
  { immediate: true },
)

watch(detailOpen, (isOpen) => {
  if (!isOpen) setMeetingParam(null)
})

// ─── Link (estado vazio) ────────────────────────────────────────────────────
const copied = ref(false)
async function copyLink() {
  try {
    await navigator.clipboard.writeText(props.publicUrl)
    copied.value = true
    setTimeout(() => (copied.value = false), 1600)
  } catch {
    showError('Não foi possível copiar. Selecione o link e copie manualmente.')
  }
}
</script>

<template>
  <div class="bp">
    <div class="bp__bar">
      <div class="bk-seg" role="tablist" aria-label="Filtrar reuniões">
        <button
          v-for="s in SCOPES"
          :key="s.key"
          type="button"
          role="tab"
          class="bk-seg__btn"
          :class="{ 'is-active': scope === s.key }"
          :aria-selected="scope === s.key"
          @click="scope = s.key"
        >
          {{ s.label }}
          <span v-if="data" class="bk-seg__count">{{ data.counts[s.key] }}</span>
        </button>
      </div>

      <div class="bp__filters">
        <label class="bp__search">
          <Search :size="14" aria-hidden="true" />
          <input v-model="query" type="search" placeholder="Buscar nome ou e-mail" aria-label="Buscar reuniões por nome ou e-mail" />
          <button v-if="query" type="button" class="bp__clear" aria-label="Limpar busca" @click="query = ''">
            <X :size="13" />
          </button>
        </label>
        <div v-if="eventTypes.length > 1" class="bp__type">
          <AppSelect v-model="typeFilter" :items="typeItems" density="compact" label="Filtrar por tipo" />
        </div>
      </div>
    </div>

    <p class="bp__tz" :title="`Horários mostrados no fuso do seu navegador: ${tzName}`">
      <Globe :size="13" />
      {{ tzName }}
      <span v-if="openingShown" class="bp__refreshing" role="status">abrindo a reunião...</span>
      <span v-else-if="refreshing" class="bp__refreshing">atualizando...</span>
    </p>

    <div v-if="isLoading" class="bp__loading" aria-busy="true">
      <div v-for="n in 2" :key="n" class="bp__group">
        <span class="bk-skel" style="width: 160px; height: 14px; margin-bottom: 12px" />
        <div class="bk-card bp__skel-card">
          <span v-for="r in 3 - n + 1" :key="r" class="bk-skel bp__skel-row" />
        </div>
      </div>
    </div>

    <EmptyState
      v-else-if="isError"
      :icon="CalendarX2"
      title="Não foi possível carregar as reuniões"
      description="Confira sua conexão e tente de novo."
    >
      <template #action>
        <button type="button" class="bk-btn" @click="refetch()">Tentar de novo</button>
      </template>
    </EmptyState>

    <div v-else-if="!groups.length" class="bp__empty bk-card">
      <EmptyState
        :icon="filtered ? SearchX : scope === 'upcoming' ? CalendarCheck2 : scope === 'past' ? History : CalendarX2"
        :title="emptyTitle"
        :description="
          filtered
            ? 'Nenhuma reunião com esse filtro. Tente outro nome ou limpe os filtros.'
            : scope === 'upcoming'
              ? 'Divulgue o link da sua página: as reuniões marcadas aparecem aqui na hora, sem recarregar.'
              : undefined
        "
      >
        <template v-if="filtered" #action>
          <button type="button" class="bk-btn" @click="clearFilters">Limpar filtros</button>
        </template>
        <template v-else-if="scope === 'upcoming'" #action>
          <button type="button" class="bk-btn bk-btn--primary" @click="copyLink">
            <component :is="copied ? Check : Copy" :size="14" />
            {{ copied ? 'Copiado' : 'Copiar link da página' }}
          </button>
        </template>
      </EmptyState>
    </div>

    <div v-else class="bp__groups">
      <section v-for="[key, rows] in groups" :key="key" class="bp__group" :aria-label="`${dayTitle(key)}, ${dayDate(key)}`">
        <header class="bp__day">
          <h3>{{ dayTitle(key) }}</h3>
          <span class="bp__day-date">{{ dayDate(key) }}</span>
          <span class="bp__day-count">{{ rows.length }} {{ rows.length === 1 ? 'reunião' : 'reuniões' }}</span>
        </header>

        <ul class="bp__list bk-card">
          <li
            v-for="b in rows"
            :key="b.id"
            class="bp__row"
            :class="{ 'is-canceled': b.status === 'CANCELED', 'is-live': isLive(b), 'is-past': scope === 'past' }"
          >
            <button type="button" class="bp__open" :aria-label="`Abrir a reunião com ${b.inviteeName}`" @click="openDetail(b)" />
            <div class="bp__time">
              <span class="bp__start">{{ formatTime(b.startAt, tz) }}</span>
              <span class="bp__end">{{ formatTime(b.endAt, tz) }}</span>
            </div>

            <div class="bp__who">
              <BookingAvatar :name="b.inviteeName" :size="32" />
              <div class="bp__who-text">
                <p class="bp__name">
                  <span class="bp__name-text">{{ b.inviteeName }}</span>
                  <span v-if="isLive(b)" class="bk-chip bk-chip--accent bp__live"><span class="bk-dot" /> Agora</span>
                  <span v-else-if="b.noShowAt" class="bk-chip bk-chip--warn"><UserX :size="11" /> Não veio</span>
                  <span v-else-if="b.rescheduleCount && b.status === 'CONFIRMED'" class="bk-chip">Remarcada</span>
                </p>
                <span class="bp__email">{{ b.inviteeEmail }}</span>
              </div>
            </div>

            <div class="bp__what">
              <p class="bp__type">
                <span class="bk-swatch" :style="{ background: typeColor(b.eventType) }" aria-hidden="true" />
                {{ b.eventType.title }}
              </p>
              <p class="bp__meta">
                <span class="bp__loc">
                  <component :is="locationIcon(b.location?.kind)" :size="12" />
                  {{ b.location?.title ?? 'Google Meet' }}
                </span>
                <span v-if="b.guests?.length" class="bp__loc" :title="b.guests.join(', ')">
                  <Users :size="12" />
                  +{{ b.guests.length }}
                </span>
                <span v-if="answersCount(b)" class="bp__loc" title="Respostas do formulário">
                  <MessageSquareText :size="12" />
                  {{ answersCount(b) }}
                </span>
                <span v-if="otherZone(b)" class="bp__zone" :title="`Fuso do convidado: ${zoneLabel(b.inviteeTimezone, Date.parse(b.startAt))}`">
                  <Globe :size="12" />
                  {{ formatTime(b.startAt, b.inviteeTimezone) }} em {{ zoneCity(b.inviteeTimezone) }}
                </span>
              </p>
            </div>

            <div class="bp__actions">
              <a
                v-if="b.meetLink && b.status === 'CONFIRMED' && scope === 'upcoming' && (b.location?.kind ?? 'google_meet') === 'google_meet'"
                class="bk-btn bk-btn--sm"
                :class="{ 'bk-btn--primary': isLive(b) }"
                :href="b.meetLink"
                target="_blank"
                rel="noopener noreferrer"
              >
                <Video :size="14" />
                {{ isLive(b) ? 'Entrar' : 'Meet' }}
              </a>
              <ChevronRight :size="16" class="bp__chev" aria-hidden="true" />
            </div>

            <p v-if="b.status === 'CANCELED'" class="bp__canceled">
              Cancelada {{ b.canceledBy === 'INVITEE' ? 'pelo convidado' : 'por você' }}{{ b.cancelReason ? `: “${b.cancelReason}”` : '' }}
            </p>
          </li>
        </ul>
      </section>

      <nav v-if="pages > 1" class="bp__pager" aria-label="Páginas">
        <span class="bp__range">{{ range }}</span>
        <button type="button" class="bk-icon-btn" :disabled="page <= 1" aria-label="Página anterior" @click="page -= 1">
          <ChevronLeft :size="16" />
        </button>
        <span class="bp__page">{{ page }} / {{ pages }}</span>
        <button type="button" class="bk-icon-btn" :disabled="page >= pages" aria-label="Próxima página" @click="page += 1">
          <ChevronRight :size="16" />
        </button>
      </nav>
    </div>

    <BookingDetailDialog v-model="detailOpen" :booking="selected" />
  </div>
</template>

<style scoped>
.bp {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 4px;
}

.bp__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
}

.bp__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.bp__search {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: 240px;
  height: 34px;
  padding: 0 8px 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text-3);
}

.bp__search:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.bp__search input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
  outline: none;
}

.bp__search input::-webkit-search-cancel-button {
  display: none;
}

.bp__clear {
  display: inline-flex;
  padding: 2px;
  border: none;
  border-radius: 50%;
  background: none;
  color: var(--text-3);
  cursor: pointer;
}

.bp__clear:hover {
  color: var(--text);
}

.bp__type {
  width: 200px;
}

.bp__tz {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--text-3);
  font-size: 12px;
}

.bp__refreshing {
  color: var(--text-4);
}

.bp__loading,
.bp__groups {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.bp__skel-card {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px;
}

.bp__skel-row {
  height: 52px;
  margin: 4px;
}

.bp__empty {
  border-style: dashed;
}

/* ─── Dia ─────────────────────────────────────────────────────────────────── */

.bp__day {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
  padding: 0 2px;
}

.bp__day h3 {
  margin: 0;
  color: var(--text);
  font-size: 14px;
  font-weight: 700;
}

.bp__day-date {
  color: var(--text-3);
  font-size: 12.5px;
}

.bp__day-count {
  margin-left: auto;
  color: var(--text-3);
  font-size: 12px;
}

.bp__list {
  margin: 0;
  padding: 0;
  overflow: hidden;
  list-style: none;
}

/* ─── Linha ───────────────────────────────────────────────────────────────── */

.bp__row {
  position: relative;
  display: grid;
  grid-template-columns: 54px minmax(0, 1.3fr) minmax(0, 1fr) 96px;
  grid-template-areas:
    'time who what actions'
    '.    canceled canceled canceled';
  align-items: center;
  gap: 2px 14px;
  padding: 11px 14px;
  transition: background var(--motion-fast) var(--motion-ease);
}

.bp__row + .bp__row {
  border-top: 1px solid var(--border);
}

.bp__row:hover {
  background: color-mix(in srgb, var(--surface-2) 55%, transparent);
}

/* A linha inteira abre o detalhe; o botão invisível cobre a linha e os links
   (Meet, e-mail) ficam por cima dele. */
.bp__open {
  position: absolute;
  inset: 0;
  z-index: 0;
  border: none;
  background: transparent;
  cursor: pointer;
}

.bp__open:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.bp__row > :not(.bp__open) {
  position: relative;
  z-index: 1;
  pointer-events: none;
}

.bp__row a,
.bp__row button:not(.bp__open) {
  pointer-events: auto;
}

.bp__row.is-live {
  background: var(--accent-wash);
}

.bp__row.is-live::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 3px;
  background: var(--accent);
}

.bp__time {
  grid-area: time;
  display: flex;
  flex-direction: column;
  align-self: start;
  padding-top: 2px;
  font-variant-numeric: tabular-nums;
}

.bp__start {
  color: var(--text);
  font-size: 14.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
}

.bp__end {
  color: var(--text-3);
  font-size: 12px;
}

.bp__who {
  grid-area: who;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.bp__who-text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.bp__name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin: 0;
}

.bp__name-text {
  overflow: hidden;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bp__live .bk-dot {
  animation: bp-blink 1.6s ease-in-out infinite;
}

.bp__email {
  overflow: hidden;
  color: var(--text-3);
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bp__what {
  grid-area: what;
  min-width: 0;
}

.bp__what p {
  margin: 0;
}

.bp__type {
  display: flex;
  align-items: center;
  gap: 7px;
  overflow: hidden;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bp__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 10px;
  margin-top: 2px !important;
  color: var(--text-3);
  font-size: 12px;
}

.bp__loc,
.bp__zone {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.bp__zone {
  color: var(--text-2);
}

.bp__actions {
  grid-area: actions;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
}

.bp__chev {
  color: var(--text-4);
}

.bp__row:hover .bp__chev {
  color: var(--text-2);
}

.bp__canceled {
  grid-area: canceled;
  margin: 4px 0 0;
  color: var(--err);
  font-size: 12.5px;
  line-height: 1.45;
}

.is-canceled .bp__start {
  color: var(--text-3);
  text-decoration: line-through;
}

.is-canceled .bp__who,
.is-canceled .bp__what,
.is-past .bp__who,
.is-past .bp__what {
  opacity: 0.8;
}

.bp__pager {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  color: var(--text-3);
  font-size: 12px;
}

.bp__range {
  margin-right: auto;
}

.bp__page {
  min-width: 48px;
  font-variant-numeric: tabular-nums;
  text-align: center;
}

@keyframes bp-blink {
  50% {
    opacity: 0.35;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bp__live .bk-dot {
    animation: none;
  }
}

/* ─── Telas menores ───────────────────────────────────────────────────────── */

@media (max-width: 720px) {
  .bp__filters {
    width: 100%;
  }

  .bp__search {
    flex: 1;
    width: auto;
    min-width: 0;
  }

  .bp__type {
    width: 100%;
  }

  .bp__row {
    grid-template-columns: 46px minmax(0, 1fr) auto;
    grid-template-areas:
      'time who actions'
      'time what actions'
      '.    canceled canceled';
    align-items: start;
    gap: 6px 10px;
    padding: 12px;
  }

  .bp__day-count {
    display: none;
  }
}
</style>
