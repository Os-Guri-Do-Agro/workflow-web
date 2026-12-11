<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Check, ChevronDown, ExternalLink, Shuffle } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { MODES, type ModeId } from '@/config/nav-catalog'
import { useAppMode } from '@/composables/useAppMode'
import { hotkeyLabel } from '@/features/modes/mode-hotkeys'
import ModePlate from './ModePlate.vue'

/**
 * Seletor de modo do topo (spec central/01, M7; direção "segmentado no topo"
 * escolhida pelo dono em 10/12).
 *
 * - `full` (computador): um controle segmentado, um segmento por modo que a
 *   pessoa tem (ícone com a tinta do modo e o nome). Trocar de modo é UM
 *   clique. Abaixo de 1180 px de janela (1280 px com os quatro modos) os
 *   segmentos ficam só com o ícone (nome no `title` e no `aria-label`).
 *   No fim, um chevron pequeno abre o
 *   menu de sempre: os modos com o atalho (Alt+1...; v1.1, M18) e "Abrir em
 *   nova aba" (`casa?modo=<id>`), e "Escolher modo…" (só com escolha de
 *   verdade, v1.1 M15), que mostra a escolha mesmo com "Sempre entrar em".
 * - `fill` (coluna estreita do Focus): o segmentado ocupa a largura e divide
 *   por igual; com 3 modos ou mais, só os ícones.
 * - `compact`: a placa do modo e a seta, que abrem o mesmo menu (como antes).
 *
 * Quem tem empresa sempre vê o seletor (Board e Tudo); quem tem um modo só
 * (o freelancer da ala só com o Marketing), não: não há para onde trocar.
 *
 * Teclado: Tab entra no segmento do modo atual; setas, Home e End andam entre
 * os segmentos; Enter ou Espaço trocam. No chevron (reka-ui), Enter, Espaço ou
 * seta para baixo abrem o menu com o foco no primeiro item; Esc fecha e
 * devolve o foco ao chevron.
 */
const props = withDefaults(defineProps<{ variant?: 'full' | 'compact'; fill?: boolean }>(), {
  variant: 'full',
  fill: false,
})

const router = useRouter()
const app = useAppMode()

const isFull = computed(() => props.variant === 'full')
const modes = computed(() => app.availableModes.value)
const current = computed(() => app.mode.value)
/** Coluna estreita com 3 modos ou mais: os nomes não cabem, ficam os ícones. */
const iconsOnly = computed(() => props.fill && modes.value.length > 2)
/** Os quatro modos com nome ocupam ~390 px: no topo, viram ícones já abaixo de 1280 px. */
const many = computed(() => !props.fill && modes.value.length >= 4)

function pick(mode: ModeId) {
  if (mode === app.mode.value) return
  app.switchMode(mode)
}

function chooseAgain() {
  void router.push({ name: 'modes', query: { trocar: '1' } })
}

// ── Teclado do segmentado (um ponto de Tab, setas andam) ───────────────────
const roving = ref<ModeId>(app.mode.value)
watch(current, (m) => {
  roving.value = m
})
/** O segmento que recebe o Tab: o último focado, ou o do modo atual. */
const tabStop = computed<ModeId>(() => (modes.value.includes(roving.value) ? roving.value : current.value))

const segRefs = new Map<ModeId, HTMLButtonElement>()
function setSegRef(mode: ModeId, el: unknown) {
  if (el instanceof HTMLButtonElement) segRefs.set(mode, el)
  else segRefs.delete(mode)
}

function onSegKeydown(e: KeyboardEvent) {
  const list = modes.value
  if (!list.length) return
  const i = Math.max(0, list.indexOf(tabStop.value))
  let to: number | null = null
  if (e.key === 'ArrowRight') to = (i + 1) % list.length
  else if (e.key === 'ArrowLeft') to = (i - 1 + list.length) % list.length
  else if (e.key === 'Home') to = 0
  else if (e.key === 'End') to = list.length - 1
  if (to === null) return
  e.preventDefault()
  const mode = list[to]!
  roving.value = mode
  segRefs.get(mode)?.focus()
}
</script>

