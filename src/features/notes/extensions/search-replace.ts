import { Extension } from '@tiptap/core'
import type { Node as PMNode } from '@tiptap/pm/model'
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

/**
 * Buscar e substituir na nota (Ctrl+F e Ctrl+H).
 *
 * A busca roda sobre o DOCUMENTO, não sobre o DOM: cada bloco de texto vira
 * uma string em que cada caractere ocupa exatamente uma posição do
 * ProseMirror (o texto conta pelo tamanho; chip, emoji e imagem em linha
 * contam 1 e entram como U+FFFC, que ninguém digita). Assim o índice achado
 * é a posição no documento, sem tabela de conversão, e a marcação que divide
 * o texto (negrito no meio da palavra) não atrapalha.
 *
 * Sem "diferenciar maiúsculas", a busca também ignora acento ("relatorio"
 * acha "Relatório"), dobrando caractere a caractere para o comprimento não
 * mudar.
 */

export interface FindRange {
  from: number
  to: number
}

export interface FindOptions {
  matchCase?: boolean
}

const OBJECT = '￼'

function foldChar(ch: string): string {
  const lower = ch.toLowerCase()
  if (lower.length !== 1) return ch
  const base = lower.normalize('NFD').replace(/\p{Diacritic}/gu, '')
  return base.length === 1 ? base : lower
}

export function foldForSearch(text: string, matchCase = false): string {
  if (matchCase) return text
  let out = ''
  for (const ch of text) {
    // Par substituto (emoji): fica como está e com o mesmo comprimento.
    out += ch.length === 1 ? foldChar(ch) : ch
  }
  return out
}

/** Todas as ocorrências de `query` no documento, em ordem. */
export function findMatches(doc: PMNode, query: string, options: FindOptions = {}): FindRange[] {
  const matchCase = !!options.matchCase
  const needle = foldForSearch(query, matchCase)
  if (!needle) return []
  const out: FindRange[] = []
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    let text = ''
    node.forEach((child) => {
      text += child.isText ? (child.text ?? '') : OBJECT.repeat(child.nodeSize)
    })
    const hay = foldForSearch(text, matchCase)
    let at = hay.indexOf(needle)
    while (at !== -1) {
      out.push({ from: pos + 1 + at, to: pos + 1 + at + needle.length })
      at = hay.indexOf(needle, at + Math.max(needle.length, 1))
    }
    return false
  })
  return out
}

/** Índice da ocorrência que fica no cursor ou logo depois dele. */
export function nearestMatch(matches: FindRange[], pos: number): number {
  if (!matches.length) return -1
  const idx = matches.findIndex((m) => m.to >= pos)
  return idx === -1 ? 0 : idx
}

// ── Plugin ──────────────────────────────────────────────────────────────────

export interface FindState {
  query: string
  matchCase: boolean
  matches: FindRange[]
  current: number
}

export const findKey = new PluginKey<FindState>('noteFind')

const EMPTY: FindState = { query: '', matchCase: false, matches: [], current: -1 }

type FindMeta =
  | { type: 'set'; query: string; matchCase: boolean; from: number }
  | { type: 'go'; index: number }
  | { type: 'clear' }

function recompute(doc: PMNode, query: string, matchCase: boolean, from: number): FindState {
  const matches = findMatches(doc, query, { matchCase })
  const current = matches.length ? nearestMatch(matches, from) : -1
  return { query, matchCase, matches, current }
}

export function getFindState(state: EditorState): FindState {
  return findKey.getState(state) ?? EMPTY
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    noteFind: {
      setFindQuery: (query: string, options?: { matchCase?: boolean }) => ReturnType
      findNext: () => ReturnType
      findPrevious: () => ReturnType
      replaceCurrent: (replacement: string) => ReturnType
      replaceAll: (replacement: string) => ReturnType
      clearFind: () => ReturnType
    }
  }
}

