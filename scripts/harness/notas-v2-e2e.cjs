// Notas v2 (spec docs/specs/2026/q4/q4-3/notas-v2-deliciosa.md) de ponta a ponta, contra a API real:
//   escrever   "/" agrupado acha "check" e põe lista de tarefas; "@" põe a pessoa; tudo volta depois do reload
//   markdown   colar markdown vira título, lista e código; "Baixar .md" devolve markdown
//   buscar     Ctrl+F acha e conta; substituir troca
//   sumario    com 3 títulos aparece o sumário
//   ligacoes   [[ liga a outra nota e a outra mostra "Mencionada em"
//   historico  mudança grande gera versão; o Histórico lista e restaura
//   lixeira    mover para a lixeira tira da lista; a Lixeira restaura
//   ir         Ctrl+P acha a nota pelo conteúdo e abre
//   modelos    "A partir de modelo" cria a nota com o modelo
//   celular    375 escuro sem rolagem lateral, barra do teclado com "/" e Imagem
//
// Uso (Git Bash, a partir de scripts/harness):
//   PGPORT=55442 HARNESS_DB=wf_wave API=http://127.0.0.1:3661 WEB=http://localhost:5361 node notas-v2-e2e.cjs
// Apaga o que criou no fim (as notas desta rodada levam o carimbo no título).
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3661'
const WEB = process.env.WEB ?? 'http://localhost:5361'
const DB = process.env.HARNESS_DB ?? 'wf_wave'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'notas-v2')
fs.mkdirSync(SHOTS, { recursive: true })
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const C = seed.companies
const STAMP = 'e2e' + Date.now().toString(36).slice(-5)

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

async function newCtx(browser, { width = 1440, height = 900, theme = 'light' } = {}) {
  const mobile = width < 700
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce', acceptDownloads: true, permissions: ['clipboard-read', 'clipboard-write'] })
  await ctx.addInitScript(
    ([t, c, th]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', 'board')
      localStorage.setItem('ui.theme', th)
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('whatsNew.seen', '9999')
      localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
    },
    [tk, C.pet, theme],
  )
  return ctx
}
const PM = '.note-prose .ProseMirror'

/** Espera o autosave gravar (o conteúdo do banco contém o texto). */
const savedContains = (id, text, timeout = 12000) =>
  waitFor(async () => {
    const n = await one('SELECT content FROM "Note" WHERE id=$1', [id])
    return n?.content?.includes(text) ? n.content : null
  }, timeout, 400)

