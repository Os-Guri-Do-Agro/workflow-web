// Atualização do app (spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md, Parte A)
// com DOIS builds de produção de verdade e um navegador de verdade:
//   versao   aba aberta no build A; sai o build B; ao conferir, o aviso aparece UMA vez;
//            trocar só a query não recarrega; trocar de tela carrega o B
//   pedaco   aba no A abre uma tela que ainda não baixou: o pedaço antigo sumiu (404) e a
//            página recarrega já no destino, no B, sem tela de erro, com a trava gravada
//   laco     version.json igual ou ausente: nenhum aviso e nenhum recarregamento; um segundo
//            pedaço sumido dentro de 30 s não recarrega de novo
//
// Uso (Git Bash, a partir de scripts/harness, com a API do harness no ar):
//   API=http://127.0.0.1:3661 HARNESS_DB=wf_wave node app-update-e2e.cjs
// Builda duas vezes numa pasta temporária (apagada no fim) e sobe o próprio `vite preview`
// na 4173, a porta de preview que a API aceita no CORS. O relógio da página é o do
// Playwright: o minuto entre conferências passa com `clock.fastForward`.
const { chromium } = require('playwright-core')
const { spawn, spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3661'
const DB = process.env.HARNESS_DB ?? 'wf_wave'
const PORT = 4173
const WEB = `http://localhost:${PORT}`
const ROOT = path.resolve(__dirname, '..', '..')
const VITE = path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'nevo-app-update-'))
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const COMPANY = seed.companies.pet
const SHOTS = process.env.SHOTS ?? ''
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true })

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra !== '' ? ' :: ' + String(extra).slice(0, 300) : ''}`
  results.push({ ok, line })
  console.log(line)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, timeout = 10000, step = 200) {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    last = await fn().catch(() => null)
    if (last) return last
    await sleep(step)
  }
  return last
}

function buildInto(label) {
  const t = Date.now()
  const r = spawnSync(process.execPath, [VITE, 'build', '--outDir', OUT, '--emptyOutDir', '--logLevel', 'error'], {
    cwd: ROOT,
    env: { ...process.env, VITE_API_URL: API },
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
  })
  if (r.status !== 0) throw new Error(`build ${label} falhou: ${r.stderr || r.stdout}`)
  const id = JSON.parse(fs.readFileSync(path.join(OUT, 'version.json'), 'utf8')).id
  console.log(`[build ${label}] ${id} em ${Math.round((Date.now() - t) / 1000)} s`)
  return id
}

let preview = null
async function startPreview() {
  preview = spawn(process.execPath, [VITE, 'preview', '--outDir', OUT, '--port', String(PORT), '--strictPort'], {
    cwd: ROOT,
    stdio: 'ignore',
  })
  const up = await waitFor(async () => (await fetch(WEB + '/version.json', { cache: 'no-store' })).ok || null, 30000, 300)
  if (!up) throw new Error('vite preview não subiu na ' + PORT)
}
async function stopPreview() {
  if (!preview) return
  const p = preview
  preview = null
  p.kill()
  await new Promise((r) => (p.exitCode !== null ? r() : p.once('exit', r)))
}

let token
async function newCtx(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' })
  await ctx.clock.install()
  await ctx.addInitScript(
    ([t, c]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', 'board')
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('whatsNew.seen', '9999')
      localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
    },
    [token, COMPANY],
  )
  return ctx
}

/** Abre a rota e marca a janela: a marca some se a página recarregar. */
async function openMarked(ctx, route) {
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.goto(WEB + route, { waitUntil: 'load' })
  await page.waitForFunction(() => !!document.querySelector('#app')?.__vue_app__, null, { timeout: 30000 })
  await sleep(1500)
  await page.evaluate(() => {
    window.__mark = 'antes'
  })
  return page
}
const marked = (page) => page.evaluate(() => window.__mark === 'antes').catch(() => false)
const entryScript = (page) =>
  page.evaluate(() => document.querySelector('script[type="module"][src*="/assets/index-"]')?.getAttribute('src') ?? '').catch(() => '')
const routerGo = (page, how, to) =>
  page.evaluate(
    ([h, t]) => {
      const r = document.querySelector('#app').__vue_app__.config.globalProperties.$router
      void r[h](t).catch(() => {})
    },
    [how, to],
  )
async function confer(ctx, page) {
  await ctx.clock.fastForward('02:00')
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
}
const toast = (page) => page.locator('[data-testid="app-update-toast"]')

;(async () => {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'nicolas@nevo.test', password: 'nevo1234' }),
  }).then((x) => x.json())
  token = r.accessToken
  check('setup: login na API do harness', !!token)

  const idA = buildInto('A')
  await startPreview()
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
  try {
    const ctx1 = await newCtx(browser)
    const p1 = await openMarked(ctx1, '/notes')
    const ctx2 = await newCtx(browser)
    const p2 = await openMarked(ctx2, '/notes')
    const entryA = await entryScript(p1)
    check('setup: duas abas abertas no build A', !!entryA && (await marked(p1)) && (await marked(p2)), entryA)

    // Sem deploy: conferir não avisa nada (version.json igual).
    await confer(ctx1, p1)
    await sleep(1500)
    check('laco: version.json igual, sem aviso', (await toast(p1).count()) === 0)

    // ── deploy ──────────────────────────────────────────────────────────
    await stopPreview()
    const idB = buildInto('B')
    await startPreview()
    check('setup: o build B tem outro id', idA !== idB, `${idA} -> ${idB}`)

    // ── pedaco ──────────────────────────────────────────────────────────
    await routerGo(p2, 'push', '/roadmap')
    await waitFor(async () => (await p2.url()).includes('/roadmap') && !(await marked(p2)) || null, 20000)
    await p2.waitForLoadState('load')
    await sleep(1500)
    const entryP2 = await entryScript(p2)
    const lock = await p2.evaluate(() => sessionStorage.getItem('nevo.reloadedAt')).catch(() => null)
    check('pedaco: abrir tela não baixada recarrega já no destino', p2.url().includes('/roadmap') && !(await marked(p2)), p2.url())
    check('pedaco: a página veio no build B', !!entryP2 && entryP2 !== entryA, entryP2)
    check('pedaco: a trava de 30 s ficou gravada', !!lock && Number(lock) > 0, lock)
    const errorScreen = await p2.getByText(/Algo deu errado|Failed to fetch dynamically imported module/i).count()
    check('pedaco: sem tela de erro', errorScreen === 0)

    // Um segundo pedaço sumido dentro dos 30 s não recarrega de novo (sem laço).
    await p2.evaluate(() => {
      window.__mark = 'antes'
    })
    await routerGo(p2, 'push', '/notes')
    await sleep(300)
    const prevented = await p2.evaluate(() => {
      const e = new Event('vite:preloadError', { cancelable: true })
      e.payload = new Error('teste')
      window.dispatchEvent(e)
      return e.defaultPrevented
    })
    await sleep(2000)
    check('laco: segundo pedaço sumido em menos de 30 s não recarrega', !prevented && (await marked(p2)))

    // ── versao ──────────────────────────────────────────────────────────
    await confer(ctx1, p1)
    const shown = await waitFor(async () => (await toast(p1).isVisible()) || null, 8000)
    const text = shown ? await toast(p1).innerText() : ''
    check('versao: conferir depois do deploy mostra o aviso', !!shown && /Saiu uma versão nova do Nevo/.test(text), text.replace(/\s+/g, ' '))
    check('versao: o aviso tem "Atualizar agora"', /Atualizar agora/.test(text))
    check('versao: o aviso não recarregou a página', await marked(p1))
    if (SHOTS) await p1.screenshot({ path: path.join(SHOTS, 'aviso-versao-nova.png') })
    // Os 2 min da conferência seguinte vencem os 15 s do aviso: ele sai e não volta.
    await confer(ctx1, p1)
    await sleep(1200)
    check('versao: o aviso não volta a cada conferência', (await toast(p1).count()) === 0, await toast(p1).count())

    await routerGo(p1, 'replace', { query: { teste: '1' } })
    await sleep(1500)
    check('versao: trocar só a query não recarrega', (await marked(p1)) && p1.url().includes('teste=1'), p1.url())

    await routerGo(p1, 'push', '/board')
    await waitFor(async () => (p1.url().includes('/board') && !(await marked(p1))) || null, 20000)
    await p1.waitForLoadState('load')
    await sleep(1200)
    const entryP1 = await entryScript(p1)
    check('versao: trocar de tela carrega o build B', p1.url().includes('/board') && !(await marked(p1)) && entryP1 !== entryA, `${p1.url()} ${entryP1}`)

    // ── laco: sem version.json ──────────────────────────────────────────
    const ctx3 = await newCtx(browser)
    const p3 = await openMarked(ctx3, '/notes')
    fs.unlinkSync(path.join(OUT, 'version.json'))
    await confer(ctx3, p3)
    await sleep(2000)
    check('laco: version.json ausente, sem aviso e sem recarregar', (await toast(p3).count()) === 0 && (await marked(p3)))

    const errs = [...p1.errors, ...p2.errors, ...p3.errors].filter((m) => !/dynamically imported module|Importing a module script failed|teste/.test(m))
    check('sem erro de página fora do pedaço que sumiu', errs.length === 0, errs.join(' | '))
    await Promise.all([ctx1.close(), ctx2.close(), ctx3.close()])
  } finally {
    await browser.close()
    await stopPreview()
    fs.rmSync(OUT, { recursive: true, force: true })
  }
  const failed = results.filter((x) => !x.ok)
  console.log(`\n${results.length - failed.length} OK, ${failed.length} falhas`)
  process.exit(failed.length ? 1 : 0)
})().catch(async (e) => {
  console.error(e)
  await stopPreview().catch(() => {})
  fs.rmSync(OUT, { recursive: true, force: true })
  process.exit(1)
})
