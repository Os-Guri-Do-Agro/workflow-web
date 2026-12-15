<script setup lang="ts">
/**
 * Moldura das páginas públicas de agendamento, em tela cheia (spec
 * docs/specs/2026/q4/q4-3/central/18-agenda-tela-cheia-e-marca.md, D2). É a
 * primeira coisa que um cliente externo vê do produto, então ela responde antes
 * de qualquer clique: com quem, quanto tempo, onde e em que fuso.
 *
 * - Computador (1024 px ou mais): coluna da marca de 400 px, da altura da
 *   janela e presa ao rolar (logo, foto, nome, frase, boas-vindas, o tipo
 *   escolhido e "Agendamento pelo Nevo" no pé), e o passo ocupando o resto,
 *   com o conteúdo de no máximo 1100 px no meio. Sem cartão flutuante.
 * - Abaixo disso a coluna da marca vira o cabeçalho e o passo vem embaixo.
 * - Incorporada (`embed`) e popup continuam como eram (sem fundo de página,
 *   coluna de 320 px), só ganham a marca.
 *
 * A marca (`brand`) vira variáveis CSS presas na raiz desta página
 * (`brandStyle`, com o contraste calculado para o tema da vez); o tema e o
 * acento do app não mudam. `brand.showPhoto === false` tira o avatar (nem as
 * iniciais aparecem: é o uso como empresa, só com a logo).
 *
 * Slots:
 * - `facts`: itens extras na lista de fatos (o horário escolhido, o fuso),
 *   com as classes `bk-fact` da folha da feature;
 * - `aside`: bloco livre abaixo da descrição;
 * - `aside-foot`: rodapé da coluna (ex.: "Outros tipos de reunião");
 * - padrão: o passo atual. O passo é um contêiner (`bk-step`): quem mora nele
 *   (o `SlotPicker`) se ajusta pela largura dele, não pela da janela.
 *
 * Tema: quem chega pelo link sem nunca ter escolhido tema no Nevo vê a página
 * no tema do sistema dele (um cliente de tela clara não cai num painel
 * escuro). Nada é gravado; quem já escolheu um tema no Nevo continua com o
 * dele. Incorporada num site (`embed`), o `?theme=` do trecho manda.
 *
 * Incorporada: sem fundo de página, altura do conteúdo (não da janela), e a
 * altura vai para a página de fora por `postMessage` a cada mudança, para o
 * iframe crescer sem barra de rolagem.
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Clock3 } from 'lucide-vue-next'
import { applyThemeTokens, themeVersion, type AccentName } from '@/plugins/tokens'
import { safeStorage } from '@/utils/safe-storage'
import { resolveAvatarSrc } from '@/utils/avatar'
import type { PublicBrand, PublicLocation } from '@/service/booking/booking-service'
import BookingAvatar from './BookingAvatar.vue'
import BrandText from './BrandText'
import { formatDuration } from '../booking-time'
import { locationIcon, postToHost } from '../booking-calendly'
import { brandStyle, type BrandTheme } from '../brand-tokens'
import '../styles/booking.css'

const props = defineProps<{
  hostName?: string
  headline?: string | null
  avatarUrl?: string | null
  /** Logo, cor e boas-vindas da página (D3 e D4). */
  brand?: PublicBrand | null
  title?: string
  durationMin?: number
  /** Texto da duração quando há várias ("15, 30 ou 60 min"). */
  durationText?: string
  description?: string | null
  location?: PublicLocation | null
  /** Cor do tipo (token `var(--tag-*)`): um traço discreto ao lado do título. */
  color?: string | null
  /** Sem coluna da marca (estados de erro). */
  compact?: boolean
  /** Esqueleto da página enquanto a agenda carrega. */
  loading?: boolean
  /** Dentro de um iframe de outro site (`?embed=1`). */
  embed?: boolean
  /** Dentro do popup do script de incorporar (`?embed=popup`). */
  popup?: boolean
  /** Tema pedido pelo trecho de incorporar. */
  forceTheme?: 'light' | 'dark' | null
}>()

const LocationIcon = computed(() => locationIcon(props.location?.kind))

