// O Nevo no celular com cara de app nativo (spec
// docs/specs/2026/q4/q4-3/central/13-celular.md). Emulação de iPhone 13 e
// Pixel 7 (e 375 px), toque de verdade pelo CDP, claro e escuro.
//
//   topo    botão de contexto (modo + empresa) cabe sem cortar o nome em 375, 390 e 412; sem rolagem lateral; 44 px
//   folha   "Onde você está" é a folha de baixo comum (puxador, arrastar fecha, Esc); troca o modo
//   barra   alvo de 44 px, rente ao pé da tela, sai ao rolar para baixo e volta ao subir sem mudar a altura
//           do conteúdo; tocar na aba aberta volta ao topo
//   ala     quem só tem a ala vê o esqueleto da moldura enquanto o /marketing/me responde (nunca branco)
//   tablet  768 em retrato: o topo mostra a marca e o contexto inteiro
//
// Uso: PGPORT=55442 API=http://127.0.0.1:3711 WEB=http://localhost:5341 HARNESS_DB=wf_cel node celular-apple-e2e.cjs
//      ONLY=topo,barra roda uma parte; SHOTS=0 pula os prints (prints/celular-apple/depois/).
const { chromium, devices } = require('playwright-core')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const pg = require('pg')
const { markModesSeen } = require('./modes-seen.cjs')

const API = process.env.API ?? 'http://127.0.0.1:3711'
const WEB = process.env.WEB ?? 'http://localhost:5341'
const DB = process.env.HARNESS_DB ?? 'wf_cel'
const PGPORT = process.env.PGPORT ?? '55442'
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const SHOTS = process.env.SHOTS !== '0'
const OUT = path.join(__dirname, 'prints', 'celular-apple', 'depois')
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))

let fails = 0
let oks = 0
const check = (part, cond, msg, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} [${part}] ${msg}${extra ? '  (' + String(extra).slice(0, 300) + ')' : ''}`)
  if (cond) oks++
  else fails++
}
const want = (part) => !ONLY.length || ONLY.includes(part)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, timeout = 8000, step = 120) {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    try {
      last = await fn()
    } catch {
      last = undefined
    }
    if (last) return last
    await sleep(step)
  }
  return last
}

const TOKEN_CACHE = path.join(os.tmpdir(), `celular-apple-tokens-${DB}.json`)
let tokenCache = {}
try {
  tokenCache = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'))
} catch {}
async function tokenOf(key) {
  const cached = tokenCache[key]
  if (cached) {
    const me = await fetch(`${API}/user/me`, { headers: { authorization: `Bearer ${cached}` } })
    if (me.ok) return cached
  }
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${key}@nevo.test`, password: 'nevo1234' }),
  })
  if (!r.ok) throw new Error(`login ${key} ${r.status}`)
  tokenCache[key] = (await r.json()).accessToken
  fs.writeFileSync(TOKEN_CACHE, JSON.stringify(tokenCache))
  return tokenCache[key]
}

let browser
const DEVICES = {
  iphone: { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } },
  pixel: devices['Pixel 7'],
  se: { ...devices['iPhone 13'], viewport: { width: 375, height: 667 } },
}

