<script setup lang="ts">
/**
 * Seção Documentos da tarefa.
 *
 * O caso real que desenhou isto: a atividade pai é um módulo e carrega um
 * `Leia-primeiro.md` marcado como principal; cada filha (`(cms)`, `(app)`)
 * carrega os documentos da própria frente. Por isso a lista é lateral e
 * ordenável, e existe a noção de documento PRINCIPAL, que é o que a filha
 * herda do pai.
 *
 * Subir um `.md` AQUI cria documento: o arquivo é lido no cliente e vai como
 * texto. O mesmo `.md` também pode ficar como anexo — a escolha é oferecida na
 * seção Arquivos (`TaskAttachments`), que pergunta o destino. Nesta seção não
 * há pergunta: quem sobe por aqui já escolheu documento.
 *
 * Variante `specs` (dialog da tarefa, spec board-revisados-sinal-e-dialog,
 * D12): a spec não é para ler na tela, é para levar ao agente. Vem RECOLHIDA,
 * e cada documento é uma linha com Copiar (markdown cru), Baixar (.md) e Ver
 * (abre na leitura). O editor continua a um clique.
 */
import { computed, ref } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import activityService from '@/service/activities/activity-service'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileText,
  Loader2,
  Plus,
  Star,
  Trash2,
  Upload,
} from 'lucide-vue-next'
import MarkdownDocEditor from './MarkdownDocEditor.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { useActivityDocs } from '../composables/useActivityDocs'
import { useToast } from '@/composables/useToast'
import type { ActivityDocMeta } from '../activity-types'

const props = withDefaults(
  defineProps<{
    activityId: string
    docs: ActivityDocMeta[]
    companyId?: string | null
    canEdit?: boolean
    /** `specs`: recolhido, com Copiar/Baixar/Ver por documento (dialog da tarefa). */
    variant?: 'full' | 'specs'
  }>(),
  { canEdit: true, companyId: null, variant: 'full' },
)

/** A lista de documentos vive na atividade: mudou, o pai recarrega. */
const emit = defineEmits<{ changed: [] }>()

const { success: showSuccess, error: showError } = useToast()

const activityIdRef = computed(() => props.activityId)
const companyIdRef = computed(() => props.companyId)
const docsRef = computed(() => props.docs)

const {
  selectedId,
  selected,
  draft,
  saveState,
  savedAt,
  saveError,
  focused,
  isLoadingContent,
  onInput,
  flush,
  retry,
  createDoc,
  patchMeta,
  removeDoc,
  reorder,
} = useActivityDocs(activityIdRef, companyIdRef, docsRef, () => emit('changed'))

defineExpose({ flush })

// ─── Criar ───────────────────────────────────────────────────────────────────

const creating = ref(false)

async function addBlank(): Promise<void> {
  creating.value = true
  try {
    await createDoc({ title: 'Novo documento', content: '' })
    // Nas Specs recolhidas, o documento novo e vazio abre no editor: é para
    // escrever nele agora.
    if (isSpecs.value && collapsed.value) {
      openMode.value = null
      collapsed.value = false
    }
  } finally {
    creating.value = false
  }
}

const uploadInput = ref<HTMLInputElement | null>(null)

async function onUpload(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!files.length) return

  // O seletor filtra .md, mas "Todos os arquivos" deixa escolher qualquer um:
  // uma imagem lida como texto ia para a API como documento e voltava 500.
  // Aqui a recusa vem antes, dizendo onde o arquivo deveria ir.
  const notMarkdown = files.filter((file) => !MARKDOWN_FILE.test(file.name))
  if (notMarkdown.length) {
    showError(
      `${notMarkdown.map((f) => `"${f.name}"`).join(', ')} não é markdown. Para guardar como arquivo, use a área de Arquivos.`,
    )
  }
  const markdown = files.filter((file) => MARKDOWN_FILE.test(file.name))
  if (!markdown.length) return

  creating.value = true
  try {
    for (const file of markdown) {
      // Sequencial: cada criação renumera `position` no servidor, e em paralelo
      // dois documentos disputariam a mesma posição. O `createDoc` já mostra o
      // erro da API; aqui só sobra o de leitura do arquivo.
      const content = await file.text()
      await createDoc({
        title: titleFromFilename(file.name),
        filename: file.name,
        content,
      })
    }
  } catch {
    showError('Não foi possível ler o arquivo')
  } finally {
    creating.value = false
  }
}

