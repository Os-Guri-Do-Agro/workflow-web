import type { App, Directive } from 'vue'

/**
 * `v-press` (spec central/09, X1): estado pressionado em qualquer elemento.
 *
 * Todo `<button>` e `[role=button]` já afunda sozinho (styles/motion.css). A
 * diretiva é para o resto: card clicável, linha de lista, `div` com `@click`.
 *
 *   <article v-press @click="abrir">          afunda 2% (card, chip, tile)
 *   <li v-press="'row'" @click="abrir">       escurece 5% (linha larga)
 */
type PressKind = 'scale' | 'row' | undefined

function apply(el: HTMLElement, kind: PressKind) {
  el.classList.toggle('press-row', kind === 'row')
  el.classList.toggle('press', kind !== 'row')
}

export const vPress: Directive<HTMLElement, PressKind> = {
  mounted(el, binding) {
    apply(el, binding.value)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) apply(el, binding.value)
  },
}

export default {
  install(app: App) {
    app.directive('press', vPress)
    // O Safari do iPhone só aplica `:active` no toque se a página escuta
    // `touchstart` em algum lugar. Um ouvinte vazio e passivo resolve, sem
    // custo de rolagem.
    if (typeof document !== 'undefined') {
      document.addEventListener('touchstart', () => {}, { passive: true })
    }
  },
}
