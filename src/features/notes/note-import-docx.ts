/**
 * Leitura do `.docx` pelo `mammoth` (BSD-2, `npm i mammoth`), isolada aqui e
 * buscada por import dinâmico (`note-import.ts`). O pacote só desce para quem
 * importa um `.docx`.
 *
 * A tipagem do `mammoth` é a mínima que usamos (`MammothLike`), para valer com
 * ou sem os tipos do pacote.
 */
import { DOCX_STYLE_MAP } from './note-import'

interface MammothLike {
  convertToHtml: (
    input: { arrayBuffer: ArrayBuffer },
    options?: { styleMap?: string[]; ignoreEmptyParagraphs?: boolean },
  ) => Promise<{ value: string; messages: { type: string; message: string }[] }>
}

/** HTML cru do Word (títulos mapeados pelo `DOCX_STYLE_MAP`). */
export async function docxToHtml(buffer: ArrayBuffer): Promise<string> {
  const mod: unknown = await import('mammoth')
  const mammoth = ((mod as { default?: unknown }).default ?? mod) as MammothLike
  const result = await mammoth.convertToHtml({ arrayBuffer: buffer }, { styleMap: DOCX_STYLE_MAP })
  return result.value
}