<template>
  <div
    v-if="app.canSwitch.value"
    class="mode-switcher"
    :class="[
      `mode-switcher--${props.variant}`,
      {
        'mode-switcher--fill': props.fill && isFull,
        'mode-switcher--icons': iconsOnly && isFull,
        'mode-switcher--many': many && isFull,
      },
    ]"
  >
    <div
      v-if="isFull"
      class="mode-seg"
      role="group"
      aria-label="Modo"
      data-testid="mode-segments"
      :data-mode="current"
      @keydown="onSegKeydown"
    >
      <button
        v-for="m in modes"
        :key="m"
        :ref="(el) => setSegRef(m, el)"
        type="button"
        class="mode-seg__item"
        :class="{ 'is-current': m === current }"
        :data-mode-seg="m"
        :aria-pressed="m === current"
        :aria-label="MODES[m].title"
        :aria-keyshortcuts="`Alt+${MODES[m].hotkey}`"
        :title="`${MODES[m].title} (${hotkeyLabel(m)})`"
        :tabindex="m === tabStop ? 0 : -1"
        @focus="roving = m"
        @click="pick(m)"
      >
        <ModePlate :mode="m" variant="tint" :size="20" radius="var(--radius-xs)" />
        <span class="mode-seg__label">{{ MODES[m].title }}</span>
      </button>
    </div>

    <DropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <button
          v-if="isFull"
          type="button"
          class="mode-seg__more"
          data-testid="mode-switcher"
          :data-mode="current"
          aria-label="Mais opções de modo"
          title="Abrir em nova aba, escolher modo e atalhos"
        >
          <ChevronDown :size="13" class="mode-seg__chev" aria-hidden="true" />
        </button>
        <button
          v-else
          type="button"
          class="mode-switch mode-switch--compact"
          data-testid="mode-switcher"
          :data-mode="current"
          :aria-label="`Modo ${app.modeDef.value.title}. Trocar de modo`"
          :title="`Modo ${app.modeDef.value.title}`"
        >
          <ModePlate :mode="current" :size="24" radius="var(--radius-xs)" />
          <ChevronDown :size="13" class="mode-switch__chev" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuPortal>
        <DropdownMenuContent
          class="dd-menu mode-menu"
          :align="isFull ? 'end' : 'start'"
          :side-offset="6"
          :collision-padding="8"
          data-testid="mode-menu"
        >
          <DropdownMenuLabel class="mode-menu__label">Modos</DropdownMenuLabel>
          <div v-for="m in modes" :key="m" class="mode-menu__row">
            <DropdownMenuItem
              class="dd-item mode-menu__item"
              :class="{ 'is-current': m === current }"
              :data-mode-item="m"
              :aria-current="m === current ? 'true' : undefined"
              :aria-keyshortcuts="`Alt+${MODES[m].hotkey}`"
              @select="pick(m)"
            >
              <ModePlate :mode="m" :size="22" radius="var(--radius-xs)" />
              <span class="mode-menu__text">
                <span class="mode-menu__name">{{ MODES[m].title }}</span>
                <span class="mode-menu__blurb">{{ MODES[m].blurb }}</span>
              </span>
              <Check v-if="m === current" :size="14" class="mode-menu__check" aria-hidden="true" />
              <kbd v-if="isFull" class="mode-menu__kbd" :data-hotkey="m">{{ hotkeyLabel(m) }}</kbd>
            </DropdownMenuItem>
            <DropdownMenuItem as-child class="dd-item mode-menu__newtab">
              <a
                :href="app.newTabHref(m)"
                target="_blank"
                rel="noopener"
                :data-newtab="m"
                :aria-label="`Abrir ${MODES[m].title} em nova aba`"
                title="Abrir em nova aba"
              >
                <ExternalLink :size="14" aria-hidden="true" />
              </a>
            </DropdownMenuItem>
          </div>
          <template v-if="app.realChoice.value">
            <DropdownMenuSeparator class="dd-sep" />
            <DropdownMenuItem class="dd-item mode-menu__choose" data-action="choose-mode" @select="chooseAgain">
              <Shuffle :size="14" aria-hidden="true" />
              <span>Escolher modo…</span>
            </DropdownMenuItem>
          </template>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </div>
</template>

<style scoped>
/* ── Segmentado (computador) ──────────────────────────────────────────────
   Trilho no `--surface-2`; o segmento do modo atual sobe para a `--surface`
   com a sombra de elemento elevado (leve no claro, um fio no escuro). */
.mode-switcher--full {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.mode-seg {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}

.mode-seg__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  min-height: 28px;
  padding: 0 10px 0 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
}

.mode-seg__item:hover:not(.is-current) {
  background: color-mix(in srgb, var(--surface) 60%, transparent);
  color: var(--text);
}

.mode-seg__item.is-current {
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-raised);
  cursor: default;
}

