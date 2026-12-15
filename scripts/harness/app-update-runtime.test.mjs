// Atualização do app (spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md,
// Parte A, AC1 e AC2): o RUNTIME (src/composables/useAppUpdate.ts) com o
// vue-router de verdade, sem navegador. As regras puras estão em
// app-update.test.mjs; aqui o que só aparece ligando as peças:
//   - quando sai a ida ao /version.json (e que dev não liga nada);
//   - id diferente: aviso UMA vez e a próxima troca de tela vira location.assign,
//     com a navegação do roteador abortada; query e parâmetro da mesma tela não;
//   - voltar/avançar com versão nova: recarrega sem o roteador desfazer o passo;
//   - vite:preloadError numa troca de tela: assign do destino, trava de 30 s em
//     sessionStorage; fora de troca de tela (hover) não recarrega; sem
//     sessionStorage de verdade (storage-shim) não recarrega.
//
// O navegador é de mentira (window, document, location, history,
// sessionStorage, fetch e relógio) e o vue-sonner vira um gravador. Compila
// com o esbuild do projeto, como o whats-new.test.mjs.
//
// Uso: node scripts/harness/app-update-runtime.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'app-update-'))

/** Compila o runtime com o id de build dado e devolve o caminho do módulo. */
async function bundle(buildId) {
  const out = await esbuild.build({
    stdin: {
      contents: [
        "export { startAppUpdates } from '@/composables/useAppUpdate'",
        "export { createRouter, createMemoryHistory } from 'vue-router'",
      ].join('\n'),
      resolveDir: ROOT,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    logLevel: 'silent',
    define: {
      __NEVO_BUILD__: JSON.stringify(buildId),
      'import.meta.env.BASE_URL': '"/"',
      'process.env.NODE_ENV': '"production"',
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    plugins: [
      {
        name: 'nevo-stubs',
        setup(build) {
          build.onResolve({ filter: /^@\// }, (args) => ({ path: path.join(ROOT, 'src', `${args.path.slice(2)}.ts`) }))
          build.onResolve({ filter: /^vue-sonner$/ }, () => ({ path: 'vue-sonner', namespace: 'stub' }))
          build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents: 'export const toast = (...args) => globalThis.__toasts.push(args)',
            loader: 'js',
          }))
        },
      },
    ],
  })
  const file = path.join(TMP, `runtime-${buildId}.mjs`)
  fs.writeFileSync(file, out.outputFiles[0].text)
  return file
}

// ── Navegador de mentira ─────────────────────────────────────────────────────
const SEC = 1000
const MIN = 60 * SEC
let clock = Date.parse('2026-12-15T12:00:00Z')
const realNow = Date.now
Date.now = () => clock

class FakeStorage {
  #m = new Map()
  getItem(k) {
    return this.#m.has(k) ? this.#m.get(k) : null
  }
  setItem(k, v) {
    this.#m.set(k, String(v))
  }
  removeItem(k) {
    this.#m.delete(k)
  }
}
globalThis.Storage = FakeStorage
globalThis.__toasts = []

const browser = {
  url: '/',
  assigned: [],
  reloads: 0,
  fetches: [],
  /** O que o /version.json responde: objeto, 'erro' (rede), 404 ou 'html'. */
  remote: { id: 'build-a' },
  ticks: [],
}

const parseUrl = () => {
  const u = new URL(browser.url, 'https://nevo.test')
  return { pathname: u.pathname, search: u.search, hash: u.hash }
}

/**
 * Janela e documento NOVOS a cada caso: cada caso importa uma instância nova do
 * módulo, e os ouvintes da anterior não podem ouvir os eventos deste.
 */
let win
function freshBrowser() {
  browser.assigned = []
  browser.reloads = 0
  browser.fetches = []
  browser.ticks = []
  browser.url = '/'
  globalThis.__toasts = []
  win = Object.assign(new EventTarget(), {
    location: {
      get pathname() {
        return parseUrl().pathname
      },
      get search() {
        return parseUrl().search
      },
      get hash() {
        return parseUrl().hash
      },
      assign: (href) => browser.assigned.push(href),
      reload: () => browser.reloads++,
    },
    history: { state: { current: '/' } },
    sessionStorage: new FakeStorage(),
    setInterval: (fn) => browser.ticks.push(fn),
    setTimeout: () => 0,
    clearTimeout: () => {},
  })
  globalThis.window = win
  // O vue-router lê `history.state` solto (o global do navegador).
  globalThis.history = win.history
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', querySelector: () => null })
}
freshBrowser()

globalThis.fetch = async (url, options) => {
  browser.fetches.push({ url, options })
  if (browser.remote === 'erro') throw new TypeError('Failed to fetch')
  if (browser.remote === 404) return { ok: false, status: 404, json: async () => ({}) }
  if (browser.remote === 'html') return { ok: true, status: 200, json: async () => JSON.parse('<!doctype html>') }
  return { ok: true, status: 200, json: async () => browser.remote }
}

/** O endereço da aba e o `history.state` do roteador, como o navegador faria. */
function setUrl(fullPath) {
  browser.url = fullPath
  win.history.state = { current: fullPath }
}

const settle = () => new Promise((resolve) => setImmediate(resolve))
async function fire(target, type) {
  target.dispatchEvent(new Event(type))
  await settle()
  await settle()
}

/** O mesmo que o `__vitePreload` do Vite faz quando o pedaço não existe mais. */
function vitePreloadFail() {
  return Promise.reject(new Error('Failed to fetch dynamically imported module')).catch((err) => {
    const e = new Event('vite:preloadError', { cancelable: true })
    e.payload = err
    win.dispatchEvent(e)
    if (!e.defaultPrevented) throw err
  })
}

const View = { render: () => null }
const lazy = (state) => () => (state.fail ? vitePreloadFail() : Promise.resolve({ default: View }))

async function makeRouter(mod, routes) {
  const history = mod.createMemoryHistory('/')
  const router = mod.createRouter({ history, routes })
  // Como em router/index.ts: guarda que redireciona, registrada antes.
  router.beforeEach((to) => (to.path === '/antigo' ? '/board' : undefined))
  // O navegador acompanha o roteador quando a navegação termina.
  router.afterEach((to, _from, failure) => {
    if (!failure) setUrl(to.fullPath)
  })
  return { router, history }
}

const devFile = await bundle('dev')
const prodFile = await bundle('build-a')

test('dev: nada liga (nem ida à rede, nem guarda)', async () => {
  freshBrowser()
  const mod = await import(pathToFileURL(devFile).href)
  const { router } = await makeRouter(mod, [{ path: '/', component: View }, { path: '/board', component: View }])
  mod.startAppUpdates(router)
  await router.push('/')
  clock += 30 * MIN
  browser.remote = { id: 'build-b' }
  await fire(win, 'focus')
  await fire(document, 'visibilitychange')
  assert.equal(browser.fetches.length, 0)
  assert.equal(browser.ticks.length, 0, 'sem relógio')
  await router.push('/board')
  assert.equal(router.currentRoute.value.path, '/board')
  assert.deepEqual(browser.assigned, [])
})

test('conferência, aviso único e a próxima troca de tela como carregamento completo', async () => {
  freshBrowser()
  browser.remote = { id: 'build-a' }
  const mod = await import(`${pathToFileURL(prodFile).href}?caso=versao`)
  const { router, history } = await makeRouter(mod, [
    { path: '/', component: View },
    { path: '/board', component: View },
    { path: '/notes/:id', component: View },
  ])
  mod.startAppUpdates(router)
  await router.push('/')
  assert.equal(browser.ticks.length, 1, 'um relógio')

  // A página acabou de carregar: o foco logo depois não vai à rede.
  clock += 10 * SEC
  await fire(win, 'focus')
  assert.equal(browser.fetches.length, 0, 'menos de 60 s desde a abertura')

  // Passou o minuto: confere, sem cache. Mesmo id: nada.
  clock += 55 * SEC
  await fire(win, 'focus')
  assert.equal(browser.fetches.length, 1)
  assert.match(browser.fetches[0].url, /^\/version\.json\?t=\d+$/)
  assert.equal(browser.fetches[0].options.cache, 'no-store')
  assert.equal(globalThis.__toasts.length, 0)

  // Menos de 60 s depois: não vai.
  clock += 30 * SEC
  await fire(document, 'visibilitychange')
  assert.equal(browser.fetches.length, 1)

  // Aba escondida: nem o relógio dos 10 min vai.
  document.visibilityState = 'hidden'
  clock += 11 * MIN
  browser.ticks[0]()
  await fire(document, 'visibilitychange')
  assert.equal(browser.fetches.length, 1)
  document.visibilityState = 'visible'

  // 404, erro de rede e index.html no lugar do JSON: em silêncio, nada muda.
  for (const remote of [404, 'erro', 'html', { id: '' }, {}]) {
    browser.remote = remote
    clock += 61 * SEC
    await fire(win, 'focus')
  }
  assert.equal(browser.fetches.length, 6)
  assert.equal(globalThis.__toasts.length, 0)
  await router.push('/notes/new')
  assert.equal(router.currentRoute.value.path, '/notes/new', 'sem versão nova a troca de tela é normal')
  assert.deepEqual(browser.assigned, [])

  // Relógio: 10 min desde a última conferência, com a aba visível.
  browser.remote = { id: 'build-b' }
  clock += 9 * MIN
  browser.ticks[0]()
  await settle()
  assert.equal(browser.fetches.length, 6, '9 min: ainda não')
  clock += 2 * MIN
  browser.ticks[0]()
  await settle()
  await settle()
  assert.equal(browser.fetches.length, 7, '11 min: confere')

  // Versão nova: aviso UMA vez, com "Atualizar agora" que recarrega.
  assert.equal(globalThis.__toasts.length, 1)
  const [message, options] = globalThis.__toasts[0]
  assert.equal(message, 'Saiu uma versão nova do Nevo.')
  assert.equal(options.action.label, 'Atualizar agora')
  assert.equal(browser.reloads, 0, 'nunca recarrega sozinho com a pessoa parada')
  options.action.onClick()
  assert.equal(browser.reloads, 1)
  browser.reloads = 0

  // Depois de achar, para de conferir (e o aviso não repete).
  clock += 20 * MIN
  await fire(win, 'focus')
  assert.equal(browser.fetches.length, 7)
  assert.equal(globalThis.__toasts.length, 1)

  // Mesma tela (parâmetro: nota nova que ganha id; query: filtro): segue normal.
  await router.replace('/notes/abc')
  assert.equal(router.currentRoute.value.fullPath, '/notes/abc')
  await router.push('/notes/abc?vista=lista')
  assert.equal(router.currentRoute.value.fullPath, '/notes/abc?vista=lista')
  assert.deepEqual(browser.assigned, [])

  // Troca de tela: carregamento completo do destino, e o roteador não troca.
  const failure = await router.push('/board?x=1')
  assert.ok(failure, 'navegação abortada')
  assert.deepEqual(browser.assigned, ['/board?x=1'])
  assert.equal(router.currentRoute.value.fullPath, '/notes/abc?vista=lista')

  // Destino redirecionado pelas guardas de antes: vai direto para o final.
  await router.push('/antigo')
  assert.deepEqual(browser.assigned, ['/board?x=1', '/board'])

  // Voltar do navegador (histórico: /, /notes/abc, /notes/abc?vista=lista).
  // Um passo é a mesma tela: segue normal.
  setUrl('/notes/abc')
  history.go(-1)
  await settle()
  await settle()
  assert.equal(router.currentRoute.value.fullPath, '/notes/abc')
  assert.equal(browser.reloads, 0)
  // Mais um volta para outra tela: o endereço já é o destino. Recarrega e a
  // navegação fica pendente (sem `history.go` brigando com o recarregamento).
  setUrl('/')
  history.go(-1)
  await settle()
  await settle()
  assert.equal(browser.reloads, 1, 'voltar: reload')
  assert.equal(browser.assigned.length, 2, 'voltar: sem assign')
  assert.equal(history.location, '/', 'o roteador não desfez o passo')
  assert.equal(browser.url, '/', 'o endereço continua no destino')
  assert.equal(router.currentRoute.value.fullPath, '/notes/abc', 'a tela fica até a página sair')
})

test('vite:preloadError: troca de tela recarrega no destino, 1 vez a cada 30 s; hover não', async () => {
  freshBrowser()
  browser.remote = { id: 'build-a' }
  const mod = await import(`${pathToFileURL(prodFile).href}?caso=preload`)
  const a = { fail: false }
  const b = { fail: false }
  const c = { fail: false }
  const { router } = await makeRouter(mod, [
    { path: '/', component: View },
    { path: '/a', component: lazy(a) },
    { path: '/b', component: lazy(b) },
    { path: '/c', component: lazy(c) },
  ])
  mod.startAppUpdates(router)
  await router.push('/')
  const errors = []
  router.onError((err) => errors.push(err))

  // 1ª: pedaço da tela /a sumiu. Assign do destino, instante gravado.
  a.fail = true
  await router.push('/a').catch(() => undefined)
  assert.deepEqual(browser.assigned, ['/a'])
  assert.equal(win.sessionStorage.getItem('nevo.reloadedAt'), String(clock))
  const firstAt = clock

  // 2ª em menos de 30 s (a página nova também falha): não recarrega, o erro segue.
  clock += 12 * SEC
  b.fail = true
  const fetchesBefore = browser.fetches.length
  await router.push('/b').catch(() => undefined)
  assert.deepEqual(browser.assigned, ['/a'], 'sem laço')
  assert.equal(win.sessionStorage.getItem('nevo.reloadedAt'), String(firstAt))
  assert.ok(errors.some((e) => /dynamically imported module/.test(String(e?.message))), 'o erro original seguiu')
  await settle()
  assert.equal(browser.fetches.length, fetchesBefore + 1, 'confere o version.json no lugar')

  // Depois de 30 s: pode de novo.
  clock += 19 * SEC
  await router.push('/b').catch(() => undefined)
  assert.deepEqual(browser.assigned, ['/a', '/b'])

  // Armazenamento bloqueado (storage-shim põe um objeto em memória): sem trava, sem recarregar.
  const realSession = win.sessionStorage
  win.sessionStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  c.fail = true
  clock += 2 * MIN
  await router.push('/c').catch(() => undefined)
  assert.deepEqual(browser.assigned, ['/a', '/b'])
  assert.equal(browser.reloads, 0)
  win.sessionStorage = realSession

  // Hover num link (pré-carregamento) com a pessoa parada na tela: não
  // recarrega. Confere o version.json e, com versão nova, só avisa.
  clock += 2 * MIN
  browser.remote = { id: 'build-b' }
  const fetchesBeforeHover = browser.fetches.length
  const hover = new Event('vite:preloadError', { cancelable: true })
  hover.payload = new Error('Failed to fetch dynamically imported module')
  win.dispatchEvent(hover)
  await settle()
  await settle()
  assert.equal(hover.defaultPrevented, false)
  assert.deepEqual(browser.assigned, ['/a', '/b'])
  assert.equal(browser.reloads, 0)
  assert.equal(browser.fetches.length, fetchesBeforeHover + 1)
  assert.equal(globalThis.__toasts.length, 1, 'aviso de versão nova')
})

test.after(() => {
  Date.now = realNow
  fs.rmSync(TMP, { recursive: true, force: true })
})
