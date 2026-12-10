import 'vuetify/styles'
import { createVuetify } from 'vuetify'
import { mdi } from 'vuetify/iconsets/mdi'
import { aliases } from 'vuetify/iconsets/mdi-svg'
import { vuetifyThemeColors, type ThemeName } from './tokens'

const storedTheme = localStorage.getItem('ui.theme') || localStorage.getItem('theme')
const initialTheme: ThemeName = storedTheme === 'light' ? 'light' : 'dark'

/**
 * Dieta do pacote de entrada (spec central/09, X10), dez/2026:
 *
 * - SEM `components` e `directives` globais. O `import * as components` levava
 *   TODOS os componentes do Vuetify (e o CSS de cada um) para o pacote de
 *   entrada, anulando o `autoImport` do `vite-plugin-vuetify`, que já importa
 *   em cada `.vue` só o que o template usa. Nenhum código resolve componente do
 *   Vuetify por nome em tempo de execução (conferido: zero `resolveComponent`,
 *   `h('v-...')` ou `:is="'v-...'"`). Componente novo do Vuetify em template
 *   funciona sozinho; em render function, importe de `vuetify/components`.
 * - Ícones internos do Vuetify (seta do select, check, fechar) em SVG
 *   (`mdi-svg`), sem a fonte `@mdi/font` (346 KB de CSS + 394 KB de woff2). A
 *   classe `mdi-*` em string continua resolvida pelo conjunto `mdi`, mas a
 *   folha de estilo da fonte não é mais carregada: ícone novo é lucide.
 */
export default createVuetify({
  icons: {
    defaultSet: 'mdi',
    aliases,
    sets: { mdi },
  },
  theme: {
    defaultTheme: initialTheme,
    themes: {
      light: { dark: false, colors: vuetifyThemeColors.light },
      dark: { dark: true, colors: vuetifyThemeColors.dark },
    },
  },
  defaults: {
    VDialog: { scrimOpacity: 0.6 },
    // Padroniza todos os selects/inputs: mesma variante, densidade e detalhes.
    VSelect: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VAutocomplete: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VCombobox: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VTextField: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
    VFileInput: { variant: 'outlined', density: 'comfortable', hideDetails: 'auto' },
  },
})
