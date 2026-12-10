<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { Check, FileText, Pin, Search } from 'lucide-vue-next'
import { availableTools, MODES, toolsByGroup, type ModeId, type NavTool } from '@/config/nav-catalog'
import { useAppMode } from '@/composables/useAppMode'
import { useToast } from '@/composables/useToast'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import driveService, { type DriveFile } from '@/service/drive/drive-service'
import { hotkeyLabel } from '@/features/modes/mode-hotkeys'
import { unpinWithUndo } from '@/features/modes/unpin-with-undo'
import { cancelPrefetchRoute, prefetchRoute } from '@/composables/ux/prefetch'
import ModePlate from './ModePlate.vue'

/**
 * Conteúdo do lançador (spec central/01, M7 e M8; épico D6 e D7): os modos em
 * linha, TODAS as ferramentas que a pessoa pode abrir, agrupadas, com o
 * alfinete "Fixar no menu" / "Tirar do menu" (vale só no modo atual), e os
 * arquivos recentes do Drive. A busca do topo filtra as ferramentas.
 *
 * Mora à parte do popover para o celular mostrar o mesmo conteúdo dentro da
 * folha "Mais".
 */
const props = withDefaults(defineProps<{ autofocus?: boolean }>(), { autofocus: true })
const emit = defineEmits<{ close: [] }>()

const router = useRouter()
const app = useAppMode()
const workspace = useWorkspaceStore()
const { error: toastError, info: toastInfo } = useToast()

const query = ref('')
const searchRef = ref<HTMLInputElement | null>(null)

const normalize = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const tools = computed(() => availableTools(app.access.value))
const filtered = computed<NavTool[]>(() => {
  const q = normalize(query.value.trim())
  if (!q) return tools.value
  return tools.value.filter((t) => normalize(`${t.title} ${t.group} ${t.keywords ?? ''} ${t.hint ?? ''}`).includes(q))
})
const groups = computed(() => toolsByGroup(filtered.value))

function hrefOf(tool: NavTool): string {
  if (tool.special === 'tasks') return app.tasksTo.value ?? '/board'
  return tool.to
}

function open(tool: NavTool) {
  emit('close')
  void router.push(hrefOf(tool))
}

function onSearchEnter() {
  const first = filtered.value[0]
  if (first) open(first)
}

function pickMode(mode: ModeId) {
  emit('close')
  app.switchMode(mode)
}

const modeTitle = computed(() => app.modeDef.value.title)

/**
 * Fixar e desfixar mudam o menu na hora (otimista; a API recusando, volta e
 * avisa, spec central/09 X2). Desfixar não pergunta: o aviso traz "Desfazer"
 * (X3).
 */
async function togglePin(tool: NavTool) {
  if (app.isPinned(tool.id)) {
    unpinWithUndo(app, tool.id, tool.title)
    return
  }
  const result = await app.setPinned(tool.id, true)
  if (result === 'failed') toastError('Não deu para fixar agora. Tente de novo.')
  else if (result === 'local') toastInfo('Fixado neste navegador. Vale nos outros aparelhos quando o servidor terminar de atualizar.')
}

/** Passar o mouse ou o foco por 80 ms já baixa a tela (spec central/09, X4). */
const prefetch = {
  intent: (to: string | null | undefined) => {
    if (to) prefetchRoute(to)
  },
  cancel: () => cancelPrefetchRoute(),
}

// ── Arquivos recentes do Drive (D7) ─────────────────────────────────────────
const driveTool = computed(() => tools.value.find((t) => t.id === 'drive') ?? null)
const companyId = computed(() => workspace.activeCompanyId)

interface RecentFile {
  file: DriveFile
  href: string
}

const recentQuery = useQuery({
  queryKey: computed(() => ['drive', 'launcher-recent', companyId.value ?? 'personal'] as const),
  queryFn: async (): Promise<RecentFile[]> => {
    const scopes: Promise<DriveFile[]>[] = [driveService.overview('personal', null).then((o) => o.recent)]
    if (companyId.value) scopes.push(driveService.overview('company', companyId.value).then((o) => o.recent))
    const lists = await Promise.allSettled(scopes)
    const files = lists.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
    if (!files.length && lists.every((r) => r.status === 'rejected')) throw new Error('drive')
    return files
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 5)
      .map((file) => ({
        file,
        href: `/drive?scope=${file.companyId ?? 'personal'}${file.folderId ? `&folder=${file.folderId}` : ''}`,
      }))
  },
  enabled: computed(() => !!driveTool.value),
  staleTime: 30_000,
  retry: false,
})
const recent = computed(() => recentQuery.data.value ?? [])

