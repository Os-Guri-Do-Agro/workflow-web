// Notas à vista (spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md, Parte B), contra a API real:
//   avista    nota com texto mostra, sem tecla: "+ Inserir", atalhos no rodapé, histórico no topo e a lista ao lado
//   inserir   "+ Inserir" abre o menu de blocos e "tabela" insere a tabela
//   alca      o "+" da alça cria a linha abaixo com o menu aberto
//   rodape    "/" e "@" do rodapé abrem os menus; "Ctrl P" abre o ir para nota
//   estilo    "Texto ▾" troca o bloco para Título 2
//   modelos   nota vazia mostra os modelos; "Reunião" preenche título e texto, e grava
//   lista     trocar de nota pela lista ao lado não perde o que foi digitado; a ativa acende
//   recolher  recolher a lista guarda a escolha e o botão do topo traz de volta
//   larguras  1280 com lista e sem rolagem lateral; 1180 sem lista; 375 sem barra nem rodapé de atalhos
//
// Uso (Git Bash, a partir de scripts/harness):
//   PGPORT=55442 HARNESS_DB=wf_wave API=http://127.0.0.1:3661 WEB=http://localhost:5361 node notas-a-vista-e2e.cjs
// Apaga o que criou no fim (as notas desta rodada levam o carimbo no título).
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3661'
const WEB = process.env.WEB ?? 'http://localhost:5361'
const DB = process.env.HARNESS_DB ?? 'wf_wave'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'notas-a-vista')
fs.mkdirSync(SHOTS, { recursive: true })
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const C = seed.companies
const STAMP = 'av' + Date.now().toString(36).slice(-5)

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra !== '' ? ' :: ' + String(extra).slice(0, 300) : ''}`
  results.push({ ok, line })
  console.log(line)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, timeout = 8000, step = 200) {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    last = await fn().catch(() => null)
    if (last) return last
    await sleep(step)
  }
  return last
}
const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
const one = async (s, p) => (await db.query(s, p)).rows[0]

let tk
async function api(method, route, body) {
  const r = await fetch(API + route, {
    method,
    headers: { authorization: 'Bearer ' + tk, 'x-company-id': C.pet, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  let data = null
  try {
    data = await r.json()
  } catch {}
  return { status: r.status, data }
}

async function newCtx(browser, { width = 1440, height = 900, theme = 'light', extra = {} } = {}) {
  const mobile = width < 700
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' })
  await ctx.addInitScript(
    ([t, c, th, ex]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', 'board')
      localStorage.setItem('ui.theme', th)
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('whatsNew.seen', '9999')
      localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
      for (const [k, v] of Object.entries(ex)) localStorage.setItem(k, v)
    },
    [tk, C.pet, theme, extra],
  )
  return ctx
}
const PM = '.note-prose .ProseMirror'
const savedContains = (id, text, timeout = 12000) =>
  waitFor(async () => {
    const n = await one('SELECT title, content FROM "Note" WHERE id=$1', [id])
    return n && (n.content?.includes(text) || n.title?.includes(text)) ? n : null
  }, timeout, 400)

// Rodapé: nenhum atalho passa da área livre (o canto do mascote) e a contagem
// não quebra linha. Devolve '' quando está tudo certo.
const footerProblem = (page) =>
  page.evaluate(() => {
    const f = document.querySelector('[data-testid="note-footer"]')
    if (!f) return 'sem rodapé'
    const limit = f.getBoundingClientRect().right - parseFloat(getComputedStyle(f).paddingRight) + 1
    const cut = [...f.querySelectorAll('.note-hint')]
      .filter((el) => el.offsetParent && el.getBoundingClientRect().right > limit)
      .map((el) => el.textContent.trim())
    if (cut.length) return 'cortado: ' + cut.join(', ')
    const tall = [...f.querySelectorAll(':scope > span')].some((s) => s.getBoundingClientRect().height > 20)
    return tall ? 'contagem quebrou linha' : ''
  })

async function openNote(page, id) {
  await page.goto(`${WEB}/notes/${id}`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector(PM, { timeout: 30000 })
  await sleep(1200)
}

;(async () => {
  await db.connect()
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'nicolas@nevo.test', password: 'nevo1234' }) }).then((x) => x.json())
  tk = r.accessToken
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
  try {
    const rich = (await api('POST', '/notes', { title: `Planejamento ${STAMP}`, content: '<h2>Contexto</h2><p>Texto de base da nota.</p><p>Segunda linha.</p>' })).data
    const other = (await api('POST', '/notes', { title: `Outra ${STAMP}`, content: '<p>outra nota</p>' })).data
    check('setup: notas criadas', !!rich?.id && !!other?.id)

    const ctx = await newCtx(browser)
    const page = await ctx.newPage()
    page.errors = []
    page.on('pageerror', (e) => page.errors.push(e.message))

    // ── avista ───────────────────────────────────────────────────────────
    await openNote(page, rich.id)
    const visible = async (sel) => page.locator(sel).first().isVisible().catch(() => false)
    check('avista: "+ Inserir" na barra', await visible('[data-testid="note-toolbar-insert"]'))
    check('avista: atalhos no rodapé (/ @ # [[)', (await visible('[data-testid="note-hint-slash"]')) && (await visible('[data-testid="note-hint-mention"]')) && (await visible('[data-testid="note-hint-task"]')) && (await visible('[data-testid="note-hint-note"]')))
    const fp1440 = await footerProblem(page)
    check('avista: rodapé inteiro sem corte em 1440', fp1440 === '', fp1440)
    check('avista: histórico no topo', await visible('[data-testid="note-history-open"]'))
    check('avista: lista ao lado com a nota acesa', (await visible('[data-testid="note-side-list"]')) && (await page.locator(`[data-testid="note-side-item"][data-id="${rich.id}"][data-active="true"]`).count()) === 1)
    const styleLabel = (await page.locator('[data-testid="note-toolbar-style"]').innerText()).trim()
    check('avista: a barra abre no estilo do começo da nota, não do fim', /Título 2/.test(styleLabel), styleLabel)
    await page.screenshot({ path: path.join(SHOTS, 'nota-1440.png') })

    // ── inserir ──────────────────────────────────────────────────────────
    await page.locator(PM).locator('p').first().click()
    await page.locator('[data-testid="note-toolbar-insert"]').click()
    const slash = page.locator('[data-testid="note-slash-menu"]')
    await waitFor(() => slash.isVisible(), 4000)
    check('inserir: "+ Inserir" abre o menu de blocos', await slash.isVisible())
    await page.screenshot({ path: path.join(SHOTS, 'inserir-menu.png') })
    await page.keyboard.type('tabela')
    await sleep(250)
    await page.keyboard.press('Enter')
    await sleep(400)
    check('inserir: "tabela" insere a tabela', (await page.locator(`${PM} table`).count()) === 1)
    check('inserir: o texto do parágrafo não foi engolido', (await page.locator(PM).innerText()).includes('Texto de base da nota.'))

    // ── alca ─────────────────────────────────────────────────────────────
    const lastP = page.locator(PM).locator('> p').last()
    await lastP.hover()
    await sleep(400)
    const add = page.locator('[data-testid="note-drag-add"]')
    const addVisible = await waitFor(() => add.isVisible(), 3000)
    check('alca: o "+" aparece ao passar o mouse no bloco', !!addVisible)
    const before = await page.locator(`${PM} > p`).count()
    await add.click()
    await waitFor(() => slash.isVisible(), 3000)
    check('alca: o "+" abre o menu de blocos numa linha nova', (await slash.isVisible()) && (await page.locator(`${PM} > p`).count()) === before + 1)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    await sleep(200)

    // ── rodape ───────────────────────────────────────────────────────────
    await page.locator('[data-testid="note-hint-slash"]').click()
    await waitFor(() => slash.isVisible(), 3000)
    check('rodape: "/" do rodapé abre o menu de blocos', await slash.isVisible())
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    await page.locator('[data-testid="note-hint-mention"]').click()
    const mention = page.locator('[data-testid="note-mention-menu"]')
    await waitFor(() => mention.isVisible(), 4000)
    check('rodape: "@" do rodapé abre a lista de pessoas', await mention.isVisible())
    await page.keyboard.press('Escape')
    await page.keyboard.press('Backspace')
    await sleep(200)

    // ── estilo ───────────────────────────────────────────────────────────
    await page.locator(PM).locator('> p').filter({ hasText: 'Segunda linha' }).click()
    await page.locator('[data-testid="note-toolbar-style"]').click()
    await page.locator('[data-testid="note-style-h2"]').click()
    await sleep(300)
    check('estilo: "Texto ▾" troca o bloco para Título 2', (await page.locator(`${PM} h2`, { hasText: 'Segunda linha' }).count()) === 1)

    // ── historico ────────────────────────────────────────────────────────
    await page.locator('[data-testid="note-history-open"]').click()
    const hist = page.locator('[data-testid="note-history"]')
    await waitFor(() => hist.isVisible(), 4000)
    check('historico: o botão do topo abre o histórico', await hist.isVisible())
    await page.keyboard.press('Escape')
    await sleep(300)

    // ── lista ────────────────────────────────────────────────────────────
    const typed = `digitado ${STAMP}`
    await page.locator(PM).locator('h2').first().click()
    await page.keyboard.press('End')
    await page.keyboard.type(' ' + typed)
    await page.locator(`[data-testid="note-side-item"][data-id="${other.id}"]`).click()
    await waitFor(async () => page.url().includes(other.id) || null, 5000)
    await sleep(800)
    check('lista: clicar na outra nota abre ela', page.url().includes(other.id) && (await page.locator(`[data-testid="note-side-item"][data-id="${other.id}"][data-active="true"]`).count()) === 1)
    const kept = await savedContains(rich.id, typed)
    check('lista: o que foi digitado na anterior foi gravado', !!kept)

    // ── recolher ─────────────────────────────────────────────────────────
    await page.locator('[data-testid="note-side-collapse"]').click()
    await sleep(300)
    const stored = await page.evaluate(() => localStorage.getItem('notes.sideList'))
    check('recolher: a lista some e a escolha fica guardada', !(await visible('[data-testid="note-side-list"]')) && stored === '0', stored)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector(PM, { timeout: 30000 })
    await sleep(800)
    check('recolher: depois do reload continua recolhida', !(await visible('[data-testid="note-side-list"]')))
    // Sem a lista o rodapé tem espaço para as seis dicas, "Ctrl P" incluso.
    const fpWide = await footerProblem(page)
    check('rodape: sem a lista, as seis dicas cabem inteiras', fpWide === '' && (await visible('[data-testid="note-hint-shortcuts"]')), fpWide)
    await page.locator('[data-testid="note-hint-switcher"]').click()
    const sw = page.locator('.nqs__input')
    await waitFor(() => sw.isVisible(), 3000)
    check('rodape: "Ctrl P" do rodapé abre o ir para nota', await sw.isVisible())
    await page.keyboard.press('Escape')
    await sleep(200)
    await page.locator('[data-testid="note-side-open"]').click()
    await sleep(300)
    check('recolher: o botão do topo traz a lista de volta', await visible('[data-testid="note-side-list"]'))

    // ── modelos ──────────────────────────────────────────────────────────
    const empty = (await api('POST', '/notes', { title: '', content: '<p></p>' })).data
    await openNote(page, empty.id)
    check('modelos: nota vazia mostra os modelos', await visible('[data-testid="note-starters"]'))
    await page.screenshot({ path: path.join(SHOTS, 'nota-vazia-1440.png') })
    await page.locator('[data-testid="note-starter-meeting"]').click()
    await sleep(400)
    const titleNow = await page.locator('textarea.note-title').inputValue()
    check('modelos: "Reunião" preenche o título', /^Reuni/.test(titleNow), titleNow)
    check('modelos: os modelos somem quando a nota tem texto', !(await visible('[data-testid="note-starters"]')))
    const savedTpl = await waitFor(async () => {
      const n = await one('SELECT title, content FROM "Note" WHERE id=$1', [empty.id])
      return n && /^Reuni/.test(n.title) && n.content.length > 40 ? n : null
    }, 12000, 400)
    check('modelos: título e texto do modelo foram gravados', !!savedTpl, savedTpl?.title)
    await db.query(`UPDATE "Note" SET title = title || ' ${STAMP}' WHERE id=$1`, [empty.id]).catch(() => {})

    check('sem erro de página na rodada', page.errors.length === 0, page.errors.join(' | '))
    await ctx.close()

    // ── larguras ─────────────────────────────────────────────────────────
    for (const w of [1280, 1180]) {
      const c = await newCtx(browser, { width: w, extra: { 'notes.sideList': '1' } })
      const p = await c.newPage()
      await openNote(p, rich.id)
      const side = await p.locator('[data-testid="note-side-list"]').isVisible().catch(() => false)
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      if (w === 1280) check('larguras: 1280 tem a lista ao lado', side)
      else check('larguras: 1180 fica sem a lista', !side)
      check(`larguras: ${w} sem rolagem lateral`, overflow <= 0, overflow)
      const fp = await footerProblem(p)
      check(`larguras: ${w} rodapé sem atalho cortado e contagem numa linha`, fp === '', fp)
      check(`larguras: ${w} o "/" do rodapé continua à vista`, await p.locator('[data-testid="note-hint-slash"]').isVisible().catch(() => false))
      await p.screenshot({ path: path.join(SHOTS, `nota-${w}.png`) })
      await c.close()
    }
    const m = await newCtx(browser, { width: 375, height: 812, theme: 'dark' })
    const mp = await m.newPage()
    await openNote(mp, rich.id)
    check('larguras: 375 sem lista, sem barra e sem atalhos no rodapé', !(await mp.locator('[data-testid="note-side-list"]').isVisible().catch(() => false)) && !(await mp.locator('[data-testid="note-toolbar"]').isVisible().catch(() => false)) && !(await mp.locator('[data-testid="note-hints"]').isVisible().catch(() => false)))
    const mOverflow = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    check('larguras: 375 sem rolagem lateral', mOverflow <= 0, mOverflow)
    await mp.screenshot({ path: path.join(SHOTS, 'nota-375-escuro.png') })
    await m.close()
  } finally {
    await db.query(`DELETE FROM "Note" WHERE title LIKE $1`, [`%${STAMP}%`]).catch(() => {})
    await browser.close()
    await db.end()
  }
  const failed = results.filter((x) => !x.ok)
  console.log(`\n${results.length - failed.length} OK, ${failed.length} falhas`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
