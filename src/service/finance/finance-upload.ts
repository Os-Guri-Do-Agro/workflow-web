import axios from 'axios'
import { confirmFile } from './finance-service'
import type { FinanceFileRef, UploadTicket } from './finance-types'

/**
 * Envio de arquivo do financeiro (nota fiscal ou anexo de lançamento), upload
 * direto assinado (spec central/02, F10):
 *   1. `upload-url` cria o `FinanceFile` PENDING e devolve `{ fileId, uploadUrl, headers }`;
 *   2. o navegador faz o PUT direto no storage com os headers devolvidos;
 *   3. `confirm` confere o objeto real (existe, tamanho e tipo) e o marca READY.
 *
 * O PUT vai num axios CRU, sem os interceptores do app: o nosso JWT nunca vai
 * para o storage, e um 401 de lá não pode derrubar a sessão no meio do envio.
 */
const rawHttp = axios.create()

/** Teto por arquivo (espelho do servidor; a regra de verdade é dele). */
export const FINANCE_MAX_FILE_BYTES = 10 * 1024 * 1024
export const FINANCE_MAX_FILES_PER_NOTE = 5

const EXT_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  xml: 'application/xml',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
}

/** `accept` do seletor de arquivo. */
export const FINANCE_ACCEPT = '.pdf,.xml,.jpg,.jpeg,.png,application/pdf,application/xml,text/xml,image/jpeg,image/png'

export function extOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i >= 0 ? name.slice(i + 1).toLowerCase() : ''
}

/** Tipo que vai para a API: o do navegador quando bate com a extensão, senão o da extensão. */
export function mimeOf(file: File): string {
  const byExt = EXT_MIME[extOf(file.name)]
  const t = (file.type || '').toLowerCase()
  if (t === 'text/xml' && byExt === 'application/xml') return 'text/xml'
  if (byExt && (t === byExt || !t)) return byExt
  return t || byExt || 'application/octet-stream'
}

/**
 * Recusa local de conveniência (antes de gastar rede): devolve a frase do
 * problema, ou null se o arquivo pode ir. O servidor confere de novo no
 * `confirm`, inclusive o conteúdo (um .exe renomeado para .pdf é recusado lá).
 */
export function fileProblem(file: File): string | null {
  const ext = extOf(file.name)
  if (!EXT_MIME[ext]) return `"${file.name}" não é PDF, XML, JPG ou PNG.`
  if (file.size === 0) return `"${file.name}" está vazio.`
  if (file.size > FINANCE_MAX_FILE_BYTES) return `"${file.name}" passa de 10 MB.`
  return null
}

export class UploadCanceled extends Error {
  constructor() {
    super('Envio cancelado.')
  }
}

export async function uploadFinanceFile(
  file: File,
  ticket: (meta: { name: string; mimeType: string; size: number }) => Promise<UploadTicket>,
  opts: { onProgress?: (percent: number) => void; signal?: AbortSignal } = {},
): Promise<FinanceFileRef> {
  const mimeType = mimeOf(file)
  const t = await ticket({ name: file.name, mimeType, size: file.size })
  if (opts.signal?.aborted) throw new UploadCanceled()
  try {
    await rawHttp.put(t.uploadUrl, file, {
      headers: { 'Content-Type': mimeType, ...(t.headers ?? {}) },
      signal: opts.signal,
      onUploadProgress: (event) => {
        if (!opts.onProgress) return
        // 95 no fim da transferência: ainda falta o servidor conferir o arquivo.
        opts.onProgress(event.total ? Math.min(95, Math.round((event.loaded / event.total) * 95)) : 60)
      },
    })
  } catch (error) {
    if (axios.isCancel(error) || opts.signal?.aborted) throw new UploadCanceled()
    throw new Error(`Não deu para enviar "${file.name}". Confira a conexão e tente de novo.`)
  }
  const confirmed = await confirmFile(t.fileId)
  opts.onProgress?.(100)
  return {
    id: confirmed?.id ?? t.fileId,
    name: confirmed?.name ?? file.name,
    mimeType: confirmed?.mimeType ?? mimeType,
    size: confirmed?.size ?? file.size,
  }
}