/** Leva a ocorrência atual para a tela, sem tirar o foco do campo de busca. */
function reveal(tr: Transaction, range: FindRange | undefined) {
  if (!range) return tr
  return tr.setSelection(TextSelection.create(tr.doc, range.from, range.to)).scrollIntoView()
}

export const SearchReplace = Extension.create({
  name: 'noteFind',

  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => EMPTY,
          apply(tr, prev) {
            const meta = tr.getMeta(findKey) as FindMeta | undefined
            if (meta?.type === 'clear') return EMPTY
            if (meta?.type === 'set') return recompute(tr.doc, meta.query, meta.matchCase, meta.from)
            if (meta?.type === 'go') return { ...prev, current: meta.index }
            if (tr.docChanged && prev.query) {
              const next = recompute(tr.doc, prev.query, prev.matchCase, tr.selection.from)
              return next
            }
            return prev
          },
        },
        props: {
          decorations(state) {
            const find = findKey.getState(state)
            if (!find || !find.matches.length) return null
            return DecorationSet.create(
              state.doc,
              find.matches.map((m, i) =>
                Decoration.inline(m.from, m.to, {
                  class: i === find.current ? 'note-find-hit note-find-hit--current' : 'note-find-hit',
                }),
              ),
            )
          },
        },
      }),
    ]
  },

  addCommands() {
    return {
      setFindQuery:
        (query, options) =>
        ({ state, tr, dispatch }) => {
          const matchCase = !!options?.matchCase
          tr.setMeta(findKey, { type: 'set', query, matchCase, from: state.selection.from } satisfies FindMeta)
          tr.setMeta('addToHistory', false)
          if (dispatch) {
            const next = recompute(state.doc, query, matchCase, state.selection.from)
            reveal(tr, next.matches[next.current])
          }
          return true
        },
      findNext:
        () =>
        ({ state, tr, dispatch }) => {
          const find = getFindState(state)
          if (!find.matches.length) return false
          const index = (find.current + 1) % find.matches.length
          tr.setMeta(findKey, { type: 'go', index } satisfies FindMeta)
          if (dispatch) reveal(tr, find.matches[index])
          return true
        },
      findPrevious:
        () =>
        ({ state, tr, dispatch }) => {
          const find = getFindState(state)
          if (!find.matches.length) return false
          const index = (find.current - 1 + find.matches.length) % find.matches.length
          tr.setMeta(findKey, { type: 'go', index } satisfies FindMeta)
          if (dispatch) reveal(tr, find.matches[index])
          return true
        },
      replaceCurrent:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const find = getFindState(state)
          const hit = find.matches[find.current]
          if (!hit) return false
          if (dispatch) {
            if (replacement) tr.insertText(replacement, hit.from, hit.to)
            else tr.delete(hit.from, hit.to)
            // A próxima ocorrência é a que começa depois do texto trocado.
            const after = hit.from + replacement.length
            const next = recompute(tr.doc, find.query, find.matchCase, after)
            tr.setMeta(findKey, { type: 'set', query: find.query, matchCase: find.matchCase, from: after } satisfies FindMeta)
            reveal(tr, next.matches[next.current])
          }
          return true
        },
      replaceAll:
        (replacement) =>
        ({ state, tr, dispatch }) => {
          const find = getFindState(state)
          if (!find.matches.length) return false
          if (dispatch) {
            // De trás para frente: as posições de antes não andam.
            for (const hit of [...find.matches].reverse()) {
              if (replacement) tr.insertText(replacement, hit.from, hit.to)
              else tr.delete(hit.from, hit.to)
            }
            tr.setMeta(findKey, { type: 'set', query: find.query, matchCase: find.matchCase, from: 0 } satisfies FindMeta)
          }
          return true
        },
      clearFind:
        () =>
        ({ tr, dispatch }) => {
          if (dispatch) tr.setMeta(findKey, { type: 'clear' } satisfies FindMeta).setMeta('addToHistory', false)
          return true
        },
    }
  },
})
