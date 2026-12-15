<script setup lang="ts">
/**
 * "O que há de novo": botão ao lado do sino, em toda moldura. No computador é
 * um popover preso ao botão; no celular (abaixo de 900 px, a régua do sino)
 * vira a folha de baixo comum. O ponto avisa entrada que a pessoa ainda não
 * viu; abrir marca como visto. O conteúdo é o catálogo `features/whats-new/releases.ts`
 * (regra: toda publicação ganha uma entrada lá).
 *
 * Ganchos: `data-testid="whats-new"` (botão), `whats-new-dot`, `whats-new-panel`
 * (computador) e `whats-new-sheet` (celular); cada entrada `[data-release]`.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { createReusableTemplate } from '@vueuse/core'
import { ArrowUpRight, Gift, X } from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { KIND_LABEL, releaseDateLabel, type ReleaseItem } from '@/features/whats-new/releases'
import { useWhatsNew } from '@/features/whats-new/useWhatsNew'

/** `bare`: só a folha e o painel, sem o botão no topo (celular: abre pelo menu do avatar). */
const props = defineProps<{ bare?: boolean }>()
const router = useRouter()
const compact = useCompactViewport()
const news = useWhatsNew()
const rootRef = ref<HTMLElement | null>(null)

const [DefineBody, ReuseBody] = createReusableTemplate()

async function go(item: ReleaseItem) {
  if (!item.to) return
  news.close()
  await router.push(item.to).catch(() => {})
}

function onDocumentClick(event: MouseEvent) {
  if (!news.isOpen.value || compact.value) return
  if (rootRef.value && !rootRef.value.contains(event.target as Node)) news.close()
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && news.isOpen.value && !compact.value) news.close()
}
onMounted(() => {
  document.addEventListener('mousedown', onDocumentClick)
  document.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('mousedown', onDocumentClick)
  document.removeEventListener('keydown', onKey)
})

const sheetOpen = news.isOpen
</script>

<template>
  <div ref="rootRef" class="wn">
    <DefineBody>
      <ol class="wn-list" :class="{ 'wn-list--sheet': compact }">
        <li
          v-for="(release, index) in news.releases"
          :key="release.id"
          class="wn-release"
          :class="{ 'wn-release--new': news.isUnseen(index) }"
          :data-release="release.id"
        >
          <header class="wn-release__head">
            <time class="wn-release__date" :datetime="release.date">{{ releaseDateLabel(release.date) }}</time>
            <span v-if="news.isUnseen(index)" class="wn-release__new">Novo para você</span>
          </header>
          <h3 class="wn-release__title">{{ release.title }}</h3>
          <p v-if="release.summary" class="wn-release__summary">{{ release.summary }}</p>
          <ul class="wn-items">
            <li v-for="item in release.items" :key="item.title" class="wn-item">
              <span class="wn-kind" :data-kind="item.kind">{{ KIND_LABEL[item.kind] }}</span>
              <div class="wn-item__body">
                <strong class="wn-item__title">{{ item.title }}</strong>
                <p class="wn-item__text">{{ item.text }}</p>
                <button v-if="item.to" type="button" class="wn-item__go" @click="go(item)">
                  {{ item.cta ?? 'Abrir' }}
                  <ArrowUpRight :size="13" aria-hidden="true" />
                </button>
                <p v-else-if="item.cta" class="wn-item__hint">{{ item.cta }}</p>
              </div>
            </li>
          </ul>
        </li>
      </ol>
    </DefineBody>

    <button
      v-if="!props.bare"
      class="wn-trigger"
      :class="{ 'wn-trigger--active': news.isOpen.value }"
      type="button"
      data-testid="whats-new"
      :title="news.unseen.value ? 'O que há de novo (tem novidade)' : 'O que há de novo'"
      :aria-label="news.unseen.value ? 'O que há de novo, tem novidade que você não viu' : 'O que há de novo'"
      :aria-haspopup="compact ? 'dialog' : undefined"
      :aria-expanded="news.isOpen.value"
      @click="news.toggle()"
    >
      <Gift :size="15" />
      <span v-if="news.unseen.value" class="wn-dot" data-testid="whats-new-dot" aria-hidden="true" />
    </button>

    <Transition name="wn-pop">
      <section v-if="news.isOpen.value && !compact" class="wn-panel" aria-label="O que há de novo" data-testid="whats-new-panel">
        <header class="wn-head">
          <div>
            <p class="wn-eyebrow">Nevo</p>
            <h2 class="wn-title">O que há de novo</h2>
          </div>
          <button type="button" class="wn-close" aria-label="Fechar" @click="news.close()">
            <X :size="14" />
          </button>
        </header>
        <div class="wn-scroll">
          <ReuseBody />
        </div>
      </section>
    </Transition>

    <BottomSheet v-if="compact" v-model:open="sheetOpen" label="O que há de novo" max-height="min(88dvh, 760px)">
      <template #header>
        <header class="wn-head wn-head--sheet">
          <h2 class="wn-title">O que há de novo</h2>
        </header>
      </template>
      <div data-testid="whats-new-sheet">
        <ReuseBody />
      </div>
    </BottomSheet>
  </div>
