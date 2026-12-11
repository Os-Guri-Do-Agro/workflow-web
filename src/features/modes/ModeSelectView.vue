<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { ArrowLeft, ChevronRight, LogOut } from 'lucide-vue-next'
import { hasRealChoice, lastOrDefaultMode, MODES, type ModeId } from '@/config/nav-catalog'
import { useAppMode } from '@/composables/useAppMode'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import ModePlate from '@/core/components/shells/shared/ModePlate.vue'
import ModeFrameSkeleton from './ModeFrameSkeleton.vue'
import { hasSession } from '@/composables/useSession'
import { requestLogout } from '@/composables/useLogout'
import { useFinanceMe } from '@/features/finance/composables/useFinanceMe'
import { getModesSummary } from '@/service/user/user-preferences'
import { readPrefsCache, tokenInfo, writeTabMode } from './tab-mode'
import { greeting, modeLines, type ContextLine } from './mode-context'
import { hotkeyLabel, modeFromKeyEvent } from './mode-hotkeys'

/**
 * Escolha do modo na entrada (spec central/01, M4 a M6 e M14; direção B
 * escolhida pelo dono em 10/12): cada modo é um cartão que já diz o que
 * espera por você lá (atrasadas, notas para conferir, aprovações), com a cor
 * do modo como tinta suave e, no escolhido, como borda e anel. No celular os
 * cartões viram uma lista compacta (ícone, nome, uma linha, seta) e os quatro
 * modos cabem com o "Sempre entrar em" numa tela de 390 x 664 sem rolar.
 *
 * Quem decide se a escolha aparece é ESTA tela (o guard é síncrono e não sabe
 * quantos modos a pessoa tem): sem escolha de verdade (só Board e Tudo, v1.1
 * M15), segue para o último modo usado; com "Sempre entrar em" na conta, para
 * a casa dele; nos dois casos sem desenhar os cartões. Enquanto decide, mostra
 * o esqueleto da moldura, nunca a tela em branco (M16). Toda saída
 * daqui grava o modo da aba ANTES de navegar, então `/` nunca volta para cá
 * (sem laço). `?trocar=1` ("Escolher modo…" do seletor) mostra a escolha
 * mesmo com "lembrar"; `?next=` preserva o destino de quem chegou por `/`.
 *
 * Teclado: setas, Home e End andam entre os cartões; Enter escolhe; Alt+1,
 * Alt+2, Alt+3 e Alt+0 escolhem direto (os mesmos atalhos da moldura, M18);
 * Esc volta quando a escolha veio do "Escolher modo…".
 */
const route = useRoute()
const router = useRouter()
// A cópia local é lida ANTES do composable, que a regrava ao montar.
const hadCache = !!readPrefsCache()?.availKnown
const app = useAppMode()
const finance = useFinanceMe()
const phone = usePhoneViewport()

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

