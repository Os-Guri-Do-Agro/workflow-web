/**
 * "Exportar PDF" da nota (spec notas-v2-deliciosa, item 18): a impressão do
 * navegador com CSS próprio (`styles/note-print.css`). "Salvar como PDF" no
 * diálogo de impressão é o PDF; o nome sugerido é o título da nota.
 *
 * Uso (menu da nota):
 *
 *   import { printNote } from '../note-print'
 *   printNote({ title, html: content, emoji, author: note.createdBy?.name, updatedAt: note.updatedAt })
 *
 * O HTML passa pelo DOMPurify (o mesmo sanitizador da nota pública) antes de
 * entrar na página.
 */
import DOMPurify from 'dompurify'
import '@/features/notes/styles/note-content.css'
import './styles/note-print.css'

export interface PrintableNote {
  title: string
  html: string
  emoji?: string | null
  author?: string | null
  updatedAt?: string | null
}

const ROOT_CLASS = 'note-print-root'
const BODY_CLASS = 'note-printing'

/** Nome de arquivo sugerido pelo "Salvar como PDF" (o navegador usa o `document.title`). */
export function printFileName(title: string): string {
  const clean = (title || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()
  return clean.slice(0, 120) || 'Nota'
}

/** Linha de apoio do cabeçalho: autor e data, só o que existir. */
export function printMetaLine(note: Pick<PrintableNote, 'author' | 'updatedAt'>, now = new Date()): string {
  const parts: string[] = []
  if (note.author) parts.push(note.author)
  if (note.updatedAt) {
    const d = new Date(note.updatedAt)
    if (!Number.isNaN(d.getTime())) {
      parts.push(`Atualizada em ${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`)
    }
  }
  parts.push(`Exportada do Nevo em ${now.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`)
  return parts.join(' · ')
}

/** Espera as imagens carregarem (senão saem em branco no PDF), com teto. */
function imagesReady(root: HTMLElement, timeoutMs = 4000): Promise<void> {
  const pending = [...root.querySelectorAll('img')].filter((img) => !img.complete)
  if (!pending.length) return Promise.resolve()
  return Promise.race([
    Promise.all(
      pending.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          }),
      ),
    ).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ])
}

let active: (() => void) | null = null

/**
 * Monta a página de impressão, abre o diálogo do navegador e limpa tudo no
 * `afterprint`. Chamar de novo antes de terminar substitui a anterior.
 */
export async function printNote(note: PrintableNote): Promise<void> {
  if (typeof document === 'undefined') return
  active?.()

  const root = document.createElement('div')
  root.className = ROOT_CLASS
  root.setAttribute('data-testid', 'note-print-root')

  const head = document.createElement('header')
  head.className = 'note-print-head'
  const h1 = document.createElement('h1')
  h1.className = 'note-print-title'
  if (note.emoji) {
    const emoji = document.createElement('span')
    emoji.className = 'note-print-emoji'
    emoji.textContent = note.emoji
    h1.append(emoji)
  }
  h1.append(document.createTextNode(note.title?.trim() || 'Sem título'))
  const meta = document.createElement('p')
  meta.className = 'note-print-meta'
  meta.textContent = printMetaLine(note)
  head.append(h1, meta)

  const body = document.createElement('div')
  body.className = 'note-prose note-print-body'
  body.innerHTML = DOMPurify.sanitize(note.html ?? '')

  root.append(head, body)
  document.body.append(root)
  document.body.classList.add(BODY_CLASS)
  const previousTitle = document.title
  document.title = printFileName(note.title)

  const media = window.matchMedia?.('print')
  const cleanup = () => {
    if (active !== cleanup) return
    active = null
    root.remove()
    document.body.classList.remove(BODY_CLASS)
    document.title = previousTitle
    window.removeEventListener('afterprint', cleanup)
    media?.removeEventListener?.('change', onMedia)
  }
  const onMedia = (event: MediaQueryListEvent) => {
    if (!event.matches) cleanup()
  }
  active = cleanup
  window.addEventListener('afterprint', cleanup)
  media?.addEventListener?.('change', onMedia)

  await imagesReady(root)
  window.print()
}
