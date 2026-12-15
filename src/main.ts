// PRIMEIRO de todos, e é obrigatório que continue sendo: navegador com
// armazenamento bloqueado (Opera/Brave com escudo, Firefox com proteção rígida,
// janela privada) faz o simples acesso a `localStorage` lançar, e o boot lê
// storage em vários pontos. Sem o shim, o resultado é tela branca só para essas
// pessoas. Ver utils/storage-shim.ts.
import '@/utils/storage-shim'

import '@fontsource-variable/figtree'
import '@fontsource-variable/figtree/wght-italic.css'
// A Inter NÃO é importada (dez/2026, spec central/09, X10): ela só aparecia na
// pilha do `--font-family` como "reserva", mas fonte da web que ainda não
// chegou não serve de reserva para outra que também não chegou. O que ela
// fazia de fato era baixar 47 a 83 KB por símbolo que a Figtree não tem. A
// Figtree vem com preload (vite.config.ts) e a reserva real é a do sistema.
import '@/styles/reset.css'
import '@/styles/controls.css'
import '@/styles/motion.css'
import '@/styles/typography.css'
import '@/styles/xp.css'
import '@/styles/overlays.css'
import '@/styles/menus.css'
import 'vue-sonner/style.css'

import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import vuetify from './plugins/vuetify'
import { createPinia } from 'pinia'
import { VueQueryPlugin } from '@tanstack/vue-query'
import { applyThemeTokens, type AccentName, type ThemeName } from '@/plugins/tokens'
import reveal from '@/plugins/reveal'
import press from '@/plugins/press'
import { queryClient } from '@/service/query-client'
import { startRealtimeQuerySync } from '@/composables/useRealtimeQuerySync'
import { startPushNavigation } from '@/composables/usePushNavigation'
import { startAppUpdates } from '@/composables/useAppUpdate'
import { hasSession } from '@/composables/useSession'
import { installPrefetch, vPrefetch, warmRouteCode } from '@/composables/ux/prefetch'
import { registerRoutePrefetchers } from '@/composables/ux/route-prefetchers'

// O echarts NÃO é registrado aqui de propósito. Registrar `VChart` global fazia
// os 536 KB da biblioteca entrarem no chunk de entrada, então quem abria a tela
// de login baixava os gráficos do dashboard. Cada componente que desenha gráfico
// importa `vue-echarts` e chama `use()` com os módulos que ele mesmo usa.

const initialTheme: ThemeName =
  (localStorage.getItem('ui.theme') as ThemeName | null) ||
  (localStorage.getItem('theme') as ThemeName | null) ||
  'dark'

const initialAccent: AccentName =
  (localStorage.getItem('ui.accent') as AccentName | null) || 'teal'

applyThemeTokens(initialTheme === 'light' ? 'light' : 'dark', initialAccent)

const warn = console.warn.bind(console)
console.warn = (...args) => {
  if (typeof args[0] === 'string' && args[0].includes('next()')) return
  warn(...args)
}

const app = createApp(App)

const pinia = createPinia()

app.use(pinia)
app.use(vuetify)
app.use(router)
// Motion: o app usa `motion-v` (componente `<Motion>`) onde precisa de física de
// mola. O `MotionPlugin` do `@vueuse/motion` ficou aqui desde a Fase P do design
// system registrando uma diretiva `v-motion` que nenhum componente usou.
// A instância vem de service/query-client para que logout, troca de empresa e a
// sincronização por socket possam mexer no mesmo cache que os componentes usam.
app.use(VueQueryPlugin, { queryClient })
// `v-reveal` (entrada com stagger; spec overhaul-visual-premium). O plugin só
// registra a diretiva — o gsap em si entra por import dinâmico no primeiro uso,
// então nada disso pesa no chunk de entrada.
app.use(reveal)
// Padrão de experiência (spec central/09): `v-press` (X1) e `v-prefetch` (X4).
app.use(press)
app.directive('prefetch', vPrefetch)

// Pré-carregamento de rota (X4): todo link interno baixa o código da rota e a
// consulta principal no hover de 80 ms, no foco e no toque. Instalado ANTES da
// primeira navegação, que é quando as funções de import das rotas ainda existem.
registerRoutePrefetchers(router)
installPrefetch(router, queryClient, { canFetch: () => hasSession.value })

// Liga os eventos de socket no cache (invalidação por empresa, catch-up na
// reconexão e ao voltar pra aba). Fora de componente porque a view que precisa
// do dado nem sempre está montada quando o evento chega.
startRealtimeQuerySync()

// Clique no push com o Nevo aberto: o service worker pede e o roteador troca de
// tela, sem recarregar o app (ala Marketing, R2 C1).
startPushNavigation(router)

// Aba aberta antes de um deploy (spec notas-a-vista-e-atualizacao, Parte A):
// confere o version.json, e com versão nova a próxima troca de tela carrega o
// código novo; pedaço antigo que sumiu recarrega no destino (trava de 30 s).
// Depois do `app.use(router)`: a guarda dele roda depois das de router/index.ts.
startAppUpdates(router)

// Sincronizar authStore com localStorage na inicialização
import('@/stores/authStores').then(({ useActiveCompanyId }) => {
  const savedId = localStorage.getItem('activeCompany')
  if (savedId) useActiveCompanyId().setCompanyId(savedId)
})

app.mount('#app')

// Celular não tem hover: com o navegador ocioso e rede boa, o código das telas
// de todo dia já desce antes do primeiro toque (só código, nenhum dado).
if (hasSession.value) warmRouteCode(['home', 'tasks', 'board', 'time'])
