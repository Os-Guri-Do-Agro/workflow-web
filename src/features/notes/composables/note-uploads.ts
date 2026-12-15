import { reactive } from 'vue'
import type { Editor } from '@tiptap/core'
import driveService, { type DriveFile } from '@/service/drive/drive-service'
import { getApiErrorMessage } from '@/service/api'
import { namePastedFiles } from '@/utils/clipboard-files'
import { previewUrlFor } from '@/features/drive/composables/usePreviewUrl'
import { checkNoteUpload } from '../note-upload-rules'

/**
 * Imagem e arquivo colados, soltos ou escolhidos na nota (spec notas-v2,
 * item 5) sobem para o Drive que já existe, no espaço PESSOAL da pessoa, na
 * pasta "Arquivos das notas" (criada na primeira vez; sem ela, a raiz). Nenhuma
 * rota nova: é o mesmo `driveService.upload` do Drive (multipart até 8 MB,
 * URL assinada acima disso).
 *
 * Enquanto sobe, o nó já está no texto com `uploadId` (que não vai para o HTML
 * gravado) e a NodeView mostra a prévia local e o progresso daqui. Terminou:
 * o nó ganha `src`/`driveId`. Falhou: o nó sai e o erro aparece com a frase
 * do servidor.
 */

export const NOTES_FOLDER_NAME = 'Arquivos das notas'

/** Progresso (0 a 100) por envio em andamento. */
export const uploadProgress = reactive(new Map<string, number>())
/** Prévia local (blob:) por envio, até a imagem do Drive carregar. */
export const uploadPreview = reactive(new Map<string, string>())

let folderPromise: Promise<string | null> | null = null

function notesFolder(): Promise<string | null> {
  folderPromise ??= (async () => {
    try {
      const folders = await driveService.listFolders()
      const found = folders.find((f) => !f.companyId && !f.parentId && f.name === NOTES_FOLDER_NAME)
      if (found) return found.id
      const created = await driveService.createFolder({ name: NOTES_FOLDER_NAME })
      return created.id
    } catch {
      // Sem pasta, sobe na raiz do Pessoal: não vale perder o envio por isso.
      folderPromise = null
      return null
    }
  })()
  return folderPromise
}

function newId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `up-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** Posição atual do nó do envio (o texto muda enquanto ele sobe). */
function findUpload(editor: Editor, uploadId: string): { pos: number; attrs: Record<string, unknown> } | null {
  let hit: { pos: number; attrs: Record<string, unknown> } | null = null
  editor.state.doc.descendants((node, pos) => {
    if (hit) return false
    if (node.attrs?.uploadId === uploadId) hit = { pos, attrs: node.attrs as Record<string, unknown> }
    return !hit
  })
  return hit
}

function settle(editor: Editor, uploadId: string, patch: Record<string, unknown> | null) {
  if (editor.isDestroyed) return
  const hit = findUpload(editor, uploadId)
  if (!hit) return
  const tr = editor.state.tr
  if (patch) tr.setNodeMarkup(hit.pos, undefined, { ...hit.attrs, ...patch, uploadId: null })
  else {
    // A imagem que falhou estava sozinha na linha: a linha sai junto.
    const $pos = tr.doc.resolve(hit.pos)
    const alone = $pos.parent.type.name === 'paragraph' && $pos.parent.childCount === 1 && $pos.depth > 0
    if (alone) tr.delete($pos.before(), $pos.after())
    else tr.delete(hit.pos, hit.pos + 1)
  }
  // A troca de "subindo" para "pronto" não é passo de desfazer.
  tr.setMeta('addToHistory', false)
  editor.view.dispatch(tr)
}

export interface UploadReporter {
  error: (message: string) => void
}

async function finalUrl(file: DriveFile): Promise<string> {
  if (file.previewUrl) {
    // Prende a URL da listagem para a NodeView reaproveitar sem pedir outra.
    previewUrlFor(file.id, file.previewUrl)
    return file.previewUrl
  }
  return driveService.fileUrl(file.id)
}

/**
 * Insere os arquivos no texto (imagem como bloco de imagem; outro arquivo como
 * chip) e sobe cada um. `pos` nulo = no cursor.
 */
export function uploadIntoNote(editor: Editor, raw: File[], pos: number | null, report: UploadReporter) {
  const files = namePastedFiles(raw)
  const accepted: Array<{ file: File; kind: 'image' | 'file'; uploadId: string }> = []
  for (const file of files) {
    const check = checkNoteUpload(file)
    if (check.error) {
      report.error(check.error)
      continue
    }
    accepted.push({ file, kind: check.kind, uploadId: newId() })
  }
  if (!accepted.length || editor.isDestroyed) return

  const at = Math.min(pos ?? editor.state.selection.from, editor.state.doc.content.size)
  const images: Array<Record<string, unknown>> = []
  const chips: Array<Record<string, unknown>> = []
  for (const { file, kind, uploadId } of accepted) {
    uploadProgress.set(uploadId, 0)
    if (kind === 'image') {
      uploadPreview.set(uploadId, URL.createObjectURL(file))
      images.push({ type: 'image', attrs: { src: null, alt: '', uploadId } })
    } else {
      chips.push(
        { type: 'noteFile', attrs: { name: file.name, size: file.size, mime: file.type || null, uploadId } },
        { type: 'text', text: ' ' },
      )
    }
  }
  // Só arquivos: chips no meio do texto. Com imagem: cada imagem numa linha
  // própria (num parágrafo vazio, o Tiptap troca o parágrafo por ela) e os
  // arquivos juntos numa linha depois.
  const content = images.length
    ? [
        ...images.map((image) => ({ type: 'paragraph', content: [image] })),
        ...(chips.length ? [{ type: 'paragraph', content: chips.slice(0, -1) }] : []),
      ]
    : chips
  editor.chain().focus().insertContentAt(at, content).run()

  for (const { file, kind, uploadId } of accepted) {
    void (async () => {
      try {
        const folderId = await notesFolder()
        const saved = await driveService.upload(file, { companyId: null, folderId }, (p) => uploadProgress.set(uploadId, p))
        if (kind === 'image') {
          const src = await finalUrl(saved)
          settle(editor, uploadId, { src, driveId: saved.id })
        } else {
          settle(editor, uploadId, { driveId: saved.id, name: saved.name, size: saved.size, mime: saved.mimeType })
        }
      } catch (err) {
        settle(editor, uploadId, null)
        report.error(getApiErrorMessage(err, `Não deu para enviar "${file.name}". Tente de novo.`))
      } finally {
        uploadProgress.delete(uploadId)
        const blob = uploadPreview.get(uploadId)
        // A prévia local fica até a imagem do Drive ter tempo de carregar.
        if (blob) setTimeout(() => {
          URL.revokeObjectURL(blob)
          uploadPreview.delete(uploadId)
        }, 20000)
      }
    })()
  }
}

/** Abre o seletor de arquivos do sistema (precisa vir de um gesto da pessoa). */
export function pickFiles(accept: string, multiple: boolean, onPick: (files: File[]) => void) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.multiple = multiple
  input.style.position = 'fixed'
  input.style.left = '-9999px'
  input.addEventListener('change', () => {
    const files = Array.from(input.files ?? [])
    input.remove()
    if (files.length) onPick(files)
  })
  // Sem escolher (cancelou): o input some no próximo foco da janela.
  window.addEventListener('focus', () => setTimeout(() => input.remove(), 1000), { once: true })
  document.body.appendChild(input)
  input.click()
}