</template>

<style scoped>
.wn {
  position: relative;
  display: inline-flex;
}

/* Mesmo desenho do sino (`InboxBell`): 44 px de área de toque. */
.wn-trigger {
  position: relative;
  width: 44px;
  height: 44px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--text-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}
.wn-trigger:hover,
.wn-trigger--active {
  background: var(--surface-3);
  border-color: var(--border-strong);
  color: var(--text);
}
.wn-trigger:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  color: var(--text);
}
.wn-dot {
  position: absolute;
  top: 9px;
  right: 9px;
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: var(--accent);
  border: 2px solid var(--surface);
}

.wn-panel {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: min(420px, calc(100vw - 24px));
  max-height: min(620px, calc(100vh - 96px));
  z-index: 80;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-overlay);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.wn-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 14px 12px;
  border-bottom: 1px solid var(--border);
}
.wn-head--sheet {
  margin: 0 -16px -8px;
  padding: 0 18px 10px;
}
.wn-eyebrow {
  margin: 0 0 2px;
  color: var(--text-4);
  font-size: 12px;
  font-weight: 800;
}
.wn-title {
  margin: 0;
  color: var(--text);
  font-size: 14px;
  font-weight: 750;
}
.wn-head--sheet .wn-title {
  font-size: 17px;
  font-weight: 700;
}
.wn-close {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.wn-close:hover {
  background: var(--surface-3);
  color: var(--text);
}
.wn-scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
}

.wn-list {
  list-style: none;
  margin: 0;
  padding: 4px 0 8px;
}
.wn-list--sheet {
  padding: 8px 0 4px;
}
.wn-release {
  padding: 12px 16px 14px;
  border-left: 3px solid transparent;
}
.wn-release + .wn-release {
  border-top: 1px solid var(--border);
}
.wn-list--sheet .wn-release {
  padding-inline: 4px;
}
.wn-release--new {
  border-left-color: var(--accent);
  background: var(--accent-soft);
}
.wn-release__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.wn-release__date {
  color: var(--text-4);
  font-size: 12px;
  font-weight: 650;
}
.wn-release__new {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 11px;
  font-weight: 700;
}
.wn-release__title {
  margin: 0 0 8px;
  color: var(--text);
  font-size: 13.5px;
  font-weight: 720;
  line-height: 1.35;
}
.wn-release__summary {
  margin: -4px 0 8px;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.45;
}
.wn-items {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 10px;
}
.wn-item {
  display: grid;
  grid-template-columns: 74px 1fr;
  gap: 10px;
  align-items: start;
}
.wn-kind {
  justify-self: start;
  margin-top: 1px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--border);
  color: var(--text-3);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.wn-kind[data-kind='novo'] {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  color: var(--accent-ink);
}
.wn-kind[data-kind='correcao'] {
  border-color: color-mix(in srgb, var(--warn) 45%, var(--border));
  color: var(--warn);
}
.wn-item__body {
  min-width: 0;
}
.wn-item__title {
  display: block;
  color: var(--text);
  font-size: 12.5px;
  font-weight: 680;
  line-height: 1.35;
}
.wn-item__text {
  margin: 2px 0 0;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.5;
}
.wn-item__go {
  margin-top: 4px;
  padding: 2px 0;
  border: 0;
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  cursor: pointer;
}
.wn-item__go:hover {
  text-decoration: underline;
}
.wn-item__go:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 4px;
}
.wn-item__hint {
  margin: 4px 0 0;
  color: var(--text-4);
  font-size: 12px;
}
.wn-list--sheet .wn-item__title,
.wn-list--sheet .wn-item__text {
  font-size: 14px;
}
.wn-list--sheet .wn-item__go {
  min-height: 44px;
  font-size: 13.5px;
}

.wn-pop-enter-active,
.wn-pop-leave-active {
  transition:
    opacity var(--motion-fast) var(--motion-ease),
    transform var(--motion-fast) var(--motion-ease);
}
.wn-pop-enter-from,
.wn-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}
@media (prefers-reduced-motion: reduce) {
  .wn-pop-enter-active,
  .wn-pop-leave-active {
    transition: none;
  }
}
</style>