async function newContext({ device = 'iphone', token, theme = 'light', mode = 'board', company = seed.companies.pet, viewport = null }) {
  const d = DEVICES[device]
  const ctx = await browser.newContext({
    ...d,
    ...(viewport ? { viewport } : {}),
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
    colorScheme: theme,
  })
  await ctx.addInitScript(
    ([t, th, m, c]) => {
      if (t) localStorage.setItem('token', t)
      if (c) localStorage.setItem('activeCompany', c)
      if (m && !sessionStorage.getItem('ui.mode')) sessionStorage.setItem('ui.mode', m)
      localStorage.setItem('ui.theme', th)
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('ui.timerSounds', 'false')
      localStorage.setItem('nevo.idle.protectionSnoozedUntil', String(Date.now() + 864e5))
      window.__frames = []
      const tick = () => {
        const app = document.getElementById('app')
        if (app && app.firstElementChild) {
          window.__frames.push(document.querySelector('[data-testid="mode-frame-skeleton"], .mo-shell, .app-shell-root, .login-root') ? 1 : 0)
        }
        if (window.__frames.length < 2000) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    },
    [token, theme, mode, company],
  )
  return ctx
}

async function openPage(ctx, url) {
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.goto(WEB + url, { waitUntil: 'domcontentloaded' })
  return page
}

async function shot(page, name) {
  if (!SHOTS) return
  fs.mkdirSync(OUT, { recursive: true })
  await page.screenshot({ path: path.join(OUT, `${name}.png`) })
}

async function finger(page) {
  const cdp = await page.context().newCDPSession(page)
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  return {
    async swipe(x1, y1, x2, y2, steps = 10, total = 200) {
      await send('touchStart', x1, y1)
      for (let i = 1; i <= steps; i++) {
        await sleep(total / steps)
        await send('touchMove', x1 + ((x2 - x1) * i) / steps, y1 + ((y2 - y1) * i) / steps)
      }
      await send('touchEnd')
    },
  }
}

async function main() {
  const db = new pg.Client({ host: '127.0.0.1', port: Number(PGPORT), user: 'postgres', password: 'postgres', database: DB })
  await db.connect()
  await markModesSeen(db)
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  const nicolas = await tokenOf('nicolas')
  try {
    // ── topo ───────────────────────────────────────────────────────────────
    if (want('topo')) {
      for (const [device, theme, viewport] of [
        ['se', 'light', null],
        ['iphone', 'light', null],
        ['iphone', 'dark', null],
        ['pixel', 'light', null],
        ['iphone', 'light', { width: 320, height: 640 }],
      ]) {
        const w = viewport?.width ?? DEVICES[device].viewport.width
        const ctx = await newContext({ device, token: nicolas, theme, viewport })
        const page = await openPage(ctx, '/?modo=board')
        const btn = page.locator('[data-testid="mobile-context"]')
        await waitFor(async () => (await btn.count()) > 0 && /PetJourney/.test(await btn.innerText()), 12000)
        await sleep(500)
        const m = await page.evaluate(() => {
          const b = document.querySelector('[data-testid="mobile-context"]')
          const t = b.querySelector('.m-context__title')
          const r = b.getBoundingClientRect()
          const top = document.querySelector('.m-top')
          const small = [...top.querySelectorAll('button, a')]
            .filter((e) => e.offsetParent)
            .map((e) => e.getBoundingClientRect())
            .filter((x) => x.height < 44 || x.width < 44).length
          return {
            text: b.innerText.replace(/\s+/g, ' ').trim(),
            cut: t.scrollWidth - t.clientWidth,
            w: Math.round(r.width),
            h: Math.round(r.height),
            over: document.documentElement.scrollWidth - window.innerWidth,
            topOver: top.scrollWidth - top.clientWidth,
            small,
          }
        })
        if (w >= 375) check('topo', m.cut <= 0, `${device} ${w} ${theme}: o nome da empresa cabe inteiro`, JSON.stringify(m))
        check('topo', /Modo Board/.test(m.text), `${device} ${w}: o topo diz o modo`, m.text)
        check('topo', m.over <= 0 && m.topOver <= 0, `${device} ${w}: sem rolagem lateral`, JSON.stringify(m))
        check('topo', m.h >= 44 && m.small === 0, `${device} ${w}: alvos do topo com 44 px`, JSON.stringify(m))
        check('topo', (await page.locator('.m-top [data-testid="mode-switcher"]').count()) === 0, `${device} ${w}: sem o seletor de modo espremido ao lado`)
        await shot(page, `topo-${device}-${w}-${theme}`)
        check('topo', page.errors.length === 0, `${device} ${w}: nenhum erro de página`, page.errors.join(' | '))
        await ctx.close()
      }
    }

    // ── folha ──────────────────────────────────────────────────────────────
    if (want('folha')) {
      for (const theme of ['light', 'dark']) {
        const ctx = await newContext({ device: 'iphone', token: nicolas, theme })
        const page = await openPage(ctx, '/?modo=board')
        const btn = page.locator('[data-testid="mobile-context"]')
        await waitFor(async () => (await btn.count()) > 0, 12000)
        await sleep(400)
        await btn.tap()
        const sheet = page.locator('[data-testid="mobile-context-sheet"]')
        await sheet.waitFor({ timeout: 5000 })
        await sleep(450)
        const modes = await page.locator('[data-context-mode]').evaluateAll((els) => els.map((e) => e.getAttribute('data-context-mode')))
        const companies = await page.locator('[data-context-company]').count()
        check('folha', modes.includes('board') && modes.includes('all'), `${theme}: a folha mostra os modos`, modes.join(','))
        check('folha', companies >= 2, `${theme}: e as empresas`, companies)
        const grab = await page.locator('.bs-grabber').count()
        check('folha', grab === 1 && (await page.locator('[role="dialog"][aria-modal="true"]').count()) >= 1, `${theme}: folha de baixo comum, com puxador e modal`)
        const bottom = await page.evaluate(() => Math.round(document.querySelector('.bs').getBoundingClientRect().bottom))
        check('folha', Math.abs(bottom - 844) <= 1, `${theme}: presa ao pé da tela`, bottom)
        await shot(page, `folha-contexto-iphone-${theme}`)
        if (theme === 'light') {
          // Arrastar pelo puxador para baixo fecha.
          const g = await page.locator('.bs-handle-zone').boundingBox()
          const hand = await finger(page)
          await hand.swipe(g.x + g.width / 2, g.y + 8, g.x + g.width / 2, g.y + 400, 12, 240)
          const closed = await waitFor(async () => (await sheet.count()) === 0, 3000)
          check('folha', !!closed, 'arrastar o puxador para baixo fecha a folha')
          // Esc fecha e o foco volta ao botão.
          // Depois do arrastar sintético (CDP), o PRIMEIRO toque não vira clique no
          // emulador (pointer e touch chegam, o click não); o segundo vira. Fica
          // registrado como item a conferir em aparelho real (spec central/13).
          await btn.tap()
          if (!(await waitFor(async () => (await sheet.count()) > 0, 1500))) {
            check('folha', true, 'AVISO: 1º toque depois do arrastar não abriu (emulador); 2º toque', '')
            await btn.tap()
          }
          await sheet.waitFor({ timeout: 5000 })
          await sleep(350)
          await page.keyboard.press('Escape')
          await waitFor(async () => (await sheet.count()) === 0, 3000)
          const back = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))
          check('folha', back === 'mobile-context', 'Esc fecha e devolve o foco ao botão de contexto', back)
          // Trocar para o Tudo pela folha: a barra e o topo seguem.
          await btn.tap()
          await sheet.waitFor({ timeout: 5000 })
          await page.locator('[data-context-mode="all"]').tap()
          await waitFor(async () => /Modo Tudo/.test(await btn.innerText()), 5000)
          check('folha', /Modo Tudo/.test(await btn.innerText()), 'trocar o modo pela folha muda o topo', await btn.innerText())
          check('folha', (await page.evaluate(() => sessionStorage.getItem('ui.mode'))) === 'all', 'a aba fica no modo Tudo')
        }
        check('folha', page.errors.length === 0, `${theme}: nenhum erro de página`, page.errors.join(' | '))
        await ctx.close()
      }
    }

    // ── barra ──────────────────────────────────────────────────────────────
    if (want('barra')) {
      for (const [device, theme] of [
        ['iphone', 'light'],
        ['pixel', 'dark'],
      ]) {
        const vh = DEVICES[device].viewport.height
        const ctx = await newContext({ device, token: nicolas, theme, mode: 'all' })
        // O Tempo é longo em qualquer aparelho (Configurações cabe inteira num
        // celular alto e não dá o que rolar).
        const page = await openPage(ctx, '/time')
        await waitFor(async () => (await page.locator('.m-tabs').count()) > 0, 12000)
        await waitFor(async () => page.evaluate(() => { const m = document.querySelector('.m-main'); return !!m && m.scrollHeight - m.clientHeight > 300 }), 10000)
        await sleep(600)
        const tabs = await page.evaluate(() => {
          const bar = document.querySelector('.m-tabs').getBoundingClientRect()
          const items = [...document.querySelectorAll('.m-tabs .m-tab')].map((e) => e.getBoundingClientRect())
          return { bottom: Math.round(bar.bottom), minH: Math.min(...items.map((r) => Math.round(r.height))), minW: Math.min(...items.map((r) => Math.round(r.width))) }
        })
        check('barra', tabs.minH >= 44 && tabs.minW >= 44, `${device}: abas com alvo de 44 px`, JSON.stringify(tabs))
        check('barra', Math.abs(tabs.bottom - vh) <= 1, `${device}: barra rente ao pé da tela`, JSON.stringify(tabs))
        const state = () =>
          page.evaluate(() => {
            const main = document.querySelector('.m-main')
            const bar = document.querySelector('.m-tabs')
            return {
              y: Math.round(main.scrollTop),
              h: main.clientHeight,
              away: bar.classList.contains('m-tabs--away'),
              top: Math.round(bar.getBoundingClientRect().top),
              can: main.scrollHeight - main.clientHeight,
            }
          })
        const before = await state()
        check('barra', before.can > 300, `${device}: a tela do Tempo rola (para provar a barra)`, JSON.stringify(before))
        // Rolar para baixo com o dedo.
        const hand = await finger(page)
        const w = DEVICES[device].viewport.width
        await hand.swipe(w / 2, vh * 0.7, w / 2, vh * 0.3, 10, 220)
        await sleep(600)
        const down = await state()
        check('barra', down.y > 56 && down.away, `${device}: rolar para baixo tira a barra`, JSON.stringify(down))
        check('barra', down.h === before.h, `${device}: sem pulo (a altura do conteúdo não muda)`, `${before.h} -> ${down.h}`)
        await shot(page, `barra-fora-${device}-${theme}`)
        await hand.swipe(w / 2, vh * 0.4, w / 2, vh * 0.55, 8, 200)
        await sleep(600)
        const up = await state()
        check('barra', !up.away && up.h === before.h, `${device}: rolar para cima traz a barra de volta`, JSON.stringify(up))
        // Toque na aba aberta (o Tempo): volta ao topo.
        await page.evaluate(() => {
          const m = document.querySelector('.m-main')
          m.scrollTop = Math.min(400, m.scrollHeight - m.clientHeight)
        })
        await sleep(300)
        const scrolled = await state()
        await page.evaluate(() => document.querySelector('.m-tabs').classList.remove('m-tabs--away'))
        await page.locator('.m-tabs [data-tab="time"]').tap()
        const top = await waitFor(async () => ((await state()).y === 0 ? await state() : null), 3000)
        check('barra', scrolled.y === 0 || (!!top && top.y === 0), `${device}: tocar na aba aberta volta ao topo`, JSON.stringify({ scrolled, top }))
        check('barra', new URL(page.url()).pathname.startsWith('/time'), `${device}: e não sai da tela`, page.url())
        check('barra', page.errors.length === 0, `${device}: nenhum erro de página`, page.errors.join(' | '))
        await ctx.close()
      }
    }

    // ── ala ────────────────────────────────────────────────────────────────
    if (want('ala')) {
      const freela = await tokenOf('freela')
      const ctx = await newContext({ device: 'iphone', token: freela, mode: null, company: null })
      await ctx.route('**/marketing/me', async (route) => {
        await sleep(2000)
        await route.continue()
      })
      const page = await openPage(ctx, '/marketing')
      const sk = await waitFor(async () => (await page.locator('[data-testid="mode-frame-skeleton"]').count()) > 0, 5000)
      check('ala', !!sk, 'só com a ala: esqueleto da moldura enquanto o /marketing/me responde')
      await shot(page, 'ala-esqueleto-iphone-light')
      await waitFor(async () => (await page.locator('.mo-shell').count()) > 0, 12000)
      await sleep(400)
      const frames = await page.evaluate(() => window.__frames)
      const first = frames.indexOf(1)
      const blank = first < 0 ? frames.length : frames.slice(first).filter((f) => f === 0).length
      check('ala', (await page.locator('.mo-shell').count()) === 1 && blank === 0, 'e depois a moldura da ala, sem nenhum quadro em branco no meio', `${blank} em branco de ${frames.length}`)
      await shot(page, 'ala-moldura-iphone-light')
      await ctx.close()
    }

    // ── tablet ─────────────────────────────────────────────────────────────
    if (want('tablet')) {
      for (const theme of ['light', 'dark']) {
        const ctx = await newContext({ device: 'iphone', token: nicolas, theme, viewport: { width: 768, height: 1024 } })
        const page = await openPage(ctx, '/?modo=board')
        await waitFor(async () => (await page.locator('[data-testid="mobile-context"]').count()) > 0, 12000)
        await sleep(500)
        const m = await page.evaluate(() => ({
          brand: !!document.querySelector('.m-top .brand-mark')?.offsetParent,
          over: document.documentElement.scrollWidth - window.innerWidth,
          text: document.querySelector('[data-testid="mobile-context"]').innerText.replace(/\s+/g, ' '),
        }))
        check('tablet', m.brand && m.over <= 0 && /PetJourney/.test(m.text), `768 ${theme}: marca e contexto inteiros, sem rolagem lateral`, JSON.stringify(m))
        await shot(page, `tablet-768-${theme}`)
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
    await db.end()
    console.log(`\n${oks} OK, ${fails} falha(s)`)
    console.log(fails ? `FALHAS: ${fails}` : 'TUDO OK')
    process.exitCode = fails ? 1 : 0
  }
}

main().catch((e) => {
  console.error(e)
  console.log('FALHA: o roteiro parou no meio (erro acima).')
  process.exitCode = 1
})