// ─── Marca ──────────────────────────────────────────────────────────────────
const logoSrc = computed(() => resolveAvatarSrc(props.brand?.logoUrl))
const logoFailed = ref(false)
watch(logoSrc, () => (logoFailed.value = false))
const showLogo = computed(() => !!logoSrc.value && !logoFailed.value)
const showAvatar = computed(() => props.brand?.showPhoto !== false)
const pageTitle = computed(() => props.brand?.title?.trim() || null)
const welcome = computed(() => props.brand?.welcome?.trim() || null)
/** Descrição longa (até 1000 caracteres) começa recolhida, com "Ver mais". */
const LONG_WELCOME = 280
const welcomeOpen = ref(false)
const longWelcome = computed(() => (welcome.value?.length ?? 0) > LONG_WELCOME)

/** O tema que está na tela agora (o `applyThemeTokens` marca o `<html>`). */
const theme = computed<BrandTheme>(() => {
  void themeVersion.value
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'
})
const brandVars = computed(() => brandStyle(props.brand?.color, theme.value))

/** Página inteira no computador: a coluna da marca é da altura da janela. */
const full = computed(() => !props.embed && !props.popup && !props.compact)

// A foto é grande na coluna e menor no cabeçalho do celular.
const narrow = ref(false)
let narrowQuery: MediaQueryList | null = null
const syncNarrow = () => (narrow.value = !!narrowQuery?.matches)
const avatarSize = computed(() => {
  if (props.embed || props.popup) return narrow.value ? 52 : 64
  return narrow.value ? 56 : 88
})

// ─── Descrição longa ────────────────────────────────────────────────────────
const LONG_DESCRIPTION = 240
const descOpen = ref(false)
const longDesc = computed(() => (props.description?.length ?? 0) > LONG_DESCRIPTION)

// ─── Tema do visitante ──────────────────────────────────────────────────────
let media: MediaQueryList | null = null
const accent = () => (safeStorage.getItem('ui.accent') as AccentName | null) || 'teal'
const followSystem = () => applyThemeTokens(media?.matches ? 'light' : 'dark', accent())

// ─── Altura para a página que incorporou ────────────────────────────────────
const root = ref<HTMLElement | null>(null)
let observer: ResizeObserver | null = null
let lastHeight = 0

function reportHeight() {
  const el = root.value
  if (!el) return
  const height = Math.ceil(el.getBoundingClientRect().height)
  if (Math.abs(height - lastHeight) < 2) return
  lastHeight = height
  postToHost({ type: 'nevo-agenda:height', height })
}

/** No popup, Esc dentro da agenda fecha o popup da página de fora. */
function onPopupKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && !document.querySelector('[role="dialog"][aria-modal="true"], [role="listbox"]')) {
    postToHost({ type: 'nevo-agenda:close' })
  }
}

onMounted(() => {
  if (typeof window.matchMedia === 'function') {
    narrowQuery = window.matchMedia(props.embed || props.popup ? '(max-width: 899px)' : '(max-width: 1023px)')
    syncNarrow()
    narrowQuery.addEventListener('change', syncNarrow)
  }
  if (props.popup) {
    document.documentElement.classList.add('bk-embed-popup')
    window.addEventListener('keydown', onPopupKey)
  }
  if (props.embed) {
    document.documentElement.classList.add('bk-embed')
    if (typeof ResizeObserver === 'function' && root.value) {
      observer = new ResizeObserver(reportHeight)
      observer.observe(root.value)
    }
    reportHeight()
  }
  if (props.forceTheme) {
    applyThemeTokens(props.forceTheme, accent())
    return
  }
  const chosen = safeStorage.getItem('ui.theme') || safeStorage.getItem('theme')
  if (chosen || typeof window.matchMedia !== 'function') return
  media = window.matchMedia('(prefers-color-scheme: light)')
  followSystem()
  media.addEventListener('change', followSystem)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onPopupKey)
  media?.removeEventListener('change', followSystem)
  narrowQuery?.removeEventListener('change', syncNarrow)
  observer?.disconnect()
})
</script>

