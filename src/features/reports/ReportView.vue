<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { AlertCircle, ArrowLeft, Save, Sparkles, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import TiptapEditor from '@/components/reports/TiptapEditor.vue'
import quartersService from '@/service/quarters/quarters-service'
import { fetchAllTaskQuarters } from '@/composables/useCompanyQuarters'
import { quarterTitle, type TaskQuarter } from '@/features/tasks/task-years'
import { useToast } from '@/composables/useToast'
import { renderHtml } from '@/composables/useMarkdownRenderer'

const route = useRoute()
const router = useRouter()

const quarterId = computed(() => route.params.quarterId as string)
const quarter = ref<TaskQuarter | null>(null)
/** Ano corrente da API: fora dele o título ganha o ano ("Relatório Q1 2027"). */
const currentYear = ref<number>(new Date().getFullYear())
const content = ref('')
/**
 * O que o servidor tem (depois de passar pelo editor). "Alteração não salva" é
 * o conteúdo diferente disto; a referência é tirada um ciclo depois de pôr o
 * texto no editor, porque o TipTap normaliza o HTML ao carregar.
 */
const savedContent = ref('')
const savedAt = ref<number | null>(null)
const isSaving = ref(false)
const isLoading = ref(true)
const isImproving = ref(false)
const showSuggestionDialog = ref(false)
const suggestedContent = ref('')
const { success: showSuccess, error: showError } = useToast()

const dirty = computed(() => !isLoading.value && content.value !== savedContent.value)

const quarterName = computed(() => {
  if (!quarter.value) return ''
  const title = quarterTitle(quarter.value, currentYear.value)
  const monthNames = quarter.value.months.map((m) => m.name).join(', ')
  return monthNames ? `${title} · ${monthNames}` : title
})

const savedLabel = computed(() => {
  if (isSaving.value) return 'Salvando…'
  if (dirty.value) return 'Alterações não salvas'
  if (!savedAt.value) return ''
  const t = new Date(savedAt.value)
  return `Salvo às ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
})

function apiMessage(error: unknown, fallback: string): string {
  return (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback
}

/** Põe o HTML no editor e marca como a referência do "salvo". */
async function setBaseline(html: string) {
  content.value = html
  await nextTick()
  await nextTick()
  savedContent.value = content.value
}

/**
 * Carga do trimestre e do texto, juntas. Trocar de trimestre limpa o editor e
 * trava o Salvar até chegar o texto novo: antes o texto do trimestre anterior
 * ficava na tela e um Salvar durante a carga gravava no trimestre novo.
 */
async function load() {
  const id = quarterId.value
  isLoading.value = true
  savedAt.value = null
  content.value = ''
  savedContent.value = ''
  try {
    const companyId = localStorage.getItem('activeCompany')
    // O trimestre pode ser de qualquer ano (spec tarefas-com-ano): procura em
    // todos, pelas mesmas chaves do menu (`['quarters', empresa, ano]`).
    const [all, report] = await Promise.all([
      companyId ? fetchAllTaskQuarters(companyId) : Promise.resolve(null),
      quartersService.getReport(id),
    ])
    if (id !== quarterId.value) return
    if (all) currentYear.value = all.current
    quarter.value = all?.quarters.find((q) => q.id === id) ?? null
    isLoading.value = false
    // Vazio fica vazio: o placeholder do editor diz o que fazer. O texto de
    // reserva entrava como conteúdo e era gravado no primeiro Salvar.
    await setBaseline(report?.report || '')
  } catch (error) {
    if (id !== quarterId.value) return
    quarter.value = null
    showError(apiMessage(error, 'Erro ao carregar o relatório'))
  } finally {
    if (id === quarterId.value) isLoading.value = false
  }
}

async function saveReport() {
  if (isSaving.value || isLoading.value || !quarter.value) return
  isSaving.value = true
  const sent = content.value
  try {
    await quartersService.postReport(quarterId.value, { report: sent })
    // A lista do servidor é a do editor do relatório (API: report-sanitize),
    // então o que fica gravado é o mesmo texto: a referência passa a ser o
    // enviado. Repor o HTML no editor aqui levaria o cursor para o começo a
    // cada Ctrl+S.
    savedContent.value = sent
    savedAt.value = Date.now()
    showSuccess('Relatório salvo')
  } catch (error) {
    showError(apiMessage(error, 'Erro ao salvar o relatório'))
  } finally {
    isSaving.value = false
  }
}

const improveReport = async () => {
  isImproving.value = true
  try {
    const response = await quartersService.postImproveReport(quarterId.value, {
      html: content.value,
    })
    suggestedContent.value = response.improvedReport
    showSuggestionDialog.value = true
  } catch (error) {
    showError(apiMessage(error, 'Erro ao melhorar o relatório'))
  } finally {
    isImproving.value = false
  }
}

const applySuggestion = () => {
  content.value = suggestedContent.value
  showSuggestionDialog.value = false
}

/** Volta para onde a pessoa estava; aberto por link direto, para o mês. */
function goBack() {
  if (window.history.state?.back) router.back()
  else router.push('/')
}

// ── Saída com alteração pendente ─────────────────────────────────────────────
const leaveOpen = ref(false)
let leaveResolve: ((ok: boolean) => void) | null = null

function askLeave(): Promise<boolean> {
  leaveOpen.value = true
  return new Promise((resolve) => {
    leaveResolve = resolve
  })
}

function answerLeave(ok: boolean) {
  const resolve = leaveResolve
  leaveResolve = null
  leaveOpen.value = false
  resolve?.(ok)
}

watch(leaveOpen, (open) => {
  // Fechar pelo X, Esc ou fundo é "continuar editando".
  if (!open && leaveResolve) answerLeave(false)
})

onBeforeRouteLeave(() => (dirty.value ? askLeave() : true))
onBeforeRouteUpdate((to, from) => {
  if (to.params.quarterId === from.params.quarterId) return true
  return dirty.value ? askLeave() : true
})

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}

/** Ctrl+S salva (e não abre o "salvar página" do navegador). */
function onKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void saveReport()
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  window.addEventListener('keydown', onKeydown)
  void load()
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  window.removeEventListener('keydown', onKeydown)
})

watch(quarterId, (now, before) => {
  if (now && now !== before) void load()
})
</script>

<template>
  <div class="rv">
    <div v-if="isLoading" class="rv-card rv-loading" aria-busy="true">
      <Skeleton type="text" :lines="2" />
      <Skeleton type="block" height="320px" />
    </div>

    <template v-else-if="quarter">
      <header class="rv-head">
        <button type="button" class="rv-back press" @click="goBack">
          <ArrowLeft :size="16" aria-hidden="true" />
          Voltar
        </button>
        <div class="rv-titles">
          <h1 class="rv-title">Relatório {{ quarterName }}</h1>
          <p v-if="savedLabel" class="rv-state" :class="{ 'rv-state--dirty': dirty }" aria-live="polite">
            {{ savedLabel }}
          </p>
        </div>
        <div class="rv-actions">
          <button
            type="button"
            class="rv-btn press"
            :disabled="isImproving || isSaving"
            :aria-busy="isImproving || undefined"
            @click="improveReport"
          >
            <Sparkles :size="15" aria-hidden="true" />
            {{ isImproving ? 'Melhorando…' : 'Melhorar com IA' }}
          </button>
          <button
            type="button"
            class="rv-btn rv-btn--primary press"
            :disabled="isSaving || !dirty"
            :aria-busy="isSaving || undefined"
            title="Salvar (Ctrl+S)"
            aria-keyshortcuts="Control+S"
            @click="saveReport"
          >
            <Save :size="15" aria-hidden="true" />
            {{ isSaving ? 'Salvando…' : 'Salvar' }}
          </button>
        </div>
      </header>

      <div class="rv-card">
        <TiptapEditor v-model="content" />
      </div>
    </template>

    <div v-else class="rv-card">
      <EmptyState
        :icon="AlertCircle"
        title="Relatório não encontrado"
        description="O trimestre pode ser de outra empresa. Troque a empresa no topo ou volte."
      >
        <template #action>
          <button type="button" class="rv-btn press" @click="goBack">Voltar</button>
        </template>
      </EmptyState>
    </div>
  </div>

  <AppDialog v-model="showSuggestionDialog" label="Sugestão de melhoria" size="xl">
    <div class="suggestion-pad">
      <header class="suggestion-head">
        <span class="suggestion-icon">
          <Sparkles :size="20" />
        </span>
        <div class="suggestion-titles">
          <h2>Sugestão de melhoria</h2>
          <p>Revisado por IA</p>
        </div>
        <button
          class="suggestion-close"
          type="button"
          aria-label="Fechar"
          @click="showSuggestionDialog = false"
        >
          <X :size="16" />
        </button>
      </header>

      <div class="suggestion-body">
        <div class="suggestion-content" v-html="renderHtml(String(suggestedContent ?? ''))"></div>
      </div>

      <footer class="suggestion-actions">
        <button class="suggestion-ghost press" type="button" @click="showSuggestionDialog = false">
          Descartar
        </button>
        <button class="suggestion-apply press" type="button" @click="applySuggestion">
          Aplicar
        </button>
      </footer>
    </div>
  </AppDialog>

  <ConfirmDialog
    v-model="leaveOpen"
    title="Sair sem salvar?"
    message="O relatório tem alterações que ainda não foram salvas. Saindo agora, elas se perdem."
    confirm-label="Sair sem salvar"
    cancel-label="Continuar editando"
    danger
    @confirm="answerLeave(true)"
  />
</template>

<style scoped>
.rv {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 24px;
  max-width: 1200px;
  margin: 0 auto;
  min-width: 0;
}

.rv-head {
  display: flex;
  align-items: center;
  gap: 12px 16px;
  flex-wrap: wrap;
}

.rv-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 10px 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.rv-back:hover {
  background: var(--surface-2);
  color: var(--text);
}

.rv-titles {
  flex: 1 1 280px;
  min-width: 0;
}

.rv-title {
  margin: 0;
  color: var(--text);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 1.2;
}

.rv-state {
  margin: 2px 0 0;
  color: var(--text-3);
  font-size: 12.5px;
}

.rv-state--dirty {
  color: var(--due-soon);
  font-weight: 600;
}

.rv-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.rv-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 38px;
  padding: 0 14px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}

.rv-btn:hover:not(:disabled) {
  border-color: var(--border-strong);
}

.rv-btn:disabled {
  opacity: 0.55;
  cursor: default;
}

.rv-btn--primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-fg);
}

.rv-btn--primary:hover:not(:disabled) {
  border-color: var(--accent);
  filter: brightness(0.95);
}

.rv-card {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-sm);
}

.rv-loading {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* Celular: título numa linha própria, ações embaixo dividindo a largura, e
   alvo de 44 px no toque. */
@media (max-width: 640px) {
  .rv {
    padding: 16px;
  }
  .rv-title {
    font-size: 18px;
  }
  .rv-actions {
    width: 100%;
  }
  .rv-actions .rv-btn {
    flex: 1 1 0;
    min-height: 44px;
  }
  .rv-back {
    min-height: 44px;
  }
  .rv-card {
    padding: 8px;
  }
}

/* Superfície/borda/raio/sombra/scrim vêm do AppDialog; aqui só padding e layout.
   min-height: 0 permite o corpo rolar dentro do max-height da casca. */
.suggestion-pad {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 16px;
  padding: 18px;
}

.suggestion-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.suggestion-icon {
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: color-mix(in srgb, var(--accent) 16%, var(--surface-2));
  color: var(--accent);
}

.suggestion-titles {
  flex: 1;
  min-width: 0;
}

.suggestion-titles h2 {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: var(--text);
}

.suggestion-titles p {
  margin: 2px 0 0;
  font-size: 12.5px;
  color: var(--text-3);
}

.suggestion-close {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-2);
  color: var(--text-3);
  cursor: pointer;
  transition:
    color var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease);
}

.suggestion-close:hover {
  color: var(--text);
  border-color: var(--border-strong);
}

/* Corpo rolável: o AppDialog limita a altura; aqui só o overflow interno. */
.suggestion-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface-2);
  padding: 20px 22px;
}

/* Conteúdo v-html (renderHtml): legível nos dois temas, só tokens. */
.suggestion-content {
  font-size: 14px;
  line-height: 1.65;
  color: var(--text-2);
}

.suggestion-content :deep(h1),
.suggestion-content :deep(h2),
.suggestion-content :deep(h3),
.suggestion-content :deep(h4) {
  color: var(--text);
  letter-spacing: -0.02em;
  line-height: 1.3;
  margin: 1.2em 0 0.45em;
}

.suggestion-content :deep(h1) {
  font-size: 20px;
}

.suggestion-content :deep(h2) {
  font-size: 17px;
}

.suggestion-content :deep(h3),
.suggestion-content :deep(h4) {
  font-size: 15px;
}

.suggestion-content :deep(p) {
  margin: 0 0 0.8em;
}

.suggestion-content :deep(ul),
.suggestion-content :deep(ol) {
  margin: 0 0 0.8em;
  padding-left: 1.4em;
}

.suggestion-content :deep(li) {
  margin: 0.25em 0;
}

.suggestion-content :deep(strong) {
  color: var(--text);
}

.suggestion-content :deep(a) {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.suggestion-content :deep(code) {
  font-family: var(--font-mono);
  font-size: 0.9em;
  background: var(--surface-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 1px 5px;
}

.suggestion-content :deep(pre) {
  background: var(--surface-3);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px 14px;
  overflow-x: auto;
  margin: 0 0 0.8em;
}

.suggestion-content :deep(pre code) {
  background: transparent;
  border: none;
  padding: 0;
}

.suggestion-content :deep(blockquote) {
  margin: 0 0 0.8em;
  padding: 10px 14px;
  background: var(--surface-3);
  border-radius: var(--radius);
  color: var(--text-2);
}

.suggestion-content :deep(hr) {
  border: none;
  border-top: 1px solid var(--border);
  margin: 1.2em 0;
}

.suggestion-content :deep(> :first-child) {
  margin-top: 0;
}

.suggestion-content :deep(> :last-child) {
  margin-bottom: 0;
}

.suggestion-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  flex-shrink: 0;
}

.suggestion-ghost,
.suggestion-apply {
  min-height: 38px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: var(--radius);
  padding: 8px 16px;
  font: inherit;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
}

.suggestion-ghost {
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
}

.suggestion-ghost:hover {
  border-color: var(--border-strong);
}

.suggestion-apply {
  border: 1px solid color-mix(in srgb, var(--accent) 60%, var(--border));
  background: var(--accent);
  color: var(--accent-fg);
}

.suggestion-apply:hover {
  opacity: 0.92;
}
</style>