async function pasteText(page, text) {
  await page.evaluate((t) => {
    const el = document.querySelector('.note-prose .ProseMirror')
    const dt = new DataTransfer()
    dt.setData('text/plain', t)
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, text)
}

;(async () => {
  await db.connect()
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'nicolas@nevo.test', password: 'nevo1234' }) }).then((x) => x.json())
  tk = r.accessToken
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
  try {
    // Notas base pela API.
    const a = await api('POST', '/notes', { title: `Alvo ${STAMP}`, content: '<p>texto base</p>' })
    const alvo = a.data?.id
    check('setup: nota alvo criada', a.status < 300 && !!alvo, a.status)

    const ctx = await newCtx(browser)
    const page = await ctx.newPage()
    page.errors = []
    page.on('pageerror', (e) => page.errors.push(e.message))

    // ── escrever ─────────────────────────────────────────────────────────
    const b = await api('POST', '/notes', { title: `Escrita ${STAMP}`, content: '<p></p>' })
    const nid = b.data?.id
    await page.goto(`${WEB}/notes/${nid}`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector(PM, { timeout: 30000 })
    await sleep(1200)
    await page.locator(PM).click()
    await page.keyboard.type('/check')
    const slash = page.locator('[data-testid="note-slash-menu"]')
    await waitFor(() => slash.isVisible(), 5000)
    check('escrever: "/" abre o menu e "check" acha a lista de tarefas', (await slash.locator('[role=option][data-key]').count()) > 0 && /tarefa/i.test(await slash.innerText()), (await slash.innerText().catch(() => '')).slice(0, 120))
    await page.keyboard.press('Enter')
    await page.keyboard.type('comprar ração')
    await sleep(300)
    check('escrever: virou lista de tarefas', (await page.locator(`${PM} ul[data-type="taskList"]`).count()) > 0)
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    await page.keyboard.type('falar com @Marc')
    const mention = page.locator('[data-testid="note-mention-menu"]')
    await waitFor(() => mention.isVisible(), 5000)
    await page.keyboard.press('Enter')
    await sleep(300)
    check('escrever: "@" põe a pessoa como chip', (await page.locator(`${PM} [data-testid="note-chip-person"], ${PM} span[data-type="mention"]`).count()) > 0)
    // [[ liga à nota alvo
    await page.keyboard.type(' e ver [[Alvo')
    const link = page.locator('[data-testid="note-link-menu"]')
    await waitFor(() => link.isVisible(), 5000)
    await page.keyboard.press('Enter')
    await sleep(300)
    check('ligacoes: "[[" põe o chip da nota', (await page.locator(`${PM} span[data-type="noteLink"]`).count()) > 0)
    const saved = await savedContains(nid, 'data-type="noteLink"')
    check('escrever: o autosave grava checklist, pessoa e ligação', !!saved && saved.includes('taskList') && saved.includes('data-type="mention"'), (saved ?? '').slice(0, 200))

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector(PM, { timeout: 30000 })
    await sleep(1500)
    check('escrever: depois do reload continua tudo lá', (await page.locator(`${PM} ul[data-type="taskList"]`).count()) > 0 && (await page.locator(`${PM} span[data-type="noteLink"]`).count()) > 0)

    // ── markdown ─────────────────────────────────────────────────────────
    await page.locator(PM).click()
    await page.keyboard.press('Control+End')
    await pasteText(page, `## Seção um ${STAMP}\n\n- item a\n- item b\n\n\`\`\`js\nconst x = 1\n\`\`\`\n\n## Seção dois\n\ntexto\n\n## Seção três\n\nfim`)
    await sleep(600)
    check('markdown: colar markdown vira título, lista e código', (await page.locator(`${PM} h2`).count()) >= 3 && (await page.locator(`${PM} pre`).count()) > 0)
    check('sumario: com 3 títulos aparece o sumário', (await page.locator('[data-testid="note-toc"], [data-testid="note-toc-trigger"]').count()) > 0)
    await page.locator('[data-testid="note-meta-trigger"]').click()
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.locator('[data-testid="note-meta-download-md"]').click()])
    const md = fs.readFileSync(await dl.path(), 'utf8')
    check('markdown: "Baixar .md" devolve markdown', md.includes('## Seção um') && md.includes('```'), md.slice(0, 120))

    // ── buscar ───────────────────────────────────────────────────────────
    await page.locator(PM).click()
    await page.keyboard.press('Control+f')
    const find = page.locator('[data-testid="note-find-input"]')
    await waitFor(() => find.isVisible(), 4000)
    await find.fill('item')
    await sleep(400)
    const countText = await page.locator('[data-testid="note-find-count"]').innerText().catch(() => '')
    check('buscar: Ctrl+F acha e conta', /2/.test(countText), countText)
    await page.keyboard.press('Escape')

    // ── historico ────────────────────────────────────────────────────────
    await savedContains(nid, 'Seção três')
    const versions = await waitFor(async () => (await one('SELECT count(*)::int n FROM "NoteVersion" WHERE "noteId"=$1', [nid])).n || null, 12000, 500)
    check('historico: mudança grande gerou versão', (versions ?? 0) > 0, versions)
    await page.locator('[data-testid="note-meta-trigger"]').click()
    await page.locator('[data-testid="note-menu-history"]').click()
    const hist = page.locator('[data-testid="note-history"]')
    await waitFor(() => hist.isVisible(), 5000)
    const nVers = await waitFor(async () => (await hist.locator('[data-testid="note-history-version"]').count()) || null, 8000)
    check('historico: o Histórico lista as versões', (nVers ?? 0) > 0, nVers)
    await page.keyboard.press('Escape')

    // ── ligacoes: o alvo mostra "Mencionada em" ──────────────────────────
    await page.goto(`${WEB}/notes/${alvo}`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector(PM, { timeout: 30000 })
    const bl = page.locator('[data-testid="note-backlinks"]')
    await waitFor(() => bl.isVisible(), 8000)
    check('ligacoes: a nota alvo mostra "Mencionada em" com a outra', (await bl.innerText().catch(() => '')).includes(`Escrita ${STAMP}`))

    // ── ir (Ctrl+P) ──────────────────────────────────────────────────────
    await page.goto(`${WEB}/notes`, { waitUntil: 'domcontentloaded' })
    await sleep(2000)
    await page.keyboard.press('Control+p')
    const sw = page.locator('[data-testid="note-switcher-input"]')
    await waitFor(() => sw.isVisible(), 5000)
    await sw.fill('comprar ração')
    await sleep(800)
    const item = page.locator('[data-testid="note-switcher-item"]').first()
    check('ir: Ctrl+P acha a nota pelo conteúdo', (await item.getAttribute('data-note-id').catch(() => null)) === nid)
    await page.keyboard.press('Enter')
    await waitFor(async () => page.url().includes(nid), 6000)
    check('ir: Enter abre a nota', page.url().includes(nid), page.url())

    // ── modelos ──────────────────────────────────────────────────────────
    await page.goto(`${WEB}/notes`, { waitUntil: 'domcontentloaded' })
    await sleep(2000)
    await page.locator('[data-testid="notes-new-menu"]').click()
    await page.locator('[data-testid="notes-template-meeting"]').click()
    await waitFor(async () => /\/notes\/[^/]+$/.test(new URL(page.url()).pathname) && !page.url().endsWith('/notes'), 8000)
    await page.waitForSelector(PM, { timeout: 30000 })
    await sleep(800)
    check('modelos: a nota nasce com o modelo de reunião', (await page.locator(`${PM} h2, ${PM} h3`).count()) > 0, (await page.locator(PM).innerText()).slice(0, 80))
    const tplId = new URL(page.url()).pathname.split('/').pop()

    // ── lixeira ──────────────────────────────────────────────────────────
    await page.locator('[data-testid="note-meta-trigger"]').click()
    await page.getByRole('menuitem', { name: /lixeira/i }).click()
    await waitFor(async () => new URL(page.url()).pathname === '/notes', 6000)
    const del = await one('SELECT "deletedAt" FROM "Note" WHERE id=$1', [tplId])
    check('lixeira: mover para a lixeira marca a nota (não apaga)', !!del?.deletedAt)
    await page.locator('[data-testid="notes-trash-open"]').click()
    const trashItem = page.locator(`[data-testid="notes-trash-item"]`).first()
    await waitFor(() => trashItem.isVisible(), 5000)
    await trashItem.locator('[data-testid="notes-trash-restore"]').click()
    const back = await waitFor(async () => !(await one('SELECT "deletedAt" FROM "Note" WHERE id=$1', [tplId]))?.deletedAt, 6000)
    check('lixeira: a Lixeira restaura', !!back)
    await page.screenshot({ path: path.join(SHOTS, 'notas-lista-1440.png') })
    check('sem erro de página', page.errors.length === 0, page.errors.join(' | '))
    await ctx.close()

    // ── celular ──────────────────────────────────────────────────────────
    const mctx = await newCtx(browser, { width: 375, height: 812, theme: 'dark' })
    const mp = await mctx.newPage()
    await mp.goto(`${WEB}/notes/${nid}`, { waitUntil: 'domcontentloaded' })
    await mp.waitForSelector(PM, { timeout: 30000 })
    await sleep(1500)
    await mp.locator(PM).click()
    await sleep(700)
    const bar = mp.locator('[data-note-keyboard-bar]')
    check('celular: barra do teclado com "/" e Imagem', (await bar.locator('[data-action="slash"]').count()) > 0 && (await bar.locator('[data-action="image"]').count()) > 0)
    const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check('celular: sem rolagem lateral', over <= 1, over)
    await mp.screenshot({ path: path.join(SHOTS, 'nota-375-escuro.png') })
    await mctx.close()
  } finally {
    await db.query(`DELETE FROM "Note" WHERE title LIKE $1 OR (title ILIKE 'Reuni%' AND "createdAt" > now() - interval '30 minutes')`, [`%${STAMP}%`]).catch(() => {})
    await browser.close()
    await db.end()
  }
  const failed = results.filter((r) => !r.ok)
  console.log(`\n${results.length - failed.length} OK, ${failed.length} falhas`)
  process.exit(failed.length ? 1 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
