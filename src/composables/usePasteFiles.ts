import { onBeforeUnmount, onMounted, unref, type MaybeRef } from 'vue'
import { attachableFromPaste } from '@/utils/clipboard-files'

/**
 * Colar arquivo do clipboard (Ctrl+V) em qualquer tela que aceite upload.
 *
 * Sem isto, anexar um print custa: Win+Shift+S, abrir o Paint, colar, salvar
 * com nome, achar a pasta, arrastar. Todo lugar que aceita arquivo deveria
 * aceitar o que já está na área de transferência. O nome do print, a leitura
 * dos arquivos e a regra texto x arquivo moram em `utils/clipboard-files`.
 *
 * ## O que NÃO é capturado
 *
 * - Colar **texto**: só reage quando o clipboard traz arquivo de fato. E, com
 *   o foco num campo de texto, texto junto com imagem (células do Excel, que
 *   vêm com uma imagem delas) continua colando o texto.
 * - Colar dentro de um **editor de conteúdo** (`contentEditable`, ex. TipTap
 *   das notas): o editor tem o próprio tratamento de imagem e é mais
 *   específico que este. A exceção é o editor marcado com
 *   `data-paste-files="attach"` (a descrição da tarefa), que não aceita imagem
 *   no texto e entrega o print para virar anexo.
 * - Paste que alguém já tratou (`defaultPrevented`), fora dessa marca.
 *
 * ## Com diálogo aberto
 *
 * Quem passa `root` (o elemento da área) só recebe se estiver DENTRO do
 * diálogo modal da frente. Sem isso, com o modal de uma subtarefa aberto, o
 * print subia na subtarefa E na tarefa de trás. Quem não passa `root` segue
 * recebendo sempre, como antes.
 *
 * O listener fica no `document` em fase de bolha (não captura), então quem
 * quiser tratar antes só precisa de `stopPropagation`.
 */

/** Editor rico que manda o print colado para os anexos (ver acima). */
export const PASTE_FILES_ZONE = '[data-paste-files="attach"]'

function inAttachZone(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(PASTE_FILES_ZONE)
}

function isRichEditor(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.isContentEditable
}

/** O diálogo modal da frente (o último aberto fica por último no `body`). */
function topModal(): Element | null {
  const open = document.querySelectorAll('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]')
  return open.length ? open[open.length - 1]! : null
}

export function usePasteFiles(
  onFiles: (files: File[]) => void,
  options: {
    enabled?: MaybeRef<boolean>
    /** Elemento da área. Com ele, só recebe dentro do diálogo modal da frente. */
    root?: () => HTMLElement | null | undefined
  } = {},
) {
  function handlePaste(event: ClipboardEvent) {
    if (unref(options.enabled) === false) return

    const target = event.target
    const zone = inAttachZone(target)
    if (!zone) {
      if (event.defaultPrevented) return
      if (isRichEditor(target)) return
      if (target instanceof HTMLSelectElement) return
    }

    if (options.root) {
      const modal = topModal()
      const root = options.root()
      if (modal && !(root && modal.contains(root))) return
    }

    const files = attachableFromPaste(event)
    if (!files.length) return

    event.preventDefault()
    onFiles(files)
  }

  onMounted(() => document.addEventListener('paste', handlePaste))
  onBeforeUnmount(() => document.removeEventListener('paste', handlePaste))
}
