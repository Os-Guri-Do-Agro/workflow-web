import { Node, mergeAttributes, type NodeViewRenderer } from '@tiptap/core'
import Image from '@tiptap/extension-image'

/**
 * Imagem e arquivo da nota.
 *
 * A imagem continua INLINE (como sempre foi: a nota de produção com imagem tem
 * `<p><a><img></a></p>`, e uma imagem de bloco quebraria essa estrutura ao
 * abrir). Ganha:
 * - `data-drive-id`: a imagem mora no Drive (bucket privado). O `src` gravado
 *   é a URL assinada do envio e vence em ~1 h; a tela pede uma nova pelo id
 *   (`previewUrlFor`/`renewPreviewUrl` do Drive) sem mexer no documento;
 * - `width` (atributo nativo do `<img>`), que o redimensionar grava;
 * - `title` como LEGENDA (aparece embaixo da imagem; fora do editor, vira a
 *   dica do navegador e o título do markdown `![alt](src "legenda")`);
 * - `uploadId`, que só existe enquanto o arquivo sobe (não vai para o HTML).
 */
export interface NoteImageOptions {
  inline: boolean
  allowBase64: boolean
  HTMLAttributes: Record<string, unknown>
  resize: false
  nodeView: NodeViewRenderer | null
}

export const NoteImage = Image.extend<NoteImageOptions>({
  addOptions() {
    return {
      ...(this.parent?.() as Omit<NoteImageOptions, 'nodeView'>),
      inline: true,
      allowBase64: false,
      resize: false,
      nodeView: null,
    }
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (el) => {
          const raw = el.getAttribute('width') ?? ''
          const n = Number.parseInt(raw, 10)
          return Number.isFinite(n) && n > 0 ? n : null
        },
        renderHTML: (attrs) => (attrs.width ? { width: String(attrs.width) } : {}),
      },
      driveId: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-drive-id'),
        renderHTML: (attrs) => (attrs.driveId ? { 'data-drive-id': attrs.driveId } : {}),
      },
      uploadId: { default: null, rendered: false, keepOnSplit: false },
    }
  },

  renderHTML({ HTMLAttributes }) {
    // Imagem que ainda não subiu não tem `src`: não vai para o HTML gravado.
    return ['img', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)]
  },

  addNodeView() {
    return this.options.nodeView
  },
})

/** Arquivo (não imagem) solto na nota: chip que abre o visualizador. */
export interface NoteFileOptions {
  nodeView: NodeViewRenderer | null
}

export const NoteFile = Node.create<NoteFileOptions>({
  name: 'noteFile',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,

  addOptions() {
    return { nodeView: null }
  },

  addAttributes() {
    const data = (attr: string, key: string, numeric = false) => ({
      default: null,
      parseHTML: (el: HTMLElement) => {
        const v = el.getAttribute(`data-${attr}`)
        if (!numeric) return v
        const n = Number(v)
        return Number.isFinite(n) && n > 0 ? n : null
      },
      renderHTML: (attrs: Record<string, unknown>) => (attrs[key] ? { [`data-${attr}`]: String(attrs[key]) } : {}),
    })
    return {
      driveId: data('drive-id', 'driveId'),
      name: data('name', 'name'),
      size: data('size', 'size', true),
      mime: data('mime', 'mime'),
      uploadId: { default: null, rendered: false, keepOnSplit: false },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-type="noteFile"]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ 'data-type': this.name, class: 'note-file' }, HTMLAttributes),
      (node.attrs.name as string | null) ?? 'Arquivo',
    ]
  },

  renderText({ node }) {
    return (node.attrs.name as string | null) ?? 'Arquivo'
  },

  addNodeView() {
    return this.options.nodeView
  },

  renderMarkdown: (node) => {
    const name = ((node.attrs?.name as string | null) ?? 'Arquivo').replace(/[[\]]/g, '')
    const at = typeof window !== 'undefined' && window.location ? window.location.origin : ''
    return `[${name}](${at}/drive)`
  },
})

/** Sumário dentro do texto ("/sumário"): a lista é montada na tela, o HTML guarda só o lugar. */
export interface TocBlockOptions {
  nodeView: NodeViewRenderer | null
}

export const NoteTocBlock = Node.create<TocBlockOptions>({
  name: 'noteToc',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return { nodeView: null }
  },

  parseHTML() {
    return [{ tag: 'div[data-type="toc"]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes({ 'data-type': 'toc', class: 'note-toc-block' }, HTMLAttributes)]
  },

  addNodeView() {
    return this.options.nodeView
  },

  renderMarkdown: () => '',
})
