/**
 * Arquivo na área de transferência virando anexo: o print (Win+Shift+S, Print
 * Screen, ⌘⇧⌃4), a imagem copiada do navegador e o arquivo copiado no
 * Explorer/Finder. Sem isto, anexar um print custa abrir o Paint, colar,
 * salvar com nome, achar a pasta e escolher o arquivo.
 *
 * Duas entradas usam este módulo:
 * - o Ctrl+V (`composables/usePasteFiles`), que recebe o evento `paste`;
 * - o botão "Colar print", que lê a área de transferência pela API assíncrona
 *   (`readClipboardImages`), para quem não sabe (ou não lembra) do atalho.
 */

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
  'image/tiff': 'tif',
}

/** O clipboard entrega o print como "image.png", sempre com o mesmo nome. */
function isGenericName(name: string): boolean {
  return !name || /^image\.(png|jpe?g|gif|webp|avif|bmp|tiff?)$/i.test(name)
}

function stamp(when: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}` +
    ` ${pad(when.getHours())}${pad(when.getMinutes())}${pad(when.getSeconds())}`
  )
}

/**
 * Dá nome ao que veio sem nome: "Captura 2026-12-01 103215.png", com "-2",
 * "-3" quando vêm várias de uma vez. Arquivo copiado do sistema já tem nome de
 * verdade e fica como está.
 */
export function namePastedFiles(files: File[], when = new Date()): File[] {
  const at = stamp(when)
  return files.map((file, index) => {
    if (!isGenericName(file.name)) return file
    const type = file.type || 'image/png'
    const ext = EXT_BY_MIME[type] ?? type.split('/')[1] ?? 'png'
    const suffix = index > 0 ? `-${index + 1}` : ''
    return new File([file], `Captura ${at}${suffix}.${ext}`, {
      type,
      lastModified: file.lastModified || when.getTime(),
    })
  })
}

/** Os arquivos de um `paste`. Alguns navegadores só preenchem `items`. */
export function filesFromPaste(event: ClipboardEvent): File[] {
  const data = event.clipboardData
  if (!data) return []
  const files = Array.from(data.files ?? [])
  if (files.length) return files
  const out: File[] = []
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== 'file') continue
    const file = item.getAsFile()
    if (file) out.push(file)
  }
  return out
}

const NOT_TEXT_INPUTS = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'file',
  'range',
  'color',
  'image',
  'hidden',
])

/** Lugar onde Ctrl+V cola TEXTO: campo de texto, textarea ou editor rico. */
export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target instanceof HTMLTextAreaElement) return !target.readOnly && !target.disabled
  if (target instanceof HTMLInputElement) {
    return !NOT_TEXT_INPUTS.has(target.type) && !target.readOnly && !target.disabled
  }
  return target.isContentEditable
}

/**
 * Os arquivos que este `paste` deve ANEXAR, já com nome. Vazio quando o paste
 * é de texto.
 *
 * A regra que importa: com o foco num lugar de texto e TEXTO junto na área de
 * transferência, o paste é do texto. É o caso do Excel e do Word, que ao
 * copiar células põem o texto E uma imagem delas na área de transferência:
 * anexar a imagem no lugar do texto trocaria o que a pessoa quis colar. Print
 * de tela vem só com a imagem, então anexa de qualquer lugar.
 */
export function attachableFromPaste(event: ClipboardEvent): File[] {
  const files = filesFromPaste(event)
  if (!files.length) return []
  const text = event.clipboardData?.getData('text/plain') ?? ''
  if (text.trim() && isTextEntry(event.target)) return []
  return namePastedFiles(files)
}

export type ClipboardImagesResult =
  | { ok: true; files: File[] }
  /**
   * - `empty`: não há imagem copiada (ou só texto);
   * - `denied`: a pessoa (ou o navegador) negou ler a área de transferência;
   * - `unsupported`: navegador sem a API assíncrona de leitura.
   */
  | { ok: false; reason: 'empty' | 'denied' | 'unsupported' }

/**
 * Lê as imagens da área de transferência (botão "Colar print"). Precisa vir de
 * um clique: o Chrome pede permissão na primeira vez, o Safari e o Firefox
 * mostram um botão "Colar" junto do cursor. Quando não dá, quem chama ensina o
 * Ctrl+V, que funciona em todos sem pedir nada.
 */
export async function readClipboardImages(): Promise<ClipboardImagesResult> {
  if (typeof navigator === 'undefined' || typeof navigator.clipboard?.read !== 'function') {
    return { ok: false, reason: 'unsupported' }
  }
  let items: ClipboardItems
  try {
    items = await navigator.clipboard.read()
  } catch (err) {
    const name = (err as { name?: string } | null)?.name
    return { ok: false, reason: name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'empty' }
  }
  const files: File[] = []
  for (const item of items) {
    const type = item.types.find((t) => t.startsWith('image/'))
    if (!type) continue
    try {
      const blob = await item.getType(type)
      files.push(new File([blob], 'image.png', { type: blob.type || type }))
    } catch {
      /* formato que o navegador anuncia mas não entrega: ignora este item */
    }
  }
  return files.length ? { ok: true, files: namePastedFiles(files) } : { ok: false, reason: 'empty' }
}

/**
 * Tela de toque (celular, tablet): não tem Ctrl+V para ensinar. A dica aponta
 * só para o botão "Colar print", que lá funciona pelo "Colar" do sistema.
 */
export function isTouchOnly(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches
}

/** "Ctrl+V" ou "⌘V", conforme o sistema de quem está usando. */
export function pasteShortcutLabel(): string {
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    ''
  return /mac|iphone|ipad/i.test(platform) ? '⌘V' : 'Ctrl+V'
}
