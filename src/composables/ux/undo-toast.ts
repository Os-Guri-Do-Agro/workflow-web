import { toast as sonner } from 'vue-sonner'

/**
 * Toast "Desfazer" (spec central/09, X3): a ação reversível acontece na hora e
 * a pessoa tem 6 s para voltar atrás, em vez de um "tem certeza?" antes.
 *
 * É o mesmo toast do app (vue-sonner, montado em `components/AppToast.vue`), com
 * o botão "Desfazer". O que esta peça acrescenta:
 * - 6 s, que pausam com o ponteiro em cima (vue-sonner) E com o foco do teclado
 *   dentro do toast (aqui);
 * - Ctrl+Z (Cmd+Z) desfaz o último, fora de campo de texto;
 * - `role="status"` e o lugar no celular (acima da tab bar) vêm do AppToast;
 * - o resultado é uma promessa (`settled`): 'undone' ou 'committed';
 * - modo ADIADO (`commit`): a escrita no servidor só sai quando o toast fecha
 *   sem Desfazer (estilo "desfazer envio"); fechar a aba antes manda na hora.
 *
 * Dois jeitos de usar:
 *
 *   // 1) Já gravou; Desfazer chama a volta no servidor.
 *   await api.archive(id)
 *   undoToast({ message: 'Tarefa arquivada', undo: () => api.unarchive(id) })
 *
 *   // 2) Some da tela na hora e só grava quando o toast fecha.
 *   const before = hideLocally(id)
 *   undoToast({ message: 'Nota na lixeira', undo: () => restoreLocally(before), commit: () => api.trash(id) })
 *
 * Texto (X9): diga o que aconteceu, no passado e com o objeto ("Tarefa movida
 * para Em teste", "3 lançamentos na lixeira"). Sem travessão.
 */

export const UNDO_TOAST_MS = 6000

export type UndoOutcome = 'undone' | 'committed'

export interface UndoToastOptions {
  /** O que aconteceu ("Tarefa concluída"). */
  message: string
  /** Linha de apoio opcional (nome do item, por exemplo). */
  description?: string
  /** Volta atrás. Pode ser assíncrona; se falhar, avisa num toast de erro. */
  undo: () => unknown
  /** Modo adiado: o que gravar quando o toast fechar sem Desfazer. */
  commit?: () => unknown
  /** Padrão 6000 ms. */
  duration?: number
  /** Padrão "Desfazer". */
  undoLabel?: string
  /** Erro ao desfazer (padrão: "Não deu para desfazer agora. Tente de novo em instantes."). */
  undoErrorMessage?: string
  /** Erro ao gravar no modo adiado (padrão: "Não deu para salvar. A mudança foi desfeita."). */
  commitErrorMessage?: string
  /** Chamada se o `commit` falhar, para a tela voltar ao estado anterior. */
  onCommitError?: (error: unknown) => void
}

export interface UndoToastHandle {
  id: string
  /** Desfaz agora (o mesmo do botão). `false` se já tinha fechado. */
  undo: () => Promise<boolean>
  /** Fecha o toast; no modo adiado, grava. */
  dismiss: () => void
  settled: Promise<UndoOutcome>
}

interface Entry {
  id: string
  undo: () => Promise<boolean>
  commitNow: () => void
}

const active: Entry[] = []
let seq = 0
let installed = false

const TOASTER = '[data-sonner-toaster]'

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  if (tag === 'TEXTAREA') return true
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(type)
  }
  return target.closest('[contenteditable="true"], [role="textbox"]') !== null
}

function install() {
  if (installed || typeof document === 'undefined') return
  installed = true

  // Ctrl+Z / Cmd+Z desfaz o toast mais recente, fora de campo de texto (lá o
  // atalho é do campo).
  document.addEventListener('keydown', (event) => {
    if (!active.length || event.defaultPrevented) return
    if (event.key.toLowerCase() !== 'z' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
    if (isEditable(event.target)) return
    event.preventDefault()
    void active[active.length - 1]?.undo()
  })

  // Foco do teclado dentro do toast pausa o tempo, como o ponteiro. O
  // vue-sonner só pausa no hover: o foco vira o mesmo sinal (mouseenter e
  // mouseleave na lista, que é onde ele escuta).
  document.addEventListener('focusin', (event) => {
    const list = (event.target as Element | null)?.closest?.(TOASTER)
    if (list) list.dispatchEvent(new MouseEvent('mouseenter'))
  })
  document.addEventListener('focusout', (event) => {
    const list = (event.target as Element | null)?.closest?.(TOASTER)
    if (!list) return
    const next = event.relatedTarget as Node | null
    if (next && list.contains(next)) return
    list.dispatchEvent(new MouseEvent('mouseleave'))
  })

  // Fechar a aba com um toast adiado aberto: a ação já aconteceu para a
  // pessoa, então grava (melhor esforço; o `commit` deve usar `keepalive` se
  // precisar sobreviver ao fechamento).
  window.addEventListener('pagehide', () => {
    for (const entry of [...active]) entry.commitNow()
  })
}

/** Mostra o toast com "Desfazer". Ver o comentário do módulo. */
export function undoToast(options: UndoToastOptions): UndoToastHandle {
  install()
  const id = `ux-undo-${++seq}`
  let state: 'open' | UndoOutcome = 'open'
  let resolveSettled!: (outcome: UndoOutcome) => void
  const settled = new Promise<UndoOutcome>((resolve) => (resolveSettled = resolve))

  const forget = () => {
    const i = active.findIndex((e) => e.id === id)
    if (i >= 0) active.splice(i, 1)
  }

  const commit = () => {
    if (state !== 'open') return
    state = 'committed'
    forget()
    resolveSettled('committed')
    if (!options.commit) return
    Promise.resolve()
      .then(() => options.commit!())
      .catch((error) => {
        options.onCommitError?.(error)
        sonner.error(options.commitErrorMessage ?? 'Não deu para salvar. A mudança foi desfeita.')
      })
  }

  const undo = async (): Promise<boolean> => {
    if (state !== 'open') return false
    state = 'undone'
    forget()
    // Fecha já (o botão do próprio toast também fecha; aqui é para o Ctrl+Z).
    sonner.dismiss(id)
    try {
      await options.undo()
    } catch {
      sonner.error(options.undoErrorMessage ?? 'Não deu para desfazer agora. Tente de novo em instantes.')
    }
    resolveSettled('undone')
    return true
  }

  active.push({ id, undo, commitNow: commit })

  sonner(options.message, {
    id,
    description: options.description,
    duration: options.duration ?? UNDO_TOAST_MS,
    testId: 'undo-toast',
    classes: { toast: 'ux-undo-toast' },
    action: {
      label: options.undoLabel ?? 'Desfazer',
      onClick: () => void undo(),
    },
    onAutoClose: () => commit(),
    onDismiss: () => commit(),
  })

  return {
    id,
    undo,
    dismiss: () => {
      if (state !== 'open') return
      sonner.dismiss(id)
      commit()
    },
    settled,
  }
}

/** Quantos toasts "Desfazer" estão abertos (para teste e para quem precisa saber). */
export function openUndoToasts(): number {
  return active.length
}
