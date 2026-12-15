import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch, type Ref } from 'vue'
import { Editor, VueNodeViewRenderer } from '@tiptap/vue-3'
import { useQueryClient } from '@tanstack/vue-query'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { usePeopleDirectory } from '@/composables/usePeopleDirectory'
import { recentTaskIds, useTaskPicker, type FlatTask } from '@/composables/useTaskPicker'
import { taskKey, matchesTaskKey } from '@/features/tasks/task-key'
import notesService from '@/service/notes/notes-service'
import { useToast } from '@/composables/useToast'
import { buildNoteExtensions, type NoteMenus } from '../extensions/note-extensions'
import { createSuggestState, fold, type MenuEntry } from '../extensions/suggestion'
import type { PendingTrigger, SlashActions } from '../extensions/slash-command'
import { openMenu, type MenuTrigger } from '../extensions/open-menu'
import { parseVideoUrl } from '../extensions/video'
import { presentEmoji, searchEmojis } from '../extensions/emoji-search'
import { noteKeys } from './useNotes'
import { pickFiles, uploadIntoNote } from './note-uploads'
import NoteImageView from '../components/nodes/NoteImageView.vue'
import NoteFileView from '../components/nodes/NoteFileView.vue'
import NoteCodeBlockView from '../components/nodes/NoteCodeBlockView.vue'
import NoteCalloutView from '../components/nodes/NoteCalloutView.vue'
import NoteVideoView from '../components/nodes/NoteVideoView.vue'
import NoteTocBlockView from '../components/nodes/NoteTocBlockView.vue'
import NoteChipView from '../components/nodes/NoteChipView.vue'
import type { NoteListItem } from '../types'

type HeavyModule = typeof import('../extensions/heavy-entry')

let heavyPromise: Promise<HeavyModule> | null = null

/**
 * KaTeX e a lista de emojis num pedaço à parte (~900 KB sem minificar). A
 * busca começa quando a tela da nota monta, junto com a leitura da nota, e o
 * editor nasce quando os dois chegam. Falhou (rede, deploy novo): a tela
 * mostra o erro com "Tentar de novo" e NADA é gravado, porque um editor sem
 * as fórmulas apagaria as fórmulas da nota ao salvar.
 */
export function loadNoteHeavy(): Promise<HeavyModule> {
  heavyPromise ??= import('../extensions/heavy-entry').catch((err) => {
    heavyPromise = null
    throw err
  })
  return heavyPromise
}

export interface TocItem {
  id: string
  level: number
  text: string
  pos: number
}

export type NoteDialog =
  | { kind: 'video'; pos: number }
  | { kind: 'imageUrl'; pos: number }
  | { kind: 'math'; mathKind: 'inline' | 'block'; pos: number; latex: string; editing: boolean }

export interface NoteEditorUi {
  dialog: NoteDialog | null
  /** Sobe a cada pedido de editar o link (Ctrl+K); o bubble menu escuta. */
  linkRequest: number
}

interface NoteEditorOptions {
  placeholder?: string
  /** Id da nota aberta (fica fora da busca do "[["). */
  noteId?: Ref<string | null>
  /** Recebe o HTML a cada alteração feita pelo usuário. */
  onUpdate?: (html: string) => void
}

const POPULAR_EMOJIS = ['+1', 'heart', 'tada', 'white_check_mark', 'fire', 'eyes', 'rocket', 'bulb']
const LIMIT = 8

function rank(text: string, q: string): number {
  const t = fold(text)
  if (t.startsWith(q)) return 3
  if (t.split(/\s+/).some((w) => w.startsWith(q))) return 2
  return t.includes(q) ? 1 : 0
}

/**
 * Configuração única do editor de notas. A LISTA de extensões é a de
 * `extensions/note-extensions.ts` (a mesma do teste de compatibilidade); aqui
 * entram as peças de tela: menus, busca de pessoas, tarefas e notas, NodeViews,
 * envio de arquivo e as ações do "/".
 */
