/**
 * Regras puras da spec notas-a-vista (B3 e B6), testadas em
 * `scripts/harness/notas-a-vista.test.mjs`.
 */

/**
 * A nota está vazia? (é quando ela oferece os modelos). Só parágrafos vazios,
 * quebras e espaços contam como vazio; qualquer outra marca (imagem, lista,
 * título, tabela) já é conteúdo.
 */
export function isEmptyNoteHtml(html: string | null | undefined): boolean {
  if (!html) return true
  return html.replace(/<p(?:\s[^>]*)?>|<\/p>|<br\s*\/?>|&nbsp;|\s/gi, '') === ''
}

/** Lista ao lado do editor: aberta por padrão; a pessoa recolhe e a escolha fica. */
export const SIDE_LIST_KEY = 'notes.sideList'

export function sideListOpenFrom(raw: string | null): boolean {
  return raw !== '0'
}

/** Largura de janela a partir da qual a lista aparece ao lado do editor. */
export const SIDE_LIST_MIN_WIDTH = 1280
