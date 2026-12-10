<script setup lang="ts">
/**
 * Folha "Mais" da moldura de celular (spec v2-mobile-e-home, M1): o menu
 * inteiro (as quatro seções do NavList, com a mesma regra de papel e de itens
 * ocultos) mais o que no desktop mora na topbar e não coube no topo do celular:
 * tema, configurações e criar empresa.
 *
 * É um dialog modal de verdade: foco entra no botão de fechar, Esc fecha, o
 * scrim fecha e o foco volta para quem abriu (o botão "Mais" da tab bar).
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, FolderPlus, Grip, Settings, Shuffle, Sparkles, X } from 'lucide-vue-next'
import { useAssistant } from '@/composables/useAssistant'
import NavList from './NavList.vue'
import ThemeToggle from './ThemeToggle.vue'
import ModePlate from './ModePlate.vue'
import LauncherPanel from './LauncherPanel.vue'
import { useCompanyCreation } from '@/composables/useCompanyCreation'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { useAppMode } from '@/composables/useAppMode'
import { MODES, type ModeId } from '@/config/nav-catalog'

const open = defineModel<boolean>('open', { required: true })
/** Vista em que a folha abre (as boas-vindas do modo abrem direto em "Todas as ferramentas"). */
const props = withDefaults(defineProps<{ startView?: 'menu' | 'tools' }>(), { startView: 'menu' })

const router = useRouter()
const app = useAppMode()
const workspace = useWorkspaceStore()
const { openCreateCompany } = useCompanyCreation()
const canCreateCompany = computed(() => workspace.isAdmin)

/**
 * A folha tem duas vistas (spec central/01, M10 e M7): o menu do modo (com o
 * seletor de modo no topo) e "Todas as ferramentas" (o lançador, com o
 * alfinete de fixar e os arquivos recentes do Drive).
 */
const view = ref<'menu' | 'tools'>('menu')

const closeRef = ref<HTMLButtonElement | null>(null)
let opener: HTMLElement | null = null

watch(open, async (isOpen) => {
  if (isOpen) {
    view.value = props.startView
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    // Abrindo em "Todas as ferramentas", o foco vai para a busca (como no lançador).
    if (view.value === 'tools') sheetRef.value?.querySelector<HTMLInputElement>('[data-testid="launcher-search"]')?.focus()
    else closeRef.value?.focus()
  } else if (opener) {
    opener.focus()
    opener = null
  }
})

function pickMode(mode: ModeId) {
  if (mode !== app.mode.value) app.switchMode(mode)
  // Ficando na mesma tela (Board e Tudo), a folha fecha aqui; trocando de
  // tela, o `watch` da rota no MobileShell fecha.
  close()
}

function chooseAgain() {
  close()
  void router.push({ name: 'modes', query: { trocar: '1' } })
}

async function showTools() {
  view.value = 'tools'
  await nextTick()
  sheetRef.value?.querySelector<HTMLInputElement>('[data-testid="launcher-search"]')?.focus()
}

function close() {
  open.value = false
}

/** Tab não sai da folha enquanto ela está aberta (dialog modal). */
const sheetRef = ref<HTMLElement | null>(null)
function trapTab(e: KeyboardEvent) {
  if (e.key !== 'Tab' || !sheetRef.value) return
  const focusables = [
    ...sheetRef.value.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, [tabindex]:not([tabindex="-1"])'),
  ].filter((el) => el.offsetParent !== null)
  if (!focusables.length) return
  const first = focusables[0]!
  const last = focusables[focusables.length - 1]!
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

function createCompany() {
  close()
  openCreateCompany()
}

const assistant = useAssistant()
function openAssistant() {
  close()
  assistant.open()
}
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div v-if="open" class="more-scrim" @click.self="close" @keydown.esc.stop="close" @keydown="trapTab">
        <section ref="sheetRef" class="more-sheet" role="dialog" aria-modal="true" aria-labelledby="more-sheet-title">
          <div class="more-grip" aria-hidden="true" />
          <header class="more-head">
            <button
              v-if="view === 'tools'"
              type="button"
              class="more-close"
              aria-label="Voltar ao menu"
              @click="view = 'menu'"
            >
              <ArrowLeft :size="20" aria-hidden="true" />
            </button>
            <h2 id="more-sheet-title" class="more-title">{{ view === 'tools' ? 'Todas as ferramentas' : 'Menu' }}</h2>
            <ThemeToggle />
            <button ref="closeRef" type="button" class="more-close" aria-label="Fechar menu" @click="close">
              <X :size="20" aria-hidden="true" />
            </button>
          </header>
          <div v-if="view === 'menu'" class="more-body">
            <!-- Seletor de modo no topo da folha (M10): a barra de baixo segue o modo. -->
            <div v-if="app.canSwitch.value" class="more-modes" role="group" aria-label="Modo">
              <button
                v-for="m in app.availableModes.value"
                :key="m"
                type="button"
                class="more-mode"
                :class="{ 'is-current': m === app.mode.value }"
                :aria-pressed="m === app.mode.value"
                :data-sheet-mode="m"
                @click="pickMode(m)"
              >
                <ModePlate :mode="m" :size="26" radius="var(--radius-xs)" />
                <span>{{ MODES[m].title }}</span>
              </button>
            </div>
            <div class="more-links" :class="{ 'more-links--two': app.realChoice.value }">
              <button type="button" class="more-link" data-action="all-tools" @click="showTools">
                <Grip :size="16" aria-hidden="true" />
                <span>Todas as ferramentas</span>
              </button>
              <button v-if="app.realChoice.value" type="button" class="more-link" @click="chooseAgain">
                <Shuffle :size="16" aria-hidden="true" />
                <span>Escolher modo…</span>
              </button>
            </div>
            <NavList />
          </div>
          <div v-else class="more-body more-body--tools">
            <LauncherPanel :autofocus="false" @close="close" />
          </div>
          <footer class="more-foot">
            <button type="button" class="more-action" @click="openAssistant">
              <Sparkles :size="18" aria-hidden="true" />
              <span>Assistente</span>
            </button>
            <RouterLink to="/settings" class="more-action">
              <Settings :size="18" aria-hidden="true" />
              <span>Configurações</span>
            </RouterLink>
            <button v-if="canCreateCompany" type="button" class="more-action" @click="createCompany">
              <FolderPlus :size="18" aria-hidden="true" />
              <span>Começar outro projeto</span>
            </button>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.more-scrim {
  position: fixed;
  inset: 0;
  z-index: 2500;
  background: var(--scrim);
  display: flex;
  align-items: flex-end;
}

.more-sheet {
  width: 100%;
  max-height: min(86dvh, 720px);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border-top-left-radius: var(--radius-xl);
  border-top-right-radius: var(--radius-xl);
  border-top: 1px solid var(--border);
  box-shadow: var(--shadow-overlay);
  padding-bottom: env(safe-area-inset-bottom, 0px);
}

.more-grip {
  width: 36px;
  height: 4px;
  border-radius: 999px;
  background: var(--border-strong);
  margin: 8px auto 2px;
}

.more-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 8px 18px;
}