export function useNoteEditor(options: NoteEditorOptions = {}) {
  const queryClient = useQueryClient()
  const workspace = useWorkspaceStore()
  const toast = useToast()
  void loadNoteHeavy().catch(() => {})

  const editor = shallowRef<Editor>()
  const loadFailed = ref(false)
  let disposed = false

  const menus: NoteMenus = {
    slash: reactive(createSuggestState('note-slash-menu', 'Inserir bloco', 'Nenhum bloco com esse nome')),
    mention: reactive(createSuggestState('note-mention-menu', 'Mencionar pessoa', 'Ninguém com esse nome na empresa')),
    task: reactive(createSuggestState('note-task-menu', 'Ligar a uma tarefa', 'Nenhuma tarefa encontrada')),
    note: reactive(createSuggestState('note-link-menu', 'Ligar a uma nota', 'Nenhuma nota com esse título')),
    emoji: reactive(createSuggestState('note-emoji-menu', 'Inserir emoji')),
  }
  const ui = reactive<NoteEditorUi>({ dialog: null, linkRequest: 0 })
  const toc = shallowRef<TocItem[]>([])
  const pending = reactive<PendingTrigger>({ value: '' })

  // O gatilho escrito pelo "/" vale para UMA abertura do menu DELE: some quando
  // esse menu fecha, ou em 4 s se ele nem chegou a abrir.
  const pendingMenu: Record<Exclude<PendingTrigger['value'], ''>, (typeof menus)['emoji']> = {
    emoji: menus.emoji,
    task: menus.task,
    note: menus.note,
    mention: menus.mention,
  }
  for (const [kind, state] of Object.entries(pendingMenu)) {
    watch(
      () => state.open,
      (open) => {
        if (!open && pending.value === kind) pending.value = ''
      },
    )
  }
  let pendingTimer: ReturnType<typeof setTimeout> | null = null
  watch(
    () => pending.value,
    (kind) => {
      if (pendingTimer) clearTimeout(pendingTimer)
      if (!kind) return
      pendingTimer = setTimeout(() => {
        if (pending.value === kind && !pendingMenu[kind].open) pending.value = ''
      }, 4000)
    },
  )

  // ── Fontes de busca ─────────────────────────────────────────────────────────
  const people = usePeopleDirectory()
  const companyId = computed(() => workspace.activeCompanyId ?? null)
  const picker = useTaskPicker(companyId)
  watch(
    () => menus.task.open,
    (open) => {
      if (open) picker.refresh()
    },
  )

  async function peopleEntries(query: string): Promise<MenuEntry[]> {
    if (!people.query.data.value) await people.query.suspense().catch(() => null)
    const list = (people.query.data.value ?? []) as Array<{ id: string; name: string; email?: string }>
    const q = fold(query.trim())
    return list
      .filter((p) => p.name)
      .map((p) => ({ p, score: q ? Math.max(rank(p.name, q), p.email && fold(p.email).startsWith(q) ? 1 : 0) : 1 }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name, 'pt-BR'))
      .slice(0, LIMIT)
      .map(({ p }) => ({
        key: p.id,
        label: p.name,
        description: p.email,
        leading: { kind: 'person' as const, id: p.id, name: p.name },
        payload: { id: p.id, label: p.name },
      }))
  }

  function taskEntry(t: FlatTask): MenuEntry {
    const company = workspace.activeCompany?.name ?? ''
    const key = taskKey(t, company)
    return {
      key: t.id,
      label: t.title,
      description: [key, t.parentTitle ? `em ${t.parentTitle}` : null, `${t.monthName} ${t.quarterLabel}`]
        .filter(Boolean)
        .join(' · '),
      leading: { kind: 'status', status: t.status },
      payload: { id: t.id, label: t.title, key, status: t.status, companyId: companyId.value },
    }
  }

  async function taskEntries(query: string): Promise<MenuEntry[]> {
    if (!companyId.value) return []
    if (!picker.tree.value) await picker.query.suspense().catch(() => null)
    const all = picker.flat.value
    const company = workspace.activeCompany?.name ?? ''
    const q = fold(query.trim())
    if (!q) {
      const recent = recentTaskIds(companyId.value)
        .map((id) => picker.byId.value.get(id))
        .filter((t): t is FlatTask => !!t)
      const mine = all.filter((t) => t.isMine && t.status !== 'DONE' && !recent.includes(t))
      return [...recent, ...mine].slice(0, LIMIT).map(taskEntry)
    }
    return all
      .map((t) => {
        const byKey = matchesTaskKey(taskKey(t, company), query) ? 4 : 0
        const score = Math.max(byKey, rank(t.title, q))
        // Concluída fica atrás de aberta com a mesma pontuação.
        return { t, score: score ? score * 2 - (t.status === 'DONE' ? 1 : 0) : 0 }
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, LIMIT)
      .map(({ t }) => taskEntry(t))
  }

  async function noteEntries(query: string): Promise<MenuEntry[]> {
    let list: NoteListItem[] = []
    try {
      list = await queryClient.fetchQuery({
        queryKey: noteKeys.list({}),
        queryFn: () => notesService.getNotes({}),
        staleTime: 1000 * 30,
      })
    } catch {
      return []
    }
    const current = options.noteId?.value ?? null
    const q = fold(query.trim())
    const candidates = list.filter((n) => n.id !== current)
    const picked = q
      ? candidates
          .map((n) => ({ n, score: rank(n.title || 'Sem título', q) }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .map((x) => x.n)
      : [...candidates].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    return picked.slice(0, LIMIT).map((n) => ({
      key: n.id,
      label: n.title || 'Sem título',
      description: n.preview ? n.preview.slice(0, 80) : undefined,
      leading: { kind: 'note' as const, emoji: n.emoji ?? null },
      payload: { id: n.id, label: n.title || 'Sem título' },
    }))
  }

  async function emojiEntries(query: string): Promise<MenuEntry[]> {
    const heavy = await loadNoteHeavy()
    const list = heavy.EMOJI_LIST
    const items = query.trim()
      ? searchEmojis(query, list, LIMIT)
      : POPULAR_EMOJIS.map((name) => list.find((e) => e.name === name)).filter((e): e is (typeof list)[number] => !!e)
    return items.map((e) => ({
      key: e.name,
      label: `:${e.shortcodes[0] ?? e.name}:`,
      leading: { kind: 'emoji' as const, char: presentEmoji(e.emoji ?? '') },
      payload: presentEmoji(e.emoji ?? ''),
    }))
  }

  // ── Ações do "/" e dos diálogos ───────────────────────────────────────────────
  const report = { error: (message: string) => toast.error(message) }

  const actions: SlashActions = {
    pickImage: (pos) =>
      pickFiles('image/png,image/jpeg,image/gif,image/webp,image/avif', true, (files) => {
        if (editor.value) uploadIntoNote(editor.value, files, pos, report)
      }),
    pickFile: (pos) =>
      pickFiles('', true, (files) => {
        if (editor.value) uploadIntoNote(editor.value, files, pos, report)
      }),
    promptImageUrl: (pos) => {
      ui.dialog = { kind: 'imageUrl', pos }
    },
    promptVideo: (pos) => {
      ui.dialog = { kind: 'video', pos }
    },
    editMath: (mathKind, pos) => {
      const node = editor.value?.state.doc.nodeAt(pos)
      const type = mathKind === 'block' ? 'blockMath' : 'inlineMath'
      const editing = node?.type.name === type
      ui.dialog = { kind: 'math', mathKind, pos, latex: editing ? String(node?.attrs.latex ?? '') : '', editing }
    },
  }

  /** "Inserir" do diálogo de vídeo: devolve a frase de erro ou `null`. */
  function insertVideo(url: string, pos: number): string | null {
    const parsed = parseVideoUrl(url)
    if (!parsed) return 'Cole um link do YouTube ou do Loom.'
    editor.value
      ?.chain()
      .focus()
      .insertContentAt(pos, { type: 'noteVideo', attrs: { provider: parsed.provider, videoId: parsed.id, start: parsed.start } })
      .run()
    return null
  }

  function insertImageUrl(url: string, pos: number): string | null {
    let parsed: URL
    try {
      parsed = new URL(url.trim())
    } catch {
      return 'Endereço inválido. Ele começa com https://'
    }
    if (parsed.protocol !== 'https:') return 'Use um endereço https://'
    editor.value?.chain().focus().insertContentAt(pos, { type: 'image', attrs: { src: parsed.href, alt: '' } }).run()
    return null
  }

  function saveMath(dialog: Extract<NoteDialog, { kind: 'math' }>, latex: string) {
    const ed = editor.value
    if (!ed) return
    const value = latex.trim()
    const { pos, mathKind, editing } = dialog
    const chain = ed.chain().focus()
    if (editing) {
      if (!value) chain.command(({ tr }) => {
        const node = tr.doc.nodeAt(pos)
        if (node) tr.delete(pos, pos + node.nodeSize)
        return true
      }).run()
      else if (mathKind === 'block') chain.updateBlockMath({ pos, latex: value }).run()
      else chain.updateInlineMath({ pos, latex: value }).run()
      return
    }
    if (!value) return
    if (mathKind === 'block') chain.insertBlockMath({ pos, latex: value }).run()
    else chain.insertInlineMath({ pos, latex: value }).run()
  }

  // ── NodeViews ─────────────────────────────────────────────────────────────────
  const views = {
    image: VueNodeViewRenderer(NoteImageView),
    file: VueNodeViewRenderer(NoteFileView),
    codeBlock: VueNodeViewRenderer(NoteCodeBlockView),
    callout: VueNodeViewRenderer(NoteCalloutView),
    video: VueNodeViewRenderer(NoteVideoView),
    toc: VueNodeViewRenderer(NoteTocBlockView),
    mention: VueNodeViewRenderer(NoteChipView),
    taskLink: VueNodeViewRenderer(NoteChipView),
    noteLink: VueNodeViewRenderer(NoteChipView),
  }

  async function create() {
    loadFailed.value = false
    let heavy: HeavyModule
    try {
      heavy = await loadNoteHeavy()
    } catch {
      if (!disposed) loadFailed.value = true
      return
    }
    if (disposed || editor.value) return
    editor.value = new Editor({
      content: '',
      editorProps: {
        attributes: { 'aria-label': 'Texto da nota', role: 'textbox', 'aria-multiline': 'true' },
      },
      extensions: buildNoteExtensions({
        heavy,
        placeholder: options.placeholder,
        menus,
        actions,
        pending,
        views,
        sources: { people: peopleEntries, tasks: taskEntries, notes: noteEntries, emojis: emojiEntries },
        onFiles: (ed, files, pos, html) => {
          // Excel e Word põem o texto E uma imagem dele: com HTML junto, cola o texto.
          if (html && /\S/.test(html.replace(/<[^>]*>/g, ''))) return
          uploadIntoNote(ed, files, pos, report)
        },
        onToc: (anchors) => {
          toc.value = anchors.map((a) => ({ id: a.id, level: a.level, text: a.textContent, pos: a.pos }))
        },
      }),
      onUpdate: ({ editor: instance }) => options.onUpdate?.(instance.getHTML()),
    })
  }

  onMounted(() => void create())
  onBeforeUnmount(() => {
    disposed = true
    if (pendingTimer) clearTimeout(pendingTimer)
    editor.value?.destroy()
  })

  /** Abre o menu "/", "@", "#" ou "[[" sem tecla (barra, "+" da alça, rodapé). */
  function openMenuFor(kind: MenuTrigger, after?: number) {
    if (editor.value) openMenu(editor.value, pending, kind, after)
  }

  return {
    editor,
    menus,
    ui,
    toc,
    loadFailed,
    retryLoad: create,
    openMenu: openMenuFor,
    actions,
    insertVideo,
    insertImageUrl,
    saveMath,
    taskById: picker.byId,
  }
}
