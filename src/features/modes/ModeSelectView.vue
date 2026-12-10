<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { ArrowLeft, LogOut } from 'lucide-vue-next'
import { hasRealChoice, lastOrDefaultMode, MODES, type ModeId } from '@/config/nav-catalog'
import { useAppMode } from '@/composables/useAppMode'
import ModeFrameSkeleton from './ModeFrameSkeleton.vue'
import { hasSession } from '@/composables/useSession'
import { requestLogout } from '@/composables/useLogout'
import { useFinanceMe } from '@/features/finance/composables/useFinanceMe'
import { getModesSummary } from '@/service/user/user-preferences'
import { readPrefsCache, tokenInfo, writeTabMode } from './tab-mode'
import { greeting, modeLine } from './mode-context'

/**
 * Escolha do modo na entrada (spec central/01, M4 a M6 e M14): "como perfil
 * da Netflix". Quadrados grandes na cor do modo, nome embaixo e uma linha do
 * que espera a pessoa lá dentro, ao vivo.
 *
 * Quem decide se a escolha aparece é ESTA tela (o guard é síncrono e não sabe
 * quantos modos a pessoa tem): sem escolha de verdade (só Board e Tudo, v1.1
 * M15), segue para o último modo usado; com "Sempre entrar em" na conta, para
 * a casa dele; nos dois casos sem desenhar os cartões. Enquanto decide, mostra
 * o esqueleto da moldura, nunca a tela em branco (M16). Toda saída
 * daqui grava o modo da aba ANTES de navegar, então `/` nunca volta para cá
 * (sem laço). `?trocar=1` ("Escolher modo…" do seletor) mostra a escolha
 * mesmo com "lembrar"; `?next=` preserva o destino de quem chegou por `/`.
 */
const route = useRoute()
const router = useRouter()
// A cópia local é lida ANTES do composable, que a regrava ao montar.
const hadCache = !!readPrefsCache()?.availKnown
const app = useAppMode()
const finance = useFinanceMe()

const switching = computed(() => route.query.trocar === '1')
const session = tokenInfo()
const hello = greeting(session?.name)

/** Destino de quem chegou pela home (só caminho interno; nunca outro site). */
const next = computed(() => {
  const raw = route.query.next
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/modos')
    ? value
    : '/'
})

function targetOf(mode: ModeId): string {
  return MODES[mode].home === '/' ? next.value : MODES[mode].home
}

let leaving = false
function leaveTo(mode: ModeId) {
  if (leaving) return
  leaving = true
  writeTabMode(mode)
  void router.replace(targetOf(mode))
}

// ── Contadores ao vivo (falha some em silêncio, o cartão continua) ─────────
const summaryQuery = useQuery({
  queryKey: ['user', 'modes-summary'],
  queryFn: getModesSummary,
  enabled: hasSession,
  staleTime: 30_000,
  retry: false,
})

function lineOf(mode: ModeId): string | null {
  return modeLine(mode, {
    summary: summaryQuery.isSuccess.value ? summaryQuery.data.value : null,
    finance: finance.isSuccess.value ? finance.me.value.badges : null,
    marketingFallback: MODES.marketing.blurb,
  })
}

// ── Decidir: escolha, ou segue direto ──────────────────────────────────────
const timedOut = ref(false)
const timer = setTimeout(() => {
  timedOut.value = true
}, 2500)
onBeforeUnmount(() => clearTimeout(timer))

/** Dá para decidir sem a rede: com a cópia local, a escolha desenha na hora. */
const canDecide = computed(
  () => switching.value || timedOut.value || (app.availabilityKnown.value && (app.prefsLoaded.value || hadCache)),
)

const showCards = ref(false)

watch(
  [canDecide, () => app.availableModes.value, () => app.availabilityKnown.value, () => app.prefs.value, () => app.prefsLoaded.value],
  () => {
    if (leaving || showCards.value) return
    const modes = app.availableModes.value
    if (!switching.value) {
      const prefs = app.prefs.value
      if (app.availabilityKnown.value && app.prefsLoaded.value && prefs.remember && prefs.default && modes.includes(prefs.default)) {
        leaveTo(prefs.default)
        return
      }
      // Sem escolha de verdade (só Board e Tudo, ou um modo só): segue para o
      // último modo usado, que vem da conta (ou da cópia local). Sem empresa e
      // sem ala, a moldura mostra "crie sua empresa".
      if (app.availabilityKnown.value && !hasRealChoice(modes) && (app.prefsLoaded.value || hadCache || timedOut.value)) {
        leaveTo(modes.length ? lastOrDefaultMode(modes, prefs.last) : 'board')
        return
      }
    }
    if (canDecide.value || (hadCache && hasRealChoice(modes))) showCards.value = true
  },
  { immediate: true },
)

