import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import notesService from '@/service/notes/notes-service'
import { getApiErrorMessage } from '@/service/api'
import { undoToast } from '@/composables/ux'
import { useToast } from '@/composables/useToast'
import type {
  NoteFilters,
  NoteFolder,
  NoteFolderInput,
  NoteFolderNode,
  NoteListItem,
} from '../types'
import type { NoteTrashItem } from '../organize-types'

export const noteKeys = {
  all: ['notes'] as const,
  lists: ['notes', 'list'] as const,
  list: (filters: NoteFilters) => ['notes', 'list', filters] as const,
  detail: (id: string) => ['notes', 'detail', id] as const,
  folders: ['notes', 'folders'] as const,
  /** Lixeira (spec notas-v2, item 13). */
  trash: ['notes', 'trash'] as const,
  /** Histórico de uma nota (item 12). */
  versions: (id: string) => ['notes', 'versions', id] as const,
  version: (id: string, versionId: string) => ['notes', 'versions', id, versionId] as const,
  /** "Mencionada em" (item 14). */
  backlinks: (id: string) => ['notes', 'backlinks', id] as const,
}

export function useNotesList(filters: MaybeRefOrGetter<NoteFilters>) {
  const current = computed(() => toValue(filters))

  return useQuery({
    queryKey: computed(() => noteKeys.list(current.value)),
    queryFn: () => notesService.getNotes(current.value),
    staleTime: 1000 * 30,
    // Mantém a lista anterior visível enquanto a busca nova carrega, em vez de
    // piscar skeleton a cada tecla.
    placeholderData: (previous) => previous,
  })
}

export function useNoteFolders() {
  return useQuery({
    queryKey: noteKeys.folders,
    queryFn: () => notesService.getFolders(),
    staleTime: 1000 * 60 * 2,
  })
}

/**
 * Monta a árvore a partir da lista plana e soma o total de cada subárvore.
 * Pasta cujo `parentId` aponta para uma pasta inexistente é tratada como raiz,
 * para nunca sumir da UI por causa de dado inconsistente.
 */
export function buildFolderTree(folders: NoteFolder[]): NoteFolderNode[] {
  const byId = new Map<string, NoteFolderNode>()
  for (const folder of folders) {
    byId.set(folder.id, { ...folder, children: [], totalNotes: folder._count?.notes ?? 0, depth: 0 })
  }

  const roots: NoteFolderNode[] = []
  for (const node of byId.values()) {
    const parent = node.parentId ? byId.get(node.parentId) : undefined
    if (parent && parent.id !== node.id) parent.children.push(node)
    else roots.push(node)
  }

  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' })

  // Profundidade e soma acumulada, com proteção contra ciclo (o backend não
  // valida ciclo em `parentId`, então uma pasta pode ser ancestral de si mesma).
  const visited = new Set<string>()
  const resolve = (node: NoteFolderNode, depth: number): number => {
    if (visited.has(node.id)) {
      node.children = []
      return node.totalNotes
    }
    visited.add(node.id)
    node.depth = depth
    node.children.sort((a, b) => collator.compare(a.name, b.name))
    for (const child of node.children) node.totalNotes += resolve(child, depth + 1)
    return node.totalNotes
  }

  roots.sort((a, b) => collator.compare(a.name, b.name))
  for (const root of roots) resolve(root, 0)
  return roots
}

