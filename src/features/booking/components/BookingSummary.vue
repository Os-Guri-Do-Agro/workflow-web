<script setup lang="ts">
/**
 * Resumo da reunião (confirmação e página de gerenciar). Mostra a hora no fuso
 * de quem está olhando e, quando o anfitrião está em outro fuso, a hora dele
 * também: "10:00 para você, 14:00 para o Emílio" é o que evita o "achei que
 * era no seu horário".
 */
import { computed, ref } from 'vue'
import { CalendarDays, Check, Copy, Globe, User, Users } from 'lucide-vue-next'
import type { BookingLocation } from '@/service/booking/booking-service'
import { formatDayOf, formatTime, formatTimeRange, gmtOffset, zoneLabel } from '../booking-time'
import { locationIcon } from '../booking-calendly'

const props = defineProps<{
  startAt: string
  endAt: string
  timezone: string
  hostName: string
  hostTimezone: string
  inviteeName?: string
  inviteeEmail?: string
  meetLink?: string | null
  /** Local da reunião marcada (telefone, endereço, link). Sem ele: o Meet. */
  location?: BookingLocation | null
  guests?: string[]
  canceled?: boolean
}>()

/** Onde: o local da reserva ou, na falta (API antiga), o Meet. */
const where = computed(() => {
  const loc = props.location
  if (loc && loc.kind !== 'google_meet') {
    return { kind: loc.kind, title: loc.title, text: loc.detail ?? loc.title, url: loc.url, copy: loc.phone ?? loc.url ?? loc.detail }
  }
  const meet = props.meetLink ?? loc?.url ?? null
  return meet
    ? { kind: 'google_meet' as const, title: 'Google Meet', text: meet.replace(/^https?:\/\//, ''), url: meet, copy: meet }
    : null
})
const WhereIcon = computed(() => locationIcon(where.value?.kind))

const otherZone = computed(
  () =>
    props.hostTimezone !== props.timezone &&
    gmtOffset(props.hostTimezone, Date.parse(props.startAt)) !==
      gmtOffset(props.timezone, Date.parse(props.startAt)),
)

const copied = ref(false)
async function copyMeet() {
  if (!where.value?.copy) return
  try {
    await navigator.clipboard.writeText(where.value.copy)
    copied.value = true
    setTimeout(() => (copied.value = false), 1800)
  } catch {
    /* clipboard bloqueado: o link continua clicável */
  }
}
</script>

<template>
  <dl class="bs" :class="{ 'bs--canceled': canceled }">
    <div class="bs__row">
      <dt><CalendarDays :size="18" :stroke-width="1.75" /><span class="bk-sr">Quando</span></dt>
      <dd>
        <span class="bs__when">{{ formatDayOf(startAt, timezone) }}</span>
        <span class="bs__time">{{ formatTimeRange(startAt, endAt, timezone) }}</span>
        <span v-if="otherZone" class="bs__note">
          {{ formatTime(startAt, hostTimezone) }} para {{ hostName }} ({{ gmtOffset(hostTimezone, Date.parse(startAt)) }})
        </span>
      </dd>
    </div>
    <div class="bs__row">
      <dt><Globe :size="18" :stroke-width="1.75" /><span class="bk-sr">Fuso</span></dt>
      <dd>{{ zoneLabel(timezone, Date.parse(startAt)) }}</dd>
    </div>
    <div v-if="inviteeName" class="bs__row">
      <dt><User :size="18" :stroke-width="1.75" /><span class="bk-sr">Convidado</span></dt>
      <dd>
        {{ inviteeName }}
        <span v-if="inviteeEmail" class="bs__note">{{ inviteeEmail }}</span>
      </dd>
    </div>
    <div v-if="where && !canceled" class="bs__row">
      <dt><component :is="WhereIcon" :size="18" :stroke-width="1.75" /><span class="bk-sr">Local</span></dt>
      <dd class="bs__meet">
        <span class="bs__where">
          <span v-if="where.kind !== 'google_meet'" class="bs__note">{{ where.title }}</span>
          <a v-if="where.url" :href="where.url" target="_blank" rel="noopener noreferrer">{{ where.text }}</a>
          <span v-else class="bs__where-text">{{ where.text }}</span>
        </span>
        <button
          v-if="where.copy"
          type="button"
          class="bs__copy"
          :aria-label="copied ? 'Copiado' : `Copiar ${where.kind === 'google_meet' ? 'link do Meet' : where.title.toLowerCase()}`"
          @click="copyMeet"
        >
          <component :is="copied ? Check : Copy" :size="15" />
        </button>
      </dd>
    </div>
    <div v-if="guests?.length" class="bs__row">
      <dt><Users :size="18" :stroke-width="1.75" /><span class="bk-sr">Convidados</span></dt>
      <dd>
        <span v-for="guest in guests" :key="guest" class="bs__guest">{{ guest }}</span>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
/*
 * Resumo da reunião como lista agrupada (iOS) no cinza quente do Notion: um
 * bloco sem borda, fio fino entre as linhas começando no texto.
 */
.bs {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 2px 18px;
  border-radius: var(--radius-lg);
  background: var(--surface-2);
  text-align: left;
}

.bs__row {
  position: relative;
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
  padding: 14px 0;
}

.bs__row + .bs__row::before {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  left: 34px;
  height: 1px;
  background: var(--border);
}

.bs dt {
  padding-top: 1px;
  color: var(--text-3);
}

.bs dd {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  min-width: 0;
  color: var(--text);
  font-size: 15px;
  line-height: 1.45;
}

.bs__when {
  font-weight: 600;
}

.bs__when::first-letter {
  text-transform: uppercase;
}

.bs__time {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.bs--canceled .bs__time,
.bs--canceled .bs__when {
  text-decoration: line-through;
  color: var(--text-3);
}

.bs__note {
  color: var(--text-3);
  font-size: 13px;
}

.bs__meet {
  flex-direction: row !important;
  align-items: center;
  gap: 10px !important;
}

.bs__meet a {
  min-width: 0;
  overflow: hidden;
  color: var(--accent-ink);
  font-weight: 500;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bs__meet a:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}

.bs__where {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.bs__where-text {
  overflow-wrap: anywhere;
  font-weight: 500;
}

.bs__guest {
  color: var(--text-2);
  font-size: 14px;
  overflow-wrap: anywhere;
}

.bs__copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  margin: -4px -6px -4px 0;
  border: none;
  border-radius: 50%;
  background: transparent;
  color: var(--accent-ink);
  cursor: pointer;
  transition: background var(--motion-fast) var(--motion-ease);
}

.bs__copy:hover {
  background: var(--pb-fill-strong, var(--surface-3));
}

.bs__copy:focus-visible {
  outline: none;
  box-shadow: var(--pb-ring, 0 0 0 2px var(--accent));
}
</style>
