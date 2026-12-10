<script setup lang="ts">
/**
 * "Adicionar à agenda" para quem não usa Google Agenda (o convite do Google
 * já entra sozinho na agenda de quem usa). Google e Outlook por link de
 * modelo; o .ics vem da API com o mesmo UID do convite, então importar não
 * duplica o evento.
 */
import { computed } from 'vue'
import { CalendarPlus, Download } from 'lucide-vue-next'
import { googleCalendarUrl, outlookUrl, type CalendarEventInput } from '../booking-calendly'

const props = defineProps<{
  event: CalendarEventInput
  icsUrl: string
}>()

const links = computed(() => [
  { key: 'google', label: 'Google', href: googleCalendarUrl(props.event) },
  { key: 'outlook', label: 'Outlook', href: outlookUrl(props.event, 'live') },
  { key: 'office', label: 'Office 365', href: outlookUrl(props.event, 'office') },
])
</script>

<template>
  <section class="atc" aria-label="Adicionar à agenda">
    <p class="atc__label">
      <CalendarPlus :size="14" />
      Adicionar à agenda
    </p>
    <div class="atc__row">
      <a
        v-for="link in links"
        :key="link.key"
        class="bk-btn bk-btn--sm"
        :href="link.href"
        target="_blank"
        rel="noopener noreferrer"
        :data-calendar="link.key"
      >
        {{ link.label }}
      </a>
      <a class="bk-btn bk-btn--sm" :href="icsUrl" download="reuniao.ics" data-calendar="ics">
        <Download :size="13" />
        Arquivo .ics
      </a>
    </div>
  </section>
</template>

<style scoped>
.atc {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.atc__label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 650;
}

.atc__row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