export function useNoteMutations() {
  const queryClient = useQueryClient()

  const invalidateLists = () => queryClient.invalidateQueries({ queryKey: noteKeys.lists })
  const invalidateFolders = () => queryClient.invalidateQueries({ queryKey: noteKeys.folders })

  /** Atualiza um item em todas as listas em cache, sem esperar refetch. */
  const patchInLists = (id: string, patch: Partial<NoteListItem>) => {
    queryClient.setQueriesData<NoteListItem[]>({ queryKey: noteKeys.lists }, (old) =>
      old?.map((note) => (note.id === id ? { ...note, ...patch } : note)),
    )
  }

  const togglePin = useMutation({
    mutationFn: (note: NoteListItem) => notesService.togglePin(note.id),
    onMutate: async (note) => {
      await queryClient.cancelQueries({ queryKey: noteKeys.lists })
      const previous = !!note.isPinned
      patchInLists(note.id, { isPinned: !previous })
      return { id: note.id, previous }
    },
    onError: (_err, _note, context) => {
      if (context) patchInLists(context.id, { isPinned: context.previous })
    },
    // A ordenação de fixadas é do servidor, então revalida ao terminar.
    onSettled: invalidateLists,
  })

  const moveToFolder = useMutation({
    mutationFn: ({ id, folderId }: { id: string; folderId: string | null }) =>
      notesService.updateNote(id, { folderId }),
    onMutate: async ({ id, folderId }) => {
      await queryClient.cancelQueries({ queryKey: noteKeys.lists })
      const snapshot = queryClient.getQueriesData<NoteListItem[]>({ queryKey: noteKeys.lists })
      patchInLists(id, { folderId })
      return { snapshot }
    },
    onError: (_err, _vars, context) => {
      context?.snapshot.forEach(([key, data]) => queryClient.setQueryData(key, data))
    },
    onSettled: () => Promise.all([invalidateLists(), invalidateFolders()]),
  })

  /** Manda para a lixeira (a API só carimba `deletedAt`; volta por 30 dias). */
  const removeNote = useMutation({
    mutationFn: (id: string) => notesService.deleteNote(id),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: noteKeys.detail(id) })
      return Promise.all([
        invalidateLists(),
        invalidateFolders(),
        queryClient.invalidateQueries({ queryKey: noteKeys.trash }),
      ])
    },
  })

  const createFolder = useMutation({
    mutationFn: (input: NoteFolderInput) => notesService.createFolder(input),
    onSuccess: invalidateFolders,
  })

  const updateFolder = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<NoteFolderInput> }) =>
      notesService.updateFolder(id, input),
    onSuccess: invalidateFolders,
  })

  const removeFolder = useMutation({
    mutationFn: (id: string) => notesService.deleteFolder(id),
    // Excluir pasta solta as notas dela, então a listagem também muda.
    onSuccess: () => Promise.all([invalidateFolders(), invalidateLists()]),
  })

  return {
    togglePin,
    moveToFolder,
    removeNote,
    createFolder,
    updateFolder,
    removeFolder,
  }
}

// ─── Lixeira (spec notas-v2, item 13) ──────────────────────────────────────

/** As minhas notas na lixeira. `enabled` para só buscar com a visão aberta. */
export function useNoteTrash(enabled: MaybeRefOrGetter<boolean> = true) {
  return useQuery({
    queryKey: noteKeys.trash,
    queryFn: () => notesService.getTrash(),
    enabled: computed(() => toValue(enabled)),
    staleTime: 1000 * 30,
  })
}

/**
 * Ações da lixeira com o padrão da casa (spec central/09, X3): apagar some na
 * hora e oferece "Desfazer" por 6 s (Ctrl+Z também); restaurar idem; só
 * "Apagar de vez" pede confirmação, na tela.
 *
 * O editor usa o mesmo `trash` (com `onUndone` para voltar à nota).
 */