<template>
  <main
    ref="root"
    class="pbf"
    :class="{
      'pbf--full': full,
      'pbf--embed': embed,
      'pbf--popup': popup,
      'pbf--compact': compact && !loading,
      'pbf--branded': !!brandVars,
    }"
    :style="brandVars ?? undefined"
    :data-brand-color="brandVars ? brand?.color : undefined"
  >
    <!-- Carregando: o esqueleto já tem o formato da página, sem pulo depois. -->
    <div v-if="loading" class="pbf__layout" aria-busy="true" aria-label="Carregando agenda">
      <aside class="pbf__brand">
        <div class="pbf__host">
          <span class="bk-skel pbf__skel-avatar" />
          <div class="pbf__skel-lines">
            <span class="bk-skel" style="width: 150px; height: 15px" />
            <span class="bk-skel" style="width: 110px; height: 12px" />
          </div>
        </div>
        <div class="pbf__event">
          <span class="bk-skel" style="width: 80%; height: 22px" />
          <span class="bk-skel" style="width: 50%; height: 13px" />
          <span class="bk-skel" style="width: 42%; height: 13px" />
        </div>
      </aside>
      <section class="pbf__main">
        <div class="pbf__step">
          <span class="bk-skel" style="width: 220px; height: 18px" />
          <span class="bk-skel pbf__skel-block" />
        </div>
      </section>
    </div>

    <div v-else class="pbf__layout">
      <aside v-if="!compact" class="pbf__brand" data-testid="pbf-brand">
        <img
          v-if="showLogo"
          class="pbf__logo"
          :src="logoSrc!"
          :alt="hostName ? `Marca de ${hostName}` : 'Marca'"
          decoding="async"
          referrerpolicy="no-referrer"
          data-testid="pbf-logo"
          @error="logoFailed = true"
        />

        <div v-if="hostName" class="pbf__host" :class="{ 'pbf__host--bare': !showAvatar }">
          <BookingAvatar v-if="showAvatar" :name="hostName" :src="avatarUrl" :size="avatarSize" data-testid="pbf-avatar" />
          <div class="pbf__host-text">
            <p class="pbf__host-name">{{ hostName }}</p>
            <p v-if="headline" class="pbf__headline">{{ headline }}</p>
          </div>
        </div>

        <div v-if="pageTitle || welcome" class="pbf__about">
          <p v-if="pageTitle" class="pbf__page-title" data-testid="pbf-title">{{ pageTitle }}</p>
          <template v-if="welcome">
            <BrandText
              :text="welcome"
              class="pbf__welcome"
              :class="{ 'is-clamped': longWelcome && !welcomeOpen }"
              data-testid="pbf-welcome"
            />
            <button
              v-if="longWelcome"
              type="button"
              class="bk-link pbf__more"
              :aria-expanded="welcomeOpen"
              @click="welcomeOpen = !welcomeOpen"
            >
              {{ welcomeOpen ? 'Ver menos' : 'Ver mais' }}
            </button>
          </template>
        </div>

        <div v-if="title" class="pbf__event">
          <h1 class="pbf__title">
            <span v-if="color" class="pbf__mark" :style="{ background: color }" aria-hidden="true" />
            {{ title }}
          </h1>
          <ul class="bk-facts">
            <li v-if="durationText || durationMin" class="bk-fact">
              <Clock3 :size="16" />
              <span>{{ durationText || formatDuration(durationMin!) }}</span>
            </li>
            <li class="bk-fact">
              <component :is="LocationIcon" :size="16" />
              <span>
                {{ location?.title ?? 'Google Meet' }}
                <span class="bk-fact__sub">{{ location?.hint ?? 'O link chega no convite' }}</span>
              </span>
            </li>
            <slot name="facts" />
          </ul>
          <div v-if="description" class="pbf__desc-wrap">
            <p class="pbf__desc" :class="{ 'is-clamped': longDesc && !descOpen }">{{ description }}</p>
            <button
              v-if="longDesc"
              type="button"
              class="bk-link pbf__more"
              :aria-expanded="descOpen"
              @click="descOpen = !descOpen"
            >
              {{ descOpen ? 'Ver menos' : 'Ver mais' }}
            </button>
          </div>
        </div>

        <slot name="aside" />

        <div v-if="$slots['aside-foot']" class="pbf__aside-foot">
          <slot name="aside-foot" />
        </div>

        <footer class="pbf__foot pbf__foot--aside">
          <img src="/brand/marca.svg" alt="" width="16" height="16" />
          Agendamento pelo Nevo
        </footer>
      </aside>

      <section class="pbf__main">
        <div class="pbf__step">
          <slot />
        </div>
      </section>
    </div>

    <footer class="pbf__foot pbf__foot--page">
      <img src="/brand/marca.svg" alt="" width="16" height="16" />
      Agendamento pelo Nevo
    </footer>
  </main>
