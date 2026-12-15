<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { useElementSize, useMediaQuery } from '@vueuse/core'
import { EditorContent } from '@tiptap/vue-3'
import { DragHandle } from '@tiptap/extension-drag-handle-vue-3'
import { FileUp, GripVertical, History, PanelLeftOpen, Plus, X } from 'lucide-vue-next'
import notesService from '@/service/notes/notes-service'
import aiService from '@/service/ai/ai-service'
import axios from 'axios'
import { apiBaseUrl, getApiErrorMessage, getApiRequestId } from '@/service/api'
import { useToast } from '@/composables/useToast'
import AppSelect from '@/components/ui/AppSelect.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import NoteToolbar from './components/NoteToolbar.vue'
import NoteSideList from './components/NoteSideList.vue'
import NoteHeader from './components/NoteHeader.vue'
import NoteMetaMenu from './components/NoteMetaMenu.vue'
import NoteBubbleMenu from './components/NoteBubbleMenu.vue'
import NoteSuggestMenu from './components/NoteSuggestMenu.vue'
import NoteShareDialog from './components/NoteShareDialog.vue'
import NoteKeyboardBar from './components/NoteKeyboardBar.vue'
import NoteFindBar from './components/NoteFindBar.vue'
import NoteToc from './components/NoteToc.vue'
import NoteInsertDialog from './components/NoteInsertDialog.vue'
import NoteShortcutsDialog from './components/NoteShortcutsDialog.vue'
import NoteHistoryDialog from './components/NoteHistoryDialog.vue'
import NoteBacklinks from './components/NoteBacklinks.vue'
import NoteQuickSwitcher from './components/NoteQuickSwitcher.vue'
import { printNote } from './note-print'
import { NOTE_TEMPLATES, type NoteTemplate } from './templates'
import { TEMPLATE_ICON } from './template-icons'
import { checkImport, readImportFile } from './note-import'
import { isEmptyNoteHtml, SIDE_LIST_KEY, SIDE_LIST_MIN_WIDTH, sideListOpenFrom } from './note-a-vista'
import { safeStorage } from '@/utils/safe-storage'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { useShellChrome } from '@/composables/useShellChrome'
import { useNote } from './composables/useNote'
import { noteKeys, useNoteFolders, useNotesList, useNoteTrashActions } from './composables/useNotes'
import { useNoteEditor, type NoteDialog, type TocItem } from './composables/useNoteEditor'
import { NOTE_VIEW_CONTEXT } from './note-view-context'
import { readingStats } from './note-reading'
import { useNoteAutosave } from './composables/useNoteAutosave'
import { useNoteImmersive } from './composables/useNoteImmersive'
import { describeLoadError } from '@/lib/load-error'
import { CONFLICT_BASE, clearNoteDraft, draftDecision, readNoteDraft, textHash, writeNoteDraft } from './note-draft'
import type { Note } from './types'
import './styles/note-content.css'

const route = useRoute()
const router = useRouter()
const queryClient = useQueryClient()
const { success, error: showError, info: showInfo } = useToast()

const routeId = computed(() => String(route.params.id ?? ''))
/** Id real: muda de null para o id do servidor quando a nota nova é criada. */
const savedId = ref<string | null>(null)
const noteId = computed(() => savedId.value ?? (routeId.value === 'new' ? null : routeId.value))

const { data: note, isLoading, isError, error: loadError, refetch } = useNote(() => routeId.value)
/** Erro honesto (spec central/15, D7): nota apagada (404) não é "verifique sua conexão". */
const openError = computed(() =>
  isError.value
    ? describeLoadError(loadError.value, {
        'not-found': { title: 'Essa nota não existe ou foi apagada', actionLabel: 'Voltar para as notas' },
        forbidden: { title: 'Essa nota não foi compartilhada com você', actionLabel: 'Voltar para as notas' },
      })
    : null,
)
const { data: folders } = useNoteFolders()
// Apagar manda para a lixeira (30 dias, com Desfazer no aviso): spec notas v2, Parte B.
const { trash } = useNoteTrashActions()

const title = ref('')
const content = ref('')
const tags = ref<string[]>([])
const folderId = ref<string | null>(null)
const emoji = ref('')
const noteColor = ref('')
const coverImage = ref('')
const isPinned = ref(false)
const pinning = ref(false)
const improving = ref(false)
const newTag = ref('')
const hydratedId = ref<string | null>(null)
const confirmImprove = ref(false)
const shareOpen = ref(false)
const historyOpen = ref(false)
const titleEl = ref<HTMLTextAreaElement | null>(null)

/** Nível do usuário sobre esta nota. Convidado VIEW não edita. */
const accessLevel = ref<'OWNER' | 'VIEW' | 'EDIT'>('OWNER')
const isOwner = computed(() => accessLevel.value === 'OWNER')
const readOnly = computed(() => accessLevel.value === 'VIEW')
const canEdit = computed(() => accessLevel.value !== 'VIEW')
/** `updatedAt` que o cliente viu, para o optimistic locking do PATCH. */
const baseUpdatedAt = ref<string | null>(null)

/**
 * Título e texto que o servidor tem (o último que lemos ou gravamos). É o que
 * separa "só o metadado mudou" (fixar e compartilhar mudam o `updatedAt`) de
 * "outra pessoa escreveu": no primeiro caso a gravação é refeita sozinha.
 */
const serverText = ref({ title: '', content: '' })
/** Versão do servidor quando há conflito de verdade; a faixa pergunta o que fazer. */
const conflict = ref<Note | null>(null)
const CONFLICT_MESSAGE = 'A nota mudou em outro lugar. Escolha qual versão fica.'
/**
 * Texto recuperado do rascunho local ao abrir (note-draft.ts): guarda a versão
 * do servidor de antes, para o "Descartar" do aviso.
 */
const recovered = ref<{ server: Note } | null>(null)

/** Snapshot do servidor: `""` limpa o campo, chave omitida mantém. */
const original = ref({ emoji: '', noteColor: '', coverImage: '' })

const { immersive, toggleImmersive } = useNoteImmersive()

const folderItems = computed(() => [
  { label: 'Sem pasta', value: null },
  ...(folders.value ?? []).map((folder) => ({ label: folder.name, value: folder.id })),
])

function buildPayload() {
  const payload: Record<string, unknown> = {
    title: title.value.trim() || 'Sem título',
    content: content.value,
    tags: tags.value,
    folderId: folderId.value,
  }
  if (emoji.value !== original.value.emoji) payload.emoji = emoji.value
  if (noteColor.value !== original.value.noteColor) payload.noteColor = noteColor.value
  if (coverImage.value !== original.value.coverImage) payload.coverImage = coverImage.value
  // Optimistic locking: manda o updatedAt que vimos. Convidado editando ao mesmo
  // tempo que outro dispara 409 em vez de sobrescrever em silêncio.
  if (baseUpdatedAt.value) payload.expectedUpdatedAt = baseUpdatedAt.value
  return payload
}

/**
 * 409 (spec central/08-telas-do-dia, D8). Antes recarregava a versão do
 * servidor POR CIMA do que a pessoa digitou, e o estado dizia "Salvo".
 * - Se o texto do servidor é o mesmo que vimos (fixar ou compartilhar mudaram
 *   só o `updatedAt`), adota a base nova e grava de novo: devolve `true`.
 * - Se outra pessoa escreveu, guarda a versão dela em `conflict` e devolve
 *   `false`: o texto daqui fica na tela e a faixa pergunta qual fica.
 */
