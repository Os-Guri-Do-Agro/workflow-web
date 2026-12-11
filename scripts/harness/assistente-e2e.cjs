// Assistente do Nevo de ponta a ponta (spec docs/specs/2026/q4/q4-3/central/16-assistente-da-plataforma.md)
// com o Claude DE VERDADE: a API do harness precisa subir com ANTHROPIC_API_KEY
// (sem a chave a API responde "não está configurado" e o roteiro sai PULADO).
// Cada pergunta custa centavos; o roteiro faz 5.
//
// Confere na tela e no banco:
//   duvida    pergunta de uso responde com link interno que abre pelo router (sem recarregar)
//   tarefa    "cria uma tarefa" mostra o cartão; NADA grava antes do clique; "Criar tarefa" grava com prazo e responsável
//   reload    a conversa e o cartão (feito) voltam depois do reload
//   melhorar  com a tarefa aberta, "melhora a descrição" propõe antes e depois; salvar grava
//   encurtar  URL com UTM do Google vira cartão; "Encurtar" grava o link com as UTMs separadas
//   nova      "Nova conversa" limpa
//   prints    painel com cartão em 1440 claro e 375 escuro
//
// Uso (Git Bash, a partir de scripts/harness):
//   PGPORT=55442 HARNESS_DB=wf_live API=http://127.0.0.1:3671 WEB=http://localhost:5371 node assistente-e2e.cjs
//   ONLY=duvida,tarefa,reload,melhorar,encurtar,nova,prints
// Desfaz o que criou (tarefa e link), passe ou falhe.
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3671'
const WEB = process.env.WEB ?? 'http://localhost:5371'
const PGPORT = process.env.PGPORT ?? '55442'
const DB = process.env.HARNESS_DB ?? 'wf_live'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'assistente')
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const part = (name) => !ONLY.length || ONLY.includes(name)
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra ? ' :: ' + String(extra).slice(0, 300) : ''}`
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
const rows = async (s, p) => (await db.query(s, p)).rows
const one = async (s, p) => (await rows(s, p))[0]

async function login(email) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'nevo1234' }),
  }).then((res) => res.json())
  if (!r.accessToken) throw new Error('login falhou: ' + JSON.stringify(r))
  return r.accessToken
}

async function newContext(browser, token, company, { width = 1440, height = 900, theme = 'light' } = {}) {
  const mobile = width < 700
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
  })
  await ctx.addInitScript(
    ([t, c, th]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', 'board')
      localStorage.setItem('ui.theme', th)
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('ui.timerSounds', 'false')
      localStorage.setItem('nevo.idle.protectionSnoozedUntil', String(Date.now() + 864e5))
      localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
    },
    [token, company, theme],
  )
  return ctx
}

const PANEL = '[aria-label="Assistente do Nevo"]'
const INPUT = 'textarea[aria-label="Mensagem para o assistente"]'

async function openPanel(page) {
  if (await page.locator(INPUT).isVisible().catch(() => false)) return
  await page.keyboard.press('Control+i')
  if (!(await waitFor(() => page.locator(INPUT).isVisible(), 4000))) {
    await page.locator('[data-testid="assistant-launcher"]').click()
    await page.locator(INPUT).waitFor({ timeout: 8000 })
  }
}

/** Manda a pergunta e espera a resposta terminar (sem "Gerando resposta" e com o campo livre). */
async function ask(page, text) {
  await openPanel(page)
  const before = await page.locator(`${PANEL} [data-testid="assistant-proposal"]`).count()
  await page.locator(INPUT).fill(text)
  await page.locator(`${PANEL} button[aria-label="Enviar"]`).click()
  await sleep(800)
  const done = await waitFor(
    async () => {
      const typing = await page.locator(`${PANEL} [aria-label="Gerando resposta"]`).count()
      const sendable = await page.locator(INPUT).isEnabled()
      return typing === 0 && sendable
    },
    120000,
    500,
  )
  await sleep(500)
  return { done: !!done, newCards: (await page.locator(`${PANEL} [data-testid="assistant-proposal"]`).count()) - before }
}

const lastCard = (page, kind) => page.locator(`${PANEL} [data-testid="assistant-proposal"][data-kind="${kind}"]`).last()
const panelText = (page) => page.locator(PANEL).innerText().catch(() => '')

;(async () => {
  await db.connect()
  const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
  const C = seed.companies
  const U = seed.users
  const tk = await login('nicolas@nevo.test')

  // A chave existe? Uma pergunta curta pela API (o socket não importa aqui: só o POST e o log).
  const stamp = Date.now().toString(36).slice(-5)
  const title = `Conferir contrato assistente ${stamp}`
  const cleanup = { taskIds: [], linkIds: [] }

  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
  try {
    const ctx = await newContext(browser, tk, C.pet)
    const page = await ctx.newPage()
    page.errors = []
    page.on('pageerror', (e) => page.errors.push(e.message))
    await page.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="assistant-launcher"], .today-list', { timeout: 30000 })
    await sleep(800)

    if (part('duvida')) {
      const r = await ask(page, 'Onde eu encurto um link com UTM que gerei no Google? Responda curto, com o link da tela.')
      const txt = await panelText(page)
      if (/não está configurado/i.test(txt)) {
        console.log('PULADO  assistente :: a API do harness subiu sem ANTHROPIC_API_KEY')
        process.exit(0)
      }
      check('dúvida: respondeu', r.done)
      const link = page.locator(`${PANEL} a[href="/links"]`).first()
      check('dúvida: resposta tem o link interno do Encurtador', (await link.count()) > 0, txt.slice(-300))
      if (await link.count()) {
        await page.evaluate(() => (window.__semReload = 1))
        await link.click()
        await waitFor(async () => new URL(page.url()).pathname === '/links', 8000)
        check('dúvida: o link abre /links pelo router (sem recarregar)', new URL(page.url()).pathname === '/links' && (await page.evaluate(() => window.__semReload)) === 1, page.url())
      }
    }

    if (part('tarefa')) {
      const r = await ask(page, `Cria uma tarefa chamada "${title}" para o Marcel com prazo em 18/12/2026.`)
      const card = lastCard(page, 'create_task')
      check('tarefa: cartão de criar tarefa apareceu', r.done && (await card.count()) > 0, await panelText(page).then((t) => t.slice(-300)))
      const before = await one('SELECT count(*)::int AS n FROM "Activity" WHERE title = $1', [title])
      check('tarefa: nada gravado antes do clique', before.n === 0, before.n)
      if (await card.count()) {
        const cardText = await card.innerText()
        check('tarefa: cartão mostra Marcel e o prazo', /Marcel/.test(cardText), cardText.slice(0, 300))
        await card.locator('button.pc-btn--primary').click()
        const done = await waitFor(async () => (await card.getAttribute('data-status')) === 'done', 15000)
        check('tarefa: cartão vira feito', !!done, await card.getAttribute('data-status'))
        const task = await one(
          `SELECT a.id, a.title, to_char(a."dueDate", 'YYYY-MM-DD') AS due, array_agg(r."userId") AS resp
             FROM "Activity" a LEFT JOIN "ActivityResponsible" r ON r."activityId" = a.id
            WHERE a.title = $1 GROUP BY a.id`,
          [title],
        )
        if (task) cleanup.taskIds.push(task.id)
        check('tarefa: gravada com prazo 18/12 e o Marcel', !!task && task.due === '2026-12-18' && task.resp.includes(U.marcel), JSON.stringify(task))
        const href = await card.locator('a').first().getAttribute('href').catch(() => null)
        check('tarefa: cartão feito leva à tarefa', !!href && href.includes(task?.id ?? '#'), href)
      }
    }

    if (part('reload')) {
      await page.reload({ waitUntil: 'domcontentloaded' })
      await sleep(1500)
      await openPanel(page)
      const txt = await panelText(page)
      check('reload: a conversa volta', txt.includes(title) || txt.includes('Encurtador'), txt.slice(0, 200))
      if (part('tarefa')) {
        const st = await lastCard(page, 'create_task').getAttribute('data-status').catch(() => null)
        check('reload: o cartão volta como feito', st === 'done', st)
      }
    }

    if (part('melhorar') && cleanup.taskIds[0]) {
      const taskId = cleanup.taskIds[0]
      const t = await one('SELECT "monthId" FROM "Activity" WHERE id = $1', [taskId])
      await db.query('UPDATE "Activity" SET description = $2 WHERE id = $1', [taskId, '<p>ver contrato. checar multa e prazo. falar c/ juridico</p>'])
      await page.goto(`${WEB}/tasks/${t.monthId}?task=${taskId}`, { waitUntil: 'domcontentloaded' })
      await sleep(2500)
      const r = await ask(page, 'Melhora a descrição dessa tarefa, deixa mais clara para o time.')
      const card = lastCard(page, 'update_task')
      check('melhorar: cartão de atualizar com a descrição', r.done && (await card.count()) > 0, await panelText(page).then((x) => x.slice(-300)))
      if (await card.count()) {
        await card.locator('button.pc-btn--primary').click()
        const done = await waitFor(async () => (await card.getAttribute('data-status')) === 'done', 15000)
        check('melhorar: salvo', !!done, await card.getAttribute('data-status'))
        const after = await one('SELECT description FROM "Activity" WHERE id = $1', [taskId])
        check('melhorar: descrição nova gravada em HTML', !!after?.description && after.description !== '<p>ver contrato. checar multa e prazo. falar c/ juridico</p>' && after.description.includes('<p>'), after?.description?.slice(0, 200))
      }
    }

    if (part('encurtar')) {
      const url = `https://petjourney.com.br/app?utm_source=google&utm_medium=cpc&utm_campaign=natal-${stamp}`
      const r = await ask(page, `Encurta esse link: ${url}`)
      const card = lastCard(page, 'create_short_link')
      check('encurtar: cartão de link curto', r.done && (await card.count()) > 0, await panelText(page).then((x) => x.slice(-300)))
      if (await card.count()) {
        await card.locator('button.pc-btn--primary').click()
        const done = await waitFor(async () => (await card.getAttribute('data-status')) === 'done', 15000)
        check('encurtar: criado', !!done, await card.getAttribute('data-status'))
        const link = await one('SELECT id, "targetUrl", "utmSource", "utmMedium", "utmCampaign" FROM "ShortLink" WHERE "utmCampaign" = $1', [`natal-${stamp}`])
        if (link) cleanup.linkIds.push(link.id)
        check('encurtar: gravado com a base limpa e as UTMs separadas', !!link && link.utmSource === 'google' && link.utmMedium === 'cpc' && !link.targetUrl.includes('utm_'), JSON.stringify(link))
      }
    }

    if (part('prints')) {
      await page.screenshot({ path: path.join(SHOTS, 'painel-1440-claro.png') })
      const mctx = await newContext(browser, tk, C.pet, { width: 375, height: 812, theme: 'dark' })
      const mp = await mctx.newPage()
      await mp.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
      await sleep(2500)
      await openPanel(mp).catch(() => {})
      await sleep(800)
      await mp.screenshot({ path: path.join(SHOTS, 'painel-375-escuro.png') })
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      check('prints: celular sem rolagem lateral', overflow <= 1, overflow)
      await mctx.close()
    }

    if (part('nova')) {
      await openPanel(page)
      await page.locator(`${PANEL} button[aria-label="Nova conversa"]`).click()
      await sleep(600)
      const cards = await page.locator(`${PANEL} [data-testid="assistant-proposal"]`).count()
      check('nova: conversa limpa', cards === 0, cards)
    }

    check('sem erro de página', page.errors.length === 0, page.errors.join(' | '))
  } finally {
    for (const id of cleanup.taskIds) await db.query('DELETE FROM "Activity" WHERE id = $1', [id]).catch(() => {})
    for (const id of cleanup.linkIds) await db.query('DELETE FROM "ShortLink" WHERE id = $1', [id]).catch(() => {})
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