/** O que "Subir .md" aceita: markdown e texto puro. */
const MARKDOWN_FILE = /\.(md|markdown|txt)$/i

/** `leia-primeiro.md` vira "Leia primeiro": o título é para ler, não para o disco. */
function titleFromFilename(filename: string): string {
  const base = filename.replace(/\.(md|markdown)$/i, '').replace(/[-_]+/g, ' ').trim()
  if (!base) return 'Documento'
  return base.charAt(0).toUpperCase() + base.slice(1)
}

/** Posição da aba aberta: as ações da barra agem sobre ela. */
/**
 * Acima deste número, a faixa de abas vira lista lateral.
 *
 * Seis é onde a faixa começa a quebrar em várias linhas na largura real do
 * painel, comendo a altura do editor — que é o que a pessoa veio usar.
 */
const MAX_ABAS = 6

const listaLateral = computed(() => props.docs.length > MAX_ABAS)

const selectedIndex = computed(() =>
  props.docs.findIndex((doc) => doc.id === selectedId.value),
)

// ─── Minimizar ───────────────────────────────────────────────────────────────
//
// Um documento de spec ocupa a tela inteira, e quem quer chegar nas subtarefas
// paga o preço em rolagem. Recolher é preferência de quem trabalha, não estado
// da tarefa: fica no `localStorage`, igual ao modo do editor.

const COLLAPSE_KEY = 'tasks.docs.collapsed'
const isSpecs = computed(() => props.variant === 'specs')
// Specs nascem recolhidas SEMPRE (não é preferência guardada): o que se faz com
// elas é copiar e baixar, e o editor aberto empurraria comentários para baixo.
const collapsed = ref(isSpecs.value ? true : localStorage.getItem(COLLAPSE_KEY) === '1')
/** Modo com que o editor abre: o "Ver" das Specs abre na leitura. */
const openMode = ref<'preview' | null>(null)

async function toggleCollapse(): Promise<void> {
  // Recolher desmonta o editor: descarrega o autosave pendente antes, senão o
  // que foi digitado nos últimos segundos morre com o componente (e o Copiar
  // da linha leria o texto sem a última edição).
  if (!collapsed.value) await flush()
  collapsed.value = !collapsed.value
  if (!collapsed.value) openMode.value = null
  if (!isSpecs.value) localStorage.setItem(COLLAPSE_KEY, collapsed.value ? '1' : '0')
}

// ─── Specs: ações por documento, sem abrir o editor ──────────────────────────

const queryClient = useQueryClient()
const copiedId = ref<string | null>(null)
const busyId = ref<string | null>(null)

/** Markdown cru do documento: o rascunho, se é o aberto; senão, do cache/servidor. */
async function contentOf(doc: ActivityDocMeta): Promise<string> {
  if (doc.id === selectedId.value && !collapsed.value) return draft.value
  // `staleTime: 0`: o que se copia para o agente é o que está no servidor
  // agora, não o que estava no cache há meio minuto.
  const full = await queryClient.fetchQuery({
    queryKey: ['activity-doc', doc.id],
    queryFn: () => activityService.getDoc(doc.id, props.companyId ?? undefined),
    staleTime: 0,
  })
  return full.content
}

/**
 * Copia um texto que ainda vai chegar da rede. Safari e Firefox recusam o
 * `writeText` depois de um `await` (o gesto do clique "expira"): o
 * `ClipboardItem` com uma Promise segura o gesto até o texto chegar.
 */
async function copyAsync(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })),
        }),
      ])
      return
    } catch {
      // Navegador sem ClipboardItem com Promise: cai no writeText.
    }
  }
  await navigator.clipboard.writeText(await text)
}

async function copyDoc(doc: ActivityDocMeta): Promise<void> {
  busyId.value = doc.id
  try {
    await copyAsync(contentOf(doc))
    copiedId.value = doc.id
    window.setTimeout(() => {
      if (copiedId.value === doc.id) copiedId.value = null
    }, 1600)
  } catch {
    showError('Não foi possível copiar o documento')
  } finally {
    busyId.value = null
  }
}

