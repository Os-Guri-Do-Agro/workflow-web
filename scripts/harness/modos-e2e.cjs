// Roteiro dos modos (spec docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md):
// escolha na entrada "como perfil da Netflix", modo da aba, rota dona, nova
// aba, fixados na conta, menu da ala na lateral, barra de baixo por modo,
// Tudo = o menu de antes, Ctrl K, API fora do ar, laço, e a API das
// preferências. Edge headless contra a API e o Vite do harness.
//
//   ac1   Marcel (WORKER + Editor da ala) loga sem "lembrar": 3 cartões com a linha de cada um e o último modo focado
//   ac2   Luis (só empresa) loga e entra direto no Board: nem a escolha, nem o seletor
//   ac3   "Sempre entrar em Marketing": aba nova em / cai em /marketing; "Escolher modo…" mostra a escolha; outro navegador idem
//   ac4   aba no Board abre /marketing/cards/<id> (link do sino): a aba vira Marketing e o menu vira o da ala
//   ac5   no Marketing, "Abrir em nova aba" no Board: a nova abre em / no Board e a primeira continua Marketing
//   ac6   lançador no Board: fixa QR Codes, aparece em Fixados, fica depois de recarregar e em outro navegador; não vai para o Marketing
//   ac7   Marketing no desktop em /marketing/aprovacoes: menu da ala com Aprovações acesa, sem a fita, com grupo e marcas
//   ac8   celular 375 no Financeiro: barra com Visão geral, Lançamentos, Notas fiscais e Mais
//   ac9   Tudo = menu de hoje item a item (Nicolas e Luis), mais Marketing e Financeiro com acesso
//   ac10  Ctrl K: "drive" acha o Drive; "modo" lista os comandos de troca
//   ac11  API fora do ar: a escolha mostra o Board (pelo token), sem contadores, e não trava
//   freela freelancer da ala SEM empresa (375 e 1440): nunca a escolha, nem Board nem Tudo; com o dinheiro
//         da ala, o link para /financeiro/marketing na moldura dela, e a rota fica (não volta para /marketing)
//   loop  login, F5 em /, F5 em /modos: nada de laço
//   focus FocusShell lê o menu do modo
//   api   PATCH com id inválido e com 31 fixados = 400; contadores do Board e do Marketing batem com o banco
//   src   nenhuma lista de ferramentas copiada nas molduras, na paleta e no Modo XP
//   shots prints claro e escuro em 375, 768 e 1440 (prints/modos/)
//
// Uso: PGPORT=55442 API=http://127.0.0.1:3691 WEB=http://localhost:5291 HARNESS_DB=wf_modes node modos-e2e.cjs
//      ONLY=ac1,ac6 roda uma parte; SHOTS=0 pula os prints.
// Escreve só no banco do harness: apaga as preferências dos quatro no começo e
// no fim e devolve o status do card que usa.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const pg = require('pg')

const API = process.env.API ?? 'http://127.0.0.1:3691'
const WEB = process.env.WEB ?? 'http://localhost:5291'
const DB = process.env.HARNESS_DB ?? 'wf_modes'
const PGPORT = process.env.PGPORT ?? '55442'
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const SHOTS = process.env.SHOTS !== '0'
const OUT = path.join(__dirname, 'prints', 'modos')
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const mkSeed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-marketing-out.${DB}.json`), 'utf8'))
const PEOPLE = ['nicolas', 'marcel', 'luis', 'leticia', 'freela']

let fails = 0
let oks = 0
const check = (crit, cond, msg, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} [${crit}] ${msg}${extra ? '  (' + String(extra).slice(0, 300) + ')' : ''}`)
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

