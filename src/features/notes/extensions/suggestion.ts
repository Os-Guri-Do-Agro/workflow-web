import type { Editor, Range } from '@tiptap/core'
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion'

/**
 * Estado e teclado comuns a todos os menus de sugestão da nota ("/", "@",
 * "#", "[[" e ":"). A extensão só ESCREVE aqui; quem desenha é o componente
 * (`NoteSuggestMenu.vue`), o que evita montar Vue dentro de um plugin do
 * ProseMirror. No editor o objeto é `reactive()`; no teste, objeto comum.
 *
 * Acessibilidade: com o menu aberto, o próprio campo editável ganha
 * `aria-controls`, `aria-expanded` e `aria-activedescendant` apontando para a
 * opção ativa. O foco nunca sai do texto (padrão de combobox editável), e o
 * leitor de tela anuncia a opção que as setas escolhem.
 */

/** O que aparece à esquerda de cada opção. */
export type MenuLeading =
  | { kind: 'icon'; icon: string }
  | { kind: 'emoji'; char: string }
  | { kind: 'person'; id: string; name: string }
  | { kind: 'status'; status: string }
  | { kind: 'note'; emoji: string | null }

export interface MenuEntry {
  key: string
  label: string
  description?: string
  /** Rótulo do grupo (slash). Entradas seguidas do mesmo grupo ficam juntas. */
  group?: string
  /** Atalho mostrado à direita (`#`, `Ctrl+Alt+1`...). */
  shortcut?: string
  leading?: MenuLeading
  /** Dado que o comando recebe ao escolher. */
  payload: unknown
}

export interface SuggestState {
  /** Id do `listbox`; as opções são `<id>-opt-<i>`. */
  id: string
  /** Nome acessível do menu ("Inserir bloco", "Mencionar pessoa"...). */
  label: string
  open: boolean
  items: MenuEntry[]
  index: number
  query: string
  loading: boolean
  /** Texto quando a busca não acha nada (com o menu aberto). */
  emptyText: string
  rect: DOMRect | null
  /** Relê a posição do cursor (rolagem com o menu aberto). */
  clientRect: (() => DOMRect | null) | null
  select: (entry: MenuEntry) => void
}

export function createSuggestState(id: string, label: string, emptyText = 'Nada encontrado'): SuggestState {
  return {
    id,
    label,
    open: false,
    items: [],
    index: 0,
    query: '',
    loading: false,
    emptyText,
    rect: null,
    clientRect: null,
    select: () => {},
  }
}

export const optionId = (state: SuggestState, index: number) => `${state.id}-opt-${index}`

function syncAria(state: SuggestState, editor: Editor | null) {
  const dom = editor && !editor.isDestroyed ? (editor.view?.dom as HTMLElement | undefined) : undefined
  if (!dom || typeof dom.setAttribute !== 'function') return
  if (state.open && state.items.length) {
    dom.setAttribute('aria-controls', state.id)
    dom.setAttribute('aria-expanded', 'true')
    dom.setAttribute('aria-autocomplete', 'list')
    dom.setAttribute('aria-activedescendant', optionId(state, state.index))
  } else {
    dom.removeAttribute('aria-controls')
    dom.removeAttribute('aria-expanded')
    dom.removeAttribute('aria-autocomplete')
    dom.removeAttribute('aria-activedescendant')
  }
}

export interface RenderOptions {
  /**
   * Menu aberto mesmo sem itens (mostra o `emptyText`): bom quando a busca já
   * tem texto e "nada encontrado" é informação. Sem isto, sem itens = fechado.
   */
  showEmpty?: (query: string) => boolean
}

/**
 * O `render` do `@tiptap/suggestion`: publica itens, posição e a escolha no
 * estado, e cuida das setas, Enter, Tab e Home/End. O Esc é do próprio plugin
 * (dispensa a sugestão até mudar o trecho).
 */
export function suggestRender(state: SuggestState, options: RenderOptions = {}) {
  return () => {
    let editor: Editor | null = null

    const publish = (props: SuggestionProps<MenuEntry, MenuEntry>) => {
      editor = props.editor
      const sameQuery = state.query === props.query
      state.items = props.items
      state.query = props.query
      state.loading = !!props.loading
      if (!sameQuery || state.index >= props.items.length) state.index = 0
      state.clientRect = props.clientRect ?? null
      state.rect = props.clientRect?.() ?? null
      state.select = (entry) => props.command(entry)
      const wantsEmpty = !props.items.length && !props.loading && !!options.showEmpty?.(props.query)
      state.open = props.items.length > 0 || wantsEmpty
      syncAria(state, editor)
    }

    return {
      onStart: publish,
      onUpdate: publish,
      onKeyDown: ({ event }: SuggestionKeyDownProps) => {
        if (!state.open || !state.items.length) return false
        const n = state.items.length
        if (event.key === 'ArrowDown') {
          state.index = (state.index + 1) % n
        } else if (event.key === 'ArrowUp') {
          state.index = (state.index + n - 1) % n
        } else if (event.key === 'Home' && event.ctrlKey) {
          state.index = 0
        } else if (event.key === 'End' && event.ctrlKey) {
          state.index = n - 1
        } else if (event.key === 'Enter' || event.key === 'Tab') {
          const entry = state.items[state.index]
          if (!entry) return false
          state.select(entry)
          return true
        } else {
          return false
        }
        syncAria(state, editor)
        return true
      },
      onExit: () => {
        state.open = false
        state.items = []
        state.query = ''
        state.loading = false
        state.clientRect = null
        syncAria(state, editor)
      },
    }
  }
}

/** Texto digitado depois do gatilho (sem ele). */
export function queryOf(editor: Editor, range: Range, char: string): string {
  try {
    return editor.state.doc.textBetween(range.from, range.to, ' ').slice(char.length)
  } catch {
    return ''
  }
}

/** Busca sem acento e sem caixa: "relatorio" acha "Relatório". */
export function fold(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
}