// Ninguém fica numa tela vazia: sem nada para mostrar (API fora do ar e sem
// empresa no token), segue para a home, que sabe mostrar o que falta.
watch(showCards, (show) => {
  if (show && app.availableModes.value.length === 0) leaveTo('board')
})

/** Cartões: os modos que a pessoa tem; sem saber de nenhum, o Board pelo token. */
const cards = computed<ModeId[]>(() => app.availableModes.value)

// ── Foco e teclado ─────────────────────────────────────────────────────────
const focused = ref<ModeId | null>(null)
const remember = ref(false)

watch(
  [showCards, cards],
  ([show]) => {
    if (!show) return
    const last = app.prefs.value.last
    if (!focused.value || !cards.value.includes(focused.value)) {
      focused.value = last && cards.value.includes(last) ? last : (cards.value[0] ?? null)
    }
  },
  { immediate: true },
)

watch(
  () => [app.prefs.value.remember, app.prefs.value.default] as const,
  ([on]) => {
    remember.value = on
  },
  { immediate: true },
)

const cardRefs = new Map<ModeId, HTMLButtonElement>()
function setCardRef(mode: ModeId, el: unknown) {
  if (el instanceof HTMLButtonElement) cardRefs.set(mode, el)
  else cardRefs.delete(mode)
}

function focusCard(mode: ModeId | null) {
  if (!mode) return
  focused.value = mode
  void nextTick(() => cardRefs.get(mode)?.focus())
}

watch(showCards, (show) => {
  if (show) void nextTick(() => focusCard(focused.value))
})

function onKeydown(e: KeyboardEvent) {
  const list = cards.value
  if (!list.length) return
  const i = Math.max(0, list.indexOf(focused.value ?? list[0]!))
  let to: number | null = null
  if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (i + 1) % list.length
  else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (i - 1 + list.length) % list.length
  else if (e.key === 'Home') to = 0
  else if (e.key === 'End') to = list.length - 1
  if (to === null) return
  e.preventDefault()
  focusCard(list[to]!)
}

const focusedTitle = computed(() => (focused.value ? MODES[focused.value].title : 'este modo'))

function choose(mode: ModeId) {
  const prefs = app.prefs.value
  // "Sempre entrar em" marca o padrão e o lembrar; desmarcar apaga o lembrar.
  if (remember.value) void app.savePrefs({ default: mode, remember: true, last: mode })
  else if (prefs.remember) void app.savePrefs({ remember: false, last: mode })
  else void app.savePrefs({ last: mode })
  leaveTo(mode)
}

function goBack() {
  if (window.history.state?.back) router.back()
  else leaveTo(app.mode.value)
}

function logout() {
  requestLogout(router)
}

/**
 * Esc volta para onde a pessoa estava quando ela veio pelo "Escolher modo…"
 * (spec central/09, X8: Esc fecha o que está por cima). Na entrada, a escolha
 * é a própria tela: não há para onde voltar.
 */
function onEscape(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.defaultPrevented || !switching.value || !showCards.value) return
  e.preventDefault()
  goBack()
}

onMounted(() => {
  document.title = 'Escolher modo · Nevo'
  window.addEventListener('keydown', onEscape)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape))
</script>

<template>
  <!-- Decidindo (primeira entrada, sem a cópia local): a forma da moldura no
       lugar da tela em branco. -->
  <div v-if="!showCards" class="ms-wait" aria-busy="true">
    <span class="ms-sr">Carregando</span>
    <ModeFrameSkeleton />
  </div>
  <main v-else class="ms">
    <header class="ms__top">
      <span class="ms__brand">
        <img src="/brand/marca.svg" alt="" class="ms__brand-art" width="28" height="28" />
        <span>Nevo</span>
      </span>
      <div class="ms__top-actions">
        <button v-if="switching" type="button" class="ms__link" @click="goBack">
          <ArrowLeft :size="15" aria-hidden="true" />
          Voltar
        </button>
        <button type="button" class="ms__link" @click="logout">
          <LogOut :size="15" aria-hidden="true" />
          Sair
        </button>
      </div>
    </header>

    <section class="ms__body" aria-labelledby="ms-title">
      <h1 id="ms-title" class="ms__hello">{{ hello }}</h1>
      <p class="ms__ask">Onde você vai trabalhar agora?</p>

      <ul class="ms__cards" role="list" aria-label="Modos" data-testid="mode-cards" @keydown="onKeydown">
        <li v-for="m in cards" :key="m" class="ms__cell">
          <button
            :ref="(el) => setCardRef(m, el)"
            type="button"
            class="ms__card"
            :class="{ 'is-focused': focused === m }"
            :data-mode-card="m"
            :tabindex="focused === m ? 0 : -1"
            :aria-describedby="`ms-ctx-${m}`"
            @focus="focused = m"
            @click="choose(m)"
          >
            <span class="ms__plate" :style="{ background: `var(--tag-${MODES[m].tone})` }" aria-hidden="true">
              <component :is="MODES[m].icon" :size="60" :stroke-width="1.6" />
            </span>
            <span class="ms__name">{{ MODES[m].title }}</span>
            <span :id="`ms-ctx-${m}`" class="ms__ctx" :data-ctx="m">{{ lineOf(m) ?? '' }}</span>
          </button>
        </li>
      </ul>

      <label class="ms__remember">
        <input v-model="remember" type="checkbox" data-testid="mode-remember" />
        <span>
          Sempre entrar em <strong>{{ focusedTitle }}</strong>
        </span>
      </label>
      <p class="ms__note">Dá para trocar de modo a qualquer hora pelo seletor no topo.</p>
    </section>
  </main>
