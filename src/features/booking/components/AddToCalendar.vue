<script setup lang="ts">
/**
 * "Na sua agenda" (spec central/18, parte C). Diz que o convite do Google já
 * foi para o e-mail da pessoa e sugere UMA agenda pelo domínio dele
 * (`calendarPlan`): no Gmail, conferir o dia (somar outro duplicaria); no
 * Outlook, o Outlook; no iCloud ou num aparelho da Apple, o .ics. As outras
 * opções ficam numa linha embaixo.
 *
 * O .ics vem da API com o MESMO UID do convite: importar não duplica e a
 * remarcação chega nele. Os links de modelo (Google, Outlook) criam uma cópia
 * que não acompanha mudança, por isso a dica do pé.
 */
import { computed } from 'vue'
import { CalendarCheck, CalendarPlus, Download, ExternalLink, MailCheck } from 'lucide-vue-next'
import { googleCalendarUrl, outlookUrl, type CalendarEventInput } from '../booking-calendly'
import { calendarHint, calendarPlan, googleDayUrl, type CalendarOption } from '../calendar-pick'
import { browserTimeZone } from '../booking-time'

const props = withDefaults(
  defineProps<{
    event: CalendarEventInput
    icsUrl: string
    /** E-mail que recebeu o convite; sem ele, nenhum palpite. */
    email?: string | null
    /** Fuso de quem marcou (o dia aberto no Google Agenda). */
    timezone?: string | null
  }>(),
  { email: null, timezone: null },
)

const plan = computed(() =>
  calendarPlan(props.email, typeof navigator === 'undefined' ? '' : navigator.userAgent),
)
const hint = computed(() => calendarHint(plan.value.provider))
const icsLabel = computed(() => (plan.value.appleIcs ? 'Calendário da Apple' : 'Arquivo .ics'))

interface Link {
  key: CalendarOption | 'google-day'
  label: string
  href: string
  download?: string
}

function linkOf(key: CalendarOption | 'google-day'): Link {
  switch (key) {
    case 'google-day':
      return {
        key,
        label: 'Conferir no Google Agenda',
        href: googleDayUrl(props.event.start, props.timezone || browserTimeZone()),
      }
    case 'google':
      return { key, label: 'Google Agenda', href: googleCalendarUrl(props.event) }
    case 'outlook':
      return { key, label: 'Outlook', href: outlookUrl(props.event, 'live') }
    case 'office':
      return { key, label: 'Office 365', href: outlookUrl(props.event, 'office') }
    case 'ics':
      return { key, label: icsLabel.value, href: props.icsUrl, download: 'reuniao.ics' }
  }
}

const primary = computed(() => {
  const p = plan.value.primary
  if (!p) return null
  const link = linkOf(p)
  if (p === 'outlook') link.label = 'Adicionar ao Outlook'
  if (p === 'ics') link.label = plan.value.appleIcs ? 'Adicionar ao Calendário da Apple' : 'Adicionar à agenda (.ics)'
  return link
})
const others = computed(() => plan.value.others.map(linkOf))
</script>

<template>
  <section class="atc" aria-labelledby="atc-title" :data-provider="plan.provider ?? 'none'">
    <div class="atc__head">
      <span class="atc__icon" aria-hidden="true">
        <MailCheck v-if="email" :size="18" :stroke-width="1.75" />
        <CalendarPlus v-else :size="18" :stroke-width="1.75" />
      </span>
      <div class="atc__text">
        <p id="atc-title" class="atc__title">
          <template v-if="email">
            Convite enviado para <strong>{{ email }}</strong>
          </template>
          <template v-else>Adicionar à sua agenda</template>
        </p>
        <p class="atc__hint">{{ hint }}</p>
      </div>
    </div>

    <a
      v-if="primary"
      class="bk-btn atc__primary"
      :href="primary.href"
      :target="primary.download ? undefined : '_blank'"
      :rel="primary.download ? undefined : 'noopener noreferrer'"
      :download="primary.download"
      :data-calendar="primary.key"
      data-primary
    >
      <CalendarCheck v-if="primary.key === 'google-day'" :size="15" />
      <Download v-else-if="primary.download" :size="15" />
      <CalendarPlus v-else :size="15" />
      {{ primary.label }}
      <ExternalLink v-if="!primary.download" :size="13" class="atc__out" />
    </a>

    <div class="atc__others">
      <span class="atc__others-label">{{ primary ? 'Outra agenda' : 'Adicionar a' }}</span>
      <a
        v-for="link in others"
        :key="link.key"
        class="bk-btn bk-btn--sm"
        :href="link.href"
        :target="link.download ? undefined : '_blank'"
        :rel="link.download ? undefined : 'noopener noreferrer'"
        :download="link.download"
        :data-calendar="link.key"
      >
        <Download v-if="link.download" :size="13" />
        {{ link.label }}
      </a>
    </div>

    <p class="atc__tip">Aceitando o convite do e-mail, a sua agenda acompanha se a reunião for remarcada.</p>
  </section>
</template>

<style scoped>
.atc {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  text-align: left;
}

.atc p {
  margin: 0;
}

.atc__head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.atc__icon {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.atc__text {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
}

.atc__title {
  color: var(--text);
  font-size: 15px;
  font-weight: 500;
  line-height: 1.4;
}

.atc__title strong {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.atc__hint {
  color: var(--text-3);
  font-size: 14px;
  line-height: 1.45;
}

/* Ação principal tingida (o botão "tinted" do iOS): cor de ação sem gritar. */
.atc .atc__primary {
  align-self: flex-start;
  min-height: 44px;
  padding: 0 16px;
  border: none;
  border-radius: 12px;
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 15px;
  font-weight: 600;
}

.atc .atc__primary:hover {
  background: color-mix(in srgb, var(--accent) 18%, var(--surface));
}

.atc__out {
  opacity: 0.7;
}

.atc__others {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.atc__others-label {
  margin-right: 4px;
  color: var(--text-3);
  font-size: 13px;
  font-weight: 500;
}

.atc__tip {
  padding-top: 12px;
  border-top: 1px solid var(--border);
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.5;
}

@media (max-width: 520px) {
  .atc .atc__primary {
    align-self: stretch;
    justify-content: center;
  }
}
</style>
