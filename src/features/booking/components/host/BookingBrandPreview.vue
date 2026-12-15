<script setup lang="ts">
/**
 * Prévia ao vivo do topo da página pública (spec central/18, D5): logo, foto ou
 * iniciais, nome, frase, mensagem, o botão principal e um calendário pequeno.
 * Desenha o RASCUNHO do painel, então o que ainda não foi salvo também aparece.
 *
 * A cor da marca entra como variáveis CSS presas na raiz da prévia (o mesmo
 * `brandStyle` da página pública), sem mexer no tema do app. Sem cor valem as
 * do Nevo. É só desenho: tudo aqui é `aria-hidden` e nada recebe foco.
 */
import { computed } from 'vue'
import { useUiPreferences } from '@/composables/useUiPreferences'
import BookingAvatar from '../BookingAvatar.vue'
import BrandText from '../BrandText'
import { brandStyle } from '../../brand-tokens'
// A prévia usa a paleta da página pública (`.bk-pub-layer`), não a do painel.
import '../../styles/public-page.css'

const props = withDefaults(
  defineProps<{
    name: string
    headline?: string | null
    /** Nome da agenda (ex.: "Agenda Comercial"), em destaque sob a pessoa. */
    pageTitle?: string | null
    /** Descrição da agenda, com o mesmo **negrito** e links da página. */
    welcome?: string | null
    logoUrl?: string | null
    /** `false` = a página não mostra foto de pessoa. */
    showAvatar?: boolean
    /** Foto que aparece; null com `showAvatar` mostra as iniciais. */
    avatarSrc?: string | null
    brandColor?: string | null
    /** Página pausada: a prévia fica apagada e ganha o selo. */
    paused?: boolean
  }>(),
  { headline: null, pageTitle: null, welcome: null, logoUrl: null, showAvatar: true, avatarSrc: null, brandColor: null, paused: false },
)

const { theme } = useUiPreferences()
const style = computed(() => brandStyle(props.brandColor, theme.value) ?? undefined)

/** Dias fixos de um mês de 5 semanas: só serve para mostrar as cores. */
const WEEKDAYS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const SELECTED = 15
const WITH_SLOTS = [14, 16]
const days = Array.from({ length: 28 }, (_, i) => i + 1)
</script>

<template>
  <!-- `inert`: link da descrição não recebe foco nem clique dentro da prévia. -->
  <div class="bp bk-pub-layer" :class="{ 'is-off': paused }" :style="style" data-testid="brand-preview" aria-hidden="true" inert>
    <div class="bp__brand">
      <img v-if="logoUrl" :src="logoUrl" alt="" class="bp__logo" />
      <div v-if="showAvatar || name" class="bp__host">
        <BookingAvatar v-if="showAvatar" :name="name" :src="avatarSrc" :size="44" />
        <div class="bp__host-text">
          <p class="bp__name">{{ name }}</p>
          <p v-if="headline" class="bp__headline">{{ headline }}</p>
          <p v-else class="bp__headline bp__headline--empty">Sem frase</p>
        </div>
      </div>
      <p v-if="pageTitle" class="bp__title">{{ pageTitle }}</p>
      <BrandText v-if="welcome" :text="welcome" class="bp__welcome" />
    </div>

    <div class="bp__step">
      <div class="bp__cal">
        <span v-for="(d, i) in WEEKDAYS" :key="`w${i}`" class="bp__wd">{{ d }}</span>
        <span
          v-for="n in days"
          :key="n"
          class="bp__day"
          :class="{ 'is-selected': n === SELECTED, 'has-slots': WITH_SLOTS.includes(n) }"
        >
          {{ n }}
        </span>
      </div>
      <span class="bp__cta">Escolher horário</span>
    </div>

    <span v-if="paused" class="bk-chip bk-chip--warn bp__paused">Pausada</span>
  </div>
</template>

<style scoped>
.bp {
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--bg);
  pointer-events: none;
  user-select: none;
}

.bp.is-off > :not(.bp__paused) {
  opacity: 0.55;
}

.bp p {
  margin: 0;
}

.bp__brand {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-bottom: 1px solid var(--border);
  background: var(--pb-side, var(--surface-2));
}

.bp__logo {
  align-self: flex-start;
  max-width: 100%;
  height: auto;
  max-height: 48px;
  object-fit: contain;
}

.bp__host {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
}

.bp__host-text {
  min-width: 0;
}

.bp__name {
  overflow: hidden;
  color: var(--text);
  font-size: 14px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bp__headline {
  margin-top: 1px !important;
  overflow: hidden;
  color: var(--text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bp__headline--empty {
  color: var(--text-4);
}

.bp__title {
  color: var(--text);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}

.bp__welcome :deep(strong) {
  color: var(--text);
  font-weight: 700;
}

.bp__welcome :deep(a) {
  color: var(--accent-ink);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.bp__welcome {
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
  white-space: pre-line;
  /* Mensagem longa não estica a prévia: o resto fica na página de verdade. */
  display: -webkit-box;
  -webkit-line-clamp: 5;
  line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.bp__step {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: var(--surface);
}

.bp__cal {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
}

.bp__wd {
  padding-bottom: 2px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
  text-align: center;
}

.bp__day {
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  /* Círculo, como o dia do calendário da página de verdade. */
  border-radius: 50%;
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.bp__day.has-slots {
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-weight: 650;
}

.bp__day.is-selected {
  background: var(--accent);
  color: var(--accent-fg);
  font-weight: 700;
}

.bp__cta {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  border-radius: var(--radius);
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 12.5px;
  font-weight: 650;
}

.bp__paused {
  position: absolute;
  top: 10px;
  right: 10px;
}
</style>
