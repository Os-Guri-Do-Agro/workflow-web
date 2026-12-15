// "O que há de novo" na tela (src/core/components/shells/shared/WhatsNewButton.vue):
//   ponto     quem nunca viu vê o ponto; abrir mostra a lista com "Novo para você" e apaga o ponto
//   guardado  depois do reload o ponto não volta (localStorage whatsNew.seen)
//   abrir     "Abrir" de um item navega pelo router e fecha o painel
//   teclado   Esc fecha; o botão tem nome acessível
//   celular   no celular abre na folha de baixo, sem rolagem lateral; prints 1440 claro e 375 escuro
//   molduras  o botão existe no Command e no Focus
//
// Uso (Git Bash, a partir de scripts/harness):
//   PGPORT=55442 HARNESS_DB=wf_wave API=http://127.0.0.1:3661 WEB=http://localhost:5361 node novidades-e2e.cjs
const { chromium } = require('playwright-core')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3661'
const WEB = process.env.WEB ?? 'http://localhost:5361'
const DB = process.env.HARNESS_DB ?? 'wf_wave'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'novidades')
fs.mkdirSync(SHOTS, { recursive: true })
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const C = seed.companies

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra !== '' ? ' :: ' + String(extra).slice(0, 300) : ''}`
  results.push({ ok, line })
  console.log(line)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function login(email) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'nevo1234' }),
  }).then((x) => x.json())
  if (!r.accessToken) throw new Error('login: ' + JSON.stringify(r))
  return r.accessToken
}

async function ctxFor(browser, tk, { width = 1440, height = 900, theme = 'light', variant } = {}) {
  const mobile = width < 700
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' })
  await ctx.addInitScript(
    ([t, c, th, v]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', 'board')
      localStorage.setItem('ui.theme', th)
      if (v) localStorage.setItem('ui.shell', v)
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
    },
    [tk, C.pet, theme, variant ?? ''],
  )
  return ctx
}

;(async () => {
  const tk = await login('nicolas@nevo.test')
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
  try {
    const ctx = await ctxFor(browser, tk)
    const page = await ctx.newPage()
    page.errors = []
    page.on('pageerror', (e) => page.errors.push(e.message))
    await page.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="whats-new"]', { timeout: 30000 })
    await sleep(600)
    const btn = page.locator('[data-testid="whats-new"]').first()
    check('ponto: quem nunca viu vê o ponto', (await page.locator('[data-testid="whats-new-dot"]').count()) > 0)
    check('teclado: o botão tem nome acessível', /O que há de novo/.test((await btn.getAttribute('aria-label')) ?? ''))
    // O botão fica ao lado do sino.
    const near = await page.evaluate(() => {
      const a = document.querySelector('[data-testid="whats-new"]')?.getBoundingClientRect()
      const b = document.querySelector('.inbox-trigger')?.getBoundingClientRect()
      return a && b ? Math.abs(a.top - b.top) < 4 && Math.abs(b.left - a.right) < 24 : false
    })
    check('posição: ao lado do sino', near)

    await btn.click()
    const panel = page.locator('[data-testid="whats-new-panel"]')
    await panel.waitFor({ timeout: 5000 })
    const releases = await panel.locator('[data-release]').count()
    check('ponto: a lista abre com as entradas', releases >= 3, releases)
    check('ponto: as entradas aparecem como "Novo para você"', (await panel.getByText('Novo para você').count()) >= 1)
    check('ponto: abrir apaga o ponto', (await page.locator('[data-testid="whats-new-dot"]').count()) === 0)
    await page.screenshot({ path: path.join(SHOTS, 'novidades-1440-claro.png') })

    await page.keyboard.press('Escape')
    await sleep(300)
    check('teclado: Esc fecha', (await panel.count()) === 0)

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="whats-new"]', { timeout: 30000 })
    await sleep(500)
    check('guardado: depois do reload o ponto não volta', (await page.locator('[data-testid="whats-new-dot"]').count()) === 0)

    await page.locator('[data-testid="whats-new"]').first().click()
    await panel.waitFor({ timeout: 5000 })
    const go = panel.getByRole('button', { name: /Abrir/ }).first()
    await go.click()
    await sleep(1200)
    check('abrir: "Abrir" navega e fecha o painel', (await panel.count()) === 0 && new URL(page.url()).pathname !== '/', page.url())
    check('sem erro de página', page.errors.length === 0, page.errors.join(' | '))
    await ctx.close()

    // Focus (outra moldura)
    const fctx = await ctxFor(browser, tk, { variant: 'focus' })
    const fp = await fctx.newPage()
    await fp.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
    await sleep(3000)
    check('molduras: o botão está na moldura Focus', (await fp.locator('[data-testid="whats-new"]').count()) > 0)
    await fctx.close()

    // Celular: no topo de 375 px não cabe um botão a mais (cortava o nome da empresa). As
    // novidades moram no menu do avatar, com o ponto no avatar, e abrem na folha de baixo.
    const mctx = await ctxFor(browser, tk, { width: 375, height: 812, theme: 'dark' })
    const mp = await mctx.newPage()
    await mp.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
    const avatar = mp.locator('button[aria-label^="Abrir menu do usuário"]').first()
    await avatar.waitFor({ timeout: 30000 })
    await sleep(800)
    const over1 = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check('celular: o topo cabe em 375 px (sem rolagem lateral)', over1 <= 1, over1)
    check('celular: sem botão de novidades no topo (só no menu do avatar)', (await mp.locator('header [data-testid="whats-new"]:visible').count()) === 0)
    check('celular: o avatar tem o ponto de novidade', (await mp.locator('[data-testid="whats-new-dot"]').count()) > 0)
    await avatar.click()
    await mp.locator('[data-action="user-news"]').first().click()
    await mp.locator('[data-testid="whats-new-sheet"]').waitFor({ timeout: 5000 })
    check('celular: pelo menu do avatar abre na folha de baixo', true)
    await sleep(500)
    await mp.screenshot({ path: path.join(SHOTS, 'novidades-375-escuro.png') })
    await mctx.close()

    const sctx = await ctxFor(browser, tk, { width: 320, height: 700 })
    const sp = await sctx.newPage()
    await sp.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const over2 = await sp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check('celular: o topo cabe em 320 px', over2 <= 1, over2)
    await sp.screenshot({ path: path.join(SHOTS, 'topo-320.png') })
    await sctx.close()
  } finally {
    await browser.close()
  }
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length} OK, ${failed.length} falhas`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