.more-title {
  flex: 1;
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
}

.more-close {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-2);
  cursor: pointer;
}

.more-close:hover,
.more-close:active {
  background: var(--surface-2);
  color: var(--text);
}

.more-close:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.more-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2px 4px 10px;
  border-top: 1px solid var(--border);
}

/* Alvo de toque de 44px nos itens do menu, que no desktop são de 36px. */
.more-body :deep(.nav-item) {
  min-height: 44px;
}

.more-body--tools {
  padding: 0;
}

.more-modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
  gap: 6px;
  padding: 12px 10px 4px;
}

.more-mode {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-height: 64px;
  padding: 8px 4px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.more-mode.is-current {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.more-mode:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* Os dois atalhos dividem a linha por igual quando cabem (tablet); no celular
   cada um ocupa a linha inteira. Antes cada um tinha a largura do próprio
   texto e a linha ficava torta, com o segundo encostado na borda. */
.more-links {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 6px;
  padding: 8px 10px 10px;
}

.more-links--two {
  grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
}

.more-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  white-space: nowrap;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}

.more-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.more-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 10px 14px 12px;
  border-top: 1px solid var(--border);
}

.more-action {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}

.more-action:active {
  background: var(--surface-3);
}

.more-action:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Folha com a curva de folha do iOS (spec central/09, X6): sobe em 320 ms e
   desce em 200 ms; o fundo escurece junto, pela opacidade. Só opacidade e
   transformação se movem. O raiz e a folha têm a MESMA duração: o Vue mede a
   transição pelo raiz para tirar a folha da tela. */
.sheet-enter-active,
.sheet-enter-active .more-sheet {
  transition:
    opacity var(--motion-slow, 320ms) var(--motion-ease-sheet, cubic-bezier(0.32, 0.72, 0, 1)),
    transform var(--motion-slow, 320ms) var(--motion-ease-sheet, cubic-bezier(0.32, 0.72, 0, 1));
}

.sheet-leave-active,
.sheet-leave-active .more-sheet {
  transition:
    opacity var(--motion, 200ms) var(--motion-ease-sheet, cubic-bezier(0.32, 0.72, 0, 1)),
    transform var(--motion, 200ms) var(--motion-ease-sheet, cubic-bezier(0.32, 0.72, 0, 1));
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}

.sheet-enter-from .more-sheet,
.sheet-leave-to .more-sheet {
  transform: translateY(100%);
}

/* Retorno na hora ao apertar (X1). */
.more-mode,
.more-link {
  transition: transform var(--motion-fast, 120ms) var(--motion-ease, cubic-bezier(0.2, 0, 0, 1));
}

.more-mode:active,
.more-link:active {
  transform: scale(0.98);
}

.more-link:active {
  background: var(--surface-3);
}

@media (prefers-reduced-motion: reduce) {
  .sheet-enter-active,
  .sheet-leave-active,
  .sheet-enter-active .more-sheet,
  .sheet-leave-active .more-sheet,
  .more-mode,
  .more-link {
    transition: none;
  }

  .more-mode:active,
  .more-link:active {
    transform: none;
  }
}
</style>