async function resolveConflict(): Promise<boolean> {
  const fresh = (await refetch()).data
  if (!fresh || !noteId.value) return false
  const sameText =
    (fresh.title ?? '') === serverText.value.title && (fresh.content ?? '') === serverText.value.content
  if (!sameText) {
    conflict.value = fresh
    return false
  }
  baseUpdatedAt.value = fresh.updatedAt ?? null
  const updated = await notesService.updateNote(noteId.value, buildPayload())
  afterSaved(updated)
  return true
}

function afterSaved(saved: Note) {
  baseUpdatedAt.value = saved.updatedAt ?? null
  serverText.value = { title: saved.title ?? '', content: saved.content ?? '' }
  queryClient.setQueryData(noteKeys.detail(saved.id), saved)
}

/** "Manter a minha": grava o texto daqui por cima da versão que chegou. */
function keepMine() {
  const theirs = conflict.value
  if (!theirs) return
  conflict.value = null
  baseUpdatedAt.value = theirs.updatedAt ?? null
  serverText.value = { title: theirs.title ?? '', content: theirs.content ?? '' }
  markDirty()
  void flush()
}

/** "Usar a do servidor": troca o texto daqui pela versão que chegou. */
function useTheirs() {
  const theirs = conflict.value
  if (!theirs) return
  conflict.value = null
  hydratedId.value = null
  // A pessoa escolheu a versão do servidor: o rascunho local sai junto.
  clearNoteDraft(theirs.id)
  hydrate(theirs, { recoverDraft: false })
  // O autosave ficou em erro esperando a escolha: grava a versão escolhida
  // (igual à do servidor) só para o estado voltar a "Salvo".
  markDirty()
  void flush()
}

function syncOriginal() {
  original.value = {
    emoji: emoji.value,
    noteColor: noteColor.value,
    coverImage: coverImage.value,
  }
}

const {
  state: saveState,
  savedAt,
  message: saveMessage,
  markDirty,
  flush,
  retry: retrySave,
} = useNoteAutosave({
  save: async () => {
    // Conflito aberto: nada grava até a pessoa escolher na faixa.
    if (conflict.value) throw new Error(CONFLICT_MESSAGE)
    const payload = buildPayload()
    try {
      if (!noteId.value) {
        const created = await notesService.createNote(payload)
        savedId.value = created.id
        hydratedId.value = created.id
        afterSaved(created)
        await router.replace(`/notes/${created.id}`)
      } else {
        const updated = await notesService.updateNote(noteId.value, payload)
        afterSaved(updated)
      }
      syncOriginal()
      void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
    } catch (err) {
      if (isAxiosConflict(err)) {
        if (await resolveConflict()) {
          syncOriginal()
          void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
          return
        }
        throw new Error(CONFLICT_MESSAGE)
      }
      const requestId = getApiRequestId(err)
      console.error('[notas] falha ao salvar', requestId ? `requestId=${requestId}` : '', err)
      throw new Error(getApiErrorMessage(err, 'Não foi possível salvar a nota'))
    }
  },
  enabled: () => canEdit.value,
  /**
   * Aba fechando: `fetch` com `keepalive` é o único caminho que sobrevive ao
   * unload. Só vale para nota já existente - criar uma nota na saída daria uma
   * nota fantasma sem o usuário saber.
   */
  beacon: () => {
    if (!noteId.value) return
    // `apiBaseUrl()` em vez de reimplementar a normalização da env: foi um
    // `VITE_API_URL` sem esquema que derrubou produção uma vez (ver api.ts).
    const url = apiBaseUrl()
    const token = localStorage.getItem('token')
    if (!url || !token) return
    void fetch(`${url}/notes/${noteId.value}`, {
      method: 'PATCH',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(localStorage.getItem('activeCompany')
          ? { 'x-company-id': localStorage.getItem('activeCompany') as string }
          : {}),
      },
      body: JSON.stringify(buildPayload()),
    }).catch(() => {})
  },
})

// O editor é criado depois do autosave porque cada alteração dele marca a nota
// como suja. A configuração das extensões vive em `useNoteEditor` (a lista
// única fica em `extensions/note-extensions.ts`).
const {
  editor,
  menus,
  ui,
  toc,
  loadFailed: editorLoadFailed,
  retryLoad: retryEditorLoad,
  openMenu,
  actions: editorActions,
  insertVideo,
  insertImageUrl,
  saveMath,
  taskById,
} = useNoteEditor({
  noteId,
  onUpdate: (html) => {
    content.value = html
    markDirty()
  },
})

// ── O que as NodeViews leem da tela (chips, imagem, sumário) ─────────────────
const { data: allNotes } = useNotesList({})
const noteById = computed(() => (allNotes.value ? new Map(allNotes.value.map((n) => [n.id, n])) : null))

/** Rola a área da nota até o título, sem tirar o foco de quem clicou. */
function scrollToHeading(item: TocItem) {
  const ed = editor.value
  const box = scrollEl.value
  if (!ed || !box) return
  const dom = ed.view.nodeDOM(item.pos) as HTMLElement | null
  if (!dom?.getBoundingClientRect) return
  const offset = immersive.value ? 96 : 16
  const top = box.scrollTop + dom.getBoundingClientRect().top - box.getBoundingClientRect().top - offset
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  box.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' })
  activeHeading.value = item.id
}

provide(NOTE_VIEW_CONTEXT, { readOnly, taskById, noteById, toc, scrollToHeading })

// ── Sumário (spec notas-v2, item 9) ─────────────────────────────────────────
// Coluna à direita quando a página tem largura para o papel (72ch) e ela;
// abaixo disso, o botão "Sumário" no topo. Só com 3 títulos ou mais.
const pageEl = ref<HTMLElement | null>(null)
const { width: pageWidth } = useElementSize(pageEl)
const showToc = computed(() => toc.value.length >= 3 && !isLoading.value && !isError.value)
const tocAsRail = computed(() => showToc.value && pageWidth.value >= 1180 && !phone.value)
const activeHeading = ref<string | null>(null)

let tocRaf = 0
function trackActiveHeading() {
  cancelAnimationFrame(tocRaf)
  tocRaf = requestAnimationFrame(() => {
    const ed = editor.value
    const box = scrollEl.value
    if (!ed || !box || !showToc.value) return
    const limit = box.getBoundingClientRect().top + (immersive.value ? 110 : 90)
    let current: string | null = null
    for (const item of toc.value) {
      const dom = ed.view.nodeDOM(item.pos) as HTMLElement | null
      if (!dom?.getBoundingClientRect) continue
      if (dom.getBoundingClientRect().top <= limit) current = item.id
      else break
    }
    activeHeading.value = current ?? toc.value[0]?.id ?? null
  })
}
watch(toc, trackActiveHeading)

// ── Buscar e substituir, ajuda, link (spec notas-v2, itens 7 e 8) ───────────
const findOpen = ref(false)
const replaceOpen = ref(false)
const findBar = ref<InstanceType<typeof NoteFindBar> | null>(null)
const shortcutsOpen = ref(false)

function openFind(withReplace: boolean) {
  if (!editor.value) return
  if (withReplace && canEdit.value) replaceOpen.value = true
  if (findOpen.value) void findBar.value?.focusFind()
  else findOpen.value = true
}

// ── O novo à vista (spec notas-a-vista, B2 a B6) ────────────────────────────
const switcher = ref<InstanceType<typeof NoteQuickSwitcher> | null>(null)
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const modKey = isMac ? '⌘' : 'Ctrl'

/** "+" da alça: o bloco que está sob o ponteiro (a alça informa ao trocar). */
const handleBlockPos = ref<number | null>(null)
function onHandleNode(data: { node: unknown; pos: number }) {
  handleBlockPos.value = data.node ? data.pos : null
}
/** Linha nova logo depois do bloco da alça, com o menu "/" aberto. */
function addBelowHandle() {
  const ed = editor.value
  if (!ed || handleBlockPos.value == null) return
  const doc = ed.state.doc
  const pos = Math.min(handleBlockPos.value, doc.content.size)
  const node = doc.nodeAt(pos)
  openMenu('slash', node ? pos + node.nodeSize : doc.content.size)
}