/** O que espera em cada modo (`mode-context.ts`); `null` = ainda não dá para dizer. */
function linesOf(mode: ModeId): ContextLine[] | null {
  return modeLines(mode, {
    summary: summaryQuery.isSuccess.value ? summaryQuery.data.value : null,
    finance: finance.isSuccess.value ? finance.me.value.badges : null,
    financeLedger: finance.access.value.ledger,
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
/** O cartão escolhido: tem o foco do teclado, o anel na cor do modo e dá nome ao "Sempre entrar em". */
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
 * é a própria tela: não há para onde voltar. Alt+número escolhe o modo direto,
 * como na moldura (o foco no interruptor não atrapalha: não é campo de texto).
 */
function onWindowKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented || !showCards.value) return
  if (e.key === 'Escape') {
    if (!switching.value) return
    e.preventDefault()
    goBack()
    return
  }
  const mode = modeFromKeyEvent(e, cards.value)
  if (!mode) return
  e.preventDefault()
  focused.value = mode
  choose(mode)
}

onMounted(() => {
  document.title = 'Escolher modo · Nevo'
  window.addEventListener('keydown', onWindowKeydown)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onWindowKeydown))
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

      <ul
        class="ms__cards"
        role="list"
        aria-label="Modos"
        data-testid="mode-cards"
        :style="{ '--ms-cols': cards.length }"
        @keydown="onKeydown"
      >
        <li v-for="m in cards" :key="m" class="ms__cell">
          <button
            :ref="(el) => setCardRef(m, el)"
            type="button"
            class="ms__card"
            :class="{ 'is-focused': focused === m }"
            :style="{ '--ms-c': `var(--tag-${MODES[m].tone})` }"
            :data-mode-card="m"
            :tabindex="focused === m ? 0 : -1"
            :aria-labelledby="`ms-name-${m}`"
            :aria-describedby="`ms-ctx-${m}`"
            :aria-keyshortcuts="`Alt+${MODES[m].hotkey}`"
            @focus="focused = m"
            @click="choose(m)"
          >
            <ModePlate :mode="m" variant="tint" :size="phone ? 36 : 32" radius="var(--radius-md)" class="ms__plate" />
            <span :id="`ms-name-${m}`" class="ms__name">{{ MODES[m].title }}</span>
            <kbd class="ms__kbd" aria-hidden="true">{{ hotkeyLabel(m) }}</kbd>
            <ChevronRight :size="18" class="ms__chev" aria-hidden="true" />
            <!-- A linha ao vivo tem altura reservada: o contador chega e nada pula. -->
            <span :id="`ms-ctx-${m}`" class="ms__ctx" :data-ctx="m">
              <span
                v-for="(line, i) in linesOf(m) ?? []"
                :key="i"
                class="ms__line"
                :class="`ms__line--${line.tone}`"
              >
                <span class="ms__dot" aria-hidden="true" />
                <span class="ms__line-text"><em v-if="line.count !== undefined">{{ line.count }}</em> {{ line.text }}</span>
              </span>
            </span>
          </button>
        </li>
      </ul>

      <label class="ms__remember">
        <input v-model="remember" type="checkbox" role="switch" data-testid="mode-remember" />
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
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.015em;
  text-align: center;
}

.ms__ask {
  margin: 6px 0 32px;
  color: var(--text-2);
  font-size: 15px;
  text-align: center;
}

/* ── Cartões (computador) ─────────────────────────────────────────────────
   Uma linha só, cartões da mesma altura; com a janela estreita eles encolhem
   juntos em vez de quebrar 3 + 1. */
.ms__cards {
  display: grid;
  grid-template-columns: repeat(var(--ms-cols, 4), minmax(0, 216px));
  justify-content: center;
  gap: 12px;
  width: 100%;
  margin: 0;
  padding: 0;
  list-style: none;
}

.ms__cell {
  display: flex;
  min-width: 0;
}

.ms__card {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas:
    'plate name kbd'
    'ctx ctx ctx';
  align-content: start;
  align-items: center;
  gap: 12px 10px;
  width: 100%;
  padding: 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform var(--motion) var(--motion-ease);
}

/* Sombra do hover e anel do escolhido em camadas próprias: só a opacidade
   delas se move (nada de transição em borda ou sombra). */
.ms__card::before,
.ms__card::after {
  content: '';
  position: absolute;
  inset: -1px;
  border-radius: inherit;
  opacity: 0;
  pointer-events: none;
}

.ms__card::before {
  box-shadow: var(--shadow);
  transition: opacity var(--motion) var(--motion-ease);
}

/* Escolhido (foco do teclado, último modo usado): borda na cor do modo e um
   anel suave dela em volta. */
.ms__card::after {
  border: 1px solid var(--ms-c);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ms-c) 22%, transparent);
  transition: opacity var(--motion-fast) var(--motion-ease);
}

.ms__card.is-focused::after,
.ms__card:focus-visible::after {
  opacity: 1;
}

.ms__card:focus-visible {
  outline: none;
}

@media (hover: hover) {
  .ms__card:hover {
    transform: translateY(-2px);
  }

  .ms__card:hover::before {
    opacity: 1;
  }
}

/* Retorno na hora ao apertar (spec central/09, X1), sem perder o levantado. */
.ms__card:active {
  transform: translateY(-1px) scale(0.98);
}

.ms__plate {
  grid-area: plate;
}

