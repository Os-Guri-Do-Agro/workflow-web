// Tarefas com ano (spec docs/specs/2026/q4/q4-3/tarefas-com-ano.md) de ponta a ponta,
// contra a API real do harness:
//   api       /quarters/years (corrente e seguinte), /quarters?year= cria o ano sob demanda, ano fora do intervalo = 400
//   menu      seletor de ano na árvore de Tarefas: 2027 mostra os trimestres de 2027 e Janeiro abre o quadro de 2027
//   titulo    o quadro diz "Dezembro de 2026" e "Janeiro de 2027", e os dois meses são quadros diferentes
//   setas     "próximo" em Dezembro do ano corrente leva a Janeiro do ano seguinte, e "anterior" volta
//   mover     mover tarefa (com subtarefa) de Dezembro para Janeiro do ano seguinte leva o prazo junto, com o ANO
//   guardado  o ano escolhido no menu sobrevive ao reload
//   prints    1440 claro e 375 escuro
//
// Uso (Git Bash, a partir de scripts/harness):
//   PGPORT=55442 HARNESS_DB=wf_ano API=http://127.0.0.1:3661 WEB=http://localhost:5361 node tarefas-ano-e2e.cjs
// Cria uma tarefa própria e apaga no fim, passe ou falhe.
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3661'
const WEB = process.env.WEB ?? 'http://localhost:5361'
const DB = process.env.HARNESS_DB ?? 'wf_ano'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'tarefas-ano')
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra !== '' ? ' :: ' + String(extra).slice(0, 300) : ''}`
  results.push({ ok, line })
  console.log(line)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, timeout = 8000, step = 150) {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    last = await fn().catch(() => null)
    if (last) return last
    await sleep(step)
  }
  return last
}

const Y = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()))
const NEXT = Y + 1
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const C = seed.companies
const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
const one = async (s, p) => (await db.query(s, p)).rows[0]

async function login(email) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'nevo1234' }),
  }).then((x) => x.json())
  if (!r.accessToken) throw new Error('login: ' + JSON.stringify(r))
  return r.accessToken
}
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
const monthOf = (year, number) =>
  one(`SELECT m.id FROM "Month" m JOIN "Quarter" q ON q.id=m."quarterId" WHERE q."companyId"=$1 AND q.year=$2 AND m.number=$3`, [C.pet, year, number])

async function newContext(browser, { width = 1440, height = 900, theme = 'light' } = {}) {
  const mobile = width < 700
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' })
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
      localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
    },
    [tk, C.pet, theme],
  )
  return ctx
}
/** O título do quadro por inteiro (o aria-label tem 'Dezembro de 2026'; na tela o ano é menor). */
const bodyText = (page) => page.locator('[data-testid="month-title"]').first().getAttribute('aria-label').then((v) => v ?? '').catch(() => '')

;(async () => {
  await db.connect()
  tk = await login('nicolas@nevo.test')
  const created = []
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
  try {
    // ── api ──────────────────────────────────────────────────────────────
    const years = await api('GET', `/company/${C.pet}/quarters/years`)
    check('api: anos têm o corrente e o seguinte', years.status === 200 && years.data?.current === Y && years.data?.years?.includes(Y) && years.data?.years?.includes(NEXT), JSON.stringify(years.data))
    const qNext = await api('GET', `/company/${C.pet}/quarters?year=${NEXT}`)
    const months = (qNext.data ?? []).flatMap((q) => q.months ?? [])
    check(`api: /quarters?year=${NEXT} cria e devolve os 4 trimestres e 12 meses com ano`, qNext.status === 200 && qNext.data.length === 4 && months.length === 12 && months.every((m) => m.year === NEXT) && qNext.data.every((q) => q.year === NEXT), `${qNext.status} ${qNext.data?.length} ${months.length}`)
    const again = await api('GET', `/company/${C.pet}/quarters?year=${NEXT}`)
    const count = await one(`SELECT count(*)::int AS n FROM "Quarter" WHERE "companyId"=$1 AND year=$2`, [C.pet, NEXT])
    check('api: pedir de novo não duplica (idempotente)', again.status === 200 && count.n === 4, count.n)
    const qNow = await api('GET', `/company/${C.pet}/quarters`)
    check('api: sem year vale o ano corrente', qNow.status === 200 && qNow.data.every((q) => q.year === Y), qNow.data?.map((q) => q.year).join(','))
    const bad = await api('GET', `/company/${C.pet}/quarters?year=2099`)
    check('api: ano fora do intervalo dá 400', bad.status === 400, bad.status)

    const dezNow = await monthOf(Y, 12)
    const janNext = await monthOf(NEXT, 1)
    const janNow = await monthOf(Y, 1)

    // ── mover ────────────────────────────────────────────────────────────
    const t = await api('POST', '/activity', { title: `Virada de ano ${Date.now().toString(36)}`, monthId: dezNow.id, dueDate: `${Y}-12-31T12:00:00.000Z` })
    const taskId = t.data?.id
    if (taskId) created.push(taskId)
    const sub = await api('POST', '/activity', { title: 'Subtarefa da virada', monthId: dezNow.id, parentId: taskId, dueDate: `${Y}-12-20T12:00:00.000Z` })
    if (sub.data?.id) created.push(sub.data.id)
    check('mover: tarefa e subtarefa criadas em Dezembro', !!taskId && !!sub.data?.id, `${t.status} ${sub.status}`)
    const mv = await api('PATCH', `/activity/${taskId}`, { monthId: janNext.id })
    const after = await one(`SELECT "monthId", to_char("dueDate",'YYYY-MM-DD') AS due FROM "Activity" WHERE id=$1`, [taskId])
    const subAfter = await one(`SELECT "monthId", to_char("dueDate",'YYYY-MM-DD') AS due FROM "Activity" WHERE id=$1`, [sub.data?.id])
    check(`mover: a tarefa vai para Janeiro de ${NEXT} com o prazo 31/01/${NEXT}`, mv.status < 300 && after.monthId === janNext.id && after.due === `${NEXT}-01-31`, `${mv.status} ${JSON.stringify(after)}`)
    check(`mover: a subtarefa vai junto com o prazo 20/01/${NEXT}`, subAfter.monthId === janNext.id && subAfter.due === `${NEXT}-01-20`, JSON.stringify(subAfter))

    // ── tela ─────────────────────────────────────────────────────────────
    const ctx = await newContext(browser)
    const page = await ctx.newPage()
    page.errors = []
    page.on('pageerror', (e) => page.errors.push(e.message))
    await page.goto(`${WEB}/tasks/${dezNow.id}`, { waitUntil: 'domcontentloaded' })
    await sleep(3000)
    const txtDez = await bodyText(page)
    check(`titulo: o quadro diz "Dezembro de ${Y}"`, txtDez.includes(`Dezembro de ${Y}`), txtDez.slice(0, 200))

    const seg = page.locator('[data-testid="tasks-year"]').first()
    check('menu: seletor de ano aparece na árvore de Tarefas', (await seg.count()) > 0)
    if (await seg.count()) {
      const ys = await seg.locator('[data-year]').evaluateAll((els) => els.map((e) => e.getAttribute('data-year')))
      check(`menu: mostra ${Y} e ${NEXT}`, ys.includes(String(Y)) && ys.includes(String(NEXT)), ys.join(','))
      check(`menu: o ano em vista é ${Y} (o do mês aberto)`, (await seg.locator(`[data-year="${Y}"]`).getAttribute('aria-pressed')) === 'true')
      await seg.locator(`[data-year="${NEXT}"]`).click()
      await sleep(800)
      const link = page.locator(`a[href="/tasks/${janNext.id}"]`).first()
      if (!(await link.isVisible().catch(() => false))) {
        // A árvore pode vir recolhida: abre o Q1.
        await page.getByText(/^Q1/).first().click().catch(() => {})
        await sleep(400)
      }
      check(`menu: em ${NEXT}, Janeiro leva ao mês de ${NEXT}`, (await link.count()) > 0)
      if (await link.count()) {
        await link.click()
        await waitFor(async () => page.url().includes(janNext.id), 8000)
        await sleep(1500)
        const txtJan = await bodyText(page)
        check(`titulo: Janeiro abre como "Janeiro de ${NEXT}"`, txtJan.includes(`Janeiro de ${NEXT}`), txtJan.slice(0, 200))
        check('titulo: a tarefa movida está no quadro do ano seguinte', (await page.locator('main').first().innerText()).includes('Virada de ano'))
      }
    }
    check(`titulo: Janeiro de ${Y} e de ${NEXT} são quadros diferentes`, janNow.id !== janNext.id)

    // setas atravessando o ano
    await page.goto(`${WEB}/tasks/${dezNow.id}`, { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const next = page.locator('[data-testid="month-next"]').first()
    const nextOk = (await next.count()) > 0 && (await next.isEnabled())
    check(`setas: em Dezembro de ${Y} a seta de próximo está ativa`, nextOk, await next.getAttribute('aria-label').catch(() => ''))
    if (nextOk) {
      await next.click()
      await waitFor(async () => page.url().includes(janNext.id), 8000)
      check(`setas: o próximo leva a Janeiro de ${NEXT}`, page.url().includes(janNext.id), page.url())
      const prev = page.locator('[data-testid="month-prev"]').first()
      await prev.click()
      await waitFor(async () => page.url().includes(dezNow.id), 8000)
      check(`setas: o anterior volta a Dezembro de ${Y}`, page.url().includes(dezNow.id), page.url())
    }

    // guardado: escolhe o ano seguinte com um quadro aberto (a árvore de Tarefas está aberta ali),
    // sai para o Hoje e recarrega. Fora de Tarefas a escolha vale (dentro, o menu segue o mês aberto).
    await page.goto(`${WEB}/tasks/${dezNow.id}`, { waitUntil: 'domcontentloaded' })
    await sleep(2500)
    const seg2 = page.locator('[data-testid="tasks-year"]').first()
    if (await seg2.count()) {
      await seg2.locator(`[data-year="${NEXT}"]`).click()
      await sleep(500)
      await page.screenshot({ path: path.join(SHOTS, 'menu-ano-1440.png') })
      const stored = await page.evaluate(() => localStorage.getItem('tasks.year'))
      check(`guardado: a escolha de ${NEXT} fica guardada`, stored === String(NEXT), stored)
      await page.goto(`${WEB}/`, { waitUntil: 'domcontentloaded' })
      await page.reload({ waitUntil: 'domcontentloaded' })
      await sleep(2500)
      const pressed = await page.locator(`[data-testid="tasks-year"] [data-year="${NEXT}"]`).first().getAttribute('aria-pressed').catch(() => null)
      check('guardado: fora de Tarefas, depois do reload, o menu continua no ano escolhido', pressed === 'true', pressed)
    }
    check('sem erro de página', page.errors.length === 0, page.errors.join(' | '))
    await ctx.close()

    // prints no celular
    const mctx = await newContext(browser, { width: 375, height: 812, theme: 'dark' })
    const mp = await mctx.newPage()
    await mp.goto(`${WEB}/tasks/${janNext.id}`, { waitUntil: 'domcontentloaded' })
    await sleep(3000)
    await mp.screenshot({ path: path.join(SHOTS, 'janeiro-375-escuro.png') })
    const mtxt = await bodyText(mp)
    check(`celular: o quadro diz "Janeiro de ${NEXT}"`, mtxt.includes(`Janeiro de ${NEXT}`), mtxt.slice(0, 160))
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    check('celular: sem rolagem lateral', overflow <= 1, overflow)
    await mctx.close()
  } finally {
    for (const id of created.reverse()) await db.query('DELETE FROM "Activity" WHERE id=$1', [id]).catch(() => {})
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