/** Nota vazia oferece os modelos (B3); some quando entra texto. */
const showStarters = computed(
  () => canEdit.value && !!editor.value && !isLoading.value && !isError.value && !conflict.value && isEmptyNoteHtml(content.value),
)
/** Preenche a PRÓPRIA nota: o título só se estiver vazio. */
function fillNote(html: string, suggestedTitle: string) {
  if (!editor.value) return
  if (!title.value.trim() && suggestedTitle) {
    title.value = suggestedTitle
    void nextTick(resizeTitle)
  }
  editor.value.chain().setContent(html).focus('end').run()
  markDirty()
}
function useTemplate(template: NoteTemplate) {
  const built = template.build(new Date())
  fillNote(built.content, built.title)
}
const importInput = ref<HTMLInputElement | null>(null)
async function onImportPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  const check = checkImport(file)
  if (check.error || !check.kind) {
    showError(check.error ?? 'Esse arquivo não dá para importar. Use .md ou .docx.')
    return
  }
  try {
    const imported = await readImportFile(file, check.kind)
    fillNote(imported.content, imported.title)
    if (imported.droppedImages) {
      showInfo(
        imported.droppedImages === 1
          ? 'A imagem do arquivo ficou de fora. Cole ou arraste a imagem na nota.'
          : `${imported.droppedImages} imagens do arquivo ficaram de fora. Cole ou arraste as imagens na nota.`,
      )
    }
  } catch {
    showError(`Não deu para ler "${file.name}".`)
  }
}

/** Lista ao lado do editor (B6): tela larga, fora do imersivo; recolher fica guardado. */
const wideEnough = useMediaQuery(`(min-width: ${SIDE_LIST_MIN_WIDTH}px)`)
const sideListOpen = ref(sideListOpenFrom(safeStorage.getItem(SIDE_LIST_KEY)))
const sideListShown = computed(() => wideEnough.value && !phone.value && !immersive.value && sideListOpen.value)
function setSideList(open: boolean) {
  sideListOpen.value = open
  safeStorage.setItem(SIDE_LIST_KEY, open ? '1' : '0')
}

// ── Markdown (spec notas-v2, item 2) ────────────────────────────────────────
function noteMarkdown(): string {
  const body = (editor.value?.getMarkdown() ?? '').trim()
  const heading = title.value.trim()
  return `${heading ? `# ${heading}\n\n` : ''}${body}\n`
}

function fileSlug(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'nota'
}

async function copyMarkdown() {
  if (!editor.value) return
  try {
    await navigator.clipboard.writeText(noteMarkdown())
    success('Markdown copiado')
  } catch {
    showError('Não deu para copiar. Use "Baixar .md".')
  }
}

