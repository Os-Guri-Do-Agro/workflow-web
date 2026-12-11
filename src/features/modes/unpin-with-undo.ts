import { toast } from 'vue-sonner'
import { undoToast } from '@/composables/ux/undo-toast'
import { MODES } from '@/config/nav-catalog'
import type { AppMode } from '@/composables/useAppMode'

/**
 * Desfixar do menu (alfinete do menu, do Focus ou do lançador): sai na hora,
 * sem pergunta, e o aviso oferece Desfazer por 6 s (spec central/09, X3), que
 * devolve a lista do modo na mesma ordem. Usa o toast "Desfazer" comum
 * (`composables/ux/undo-toast.ts`: pausa com foco, Ctrl+Z). Se a API recusar,
 * a lista já voltou sozinha (`savePrefs`) e o aviso de erro diz o que fazer.
 */
export function unpinWithUndo(app: AppMode, id: string, title: string): void {
  const mode = app.mode.value
  const before = [...app.pins.value]
  const saving = app.setPinned(id, false, mode)
  undoToast({
    message: `${title} saiu do menu do modo ${MODES[mode].title}.`,
    undo: async () => {
      const r = await app.restorePins(mode, before)
      if (r === 'failed') toast.error('Não deu para devolver ao menu agora. Tente de novo.')
    },
  })
  void saving.then((r) => {
    if (r === 'failed') toast.error('Não deu para tirar do menu agora. Tente de novo.')
  })
}

/**
 * "Fixar neste modo" do "Aberto agora" (spec central/15, D1): entra na hora em
 * Fixados (otimista, `setPinned`) e o aviso oferece Desfazer, que devolve a
 * lista do modo como era. Se a API recusar, a lista volta sozinha, o aviso
 * de Desfazer fecha e o erro diz o que fazer.
 */
export function pinWithUndo(app: AppMode, id: string, title: string): void {
  const mode = app.mode.value
  const before = [...app.pins.value]
  const saving = app.setPinned(id, true, mode)
  const handle = undoToast({
    message: `${title} entrou no menu do modo ${MODES[mode].title}.`,
    undo: async () => {
      const r = await app.restorePins(mode, before)
      if (r === 'failed') toast.error('Não deu para tirar do menu agora. Tente de novo.')
    },
  })
  void saving.then((r) => {
    if (r === 'failed') {
      handle.dismiss()
      toast.error('Não deu para fixar agora. Tente de novo.')
    } else if (r === 'local') {
      toast.info('Fixado neste navegador. Vale nos outros aparelhos quando o servidor terminar de atualizar.')
    }
  })
}
