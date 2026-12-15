import { Node, mergeAttributes, type NodeViewRenderer } from '@tiptap/core'

/**
 * Vídeo do YouTube ou do Loom por link.
 *
 * Segurança: o iframe NUNCA usa a URL colada. O link vira `{ provedor, id }`
 * (`parseVideoUrl`) e o endereço do iframe é montado daqui, só nos dois hosts
 * conhecidos. Ao ler o HTML gravado, o id é conferido de novo: um `data-*`
 * mexido à mão não vira iframe para outro lugar.
 */
export type VideoProvider = 'youtube' | 'loom'

export interface ParsedVideo {
  provider: VideoProvider
  id: string
  /** Segundo inicial (só YouTube). */
  start: number | null
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/
const LOOM_ID = /^[A-Za-z0-9]{10,64}$/

/** "90", "1m30s", "1h2m3s" em segundos. */
function parseStart(raw: string | null): number | null {
  if (!raw) return null
  if (/^\d+$/.test(raw)) return Number(raw) || null
  const m = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/)
  if (!m || (!m[1] && !m[2] && !m[3])) return null
  const total = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)
  return total || null
}

export function isValidVideo(provider: string | null | undefined, id: string | null | undefined): boolean {
  if (!id) return false
  if (provider === 'youtube') return YT_ID.test(id)
  if (provider === 'loom') return LOOM_ID.test(id)
  return false
}

/** Link colado para provedor e id; `null` quando não é um vídeo que sabemos mostrar. */
export function parseVideoUrl(input: string): ParsedVideo | null {
  const text = input.trim()
  if (!text) return null
  let url: URL
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, '')
  const parts = url.pathname.split('/').filter(Boolean)

  if (host === 'youtu.be') {
    const id = parts[0] ?? ''
    return YT_ID.test(id) ? { provider: 'youtube', id, start: parseStart(url.searchParams.get('t')) } : null
  }
  if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    let id = ''
    if (parts[0] === 'watch') id = url.searchParams.get('v') ?? ''
    else if (parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live' || parts[0] === 'v') id = parts[1] ?? ''
    if (!YT_ID.test(id)) return null
    const start = parseStart(url.searchParams.get('t') ?? url.searchParams.get('start'))
    return { provider: 'youtube', id, start }
  }
  if (host === 'loom.com') {
    if (parts[0] !== 'share' && parts[0] !== 'embed') return null
    const id = parts[1] ?? ''
    return LOOM_ID.test(id) ? { provider: 'loom', id, start: null } : null
  }
  return null
}

export function videoEmbedUrl(provider: VideoProvider, id: string, start: number | null = null): string {
  if (provider === 'loom') return `https://www.loom.com/embed/${id}`
  const query = start ? `?start=${start}` : ''
  return `https://www.youtube-nocookie.com/embed/${id}${query}`
}

export function videoWatchUrl(provider: VideoProvider, id: string, start: number | null = null): string {
  if (provider === 'loom') return `https://www.loom.com/share/${id}`
  return `https://www.youtube.com/watch?v=${id}${start ? `&t=${start}s` : ''}`
}

export const VIDEO_LABEL: Record<VideoProvider, string> = {
  youtube: 'Vídeo no YouTube',
  loom: 'Vídeo no Loom',
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    noteVideo: {
      /** Insere o vídeo do link; falso quando o link não é YouTube nem Loom. */
      setVideo: (url: string) => ReturnType
    }
  }
}

export interface VideoOptions {
  nodeView: NodeViewRenderer | null
}

export const NoteVideo = Node.create<VideoOptions>({
  name: 'noteVideo',
  group: 'block',
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return { nodeView: null }
  },

  addAttributes() {
    return {
      provider: { default: null, rendered: false },
      videoId: { default: null, rendered: false },
      start: { default: null, rendered: false },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="video"]',
        getAttrs: (el) => {
          const provider = el.getAttribute('data-provider')
          const videoId = el.getAttribute('data-video-id')
          if (!isValidVideo(provider, videoId)) return false
          const start = Number(el.getAttribute('data-start')) || null
          return { provider, videoId, start }
        },
      },
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    const provider = node.attrs.provider as VideoProvider
    const id = node.attrs.videoId as string
    const start = (node.attrs.start as number | null) ?? null
    const attrs: Record<string, string> = {
      'data-type': 'video',
      'data-provider': provider,
      'data-video-id': id,
      class: 'note-video',
    }
    if (start) attrs['data-start'] = String(start)
    return [
      'div',
      mergeAttributes(attrs, HTMLAttributes),
      [
        'iframe',
        {
          src: videoEmbedUrl(provider, id, start),
          title: VIDEO_LABEL[provider],
          loading: 'lazy',
          allowfullscreen: 'true',
          allow: 'fullscreen; picture-in-picture',
          referrerpolicy: 'strict-origin-when-cross-origin',
          frameborder: '0',
        },
      ],
      ['a', { href: videoWatchUrl(provider, id, start), target: '_blank', rel: 'noopener noreferrer' }, VIDEO_LABEL[provider]],
    ]
  },

  renderText({ node }) {
    return videoWatchUrl(node.attrs.provider as VideoProvider, node.attrs.videoId as string, node.attrs.start as number | null)
  },

  addNodeView() {
    return this.options.nodeView
  },

  addCommands() {
    return {
      setVideo:
        (url) =>
        ({ commands }) => {
          const parsed = parseVideoUrl(url)
          if (!parsed) return false
          return commands.insertContent({
            type: this.name,
            attrs: { provider: parsed.provider, videoId: parsed.id, start: parsed.start },
          })
        },
    }
  },

  renderMarkdown: (node) => {
    const provider = node.attrs?.provider as VideoProvider
    const id = node.attrs?.videoId as string
    if (!isValidVideo(provider, id)) return ''
    return `[${VIDEO_LABEL[provider]}](${videoWatchUrl(provider, id, (node.attrs?.start as number | null) ?? null)})`
  },
})
