<script setup lang="ts">
/**
 * `/agendar/:slug` — a página de uma pessoa, com os tipos de reunião dela.
 * Com UM tipo só, vai direto para o calendário: a lista com um item seria um
 * clique a mais sem escolha nenhuma.
 */
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CalendarOff, ChevronRight, Globe, Video } from 'lucide-vue-next'
import { bookingErrorMessage } from '../booking-errors'
import { publicBookingService, type PublicEventType, type PublicPage } from '@/service/booking/booking-service'
import PublicBookingFrame from '../components/PublicBookingFrame.vue'
import { browserTimeZone, durationBadge as badge, zoneLabel } from '../booking-time'
import { durationsLabel, embedModeOf, embedQuery, locationIcon, themeOf, typeColor } from '../booking-calendly'

const route = useRoute()
const router = useRouter()
const slug = String(route.params.slug ?? '')
const embedMode = embedModeOf(route.query)
const forceTheme = themeOf(route.query)
const keep = embedQuery(route.query)

const durationsOf = (type: PublicEventType) => (type.durations?.length ? type.durations : [type.durationMin])

const page = ref<PublicPage | null>(null)
const error = ref<string | null>(null)
const loading = ref(true)
const visitorZone = zoneLabel(browserTimeZone())

onMounted(async () => {
  try {
    const data = await publicBookingService.page(slug)
    if (data.eventTypes.length === 1 && data.accepting) {
      await router.replace({
        name: 'public-booking-event',
        params: { slug: data.slug, eventSlug: data.eventTypes[0]!.slug },
        query: keep,
      })
      return
    }
    page.value = data
    document.title = data.brand?.title?.trim() || `Agendar com ${data.host.name}`
  } catch (e) {
    error.value = bookingErrorMessage(e, 'Não foi possível abrir esta página agora.')
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <PublicBookingFrame v-if="loading" loading :embed="embedMode === 'inline'" :popup="embedMode === 'popup'" :force-theme="forceTheme" />

  <PublicBookingFrame v-else-if="error || !page" compact :embed="embedMode === 'inline'" :popup="embedMode === 'popup'" :force-theme="forceTheme">
    <div class="pb-state">
      <span class="pb-state__icon"><CalendarOff :size="24" :stroke-width="1.75" /></span>
      <h1>Agenda indisponível</h1>
      <p>{{ error }}</p>
    </div>
  </PublicBookingFrame>

  <PublicBookingFrame
    v-else
    :host-name="page.host.name"
    :headline="page.host.headline"
    :avatar-url="page.host.avatarUrl"
    :brand="page.brand"
    :embed="embedMode === 'inline'"
    :popup="embedMode === 'popup'"
    :force-theme="forceTheme"
  >
    <template #aside>
      <div class="pb-intro">
        <p class="pb-intro__lead">
          Escolha o tipo de reunião e um horário livre na agenda de {{ page.host.name }}.
        </p>
        <ul class="bk-facts">
          <li class="bk-fact">
            <Video :size="18" />
            <span>Convite por e-mail <span class="bk-fact__sub">Com o local ou o link da reunião</span></span>
          </li>
          <li class="bk-fact">
            <Globe :size="18" />
            <span>Horários no seu fuso <span class="bk-fact__sub">{{ visitorZone }}</span></span>
          </li>
        </ul>
      </div>
    </template>

    <div v-if="!page.accepting" class="pb-state">
      <span class="pb-state__icon"><CalendarOff :size="24" :stroke-width="1.75" /></span>
      <h2>Agenda temporariamente indisponível</h2>
      <p>
        {{ page.host.name }} não está recebendo agendamentos por aqui no momento. Tente de novo mais
        tarde.
      </p>
    </div>

    <div v-else-if="!page.eventTypes.length" class="pb-state">
      <span class="pb-state__icon"><CalendarOff :size="24" :stroke-width="1.75" /></span>
      <h2>Nenhum tipo de reunião disponível</h2>
      <p>Volte mais tarde ou fale direto com {{ page.host.name }}.</p>
    </div>

    <template v-else>
      <header class="pb-head">
        <h2>Escolha o tipo de reunião</h2>
        <p>{{ page.eventTypes.length }} opções. Os horários livres aparecem no próximo passo.</p>
      </header>

      <ul class="pb-types">
        <li v-for="type in page.eventTypes" :key="type.slug">
          <RouterLink
            class="pb-type"
            :to="{ name: 'public-booking-event', params: { slug: page.slug, eventSlug: type.slug }, query: keep }"
            :style="{ '--type-color': typeColor(type) }"
          >
            <span class="pb-type__dur" aria-hidden="true">
              <strong>{{ badge(type.durationMin).value }}</strong>
              <small v-if="badge(type.durationMin).unit">{{ badge(type.durationMin).unit }}</small>
            </span>
            <span class="pb-type__body">
              <span class="pb-type__title">
                <span v-if="typeColor(type)" class="pb-type__dot" aria-hidden="true" />
                {{ type.title }}
              </span>
              <span class="pb-type__meta">
                <span>{{ durationsLabel(durationsOf(type)) }}</span>
                <span class="pb-type__loc">
                  <component :is="locationIcon(type.location?.kind)" :size="14" :stroke-width="1.75" />
                  {{ type.location?.title ?? 'Google Meet' }}
                </span>
              </span>
              <span v-if="type.description" class="pb-type__desc">{{ type.description }}</span>
            </span>
            <ChevronRight :size="20" :stroke-width="2" class="pb-type__go" />
          </RouterLink>
        </li>
      </ul>
    </template>
  </PublicBookingFrame>
</template>

<style scoped>
.pb-intro {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-top: 22px;
  border-top: 1px solid var(--border);
}

.pb-intro__lead {
  margin: 0;
  color: var(--text-2);
  font-size: 15px;
  line-height: 1.55;
}

.pb-head {
  margin-bottom: 24px;
}

.pb-head h2 {
  margin: 0;
  color: var(--text);
  font-size: 24px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.025em;
}

.pb-head p {
  margin: 6px 0 0;
  color: var(--text-3);
  font-size: 15px;
  line-height: 1.5;
}

/*
 * Lista agrupada do iOS: um bloco só de cantos arredondados, linhas separadas
 * por fio fino que começa no texto (não na borda), seta cinza no fim.
 */
.pb-types {
  display: flex;
  flex-direction: column;
  max-width: 720px;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  list-style: none;
}

.pb-types li + li {
  position: relative;
}

.pb-types li + li::before {
  content: '';
  position: absolute;
  top: 0;
  right: 0;
  left: 86px;
  height: 1px;
  background: var(--border);
}

.pb-type {
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 84px;
  padding: 16px 16px 16px 18px;
  color: inherit;
  text-decoration: none;
  transition: background var(--motion-fast) var(--motion-ease);
}

.pb-type:hover {
  background: var(--pb-fill);
}

.pb-type:active {
  background: var(--pb-fill-strong);
}

.pb-type:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px var(--accent);
  border-radius: var(--radius-lg);
}

/* Duração em destaque: é o que mais diferencia um tipo do outro. */
.pb-type__dur {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: var(--pb-fill);
  color: var(--text);
  line-height: 1;
}

.pb-type__dur strong {
  font-size: 18px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.02em;
}

.pb-type__dur small {
  margin-top: 3px;
  color: var(--text-3);
  font-size: 11.5px;
  font-weight: 500;
}

.pb-type__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.pb-type__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: -0.012em;
}

/* Cor do tipo como sinal: um ponto antes do nome. */
.pb-type__dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--type-color, transparent);
}

