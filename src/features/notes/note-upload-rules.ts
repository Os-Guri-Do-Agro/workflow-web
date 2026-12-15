/**
 * Regras do arquivo colado ou solto na nota (spec notas-v2, item 5), antes de
 * qualquer envio. Pura, para o teste. O servidor do Drive continua sendo a
 * regra de verdade (tamanho e tipos proibidos); aqui é só para a pessoa saber
 * na hora, com a frase certa, sem esperar o envio falhar.
 */

/** Imagens que todo navegador mostra; o resto (HEIC, SVG, TIFF) entra como arquivo. */
export const NOTE_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'] as const

export const NOTE_IMAGE_MAX_BYTES = 20 * 1024 * 1024
/** Espelho do `DRIVE_MAX_FILE_BYTES_CLIENT` (drive-service): o teto do Drive. */
export const NOTE_FILE_MAX_BYTES = 50 * 1024 * 1024

const BLOCKED_EXT = /\.(exe|msi|bat|cmd|com|scr|ps1|vbs|jar|apk|dll|sys)$/i

export interface UploadCheck {
  kind: 'image' | 'file'
  error: string | null
}

export function checkNoteUpload(file: { name: string; type: string; size: number }): UploadCheck {
  const isImage = (NOTE_IMAGE_TYPES as readonly string[]).includes(file.type)
  const kind = isImage ? 'image' : 'file'
  if (!file.size) return { kind, error: `"${file.name}" está vazio.` }
  if (BLOCKED_EXT.test(file.name)) return { kind, error: `Arquivos "${file.name.split('.').pop()}" não são aceitos no Drive.` }
  if (isImage && file.size > NOTE_IMAGE_MAX_BYTES) {
    return { kind, error: `"${file.name}" passa de 20 MB. Reduza a imagem e tente de novo.` }
  }
  if (!isImage && file.size > NOTE_FILE_MAX_BYTES) {
    return { kind, error: `"${file.name}" passa de 50 MB, o limite do Drive.` }
  }
  return { kind, error: null }
}

export function formatBytes(bytes: number): string {
  if (!bytes) return ''
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let i = 0
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024
    i++
  }
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: value < 10 && i ? 1 : 0 })} ${units[i]}`
}
