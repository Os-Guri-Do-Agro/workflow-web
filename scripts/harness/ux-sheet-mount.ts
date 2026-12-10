/**
 * Só do harness (o Vite serve em /scripts/harness/ux-sheet-mount.ts).
 *
 * Monta a `BottomSheet` e o `AppDialog` com `sheet-on-phone` DENTRO da página do
 * app já aberta (tokens e CSS globais valendo), para o `experiencia-e2e.cjs`
 * exercitar puxador, arrastar para fechar, Esc e foco isolados das telas dos
 * outros agentes. Estado em `window.__uxSheet`.
 */
import { createApp, h, ref } from 'vue'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import AppDialog from '@/components/ui/AppDialog.vue'

type State = { open: boolean; dialog: boolean; closedEvents: number; dismissible: boolean }
declare global {
  interface Window {
    __uxSheet?: State & { setDismissible: (v: boolean) => void }
  }
}

export function mountSheet() {
  document.getElementById('ux-sheet-harness')?.remove()
  const el = document.createElement('div')
  el.id = 'ux-sheet-harness'
  // Fora da sonda de "conteúdo" do roteiro de medição.
  el.setAttribute('data-ux-ignore', '')
  el.style.cssText = 'position:fixed;top:8px;left:8px;z-index:4000;display:flex;gap:8px'
  document.body.appendChild(el)
  const open = ref(false)
  const dialog = ref(false)
  const dismissible = ref(true)
  const closedEvents = ref(0)
  const sync = () => {
    window.__uxSheet = {
      open: open.value,
      dialog: dialog.value,
      closedEvents: closedEvents.value,
      dismissible: dismissible.value,
      setDismissible: (v) => {
        dismissible.value = v
        sync()
      },
    }
  }
  sync()
  const items = Array.from({ length: 40 }, (_, i) => `Item ${i + 1}`)
  createApp({
    setup() {
      return () => [
        h(
          'button',
          {
            type: 'button',
            id: 'ux-open-sheet',
            style: 'min-height:44px;padding:0 12px',
            onClick: () => {
              open.value = true
              sync()
            },
          },
          'Abrir folha',
        ),
        h(
          'button',
          {
            type: 'button',
            id: 'ux-open-dialog',
            style: 'min-height:44px;padding:0 12px',
            onClick: () => {
              dialog.value = true
              sync()
            },
          },
          'Abrir diálogo',
        ),
        h(
          BottomSheet,
          {
            open: open.value,
            label: 'Folha de teste',
            dismissible: dismissible.value,
            'onUpdate:open': (v: boolean) => {
              open.value = v
              sync()
            },
            onClosed: () => {
              closedEvents.value++
              sync()
            },
          },
          {
            header: () => h('h2', { id: 'ux-sheet-title', style: 'margin:0;font-size:15px' }, 'Mover para'),
            default: () =>
              h(
                'ul',
                { id: 'ux-sheet-list', style: 'list-style:none;margin:0;padding:0' },
                items.map((t) => h('li', { style: 'padding:12px 0;border-bottom:1px solid var(--border)' }, t)),
              ),
            footer: () =>
              h(
                'button',
                {
                  type: 'button',
                  id: 'ux-sheet-cancel',
                  style: 'min-height:44px',
                  onClick: () => {
                    open.value = false
                    sync()
                  },
                },
                'Cancelar',
              ),
          },
        ),
        h(
          AppDialog,
          {
            modelValue: dialog.value,
            label: 'Diálogo de teste',
            sheetOnPhone: true,
            'onUpdate:modelValue': (v: boolean) => {
              dialog.value = v
              sync()
            },
          },
          () =>
            h('div', { id: 'ux-dialog-body', style: 'padding:16px' }, [
              h('h2', { style: 'margin:0 0 8px;font-size:15px' }, 'Diálogo de teste'),
              h('p', { style: 'margin:0' }, 'Conteúdo do diálogo.'),
              h('button', { type: 'button', id: 'ux-dialog-ok', style: 'min-height:44px;margin-top:12px' }, 'Ok'),
            ]),
        ),
      ]
    },
  }).mount(el)
}