</template>

<style scoped>
.ms-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.ms {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  background: var(--bg);
  color: var(--text);
}

.ms__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: calc(14px + env(safe-area-inset-top, 0px)) 24px 14px;
}

.ms__brand {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
}

.ms__brand-art {
  border-radius: 8px;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--border) 60%, transparent);
}

.ms__top-actions {
  display: flex;
  gap: 4px;
}

.ms__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.ms__link:hover {
  border-color: var(--border);
  background: var(--surface-2);
  color: var(--text);
}

.ms__link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.ms__body {
  display: flex;
  flex-direction: column;
  align-items: center;
  flex: 1;
  justify-content: center;
  padding: 24px 16px 64px;
}

.ms__hello {
  margin: 0;
  font-size: 30px;
  font-weight: 700;
  letter-spacing: -0.015em;
  text-align: center;
}

.ms__ask {
  margin: 8px 0 40px;
  color: var(--text-2);
  font-size: 16px;
  text-align: center;
}

.ms__cards {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 32px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ms__card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0;
  width: 172px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  text-align: center;
  cursor: pointer;
}

/* A placa: cor chapada da paleta de tags, cantos firmes, ícone grande. O
   realce de hover e foco é um anel do texto em volta (o "perfil" escolhido),
   sem brilho nem sombra colorida. */
.ms__plate {
  display: grid;
  place-items: center;
  width: 172px;
  height: 172px;
  border-radius: var(--radius-lg);
  color: var(--bg);
  outline: 3px solid transparent;
  outline-offset: 4px;
  transition:
    outline-color var(--motion-fast, 120ms) var(--motion-ease, cubic-bezier(0.2, 0, 0, 1)),
    transform var(--motion-fast, 120ms) var(--motion-ease, cubic-bezier(0.2, 0, 0, 1));
}

/* Retorno na hora ao apertar o cartão (spec central/09, X1). */
.ms__card:active .ms__plate {
  transform: scale(0.98);
}

.ms__card:hover .ms__plate,
.ms__card:focus-visible .ms__plate {
  outline-color: var(--text);
}

.ms__card:focus-visible {
  outline: none;
}

.ms__name {
  margin-top: 16px;
  font-size: 17px;
  font-weight: 700;
  transition: color var(--motion-fast) var(--motion-ease);
}

.ms__card:hover .ms__name,
.ms__card:focus-visible .ms__name {
  color: var(--text);
}

/* A linha ao vivo tem altura reservada: o contador chega e nada pula. */
.ms__ctx {
  min-height: 2.6em;
  margin-top: 4px;
  max-width: 172px;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.3;
}

.ms__remember {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  min-height: 44px;
  margin-top: 28px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-2);
  font-size: 13.5px;
  cursor: pointer;
}

.ms__remember input {
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
  cursor: pointer;
}

.ms__remember strong {
  color: var(--text);
  font-weight: 700;
}

.ms__note {
  margin: 12px 0 0;
  color: var(--text-3);
  font-size: 12.5px;
  text-align: center;
}

@media (max-width: 640px) {
  .ms__top {
    padding-left: 16px;
    padding-right: 16px;
  }

  .ms__body {
    justify-content: flex-start;
    padding-top: 12px;
  }

  .ms__hello {
    font-size: 24px;
  }

  .ms__ask {
    margin-bottom: 28px;
    font-size: 15px;
  }

  .ms__cards {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px 16px;
    width: 100%;
    max-width: 340px;
  }

  .ms__card {
    width: 100%;
  }

  /* Três cartões (Board, Marketing e Tudo): o terceiro fica no meio da linha
     de baixo, não encostado à esquerda com um buraco ao lado. */
  .ms__cell:last-child:nth-child(odd) {
    grid-column: 1 / -1;
    justify-self: center;
    width: calc((100% - 16px) / 2);
  }

  .ms__plate {
    width: 100%;
    height: auto;
    aspect-ratio: 1;
  }

  .ms__plate :deep(svg) {
    width: 48px;
    height: 48px;
  }

  .ms__ctx {
    max-width: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ms__plate,
  .ms__name {
    transition: none;
  }

  .ms__card:active .ms__plate {
    transform: none;
  }
}
</style>
