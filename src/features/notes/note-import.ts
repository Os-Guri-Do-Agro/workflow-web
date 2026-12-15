/**
 * Importar `.md` e `.docx` arrastando para a lista (spec notas-v2-deliciosa,
 * item 18).
 *
 * - Markdown vira HTML pelo MESMO caminho do editor: um editor sem tela com a
 *   lista única de extensões (`buildNoteExtensions`) e o `@tiptap/markdown`
 *   (o que o "Baixar .md" usa na volta). Checklist, tabela, código e título
 *   chegam como a nota grava.
 * - `.docx` passa pelo `mammoth` (BSD-2) e depois pelo mesmo editor, que
 *   normaliza o HTML para o que a nota sabe guardar. Imagens do Word NÃO vêm
 *   (iriam para o banco em base64): a tela avisa quantas ficaram de fora.
 * - Tudo por import dinâmico: a lista não carrega editor nem mammoth até a
 *   pessoa soltar um arquivo.
 *
 * As regras puras (tipo, tamanho, título) ficam no topo, testadas em
 * `scripts/harness/notas-organizar.test.mjs`.
 */

export type ImportKind = 'markdown' | 'docx'

/** Teto por arquivo: texto de nota, não acervo. */
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024

const MD_EXT = /\.(md|markdown|mdown|mkd|txt)$/i
const DOCX_EXT = /\.docx$/i
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

export interface ImportCheck {
  kind: ImportKind | null
  error: string | null
}

/** Dá para importar? Tipo pelo nome (o navegador nem sempre sabe o MIME do .md). */
export function checkImport(file: { name: string; type: string; size: number }): ImportCheck {
  const name = file.name || 'arquivo'
  const kind: ImportKind | null = DOCX_EXT.test(name) || file.type === DOCX_MIME
    ? 'docx'
    : MD_EXT.test(name) || file.type === 'text/markdown'
      ? 'markdown'
      : null
  if (!kind) {
    if (/\.doc$/i.test(name)) {
      return { kind, error: `"${name}" é do Word antigo (.doc). Salve como .docx e importe de novo.` }
    }
    return { kind, error: `"${name}" não dá para importar. Use .md ou .docx.` }
  }
  if (!file.size) return { kind, error: `"${name}" está vazio.` }
  if (file.size > IMPORT_MAX_BYTES) return { kind, error: `"${name}" passa de 10 MB.` }
  return { kind, error: null }
}

/** Nome do arquivo sem a extensão e sem espaço sobrando. */
export function titleFromFileName(name: string): string {
  const base = (name || '').replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim()
  return base || 'Nota importada'
}

/**
 * Título e corpo de um markdown: `title:` do cabeçalho YAML, senão o primeiro
 * `# Título` (que sai do corpo para não aparecer duas vezes), senão o nome do
 * arquivo. O cabeçalho YAML sai do corpo.
 */
export function splitMarkdownTitle(markdown: string, fileName: string): { title: string; body: string } {
  let body = (markdown ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  let title = ''
  const front = /^---\n([\s\S]*?)\n---\n?/.exec(body)
  if (front) {
    const line = /^title:\s*(.+)$/m.exec(front[1] ?? '')
    if (line?.[1]) title = line[1].trim().replace(/^["']|["']$/g, '')
    body = body.slice(front[0].length)
  }
  if (!title) {
    const h1 = /^\s*#\s+(.+?)\s*#*\s*$/m.exec(body)
    const firstText = body.split('\n').find((l) => l.trim())
    if (h1?.[1] && firstText !== undefined && /^\s*#\s+/.test(firstText)) {
      title = h1[1].trim()
      body = body.replace(h1[0], '').replace(/^\n+/, '')
    }
  }
  return { title: title || titleFromFileName(fileName), body }
}

/** Título do `.docx`: o primeiro título do documento, senão o nome do arquivo. */
export function splitHtmlTitle(html: string, fileName: string): { title: string; body: string } {
  const m = /^\s*<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html ?? '')
  if (m?.[1]) {
    const text = m[1].replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim()
    if (text) return { title: text, body: (html ?? '').slice(m[0].length) }
  }
  return { title: titleFromFileName(fileName), body: html ?? '' }
}

/** Conta as imagens e tira do HTML (o `.docx` não traz imagem para a nota). */
export function dropImages(html: string): { html: string; images: number } {
  let images = 0
  const out = (html ?? '').replace(/<img\b[^>]*>/gi, () => {
    images++
    return ''
  })
  return { html: out.replace(/<p>\s*<\/p>/g, ''), images }
}

// ── Conversão (sob demanda) ───────────────────────────────────────────────────

type HeadlessEditor = {
  getHTML: () => string
  destroy: () => void
}

/**
 * Abre o conteúdo num editor sem tela com as extensões da nota e devolve o
 * HTML que a nota grava. `contentType: 'markdown'` usa o `@tiptap/markdown`.
 */
export async function throughEditor(content: string, contentType: 'markdown' | 'html'): Promise<string> {
  const [{ Editor }, { buildNoteExtensions }, heavy] = await Promise.all([
    import('@tiptap/core'),
    import('./extensions/note-extensions'),
    import('./extensions/heavy'),
  ])
  const editor = new Editor({
    element: null,
    extensions: buildNoteExtensions({ heavy }),
    content,
    ...(contentType === 'markdown' ? { contentType: 'markdown' as const } : {}),
  }) as unknown as HeadlessEditor
  try {
    return editor.getHTML()
  } finally {
    editor.destroy()
  }
}

export async function markdownToNoteHtml(markdown: string): Promise<string> {
  return throughEditor(markdown, 'markdown')
}

/** Títulos do Word ("Título 1", "Heading 1" e os nomes em português) viram h1 a h3. */
export const DOCX_STYLE_MAP = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Título'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='Subtítulo'] => h2:fresh",
  "p[style-name='Título 1'] => h1:fresh",
  "p[style-name='Título 2'] => h2:fresh",
  "p[style-name='Título 3'] => h3:fresh",
  "p[style-name='Quote'] => blockquote > p:fresh",
  "p[style-name='Citação'] => blockquote > p:fresh",
]

/**
 * `.docx` para o HTML da nota. O `mammoth` mora em `note-import-docx.ts`,
 * buscado só aqui: a tela de notas nem carrega (nem resolve) o pacote antes
 * de alguém soltar um `.docx`.
 */
export async function docxToNoteHtml(
  buffer: ArrayBuffer,
  fileName: string,
): Promise<{ title: string; html: string; images: number }> {
  const { docxToHtml } = await import('./note-import-docx')
  const { html: withoutImages, images } = dropImages(await docxToHtml(buffer))
  const { title, body } = splitHtmlTitle(withoutImages, fileName)
  return { title, html: await throughEditor(body, 'html'), images }
}

export interface ImportedNote {
  title: string
  content: string
  /** Imagens do `.docx` que ficaram de fora. */
  droppedImages: number
}

/** Lê e converte um arquivo já aprovado por `checkImport`. */
export async function readImportFile(file: File, kind: ImportKind): Promise<ImportedNote> {
  if (kind === 'docx') {
    const { title, html, images } = await docxToNoteHtml(await file.arrayBuffer(), file.name)
    return { title, content: html, droppedImages: images }
  }
  const { title, body } = splitMarkdownTitle(await file.text(), file.name)
  return { title, content: await markdownToNoteHtml(body), droppedImages: 0 }
}