.ms__name {
  grid-area: name;
  min-width: 0;
  overflow: hidden;
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Atalho do modo: discreto, na fonte mono, como no seletor do topo. */
.ms__kbd {
  grid-area: kbd;
  padding: 1px 5px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.ms__chev {
  grid-area: chev;
  display: none;
  color: var(--text-3);
}

/* O que espera por você: até três linhas. A altura segue o conteúdo (spec
   central/15, A6): antes ela reservava três linhas e o cartão de uma linha
   ficava com um buraco. Fica reservada só UMA (a que todo cartão tem, ou terá
   quando o contador chegar), e os cartões da mesma linha esticam juntos até o
   mais alto (a célula é item de grid e o cartão estica dentro dela). */
.ms__ctx {
  grid-area: ctx;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: calc(1.35em + 11px + 1px);
  padding-top: 11px;
  border-top: 1px solid var(--border);
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.35;
}

.ms__line {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  min-width: 0;
}

.ms__dot {
  flex: none;
  width: 6px;
  height: 6px;
  margin-top: calc((1.35em - 6px) / 2);
  border-radius: 50%;
  background: var(--ms-c);
}

.ms__line-text {
  min-width: 0;
}

.ms__line-text em {
  color: var(--text);
  font-style: normal;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.ms__line--alert .ms__dot {
  background: var(--due-late);
}

.ms__line--alert em {
  color: var(--due-late);
}

.ms__line--calm .ms__dot {
  background: var(--success);
}

.ms__line--info .ms__dot {
  background: var(--text-4);
}

/* ── "Sempre entrar em": o interruptor (`controls.css`) ───────────────────── */
.ms__remember {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  margin-top: 24px;
  padding: 0 12px;
  border-radius: var(--radius-md);
  color: var(--text-2);
  font-size: 13.5px;
  cursor: pointer;
  user-select: none;
}

@media (hover: hover) {
  .ms__remember:hover {
    background: color-mix(in srgb, var(--text) 4%, transparent);
  }
}

.ms__remember strong {
  color: var(--text);
  font-weight: 700;
}

.ms__note {
  margin: 8px 0 0;
  color: var(--text-3);
  font-size: 12.5px;
  text-align: center;
}

/* ── Celular: lista compacta ──────────────────────────────────────────────
   Ícone, nome, uma linha do que espera e a seta. Os quatro modos e o
   "Sempre entrar em" cabem em 390 x 664 sem rolar. */
@media (max-width: 640px) {
  .ms__top {
    padding-left: 16px;
    padding-right: 16px;
  }

  .ms__body {
    justify-content: flex-start;
    padding-top: 12px;
    padding-bottom: 24px;
  }

  .ms__hello {
    font-size: 24px;
  }

  .ms__ask {
    margin: 6px 0 20px;
  }

  .ms__cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
    max-width: 440px;
  }

  .ms__card {
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'plate name chev'
      'plate ctx chev';
    align-content: center;
    gap: 1px 12px;
    min-height: 60px;
    padding: 10px 12px;
  }

  /* Linha larga: o retorno do toque é escurecer, não encolher (motion.css). */
  .ms__card:active {
    transform: none;
    box-shadow: inset 0 0 0 100vmax color-mix(in srgb, var(--text) 5%, transparent);
  }

  .ms__name {
    align-self: end;
  }

  .ms__kbd {
    display: none;
  }

  .ms__chev {
    display: block;
  }

  /* As linhas viram uma só, separadas por ponto médio, cortada no fim. */
  .ms__ctx {
    display: block;
    align-self: start;
    min-height: 1.35em;
    overflow: hidden;
    padding-top: 0;
    border-top: 0;
    color: var(--text-3);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ms__line {
    display: inline;
  }

  .ms__line + .ms__line::before {
    content: ' · ';
    color: var(--text-4);
  }

  .ms__dot {
    display: none;
  }

  .ms__line-text em {
    color: var(--text-2);
  }

  .ms__remember {
    margin-top: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ms__card,
  .ms__card::before,
  .ms__card::after {
    transition: none;
  }

  .ms__card:hover,
  .ms__card:active {
    transform: none;
  }
}
</style>