.pb-type__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 12px;
  color: var(--text-3);
  font-size: 14px;
}

.pb-type__loc {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.pb-type__desc {
  display: -webkit-box;
  margin-top: 2px;
  overflow: hidden;
  color: var(--text-2);
  font-size: 14px;
  line-height: 1.5;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.pb-type__go {
  flex-shrink: 0;
  color: var(--text-4);
}

.pb-type:hover .pb-type__go {
  color: var(--text-3);
}

.pb-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 40px 8px;
  text-align: center;
}

.pb-state__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-bottom: 10px;
  border-radius: 50%;
  background: var(--pb-fill);
  color: var(--text-3);
}

.pb-state h1,
.pb-state h2 {
  margin: 0;
  color: var(--text);
  font-size: 20px;
  font-weight: 650;
  letter-spacing: -0.018em;
}

.pb-state p {
  max-width: 360px;
  margin: 0;
  color: var(--text-3);
  font-size: 15px;
  line-height: 1.5;
}

@container bk-step (min-width: 820px) {
  .pb-head h2 {
    font-size: 28px;
  }
}

@container bk-step (max-width: 480px) {
  .pb-type {
    align-items: flex-start;
    gap: 14px;
    padding: 14px 12px 14px 14px;
  }

  .pb-types li + li::before {
    left: 80px;
  }

  .pb-type__go {
    align-self: center;
  }
}
</style>