async function downloadDoc(doc: ActivityDocMeta): Promise<void> {
  busyId.value = doc.id
  try {
    saveAs(doc.filename, await contentOf(doc))
    showSuccess(`${doc.filename} baixado`)
  } catch {
    showError('Não foi possível baixar o documento')
  } finally {
    busyId.value = null
  }
}

function viewDoc(doc: ActivityDocMeta): void {
  selectedId.value = doc.id
  openMode.value = 'preview'
  collapsed.value = false
}

/** Gera o arquivo no cliente: o documento vive no banco, não no Storage. */
function saveAs(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

/** O principal primeiro: é o que as subtarefas herdam e o que se leva ao agente. */
const specRows = computed(() =>
  [...props.docs].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.position - b.position),
)

/** Resumo de uma linha no lugar do editor: qual documento ficaria aberto. */
const collapsedSummary = computed(() => {
  const principal = props.docs.find((doc) => doc.isPrimary) ?? props.docs[0]
  if (!principal) return ''
  const resto = props.docs.length - 1
  if (!resto) return principal.title
  return `${principal.title} e mais ${resto}`
})

// ─── Renomear ────────────────────────────────────────────────────────────────

const renamingId = ref<string | null>(null)
const renameValue = ref('')

function startRename(doc: ActivityDocMeta): void {
  renamingId.value = doc.id
  renameValue.value = doc.title
}

async function commitRename(doc: ActivityDocMeta): Promise<void> {
  const title = renameValue.value.trim()
  renamingId.value = null
  if (!title || title === doc.title) return
  await patchMeta(doc.id, { title })
}

// ─── Ordem e principal ───────────────────────────────────────────────────────

function move(index: number, delta: number): void {
  const ids = props.docs.map((d) => d.id)
  const target = index + delta
  if (target < 0 || target >= ids.length) return
  const moved = ids[index]
  const other = ids[target]
  if (!moved || !other) return
  ids[index] = other
  ids[target] = moved
  void reorder(ids)
}

async function makePrimary(doc: ActivityDocMeta): Promise<void> {
  if (doc.isPrimary) return
  await patchMeta(doc.id, { isPrimary: true })
}

// ─── Copiar e baixar ─────────────────────────────────────────────────────────

const copied = ref(false)

async function copyRaw(): Promise<void> {
  try {
    // Markdown CRU, não o HTML renderizado: é este texto que vai para o agente.
    await navigator.clipboard.writeText(draft.value)
    copied.value = true
    window.setTimeout(() => {
      copied.value = false
    }, 1600)
  } catch {
    showError('O navegador bloqueou o acesso à área de transferência')
  }
}

function download(): void {
  const doc = selected.value
  if (!doc) return
  saveAs(doc.filename, draft.value)
  showSuccess(`${doc.filename} baixado`)
}

// ─── Excluir ─────────────────────────────────────────────────────────────────

const pendingDelete = ref<ActivityDocMeta | null>(null)
const deleting = ref(false)

async function confirmDelete(): Promise<void> {
  const target = pendingDelete.value
  if (!target) return
  deleting.value = true
  try {
    await removeDoc(target.id)
    pendingDelete.value = null
  } finally {
    deleting.value = false
  }
}

function onDeleteDialog(open: boolean): void {
  if (!open) pendingDelete.value = null
}
</script>

