import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import vuetify from 'vite-plugin-vuetify'

/**
 * Fonte sem piscar (spec central/09, X10): `<link rel="preload">` da woff2 da
 * Figtree no `<head>` do build. Sem isto o navegador só descobria a fonte depois
 * de baixar e ler o CSS de entrada, e a primeira tela saía na fonte do sistema
 * e trocava (o `font-display: swap` do fontsource). O nome tem hash, então só dá
 * para escrever a tag depois do bundle: por isso um plugin, e não o index.html.
 * Só o subconjunto `latin` (inclui os acentos do português, U+00C0 a U+00FF).
 */
function preloadFonts(patterns: RegExp[]): Plugin {
  let base = '/'
  return {
    name: 'nevo-preload-fonts',
    apply: 'build',
    configResolved(config) {
      base = config.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const files = Object.keys(ctx.bundle ?? {}).filter((file) => patterns.some((p) => p.test(file)))
        return files.map((file) => ({
          tag: 'link',
          attrs: { rel: 'preload', href: base + file, as: 'font', type: 'font/woff2', crossorigin: '' },
          injectTo: 'head-prepend' as const,
        }))
      },
    },
  }
}

/**
 * Atualização do app (spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md,
 * A1): cada build tem UM id, embutido no código (`__NEVO_BUILD__`) e gravado em
 * `dist/version.json`. A aba aberta compara os dois (`composables/useAppUpdate.ts`)
 * e, quando saiu versão nova, a próxima troca de tela carrega o código novo.
 * Em `vite dev` o id é `dev` e nada confere.
 */
function newBuildId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function versionFile(id: string): Plugin {
  return {
    name: 'nevo-version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: `${JSON.stringify({ id })}\n` })
    },
  }
}

/** Um id só, gerado quando o config carrega: o do código e o do version.json são o mesmo. */
const BUILD_ID = newBuildId()

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  // Harness: dois `vite` no mesmo projeto (agentes em paralelo) não podem
  // dividir o cache de dependências pré-empacotadas, senão um apaga o do outro
  // no meio da otimização. Sem a env, é o padrão do Vite.
  ...(process.env.VITE_CACHE_DIR ? { cacheDir: process.env.VITE_CACHE_DIR } : {}),
  define: {
    __NEVO_BUILD__: JSON.stringify(command === 'serve' ? 'dev' : BUILD_ID),
  },
  plugins: [
    vue(),
    // Só em `vite dev`. No build de produção o plugin não faz sentido e ainda
    // injeta o overlay de devtools no bundle que o usuário baixa.
    ...(command === 'serve' ? [vueDevTools()] : []),
    vuetify({ autoImport: true }),
    preloadFonts([/figtree-latin-wght-normal-[\w-]+\.woff2$/]),
    versionFile(BUILD_ID),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  /**
   * NÃO adicione `build.rollupOptions.output.manualChunks` aqui.
   *
   * Foi tentado e medido na R1 do épico workflow-v2, e piorou. Agrupar
   * bibliotecas grandes à mão (`editor`, `charts`, `vuetify`, `collab`) parece
   * certo e produz o efeito oposto: basta UM módulo do grupo ser alcançável pelo
   * grafo de entrada para o Rollup pendurar o chunk INTEIRO no carregamento
   * inicial. Números da medição, em JS baixado antes da primeira tela:
   *
   *   3,39 MB  antes (chunk único, zero rota lazy)
   *   1,61 MB  rotas lazy + manualChunks
   *   1,87 MB  rotas lazy + manualChunks (segunda tentativa de agrupamento)
   *   1,22 MB  rotas lazy, SEM manualChunks   <- o que está valendo
   *
   * A divisão automática do Rollup já cria os chunks compartilhados entre rotas
   * assíncronas sem esse efeito colateral. O que de fato reduziu o inicial foi:
   * (a) todas as rotas por `import()` em `router/index.ts`, (b) o painel do
   * assistente como `defineAsyncComponent` (tirou 314 KB de `highlight.js` da
   * entrada), (c) o echarts deixando de ser componente global no `main.ts`,
   * (d) dez/2026 (spec central/09, X10): o Vuetify sem `components`/`directives`
   * globais e sem a fonte `@mdi/font` (`plugins/vuetify.ts`). Entrada de
   * 1.203 KB (390 KB gzip) para 847 KB (283 KB gzip); CSS de entrada de 1.086 KB
   * para 380 KB. O `autoImport` abaixo já põe cada componente onde é usado.
   *
   * O que sobra do Vuetify na entrada (~310 KB sem minificar) é o núcleo e o que
   * as molduras usam (VOverlay, VMenu, VList, VCard, VImg). Sair dele é a R3 do épico.
   */
}))