</template>

<style scoped>
/*
 * Celular primeiro: a marca é o cabeçalho e o passo vem embaixo. A partir de
 * 1024 px (`.pbf--full`) a marca vira a coluna da altura da janela.
 */
.pbf {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--surface);
  color: var(--text);
}

.pbf__layout {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

/* ─── Marca ───────────────────────────────────────────────────────────────── */

.pbf__brand {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
  padding: 20px;
  border-bottom: 1px solid var(--border);
  background: var(--accent-wash);
}

/* A logo mantém a proporção e a transparência; nunca passa de 48 px de altura. */
.pbf__logo {
  display: block;
  align-self: flex-start;
  width: auto;
  max-width: min(100%, 240px);
  height: auto;
  max-height: 36px;
  object-fit: contain;
}

.pbf__host {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.pbf__host-text {
  min-width: 0;
}

.pbf__host-name {
  margin: 0;
  overflow: hidden;
  color: var(--text);
  font-size: 15px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pbf__headline {
  margin: 2px 0 0;
  color: var(--text-3);
  font-size: 12.5px;
  line-height: 1.4;
}

.pbf__about {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
}

.pbf__page-title {
  margin: 0;
  color: var(--text);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}

.pbf__welcome {
  margin: 0;
  color: var(--text-2);
  font-size: 13.5px;
  line-height: 1.6;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.pbf__welcome.is-clamped {
  display: -webkit-box;
  overflow: hidden;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
}

.pbf__welcome :deep(strong) {
  color: var(--text);
  font-weight: 700;
}

.pbf__welcome :deep(a) {
  color: var(--accent-ink);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.pbf__event {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 14px;
  border-top: 1px solid color-mix(in srgb, var(--accent) 14%, var(--border));
}

.pbf__title {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin: 0;
  color: var(--text);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.25;
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}

/* Cor do tipo como sinal: um traço vertical, nunca o título pintado. */
.pbf__mark {
  flex-shrink: 0;
  width: 4px;
  align-self: stretch;
  min-height: 22px;
  border-radius: 2px;
}

.pbf__desc-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}

.pbf__desc {
  margin: 0;
  color: var(--text-2);
  font-size: 13.5px;
  line-height: 1.6;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.pbf__desc.is-clamped {
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.pbf__more {
  font-size: 12.5px;
}

/* ─── Passo ───────────────────────────────────────────────────────────────── */

.pbf__main {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  padding: 22px 20px 28px;
}

.pbf__step {
  container: bk-step / inline-size;
  display: flex;
  flex: 1;
  flex-direction: column;
  width: 100%;
  max-width: 1100px;
  margin: 0 auto;
}

/* ─── Pé ──────────────────────────────────────────────────────────────────── */

.pbf__foot {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--text-4);
  font-size: 12px;
}

.pbf__foot img {
  opacity: 0.75;
}

.pbf__foot--page {
  justify-content: center;
  padding: 4px 20px 22px;
}

.pbf__foot--aside {
  display: none;
}

/* ─── Esqueleto ───────────────────────────────────────────────────────────── */

.pbf__skel-avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
}

.pbf__skel-lines {
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.pbf__skel-block {
  width: 100%;
  height: 320px;
  margin-top: 24px;
  border-radius: var(--radius-lg);
}

/* ─── Estado de erro (sem marca) ──────────────────────────────────────────── */

.pbf--compact {
  background: var(--bg);
}

.pbf--compact .pbf__main {
  align-items: center;
  justify-content: center;
  padding: 40px 16px;
}

.pbf--compact .pbf__step {
  flex: none;
  max-width: 520px;
  padding: 36px 32px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xl);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

/* ─── Tablet ──────────────────────────────────────────────────────────────── */

@media (min-width: 640px) {
  .pbf__brand {
    padding: 24px 32px;
  }

  .pbf__main {
    padding: 28px 32px 32px;
  }
}

/* ─── Computador: coluna da marca da altura da janela ─────────────────────── */

@media (min-width: 1024px) {
  /*
   * 400 px a partir de 1280; entre 1024 e 1279 a coluna fica em 340 px para o
   * passo ter largura de calendário e horários lado a lado. O fundo da grade
   * repete a cor e o fio da coluna: a coluna presa tem a altura da janela, e a
   * faixa embaixo dela (página longa) não pode ficar branca.
   */
  .pbf--full .pbf__layout {
    --pbf-col: 340px;
    display: grid;
    grid-template-columns: var(--pbf-col) minmax(0, 1fr);
    background: linear-gradient(
      to right,
      var(--accent-wash) calc(var(--pbf-col) - 1px),
      var(--border) calc(var(--pbf-col) - 1px) var(--pbf-col),
      var(--surface) var(--pbf-col)
    );
  }

  .pbf--full .pbf__brand {
    position: sticky;
    top: 0;
    gap: 20px;
    height: 100vh;
    height: 100dvh;
    padding: 40px 32px 24px;
    overflow-y: auto;
    border-right: 1px solid var(--border);
    border-bottom: none;
    scrollbar-width: thin;
  }

  .pbf--full .pbf__logo {
    max-width: 100%;
    max-height: 48px;
  }

  /* Foto grande em cima do nome, como num cartão de visita. */
  .pbf--full .pbf__host {
    flex-direction: column;
    align-items: flex-start;
    gap: 14px;
  }

  .pbf--full .pbf__host-name {
    font-size: 20px;
    font-weight: 700;
    letter-spacing: -0.01em;
    white-space: normal;
    overflow-wrap: anywhere;
  }

  .pbf--full .pbf__headline {
    margin-top: 4px;
    font-size: 14px;
  }

  .pbf--full .pbf__page-title {
    font-size: 18px;
  }

  .pbf--full .pbf__welcome {
    font-size: 14px;
  }

  .pbf--full .pbf__welcome.is-clamped {
    -webkit-line-clamp: 8;
  }

  .pbf--full .pbf__event {
    gap: 14px;
    padding-top: 20px;
  }

  .pbf--full .pbf__title {
    font-size: 22px;
  }

  .pbf--full .pbf__desc.is-clamped {
    -webkit-line-clamp: 6;
  }

  .pbf--full .pbf__aside-foot {
    padding-top: 4px;
  }

  .pbf--full .pbf__main {
    padding: 56px clamp(32px, 4.5vw, 72px) 48px;
  }

  .pbf--full .pbf__foot--aside {
    display: inline-flex;
    margin-top: auto;
    padding-top: 12px;
  }

  .pbf--full .pbf__foot--page {
    display: none;
  }

  .pbf--full .pbf__skel-avatar {
    width: 88px;
    height: 88px;
  }

  .pbf--full .pbf__brand .pbf__host:has(.pbf__skel-avatar) {
    flex-direction: column;
    align-items: flex-start;
  }

  .pbf--full .pbf__skel-block {
    height: 440px;
  }
}

@media (min-width: 1280px) {
  .pbf--full .pbf__layout {
    --pbf-col: 400px;
  }

  .pbf--full .pbf__brand {
    padding: 44px 40px 28px;
  }
}

/* ─── Incorporada e popup: como antes, coluna de 320 px ───────────────────── */

.pbf--embed {
  min-height: 0;
  background: transparent;
}

.pbf--embed .pbf__brand {
  background: transparent;
}

.pbf--embed .pbf__foot--page {
  padding-bottom: 10px;
  font-size: 11px;
}

.pbf--embed.pbf--compact .pbf__step {
  border: none;
  background: transparent;
  box-shadow: none;
}

/* No popup a moldura é o próprio painel do script (cantos e sombra lá). */
.pbf--popup .pbf__foot--page {
  display: none;
}

@media (min-width: 900px) {
  .pbf--embed .pbf__layout,
  .pbf--popup .pbf__layout {
    display: grid;
    grid-template-columns: 320px minmax(0, 1fr);
  }

  .pbf--embed .pbf__brand,
  .pbf--popup .pbf__brand {
    padding: 30px 28px;
    border-right: 1px solid var(--border);
    border-bottom: none;
  }

  .pbf--popup .pbf__brand {
    position: sticky;
    top: 0;
    height: 100vh;
    height: 100dvh;
    overflow-y: auto;
  }

  .pbf--embed .pbf__main,
  .pbf--popup .pbf__main {
    padding: 30px 34px;
  }
}
</style>