<template>
  <section class="docs" :class="{ 'docs--specs': isSpecs }">
    <header class="docs__head">
      <button
        type="button"
        class="docs__title"
        :aria-expanded="!collapsed"
        :title="collapsed ? 'Abrir o editor' : 'Recolher o editor'"
        @click="toggleCollapse"
      >
        <ChevronDown :size="13" class="docs__chev" :class="{ 'docs__chev--up': collapsed }" />
        <FileText :size="12" />
        {{ isSpecs ? 'Specs' : 'Documentos' }}
        <span v-if="docs.length" class="docs__count">{{ docs.length }}</span>
        <span v-if="collapsed && collapsedSummary && !isSpecs" class="docs__summary">
          {{ collapsedSummary }}
        </span>
      </button>

      <div v-if="canEdit && (!collapsed || isSpecs)" class="docs__head-actions">
        <button
          type="button"
          class="docs__ghost press"
          :disabled="creating"
          @click="uploadInput?.click()"
        >
          <Loader2 v-if="creating" :size="13" class="spin" />
          <Upload v-else :size="13" />
          Subir .md
        </button>
        <input
          ref="uploadInput"
          type="file"
          accept=".md,.markdown,text/markdown"
          multiple
          class="docs__file"
          @change="onUpload"
        />
        <button
          type="button"
          class="docs__ghost press"
          :disabled="creating"
          @click="addBlank"
        >
          <Plus :size="13" />
          Novo
        </button>
      </div>
    </header>

    <!-- Specs recolhidas: uma linha por documento, com o que se faz com spec. -->
    <ul v-if="isSpecs && collapsed && docs.length" class="specs" aria-label="Specs da tarefa">
      <li v-for="doc in specRows" :key="doc.id" class="specs__row">
        <span class="specs__name" :title="doc.filename">
          <Star v-if="doc.isPrimary" :size="13" class="specs__star" aria-label="Principal" />
          <FileText v-else :size="13" class="specs__icon" aria-hidden="true" />
          <span class="specs__title">{{ doc.title }}</span>
          <span class="specs__file">{{ doc.filename }}</span>
        </span>
        <span class="specs__actions">
          <button
            type="button"
            class="specs__btn"
            :disabled="busyId === doc.id"
            :aria-label="`Copiar o markdown de ${doc.title}`"
            @click="copyDoc(doc)"
          >
            <Check v-if="copiedId === doc.id" :size="14" />
            <Copy v-else :size="14" />
            <span>{{ copiedId === doc.id ? 'Copiado' : 'Copiar' }}</span>
          </button>
          <button
            type="button"
            class="specs__btn"
            :disabled="busyId === doc.id"
            :aria-label="`Baixar ${doc.filename}`"
            @click="downloadDoc(doc)"
          >
            <Download :size="14" />
            <span>Baixar</span>
          </button>
          <button
            type="button"
            class="specs__btn"
            :aria-label="`Ver ${doc.title}`"
            @click="viewDoc(doc)"
          >
            <Eye :size="14" />
            <span>Ver</span>
          </button>
        </span>
      </li>
    </ul>

    <p v-else-if="isSpecs && collapsed" class="specs__empty">
      Nenhuma spec ainda. Suba o .md da tarefa ou crie um documento: ele fica aqui para copiar e baixar.
    </p>

    <div v-if="!docs.length && !collapsed" class="docs__empty">
      <FileText :size="18" />
      <p class="docs__empty-title">Nenhum documento ainda</p>
      <p class="docs__empty-hint">
        Guarde aqui a spec em markdown. O conteúdo pode ser copiado cru para
        levar ao agente.
      </p>
    </div>

    <!--
      DOIS layouts, e a escolha é pelo número de documentos.

      Abas (poucos): o documento aberto fica ligado ao conteúdo abaixo, como num
      editor de código, e nenhuma coluna é gasta com dois ou três nomes.

      Lista lateral (muitos): acima de meia dúzia, a faixa de abas passava a
      ocupar várias linhas e roubava a altura do editor. Em coluna, o nome fica
      inteiro, a ordem é óbvia e chegar no décimo documento é um clique.
    -->
    <div
      v-else-if="!collapsed"
      class="docs__layout"
      :class="{ 'docs__layout--aside': listaLateral }"
    >
      <div class="docs__tabbar">
        <div class="docs__tabs" role="tablist" aria-label="Documentos da tarefa">
          <button
            v-for="doc in docs"
            :key="doc.id"
            type="button"
            role="tab"
            class="docs__tab"
            :class="{ 'docs__tab--on': doc.id === selectedId }"
            :aria-selected="doc.id === selectedId"
            :title="`${doc.filename}${doc.isPrimary ? ' · principal' : ''}`"
            @click="selectedId = doc.id"
            @dblclick="canEdit && startRename(doc)"
          >
            <Star v-if="doc.isPrimary" :size="11" class="docs__tab-star" />
            <FileText v-else :size="11" class="docs__tab-icon" />
            <input
              v-if="renamingId === doc.id"
              v-model="renameValue"
              class="docs__rename"
              @click.stop
              @keydown.enter.prevent="commitRename(doc)"
              @keydown.esc.prevent="renamingId = null"
              @blur="commitRename(doc)"
            />
            <span v-else class="docs__tab-name">{{ doc.title }}</span>
          </button>
        </div>

        <!-- Ações do documento ABERTO. Antes viviam escondidas no hover de cada
             linha da lista, o que não se descobre sem passar o mouse por cima. -->
        <div class="docs__tab-actions">
          <button
            v-if="canEdit"
            type="button"
            class="docs__mini"
            :disabled="selectedIndex <= 0"
            aria-label="Mover documento para a esquerda"
            title="Mover para a esquerda"
            @click="move(selectedIndex, -1)"
          >
            <ChevronLeft :size="14" />
          </button>
          <button
            v-if="canEdit"
            type="button"
            class="docs__mini"
            :disabled="selectedIndex < 0 || selectedIndex === docs.length - 1"
            aria-label="Mover documento para a direita"
            title="Mover para a direita"
            @click="move(selectedIndex, 1)"
          >
            <ChevronRight :size="14" />
          </button>
          <button
            v-if="canEdit && selected"
            type="button"
            class="docs__mini"
            :class="{ 'docs__mini--on': selected.isPrimary }"
            :disabled="selected.isPrimary"
            :aria-label="selected.isPrimary ? 'Já é o principal' : 'Marcar como principal'"
            :title="
              selected.isPrimary
                ? 'Principal: é o que as subtarefas herdam'
                : 'Marcar como principal'
            "
            @click="makePrimary(selected)"
          >
            <Star :size="14" />
          </button>

          <span class="docs__sep" aria-hidden="true" />

          <button type="button" class="docs__ghost press" @click="copyRaw">
            <Check v-if="copied" :size="13" />
            <Copy v-else :size="13" />
            <span class="docs__ghost-label">{{ copied ? 'Copiado' : 'Copiar markdown' }}</span>
          </button>
          <button type="button" class="docs__ghost press" title="Baixar .md" @click="download">
            <Download :size="13" />
            <span class="docs__ghost-label">Baixar</span>
          </button>
          <button
            v-if="canEdit && selected"
            type="button"
            class="docs__mini docs__mini--kill"
            aria-label="Remover documento"
            title="Remover documento"
            @click="pendingDelete = selected"
          >
            <Trash2 :size="14" />
          </button>
        </div>
      </div>

      <div class="docs__pane">
        <div v-if="isLoadingContent" class="docs__loading">
          <Loader2 :size="15" class="spin" />
          <span>Carregando documento...</span>
        </div>

        <MarkdownDocEditor
          v-else
          :key="openMode ?? 'default'"
          :initial-mode="openMode"
          :model-value="draft"
          :state="saveState"
          :saved-at="savedAt"
          :error-message="saveError"
          :readonly="!canEdit"
          @update:model-value="onInput"
          @focus="focused = true"
          @blur="
            () => {
              focused = false
              flush()
            }
          "
          @retry="retry"
        />
      </div>
    </div>

    <ConfirmDialog
      v-if="pendingDelete"
      :model-value="true"
      danger
      title="Remover documento"
      :message="`O documento ${pendingDelete.title} será apagado. Isso não pode ser desfeito.`"
      confirm-label="Remover"
      :loading="deleting"
      @confirm="confirmDelete"
      @update:model-value="onDeleteDialog"
    />
  </section>