function openFile(href: string) {
  emit('close')
  void router.push(href)
}

function sizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

onMounted(() => {
  if (props.autofocus) void nextTick(() => searchRef.value?.focus())
})
</script>

<template>
  <div class="launcher" data-testid="launcher">
    <div class="launcher__search">
      <Search :size="15" class="launcher__search-icon" aria-hidden="true" />
      <input
        ref="searchRef"
        v-model="query"
        type="search"
        class="launcher__input"
        placeholder="Buscar ferramenta"
        aria-label="Buscar ferramenta"
        data-testid="launcher-search"
        @keydown.enter.prevent="onSearchEnter"
      />
    </div>

    <section v-if="app.availableModes.value.length > 1 && !query" class="launcher__section" aria-labelledby="launcher-modes">
      <h3 id="launcher-modes" class="launcher__label">Modos</h3>
      <div class="launcher__modes">
        <button
          v-for="m in app.availableModes.value"
          :key="m"
          type="button"
          class="launcher__mode"
          :class="{ 'is-current': m === app.mode.value }"
          :aria-current="m === app.mode.value ? 'true' : undefined"
          :aria-keyshortcuts="`Alt+${MODES[m].hotkey}`"
          :title="`${MODES[m].title} (${hotkeyLabel(m)})`"
          :data-launcher-mode="m"
          @click="pickMode(m)"
        >
          <ModePlate :mode="m" :size="28" />
          <span>{{ MODES[m].title }}</span>
        </button>
      </div>
    </section>

    <!-- As ferramentas não levam um título "Ferramentas" por cima: os grupos
         (Trabalho, Pessoal, Empresa, Ferramentas...) já são os títulos, e o
         rótulo repetido virava "Ferramentas / Ferramentas" na busca. -->
    <section class="launcher__section launcher__tools" aria-label="Ferramentas">
      <p class="launcher__tip">
        <Pin :size="12" aria-hidden="true" />
        <span>O alfinete fixa a ferramenta no menu do modo {{ modeTitle }}.</span>
      </p>
      <p v-if="!groups.length" class="launcher__empty">Nenhuma ferramenta com "{{ query }}".</p>
      <div v-for="g in groups" :key="g.group" class="launcher__group" role="group" :aria-label="g.group">
        <p class="launcher__group-name">{{ g.group }}</p>
        <ul class="launcher__list">
          <li v-for="tool in g.tools" :key="tool.id" class="launcher__row" :data-launcher-tool="tool.id">
            <RouterLink
              :to="hrefOf(tool)"
              class="launcher__tool"
              @click="emit('close')"
              @pointerenter="prefetch.intent(hrefOf(tool))"
              @pointerleave="prefetch.cancel()"
              @focus="prefetch.intent(hrefOf(tool))"
            >
              <component :is="tool.icon" :size="15" class="launcher__tool-icon" aria-hidden="true" />
              <span class="launcher__tool-name">{{ tool.title }}</span>
            </RouterLink>
            <!-- Já é do menu do modo: um visto discreto no lugar do alfinete
                 (o "No menu" escrito em toda linha do Board era ruído). -->
            <span
              v-if="app.isInModeByDefault(tool.id)"
              class="launcher__inmenu"
              data-in-menu
              :title="`Já está no menu do modo ${modeTitle}`"
            >
              <Check :size="14" aria-hidden="true" />
              <span class="launcher__sr">Já está no menu</span>
            </span>
            <button
              v-else
              type="button"
              class="launcher__pin"
              :class="{ 'is-on': app.isPinned(tool.id) }"
              :aria-pressed="app.isPinned(tool.id)"
              :aria-label="app.isPinned(tool.id) ? `Tirar ${tool.title} do menu` : `Fixar ${tool.title} no menu`"
              :title="app.isPinned(tool.id) ? 'Tirar do menu' : 'Fixar no menu'"
              data-action="pin"
              @click="togglePin(tool)"
            >
              <Pin :size="14" :fill="app.isPinned(tool.id) ? 'currentColor' : 'none'" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </div>
    </section>

    <section
      v-if="driveTool && !query && (recent.length || recentQuery.isLoading.value)"
      class="launcher__section"
      aria-labelledby="launcher-files"
      data-testid="launcher-files"
    >
      <h3 id="launcher-files" class="launcher__label">Arquivos recentes</h3>
      <ul v-if="recent.length" class="launcher__list">
        <li v-for="r in recent" :key="r.file.id">
          <a
            :href="r.href"
            class="launcher__tool"
            @click.prevent="openFile(r.href)"
            @pointerenter="prefetch.intent(r.href)"
            @pointerleave="prefetch.cancel()"
            @focus="prefetch.intent(r.href)"
          >
            <FileText :size="15" class="launcher__tool-icon" aria-hidden="true" />
            <span class="launcher__tool-name">{{ r.file.name }}</span>
            <span class="launcher__meta">{{ sizeLabel(r.file.size) }}</span>
          </a>
        </li>
      </ul>
      <p v-else class="launcher__empty">Carregando…</p>
    </section>
  </div>