// ── Sessões (a API limita 10 logins por minuto: o token fica em cache) ────────
const TOKEN_CACHE = path.join(os.tmpdir(), `modos-e2e-tokens-${DB}.json`)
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
async function api(token, method, route, body) {
  const r = await fetch(`${API}${route}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let data = null
  try {
    data = await r.json()
  } catch {}
  return { status: r.status, data }
}

/** `/finance/me` de quem cuida do financeiro (o módulo é de outra parte; aqui só o menu interessa). */
const FINANCE_ME = {
  available: true,
  companies: [{ companyId: seed.companies?.pet ?? 'pet', name: 'PetJourney', role: 'MANAGER' }],
  marketing: [{ groupId: mkSeed.groupId, name: 'Grupo', canEdit: true }],
  noteCompanies: [{ companyId: seed.companies?.pet ?? 'pet', name: 'PetJourney', sendsInvoice: true, dueDay: 5, hasManager: true }],
  bootstrap: [],
  badges: { notesToReview: 2, payablesDueToday: 0, payablesOverdue: 0, myNotesMissing: 0 },
}

/** Quem não tem o modo Financeiro (só envia nota): o Leonardo do AC é Board e Marketing. */
const NO_FINANCE = { ...FINANCE_ME, available: false, companies: [], marketing: [], bootstrap: [], badges: { notesToReview: 0, payablesDueToday: 0, payablesOverdue: 0, myNotesMissing: 0 } }

let browser
const contexts = []

/**
 * Contexto novo = navegador novo (sem `sessionStorage` nem a cópia local das
 * preferências). `token` nulo = sem sessão (para o login pela tela).
 */
async function newContext({ token = null, width = 1440, height = 900, theme = 'light', shell = null, financeMe = null, mobile = false, company = seed.companies?.pet ?? null } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
    colorScheme: theme,
    ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
  })
  contexts.push(ctx)
  await ctx.addInitScript(
    ([t, th, sh, company]) => {
      if (!sessionStorage.getItem('__e2e_boot')) {
        sessionStorage.setItem('__e2e_boot', '1')
        if (t) localStorage.setItem('token', t)
        if (company) localStorage.setItem('activeCompany', company)
      }
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('ui.timerSounds', 'false')
      localStorage.setItem('nevo.idle.protectionSnoozedUntil', String(Date.now() + 864e5))
      localStorage.setItem('ui.theme', th)
      if (sh) localStorage.setItem('ui.shell', sh)
      // Tudo que a escolha desenhou nesta página, para provar que ela NÃO apareceu.
      window.__sawCards = false
      window.__urls = [location.pathname + location.search]
      const mo = new MutationObserver(() => {
        if (document.querySelector('[data-mode-card]')) window.__sawCards = true
      })
      document.addEventListener('DOMContentLoaded', () => mo.observe(document.body, { childList: true, subtree: true }))
      for (const fn of ['pushState', 'replaceState']) {
        const orig = history[fn].bind(history)
        history[fn] = (s, u, url) => {
          if (url) window.__urls.push(String(url).replace(location.origin, ''))
          return orig(s, u, url)
        }
      }
    },
    [token, theme, shell, company],
  )
  if (financeMe) {
    await ctx.route('**/finance/me', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(financeMe) }),
    )
  }
  return ctx
}

async function openPage(ctx, url = '/') {
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.goto(WEB + url, { waitUntil: 'domcontentloaded' })
  await page.addStyleTag({ content: '#__vue-devtools-container__{display:none!important}' }).catch(() => {})
  return page
}

const pathOf = (page) => new URL(page.url()).pathname + new URL(page.url()).search
const modeOf = (page) => page.evaluate(() => sessionStorage.getItem('ui.mode'))
const sections = (page) =>
  page.$$eval('.app-shell-root .nav-section', (els) =>
    els.map((s) => [
      s.getAttribute('data-section'),
      [...(s.querySelector('.nav-list')?.children ?? [])].map((i) => i.querySelector('.nav-label')?.textContent?.trim() ?? ''),
    ]),
  )
/** Navegação de dentro da SPA (como o clique num aviso do sino): o router do app. */
const spaPush = (page, to) =>
  page.evaluate((u) => document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(u), to)
async function cardsShown(page, timeout = 9000) {
  return waitFor(async () => (await page.locator('[data-mode-card]').count()) > 0, timeout)
}
async function waitPath(page, re, timeout = 10000) {
  return waitFor(() => re.test(pathOf(page)), timeout)
}
async function shot(page, name) {
  if (!SHOTS) return
  fs.mkdirSync(OUT, { recursive: true })
  await sleep(350)
  await page.screenshot({ path: path.join(OUT, `${name}.png`) })
}

async function uiLogin(ctx, email) {
  const page = await openPage(ctx, '/login')
  await page.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first().fill(email)
  await page.locator('input[type="password"]').first().fill('nevo1234')
  await page.locator('button[type="submit"]').click()
  return page
}

async function main() {
  const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
  await db.connect()
  const ids = Object.fromEntries(PEOPLE.map((k) => [k, mkSeed.users[k] ?? seed.users?.[k]]))
  const cleanPrefs = () => db.query(`DELETE FROM "UserPreference" WHERE "userId" = ANY($1)`, [Object.values(ids)])
  await cleanPrefs()
  const tokens = {}
  for (const k of PEOPLE) tokens[k] = await tokenOf(k)

  const card = mkSeed.cards[0]
  const cardBefore = (await db.query(`SELECT status FROM "MarketingCard" WHERE id=$1`, [card.id])).rows[0]?.status

  browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    // ── api ──────────────────────────────────────────────────────────────────
    if (want('api')) {
      const t = tokens.nicolas
      const bad = await api(t, 'PATCH', '/user/preferences', { modes: { pins: { board: ['Não-Vale'] } } })
      check('api', bad.status === 400, 'PATCH com id de ferramenta inválido devolve 400', `${bad.status} ${JSON.stringify(bad.data?.message)}`)
      const many = Array.from({ length: 31 }, (_, i) => `t${i}`)
      const r31 = await api(t, 'PATCH', '/user/preferences', { modes: { pins: { board: many } } })
      check('api', r31.status === 400, 'PATCH com 31 fixados num modo devolve 400', `${r31.status} ${JSON.stringify(r31.data?.message)}`)
      const badMode = await api(t, 'PATCH', '/user/preferences', { modes: { default: 'tudo' } })
      check('api', badMode.status === 400, 'PATCH com modo fora da lista devolve 400', badMode.status)
      const strBool = await api(t, 'PATCH', '/user/preferences', { modes: { remember: 'false' } })
      check('api', strBool.status === 400, '"remember" em texto não vira booleano (400)', strBool.status)
      const def = await api(t, 'GET', '/user/preferences')
      check(
        'api',
        def.status === 200 && JSON.stringify(def.data?.modes?.pins) === JSON.stringify({ board: ['drive'], marketing: [], finance: [], all: [] }),
        'GET sem nada gravado devolve os padrões (Drive fixado no Board)',
        JSON.stringify(def.data),
      )
      const p1 = await api(t, 'PATCH', '/user/preferences', { modes: { pins: { marketing: ['qr'] } } })
      const p2 = await api(t, 'PATCH', '/user/preferences', { modes: { pins: { board: ['drive', 'links'] }, last: 'board' } })
      check(
        'api',
        p1.status === 200 && p2.status === 200 && p2.data.modes.pins.marketing[0] === 'qr' && p2.data.modes.pins.board.join() === 'drive,links',
        'merge por modo: fixar no Board não apaga os fixados do Marketing',
        JSON.stringify(p2.data?.modes?.pins),
      )
      await cleanPrefs()

      // Contadores: o mesmo número que o banco diz.
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date())
      const countSql = (cond) => `
        SELECT count(*)::int AS n FROM "ActivityResponsible" r
        JOIN "Activity" a ON a.id = r."activityId"
        JOIN "Month" m ON m.id = a."monthId" JOIN "Quarter" q ON q.id = m."quarterId"
        WHERE r."userId" = $1 AND a."parentId" IS NULL AND a.status NOT IN ('DONE','REVIEWED')
          AND EXISTS (SELECT 1 FROM "UserCompany" uc WHERE uc."userId" = $1 AND uc."companyId" = q."companyId")
          AND ${cond}`
      const due = (await db.query(countSql(`a."dueDate" >= $2::date AND a."dueDate" < ($2::date + 1)`), [ids.nicolas, today])).rows[0].n
      const late = (await db.query(countSql(`a."dueDate" < $2::date`), [ids.nicolas, today])).rows[0].n
      await db.query(`UPDATE "MarketingCard" SET status='AWAITING_APPROVAL' WHERE id=$1`, [card.id])
      const sum = await api(t, 'GET', '/user/modes-summary')
      check(
        'api',
        sum.status === 200 && sum.data.board.dueToday === due && sum.data.board.overdue === late,
        'contadores do Board batem com o banco (hoje e atrasadas, Brasília)',
        `${JSON.stringify(sum.data?.board)} banco: ${due}/${late}`,
      )
      check('api', sum.data?.marketing?.awaitingMyApproval === 1 && sum.data?.marketing?.canApprove, 'Dono vê 1 card esperando a aprovação dele', JSON.stringify(sum.data?.marketing))
      const sm = await api(tokens.marcel, 'GET', '/user/modes-summary')
      check('api', sm.data?.marketing && sm.data.marketing.canApprove === false && sm.data.marketing.awaitingMyApproval === 0, 'Editor não aprova: 0 e canApprove falso', JSON.stringify(sm.data?.marketing))
      const sl = await api(tokens.luis, 'GET', '/user/modes-summary')
      check('api', sl.data?.marketing === null, 'quem não está na ala recebe marketing null', JSON.stringify(sl.data))
      // A linha do cartão na tela (o Nicolas, com o card esperando).
      const ctx = await newContext({ token: tokens.nicolas })
      const page = await openPage(ctx, '/')
      await cardsShown(page)
      const line = await waitFor(async () => {
        const txt = (await page.locator('[data-ctx="marketing"]').innerText()).trim()
        return txt ? txt : null
      })
      check('api', line === '1 peça esperando sua aprovação', 'o cartão do Marketing diz o que espera a pessoa', line)
      await db.query(`UPDATE "MarketingCard" SET status=$2 WHERE id=$1`, [card.id, cardBefore])
      await ctx.close()
    }

    // ── ac1 ──────────────────────────────────────────────────────────────────
    if (want('ac1')) {
      await cleanPrefs()
      await api(tokens.marcel, 'PATCH', '/user/preferences', { modes: { last: 'marketing' } })
      const ctx = await newContext({ financeMe: NO_FINANCE })
      const page = await uiLogin(ctx, 'marcel@nevo.test')
      check('ac1', !!(await waitPath(page, /^\/modos/)), 'o login sem "lembrar" cai na escolha', pathOf(page))
      check('ac1', !!(await cardsShown(page)), 'os cartões aparecem')
      const titles = await page.locator('[data-mode-card] .ms__name').allInnerTexts()
      check('ac1', titles.join(',') === 'Board,Marketing,Tudo', '3 cartões: Board, Marketing e Tudo', titles.join(','))
      const lines = await waitFor(async () => {
        const all = await page.locator('[data-ctx]').allInnerTexts()
        return all.every((l) => l.trim()) ? all : null
      })
      check('ac1', !!lines && lines.length === 3, 'cada cartão com a sua linha de contexto', (lines ?? []).join(' | '))
      const focused = await page.evaluate(() => document.activeElement?.getAttribute('data-mode-card'))
      check('ac1', focused === 'marketing', 'o último modo usado vem focado', focused)
      const hello = await page.locator('.ms__hello').innerText()
      check('ac1', /Marcel\.$/.test(hello), 'saudação com o primeiro nome', hello)
      await page.keyboard.press('ArrowLeft')
      const afterLeft = await page.evaluate(() => document.activeElement?.getAttribute('data-mode-card'))
      await page.keyboard.press('End')
      const afterEnd = await page.evaluate(() => document.activeElement?.getAttribute('data-mode-card'))
      check('ac1', afterLeft === 'board' && afterEnd === 'all', 'setas e Home/End andam entre os cartões', `${afterLeft} ${afterEnd}`)
      const remember = await page.locator('.ms__remember').innerText()
      check('ac1', /Sempre entrar em Tudo/.test(remember), 'a caixa diz o modo focado', remember)
      await page.keyboard.press('ArrowLeft')
      await page.keyboard.press('Enter')
      await waitPath(page, /^\/marketing/)
      check('ac1', pathOf(page).startsWith('/marketing') && (await modeOf(page)) === 'marketing', 'Enter no cartão do Marketing leva à ala no modo Marketing', pathOf(page))
      check('ac1', page.errors.length === 0, 'nenhum erro de página', page.errors.join(' | '))
      await ctx.close()
    }

    // ── ac2 ──────────────────────────────────────────────────────────────────
    if (want('ac2')) {
      await cleanPrefs()
      for (const round of ['primeira vez', 'com a cópia local']) {
        const ctx = round === 'primeira vez' ? await newContext() : contexts.at(-1)
        const page = round === 'primeira vez' ? await uiLogin(ctx, 'luis@nevo.test') : await ctx.newPage()
        if (round !== 'primeira vez') {
          page.errors = []
          page.on('pageerror', (e) => page.errors.push(e.message))
          await page.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
        }
        await waitFor(async () => pathOf(page) === '/' && (await page.locator('.app-shell-root .nav-section').count()) > 0, 12000)
        await sleep(800)
        const saw = await page.evaluate(() => window.__sawCards)
        check('ac2', pathOf(page) === '/' && !saw, `Luis entra direto no Board (${round}), sem ver a escolha`, `${pathOf(page)} viu=${saw}`)
        if (round === 'com a cópia local') {
          const urls = await page.evaluate(() => window.__urls)
          check('ac2', !urls.some((u) => u.startsWith('/modos')), 'com a cópia local nem passa pela rota da escolha', urls.join(' '))
        }
        check('ac2', (await page.locator('[data-testid="mode-switcher"]').count()) === 0, 'sem seletor de modo (não há outro modo)')
        check('ac2', (await modeOf(page)) === 'board', 'a aba fica no modo Board', await modeOf(page))
        check('ac2', page.errors.length === 0, 'nenhum erro de página', page.errors.join(' | '))
      }
      await contexts.at(-1).close()
    }

    // ── ac3 ──────────────────────────────────────────────────────────────────
    if (want('ac3')) {
      await cleanPrefs()
      const ctx = await newContext({ token: tokens.nicolas })
      const page = await openPage(ctx, '/')
      await cardsShown(page)
      await page.locator('[data-mode-card="marketing"]').focus()
      await page.locator('[data-testid="mode-remember"]').check()
      check('ac3', /Sempre entrar em Marketing/.test(await page.locator('.ms__remember').innerText()), 'a caixa diz "Sempre entrar em Marketing"')
      const saved = page.waitForResponse((r) => r.url().endsWith('/user/preferences') && r.request().method() === 'PATCH')
      await page.locator('[data-mode-card="marketing"]').click()
      await saved
      await waitPath(page, /^\/marketing/)
      check('ac3', pathOf(page).startsWith('/marketing'), 'escolher leva à ala', pathOf(page))
      const row = (await db.query(`SELECT data FROM "UserPreference" WHERE "userId"=$1`, [ids.nicolas])).rows[0]?.data
      check('ac3', row?.modes?.remember === true && row?.modes?.default === 'marketing', 'a conta guarda "lembrar" e o padrão Marketing', JSON.stringify(row?.modes))
      // Aba nova (sessionStorage vazio, cópia local com "lembrar").
      const tab2 = await ctx.newPage()
      tab2.errors = []
      tab2.on('pageerror', (e) => tab2.errors.push(e.message))
      await tab2.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
      await waitPath(tab2, /^\/marketing/)
      await sleep(600)
      check('ac3', pathOf(tab2) === '/marketing' && !(await tab2.evaluate(() => window.__sawCards)), 'aba nova em / cai em /marketing sem ver a escolha', pathOf(tab2))
      check('ac3', (await modeOf(tab2)) === 'marketing', 'no modo Marketing', await modeOf(tab2))
      await shot(tab2, 'marketing-painel-1440-light')
      // "Escolher modo…" mostra a escolha mesmo com "lembrar".
      await tab2.locator('[data-testid="mode-switcher"]').click()
      await tab2.locator('[data-action="choose-mode"]').click()
      await waitPath(tab2, /^\/modos\?trocar=1/)
      check('ac3', !!(await cardsShown(tab2)), '"Escolher modo…" mostra a escolha de novo', pathOf(tab2))
      check('ac3', (await tab2.locator('[data-testid="mode-remember"]').isChecked()) === true, 'com a caixa marcada como está na conta')
      // Outro navegador (sem a cópia local): a tela decide pela conta, sem desenhar os cartões.
      const other = await newContext({ token: tokens.nicolas })
      const p3 = await openPage(other, '/')
      await waitPath(p3, /^\/marketing/, 12000)
      await sleep(500)
      check('ac3', pathOf(p3) === '/marketing' && !(await p3.evaluate(() => window.__sawCards)), 'outro navegador: segue direto para a ala sem piscar a escolha', pathOf(p3))
      await other.close()
      await ctx.close()
      await cleanPrefs()
    }

    // ── ac4 ──────────────────────────────────────────────────────────────────
    if (want('ac4')) {
      const ctx = await newContext({ token: tokens.nicolas })
      const page = await openPage(ctx, '/?modo=board')
      await waitFor(async () => pathOf(page) === '/' && (await page.locator('.app-shell-root .nav-section').count()) > 0)
      check('ac4', (await modeOf(page)) === 'board' && pathOf(page) === '/', '?modo=board vale para a aba e some da barra', `${pathOf(page)} ${await modeOf(page)}`)
      const before = (await sections(page)).map((s) => s[0])
      // Link do sino (navegação dentro da SPA, como o clique no aviso).
      await spaPush(page, `/marketing/cards/${card.id}?grupo=${mkSeed.groupId}`)
      await waitPath(page, /^\/marketing\/cards\//)
      await waitFor(async () => (await page.locator('[data-section="Produção"]').count()) > 0)
      const after = (await sections(page)).map((s) => s[0])
      check('ac4', (await modeOf(page)) === 'marketing', 'a aba passa ao modo Marketing', await modeOf(page))
      check('ac4', before.includes('Trabalho') && after[0] === 'Produção' && !after.includes('Trabalho'), 'o menu vira o da ala', `${before.join('/')} -> ${after.join('/')}`)
      const active = await page.locator('.nav-item.v-list-item--active').allInnerTexts()
      check('ac4', active.map((s) => s.trim()).join() === 'Aprovações', 'card aberto acende Aprovações (sem origem)', active.join(','))
      await ctx.close()
    }

    // ── ac5 ──────────────────────────────────────────────────────────────────
    if (want('ac5')) {
      const ctx = await newContext({ token: tokens.nicolas })
      const page = await openPage(ctx, '/marketing')
      await waitFor(async () => (await page.locator('[data-section="Produção"]').count()) > 0)
      await page.locator('[data-testid="mode-switcher"]').click()
      const [tab] = await Promise.all([ctx.waitForEvent('page'), page.locator('[data-newtab="board"]').click()])
      tab.errors = []
      tab.on('pageerror', (e) => tab.errors.push(e.message))
      await tab.waitForLoadState('domcontentloaded')
      await waitFor(async () => pathOf(tab) === '/' && (await tab.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0, 12000)
      check('ac5', pathOf(tab) === '/' && (await modeOf(tab)) === 'board', 'a nova aba abre em / no modo Board', `${pathOf(tab)} ${await modeOf(tab)}`)
      check('ac5', !(await tab.evaluate(() => window.__sawCards)), 'sem passar pela escolha')
      await page.keyboard.press('Escape').catch(() => {})
      await page.locator('.nav-item[data-tool="mkt-calendar"]').click()
      await waitPath(page, /^\/marketing\/calendario/)
      await sleep(400)
      check('ac5', (await modeOf(page)) === 'marketing' && (await page.locator('[data-section="Produção"]').count()) === 1, 'a primeira aba continua no Marketing depois de navegar', `${pathOf(page)} ${await modeOf(page)}`)
      // E voltando à primeira aba, ir para uma tela comum não puxa o Board.
      await page.goto(WEB + '/notes', { waitUntil: 'domcontentloaded' })
      await sleep(1200)
      check('ac5', (await modeOf(page)) === 'marketing', 'uma tela sem dono (Notas) fica no modo da aba', await modeOf(page))
      await ctx.close()
    }

    // ── ac6 ──────────────────────────────────────────────────────────────────
    if (want('ac6')) {
      await cleanPrefs()
      const ctx = await newContext({ token: tokens.nicolas })
      const page = await openPage(ctx, '/?modo=board')
      await waitFor(async () => (await page.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0)
      await page.locator('[data-testid="app-launcher"]').click()
      await page.locator('[data-testid="launcher"]').waitFor()
      const focusIn = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))
      check('ac6', focusIn === 'launcher-search', 'o lançador abre com o foco na busca', focusIn)
      await page.keyboard.type('qr')
      const filtered = await page.locator('[data-launcher-tool]').evaluateAll((els) => els.map((e) => e.getAttribute('data-launcher-tool')))
      check('ac6', filtered.includes('qr') && !filtered.includes('notes'), 'a busca filtra as ferramentas', filtered.join(','))
      await shot(page, 'lancador-1440-light')
      const saved = page.waitForResponse((r) => r.url().endsWith('/user/preferences') && r.request().method() === 'PATCH')
      await page.locator('[data-launcher-tool="qr"] [data-action="pin"]').click()
      const res = await saved
      check('ac6', res.status() === 200, 'fixar grava na conta', res.status())
      const pinned = await page.locator('[data-launcher-tool="qr"] [data-action="pin"]').getAttribute('aria-pressed')
      check('ac6', pinned === 'true', 'o alfinete fica marcado', pinned)
      await page.keyboard.press('Escape')
      const focusBack = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))
      check('ac6', focusBack === 'app-launcher', 'Esc fecha e devolve o foco ao botão', focusBack)
      const pins = async (p) => (await sections(p)).find((s) => s[0] === 'Fixados')?.[1] ?? []
      check('ac6', (await pins(page)).join(',') === 'Drive,QR Codes', 'QR Codes aparece em Fixados, depois do Drive', (await pins(page)).join(','))
      await shot(page, 'board-fixados-1440-light')
      await page.reload({ waitUntil: 'domcontentloaded' })
      await waitFor(async () => (await page.locator('.app-shell-root [data-section="Fixados"]').count()) > 0)
      check('ac6', (await pins(page)).join(',') === 'Drive,QR Codes', 'continua depois de recarregar', (await pins(page)).join(','))
      const other = await newContext({ token: tokens.nicolas })
      const p2 = await openPage(other, '/?modo=board')
      await waitFor(async () => (await pins(p2)).includes('QR Codes'), 10000)
      check('ac6', (await pins(p2)).includes('QR Codes'), 'e em outro navegador (vem da conta)', (await pins(p2)).join(','))
      await p2.goto(WEB + '/marketing', { waitUntil: 'domcontentloaded' })
      await waitFor(async () => (await p2.locator('[data-section="Produção"]').count()) > 0)
      check('ac6', !(await pins(p2)).includes('QR Codes'), 'não aparece nos fixados do Marketing', (await pins(p2)).join(','))
      // Tirar pelo alfinete do próprio menu.
      await page.locator('[data-section="Fixados"] [data-tool="qr"]').hover()
      await page.locator('[data-section="Fixados"] [data-tool="qr"] .nav-unpin').click()
      await waitFor(async () => !(await pins(page)).includes('QR Codes'))
      check('ac6', !(await pins(page)).includes('QR Codes'), 'o alfinete do menu tira o fixado')
      // O menu tira na hora (otimista); a conta grava logo depois.
      const row = await waitFor(async () => {
        const data = (await db.query(`SELECT data FROM "UserPreference" WHERE "userId"=$1`, [ids.nicolas])).rows[0]?.data
        return JSON.stringify(data?.modes?.pins?.board) === '["drive"]' ? data : null
      }, 6000)
      check('ac6', !!row, 'e a conta volta a ter só o Drive', JSON.stringify(row?.modes?.pins))
      await other.close()
      await ctx.close()
      await cleanPrefs()
    }

    // ── ac7 ──────────────────────────────────────────────────────────────────
    if (want('ac7')) {
      for (const theme of ['light', 'dark']) {
        const ctx = await newContext({ token: tokens.leticia, theme })
        const page = await openPage(ctx, '/marketing/aprovacoes')
        await waitFor(async () => (await page.locator('[data-section="Produção"]').count()) > 0 && (await page.locator('.mk-layout__head').count()) > 0, 12000)
        await sleep(600)
        const active = (await page.locator('.nav-item.v-list-item--active').allInnerTexts()).map((s) => s.trim())
        if (theme === 'light') {
          check('ac7', active.join() === 'Aprovações', 'o menu lateral mostra a ala com Aprovações acesa (só ela)', active.join(','))
          check('ac7', (await page.locator('.mk-layout__tabs').count()) === 0, 'a fita de abas não aparece')
          check('ac7', (await page.locator('.mk-layout__tools').count()) === 0, 'os atalhos do cabeçalho saem (estão no menu)')
          check('ac7', (await page.locator('.mk-layout__brands').count()) === 1, 'o filtro de marcas continua no cabeçalho')
          check('ac7', /Nevo Marketing/.test(await page.locator('[data-testid="mode-switcher"]').innerText()), 'o nome ao lado da marca é "Nevo Marketing"')
          const s = await sections(page)
          check('ac7', s.map((x) => x[0]).join('/') === 'Produção/Divulgação/Eventos e dinheiro/Base/Atalhos', 'seções da ala, com os atalhos embaixo', s.map((x) => x[0]).join('/'))
          check('ac7', !s.flatMap((x) => x[1]).includes('Financeiro'), 'sem o Financeiro (saiu da ala)')
        }
        await shot(page, `marketing-aprovacoes-1440-${theme}`)
        await ctx.close()
      }
      // Celular: a fita continua (a moldura não desenha o menu da ala).
      const m = await newContext({ token: tokens.leticia, width: 375, height: 800, mobile: true })
      const mp = await openPage(m, '/marketing/aprovacoes')
      await waitFor(async () => (await mp.locator('.mk-layout__tabs').count()) > 0, 12000)
      check('ac7', (await mp.locator('.mk-layout__tabs').count()) === 1, 'no celular a fita continua como era')
      await m.close()
    }

    // ── ac8 ──────────────────────────────────────────────────────────────────
    if (want('ac8')) {
      for (const theme of ['light', 'dark']) {
        const ctx = await newContext({ token: tokens.nicolas, width: 375, height: 800, mobile: true, theme, financeMe: FINANCE_ME })
        const page = await openPage(ctx, '/financeiro')
        await waitFor(async () => (await page.locator('.m-tabs').count()) > 0 && (await modeOf(page)) === 'finance', 12000)
        await waitPath(page, /^\/financeiro/)
        await sleep(800)
        const labels = (await page.locator('.m-tabs .m-tab-label').allInnerTexts()).map((s) => s.trim())
        if (theme === 'light') {
          check('ac8', labels.join(',') === 'Visão geral,Lançamentos,Notas fiscais,Mais', 'barra: Visão geral, Lançamentos, Notas fiscais e Mais', labels.join(','))
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
          check('ac8', overflow <= 0, 'sem rolagem lateral em 375', overflow)
        }
        await shot(page, `financeiro-375-${theme}`)
        // A folha Mais: seletor de modo no topo e o menu do modo.
        await page.locator('.m-tabs button.m-tab').click()
        await page.locator('.more-sheet').waitFor()
        await sleep(300)
        if (theme === 'light') {
          const modes = await page.locator('[data-sheet-mode]').evaluateAll((els) => els.map((e) => e.getAttribute('data-sheet-mode')))
          check('ac8', modes.join(',') === 'board,marketing,finance,all', 'a folha Mais mostra o seletor de modo no topo', modes.join(','))
          const sheetSections = await page.$$eval('.more-sheet .nav-section', (els) => els.map((e) => e.getAttribute('data-section')))
          check('ac8', sheetSections[0] === 'Financeiro', 'e embaixo o menu do modo', sheetSections.join('/'))
        }
        await shot(page, `financeiro-mais-375-${theme}`)
        if (theme === 'light') {
          // Trocar pelo seletor da folha: a barra segue o modo.
          await page.locator('[data-sheet-mode="board"]').click()
          await waitFor(async () => (await page.locator('.m-tabs .m-tab-label').first().innerText()) === 'Início', 8000)
          const board = (await page.locator('.m-tabs .m-tab-label').allInnerTexts()).map((s) => s.trim())
          check('ac8', board[0] === 'Início' && board.at(-1) === 'Mais' && board.length === 5, 'no Board a barra volta a ser a de sempre', board.join(','))
          // Todas as ferramentas pela folha.
          await page.locator('.m-tabs button.m-tab').click()
          await page.locator('[data-action="all-tools"]').click()
          await page.locator('.more-sheet [data-testid="launcher"]').waitFor()
          check('ac8', (await page.locator('.more-sheet [data-launcher-tool="qr"]').count()) === 1, '"Todas as ferramentas" abre o lançador dentro da folha')
          await shot(page, 'board-ferramentas-375-light')
        }
        await ctx.close()
      }
    }

    // ── ac9 ──────────────────────────────────────────────────────────────────
    if (want('ac9')) {
      const TODAY_ADMIN = [
        ['Trabalho', ['Dashboard', 'Board', 'Tarefas', 'Roadmap', 'Marketing', 'Financeiro']],
        ['Pessoal', ['Meu tempo', 'Notas', 'Agendamentos', 'Minhas notas fiscais']],
        ['Empresa', ['Drive', 'Variáveis', 'Usuários']],
        ['Ferramentas', ['QR Codes', 'Encurtador', 'OCR Digital', 'Biblioteca', 'Acessos Públicos']],
      ]
      const TODAY_WORKER = [
        ['Trabalho', ['Dashboard', 'Board', 'Tarefas', 'Roadmap', 'Marketing']],
        ['Pessoal', ['Meu tempo', 'Notas', 'Agendamentos', 'Minhas notas fiscais']],
        ['Empresa', ['Drive', 'Variáveis']],
        ['Ferramentas', ['QR Codes', 'Encurtador', 'OCR Digital', 'Biblioteca']],
      ]
      for (const [who, expected, financeMe] of [
        ['nicolas', TODAY_ADMIN, FINANCE_ME],
        ['leticia', TODAY_WORKER, NO_FINANCE],
      ]) {
        const ctx = await newContext({ token: tokens[who], financeMe })
        const page = await openPage(ctx, '/time?modo=all')
        await waitFor(async () => (await page.locator('.app-shell-root [data-section="Ferramentas"]').count()) > 0, 12000)
        // Recolhidas na primeira vez (Empresa e Ferramentas): abre para comparar tudo.
        for (const name of ['Empresa', 'Ferramentas']) {
          const btn = page.locator(`[data-section="${name}"] .nav-eyebrow`)
          if ((await btn.getAttribute('aria-expanded')) === 'false') await btn.click()
        }
        const got =
          (await waitFor(async () => {
            const s = await sections(page)
            return JSON.stringify(s) === JSON.stringify(expected) ? s : null
          }, 10000)) ?? (await sections(page))
        check('ac9', JSON.stringify(got) === JSON.stringify(expected), `Tudo (${who}) = o menu de hoje item a item, mais Marketing e Financeiro com acesso`, JSON.stringify(got))
        if (who === 'nicolas') await shot(page, 'tudo-1440-light')
        await ctx.close()
      }
      // Quem só tem a empresa não tem o Tudo (M5): fica no Board, e o resto do
      // menu de antes está a um clique no lançador (e no Ctrl K).
      const lc = await newContext({ token: tokens.luis })
      const lp = await openPage(lc, '/time?modo=all')
      await waitFor(async () => (await lp.locator('.app-shell-root [data-section="Fixados"]').count()) > 0, 12000)
      check('ac9', (await modeOf(lp)) === 'all' && (await sections(lp)).map((x) => x[0]).join('/') === 'Trabalho/Pessoal/Fixados', 'só com a empresa, ?modo=all cai no menu do Board (Tudo pede 2 modos)', (await sections(lp)).map((x) => x[0]).join('/'))
      await lp.locator('[data-testid="app-launcher"]').click()
      const tools = await lp.locator('[data-launcher-tool]').evaluateAll((els) => els.map((e) => e.getAttribute('data-launcher-tool')))
      check('ac9', ['variables', 'qr', 'short-links', 'ocr', 'library', 'drive'].every((t) => tools.includes(t)), 'o lançador tem tudo o que saiu do menu lateral', tools.join(','))
      await lc.close()
    }

    // ── ac10 ─────────────────────────────────────────────────────────────────
    if (want('ac10')) {
      const ctx = await newContext({ token: tokens.nicolas })
      const page = await openPage(ctx, '/marketing?modo=marketing')
      await waitFor(async () => (await page.locator('[data-section="Produção"]').count()) > 0)
      await page.keyboard.press('Control+k')
      await page.locator('.palette-input').waitFor()
      await page.keyboard.type('drive')
      await sleep(400)
      const drive = await page.locator('.cmd-item').allInnerTexts()
      check('ac10', drive.some((t) => /^Drive/.test(t.trim())), 'no modo Marketing, "drive" acha o Drive', drive.slice(0, 4).join(' | '))
      await page.locator('.palette-input').fill('modo')
      await sleep(400)
      const modes = (await page.locator('.cmd-item .cmd-label').allInnerTexts()).filter((t) => t.startsWith('Ir para o modo'))
      check('ac10', ['Board', 'Marketing', 'Tudo'].every((m) => modes.includes(`Ir para o modo ${m}`)), '"modo" lista os comandos de troca', modes.join(' | '))
      await page.locator('.cmd-item', { hasText: 'Ir para o modo Board' }).click()
      await waitPath(page, /^\/$/)
      check('ac10', (await modeOf(page)) === 'board' && pathOf(page) === '/', 'o comando troca o modo da aba e sai da ala', `${pathOf(page)} ${await modeOf(page)}`)
      await page.keyboard.press('Control+k')
      await page.locator('.palette-input').waitFor()
      await page.keyboard.type('aprova')
      await sleep(400)
      const ala = await page.locator('.cmd-item .cmd-label').allInnerTexts()
      check('ac10', ala.includes('Aprovações'), 'no Board o Ctrl K ainda acha as telas da ala', ala.slice(0, 4).join(' | '))
      await ctx.close()
    }

    // ── ac11 ─────────────────────────────────────────────────────────────────
    if (want('ac11')) {
      const ctx = await newContext({ token: tokens.nicolas })
      await ctx.route(`${API}/**`, (route) => route.abort('connectionrefused'))
      const t0 = Date.now()
      const page = await openPage(ctx, '/')
      const shown = await cardsShown(page, 8000)
      const took = Date.now() - t0
      const cards = await page.locator('[data-mode-card]').evaluateAll((els) => els.map((e) => e.getAttribute('data-mode-card')))
      check('ac11', !!shown && cards.join() === 'board', 'API fora do ar: a escolha mostra o Board (pelo token)', `${cards.join()} em ${took} ms`)
      const ctxLine = (await page.locator('[data-ctx="board"]').innerText()).trim()
      check('ac11', ctxLine === '', 'sem contador (a linha fica vazia, sem erro)', ctxLine)
      await page.locator('[data-mode-card="board"]').click()
      await waitPath(page, /^\/$/)
      check('ac11', pathOf(page) === '/', 'e não trava: escolher segue para a home', pathOf(page))
      await shot(page, 'api-fora-1440-light')
      await ctx.close()
    }

    // ── freela ───────────────────────────────────────────────────────────────
    if (want('freela')) {
      const ALA_FINANCE = { ...NO_FINANCE, available: true, marketing: [{ groupId: mkSeed.groupId, name: 'Grupo', canEdit: false }], noteCompanies: [] }
      for (const [w, h, mobile] of [
        [1440, 900, false],
        [375, 800, true],
      ]) {
        // Sem `activeCompany`: o freelancer não é membro de empresa nenhuma.
        const ctx = await newContext({ token: tokens.freela, width: w, height: h, mobile, financeMe: ALA_FINANCE, company: null })
        const page = await openPage(ctx, '/')
        await waitFor(async () => (await page.locator('.mo-shell').count()) > 0 && pathOf(page).startsWith('/marketing'), 12000)
        await sleep(600)
        const urls = await page.evaluate(() => window.__urls)
        check('freela', pathOf(page).startsWith('/marketing') && !urls.some((u) => u.startsWith('/modos')) && !(await page.evaluate(() => window.__sawCards)), `sem empresa (${w}): de / direto para a ala, sem a escolha`, `${pathOf(page)} ${urls.join(' ')}`)
        const mode = await modeOf(page)
        check('freela', mode === 'marketing', `a aba fica no Marketing, nunca Board nem Tudo (${w})`, mode)
        const link = page.locator('[data-testid="mo-finance-link"]')
        check('freela', (await link.count()) === 1, `com o dinheiro da ala, a moldura mostra o Financeiro (${w})`)
        if (mobile) {
          const box = await link.boundingBox()
          check('freela', !!box && box.height >= 44 && box.width >= 44, 'no celular o link é ícone com alvo de toque', JSON.stringify(box))
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
          check('freela', overflow <= 0, 'sem rolagem lateral em 375', overflow)
        }
        await shot(page, `freela-marketing-${w}-light`)
        await link.click()
        await waitPath(page, /^\/financeiro\/marketing/)
        await sleep(1500)
        check('freela', pathOf(page).startsWith('/financeiro/marketing') && (await page.locator('.mo-shell').count()) === 1, `o Financeiro da ala abre e fica (a moldura não devolve para /marketing) (${w})`, pathOf(page))
        await shot(page, `freela-financeiro-${w}-light`)
        // Rota fora da ala e do financeiro continua voltando para /marketing.
        await spaPush(page, '/board')
        await waitPath(page, /^\/marketing/)
        check('freela', pathOf(page).startsWith('/marketing'), `e /board continua voltando para /marketing (${w})`, pathOf(page))
        await ctx.close()
      }
      // Sem o dinheiro da ala: o topo fica como sempre foi.
      const ctx = await newContext({ token: tokens.freela, financeMe: { ...NO_FINANCE, noteCompanies: [] }, company: null })
      const page = await openPage(ctx, '/')
      await waitFor(async () => (await page.locator('.mo-shell').count()) > 0, 12000)
      await sleep(800)
      check('freela', (await page.locator('[data-testid="mo-nav"]').count()) === 0, 'sem o dinheiro da ala, sem o link do Financeiro')
      await ctx.close()
    }

    // ── loop ─────────────────────────────────────────────────────────────────
    if (want('loop')) {
      await cleanPrefs()
      const ctx = await newContext({ token: tokens.nicolas })
      const page = await openPage(ctx, '/')
      await cardsShown(page)
      check('loop', pathOf(page) === '/modos', 'aba nova em / vai para /modos', pathOf(page))
      await page.reload({ waitUntil: 'domcontentloaded' })
      await cardsShown(page)
      await sleep(1500)
      check('loop', pathOf(page) === '/modos', 'F5 em /modos fica na escolha (sem laço)', pathOf(page))
      await page.locator('[data-mode-card="all"]').click()
      await waitPath(page, /^\/$/)
      await page.reload({ waitUntil: 'domcontentloaded' })
      await sleep(2500)
      const urls = await page.evaluate(() => window.__urls)
      check('loop', pathOf(page) === '/' && !urls.some((u) => u.startsWith('/modos')), 'F5 em / com a aba já no modo fica em /', `${pathOf(page)} ${urls.join(' ')}`)
      check('loop', (await modeOf(page)) === 'all', 'e no modo escolhido (Tudo)', await modeOf(page))
      const last = await waitFor(async () => (await db.query(`SELECT data FROM "UserPreference" WHERE "userId"=$1`, [ids.nicolas])).rows[0]?.data?.modes?.last, 6000)
      check('loop', last === 'all', 'o último modo usado foi gravado na conta', last)
      await ctx.close()
      await cleanPrefs()
    }

    // ── focus ────────────────────────────────────────────────────────────────
    if (want('focus')) {
      const ctx = await newContext({ token: tokens.nicolas, shell: 'focus' })
      const page = await openPage(ctx, '/?modo=board')
      await waitFor(async () => {
        const t = await page.locator('.rail-btn[data-tool]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tool')))
        return t.includes('tasks') && t.includes('drive')
      }, 12000)
      const rail = await page.locator('.rail-btn[data-tool]').evaluateAll((els) => els.map((e) => e.getAttribute('data-tool')))
      check('focus', rail.join(',') === 'dashboard,board,tasks,roadmap,time,notes,booking,my-fiscal-notes,drive', 'Focus: o rail mostra o menu do Board (com o Drive fixado)', rail.join(','))
      await shot(page, 'focus-board-1440-light')
      await page.goto(WEB + '/marketing/aprovacoes', { waitUntil: 'domcontentloaded' })
      await waitFor(async () => (await page.locator('.rail-btn[data-tool="mkt-approvals"]').count()) > 0, 10000)
      const active = await page.locator('.rail-btn.rail-btn--active').getAttribute('data-tool')
      check('focus', active === 'mkt-approvals', 'no Marketing, o rail é o da ala com Aprovações acesa', active)
      check('focus', (await page.locator('.mk-layout__tabs').count()) === 0, 'e a fita sai também no Focus')
      await ctx.close()
    }

    // ── src ──────────────────────────────────────────────────────────────────
    if (want('src')) {
      const SRC = path.resolve(__dirname, '../../src')
      const files = [
        'core/components/shells/shared/NavList.vue',
        'core/components/shells/FocusShell.vue',
        'core/components/shells/MobileShell.vue',
        'core/components/shells/CommandShell.vue',
        'core/components/shells/CanvasShell.vue',
        'core/components/shells/shared/XpStartMenu.vue',
        'core/components/shells/shared/XpDesktop.vue',
        'components/CommandPalette.vue',
      ]
      const TOOL_PATHS = ['/company-users', '/variables', '/qr', '/links', '/ocr', '/recursos', '/public-access', '/agendamentos', '/drive', '/roadmap', '/calendar', '/bug-reports']
      for (const f of files) {
        const code = fs.readFileSync(path.join(SRC, f), 'utf8')
        const literal = TOOL_PATHS.filter((p) => code.includes(`'${p}'`))
        check('src', code.includes("@/config/nav-catalog") && literal.length === 0, `${path.basename(f)} lê o catálogo, sem lista copiada`, literal.join(','))
      }
      // Nenhum travessão em texto visível nos arquivos novos.
      const fresh = ['features/modes/ModeSelectView.vue', 'core/components/shells/shared/ModeSwitcher.vue', 'core/components/shells/shared/AppLauncher.vue', 'core/components/shells/shared/LauncherPanel.vue', 'features/modes/mode-context.ts', 'config/nav-catalog.ts']
      const dash = fresh.filter((f) => fs.readFileSync(path.join(SRC, f), 'utf8').includes('—'))
      check('src', dash.length === 0, 'nenhum travessão nos arquivos novos', dash.join(','))
    }

    // ── shots ────────────────────────────────────────────────────────────────
    if (want('shots') && SHOTS) {
      await cleanPrefs()
      for (const [w, h, mobile] of [
        [1440, 900, false],
        [768, 1024, false],
        [375, 800, true],
      ]) {
        for (const theme of ['light', 'dark']) {
          const ctx = await newContext({ token: tokens.nicolas, width: w, height: h, theme, mobile, financeMe: FINANCE_ME })
          const page = await openPage(ctx, '/')
          await cardsShown(page)
          await waitFor(async () => (await page.locator('[data-ctx="board"]').innerText()).trim() !== '', 5000)
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
          check('shots', overflow <= 0, `escolha sem rolagem lateral em ${w} (${theme})`, overflow)
          if (w === 375) {
            const small = await page.locator('[data-mode-card]').evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().height < 44).length)
            check('shots', small === 0, 'cartões com alvo de toque de 44px ou mais em 375')
          }
          await shot(page, `modos-${w}-${theme}`)
          if (w === 1440) {
            await page.locator('[data-mode-card="board"]').click()
            await waitFor(async () => (await page.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0)
            await page.locator('[data-testid="mode-switcher"]').click()
            await page.locator('[data-testid="mode-menu"]').waitFor()
            await shot(page, `seletor-1440-${theme}`)
          }
          await ctx.close()
        }
      }
    }
  } finally {
    for (const c of contexts) await c.close().catch(() => {})
    await browser.close()
    await db.query(`UPDATE "MarketingCard" SET status=$2 WHERE id=$1`, [card.id, cardBefore]).catch(() => {})
    await cleanPrefs().catch(() => {})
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