</template>

<style scoped>
/* A seção é dona do próprio respiro: o `.panel` que a hospeda não tem padding
   (é ele quem dá a borda e o raio), então cabeçalho e estados vazios pagam o
   seu, e só a faixa de abas + editor vai de ponta a ponta, de propósito. */
.docs {
  display: flex;
  flex-direction: column;
  min-width: 0;
  /* Quem decide se os rótulos das ações cabem é a largura DESTA seção (ela vive
     na página cheia e no painel lateral do board), não a da janela. */
  container-type: inline-size;
}

.docs__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
}

/* O título é o botão de minimizar: alvo grande, sem inventar um ícone extra
   competindo com as ações de criação à direita. */
.docs__title {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  margin: 0 -6px;
  padding: 4px 6px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  font-family: inherit;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
}

.docs__title:hover {
  color: var(--text-2);
  background: var(--surface-2);
}

.docs__title:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.docs__chev {
  color: var(--text-4);
  flex: none;
  transition: transform var(--motion-fast) var(--motion-ease);
}

.docs__chev--up {
  transform: rotate(-90deg);
}

/* Qual documento está lá dentro, sem precisar expandir para descobrir. */
.docs__summary {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-4);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0;
  text-transform: none;
}

.docs__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--surface-3);
  color: var(--text-2);
  font-size: 10px;
  letter-spacing: 0;
}

