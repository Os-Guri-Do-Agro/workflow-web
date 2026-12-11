<script setup lang="ts">
/**
 * Folha "Mais" da moldura de celular (spec v2-mobile-e-home, M1): o menu
 * inteiro (as quatro seções do NavList, com a mesma regra de papel e de itens
 * ocultos) mais o que no desktop mora na topbar e não coube no topo do celular:
 * tema, configurações e criar empresa.
 *
 * Folha de baixo comum (`components/ui/BottomSheet.vue`, spec central/13):
 * puxador, arrastar para fechar (pelo puxador, pelo cabeçalho e pelo corpo
 * rolado até o topo), Esc, toque fora, foco preso e devolvido a quem abriu (o
 * botão "Mais" da tab bar) e área segura. O foco entra no botão de fechar (menu)
 * ou na busca do lançador ("Todas as ferramentas").
 *
 * Os roteiros contam com `.more-sheet` (envolve o corpo), `[data-sheet-mode]` e
 * `[data-action="all-tools"]`: não mudar sem mudar `scripts/harness/modos-e2e.cjs`.
 */
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeft, FolderPlus, Grip, Settings, Shuffle, Sparkles, X } from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { useAssistant } from '@/composables/useAssistant'
import NavList from './NavList.vue'
import OpenNowSection from './OpenNowSection.vue'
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

/** Corpo da folha (`.more-sheet`): a busca do lançador mora aqui. */
const sheetRef = ref<HTMLElement | null>(null)

function focusLauncherSearch() {
  sheetRef.value?.querySelector<HTMLInputElement>('[data-testid="launcher-search"]')?.focus({ preventScroll: true })
}

/**
 * Guardar e devolver o foco é da `BottomSheet` (ela lembra quem abriu). Aqui só
 * se escolhe onde o foco entra: no menu, o botão de fechar (`autofocus`, que a
 * folha procura); em "Todas as ferramentas", a busca, como no lançador. A folha
 * foca o próprio painel no quadro seguinte à abertura, então a busca espera
 * esse quadro para não ser atropelada.
 */
watch(open, async (isOpen) => {
  if (!isOpen) return
  view.value = props.startView
  if (view.value !== 'tools') return
  await nextTick()
  requestAnimationFrame(focusLauncherSearch)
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
  focusLauncherSearch()
}

const closeRef = ref<HTMLButtonElement | null>(null)

async function showMenu() {
  view.value = 'menu'
  await nextTick()
  // O botão "Voltar" sumiu com a troca de vista: o foco não pode cair no vazio.
  closeRef.value?.focus({ preventScroll: true })
}

function close() {
  open.value = false
}

const title = computed(() => (view.value === 'tools' ? 'Todas as ferramentas' : 'Menu'))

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
  <BottomSheet v-model:open="open" :label="title" max-height="min(86dvh, 720px)">
    <template #header>
      <div class="more-head">
        <button v-if="view === 'tools'" type="button" class="more-close" aria-label="Voltar ao menu" @click="showMenu">
          <ArrowLeft :size="20" aria-hidden="true" />
        </button>
        <h2 class="more-title">{{ title }}</h2>
        <ThemeToggle />
        <button
          ref="closeRef"
          type="button"
          class="more-close"
          aria-label="Fechar menu"
          :autofocus="view === 'menu' || undefined"
          @click="close"
        >
          <X :size="20" aria-hidden="true" />
        </button>
      </div>
    </template>

    <div ref="sheetRef" class="more-sheet" :class="{ 'more-sheet--tools': view === 'tools' }" :data-view="view">
      <template v-if="view === 'menu'">
        <!-- Tela aberta fora do menu do modo (spec central/15, D1): no topo da
             folha, acima do seletor de modo, com o "Fixar neste modo". -->
        <OpenNowSection touch class="more-open-now" />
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
        <NavList :open-now="false" />
      </template>
      <LauncherPanel v-else :autofocus="false" @close="close" />
    </div>

    <template #footer>
      <div class="more-foot">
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
      </div>
    </template>
  </BottomSheet>
</template>

<style scoped>
/* Cabeçalho na zona de pegar da folha (arrastar por ele fecha; os botões
   continuam botões). A linha de baixo ocupa a largura toda, como antes: o
   `.bs-header` tem 16px de lado e 8px embaixo, que a margem negativa devolve. */
.more-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 -16px -8px;
  padding: 0 10px 8px 18px;
  border-bottom: 1px solid var(--border);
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

/* O corpo rolável é o `.bs-body` da folha (16px de lado); o menu usa 4px,
   como antes, e o lançador encosta nas bordas. */
.more-sheet {
  margin: 0 -12px -6px;
  padding-top: 2px;
}

.more-sheet--tools {
  margin: 0 -16px -16px;
  padding-top: 0;
}

/* "Aberto agora" com a mesma margem do seletor de modo logo abaixo. */
.more-open-now {
  margin: 8px 10px 0;
}

/* Alvo de toque de 44px nos itens do menu, que no desktop são de 36px. */
.more-sheet :deep(.nav-item) {
  min-height: 44px;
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

/* Dentro do `.bs-footer` (que já tem a linha de cima e a área segura). */
.more-foot {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-inline: -2px;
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

/* Subir, descer e escurecer o fundo são da `BottomSheet` (`ux-sheet`, X6).
   Retorno na hora ao apertar (X1). */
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
