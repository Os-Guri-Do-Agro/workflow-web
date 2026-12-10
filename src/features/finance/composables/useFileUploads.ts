import { computed, onScopeDispose, ref } from 'vue'
import { getApiErrorMessage } from '@/service/api'
import {
  FINANCE_MAX_FILES_PER_NOTE,
  fileProblem,
  mimeOf,
  UploadCanceled,
  uploadFinanceFile,
} from '@/service/finance/finance-upload'
import type { FinanceFileRef, UploadTicket } from '@/service/finance/finance-types'

/**
 * Arquivos de um formulário do Financeiro (nota fiscal, anexo de lançamento).
 *
 * Cada arquivo sobe assim que entra (upload direto assinado + confirmação no
 * servidor), com progresso e erro POR ARQUIVO: tipo errado, tamanho ou recusa
 * do servidor no `confirm` (ex.: .exe renomeado para .pdf) marcam só aquele
 * arquivo, e o resto do formulário fica como está.
 *
 * `ticket` devolvendo `null` (lançamento novo, que ainda não tem id) deixa o
 * arquivo na fila (`queued`) até o `flush(ticket)` depois de criar.
 */
export type UploadStatus = 'queued' | 'uploading' | 'ready' | 'error'

export interface UploadItem {
  key: string
  name: string
  size: number
  mimeType: string
  /** Arquivo local (para tentar de novo e reenviar). */
  file?: File
  /** Já confirmado no servidor. */
  ref?: FinanceFileRef
  /** Já estava ligado à nota ou ao lançamento antes desta edição. */
  existing?: boolean
  status: UploadStatus
  progress: number
  error?: string
}

type TicketFn = (meta: { name: string; mimeType: string; size: number }) => Promise<UploadTicket>

let seq = 0

export function useFileUploads(options: { max?: number; ticket: () => TicketFn | null }) {
  const max = options.max ?? FINANCE_MAX_FILES_PER_NOTE
  const items = ref<UploadItem[]>([])
  const removedExisting = ref<string[]>([])
  const controllers = new Map<string, AbortController>()
  /** Aviso de quem passou do teto (some no próximo envio). */
  const notice = ref('')

  const patch = (key: string, p: Partial<UploadItem>) => {
    const i = items.value.findIndex((x) => x.key === key)
    if (i >= 0) items.value[i] = { ...items.value[i]!, ...p }
  }

  async function run(key: string, ticket: TicketFn) {
    const item = items.value.find((x) => x.key === key)
    if (!item?.file) return
    controllers.get(key)?.abort()
    const controller = new AbortController()
    controllers.set(key, controller)
    patch(key, { status: 'uploading', progress: 0, error: undefined, ref: undefined })
    try {
      const ref = await uploadFinanceFile(item.file, ticket, {
        signal: controller.signal,
        onProgress: (p) => patch(key, { progress: p }),
      })
      if (controller.signal.aborted) return
      patch(key, { status: 'ready', progress: 100, ref })
    } catch (error) {
      if (error instanceof UploadCanceled || controller.signal.aborted) return
      patch(key, {
        status: 'error',
        progress: 0,
        error: error instanceof Error && !('isAxiosError' in error)
          ? error.message
          : getApiErrorMessage(error, `O servidor recusou "${item.name}".`),
      })
    } finally {
      if (controllers.get(key) === controller) controllers.delete(key)
    }
  }

  /** Acrescenta arquivos (soltos, colados ou escolhidos). */
  function add(files: File[]) {
    notice.value = ''
    const live = items.value.filter((x) => x.status !== 'error' || x.existing).length
    const room = Math.max(0, max - live)
    if (files.length > room) {
      notice.value = room
        ? `Até ${max} arquivos por nota: ${files.length - room} ${files.length - room === 1 ? 'ficou' : 'ficaram'} de fora.`
        : `Até ${max} arquivos por nota. Remova um para trocar.`
    }
    const ticket = options.ticket()
    for (const file of files.slice(0, room)) {
      const key = `f${++seq}`
      const problem = fileProblem(file)
      items.value.push({
        key,
        name: file.name,
        size: file.size,
        mimeType: mimeOf(file),
        file,
        status: problem ? 'error' : ticket ? 'uploading' : 'queued',
        progress: 0,
        error: problem ?? undefined,
      })
      if (!problem && ticket) void run(key, ticket)
    }
  }

  function remove(key: string) {
    const item = items.value.find((x) => x.key === key)
    if (!item) return
    controllers.get(key)?.abort()
    controllers.delete(key)
    if (item.existing && item.ref) removedExisting.value.push(item.ref.id)
    items.value = items.value.filter((x) => x.key !== key)
    notice.value = ''
  }

  function retry(key: string) {
    const ticket = options.ticket()
    const item = items.value.find((x) => x.key === key)
    if (!item?.file || fileProblem(item.file)) return
    if (!ticket) return patch(key, { status: 'queued', error: undefined })
    void run(key, ticket)
  }

  /** O destino mudou (outra empresa): sobe de novo o que ainda não está ligado. */
  function restart() {
    const ticket = options.ticket()
    for (const item of items.value) {
      if (item.existing || !item.file || fileProblem(item.file)) continue
      if (ticket) void run(item.key, ticket)
      else {
        controllers.get(item.key)?.abort()
        patch(item.key, { status: 'queued', ref: undefined })
      }
    }
  }

  /** Sobe a fila (lançamento recém-criado) e espera todos terminarem. */
  async function flush(ticket: TicketFn) {
    const keys = items.value.filter((x) => x.status === 'queued' || (x.status === 'error' && x.file && !fileProblem(x.file))).map((x) => x.key)
    await Promise.all(keys.map((k) => run(k, ticket)))
  }

  function setExisting(files: FinanceFileRef[]) {
    for (const c of controllers.values()) c.abort()
    controllers.clear()
    removedExisting.value = []
    notice.value = ''
    items.value = files.map((f) => ({
      key: `e${f.id}`,
      name: f.name,
      size: f.size,
      mimeType: f.mimeType,
      ref: f,
      existing: true,
      status: 'ready' as const,
      progress: 100,
    }))
  }

  function reset() {
    setExisting([])
  }

  onScopeDispose(() => {
    for (const c of controllers.values()) c.abort()
  })

  const busy = computed(() => items.value.some((x) => x.status === 'uploading'))
  const failed = computed(() => items.value.filter((x) => x.status === 'error'))
  const queued = computed(() => items.value.filter((x) => x.status === 'queued'))
  /** Arquivos novos prontos (vão no `fileIds`). */
  const newIds = computed(() => items.value.filter((x) => !x.existing && x.status === 'ready' && x.ref).map((x) => x.ref!.id))
  /** Quantos ficam ligados ao salvar (existentes + novos prontos). */
  const keptCount = computed(() => items.value.filter((x) => x.status === 'ready').length)

  return { items, notice, max, add, remove, retry, restart, flush, setExisting, reset, busy, failed, queued, newIds, keptCount, removedExisting }
}