.mode-seg__label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mode-seg__item:focus-visible,
.mode-seg__more:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* O chevron do menu (nova aba, escolher modo, atalhos), depois de um fio. */
.mode-seg__more {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  min-height: 28px;
  margin-left: 3px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.mode-seg__more::before {
  content: '';
  position: absolute;
  top: 7px;
  bottom: 7px;
  left: -3px;
  width: 1px;
  background: var(--border);
}

.mode-seg__more:hover,
.mode-seg__more[data-state='open'] {
  background: var(--surface);
  color: var(--text);
}

.mode-seg__chev {
  transition: transform var(--motion-fast) var(--motion-ease);
}

.mode-seg__more[data-state='open'] .mode-seg__chev {
  transform: rotate(180deg);
}

/* Janela menor que 1180 px: só os ícones (o nome fica no `title`). */
@media (max-width: 1179.98px) {
  .mode-switcher--full:not(.mode-switcher--fill) .mode-seg__label {
    display: none;
  }

  .mode-switcher--full:not(.mode-switcher--fill) .mode-seg__item {
    padding: 0 4px;
  }
}

/* Quatro modos: o topo ainda tem busca, cronômetro e o resto até 1280 px. */
@media (max-width: 1279.98px) {
  .mode-switcher--many .mode-seg__label {
    display: none;
  }

  .mode-switcher--many .mode-seg__item {
    padding: 0 4px;
  }
}

/* Coluna estreita (Focus): ocupa a largura e divide os segmentos por igual. */
.mode-switcher--fill {
  display: flex;
  align-self: stretch;
}

.mode-switcher--fill .mode-seg {
  flex: 1;
}

.mode-switcher--fill .mode-seg__item {
  flex: 1 1 0;
}

.mode-switcher--icons .mode-seg__label {
  display: none;
}

.mode-switcher--icons .mode-seg__item {
  padding: 0 4px;
}

/* ── Compacto: a placa e a seta, como sempre ──────────────────────────── */
.mode-switcher--compact {
  display: contents;
}

.mode-switch {
  display: inline-flex;
  align-items: center;
  flex: none;
  min-width: 44px;
  min-height: 44px;
  justify-content: center;
  gap: 2px;
  padding: 0 4px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  /* Retorno na hora ao apertar (spec central/09, X1). */
  transition: transform var(--motion-fast) var(--motion-ease);
}

.mode-switch:hover,
.mode-switch[data-state='open'] {
  border-color: var(--border);
  background: var(--surface-2);
}

.mode-switch:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.mode-switch:active {
  transform: scale(0.97);
}

.mode-switch__chev {
  color: var(--text-3);
  transition: transform var(--motion-fast) var(--motion-ease);
}

.mode-switch[data-state='open'] .mode-switch__chev {
  transform: rotate(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .mode-seg__chev,
  .mode-switch__chev,
  .mode-switch {
    transition: none;
  }

  .mode-switch:active {
    transform: none;
  }
}
</style>

<style>
/* Portal: o conteúdo vai para o <body>, fora do escopo do <style scoped>. */
.mode-menu {
  min-width: 300px;
  max-width: calc(100vw - 16px);
  transform-origin: var(--reka-dropdown-menu-content-transform-origin, top left);
}

/* Abre com a curva de folha do iOS e fecha rápido (spec central/09, X6): só
   opacidade e escala, a partir do botão. Movimento reduzido: aparece direto. */
.mode-menu[data-state='open'] {
  animation: mode-menu-in var(--motion, 200ms) var(--motion-ease-sheet, cubic-bezier(0.32, 0.72, 0, 1));
}

.mode-menu[data-state='closed'] {
  animation: mode-menu-out var(--motion-fast, 120ms) var(--motion-ease, cubic-bezier(0.2, 0, 0, 1));
}

@keyframes mode-menu-in {
  from {
    opacity: 0;
    transform: scale(0.97) translateY(-4px);
  }
}

@keyframes mode-menu-out {
  to {
    opacity: 0;
    transform: scale(0.98);
  }
}

@media (prefers-reduced-motion: reduce) {
  .mode-menu[data-state='open'],
  .mode-menu[data-state='closed'] {
    animation: none;
  }
}

/* Atalho do modo: discreto, na fonte mono, como no Ctrl K. */
.mode-menu__kbd {
  flex: none;
  min-width: 40px;
  padding: 1px 5px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs);
  background: var(--surface-2);
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  text-align: center;
}

.mode-menu__label {
  padding: 6px 10px 4px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 700;
}

.mode-menu__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 2px;
}

.mode-menu__item {
  min-height: 44px;
}

.mode-menu__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
}

.mode-menu__name {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.mode-menu__blurb {
  overflow: hidden;
  color: var(--text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.mode-menu__item.is-current .mode-menu__name {
  color: var(--accent-ink);
}

.mode-menu__check {
  flex: none;
  color: var(--accent-ink);
}

.mode-menu__newtab {
  justify-content: center;
  width: 36px;
  min-height: 36px;
  padding: 0;
  color: var(--text-3);
  text-decoration: none;
}

.mode-menu__newtab[data-highlighted] {
  color: var(--text);
}

.mode-menu__choose {
  color: var(--text-2);
  font-weight: 600;
}
</style>