function downloadMarkdown() {
  if (!editor.value) return
  const blob = new Blob([noteMarkdown()], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileSlug(title.value)}.md`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ── Diálogos do "/" (vídeo, imagem por link, fórmula) ──────────────────────
function submitDialog(dialog: NoteDialog, value: string): string | null {
  const max = editor.value?.state.doc.content.size ?? 0
  const pos = Math.min(dialog.pos, max)
  if (dialog.kind === 'video') return insertVideo(value, pos)
  if (dialog.kind === 'imageUrl') return insertImageUrl(value, pos)
  saveMath({ ...dialog, pos }, value)
  return null
}

// ── Celular (spec v2-celular-roadmap-notas, D3) ─────────────────────────────
// Com o editor em foco no celular: a toolbar do topo não existe (nem sem foco:
// sem o cursor no texto ela não tem onde agir), a formatação mora na barra
// acima do teclado e a tab bar do MobileShell sai, devolvendo a altura. Ao
// sair do editor tudo volta. O blur espera um instante: tocar num botão da
// barra, o `prompt` do link e o "/" podem tirar e devolver o foco.
const phone = usePhoneViewport()
const editorFocused = ref(false)
let blurTimer: ReturnType<typeof setTimeout> | null = null
watch(
  editor,
  (ed, _old, onCleanup) => {
    if (!ed) return
    const onFocus = () => {
      if (blurTimer) clearTimeout(blurTimer)
      blurTimer = null
      editorFocused.value = true
    }
    const onBlur = () => {
      if (blurTimer) clearTimeout(blurTimer)
      blurTimer = setTimeout(() => {
        blurTimer = null
        editorFocused.value = false
      }, 150)
    }
    ed.on('focus', onFocus)
    ed.on('blur', onBlur)
    onCleanup(() => {
      ed.off('focus', onFocus)
      ed.off('blur', onBlur)
    })
  },
  { immediate: true },
)

const keyboardBarActive = computed(() => phone.value && editorFocused.value && canEdit.value)

/** 52px da barra mais a área segura: é o que ocupa o rodapé no lugar da tab bar. */
const KEYBOARD_BAR_INSET = 'calc(52px + env(safe-area-inset-bottom, 0px))'
const KEYBOARD_BAR_HEIGHT = 52
const { hideTabbar, showTabbar } = useShellChrome()
watch(keyboardBarActive, (on) => {
  if (on) hideTabbar('note-editor', KEYBOARD_BAR_INSET)
  else showTabbar('note-editor')
})

/**
 * O navegador traz o cursor para a área visível, mas não sabe da barra: a
 * linha que se digita podia ficar atrás dela. Depois de cada passo do cursor
 * (e quando o teclado termina de abrir), se o cursor está embaixo da barra, o
 * papel rola o que falta.
 */
const scrollEl = ref<HTMLElement | null>(null)
function keepCaretAboveBar() {
  const ed = editor.value
  const box = scrollEl.value
  if (!keyboardBarActive.value || !ed || !box) return
  let bottom: number
  try {
    bottom = ed.view.coordsAtPos(ed.state.selection.head).bottom
  } catch {
    return
  }
  const vv = window.visualViewport
  const visibleBottom = vv ? vv.offsetTop + vv.height : window.innerHeight
  const limit = visibleBottom - KEYBOARD_BAR_HEIGHT - 12
  if (bottom > limit) box.scrollTop += bottom - limit
}
watch(
  editor,
  (ed, _old, onCleanup) => {
    if (!ed) return
    const run = () => requestAnimationFrame(keepCaretAboveBar)
    ed.on('selectionUpdate', run)
    ed.on('update', run)
    onCleanup(() => {
      ed.off('selectionUpdate', run)
      ed.off('update', run)
    })
  },
  { immediate: true },
)
if (typeof window !== 'undefined' && window.visualViewport) {
  const vv = window.visualViewport
  const onResize = () => requestAnimationFrame(keepCaretAboveBar)
  vv.addEventListener('resize', onResize)
  onBeforeUnmount(() => vv.removeEventListener('resize', onResize))
}

const wordCount = computed(() => editor.value?.storage.characterCount?.words() ?? 0)
const charCount = computed(() => editor.value?.storage.characterCount?.characters() ?? 0)
/** Rodapé: palavras, tempo de leitura e caracteres (spec notas-v2, item 10). */
const stats = computed(() => readingStats(wordCount.value))
const charLabel = computed(() => `${new Intl.NumberFormat('pt-BR').format(charCount.value)} ${charCount.value === 1 ? 'caractere' : 'caracteres'}`)

function isAxiosConflict(err: unknown): boolean {
  return axios.isAxiosError(err) && err.response?.status === 409
}

function hydrate(data: Note, options: { recoverDraft?: boolean } = {}) {
  hydratedId.value = data.id
  recovered.value = null
  title.value = data.title ?? ''
  content.value = data.content ?? ''
  tags.value = [...(data.tags ?? [])]
  folderId.value = data.folderId
  isPinned.value = !!data.isPinned
  emoji.value = data.emoji ?? ''
  noteColor.value = data.noteColor ?? ''
  coverImage.value = data.coverImage ?? ''
  accessLevel.value = data.accessLevel ?? 'OWNER'
  baseUpdatedAt.value = data.updatedAt ?? null
  serverText.value = { title: data.title ?? '', content: data.content ?? '' }
  conflict.value = null
  syncOriginal()
  editor.value?.commands.setContent(data.content ?? '', { emitUpdate: false })
  // Cursor no começo (sem focar): senão a barra abre dizendo o estilo do ÚLTIMO
  // bloco ("Bloco de código") antes de a pessoa clicar em qualquer lugar.
  editor.value?.commands.setTextSelection(0)
  // `false`: no TipTap 3 o setEditable emite `update` por padrão, e o update
  // marca a nota como suja. Só abrir a nota gravava um PATCH igual ao que veio,
  // mudava o `updatedAt` (a data e a ordem da lista) e, em nota compartilhada,
  // dava 409 a quem abrisse depois.
  editor.value?.setEditable(canEdit.value, false)
  void nextTick(resizeTitle)
  if (options.recoverDraft !== false) recoverDraft(data)
}

/**
 * Rascunho local (sair sem rede, aba fechada com nota grande): ao abrir, o
 * texto que não chegou ao servidor volta para a tela. Se o servidor ainda tem
 * o texto em que o rascunho se baseou, grava sozinho e mostra o aviso com
 * "Descartar"; se outro lugar mudou o texto depois, abre a faixa de conflito
 * (a mesma do 409), com o texto daqui na tela.
 */
function recoverDraft(data: Note) {
  if (!canEdit.value) return
  const draft = readNoteDraft(data.id)
  const decision = draftDecision(draft, serverText.value)
  if (decision === 'none') return
  if (decision === 'stale' || !draft) {
    clearNoteDraft(data.id)
    return
  }
  title.value = draft.title
  content.value = draft.content
  editor.value?.commands.setContent(draft.content, { emitUpdate: false })
  void nextTick(resizeTitle)
  if (decision === 'conflict') {
    conflict.value = data
    return
  }
  recovered.value = { server: data }
  markDirty()
}

/** "Descartar" do aviso: volta ao texto do servidor de antes da recuperação. */
function discardRecovered() {
  const info = recovered.value
  recovered.value = null
  if (!info || hydratedId.value !== info.server.id) return
  const before = { title: info.server.title ?? '', content: info.server.content ?? '' }
  title.value = before.title
  content.value = before.content
  editor.value?.commands.setContent(before.content, { emitUpdate: false })
  void nextTick(resizeTitle)
  clearNoteDraft(info.server.id)
  // O rascunho já foi gravado: grava o texto de antes de volta.
  if (before.title !== serverText.value.title || before.content !== serverText.value.content) markDirty()
}

/**
 * Invariante do rascunho: existe enquanto o título ou o texto da tela difere
 * do último que o servidor confirmou (`serverText`). Escrito 400 ms depois da
 * última mudança e, na hora, ao esconder a aba, ao fechar, ao trocar de nota e
 * ao sair da tela. Com a faixa de conflito aberta a base é `CONFLICT_BASE`:
 * reabrir pergunta de novo em vez de gravar por cima da outra versão.
 */
let draftTimer: ReturnType<typeof setTimeout> | null = null
function persistDraftNow() {
  if (draftTimer) clearTimeout(draftTimer)
  draftTimer = null
  const id = hydratedId.value
  if (!id || !canEdit.value) return
  const text = { title: title.value, content: content.value }
  const server = serverText.value
  if (text.title === server.title && text.content === server.content) clearNoteDraft(id)
  else writeNoteDraft(id, text, conflict.value ? CONFLICT_BASE : textHash(server))
}
watch([title, content, serverText, conflict], () => {
  if (draftTimer) clearTimeout(draftTimer)
  draftTimer = setTimeout(persistDraftNow, 400)
})
const onDraftVisibility = () => {
  if (document.visibilityState === 'hidden') persistDraftNow()
}

// Só hidrata quando chega uma nota diferente da que já está na tela: sem isso,
// um refetch em background sobrescreveria o que está sendo digitado.
watch([note, editor], ([data]) => {
  if (!data || !editor.value || hydratedId.value === data.id) return
  hydrate(data)
})

function resizeTitle() {
  const el = titleEl.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}

function onTitleInput() {
  resizeTitle()
  markDirty()
}

function addTag() {
  const value = newTag.value.trim()
  if (!value || tags.value.includes(value)) return
  tags.value.push(value)
  newTag.value = ''
  markDirty()
}

function removeTag(tag: string) {
  tags.value = tags.value.filter((item) => item !== tag)
  markDirty()
}

function setMeta(field: 'emoji' | 'noteColor' | 'coverImage', value: string) {
  if (field === 'emoji') emoji.value = value
  if (field === 'noteColor') noteColor.value = value
  if (field === 'coverImage') coverImage.value = value
  markDirty()
}

async function handleTogglePin() {
  if (!noteId.value || pinning.value) return
  pinning.value = true
  const previous = isPinned.value
  isPinned.value = !previous
  try {
    const pinned = await notesService.togglePin(noteId.value)
    // Fixar muda o `updatedAt` da nota: a próxima gravação vai com a base
    // nova, senão o servidor responde 409 ao primeiro caractere digitado.
    if (pinned?.updatedAt) baseUpdatedAt.value = pinned.updatedAt
    void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
    success(isPinned.value ? 'Nota fixada' : 'Nota desafixada')
  } catch (err) {
    isPinned.value = previous
    showError(getApiErrorMessage(err, 'Não foi possível fixar a nota'))
  } finally {
    pinning.value = false
  }
}

async function runImprove() {
  confirmImprove.value = false
  const text = editor.value?.getText().trim()
  if (!text) {
    showError('Escreva algo antes de melhorar com IA')
    return
  }
  improving.value = true
  try {
    const response = await aiService.improve(
      text,
      'Melhore clareza, estrutura e tom mantendo o sentido original.',
    )
    // Um único passo de histórico: Ctrl+Z devolve o texto original inteiro.
    editor.value?.chain().focus().setContent(response.text).run()
    content.value = editor.value?.getHTML() ?? response.text
    markDirty()
    success('Texto melhorado. Ctrl+Z desfaz.')
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível melhorar o texto'))
  } finally {
    improving.value = false
  }
}

/** Vai para a lixeira na hora; o aviso tem Desfazer, que reabre a nota. */
async function handleDelete() {
  if (!noteId.value) return
  const id = noteId.value
  if (await trash({ id, title: title.value }, { onUndone: () => void router.push(`/notes/${id}`) })) {
    clearNoteDraft(id)
    await router.push('/notes')
  }
}

/** Versão restaurada pelo Histórico: o editor recarrega com ela, mantendo o nível de acesso de quem está aqui. */
function onVersionRestored(restored: Note) {
  clearNoteDraft(restored.id)
  hydratedId.value = null
  hydrate({ ...(note.value ?? restored), ...restored, accessLevel: accessLevel.value }, { recoverDraft: false })
}

function exportPdf() {
  void printNote({ title: title.value, html: content.value, emoji: emoji.value, updatedAt: note.value?.updatedAt })
}

// ── Ações da toolbar fixa do header ──────────────────────────────────────────
// A toolbar dá as opções fáceis sem exigir "/". Com texto selecionado, o link
// é editado no bubble menu; sem seleção (e no celular), pelo prompt de sempre.
// A imagem abre o seletor de arquivos e sobe para o Drive.
function toolbarLink() {
  const ed = editor.value
  if (!ed) return
  if (!ed.state.selection.empty && !phone.value) {
    ui.linkRequest += 1
    return
  }
  const previous = ed.getAttributes('link').href ?? ''
  const url = window.prompt('Endereço do link:', previous)
  if (url === null) return
  const href = url.trim()
  const chain = ed.chain().focus().extendMarkRange('link')
  if (!href) chain.unsetLink().run()
  else if (ed.state.selection.empty && !ed.isActive('link')) {
    chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run()
  } else chain.setLink({ href }).run()
}

function toolbarImage() {
  const ed = editor.value
  if (ed) editorActions.pickImage(ed.state.selection.from)
}

function toolbarTable() {
  editor.value?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
}

/**
 * Atalhos da página inteira (não só do corpo do editor): Ctrl+S grava na hora,
 * Ctrl+F busca, Ctrl+H (ou Ctrl+Alt+F) busca e substitui, Ctrl+K edita o link
 * da seleção e Ctrl+/ abre a ajuda. Com outro diálogo aberto, nada disso.
 */
function onKeydown(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.defaultPrevented) return
  const key = event.key.toLowerCase()
  if (key === 's') {
    event.preventDefault()
    void flush()
    return
  }
  if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
  if (key === 'f' && !event.shiftKey) {
    event.preventDefault()
    openFind(event.altKey)
  } else if (key === 'h' && !event.altKey && !event.shiftKey) {
    event.preventDefault()
    openFind(true)
  } else if (key === '/') {
    event.preventDefault()
    shortcutsOpen.value = true
  } else if (key === 'k' && editor.value?.view.hasFocus() && canEdit.value) {
    event.preventDefault()
    toolbarLink()
  }
}

/**
 * Link de edição (`/notes/:id?invite=<token>`): o usuário já está logado (o
 * guard garantiu). Resgata o acesso e limpa a query para não re-resgatar.
 */
async function claimInviteIfAny() {
  const token = route.query.invite
  if (typeof token !== 'string' || !token) return
  try {
    await notesService.claimLink(token)
    await router.replace({ path: route.path, query: {} })
    await refetch()
    void queryClient.invalidateQueries({ queryKey: noteKeys.lists })
    success('Acesso concedido. Agora você pode editar esta nota.')
  } catch (err) {
    showError(getApiErrorMessage(err, 'Não foi possível usar o convite'))
  }
}

/**
 * A view é reaproveitada entre `/notes/:id` (o RouterView não tem `key`).
 * "Nova nota" pelo Ctrl K com outra nota aberta mantinha o título e o texto da
 * anterior, e a primeira gravação criava uma cópia ou gravava por cima. Antes
 * de trocar, grava o que estava pendente; depois, recomeça do zero.
 */
onBeforeRouteUpdate(async (to, from) => {
  if (to.params.id !== from.params.id) await flush()
})

watch(routeId, (id, previous) => {
  if (id === previous) return
  // A troca `new` -> id é a própria nota nova sendo criada: segue igual.
  if (savedId.value && id === savedId.value) return
  // O que não chegou ao servidor da nota que sai fica no rascunho dela.
  persistDraftNow()
  recovered.value = null
  savedId.value = null
  hydratedId.value = null
  conflict.value = null
  title.value = ''
  content.value = ''
  tags.value = []
  folderId.value = null
  emoji.value = ''
  noteColor.value = ''
  coverImage.value = ''
  isPinned.value = false
  accessLevel.value = 'OWNER'
  baseUpdatedAt.value = null
  serverText.value = { title: '', content: '' }
  syncOriginal()
  editor.value?.commands.setContent('', { emitUpdate: false })
  // Nota já em cache: o vigia de `note` pode ter hidratado ANTES deste reset
  // (os dois rodam na mesma troca de rota). Hidrata de novo para não ficar vazia.
  const current = note.value
  if (id !== 'new' && current && current.id === id) hydrate(current)
  if (id === 'new') void nextTick(() => titleEl.value?.focus())
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pagehide', persistDraftNow)
  document.addEventListener('visibilitychange', onDraftVisibility)
  if (routeId.value === 'new') void nextTick(() => titleEl.value?.focus())
  void claimInviteIfAny()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pagehide', persistDraftNow)
  document.removeEventListener('visibilitychange', onDraftVisibility)
  // Saiu da tela (inclusive sem rede, com a gravação falhando): o texto fica.
  persistDraftNow()
  if (blurTimer) clearTimeout(blurTimer)
  cancelAnimationFrame(tocRaf)
  // Saiu da nota com o teclado aberto: a tab bar não pode ficar presa fora.
  showTabbar('note-editor')
})
</script>

<template>
  <!--
    No modo imersivo a página é teleportada para o body: o conteúdo da rota vive
    dentro do main do shell, que cria contexto de empilhamento próprio, e nenhum
    z-index daqui de dentro passa por cima da topbar.
  -->
  <Teleport to="body" :disabled="!immersive">
  <div class="note-layout">
  <!-- Lista ao lado do editor (spec notas-a-vista, B6): tela larga, fora do imersivo. -->
  <NoteSideList v-if="sideListShown" :active-id="noteId" @collapse="setSideList(false)" />
  <div ref="pageEl" class="note-page" :class="{ 'note-page--immersive': immersive }">
    <!-- Região fixa: header + toolbar não rolam com o conteúdo. -->
    <div class="note-topbar glass">
      <NoteHeader
        :save-state="saveState"
        :saved-at="savedAt"
        :save-message="saveMessage"
        :is-pinned="isPinned"
        :pinning="pinning"
        :immersive="immersive"
        :is-new="!noteId"
        :can-share="isOwner && !!noteId"
        :can-pin="isOwner && !!noteId"
        :read-only="readOnly"
        @back="router.push('/notes')"
        @retry="retrySave()"
        @toggle-pin="handleTogglePin"
        @toggle-immersive="toggleImmersive"
        @share="shareOpen = true"
      >
        <template #lead>
          <button
            v-if="!sideListShown && wideEnough && !phone && !immersive"
            type="button"
            class="note-head-btn"
            aria-label="Mostrar lista de notas"
            title="Mostrar lista de notas"
            data-testid="note-side-open"
            @click="setSideList(true)"
          >
            <PanelLeftOpen :size="17" aria-hidden="true" />
          </button>
        </template>
        <template #tools>
          <NoteToc v-if="showToc && !tocAsRail" variant="menu" :items="toc" :active-id="activeHeading" @go="scrollToHeading" />
          <button
            v-if="noteId && !phone"
            type="button"
            class="note-head-btn"
            aria-label="Histórico de versões"
            title="Histórico de versões"
            data-testid="note-history-open"
            @click="historyOpen = true"
          >
            <History :size="17" aria-hidden="true" />
          </button>
        </template>
        <template #actions>
          <NoteMetaMenu
            :emoji="emoji"
            :note-color="noteColor"
            :cover-image="coverImage"
            :can-delete="isOwner && !!noteId"
            :can-edit="canEdit"
            :improving="improving"
            @update:emoji="setMeta('emoji', $event)"
            @update:note-color="setMeta('noteColor', $event)"
            @update:cover-image="setMeta('coverImage', $event)"
            @improve="confirmImprove = true"
            @remove="handleDelete"
            @history="historyOpen = true"
            @export-pdf="exportPdf"
            @find="openFind(false)"
            @copy-markdown="copyMarkdown"
            @download-markdown="downloadMarkdown"
            @shortcuts="shortcutsOpen = true"
          />
        </template>
      </NoteHeader>

      <!-- Toolbar só quando pode editar; o slash menu continua funcionando. No
           celular ela mora acima do teclado (NoteKeyboardBar). -->
      <div v-if="editor && !isLoading && !isError && canEdit && !phone" class="note-toolbar-row">
        <NoteToolbar
          :editor="editor"
          @insert="openMenu('slash')"
          @link="toolbarLink"
          @image="toolbarImage"
          @table="toolbarTable"
          @find="openFind(false)"
        />
      </div>
    </div>

    <div class="note-body">
    <NoteFindBar
      v-if="editor"
      ref="findBar"
      v-model:open="findOpen"
      v-model:replace="replaceOpen"
      :editor="editor"
      :read-only="!canEdit"
    />
    <div ref="scrollEl" class="note-scroll" @scroll.passive="trackActiveHeading">
      <div v-if="conflict" class="note-conflict" role="alert">
        <p>
          <strong>Esta nota mudou em outro lugar enquanto você escrevia.</strong>
          O seu texto continua aqui. Escolha qual versão fica.
        </p>
        <div class="note-conflict__actions">
          <button type="button" class="note-conflict__btn note-conflict__btn--primary" @click="keepMine">
            Manter a minha
          </button>
          <button type="button" class="note-conflict__btn" @click="useTheirs">Usar a do servidor</button>
        </div>
      </div>
      <div v-else-if="recovered" class="note-recovered" role="status" data-testid="note-recovered">
        <p>Recuperamos o texto que não tinha sido salvo.</p>
        <button type="button" class="note-recovered__btn" @click="discardRecovered">Descartar</button>
        <button type="button" class="note-recovered__close" aria-label="Fechar o aviso" @click="recovered = null">
          <X :size="14" aria-hidden="true" />
        </button>
      </div>

      <div v-if="isLoading" class="note-paper">
        <Skeleton type="text" :lines="2" />
        <Skeleton type="block" height="360px" />
      </div>

      <EmptyState
        v-else-if="openError"
        class="note-paper"
        :title="openError.kind === 'server' ? 'Não deu para abrir a nota' : openError.title"
        :description="openError.description"
        :data-load-error="openError.kind"
      >
        <template #action>
          <button
            type="button"
            class="note-retry"
            @click="openError.action === 'retry' ? refetch() : router.push('/notes')"
          >
            {{ openError.actionLabel }}
          </button>
        </template>
      </EmptyState>

      <div v-else class="note-grid">
      <article class="note-paper">
        <img v-if="coverImage" :src="coverImage" alt="" class="note-cover" />

        <div class="note-title-row">
          <span v-if="emoji" class="note-title-emoji" aria-hidden="true">{{ emoji }}</span>
          <textarea
            ref="titleEl"
            v-model="title"
            class="note-title"
            rows="1"
            placeholder="Sem título"
            aria-label="Título da nota"
            :readonly="!canEdit"
            @input="onTitleInput"
            @keydown.enter.prevent="editor?.commands.focus('start')"
          />
        </div>

        <div class="note-props">
          <div class="note-props__folder">
            <AppSelect
              v-model="folderId"
              :items="folderItems"
              placeholder="Sem pasta"
              label="Pasta"
              density="compact"
              :disabled="!canEdit"
              @update:model-value="markDirty()"
            />
          </div>

          <div class="note-tags">
            <span v-for="tag in tags" :key="tag" class="note-tag">
              {{ tag }}
              <button
                v-if="canEdit"
                type="button"
                :aria-label="`Remover tag ${tag}`"
                @click="removeTag(tag)"
              >
                <X :size="11" />
              </button>
            </span>
            <div v-if="canEdit" class="note-tag-add">
              <input
                v-model="newTag"
                type="text"
                placeholder="Nova tag"
                aria-label="Adicionar tag"
                @keydown.enter.prevent="addTag"
              />
              <button type="button" aria-label="Adicionar tag" @click="addTag">
                <Plus :size="12" />
              </button>
            </div>
          </div>
        </div>

        <div
          v-if="editorLoadFailed"
          class="note-editor-error"
          role="alert"
          data-testid="note-editor-load-error"
        >
          <p>Não deu para carregar o editor. Nada foi alterado na nota.</p>
          <button type="button" class="note-retry" @click="retryEditorLoad()">Tentar de novo</button>
        </div>
        <div
          v-else
          class="note-prose"
          :style="noteColor ? { '--note-accent': noteColor } : undefined"
          :class="{ 'note-prose--accent': !!noteColor, 'note-prose--starters': showStarters }"
        >
          <EditorContent v-if="editor" :editor="editor" />
          <Skeleton v-else type="block" height="240px" />
        </div>
        <!-- Nota vazia: começar por um modelo ou importar (spec notas-a-vista, B3). -->
        <section v-if="showStarters" class="note-starters" data-testid="note-starters" aria-label="Comece com um modelo">
          <p class="note-starters__label">Comece com um modelo</p>
          <div class="note-starters__list">
            <button
              v-for="template in NOTE_TEMPLATES"
              :key="template.id"
              type="button"
              class="note-starter"
              :data-testid="`note-starter-${template.id}`"
              @click="useTemplate(template)"
            >
              <component :is="TEMPLATE_ICON[template.id]" :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="note-starter__text">
                <span class="note-starter__name">{{ template.label }}</span>
                <span class="note-starter__desc">{{ template.description }}</span>
              </span>
            </button>
            <button type="button" class="note-starter" data-testid="note-starter-import" @click="importInput?.click()">
              <FileUp :size="16" :stroke-width="1.8" aria-hidden="true" />
              <span class="note-starter__text">
                <span class="note-starter__name">Importar arquivo</span>
                <span class="note-starter__desc">.md ou .docx vira esta nota</span>
              </span>
            </button>
          </div>
          <p class="note-starters__hint">
            Ou comece a escrever. Digite <kbd>/</kbd> para ver todos os blocos.
          </p>
          <input
            ref="importInput"
            type="file"
            class="note-starters__file"
            accept=".md,.markdown,.txt,.docx,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            tabindex="-1"
            aria-hidden="true"
            @change="onImportPicked"
          />
        </section>
        <NoteBacklinks v-if="noteId" :note-id="noteId" />
      </article>
      <aside v-if="tocAsRail" class="note-toc-rail">
        <NoteToc variant="rail" :items="toc" :active-id="activeHeading" @go="scrollToHeading" />
      </aside>
      </div>
    </div>
    </div>

    <footer v-if="editor && !isLoading && !isError && !keyboardBarActive" class="note-footer" data-testid="note-footer">
      <span>{{ stats.label }}</span>
      <span class="note-footer__sep" aria-hidden="true">·</span>
      <span>{{ charLabel }}</span>
      <!-- Atalhos à vista (spec notas-a-vista, B4): cada um funciona com clique. -->
      <div v-if="!phone" class="note-hints" role="group" aria-label="Atalhos da nota" data-testid="note-hints">
        <template v-if="canEdit">
          <button type="button" class="note-hint" data-testid="note-hint-slash" title="Menu de blocos" @click="openMenu('slash')">
            <kbd>/</kbd> blocos
          </button>
          <button type="button" class="note-hint" data-testid="note-hint-mention" title="Mencionar pessoa" @click="openMenu('mention')">
            <kbd>@</kbd> pessoa
          </button>
          <button type="button" class="note-hint" data-testid="note-hint-task" title="Ligar a uma tarefa" @click="openMenu('task')">
            <kbd>#</kbd> tarefa
          </button>
          <button type="button" class="note-hint" data-testid="note-hint-note" title="Ligar a outra nota" @click="openMenu('note')">
            <kbd>[[</kbd> nota
          </button>
        </template>
        <button type="button" class="note-hint" data-testid="note-hint-switcher" title="Ir para outra nota" @click="switcher?.open()">
          <kbd>{{ modKey }} P</kbd> ir para nota
        </button>
        <button type="button" class="note-hint" data-testid="note-hint-shortcuts" title="Todos os atalhos" @click="shortcutsOpen = true">
          <kbd>{{ modKey }} /</kbd> atalhos
        </button>
      </div>
    </footer>

    <template v-if="canEdit">
      <NoteBubbleMenu :editor="editor" :link-request="ui.linkRequest" />
      <NoteSuggestMenu :state="menus.slash" @hover="menus.slash.index = $event" :width="320" hint />
      <NoteSuggestMenu :state="menus.mention" @hover="menus.mention.index = $event" />
      <NoteSuggestMenu :state="menus.task" @hover="menus.task.index = $event" :width="360" />
      <NoteSuggestMenu :state="menus.note" @hover="menus.note.index = $event" :width="340" />
      <NoteSuggestMenu :state="menus.emoji" @hover="menus.emoji.index = $event" :width="260" />
      <!-- A alça aparece no hover e arrasta com o mouse; no toque ela só
           atrapalhava o cursor (aparecia ao tocar e não arrastava). -->
      <DragHandle v-if="editor && !phone" :editor="editor" class="note-drag" :on-node-change="onHandleNode">
        <!-- "+" cria uma linha abaixo com o menu de blocos (spec notas-a-vista, B2). -->
        <button
          type="button"
          class="note-drag__add"
          aria-label="Adicionar bloco abaixo"
          title="Adicionar bloco abaixo"
          data-testid="note-drag-add"
          draggable="false"
          @mousedown.prevent
          @click="addBelowHandle"
        >
          <Plus :size="15" aria-hidden="true" />
        </button>
        <span class="note-drag__grip" title="Arrastar para mover">
          <GripVertical :size="15" aria-hidden="true" />
        </span>
      </DragHandle>
      <NoteKeyboardBar
        v-if="phone && editor && !isLoading && !isError"
        :editor="editor"
        :active="keyboardBarActive"
        @link="toolbarLink"
        @image="toolbarImage"
      />
      <NoteInsertDialog :dialog="ui.dialog" :submit="submitDialog" @close="ui.dialog = null" />
    </template>

    <NoteShortcutsDialog v-model="shortcutsOpen" />

    <ConfirmDialog
      v-model="confirmImprove"
      title="Melhorar com IA"
      message="A IA vai reescrever o conteúdo inteiro da nota. Você pode desfazer com Ctrl+Z depois."
      confirm-label="Melhorar"
      @confirm="runImprove"
    />

    <NoteShareDialog v-model="shareOpen" :note-id="noteId" />
    <NoteHistoryDialog
      v-if="noteId"
      v-model="historyOpen"
      :note-id="noteId"
      :current-title="title"
      :current-content="content"
      :can-restore="canEdit"
      :before-restore="flush"
      @restored="onVersionRestored"
    />
    <NoteQuickSwitcher ref="switcher" />
  </div>
  </div>
  </Teleport>
</template>

<style scoped>
/* Conflito: o texto daqui fica e a pessoa escolhe. Tom âmbar de aviso, sem
   tinta forte; os botões têm 44 px no toque. */
.note-conflict {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 16px;
  max-width: 760px;
  margin: 12px auto 0;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--warn) 45%, var(--border));
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--warn) 9%, var(--surface));
  color: var(--text);
  font-size: 13.5px;
}

.note-conflict p {
  flex: 1 1 280px;
  margin: 0;
  line-height: 1.45;
}

.note-conflict__actions {
  display: flex;
  gap: 8px;
}

.note-conflict__btn {
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}

.note-conflict__btn--primary {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--accent-fg);
}

@media (pointer: coarse) {
  .note-conflict__btn {
    min-height: 44px;
  }
}

/* Texto recuperado do rascunho local: aviso discreto, neutro (não é erro). */
.note-recovered {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 760px;
  margin: 12px auto 0;
  padding: 6px 6px 6px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 13px;
}
.note-recovered p {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  line-height: 1.4;
}
.note-recovered__btn,
.note-recovered__close {
  flex: none;
  min-height: 32px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}
.note-recovered__btn {
  padding: 0 10px;
}
.note-recovered__close {
  display: grid;
  place-items: center;
  width: 32px;
  color: var(--text-3);
}
.note-recovered__btn:hover,
.note-recovered__close:hover {
  background: var(--surface-3, var(--surface));
}
@media (pointer: coarse) {
  .note-recovered__btn,
  .note-recovered__close {
    min-height: 44px;
  }
  .note-recovered__close {
    width: 44px;
  }
}

/*
 * A nota é o container de scroll: `.note-topbar` fica fora do fluxo de rolagem
 * e `.note-scroll` rola por baixo. Assim o header + toolbar ficam SEMPRE fixos,
 * sem depender do scroll do shell (que varia entre command/focus/canvas).
 */
.note-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
}

.note-topbar {
  flex-shrink: 0;
  z-index: 20;
  border-bottom: 1px solid var(--border);
}

.note-toolbar-row {
  display: flex;
  align-items: center;
  padding: 4px 16px 8px;
  overflow-x: auto;
  scrollbar-width: none;
}

.note-toolbar-row::-webkit-scrollbar {
  display: none;
}

/* Corpo: a busca flutua no canto de cima dele; a nota rola por baixo. */
.note-body {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.note-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 40px 24px 25vh;
}

/*
 * Coluna de leitura: ~72 caracteres por linha (o `ch` da fonte do corpo).
 * Com o sumário, a grade abre uma coluna à direita do papel sem tirá-lo do
 * centro; o sumário gruda no topo enquanto a nota rola.
 */
.note-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 72ch) minmax(0, 1fr);
}

.note-grid > .note-paper {
  grid-column: 2;
}

.note-paper {
  width: 100%;
  max-width: 72ch;
  margin: 0 auto;
}

.note-toc-rail {
  grid-column: 3;
  align-self: start;
  position: sticky;
  top: 16px;
  width: 220px;
  max-height: calc(100vh - 200px);
  margin-left: 40px;
  display: flex;
}

/* Rodapé: palavras, tempo de leitura e caracteres. Fica à esquerda: o canto
   de baixo à direita é do mascote (src/CLAUDE.md, "Canto do mascote"). */
.note-footer {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 16px;
  padding-right: calc(16px + var(--launcher-clearance, 0px));
  border-top: 1px solid var(--border);
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  /* Os atalhos saem pela largura do PRÓPRIO rodapé (com a lista ao lado ele
     tem 760 px numa tela de 1280), não pela da janela. */
  container: note-footer / inline-size;
}

.note-footer > span {
  white-space: nowrap;
}

.note-page--immersive .note-footer {
  border-top-color: transparent;
  opacity: 0.6;
}

.note-editor-error {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 14px;
  border: 1px solid color-mix(in srgb, var(--err) 40%, var(--border));
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--err) 7%, var(--surface));
  color: var(--text);
  font-size: 13.5px;
}

.note-editor-error p {
  flex: 1 1 240px;
  margin: 0;
}

/*
 * Imersivo cobre a janela inteira em vez de tentar esconder o shell por fora:
 * a nota não sabe (nem deveria saber) qual das três variantes de shell está
 * ativa, e um overlay próprio funciona igual nas três.
 */
.note-page--immersive {
  position: fixed;
  inset: 0;
  z-index: 150;
  background: var(--bg);
}

/* No imersivo a barra do topo desbota e reaparece ao aproximar o ponteiro. */
.note-page--immersive .note-topbar {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  background: color-mix(in srgb, var(--bg) 82%, transparent);
  border-bottom-color: transparent;
  opacity: 0.16;
  transition: opacity var(--motion) var(--motion-ease);
}

.note-page--immersive .note-topbar:hover,
.note-page--immersive .note-topbar:focus-within {
  opacity: 1;
  border-bottom-color: var(--border);
}

.note-page--immersive .note-scroll {
  padding-top: 88px;
}

@media (prefers-reduced-motion: reduce) {
  .note-page--immersive .note-topbar {
    transition-duration: 1ms;
  }
}

.note-cover {
  width: 100%;
  height: 180px;
  margin-bottom: 28px;
  object-fit: cover;
  border-radius: var(--radius-lg);
}

.note-title-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.note-title-emoji {
  font-size: 38px;
  line-height: 1.15;
}

.note-title {
  flex: 1;
  padding: 0;
  overflow: hidden;
  background: transparent;
  border: none;
  color: var(--text);
  font-family: inherit;
  font-size: var(--text-title-large, 34px);
  font-weight: 680;
  letter-spacing: -0.028em;
  line-height: 1.15;
  resize: none;
}

.note-title:focus {
  outline: none;
}

.note-title::placeholder {
  color: var(--text-4);
}

/* Pasta e tags numa linha discreta, sem cara de formulário (spec notas-a-vista, B7). */
.note-props {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 10px;
  margin: 12px 0 28px;
}

.note-props__folder {
  flex: 0 0 auto;
  width: 190px;
  max-width: 190px;
}

.note-props__folder :deep(.app-select__trigger) {
  background: transparent;
  border-color: transparent;
  color: var(--text-2);
}

.note-props__folder :deep(.app-select__trigger:hover),
.note-props__folder :deep(.app-select__trigger[data-state='open']) {
  background: var(--surface-2);
  border-color: var(--border);
}

.note-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.note-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 6px 3px 9px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 999px;
  color: var(--text-2);
  font-size: 11.5px;
}

.note-tag button {
  display: inline-flex;
  padding: 2px;
  background: transparent;
  border: none;
  border-radius: 50%;
  color: var(--text-3);
  cursor: pointer;
}

.note-tag button:hover {
  background: var(--surface-3);
  color: var(--text);
}

.note-tag-add {
  display: inline-flex;
  align-items: center;
}

.note-tag-add input {
  width: 92px;
  padding: 4px 8px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 999px;
  color: var(--text);
  font-family: inherit;
  font-size: 11.5px;
}

.note-tag-add input:hover {
  background: var(--surface-2);
}

.note-tag-add input:focus {
  outline: none;
  background: transparent;
  border-color: var(--accent);
}

.note-tag-add button {
  display: inline-flex;
  margin-left: -24px;
  padding: 3px;
  background: transparent;
  border: none;
  color: var(--text-3);
  cursor: pointer;
}

/* Faixa da cor escolhida para a nota, à esquerda do corpo. */
.note-prose--accent {
  padding-left: 16px;
  border-left: 3px solid var(--note-accent);
}

.note-retry {
  padding: 8px 14px;
  background: var(--accent);
  border: none;
  border-radius: var(--radius-sm);
  color: var(--accent-fg);
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

/* Alça do bloco: "+" (linha nova com o menu) e a pegada de arrastar. */
.note-drag {
  display: flex;
  align-items: center;
  gap: 1px;
  height: 24px;
  margin-right: 4px;
}

.note-drag__add,
.note-drag__grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 24px;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-4);
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.note-drag__add {
  cursor: pointer;
}

.note-drag__grip {
  width: 18px;
  cursor: grab;
}

.note-drag__add:hover,
.note-drag__grip:hover {
  background: var(--surface-2);
  color: var(--text-2);
}

.note-drag__add:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* Lista ao lado + página da nota. */
.note-layout {
  display: flex;
  height: 100%;
  min-height: 0;
}

.note-layout > .note-page {
  flex: 1;
  min-width: 0;
}

/* Botões que a nota põe no topo (lista, histórico): a mesma régua do topo. */
.note-head-btn {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.note-head-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.note-head-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* Nota vazia: começar por um modelo (B3). Os modelos ficam logo abaixo da
   primeira linha: a altura mínima do editor volta quando entra texto. */
.note-prose--starters :deep(.ProseMirror) {
  min-height: 0;
}

.note-starters {
  margin-top: 28px;
}

.note-starters__label {
  margin: 0 0 10px;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
}

.note-starters__list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 8px;
}

.note-starter {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-height: 56px;
  padding: 10px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  color: var(--text-2);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease);
}

.note-starter svg {
  flex-shrink: 0;
  margin-top: 1px;
  color: var(--accent-ink);
}

.note-starter:hover {
  background: var(--surface-2);
  border-color: var(--border-strong);
}

.note-starter:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.note-starter__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.note-starter__name {
  color: var(--text);
  font-size: 13.5px;
  font-weight: 600;
}

.note-starter__desc {
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.35;
}

.note-starters__hint {
  margin: 14px 0 0;
  color: var(--text-3);
  font-size: 13px;
}

.note-starters__hint kbd,
.note-hint kbd {
  display: inline-flex;
  align-items: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-bottom-width: 2px;
  border-radius: 4px;
  color: var(--text-2);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}

.note-starters__file {
  display: none;
}

/* Atalhos à vista no rodapé (B4). */
.note-hints {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  min-width: 0;
  overflow: hidden;
}

.note-hint {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 7px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-3);
  font-family: inherit;
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.note-hint:hover {
  background: var(--surface-2);
  color: var(--text);
}

.note-hint:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* Rodapé estreito: primeiro saem "ir para nota" e "atalhos" (seguem no Ctrl P,
   na lista ao lado e no "…"), depois as ligações, e por fim os atalhos todos.
   Nunca cortados pela metade embaixo do mascote. A medida é a caixa de
   conteúdo (já sem o canto do mascote); as seis dicas pedem ~520 px e a
   contagem de uma nota comum ~290 px (até ~330 nas grandes). */
@container note-footer (max-width: 859px) {
  .note-hint:nth-last-child(-n + 2) {
    display: none;
  }
}

@container note-footer (max-width: 639px) {
  .note-hint:not(:first-child) {
    display: none;
  }
}

@container note-footer (max-width: 469px) {
  .note-hints {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .note-drag__add,
  .note-drag__grip,
  .note-head-btn,
  .note-starter,
  .note-hint {
    transition-duration: 1ms;
  }
}

@media (max-width: 720px) {
  .note-scroll {
    padding: 24px 16px 25vh;
  }
  .note-title {
    font-size: 26px;
  }
}

/* Celular: título e metadados mais enxutos, o texto começa mais alto. A pasta
   divide a linha com as tags em vez de ocupar 200px fixos, e os campos têm
   16px (abaixo disso o iOS dá zoom na página ao focar). */
@media (max-width: 640px) {
  .note-scroll {
    padding: 16px 14px 25vh;
  }

  .note-title-row {
    gap: 8px;
  }

  .note-title-emoji {
    font-size: 26px;
  }

  .note-title {
    font-size: 23px;
    letter-spacing: -0.02em;
  }

  .note-props {
    flex-wrap: nowrap;
    gap: 8px;
    margin: 10px 0 16px;
    padding-bottom: 12px;
  }

  .note-props__folder {
    flex: 0 1 50%;
    width: auto;
    min-width: 0;
    max-width: 50%;
  }

  .note-tags {
    flex: 1 1 auto;
    min-width: 0;
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: none;
  }

  .note-tags::-webkit-scrollbar {
    display: none;
  }

  .note-tag {
    flex: none;
  }

  .note-tag button {
    position: relative;
  }

  /* 44px de alvo no "x" da tag sem engordar o chip. */
  .note-tag button::after {
    content: '';
    position: absolute;
    inset: -14px -10px;
  }

  .note-tag-add {
    flex: none;
  }

  .note-tag-add input {
    width: 110px;
    height: 36px;
    font-size: 16px;
  }
}
</style>
