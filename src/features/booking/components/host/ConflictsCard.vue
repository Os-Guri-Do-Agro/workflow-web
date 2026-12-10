<script setup lang="ts">
/**
 * Limites e conflitos do anfitrião (spec central/03, C5 e C6):
 * - teto de reuniões por dia, somando todos os tipos (o teto de cada tipo
 *   continua valendo junto);
 * - agendas do Google que contam como ocupado. A principal conta SEMPRE (é
 *   onde a reunião nasce); as outras (família, outra conta compartilhada) a
 *   pessoa liga aqui.
 */
import { computed, ref, watch } from 'vue'
import { CalendarSearch, Check, Loader2, RotateCw } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import type { BookingPage } from '@/service/booking/booking-service'
import { useBookingSettings, useGoogleCalendars } from '../../composables/useBookingSettings'

const props = defineProps<{ page: BookingPage; googleOk: boolean }>()

const { savePage } = useBookingSettings()
const { success: showSuccess, error: showError } = useToast()
const calendars = useGoogleCalendars(computed(() => props.googleOk))

const LIMITS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20]
const limitItems = computed(() => {
  const current = props.page.dailyLimit ?? 0
  const values = LIMITS.includes(current) ? LIMITS : [...LIMITS, current].sort((a, b) => a - b)
  return values.map((n) => ({
    label: n === 0 ? 'Sem limite' : `Até ${n} ${n === 1 ? 'reunião' : 'reuniões'} por dia`,
    value: n,
  }))
})

const savingLimit = ref(false)
async function setLimit(value: number) {
  savingLimit.value = true
  try {
    await savePage.mutateAsync({ dailyLimit: value || null })
    showSuccess(value ? `Até ${value} por dia` : 'Sem limite por dia')
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível salvar o limite.'))
  } finally {
    savingLimit.value = false
  }
}

// ─── Agendas ────────────────────────────────────────────────────────────────
const selected = ref<string[]>([])
watch(
  () => props.page.busyCalendarIds,
  (ids) => (selected.value = [...(ids ?? [])]),
  { immediate: true },
)
const dirty = computed(() => {
  const saved = [...(props.page.busyCalendarIds ?? [])].sort().join('|')
  return [...selected.value].sort().join('|') !== saved
})

function toggle(id: string) {
  selected.value = selected.value.includes(id) ? selected.value.filter((x) => x !== id) : [...selected.value, id]
}

const savingCalendars = ref(false)
async function saveCalendars() {
  savingCalendars.value = true
  try {
    await savePage.mutateAsync({ busyCalendarIds: selected.value })
    showSuccess('Agendas atualizadas')
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível salvar as agendas.'))
  } finally {
    savingCalendars.value = false
  }
}
</script>

<template>
  <section class="cc bk-card" aria-labelledby="cc-title">
    <header class="cc__head">
      <h3 id="cc-title" class="bk-card__title">Limites e conflitos</h3>
      <p class="bk-card__sub">Valem para todos os tipos de reunião da sua página.</p>
    </header>

    <div class="cc__row">
      <div class="cc__label">
        <span class="bk-label">Máximo por dia</span>
        <span class="bk-hint">Somando todos os tipos. Dia cheio some da página.</span>
      </div>
      <div class="cc__control">
        <AppSelect
          :model-value="page.dailyLimit ?? 0"
          :items="limitItems"
          :disabled="savingLimit"
          label="Máximo de reuniões por dia"
          @update:model-value="setLimit(Number($event))"
        />
      </div>
    </div>

    <div class="cc__row cc__row--top">
      <div class="cc__label">
        <span class="bk-label">Agendas que contam como ocupado</span>
        <span class="bk-hint">Compromisso numa delas tira o horário da página.</span>
      </div>
      <div class="cc__control cc__calendars">
        <p v-if="!googleOk" class="cc__note">
          <CalendarSearch :size="14" />
          Conecte o Google Calendar para escolher as agendas.
        </p>

        <div v-else-if="calendars.isLoading.value" class="cc__list" aria-busy="true">
          <span v-for="n in 3" :key="n" class="bk-skel cc__skel" />
        </div>

        <p v-else-if="calendars.isError.value" class="cc__note cc__note--err">
          Não foi possível ler as suas agendas no Google.
          <button type="button" class="bk-btn bk-btn--sm" @click="calendars.refetch()">
            <RotateCw :size="13" />
            Tentar de novo
          </button>
        </p>

        <template v-else>
          <div class="cc__list">
            <label v-for="cal in calendars.data.value ?? []" :key="cal.id" class="bk-check">
              <input
                type="checkbox"
                :checked="cal.primary || selected.includes(cal.id)"
                :disabled="cal.primary || savingCalendars"
                @change="toggle(cal.id)"
              />
              <span>
                {{ cal.name }}
                <span class="bk-check__sub">{{ cal.primary ? 'Principal, conta sempre (a reunião nasce nela)' : 'Agenda extra' }}</span>
              </span>
            </label>
            <p v-if="(calendars.data.value ?? []).length <= 1" class="bk-hint">
              Sua conta só tem a agenda principal.
            </p>
          </div>
          <div v-if="dirty" class="cc__save">
            <button type="button" class="bk-btn" :disabled="savingCalendars" @click="selected = [...(page.busyCalendarIds ?? [])]">
              Desfazer
            </button>
            <button type="button" class="bk-btn bk-btn--primary" :disabled="savingCalendars" @click="saveCalendars">
              <Loader2 v-if="savingCalendars" :size="14" class="bk-spin" />
              <Check v-else :size="14" />
              Salvar agendas
            </button>
          </div>
        </template>
      </div>
    </div>
  </section>
</template>

<style scoped>
.cc {
  display: flex;
  flex-direction: column;
  margin-top: 16px;
}

.cc__head {
  padding: 16px 18px 12px;
}

.cc__row {
  display: grid;
  grid-template-columns: minmax(0, 260px) minmax(0, 1fr);
  align-items: center;
  gap: 10px 24px;
  padding: 14px 18px;
  border-top: 1px solid var(--border);
}

.cc__row--top {
  align-items: start;
}

.cc__label {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.cc__control {
  max-width: 420px;
}

.cc__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cc__skel {
  height: 44px;
}

.cc__note {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--text-3);
  font-size: 12.5px;
}

.cc__note--err {
  color: var(--err);
}

.cc__save {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 10px;
}

@media (max-width: 720px) {
  .cc__row {
    grid-template-columns: minmax(0, 1fr);
  }

  .cc__control {
    max-width: none;
  }
}
</style>
