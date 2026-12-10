<script setup lang="ts">
import { computed } from 'vue'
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
import ModePlate from './ModePlate.vue'

/**
 * Seletor de modo do topo (spec central/01, M7 e M9). Mostra o modo da aba na
 * cor dele; abre a lista dos modos que a pessoa tem (o atual marcado), cada um
 * com "Abrir em nova aba" (`casa?modo=<id>`), e "Escolher modo…" no fim, que
 * mostra a escolha mesmo com "Sempre entrar em" marcado.
 *
 * Quem só tem o Board nunca vê o seletor (não há para onde trocar).
 *
 * Teclado (reka-ui): Enter, Espaço ou seta abrem com o foco no primeiro item;
 * setas andam; Esc fecha e devolve o foco ao botão.
 */
const props = withDefaults(defineProps<{ variant?: 'full' | 'compact' }>(), { variant: 'full' })

const router = useRouter()
const app = useAppMode()

/** No modo Marketing o nome ao lado da marca vira "Nevo Marketing" (M9). */
const label = computed(() => (app.mode.value === 'marketing' ? 'Nevo Marketing' : app.modeDef.value.title))

function pick(mode: ModeId) {
  if (mode === app.mode.value) return
  app.switchMode(mode)
}

function chooseAgain() {
  void router.push({ name: 'modes', query: { trocar: '1' } })
}
</script>

<template>
  <DropdownMenuRoot v-if="app.canSwitch.value">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        class="mode-switch"
        :class="`mode-switch--${props.variant}`"
        data-testid="mode-switcher"
        :data-mode="app.mode.value"
        :aria-label="`Modo ${app.modeDef.value.title}. Trocar de modo`"
        :title="props.variant === 'compact' ? `Modo ${app.modeDef.value.title}` : undefined"
      >
        <ModePlate :mode="app.mode.value" :size="props.variant === 'compact' ? 24 : 20" radius="var(--radius-xs)" />
        <span v-if="props.variant === 'full'" class="mode-switch__label">{{ label }}</span>
        <ChevronDown :size="13" class="mode-switch__chev" aria-hidden="true" />
      </button>
    </DropdownMenuTrigger>

    <DropdownMenuPortal>
      <DropdownMenuContent
        class="dd-menu mode-menu"
        align="start"
        :side-offset="6"
        :collision-padding="8"
        data-testid="mode-menu"
      >
        <DropdownMenuLabel class="mode-menu__label">Modos</DropdownMenuLabel>
        <div v-for="m in app.availableModes.value" :key="m" class="mode-menu__row">
          <DropdownMenuItem
            class="dd-item mode-menu__item"
            :class="{ 'is-current': m === app.mode.value }"
            :data-mode-item="m"
            :aria-current="m === app.mode.value ? 'true' : undefined"
            @select="pick(m)"
          >
            <ModePlate :mode="m" :size="22" radius="var(--radius-xs)" />
            <span class="mode-menu__text">
              <span class="mode-menu__name">{{ MODES[m].title }}</span>
              <span class="mode-menu__blurb">{{ MODES[m].blurb }}</span>
            </span>
            <Check v-if="m === app.mode.value" :size="14" class="mode-menu__check" aria-hidden="true" />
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
        <DropdownMenuSeparator class="dd-sep" />
        <DropdownMenuItem class="dd-item mode-menu__choose" data-action="choose-mode" @select="chooseAgain">
          <Shuffle :size="14" aria-hidden="true" />
          <span>Escolher modo…</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
</template>

<style scoped>
.mode-switch {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  flex: none;
  min-height: 32px;
  padding: 0 8px 0 5px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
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

.mode-switch__chev {
  color: var(--text-3);
  transition: transform var(--motion-fast) var(--motion-ease);
}

.mode-switch[data-state='open'] .mode-switch__chev {
  transform: rotate(180deg);
}

/* Celular: só a placa e a seta, com alvo de 44px. */
.mode-switch--compact {
  min-width: 44px;
  min-height: 44px;
  justify-content: center;
  gap: 2px;
  padding: 0 4px;
}

@media (prefers-reduced-motion: reduce) {
  .mode-switch__chev {
    transition: none;
  }
}
</style>

<style>
/* Portal: o conteúdo vai para o <body>, fora do escopo do <style scoped>. */
.mode-menu {
  min-width: 280px;
  max-width: calc(100vw - 16px);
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