.docs__head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.docs__ghost {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.docs__ghost:hover:not(:disabled) {
  color: var(--text);
  border-color: var(--border-strong);
}

.docs__ghost:disabled {
  opacity: 0.55;
  cursor: progress;
}

.docs__ghost:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.docs__file {
  display: none;
}

.docs__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin: 0 14px 14px;
  padding: 22px 16px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
  color: var(--text-3);
  text-align: center;
}

.docs__empty-title {
  margin: 4px 0 0;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
}

.docs__empty-hint {
  margin: 0;
  font-size: 11.5px;
  color: var(--text-4);
  max-width: 42ch;
}

/* ─── Faixa de abas ──────────────────────────────────────────────────────── */

.docs__tabbar {
  display: flex;
  align-items: stretch;
  gap: 8px;
  padding-left: 8px;
  background: var(--surface-2);
  border-top: 1px solid var(--border);
  border-bottom: 1px solid var(--border);
  min-width: 0;
}

/*
 * As abas QUEBRAM LINHA em vez de rolar para o lado.
 *
 * Antes eram uma faixa com `overflow-x: auto` e barra de rolagem escondida: com
 * poucos documentos parecia elegante, com muitos era uma armadilha. Não dava
 * para saber que existiam outros, não havia barra para arrastar, e as setas ao
 * lado (que MOVEM o documento, não navegam) davam a impressão de ser a
 * navegação que faltava.
 *
 * Quebrar linha resolve o essencial: todos ficam visíveis e alcançáveis. Acima
 * de três linhas a lista rola na vertical, com barra de verdade.
 */
.docs__tabs {
  display: flex;
  align-items: stretch;
  align-content: flex-start;
  flex-wrap: wrap;
  min-width: 0;
  /* Até duas linhas de abas; acima disso o layout já virou lista lateral. */
  max-height: 76px;
  overflow-y: auto;
}

/* ─── Layout com lista lateral (muitos documentos) ────────────────────────── */

.docs__layout--aside {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr);
  align-items: stretch;
}

/* A faixa de abas vira coluna: nome inteiro, ordem óbvia, um clique por item. */
.docs__layout--aside .docs__tabbar {
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  padding: 8px;
  border-bottom: none;
  border-right: 1px solid var(--border);
}

.docs__layout--aside .docs__tabs {
  flex-direction: column;
  flex-wrap: nowrap;
  /* Acompanha a altura do editor ao lado, rolando por dentro quando passa. */
  max-height: 420px;
  gap: 2px;
}

.docs__layout--aside .docs__tab {
  max-width: none;
  border-radius: var(--radius-sm);
  border-bottom: none;
  margin-bottom: 0;
}

.docs__layout--aside .docs__tab--on {
  background: var(--surface-2);
  color: var(--text);
}

/* As ações do documento aberto vão para o rodapé da coluna. */
.docs__layout--aside .docs__tab-actions {
  padding: 6px 0 0;
  border-top: 1px solid var(--border);
  flex-wrap: wrap;
}

@media (max-width: 900px) {
  /* Sem largura para duas colunas, volta a ser uma pilha. */
  .docs__layout--aside {
    grid-template-columns: minmax(0, 1fr);
  }

  .docs__layout--aside .docs__tabbar {
    border-right: none;
    border-bottom: 1px solid var(--border);
  }

  .docs__layout--aside .docs__tabs {
    max-height: 132px;
  }
}

.docs__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 240px;
  padding: 9px 12px;
  border: none;
  /* A aba ativa engole a linha de baixo da faixa e encosta no conteúdo: é isso
     que faz o par aba/documento ler como uma coisa só. */
  border-bottom: 1px solid transparent;
  margin-bottom: -1px;
  background: transparent;
  color: var(--text-3);
  font-family: inherit;
  font-size: 12.5px;
  cursor: pointer;
  white-space: nowrap;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.docs__tab + .docs__tab {
  box-shadow: inset 1px 0 0 var(--border);
}

.docs__tab:hover {
  color: var(--text-2);
  background: color-mix(in srgb, var(--surface) 55%, transparent);
}