</template>

<style scoped>
.launcher {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.launcher__search {
  position: relative;
  padding: 10px 10px 8px;
  border-bottom: 1px solid var(--border);
}

.launcher__search-icon {
  position: absolute;
  top: 50%;
  left: 21px;
  color: var(--text-3);
  transform: translateY(-50%);
  pointer-events: none;
}

.launcher__input {
  width: 100%;
  min-height: 36px;
  padding: 0 10px 0 32px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}

.launcher__input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
  border-color: transparent;
}

.launcher__section {
  padding: 8px 10px 10px;
}

.launcher__section + .launcher__section {
  border-top: 1px solid var(--border);
}

.launcher__label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  margin: 2px 2px 6px;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 700;
}

/* Uma linha que explica o alfinete, antes da lista (não compete com os grupos). */
.launcher__tip {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 2px 2px 8px;
  color: var(--text-3);
  font-size: 12px;
}

.launcher__tip svg {
  flex: none;
}

.launcher__sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.launcher__modes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
  gap: 6px;
}

.launcher__mode {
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

.launcher__mode:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

/* Retorno na hora ao apertar (spec central/09, X1), com a curva padrão (X6). */
.launcher__mode,
.launcher__pin {
  transition: transform var(--motion-fast, 120ms) var(--motion-ease, cubic-bezier(0.2, 0, 0, 1));
}

.launcher__mode:active {
  transform: scale(0.98);
}

/* Alvo pequeno: o mesmo retorno precisa de um pouco mais de escala para ser visto. */
.launcher__pin:active {
  transform: scale(0.92);
}

.launcher__tool:active {
  background: var(--surface-3);
}

@media (prefers-reduced-motion: reduce) {
  .launcher__mode,
  .launcher__pin {
    transition: none;
  }

  .launcher__mode:active,
  .launcher__pin:active {
    transform: none;
  }
}

.launcher__mode.is-current {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.launcher__mode:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.launcher__group + .launcher__group {
  margin-top: 8px;
}

.launcher__group-name {
  margin: 0 2px 2px;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 700;
}

.launcher__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.launcher__row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.launcher__tool {
  display: flex;
  align-items: center;
  gap: 9px;
  flex: 1;
  min-width: 0;
  min-height: 32px;
  padding: 0 8px;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  font-size: 13px;
  text-decoration: none;
}

.launcher__tool:hover {
  background: var(--surface-2);
  color: var(--text);
}

.launcher__tool:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.launcher__tool-icon {
  flex: none;
  color: var(--text-3);
}

.launcher__tool-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.launcher__meta {
  flex: none;
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.launcher__pin {
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.launcher__row:hover .launcher__pin {
  color: var(--text);
}

.launcher__pin:hover {
  background: var(--surface-3);
  color: var(--text);
}

.launcher__pin.is-on {
  color: var(--accent-ink);
}

.launcher__pin:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* Mesma largura do alfinete: a coluna da direita fica alinhada. */
.launcher__inmenu {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
  width: 30px;
  height: 30px;
  color: var(--text-4);
}

.launcher__empty {
  margin: 4px 2px;
  color: var(--text-3);
  font-size: 12.5px;
}

/* Toque: alvo de 44px. */
@media (hover: none), (max-width: 899px) {
  .launcher__tool {
    min-height: 44px;
  }

  .launcher__pin,
  .launcher__inmenu {
    width: 44px;
    height: 44px;
  }
}
</style>
