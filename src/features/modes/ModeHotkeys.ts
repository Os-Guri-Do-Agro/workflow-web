import { defineComponent, onBeforeUnmount, onMounted } from 'vue'
import { useAppMode } from '@/composables/useAppMode'
import { modeFromKeyEvent } from './mode-hotkeys'

/**
 * Liga os atalhos de modo (Alt+1, Alt+2, Alt+3, Alt+0; spec central/01 v1.1,
 * M18) só enquanto a moldura logada está montada: o AppShell põe este
 * componente dentro dela, então no login, nas páginas públicas, na escolha e
 * na moldura só da ala os atalhos não existem.
 */
export default defineComponent({
  name: 'ModeHotkeys',
  setup() {
    const app = useAppMode()

    function onKeydown(e: KeyboardEvent) {
      if (e.defaultPrevented) return
      const mode = modeFromKeyEvent(e, app.availableModes.value)
      if (!mode) return
      // Diálogo modal aberto (Ctrl K, confirmação, folha do celular): a troca
      // aconteceria escondida atrás dele.
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return
      e.preventDefault()
      if (mode !== app.mode.value) app.switchMode(mode)
    }

    onMounted(() => window.addEventListener('keydown', onKeydown))
    onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
    return () => null
  },
})