export function useNoteTrashActions() {
  const queryClient = useQueryClient()
  const { error: showError, success } = useToast()

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: noteKeys.lists }),
      queryClient.invalidateQueries({ queryKey: noteKeys.folders }),
      queryClient.invalidateQueries({ queryKey: noteKeys.trash }),
    ])

  /** Tira a nota das listas em cache (devolve o retrato para voltar). */
  const hideInLists = async (id: string) => {
    await queryClient.cancelQueries({ queryKey: noteKeys.lists })
    const snapshot = queryClient.getQueriesData<NoteListItem[]>({ queryKey: noteKeys.lists })
    queryClient.setQueriesData<NoteListItem[]>({ queryKey: noteKeys.lists }, (old) =>
      old?.filter((n) => n.id !== id),
    )
    return () => snapshot.forEach(([key, data]) => queryClient.setQueryData(key, data))
  }

  const hideInTrash = async (id: string) => {
    await queryClient.cancelQueries({ queryKey: noteKeys.trash })
    const before = queryClient.getQueryData<NoteTrashItem[]>(noteKeys.trash)
    queryClient.setQueryData<NoteTrashItem[]>(noteKeys.trash, (old) => old?.filter((n) => n.id !== id))
    return () => queryClient.setQueryData(noteKeys.trash, before)
  }

  /** "Nota movida para a lixeira" com Desfazer. Devolve false se a API recusou. */
  async function trash(
    note: { id: string; title?: string | null },
    options: { onUndone?: () => void } = {},
  ): Promise<boolean> {
    const rollback = await hideInLists(note.id)
    try {
      await notesService.deleteNote(note.id)
    } catch (err) {
      rollback()
      showError(getApiErrorMessage(err, 'Não foi possível mover a nota para a lixeira'))
      return false
    }
    queryClient.removeQueries({ queryKey: noteKeys.detail(note.id) })
    void refresh()
    undoToast({
      message: 'Nota movida para a lixeira',
      description: note.title?.trim() || 'Sem título',
      undo: async () => {
        await notesService.restoreNote(note.id)
        await refresh()
        options.onUndone?.()
      },
    })
    return true
  }

  /** Tira da lixeira, com Desfazer (que manda de volta). */
  async function restore(note: { id: string; title?: string | null }): Promise<boolean> {
    const rollback = await hideInTrash(note.id)
    try {
      await notesService.restoreNote(note.id)
    } catch (err) {
      rollback()
      showError(getApiErrorMessage(err, 'Não foi possível restaurar a nota'))
      return false
    }
    void refresh()
    undoToast({
      message: 'Nota restaurada',
      description: note.title?.trim() || 'Sem título',
      undo: async () => {
        await notesService.deleteNote(note.id)
        await refresh()
      },
    })
    return true
  }

  /** Apaga de vez (sem volta: a tela confirma antes). */
  async function purge(notes: { id: string }[]): Promise<number> {
    let done = 0
    let failure: unknown = null
    for (const note of notes) {
      try {
        await notesService.deleteNotePermanently(note.id)
        done++
      } catch (err) {
        failure ??= err
      }
    }
    await refresh()
    if (failure) {
      showError(getApiErrorMessage(failure, 'Não foi possível apagar de vez'))
    } else if (done) {
      success(done === 1 ? 'Nota apagada de vez' : `${done} notas apagadas de vez`)
    }
    return done
  }

  return { trash, restore, purge }
}

// ─── Histórico e menções ───────────────────────────────────────────────────

/** Versões de uma nota (sem o conteúdo). */
export function useNoteVersions(noteId: MaybeRefOrGetter<string | null | undefined>, enabled: MaybeRefOrGetter<boolean> = true) {
  const id = computed(() => toValue(noteId) ?? '')
  return useQuery({
    queryKey: computed(() => noteKeys.versions(id.value)),
    queryFn: () => notesService.getVersions(id.value),
    enabled: computed(() => !!id.value && toValue(enabled)),
    staleTime: 1000 * 10,
  })
}

/** Uma versão com o conteúdo (para a prévia). */
export function useNoteVersion(
  noteId: MaybeRefOrGetter<string | null | undefined>,
  versionId: MaybeRefOrGetter<string | null | undefined>,
) {
  const id = computed(() => toValue(noteId) ?? '')
  const vid = computed(() => toValue(versionId) ?? '')
  return useQuery({
    queryKey: computed(() => noteKeys.version(id.value, vid.value)),
    queryFn: () => notesService.getVersion(id.value, vid.value),
    enabled: computed(() => !!id.value && !!vid.value),
    // Versão não muda: guardada a sessão inteira.
    staleTime: Infinity,
  })
}

/** "Mencionada em": notas que a pessoa lê e que ligam a esta. */
export function useNoteBacklinks(noteId: MaybeRefOrGetter<string | null | undefined>) {
  const id = computed(() => toValue(noteId) ?? '')
  return useQuery({
    queryKey: computed(() => noteKeys.backlinks(id.value)),
    queryFn: () => notesService.getBacklinks(id.value),
    enabled: computed(() => !!id.value),
    staleTime: 1000 * 30,
  })
}