/* Dois nomes de classe de propósito: precisa ganhar do separador
   (`.docs__tab + .docs__tab`), que também é `box-shadow` e tem a mesma força. */
.docs__tab.docs__tab--on {
  background: var(--surface);
  border-bottom-color: var(--surface);
  color: var(--text);
  font-weight: 600;
  /* Fio de acento no topo: a marca de "este é o aberto" que sobrevive sem cor
     de fundo forte, do mesmo jeito que um editor de código faz. */
  box-shadow: inset 0 2px 0 var(--accent);
}

.docs__tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.docs__tab-star {
  color: var(--accent);
  flex: none;
}

.docs__tab-icon {
  color: var(--text-4);
  flex: none;
}

.docs__tab-name {
  overflow: hidden;
  text-overflow: ellipsis;
}

.docs__rename {
  width: 14ch;
  min-width: 8ch;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 12.5px;
}

.docs__tab-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  padding: 0 8px 0 4px;
  flex: none;
}

.docs__sep {
  width: 1px;
  height: 18px;
  margin: 0 2px;
  background: var(--border);
}

.docs__mini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-4);
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.docs__mini:hover:not(:disabled) {
  color: var(--text);
  background: var(--surface-3);
}

.docs__mini:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.docs__mini--on {
  color: var(--accent);
  opacity: 1;
}

.docs__mini--kill:hover:not(:disabled) {
  color: var(--err);
  background: color-mix(in srgb, var(--err) 10%, transparent);
}

.docs__mini:disabled {
  opacity: 0.3;
  cursor: default;
}

.docs__pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

/* O editor preenche o cartão de ponta a ponta: dentro de um painel com raio e
   `overflow: hidden`, borda e raio próprios virariam moldura dupla. */
.docs__pane :deep(.mde) {
  border: none;
  border-radius: 0;
}

.docs__loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 26px;
  color: var(--text-3);
  font-size: 12px;
}

.spin {
  animation: docs-spin 0.9s linear infinite;
}

@keyframes docs-spin {
  to {
    transform: rotate(360deg);
  }
}

/* Painel estreito (o lateral do board, por exemplo): os rótulos saem e ficam
   só os ícones, para as abas não perderem espaço para a barra de ações. */
@container (max-width: 560px) {
  .docs__ghost-label {
    display: none;
  }
  .docs__ghost {
    padding: 4px 7px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .spin,
  .docs__tab,
  .docs__mini,
  .docs__chev {
    animation: none;
    transition: none;
  }
}
/* ── Variante Specs (dialog da tarefa, D12) ──────────────────────────────── */
/* Cabeçalho como os outros blocos do dialog: frase, 13/600, sem eyebrow. */
.docs--specs .docs__head {
  padding: 0;
  min-height: 32px;
}

.docs--specs .docs__title {
  margin: 0 -6px;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0;
  text-transform: none;
}

.docs--specs .docs__ghost {
  min-height: 32px;
  padding: 0 10px;
  background: transparent;
  font-size: 12px;
}

.docs--specs .docs__layout,
.docs--specs .docs__empty {
  margin-top: 8px;
}

.specs {
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.specs__row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 4px 6px 4px 12px;
  border-bottom: 1px solid var(--border);
}

.specs__row:last-child {
  border-bottom: 0;
}

.specs__name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.specs__star {
  flex: none;
  color: var(--due-soon);
}

.specs__icon {
  flex: none;
  color: var(--text-3);
}

.specs__title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.specs__file {
  font-family: var(--font-mono);
  font-size: 12px;
  color: var(--text-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.specs__actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}

.specs__btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 36px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
}

.specs__btn:hover:not(:disabled) {
  background: var(--surface-2);
  color: var(--text);
}

.specs__btn:disabled {
  cursor: progress;
  opacity: 0.6;
}

.specs__btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.specs__empty {
  margin: 8px 0 0;
  padding: 12px;
  border: 1px dashed var(--border);
  border-radius: var(--radius-sm);
  font-size: 12px;
  line-height: 18px;
  color: var(--text-3);
}

/* Estreito: o nome do arquivo sai e os botões ficam só com o ícone. */
@container (max-width: 520px) {
  .specs__file {
    display: none;
  }
  .specs__btn span {
    display: none;
  }
  .specs__btn {
    min-width: 36px;
    justify-content: center;
    padding: 0;
  }
}
</style>
