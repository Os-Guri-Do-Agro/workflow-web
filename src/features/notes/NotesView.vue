<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { refDebounced } from '@vueuse/core'
import { storeToRefs } from 'pinia'
import { useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  FilePlus2,
  FileStack,
  FileText,
  FileUp,
  LayoutGrid,
  List,
  Loader2,
  NotebookPen,
  Plus,
  RefreshCcw,
  Rocket,
  RotateCcw,
  Search,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from 'lucide-vue-next'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { useUiPreferences } from '@/composables/useUiPreferences'
import { useUiStore } from '@/stores/uiStores'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import notesService from '@/service/notes/notes-service'
import { describeLoadError } from '@/lib/load-error'
import { safeStorage } from '@/utils/safe-storage'
import { relativeTime } from '@/utils/relative-time'
import { hasFiles, swallowStrayDrop } from '@/features/marketing/uploads/file-sources'
import NoteCard from './components/NoteCard.vue'
import NoteFolderTree from './components/NoteFolderTree.vue'
import NoteFolderDialog from './components/NoteFolderDialog.vue'
import NoteQuickSwitcher from './components/NoteQuickSwitcher.vue'
import {
  buildFolderTree,
  noteKeys,
  useNoteFolders,
  useNoteMutations,
  useNotesList,
  useNoteTrash,
  useNoteTrashActions,
} from './composables/useNotes'
import { RECENT_NOTES_KEY, parseRecents, pushRecent, searchTerms } from './note-search'
import { NOTE_TEMPLATES, type NoteTemplate, type NoteTemplateId } from './templates'
import { checkImport, readImportFile, type ImportKind } from './note-import'
import type { NoteFolderNode, NoteListItem } from './types'
import type { NoteTrashItem } from './organize-types'

const router = useRouter()
const route = useRoute()
const queryClient = useQueryClient()
const { density } = useUiPreferences()
const { notesViewMode: viewMode } = storeToRefs(useUiStore())
const { success, error: showError, warning } = useToast()

const search = ref('')
/** 300ms: digitar 20 caracteres deixa de disparar 20 requests. */
const debouncedSearch = refDebounced(search, 300)
/** Termos da busca (sem acento), para destacar no card. */
const terms = computed(() => searchTerms(debouncedSearch.value))
const selectedFolder = ref<string | null>(null)
const selectedTag = ref<string | null>(null)
const expanded = ref(new Set<string>())

/** "Ir para nota" (Ctrl+P): o atalho mora no componente. */
const switcher = ref<InstanceType<typeof NoteQuickSwitcher> | null>(null)
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
const switcherKey = isMac ? '⌘P' : 'Ctrl P'

const filters = computed(() => ({
  ...(selectedFolder.value ? { folderId: selectedFolder.value } : {}),
  ...(debouncedSearch.value.trim() ? { search: debouncedSearch.value.trim() } : {}),
  ...(selectedTag.value ? { tag: selectedTag.value } : {}),
}))

const { data: notes, isPending, isError, error, refetch, isFetching } = useNotesList(filters)
/** Erro honesto (spec central/15, D7): sem conexão, sem acesso ou erro do servidor. */
const listError = computed(() => (isError.value ? describeLoadError(error.value) : null))
const { data: folders, isError: foldersError } = useNoteFolders()
const { togglePin, moveToFolder, createFolder, updateFolder, removeFolder } = useNoteMutations()

const tree = computed<NoteFolderNode[]>(() => buildFolderTree(folders.value ?? []))
const pinned = computed(() => (notes.value ?? []).filter((note) => note.isPinned))
const rest = computed(() => (notes.value ?? []).filter((note) => !note.isPinned))
const totalNotes = computed(() => notes.value?.length ?? 0)
const hasFilters = computed(() => !!search.value.trim() || !!selectedTag.value || !!selectedFolder.value)

const folderDialog = ref(false)
const editingFolder = ref<NoteFolderNode | null>(null)
/** Pasta-pai ao criar uma subpasta (null = pasta raiz). */
const parentFolder = ref<NoteFolderNode | null>(null)
const deletingFolder = ref<NoteFolderNode | null>(null)

function openNote(id: string) {
  // Conta como "recente" no Ctrl+P.
  const recents = pushRecent(parseRecents(safeStorage.getItem(RECENT_NOTES_KEY)), id)
  safeStorage.setItem(RECENT_NOTES_KEY, JSON.stringify(recents))
  router.push(`/notes/${id}`)
}

function selectFolder(id: string | null) {
  selectedFolder.value = selectedFolder.value === id ? null : id
  leaveTrash()
  // No celular a árvore fecha depois da escolha: o que a pessoa quer ver é a lista.
  foldersOpen.value = false
}

function showAllNotes() {
  selectedFolder.value = null
  leaveTrash()
  foldersOpen.value = false
}

// ── Lixeira (spec notas-v2, item 13) ─────────────────────────────────────────
// A visão vai na URL (`?vista=lixeira`), por `replace`: link direto funciona e
// o voltar do navegador não vira um passeio entre visões.

const DAY_MS = 24 * 60 * 60 * 1000
const inTrash = computed(() => route.query.vista === 'lixeira')
const { data: trashData, isPending: trashPending, isError: trashError, refetch: refetchTrash } = useNoteTrash()
const trashItems = computed<NoteTrashItem[]>(() => trashData.value ?? [])
const trashActions = useNoteTrashActions()
/** Confirmação do "Apagar de vez" (uma nota ou a lixeira inteira). */
const purgeTarget = ref<NoteTrashItem[] | null>(null)
const purging = ref(false)
const trashDrop = ref(false)

function showTrash() {
  foldersOpen.value = false
  if (!inTrash.value) void router.replace({ query: { ...route.query, vista: 'lixeira' } })
}

function leaveTrash() {
  if (!inTrash.value) return
  const query = { ...route.query }
  delete query.vista
  void router.replace({ query })
}

function trashNote(note: Pick<NoteListItem, 'id' | 'title'>) {
  void trashActions.trash(note)
}

/** Só nota arrastada do card vale aqui; arquivo segue para o importar da tela. */
function onTrashDragOver(event: DragEvent) {
  if (hasFiles(event.dataTransfer)) return
  event.preventDefault()
  trashDrop.value = true
}

/** Nota arrastada para a "Lixeira" da barra. */
function onTrashDrop(event: DragEvent) {
  trashDrop.value = false
  if (hasFiles(event.dataTransfer)) return
  event.preventDefault()
  const id = event.dataTransfer?.getData('text/note-id')
  if (!id) return
  const note = (notes.value ?? []).find((n) => n.id === id)
  if (note && note.accessLevel && note.accessLevel !== 'OWNER') {
    showError('Só quem criou a nota pode mandar para a lixeira')
    return
  }
  trashNote({ id, title: note?.title ?? '' })
}

function daysLeftLabel(purgeAt: string): string {
  const days = Math.ceil((Date.parse(purgeAt) - Date.now()) / DAY_MS)
  if (days <= 0) return 'some hoje'
  if (days === 1) return 'some amanhã'
  return `some em ${days} dias`
}

const purgeMessage = computed(() => {
  const list = purgeTarget.value ?? []
  if (list.length === 1) {
    return `"${list[0]?.title || 'Sem título'}" e o histórico dela serão apagados de vez. Não dá para desfazer.`
  }
  return `As ${list.length} notas da lixeira e o histórico delas serão apagados de vez. Não dá para desfazer.`
})

async function confirmPurge() {
  const list = purgeTarget.value
  if (!list?.length) return
  purging.value = true
  try {
    await trashActions.purge(list)
  } finally {
    purging.value = false
    purgeTarget.value = null
  }
}

// ── Nova nota a partir de modelo (spec notas-v2, item 17) ────────────────────

const TEMPLATE_ICON: Record<NoteTemplateId, LucideIcon> = {
  meeting: CalendarClock,
  'one-on-one': Users,
  spec: ClipboardCheck,
  retro: RefreshCcw,
  deploy: Rocket,
  journal: NotebookPen,
}
const creatingFrom = ref<NoteTemplateId | null>(null)

/** Cria a nota já com o modelo (na pasta aberta) e abre no editor. */
async function createFromTemplate(template: NoteTemplate) {
  if (creatingFrom.value) return
  creatingFrom.value = template.id
  try {
    const { title, content } = template.build(new Date())
    const note = await notesService.createNote({
      title,
      content,
      ...(selectedFolder.value ? { folderId: selectedFolder.value } : {}),
    })
    void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
    void queryClient.invalidateQueries({ queryKey: noteKeys.folders })
    openNote(note.id)
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível criar a nota'))
  } finally {
    creatingFrom.value = null
  }
}

// ── Importar .md e .docx (spec notas-v2, item 18) ────────────────────────────

const fileInput = ref<HTMLInputElement | null>(null)
const dropping = ref(false)
const importing = ref(0)
let dragDepth = 0

function onDragEnter(event: DragEvent) {
  if (!hasFiles(event.dataTransfer)) return
  event.preventDefault()
  dragDepth++
  dropping.value = true
}

function onDragOver(event: DragEvent) {
  if (!hasFiles(event.dataTransfer)) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onDragLeave(event: DragEvent) {
  if (!hasFiles(event.dataTransfer)) return
  dragDepth = Math.max(0, dragDepth - 1)
  if (!dragDepth) dropping.value = false
}

function onDrop(event: DragEvent) {
  if (!hasFiles(event.dataTransfer)) return
  event.preventDefault()
  dragDepth = 0
  dropping.value = false
  void importFiles(Array.from(event.dataTransfer?.files ?? []))
}

function onPickFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  void importFiles(files)
}

/** Converte e cria uma nota por arquivo; avisa o que não serviu. */
async function importFiles(files: File[]) {
  if (!files.length) return
  const accepted: { file: File; kind: ImportKind }[] = []
  const refused: string[] = []
  for (const file of files) {
    const check = checkImport(file)
    if (check.error || !check.kind) refused.push(check.error ?? `"${file.name}" não dá para importar.`)
    else accepted.push({ file, kind: check.kind })
  }
  if (refused.length) {
    showError(refused.length === 1 ? (refused[0] ?? '') : `${refused.length} arquivos não deram para importar. ${refused[0] ?? ''}`)
  }
  if (!accepted.length) return

  importing.value = accepted.length
  const created: { id: string; title: string }[] = []
  let droppedImages = 0
  for (const { file, kind } of accepted) {
    try {
      const imported = await readImportFile(file, kind)
      const note = await notesService.createNote({
        title: imported.title,
        content: imported.content,
        ...(selectedFolder.value ? { folderId: selectedFolder.value } : {}),
      })
      created.push({ id: note.id, title: note.title })
      droppedImages += imported.droppedImages
    } catch (err) {
      const reason = getApiErrorMessage(err, '')
      showError(
        reason
          ? `Não deu para importar "${file.name}". ${reason}`
          : `Não deu para ler "${file.name}". O arquivo pode estar corrompido.`,
      )
    } finally {
      importing.value = Math.max(0, importing.value - 1)
    }
  }
  void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
  void queryClient.invalidateQueries({ queryKey: noteKeys.folders })
  leaveTrash()

  const first = created[0]
  if (created.length === 1 && first) {
    toast.success('Nota importada', {
      description: first.title,
      action: { label: 'Abrir', onClick: () => openNote(first.id) },
    })
  } else if (created.length > 1) {
    success(`${created.length} notas importadas`)
  }
  if (droppedImages) {
    warning(
      droppedImages === 1
        ? 'A imagem do Word não veio. Arraste a imagem para dentro da nota.'
        : `As ${droppedImages} imagens do Word não vieram. Arraste as imagens para dentro da nota.`,
    )
  }
}

// Arquivo solto fora da lista não abre o arquivo no navegador (sairia da tela).
const swallow = (event: DragEvent) => swallowStrayDrop(event)
onMounted(() => {
  document.addEventListener('dragover', swallow)
  document.addEventListener('drop', swallow)
})
onBeforeUnmount(() => {
  document.removeEventListener('dragover', swallow)
  document.removeEventListener('drop', swallow)
})

/**
 * Celular (spec v2-mobile-e-home, N1): a árvore de pastas ocupava um bloco
 * inteiro antes da primeira nota. Lá ela vira um botão "Pastas" com a pasta
 * atual no rótulo; no desktop nada muda (o botão nem aparece).
 */
const foldersOpen = ref(false)
function findFolder(nodes: NoteFolderNode[], id: string): NoteFolderNode | null {
  for (const node of nodes) {
    if (node.id === id) return node
    const hit = findFolder(node.children, id)
    if (hit) return hit
  }
  return null
}
// O botão divide a linha com a busca: "Pastas" cabe inteiro; "Todas as notas"
// virava "Todas as n...".
const currentFolderLabel = computed(() =>
  inTrash.value
    ? 'Lixeira'
    : selectedFolder.value
      ? (findFolder(tree.value, selectedFolder.value)?.name ?? 'Pasta')
      : 'Pastas',
)

function toggleFolder(id: string) {
  const next = new Set(expanded.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  expanded.value = next
}

function openCreateFolder() {
  editingFolder.value = null
  parentFolder.value = null
  folderDialog.value = true
}

function openCreateSubfolder(parent: NoteFolderNode) {
  editingFolder.value = null
  parentFolder.value = parent
  // Garante que a pasta-pai fique expandida para a nova subpasta aparecer.
  if (!expanded.value.has(parent.id)) toggleFolder(parent.id)
  folderDialog.value = true
}

function openEditFolder(folder: NoteFolderNode) {
  editingFolder.value = folder
  parentFolder.value = null
  folderDialog.value = true
}

async function submitFolder(input: { name: string; color: string }) {
  try {
    if (editingFolder.value) {
      await updateFolder.mutateAsync({
        id: editingFolder.value.id,
        input: { name: input.name, color: input.color },
      })
      success('Pasta atualizada')
    } else {
      await createFolder.mutateAsync({
        name: input.name,
        color: input.color,
        // Só envia parentId quando é subpasta: o DTO valida com @IsString e
        // rejeita null explícito.
        ...(parentFolder.value ? { parentId: parentFolder.value.id } : {}),
      })
      success(parentFolder.value ? 'Subpasta criada' : 'Pasta criada')
    }
    folderDialog.value = false
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível salvar a pasta'))
  }
}

async function confirmRemoveFolder() {
  const folder = deletingFolder.value
  if (!folder) return
  try {
    await removeFolder.mutateAsync(folder.id)
    if (selectedFolder.value === folder.id) selectedFolder.value = null
    deletingFolder.value = null
    success('Pasta excluída')
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível excluir a pasta'))
  }
}

async function handleDropNote({ noteId, folderId }: { noteId: string; folderId: string }) {
  try {
    await moveToFolder.mutateAsync({ id: noteId, folderId })
    success('Nota movida')
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível mover a nota'))
  }
}

async function handleTogglePin(note: NoteListItem) {
  try {
    await togglePin.mutateAsync(note)
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível fixar a nota'))
  }
}

function clearFilters() {
  search.value = ''
  selectedTag.value = null
  selectedFolder.value = null
}

function onSearchKey(event: KeyboardEvent) {
  // Esc limpa a busca (e devolve a lista inteira) sem sair do campo.
  if (event.key === 'Escape' && search.value) {
    event.preventDefault()
    search.value = ''
  }
}
</script>

<template>
  <div
    class="notes"
    :class="[`notes--${density}`, { 'notes--dropping': dropping }]"
    @dragenter="onDragEnter"
    @dragover="onDragOver"
    @dragleave="onDragLeave"
    @drop="onDrop"
  >
    <header class="notes__head">
      <div>
        <h1 class="notes__title">Notas</h1>
        <p class="notes__sub">Documentação e anotações do time</p>
      </div>

      <div class="notes__head-actions">
        <div class="notes__view" role="group" aria-label="Modo de exibição">
          <button
            type="button"
            :class="{ 'notes__view--on': viewMode === 'grid' }"
            aria-label="Ver em grade"
            :aria-pressed="viewMode === 'grid'"
            @click="viewMode = 'grid'"
          >
            <LayoutGrid :size="15" />
          </button>
          <button
            type="button"
            :class="{ 'notes__view--on': viewMode === 'list' }"
            aria-label="Ver em lista"
            :aria-pressed="viewMode === 'list'"
            @click="viewMode = 'list'"
          >
            <List :size="15" />
          </button>
        </div>

        <!-- "Nova nota" + menu: em branco, a partir de modelo, importar. -->
        <div class="notes__new" role="group" aria-label="Nova nota">
          <button
            type="button"
            class="notes__create notes__create--main"
            data-testid="notes-new"
            @click="router.push('/notes/new')"
          >
            <Plus :size="15" />
            Nova nota
          </button>
          <DropdownMenuRoot>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                class="notes__create notes__create--more"
                aria-label="Mais jeitos de criar: modelo ou importar"
                data-testid="notes-new-menu"
              >
                <Loader2 v-if="creatingFrom" :size="15" class="notes__spin" aria-hidden="true" />
                <ChevronDown v-else :size="15" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent class="dd-menu notes-new-menu" :side-offset="6" align="end">
                <DropdownMenuItem class="dd-item" @select="router.push('/notes/new')">
                  <FilePlus2 :size="15" :stroke-width="1.8" />
                  <span class="notes-new-menu__text">
                    <span class="notes-new-menu__label">Nota em branco</span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuSeparator class="dd-sep" />
                <p class="notes-new-menu__group">A partir de modelo</p>
                <DropdownMenuItem
                  v-for="template in NOTE_TEMPLATES"
                  :key="template.id"
                  class="dd-item"
                  :data-testid="`notes-template-${template.id}`"
                  @select="createFromTemplate(template)"
                >
                  <component :is="TEMPLATE_ICON[template.id]" :size="15" :stroke-width="1.8" />
                  <span class="notes-new-menu__text">
                    <span class="notes-new-menu__label">{{ template.label }}</span>
                    <span class="notes-new-menu__desc">{{ template.description }}</span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuSeparator class="dd-sep" />
                <DropdownMenuItem class="dd-item" data-testid="notes-import" @select="fileInput?.click()">
                  <FileUp :size="15" :stroke-width="1.8" />
                  <span class="notes-new-menu__text">
                    <span class="notes-new-menu__label">Importar arquivo</span>
                    <span class="notes-new-menu__desc">.md ou .docx; também dá para arrastar para a lista</span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </div>
        <input
          ref="fileInput"
          type="file"
          class="notes__file"
          accept=".md,.markdown,.txt,.docx,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          multiple
          tabindex="-1"
          aria-hidden="true"
          data-testid="notes-import-input"
          @change="onPickFiles"
        />
      </div>
    </header>

    <div class="notes__layout">
      <aside class="notes__side" :class="{ 'notes__side--open': foldersOpen }">
        <div class="notes__search">
          <Search :size="15" />
          <input
            v-model="search"
            type="search"
            placeholder="Buscar no título e no texto"
            aria-label="Buscar notas no título e no texto"
            data-testid="notes-search"
            @keydown="onSearchKey"
          />
          <button
            type="button"
            class="notes__kbd"
            :title="`Ir para nota (${switcherKey})`"
            aria-label="Ir para nota"
            data-testid="notes-switcher-open"
            @click="switcher?.open()"
          >
            {{ switcherKey }}
          </button>
        </div>

        <button
          type="button"
          class="notes__folders-toggle"
          :aria-expanded="foldersOpen"
          aria-controls="notes-folders"
          @click="foldersOpen = !foldersOpen"
        >
          <FileStack :size="15" aria-hidden="true" />
          <span class="notes__folders-label">{{ currentFolderLabel }}</span>
          <ChevronDown :size="15" aria-hidden="true" class="notes__folders-chev" />
        </button>

        <div id="notes-folders" class="notes__folders">
        <button
          type="button"
          class="notes__all"
          :class="{ 'notes__all--on': selectedFolder === null && !inTrash }"
          @click="showAllNotes"
        >
          <FileStack :size="15" />
          <span>Todas as notas</span>
          <span class="notes__all-count">{{ inTrash ? '' : totalNotes }}</span>
        </button>

        <div class="notes__side-head">
          <span>Pastas</span>
          <button type="button" aria-label="Nova pasta" title="Nova pasta" @click="openCreateFolder">
            <Plus :size="13" />
          </button>
        </div>

        <p v-if="foldersError" class="notes__side-empty">Não foi possível carregar as pastas.</p>
        <p v-else-if="!tree.length" class="notes__side-empty">
          Nenhuma pasta ainda. Crie uma para organizar suas notas.
        </p>
        <NoteFolderTree
          v-else
          :nodes="tree"
          :selected-id="selectedFolder"
          :expanded="expanded"
          @select="selectFolder"
          @toggle="toggleFolder"
          @edit="openEditFolder"
          @remove="deletingFolder = $event"
          @add-child="openCreateSubfolder"
          @drop-note="handleDropNote"
        />

        <!-- Lixeira: abre a visão e aceita nota arrastada do card. -->
        <button
          type="button"
          class="notes__all notes__trash-link"
          :class="{ 'notes__all--on': inTrash, 'notes__trash-link--drop': trashDrop }"
          :aria-current="inTrash ? 'page' : undefined"
          data-testid="notes-trash-open"
          @click="showTrash"
          @dragover="onTrashDragOver"
          @dragleave="trashDrop = false"
          @drop="onTrashDrop"
        >
          <Trash2 :size="15" />
          <span>Lixeira</span>
          <span v-if="trashItems.length" class="notes__all-count">{{ trashItems.length }}</span>
        </button>
        </div>
      </aside>

      <!-- Lixeira (spec notas-v2, item 13) -->
      <section v-if="inTrash" class="notes__content notes-trash" data-testid="notes-trash">
        <header class="notes-trash__head">
          <div>
            <h2 class="notes-trash__title">Lixeira</h2>
            <p class="notes-trash__sub">Notas apagadas ficam aqui por 30 dias. Depois, somem de vez.</p>
          </div>
          <button
            v-if="trashItems.length"
            type="button"
            class="notes__ghost notes__ghost--danger"
            data-testid="notes-trash-empty"
            @click="purgeTarget = [...trashItems]"
          >
            Esvaziar lixeira
          </button>
        </header>

        <div v-if="trashPending" class="notes-trash__list">
          <Skeleton v-for="i in 3" :key="i" type="row" />
        </div>

        <EmptyState
          v-else-if="trashError"
          title="Não deu para carregar a lixeira"
          description="Tente de novo em instantes."
        >
          <template #action>
            <button type="button" class="notes__create" @click="refetchTrash()">Tentar de novo</button>
          </template>
        </EmptyState>

        <EmptyState
          v-else-if="!trashItems.length"
          title="A lixeira está vazia"
          description="Nota apagada fica aqui por 30 dias e volta com um clique."
        />

        <ul v-else class="notes-trash__list">
          <li
            v-for="item in trashItems"
            :key="item.id"
            class="notes-trash__row"
            data-testid="notes-trash-item"
            :data-note-id="item.id"
          >
            <span class="notes-trash__glyph" aria-hidden="true">
              <template v-if="item.emoji">{{ item.emoji }}</template>
              <FileText v-else :size="15" />
            </span>
            <div class="notes-trash__text">
              <span class="notes-trash__name">{{ item.title || 'Sem título' }}</span>
              <span class="notes-trash__preview">{{ item.preview || 'Nota vazia' }}</span>
            </div>
            <span class="notes-trash__when" :title="`Apagada em ${new Date(item.deletedAt).toLocaleString('pt-BR')}`">
              Apagada {{ relativeTime(item.deletedAt) }} · {{ daysLeftLabel(item.purgeAt) }}
            </span>
            <div class="notes-trash__actions">
              <button
                type="button"
                class="notes__ghost"
                data-testid="notes-trash-restore"
                @click="trashActions.restore(item)"
              >
                <RotateCcw :size="14" aria-hidden="true" />
                Restaurar
              </button>
              <button
                type="button"
                class="notes__icon-btn notes__icon-btn--danger"
                aria-label="Apagar de vez"
                title="Apagar de vez"
                data-testid="notes-trash-purge"
                @click="purgeTarget = [item]"
              >
                <Trash2 :size="14" />
              </button>
            </div>
          </li>
        </ul>
      </section>

      <section v-else class="notes__content">
        <div v-if="selectedTag" class="notes__chips">
          <button type="button" class="notes__chip" @click="selectedTag = null">
            #{{ selectedTag }}
            <X :size="12" />
          </button>
        </div>

        <div v-if="isPending" class="notes__grid">
          <Skeleton v-for="i in 6" :key="i" type="card" height="150px" />
        </div>

        <EmptyState
          v-else-if="listError"
          :title="listError.kind === 'offline' ? 'Sem conexão' : 'Não deu para carregar as notas'"
          :description="listError.description"
          :data-load-error="listError.kind"
        >
          <template #action>
            <button v-if="listError.action === 'retry'" type="button" class="notes__create" @click="refetch()">
              {{ listError.actionLabel }}
            </button>
          </template>
        </EmptyState>

        <EmptyState
          v-else-if="!totalNotes"
          nevo
          :title="hasFilters ? 'Nenhuma nota encontrada' : 'Nenhuma nota ainda'"
          :description="
            hasFilters
              ? 'A busca olha o título e o texto. Tente outro termo ou limpe os filtros.'
              : 'Crie a primeira nota, comece por um modelo ou arraste um .md ou .docx para cá.'
          "
        >
          <template #action>
            <button
              type="button"
              class="notes__create"
              @click="hasFilters ? clearFilters() : router.push('/notes/new')"
            >
              {{ hasFilters ? 'Limpar filtros' : 'Criar primeira nota' }}
            </button>
          </template>
        </EmptyState>

        <template v-else>
          <template v-if="pinned.length">
            <h2 class="notes__section">Fixadas</h2>
            <div :class="viewMode === 'grid' ? 'notes__grid' : 'notes__list'">
              <NoteCard
                v-for="note in pinned"
                :key="note.id"
                :note="note"
                :mode="viewMode"
                :terms="terms"
                @open="openNote"
                @toggle-pin="handleTogglePin"
                @tag="selectedTag = $event"
                @trash="trashNote"
              />
            </div>
          </template>

          <h2 v-if="pinned.length && rest.length" class="notes__section">Outras</h2>
          <div v-if="rest.length" :class="viewMode === 'grid' ? 'notes__grid' : 'notes__list'">
            <NoteCard
              v-for="note in rest"
              :key="note.id"
              :note="note"
              :mode="viewMode"
              :terms="terms"
              @open="openNote"
              @toggle-pin="handleTogglePin"
              @tag="selectedTag = $event"
              @trash="trashNote"
            />
          </div>
        </template>

        <span v-if="isFetching && !isPending" class="notes__fetching">Atualizando...</span>
      </section>
    </div>

    <!-- Importar: aparece ao arrastar arquivo sobre a tela. -->
    <div v-if="dropping" class="notes__drop" aria-hidden="true" data-testid="notes-drop">
      <div class="notes__drop-card">
        <FileUp :size="22" />
        <strong>Solte para importar</strong>
        <span>.md ou .docx, uma nota por arquivo{{ selectedFolder && !inTrash ? ', nesta pasta' : '' }}</span>
      </div>
    </div>
    <div v-if="importing" class="notes__importing" role="status" data-testid="notes-importing">
      <Loader2 :size="14" class="notes__spin" aria-hidden="true" />
      Importando {{ importing === 1 ? '1 arquivo' : `${importing} arquivos` }}...
    </div>

    <NoteQuickSwitcher ref="switcher" />

    <NoteFolderDialog
      v-model="folderDialog"
      :folder="editingFolder"
      :parent="parentFolder"
      :loading="createFolder.isPending.value || updateFolder.isPending.value"
      @submit="submitFolder"
    />

    <ConfirmDialog
      :model-value="!!deletingFolder"
      title="Excluir pasta"
      :message="`As ${deletingFolder?.totalNotes ?? 0} nota(s) desta pasta não serão apagadas: elas ficam sem pasta.`"
      confirm-label="Excluir pasta"
      danger
      :loading="removeFolder.isPending.value"
      @update:model-value="deletingFolder = null"
      @confirm="confirmRemoveFolder"
    />

    <ConfirmDialog
      :model-value="!!purgeTarget"
      :title="(purgeTarget?.length ?? 0) > 1 ? 'Esvaziar lixeira' : 'Apagar de vez'"
      :message="purgeMessage"
      confirm-label="Apagar de vez"
      danger
      :loading="purging"
      @update:model-value="purgeTarget = null"
      @confirm="confirmPurge"
    />
  </div>
</template>

<style scoped>
.notes {
  padding: 24px;
}

.notes--compact {
  padding: 16px;
}

.notes__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.notes__title {
  margin: 0;
  color: var(--text);
  font-size: 22px;
  font-weight: 660;
  letter-spacing: -0.02em;
}

.notes__sub {
  margin: 3px 0 0;
  color: var(--text-3);
  font-size: 13px;
}

.notes__head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.notes__view {
  display: inline-flex;
  padding: 2px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.notes__view button {
  display: inline-flex;
  padding: 5px 8px;
  background: transparent;
  border: none;
  border-radius: 4px;
  color: var(--text-3);
  cursor: pointer;
}

.notes__view button:hover {
  color: var(--text);
}

.notes__view--on {
  background: var(--surface);
  color: var(--text) !important;
  box-shadow: var(--shadow-sm);
}

.notes__create {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: var(--accent);
  border: none;
  border-radius: var(--radius-sm);
  color: var(--accent-fg);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: filter var(--motion-fast) var(--motion-ease);
}

.notes__create:hover {
  filter: brightness(1.08);
}

.notes__create:active {
  transform: scale(0.98);
}

.notes__layout {
  display: grid;
  grid-template-columns: 244px 1fr;
  gap: 20px;
  align-items: start;
}

.notes__side {
  position: sticky;
  top: 12px;
  padding: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

.notes__search {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 10px;
  padding: 7px 9px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text-3);
}

.notes__search:focus-within {
  border-color: var(--accent);
}

.notes__search input {
  width: 100%;
  background: transparent;
  border: none;
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
}

.notes__search input:focus {
  outline: none;
}

.notes__all {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  padding: 7px 8px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  font-family: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.notes__all:hover {
  background: var(--surface-2);
  color: var(--text);
}

.notes__all--on {
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  color: var(--text);
  font-weight: 550;
}

.notes__all-count {
  margin-left: auto;
  color: var(--text-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.notes__side-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 14px 0 4px;
  padding: 0 8px;
  color: var(--text-4);
  font-size: 12px;
  font-weight: 700;
}

.notes__side-head button {
  display: inline-flex;
  padding: 3px;
  background: transparent;
  border: none;
  border-radius: 3px;
  color: var(--text-3);
  cursor: pointer;
}

.notes__side-head button:hover {
  background: var(--surface-2);
  color: var(--text);
}

.notes__side-empty {
  margin: 6px 8px;
  color: var(--text-4);
  font-size: 11.5px;
  line-height: 1.5;
}

.notes__content {
  min-height: 240px;
}

.notes__chips {
  display: flex;
  gap: 6px;
  margin-bottom: 12px;
}

.notes__chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  background: color-mix(in srgb, var(--accent) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
  border-radius: 999px;
  color: var(--accent);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}

.notes__section {
  margin: 4px 0 10px;
  color: var(--text-4);
  font-size: 12px;
  font-weight: 700;
}

.notes__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
  margin-bottom: 22px;
}

.notes__list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 22px;
}

.notes__fetching {
  display: block;
  margin-top: 4px;
  color: var(--text-4);
  font-size: 11px;
}

/* O botão de pastas só existe no celular. */
.notes__folders-toggle {
  display: none;
}

/* ── Nova nota (botão dividido) ─────────────────────────────────────────── */
.notes__new {
  display: inline-flex;
}

.notes__create--main {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

.notes__create--more {
  padding: 8px 8px;
  border-left: 1px solid color-mix(in srgb, var(--accent-fg) 28%, transparent);
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
}

.notes__file {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.notes__spin {
  animation: notes-spin 0.9s linear infinite;
}

@keyframes notes-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ── Busca: atalho do "Ir para nota" ───────────────────────────────────── */
.notes__kbd {
  flex-shrink: 0;
  padding: 1px 6px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--surface);
  color: var(--text-3);
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.notes__kbd:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

/* ── Lixeira na barra ──────────────────────────────────────────────────── */
.notes__trash-link {
  margin-top: 10px;
  border-top: 1px solid var(--border);
  border-radius: 0 0 var(--radius-sm) var(--radius-sm);
  padding-top: 9px;
}

.notes__trash-link--drop {
  background: color-mix(in srgb, var(--err) 12%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--err) 50%, transparent);
  color: var(--err);
}

/* ── Visão Lixeira ─────────────────────────────────────────────────────── */
.notes-trash__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.notes-trash__title {
  margin: 0;
  color: var(--text);
  font-size: 15px;
  font-weight: 650;
}

.notes-trash__sub {
  margin: 2px 0 0;
  color: var(--text-3);
  font-size: 12.5px;
}

.notes-trash__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  overflow: hidden;
}

.notes-trash__row {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 52px;
  padding: 8px 12px;
}

.notes-trash__row + .notes-trash__row {
  border-top: 1px solid var(--border);
}

.notes-trash__glyph {
  display: inline-flex;
  flex-shrink: 0;
  justify-content: center;
  width: 18px;
  color: var(--text-3);
  font-size: 14px;
}

.notes-trash__text {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.notes-trash__name,
.notes-trash__preview {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notes-trash__name {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.notes-trash__preview {
  color: var(--text-3);
  font-size: 12px;
}

.notes-trash__when {
  flex-shrink: 0;
  color: var(--text-4);
  font-size: 11.5px;
  white-space: nowrap;
}

.notes-trash__actions {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 4px;
}

.notes__ghost {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 12.5px;
  font-weight: 550;
  white-space: nowrap;
  cursor: pointer;
}

.notes__ghost:hover {
  background: var(--surface-2);
}

.notes__ghost--danger {
  color: var(--err);
}

.notes__ghost--danger:hover {
  border-color: color-mix(in srgb, var(--err) 45%, transparent);
  background: color-mix(in srgb, var(--err) 8%, transparent);
}

.notes__icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.notes__icon-btn--danger:hover {
  background: color-mix(in srgb, var(--err) 10%, transparent);
  color: var(--err);
}

/* ── Importar arrastando ───────────────────────────────────────────────── */
.notes {
  position: relative;
}

.notes__drop {
  position: absolute;
  inset: 8px;
  z-index: 20;
  display: grid;
  place-items: center;
  border: 2px dashed var(--accent);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--accent) 7%, var(--bg));
  pointer-events: none;
}

.notes__drop-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  color: var(--text-2);
  font-size: 13px;
  text-align: center;
}

.notes__drop-card svg {
  color: var(--accent-ink);
}

.notes__drop-card strong {
  color: var(--text);
  font-size: 15px;
}

.notes__importing {
  position: fixed;
  right: 24px;
  bottom: calc(24px + var(--shell-bottom-inset, 0px));
  z-index: 60;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  box-shadow: var(--shadow);
  color: var(--text-2);
  font-size: 12.5px;
}

@media (max-width: 900px) {
  .notes__layout {
    grid-template-columns: 1fr;
  }
  .notes__side {
    position: static;
  }
}

@media (max-width: 640px) {
  .notes__head {
    align-items: center;
    margin-bottom: 14px;
  }

  .notes__sub,
  .notes__view {
    display: none;
  }

  .notes__create {
    white-space: nowrap;
  }

  /* Busca e pasta dividem a linha (spec v2-celular-roadmap-notas, C2): eram
     dois blocos de 44px empilhados antes da primeira nota. A árvore de pastas,
     quando aberta, ocupa a linha de baixo inteira. */
  .notes__side {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    padding: 0;
    background: transparent;
    border: 0;
  }

  .notes__search {
    min-height: 44px;
    margin-bottom: 0;
  }

  /* 16px: abaixo disso o iOS dá zoom na página inteira ao focar a busca. */
  .notes__search input {
    font-size: 16px;
  }

  .notes__folders {
    grid-column: 1 / -1;
  }

  .notes__grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
    margin-bottom: 16px;
  }

  .notes__section {
    margin: 2px 0 8px;
  }

  .notes__folders-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 150px;
    min-height: 44px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    color: var(--text);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }

  .notes__folders-label {
    flex: 1;
    text-align: left;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .notes__folders-chev {
    color: var(--text-3);
    transition: transform var(--motion-fast) var(--motion-ease);
  }

  .notes__side--open .notes__folders-chev {
    transform: rotate(180deg);
  }

  .notes__folders {
    display: none;
    padding: 10px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
  }

  .notes__side--open .notes__folders {
    display: block;
  }

  .notes__folders-toggle:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  /* Sem Ctrl no teclado do celular: o atalho some (o Ctrl K segue achando notas). */
  .notes__kbd {
    display: none;
  }

  .notes__create--more {
    min-width: 44px;
    justify-content: center;
  }

  .notes-trash__row {
    flex-wrap: wrap;
  }

  .notes-trash__when {
    order: 3;
    flex-basis: 100%;
    padding-left: 30px;
  }

  .notes-trash__actions {
    margin-left: auto;
  }

  .notes__ghost,
  .notes__icon-btn {
    min-height: 44px;
  }

  .notes__icon-btn {
    width: 44px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .notes__create {
    transition-duration: 1ms;
  }
  .notes__create:active {
    transform: none;
  }
}
</style>

<style>
/* Menu "Nova nota" (portal no body: o scoped não alcança). Base: .dd-menu/.dd-item. */
.notes-new-menu {
  min-width: 300px;
  max-width: calc(100vw - 24px);
}

.notes-new-menu .dd-item {
  align-items: flex-start;
}

.notes-new-menu .dd-item svg {
  flex-shrink: 0;
  margin-top: 1px;
}

.notes-new-menu__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.notes-new-menu__label {
  color: var(--text);
  font-weight: 550;
}

.notes-new-menu__desc {
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.35;
}

.notes-new-menu__group {
  margin: 0;
  padding: 6px 10px 2px;
  color: var(--text-4);
  font-size: 11.5px;
  font-weight: 700;
}

@media (pointer: coarse) {
  .notes-new-menu .dd-item {
    min-height: 44px;
  }
}
</style>
