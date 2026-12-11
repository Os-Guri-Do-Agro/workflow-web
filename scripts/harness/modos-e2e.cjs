// Roteiro dos modos (spec docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md):
// escolha na entrada "como perfil da Netflix", modo da aba, rota dona, nova
// aba, fixados na conta, menu da ala na lateral, barra de baixo por modo,
// Tudo = o menu de antes, Ctrl K, API fora do ar, laço, e a API das
// preferências. Edge headless contra a API e o Vite do harness.
//
//   ac1   Marcel (WORKER + Editor da ala) loga sem "lembrar": 3 cartões com a linha de cada um e o último modo focado
//   ac2   Luis (só empresa) loga e entra direto no Board, sem a escolha; o seletor oferece Board e Tudo (sem
//         "Escolher modo…"); depois de usar o Tudo, a aba nova abre no Tudo (o último modo, v1.1 M15)
//   blank primeira entrada de quem só tem um modo de verdade: nenhum quadro em branco até a moldura (v1.1 M16)
//   ac3   "Sempre entrar em Marketing": aba nova em / cai em /marketing; "Escolher modo…" mostra a escolha; outro navegador idem
//   ac4   aba no Board abre /marketing/cards/<id> (link do sino): a aba vira Marketing e o menu vira o da ala
//   ac5   no Marketing, "Abrir em nova aba" no Board: a nova abre em / no Board e a primeira continua Marketing
//   ac6   lançador no Board: fixa QR Codes, aparece em Fixados, fica depois de recarregar e em outro navegador; não vai para o Marketing
//   ac7   Marketing no desktop em /marketing/aprovacoes: menu da ala com Aprovações acesa, sem a fita, com grupo e marcas;
//         o segmento do Marketing aceso no seletor do topo (o "Nevo Marketing" do M9 saiu com o segmentado, 10/12)
//   ac8   celular 375 no Financeiro: barra com Visão geral, Lançamentos, Notas fiscais e Mais
//   ac9   Tudo = menu de hoje item a item (Nicolas, Letícia e Luis, que só tem empresa), mais Marketing e Financeiro com acesso
//   ac10  Ctrl K: "drive" acha o Drive; "modo" lista os comandos de troca, com o atalho de cada um
//   ac11  API fora do ar: a escolha mostra Board e Tudo (pelo token), sem contadores, e não trava
//   welcome boas-vindas na primeira vez em cada modo (v1.1 M17): faixa no topo, "Fixar ferramentas no menu" abre o
//         lançador, "Entendi" some e não volta (nem recarregando, nem em outro navegador); celular abre a folha
//   keys  Alt+1/2/3/0 trocam o modo (só os que a pessoa tem), nada com o foco num campo; atalhos no seletor (v1.1 M18)
//   stale conta sem empresa com `activeCompany` velho: moldura da ala, sem 403 no GET /company, empresa esquecida;
//         com empresa e `activeCompany` de outra: a lista se recupera e a ativa vira uma dela (v1.1 M19)
//   bell  aviso FINANCE_* de outra empresa abre o link sem trocar a empresa ativa (v1.1 M20)
//   x     spec central/09: desfixar na hora com Desfazer (API atrasada 1,5 s), API recusando volta e avisa,
//         pré-carregamento no hover do menu e do lançador, Esc na escolha volta
//   freela freelancer da ala SEM empresa (375 e 1440): nunca a escolha, nem Board nem Tudo; com o dinheiro
//         da ala, o link para /financeiro/lancamentos?origem=marketing (livro único, spec central/14) na moldura
//         dela, e a rota fica (não volta para /marketing)
//   loop  login, F5 em /, F5 em /modos: nada de laço
//   focus FocusShell lê o menu do modo
//   seg   seletor do topo segmentado (10/12): um segmento por modo, trocar é 1 clique, setas andam e Enter troca,
//         só ícones abaixo de 1180 px (nome no title e no aria-label), chevron abre o menu; no Focus ocupa a coluna
//   fit   escolha (direção B, 10/12): cartões com até 3 linhas do que espera em cada modo no computador; no celular
//         (390 x 664) lista compacta com os 4 modos e o "Sempre entrar em" (interruptor, role=switch) sem rolar
//   api   PATCH com id inválido e com 31 fixados = 400; contadores do Board e do Marketing batem com o banco
//   src   nenhuma lista de ferramentas copiada nas molduras, na paleta e no Modo XP; cópia morta do menu removida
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
      // Quadro a quadro, depois que o app montou: algo desenhado (login,
      // esqueleto da moldura, cartões da escolha ou a moldura), nunca branco.
      window.__frames = []
      const tick = () => {
        const app = document.getElementById('app')
        if (app && app.firstElementChild) {
          const drawn = !!document.querySelector(
            '.login-root, [data-testid="mode-frame-skeleton"], [data-mode-card], .app-shell-root, .mo-shell',
          )
          window.__frames.push(drawn ? 1 : 0)
        }
        if (window.__frames.length < 3000) requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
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
        check('ac2', (await modeOf(page)) === 'board', 'a aba fica no modo Board (o padrão, sem último modo)', await modeOf(page))
        check('ac2', page.errors.length === 0, 'nenhum erro de página', page.errors.join(' | '))
      }
      // O seletor oferece Board e Tudo (v1.1, M15), sem "Escolher modo…" (não há escolha de verdade).
      const ctx = contexts.at(-1)
      const page = ctx.pages().at(-1)
      await page.locator('[data-testid="mode-switcher"]').click()
      await page.locator('[data-testid="mode-menu"]').waitFor()
      const offered = await page.locator('[data-mode-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-mode-item')))
      check('ac2', offered.join(',') === 'board,all', 'o seletor oferece Board e Tudo', offered.join(','))
      check('ac2', (await page.locator('[data-action="choose-mode"]').count()) === 0, 'sem "Escolher modo…" (Board e Tudo não são escolha de verdade)')
      await shot(page, 'seletor-so-empresa-1440-light')
      // Trocar de modo é 1 clique no segmento (segmentado do topo, 10/12).
      await page.keyboard.press('Escape')
      const segs = await page.locator('[data-mode-seg]').evaluateAll((els) => els.map((e) => e.getAttribute('data-mode-seg')))
      check('ac2', segs.join(',') === 'board,all', 'o segmentado do topo tem Board e Tudo', segs.join(','))
      await page.locator('[data-mode-seg="all"]').click()
      await waitFor(async () => (await page.locator('.app-shell-root [data-section="Ferramentas"]').count()) > 0)
      check('ac2', (await modeOf(page)) === 'all', 'trocar para o Tudo mostra o menu completo', (await sections(page)).map((s) => s[0]).join('/'))
      // O `last` vai para a conta (2 s) e para a cópia local: a aba nova abre no Tudo.
      await waitFor(async () => (await db.query(`SELECT data FROM "UserPreference" WHERE "userId"=$1`, [ids.luis])).rows[0]?.data?.modes?.last === 'all', 6000)
      const tab = await ctx.newPage()
      tab.errors = []
      tab.on('pageerror', (e) => tab.errors.push(e.message))
      await tab.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
      await waitFor(async () => (await tab.locator('.app-shell-root [data-section="Ferramentas"]').count()) > 0, 12000)
      await sleep(500)
      const tabUrls = await tab.evaluate(() => window.__urls)
      check('ac2', (await modeOf(tab)) === 'all' && pathOf(tab) === '/' && !tabUrls.some((u) => u.startsWith('/modos')), 'a aba nova abre no último modo usado (Tudo), sem a escolha', `${await modeOf(tab)} ${tabUrls.join(' ')}`)
      // Em outro navegador (sem a cópia local), a conta diz o último modo.
      const other = await newContext({ token: tokens.luis })
      const op = await openPage(other, '/')
      await waitFor(async () => (await op.locator('.app-shell-root [data-section="Ferramentas"]').count()) > 0, 12000)
      await sleep(400)
      check('ac2', (await modeOf(op)) === 'all' && !(await op.evaluate(() => window.__sawCards)), 'outro navegador: também no Tudo, sem os cartões', await modeOf(op))
      await other.close()
      await ctx.close()
      await cleanPrefs()
    }

    // ── blank ────────────────────────────────────────────────────────────────
    if (want('blank')) {
      await cleanPrefs()
      for (const [via, w, h, mobile] of [
        ['aba nova', 1440, 900, false],
        ['login', 1440, 900, false],
        ['aba nova', 375, 800, true],
      ]) {
        const ctx = await newContext({ token: via === 'login' ? null : tokens.luis, width: w, height: h, mobile })
        const page = via === 'login' ? await uiLogin(ctx, 'luis@nevo.test') : await openPage(ctx, '/')
        await waitFor(async () => pathOf(page) === '/' && (await page.locator('.app-shell-root').count()) > 0, 12000)
        await sleep(600)
        const { frames, urls } = await page.evaluate(() => ({ frames: window.__frames, urls: window.__urls }))
        // Do primeiro quadro desenhado em diante (no login, a própria tela de
        // login carregando é de qualquer rota e não entra na conta). Na aba
        // nova, o primeiro quadro do app já tem de ser desenhado (o esqueleto).
        const first = frames.indexOf(1)
        const blank = first < 0 ? frames.length : frames.slice(first).filter((f) => f === 0).length
        const startsDrawn = via === 'login' || frames[0] === 1
        check('blank', urls.some((u) => u.startsWith('/modos')), `primeira entrada (${via}, ${w}) passa por /modos para decidir`, urls.join(' '))
        check('blank', blank === 0 && startsDrawn && frames.length > 0, `nenhum quadro em branco até a moldura (${via}, ${w})`, `${blank} em branco de ${frames.length}; primeiro quadro ${frames[0]}`)
        check('blank', !(await page.evaluate(() => window.__sawCards)) && (await modeOf(page)) === 'board', `e segue para o Board sem os cartões (${via}, ${w})`, await modeOf(page))
        await ctx.close()
      }
      // O esqueleto na tela (a API demora): o print do que a pessoa vê enquanto decide.
      const slow = await newContext({ token: tokens.luis })
      await slow.route('**/marketing/me', async (route) => {
        await sleep(2000)
        await route.continue()
      })
      const sp = await openPage(slow, '/')
      const sk = await waitFor(async () => (await sp.locator('[data-testid="mode-frame-skeleton"]').count()) > 0, 4000)
      check('blank', !!sk, 'com a ala demorando, o esqueleto da moldura fica na tela (não a tela vazia)')
      await shot(sp, 'esqueleto-1440-light')
      await slow.close()
      await cleanPrefs()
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
          const lit = await page.locator('[data-testid="mode-segments"] [aria-pressed="true"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-mode-seg')))
          check('ac7', lit.join() === 'marketing', 'no seletor do topo, o segmento aceso é o do Marketing (só ele)', lit.join(','))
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
      // Quem só tem a empresa também tem o Tudo (v1.1, M15): Variáveis, QR,
      // Encurtador, OCR e Biblioteca voltam ao menu dele (os devs abrem
      // Variáveis todo dia). Sem ala nem financeiro, sem Marketing e Financeiro.
      const TODAY_ONLY_COMPANY = [
        ['Trabalho', ['Dashboard', 'Board', 'Tarefas', 'Roadmap']],
        ['Pessoal', ['Meu tempo', 'Notas', 'Agendamentos', 'Minhas notas fiscais']],
        ['Empresa', ['Drive', 'Variáveis']],
        ['Ferramentas', ['QR Codes', 'Encurtador', 'OCR Digital', 'Biblioteca']],
      ]
      const lc = await newContext({ token: tokens.luis })
      const lp = await openPage(lc, '/time?modo=all')
      await waitFor(async () => (await lp.locator('.app-shell-root [data-section="Ferramentas"]').count()) > 0, 12000)
      for (const name of ['Empresa', 'Ferramentas']) {
        const btn = lp.locator(`[data-section="${name}"] .nav-eyebrow`)
        if ((await btn.getAttribute('aria-expanded')) === 'false') await btn.click()
      }
      const luisGot =
        (await waitFor(async () => {
          const s = await sections(lp)
          return JSON.stringify(s) === JSON.stringify(TODAY_ONLY_COMPANY) ? s : null
        }, 10000)) ?? (await sections(lp))
      check('ac9', (await modeOf(lp)) === 'all' && JSON.stringify(luisGot) === JSON.stringify(TODAY_ONLY_COMPANY), 'só com a empresa, o Tudo é o menu de hoje (com Variáveis, QR, Encurtador, OCR e Biblioteca)', JSON.stringify(luisGot))
      await lp.locator('[data-testid="app-launcher"]').click()
      const tools = await lp.locator('[data-launcher-tool]').evaluateAll((els) => els.map((e) => e.getAttribute('data-launcher-tool')))
      check('ac9', ['variables', 'qr', 'short-links', 'ocr', 'library', 'drive'].every((t) => tools.includes(t)), 'e o lançador continua com todas', tools.join(','))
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
      const kbds = await page.locator('.cmd-item .cmd-kbd').allInnerTexts()
      check('ac10', ['Alt+1', 'Alt+2', 'Alt+0'].every((k) => kbds.includes(k)), 'cada comando de modo mostra o atalho (Alt+1, Alt+2, Alt+0)', kbds.join(' '))
      await shot(page, 'ctrlk-modos-1440-light')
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
      check('ac11', !!shown && cards.join() === 'board,all', 'API fora do ar: a escolha mostra Board e Tudo (pelo token)', `${cards.join()} em ${took} ms`)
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
        // Livro único (spec central/14): o Financeiro da ala é Lançamentos com a origem Marketing.
        await waitPath(page, /^\/financeiro\/lancamentos/)
        await sleep(1500)
        check('freela', pathOf(page).startsWith('/financeiro/lancamentos') && new URL(page.url()).searchParams.get('origem') === 'marketing' && (await page.locator('.mo-shell').count()) === 1, `o Financeiro da ala abre em Lançamentos com a origem Marketing e fica (a moldura não devolve para /marketing) (${w})`, page.url())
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

    // ── welcome ──────────────────────────────────────────────────────────────
    if (want('welcome')) {
      await cleanPrefs()
      const seenOf = async (who) => (await db.query(`SELECT data FROM "UserPreference" WHERE "userId"=$1`, [ids[who]])).rows[0]?.data?.modes?.seen ?? []
      const ctx = await newContext({ token: tokens.nicolas, financeMe: FINANCE_ME })
      const page = await openPage(ctx, '/?modo=board')
      const strip = page.locator('[data-testid="mode-welcome"]')
      await waitFor(async () => (await strip.count()) > 0, 12000)
      check('welcome', (await strip.getAttribute('data-mode')) === 'board', 'primeira vez no Board: a faixa de boas-vindas aparece', await strip.getAttribute('data-mode'))
      const title = await strip.locator('h2').innerText()
      check('welcome', title === 'Você está no modo Board', 'com o título do modo', title)
      const text = await strip.innerText()
      check('welcome', !text.includes('—') && /modo Tudo \(Alt\+0\)/.test(text), 'duas linhas do que o modo tem, com o atalho do Tudo, sem travessão', text.replace(/\s+/g, ' '))
      const ends = await page.evaluate(() => {
        const s = document.querySelector('[data-testid="mode-welcome"]').getBoundingClientRect()
        const a = document.querySelector('[data-testid="mode-welcome"] .mw__actions').getBoundingClientRect()
        return Math.round(s.right - a.right)
      })
      check('welcome', ends <= 32, 'os botões ficam na ponta direita da faixa', `${ends}px até a borda`)
      // Faixa no topo do conteúdo: dentro do `main`, antes da tela, sem cobrir o menu.
      const where = await page.evaluate(() => {
        const s = document.querySelector('[data-testid="mode-welcome"]')
        const main = s?.closest('main')
        return { inMain: !!main && main.firstElementChild === s, role: s?.getAttribute('role'), modal: !!document.querySelector('[aria-modal="true"]') }
      })
      check('welcome', where.inMain && !where.modal, 'é uma faixa no topo do conteúdo, não um modal', JSON.stringify(where))
      await shot(page, 'boas-vindas-board-1440-light')
      // "Fixar ferramentas no menu": abre o lançador e a faixa some.
      const saved = page.waitForResponse((r) => r.url().endsWith('/user/preferences') && r.request().method() === 'PATCH')
      await strip.locator('[data-action="welcome-pin"]').click()
      await page.locator('[data-testid="launcher"]').waitFor({ timeout: 5000 })
      check('welcome', (await page.locator('[data-testid="launcher"]').count()) === 1, '"Fixar ferramentas no menu" abre o lançador')
      check('welcome', (await strip.count()) === 0, 'e a faixa some na hora')
      await saved
      check('welcome', (await seenOf('nicolas')).includes('board'), 'a conta guarda que o Board foi visto', JSON.stringify(await seenOf('nicolas')))
      await page.keyboard.press('Escape')
      await page.reload({ waitUntil: 'domcontentloaded' })
      await waitFor(async () => (await page.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0, 12000)
      await sleep(1500)
      check('welcome', (await strip.count()) === 0, 'recarregando, não volta')
      // Outro modo (1 clique no segmento do topo): outra faixa, com o texto dele.
      await page.locator('[data-mode-seg="marketing"]').click()
      await waitFor(async () => (await strip.count()) > 0 && (await strip.getAttribute('data-mode')) === 'marketing', 12000)
      const mkTitle = await strip.locator('h2').innerText()
      check('welcome', mkTitle === 'Você está no Nevo Marketing', 'no Marketing, as boas-vindas do Marketing', mkTitle)
      await shot(page, 'boas-vindas-marketing-1440-light')
      const saved2 = page.waitForResponse((r) => r.url().endsWith('/user/preferences') && r.request().method() === 'PATCH')
      await strip.locator('[data-action="welcome-ok"]').click()
      await saved2
      check('welcome', (await strip.count()) === 0, '"Entendi" fecha')
      const both = await waitFor(async () => {
        const s = await seenOf('nicolas')
        return s.includes('board') && s.includes('marketing') ? s : null
      }, 6000)
      check('welcome', !!both, 'e a conta soma o Marketing ao Board', JSON.stringify(await seenOf('nicolas')))
      // Outro navegador: nada no Board nem no Marketing; no Financeiro, sim (nunca visto).
      const other = await newContext({ token: tokens.nicolas, financeMe: FINANCE_ME })
      const op = await openPage(other, '/?modo=board')
      await waitFor(async () => (await op.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0, 12000)
      await sleep(1500)
      check('welcome', (await op.locator('[data-testid="mode-welcome"]').count()) === 0, 'em outro navegador o Board já visto não mostra a faixa')
      await op.goto(WEB + '/financeiro', { waitUntil: 'domcontentloaded' })
      const fin = op.locator('[data-testid="mode-welcome"]')
      await waitFor(async () => (await fin.count()) > 0, 12000)
      const finText = (await fin.innerText()).replace(/\s+/g, ' ')
      check('welcome', (await fin.getAttribute('data-mode')) === 'finance' && /conferir e pagar/.test(finText), 'no Financeiro, o texto de quem confere as notas', finText)
      await shot(op, 'boas-vindas-financeiro-1440-light')
      await other.close()
      await ctx.close()
      // Celular: "Fixar ferramentas no menu" abre a folha já em "Todas as ferramentas".
      await cleanPrefs()
      const m = await newContext({ token: tokens.nicolas, width: 375, height: 800, mobile: true, financeMe: FINANCE_ME })
      const mp = await openPage(m, '/?modo=board')
      const ms = mp.locator('[data-testid="mode-welcome"]')
      await waitFor(async () => (await ms.count()) > 0, 12000)
      const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      check('welcome', overflow <= 0, 'no celular a faixa cabe em 375 (sem rolagem lateral)', overflow)
      const btns = await ms.locator('button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)))
      check('welcome', btns.every((h) => h >= 44), 'botões com alvo de 44 px no celular', btns.join(','))
      const mText = (await ms.innerText()).replace(/\s+/g, ' ')
      check('welcome', !/Alt\+|⌥/.test(mText), 'no celular o texto não cita atalho de teclado', mText)
      await shot(mp, 'boas-vindas-board-375-light')
      await ms.locator('[data-action="welcome-pin"]').click()
      await mp.locator('.more-sheet [data-testid="launcher"]').waitFor({ timeout: 5000 })
      check('welcome', (await mp.locator('.more-sheet [data-testid="launcher"]').count()) === 1, 'no celular, abre a folha já em "Todas as ferramentas"')
      await m.close()
      await cleanPrefs()
    }

    // ── keys ─────────────────────────────────────────────────────────────────
    if (want('keys')) {
      const ctx = await newContext({ token: tokens.leticia, financeMe: NO_FINANCE })
      const page = await openPage(ctx, '/time?modo=board')
      await waitFor(async () => (await page.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0, 12000)
      await sleep(400)
      await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : null))
      await page.keyboard.press('Alt+2')
      await waitPath(page, /^\/marketing/)
      check('keys', (await modeOf(page)) === 'marketing' && pathOf(page).startsWith('/marketing'), 'Alt+2 leva ao Marketing', `${pathOf(page)} ${await modeOf(page)}`)
      await page.keyboard.press('Alt+0')
      await waitFor(async () => (await modeOf(page)) === 'all')
      await waitPath(page, /^\/$/)
      check('keys', (await modeOf(page)) === 'all' && pathOf(page) === '/', 'Alt+0 vai para o Tudo (sai da ala para a casa)', `${pathOf(page)} ${await modeOf(page)}`)
      await page.keyboard.press('Alt+3')
      await sleep(500)
      check('keys', (await modeOf(page)) === 'all', 'Alt+3 não faz nada para quem não tem o Financeiro', await modeOf(page))
      await page.keyboard.press('Alt+1')
      await waitFor(async () => (await modeOf(page)) === 'board')
      check('keys', (await modeOf(page)) === 'board', 'Alt+1 volta ao Board', await modeOf(page))
      // Com o foco num campo de texto, o atalho não age (o Alt+número pode ser um caractere).
      await page.evaluate(() => {
        const input = document.createElement('input')
        input.type = 'text'
        input.id = '__e2e-input'
        input.style.cssText = 'position:fixed;top:4px;left:4px;z-index:99999'
        document.body.appendChild(input)
        input.focus()
      })
      await page.keyboard.press('Alt+0')
      await sleep(500)
      check('keys', (await modeOf(page)) === 'board', 'com o foco num campo de texto, Alt+0 não troca o modo', await modeOf(page))
      await page.evaluate(() => document.getElementById('__e2e-input')?.remove())
      // O seletor mostra o atalho de cada modo.
      await page.locator('[data-testid="mode-switcher"]').click()
      await page.locator('[data-testid="mode-menu"]').waitFor()
      const hints = await page.locator('[data-testid="mode-menu"] [data-hotkey]').evaluateAll((els) =>
        els.map((e) => `${e.getAttribute('data-hotkey')}=${e.textContent.trim()}`),
      )
      check('keys', hints.join(',') === 'board=Alt+1,marketing=Alt+2,all=Alt+0', 'o seletor mostra o atalho de cada modo', hints.join(','))
      await shot(page, 'seletor-atalhos-1440-light')
      await page.keyboard.press('Escape')
      check('keys', page.errors.length === 0, 'nenhum erro de página', page.errors.join(' | '))
      await ctx.close()
    }

    // ── stale ────────────────────────────────────────────────────────────────
    if (want('stale')) {
      const watch403 = (page) => {
        page.companyStatus = []
        page.on('response', (r) => {
          if (/\/company$/.test(new URL(r.url()).pathname) && r.request().method() === 'GET') page.companyStatus.push(r.status())
        })
      }
      // Sem empresa, com a empresa de outra conta no navegador.
      for (const via of ['aba', 'login']) {
        const ctx = await newContext({ token: via === 'aba' ? tokens.freela : null, company: seed.companies.pet, financeMe: { ...NO_FINANCE, noteCompanies: [] } })
        let page
        if (via === 'aba') {
          page = await ctx.newPage()
          page.errors = []
          page.on('pageerror', (e) => page.errors.push(e.message))
          watch403(page)
          await page.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
        } else {
          page = await ctx.newPage()
          page.errors = []
          watch403(page)
          await page.goto(WEB + '/login', { waitUntil: 'domcontentloaded' })
          await page.locator('input[type="email"], input[autocomplete="email"], input[name="email"]').first().fill('freela@nevo.test')
          await page.locator('input[type="password"]').first().fill('nevo1234')
          await page.locator('button[type="submit"]').click()
        }
        await waitFor(async () => (await page.locator('.mo-shell').count()) > 0, 12000)
        await sleep(1000)
        check('stale', (await page.locator('.mo-shell').count()) === 1 && (await page.locator('.app-shell-root').count()) === 0, `sem empresa e com activeCompany velho (${via}): a moldura da ala, não a completa`)
        check('stale', !page.companyStatus.includes(403) && page.companyStatus.includes(200), `GET /company sem 403 (${via})`, page.companyStatus.join(','))
        const active = await page.evaluate(() => localStorage.getItem('activeCompany'))
        check('stale', active === null, `a empresa que não é da pessoa é esquecida (${via})`, active)
        await ctx.close()
      }
      // Com empresa, mas a ativa no navegador é de outra (Luis não está na PetJourney).
      const ctx = await newContext({ token: tokens.luis, company: seed.companies.pet })
      const page = await ctx.newPage()
      page.errors = []
      page.on('pageerror', (e) => page.errors.push(e.message))
      watch403(page)
      await page.goto(WEB + '/?modo=board', { waitUntil: 'domcontentloaded' })
      await waitFor(async () => (await page.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0, 12000)
      const luisCompanies = (await db.query(`SELECT "companyId" FROM "UserCompany" WHERE "userId"=$1`, [ids.luis])).rows.map((r) => r.companyId)
      const active = await waitFor(async () => {
        const a = await page.evaluate(() => localStorage.getItem('activeCompany'))
        return luisCompanies.includes(a) ? a : null
      }, 8000)
      check('stale', !!active, 'com empresa e a ativa de outra: a ativa vira uma das dele', active)
      check('stale', page.companyStatus.at(-1) === 200, 'a lista se recupera (o 403 da empresa velha não fica)', page.companyStatus.join(','))
      const name = await waitFor(async () => (await page.locator('.switch-btn').first().innerText()).trim(), 6000)
      check('stale', !!name && !/PetJourney/.test(name), 'o seletor de empresa mostra a empresa dele', name)
      await ctx.close()
    }

    // ── bell ─────────────────────────────────────────────────────────────────
    if (want('bell')) {
      const nid = `e2e-fin-${Date.now()}`
      await db.query(
        `INSERT INTO "Notification" (id, "userId", "companyId", type, title, body, link, read, "createdAt") VALUES ($1,$2,$3,'FINANCE_INVOICE_SUBMITTED',$4,$5,'/financeiro/notas',false, now())`,
        [nid, ids.nicolas, seed.companies.sentia, 'Nota fiscal nova (e2e)', 'Aviso do financeiro de outra empresa'],
      )
      try {
        const ctx = await newContext({ token: tokens.nicolas, financeMe: FINANCE_ME, company: seed.companies.pet })
        const page = await openPage(ctx, '/?modo=board')
        await waitFor(async () => (await page.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0, 12000)
        await page.locator('.inbox-trigger').click()
        const item = page.locator('.inbox-item-main', { hasText: 'Nota fiscal nova (e2e)' })
        await waitFor(async () => (await item.count()) > 0, 8000)
        check('bell', (await item.count()) === 1, 'o aviso do Financeiro de outra empresa aparece no sino')
        await item.click()
        await waitPath(page, /^\/financeiro\/notas/)
        await sleep(600)
        const active = await page.evaluate(() => localStorage.getItem('activeCompany'))
        check('bell', pathOf(page).startsWith('/financeiro/notas'), 'abrir o aviso navega para o link', pathOf(page))
        check('bell', active === seed.companies.pet, 'e não troca a empresa ativa do topo (como os da ala)', active)
        await ctx.close()
      } finally {
        await db.query(`DELETE FROM "Notification" WHERE id=$1`, [nid])
      }
    }

    // ── x (spec central/09: otimista, Desfazer, pré-carregamento, Esc) ───────
    if (want('x')) {
      await cleanPrefs()
      await api(tokens.nicolas, 'PATCH', '/user/preferences', { modes: { pins: { board: ['drive', 'qr'] }, seen: ['board', 'marketing', 'finance', 'all'] } })
      const pinsOf = async (p) => (await sections(p)).find((s) => s[0] === 'Fixados')?.[1] ?? []
      const ctx = await newContext({ token: tokens.nicolas })
      // A API demora 1,5 s para gravar: a tela tem de mudar antes da resposta.
      let failNext = false
      await ctx.route('**/user/preferences', async (route) => {
        if (route.request().method() !== 'PATCH') return route.continue()
        if (failNext) {
          failNext = false
          await sleep(800)
          return route.fulfill({ status: 500, contentType: 'application/json', body: '{"statusCode":500,"message":"falhou"}' })
        }
        await sleep(1500)
        return route.continue()
      })
      const page = await openPage(ctx, '/time?modo=board')
      const requested = []
      page.on('request', (r) => requested.push(r.url()))
      await waitFor(async () => (await pinsOf(page)).join(',') === 'Drive,QR Codes', 12000)
      // Desfixar pelo alfinete do menu: sai na hora, com Desfazer no aviso (X3, X2).
      await page.locator('[data-section="Fixados"] [data-tool="qr"]').hover()
      const t0 = Date.now()
      await page.locator('[data-section="Fixados"] [data-tool="qr"] .nav-unpin').click()
      const gone = await waitFor(async () => (await pinsOf(page)).join(',') === 'Drive', 1000, 20)
      const took = Date.now() - t0
      check('x', !!gone && took < 600, 'desfixar tira do menu na hora, antes de a API responder (1,5 s)', `${took} ms`)
      const toast = page.locator('[data-sonner-toast]', { hasText: 'QR Codes saiu do menu do modo Board.' })
      await waitFor(async () => (await toast.count()) > 0, 3000)
      check('x', (await toast.count()) === 1 && (await toast.locator('[data-button]', { hasText: 'Desfazer' }).count()) === 1, 'o aviso diz o que aconteceu e oferece Desfazer (sem pergunta antes)')
      await shot(page, 'desfazer-1440-light')
      await toast.locator('[data-button]', { hasText: 'Desfazer' }).click()
      await waitFor(async () => (await pinsOf(page)).join(',') === 'Drive,QR Codes', 3000, 20)
      check('x', (await pinsOf(page)).join(',') === 'Drive,QR Codes', 'Desfazer devolve o QR Codes no mesmo lugar (depois do Drive)', (await pinsOf(page)).join(','))
      const row = await waitFor(async () => {
        const d = (await db.query(`SELECT data FROM "UserPreference" WHERE "userId"=$1`, [ids.nicolas])).rows[0]?.data
        return JSON.stringify(d?.modes?.pins?.board) === '["drive","qr"]' ? d : null
      }, 8000)
      check('x', !!row, 'e a conta termina com Drive e QR Codes, nessa ordem', JSON.stringify(row?.modes?.pins?.board))
      // A API recusando: o menu volta sozinho e o aviso diz o que fazer (X2).
      await page.locator('[data-testid="app-launcher"]').click()
      await page.locator('[data-testid="launcher"]').waitFor()
      failNext = true
      await page.locator('[data-launcher-tool="ocr"] [data-action="pin"]').click()
      const flashed = await waitFor(async () => (await pinsOf(page)).includes('OCR Digital'), 1500, 20)
      const reverted = await waitFor(async () => !(await pinsOf(page)).includes('OCR Digital'), 4000, 50)
      const err = page.locator('[data-sonner-toast]', { hasText: 'Não deu para fixar agora. Tente de novo.' })
      await waitFor(async () => (await err.count()) > 0, 3000)
      check('x', !!flashed && !!reverted && (await err.count()) >= 1, 'fixar com a API recusando: aparece na hora, volta sozinho e avisa', `apareceu=${!!flashed} voltou=${!!reverted}`)
      await page.keyboard.press('Escape')
      // Pré-carregamento (X4): parar o mouse num item do menu baixa a tela antes do clique.
      const before = requested.length
      await page.locator('.app-shell-root .nav-item[data-tool="booking"]').hover()
      await sleep(600)
      const pre = requested.slice(before).filter((u) => /BookingView/.test(u))
      check('x', pre.length > 0, 'parar o mouse em "Agendamentos" no menu já baixa a tela (antes do clique)', pre[0] ?? 'nada')
      await page.locator('[data-testid="app-launcher"]').click()
      await page.locator('[data-testid="launcher"]').waitFor()
      const before2 = requested.length
      await page.locator('[data-launcher-tool="library"] .launcher__tool').hover()
      await sleep(600)
      const pre2 = requested.slice(before2).filter((u) => /ResourceLibraryView/.test(u))
      check('x', pre2.length > 0, 'e no lançador, parar em "Biblioteca" também', pre2[0] ?? 'nada')
      await page.keyboard.press('Escape')
      // Esc na escolha aberta pelo "Escolher modo…" volta para onde estava (X8).
      await page.locator('[data-testid="mode-switcher"]').click()
      await page.locator('[data-action="choose-mode"]').click()
      await waitPath(page, /^\/modos\?trocar=1/)
      await cardsShown(page)
      await page.keyboard.press('Escape')
      await waitPath(page, /^\/time/)
      check('x', pathOf(page).startsWith('/time'), 'Esc na escolha ("Escolher modo…") volta para a tela de antes', pathOf(page))
      check('x', page.errors.length === 0, 'nenhum erro de página', page.errors.join(' | '))
      await ctx.close()
      await cleanPrefs()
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

    // ── seg ──────────────────────────────────────────────────────────────────
    // Seletor do topo segmentado (direção escolhida pelo dono em 10/12).
    if (want('seg')) {
      const ctx = await newContext({ token: tokens.leticia, financeMe: NO_FINANCE })
      const page = await openPage(ctx, '/time?modo=board')
      await waitFor(async () => (await page.locator('.app-shell-root [data-section="Trabalho"]').count()) > 0, 12000)
      const group = page.locator('[data-testid="mode-segments"]')
      // O segmento do Marketing chega quando o /marketing/me responde (contexto
      // novo, sem a cópia local do acesso): espera os três antes de conferir.
      await waitFor(async () => (await group.locator('[data-mode-seg]').count()) >= 3, 10000)
      const segs = await group
        .locator('[data-mode-seg]')
        .evaluateAll((els) => els.map((e) => [e.getAttribute('data-mode-seg'), e.getAttribute('aria-pressed'), e.getAttribute('aria-keyshortcuts')]))
      check('seg', segs.map((s) => s[0]).join(',') === 'board,marketing,all', 'um segmento por modo que a pessoa tem', JSON.stringify(segs))
      check('seg', segs.filter((s) => s[1] === 'true').map((s) => s[0]).join() === 'board', 'o do modo atual aceso (aria-pressed), só ele', JSON.stringify(segs))
      check('seg', segs.every((s) => /^Alt\+\d$/.test(s[2] ?? '')), 'cada segmento anuncia o atalho (aria-keyshortcuts)', JSON.stringify(segs))
      const labels = await group
        .locator('.mode-seg__label')
        .evaluateAll((els) => els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => e.textContent.trim()))
      check('seg', labels.join(',') === 'Board,Marketing,Tudo', 'em 1440, ícone e nome em cada segmento', labels.join(','))
      const box = await group.boundingBox()
      check('seg', !!box && box.height <= 36, 'o segmentado cabe no topo de 56 px', JSON.stringify(box))
      await shot(page, 'seletor-segmentado-1440-light')
      // Teclado: um ponto de Tab (o do modo atual); setas andam sem trocar; Enter troca.
      await page.locator('[data-mode-seg="board"]').focus()
      await page.keyboard.press('ArrowRight')
      const moved = await page.evaluate(() => document.activeElement?.getAttribute('data-mode-seg'))
      check('seg', moved === 'marketing' && (await modeOf(page)) === 'board', 'seta para a direita leva o foco ao Marketing sem trocar o modo', `${moved} ${await modeOf(page)}`)
      const tabbable = await group.locator('[data-mode-seg][tabindex="0"]').count()
      check('seg', tabbable === 1, 'um só segmento no Tab (as setas andam entre eles)', tabbable)
      await page.keyboard.press('Enter')
      await waitPath(page, /^\/marketing/)
      check('seg', (await modeOf(page)) === 'marketing' && pathOf(page).startsWith('/marketing'), 'Enter no segmento troca para o Marketing (vai para a ala)', `${pathOf(page)} ${await modeOf(page)}`)
      // Trocar é 1 clique: Tudo.
      await page.locator('[data-mode-seg="all"]').click()
      await waitPath(page, /^\/$/)
      check('seg', (await modeOf(page)) === 'all' && pathOf(page) === '/', '1 clique no segmento do Tudo troca o modo (sai da ala para a casa)', `${pathOf(page)} ${await modeOf(page)}`)
      // O chevron no fim abre o menu de sempre (nova aba, atalhos, escolher).
      await page.locator('[data-testid="mode-switcher"]').click()
      await page.locator('[data-testid="mode-menu"]').waitFor()
      const newTabs = await page.locator('[data-testid="mode-menu"] [data-newtab]').count()
      check('seg', newTabs === 3, 'o chevron abre o menu com "Abrir em nova aba" de cada modo', newTabs)
      await page.keyboard.press('Escape')
      const back = await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))
      check('seg', back === 'mode-switcher', 'Esc fecha o menu e devolve o foco ao chevron', back)
      // Janela menor que 1180 px: só os ícones, com o nome no title e no aria-label.
      await page.setViewportSize({ width: 1100, height: 800 })
      await sleep(300)
      const narrow = await group.locator('[data-mode-seg]').evaluateAll((els) =>
        els.map((e) => ({
          label: Math.round(e.querySelector('.mode-seg__label')?.getBoundingClientRect().width ?? 0),
          aria: e.getAttribute('aria-label'),
          title: e.getAttribute('title'),
        })),
      )
      check('seg', narrow.every((s) => s.label === 0 && s.aria && s.title?.startsWith(s.aria)), 'em 1100 px os segmentos ficam só com o ícone (nome no title e no aria-label)', JSON.stringify(narrow))
      await shot(page, 'seletor-segmentado-1100-light')
      check('seg', page.errors.length === 0, 'nenhum erro de página', page.errors.join(' | '))
      await ctx.close()
      // Focus: o segmentado ocupa a coluna de contexto e divide por igual.
      const fctx = await newContext({ token: tokens.leticia, financeMe: NO_FINANCE, shell: 'focus' })
      const fp = await openPage(fctx, '/time?modo=board')
      await waitFor(async () => (await fp.locator('.context-header [data-testid="mode-segments"]').count()) > 0, 12000)
      const col = await fp.evaluate(() => {
        const head = document.querySelector('.context-header').getBoundingClientRect()
        const sw = document.querySelector('.context-header .mode-switcher').getBoundingClientRect()
        const widths = [...document.querySelectorAll('.context-header [data-mode-seg]')].map((e) => Math.round(e.getBoundingClientRect().width))
        return { gap: Math.round(head.width - sw.width), widths }
      })
      check('seg', col.gap <= 26 && Math.max(...col.widths) - Math.min(...col.widths) <= 1, 'no Focus o segmentado ocupa a coluna, segmentos da mesma largura', JSON.stringify(col))
      await shot(fp, 'seletor-segmentado-focus-1440-light')
      await fctx.close()
    }

    // ── fit ──────────────────────────────────────────────────────────────────
    // Escolha na entrada (direção B, 10/12): cartões com o dia; no celular, lista compacta.
    if (want('fit')) {
      await cleanPrefs()
      const ctx = await newContext({ token: tokens.nicolas, financeMe: FINANCE_ME })
      const page = await openPage(ctx, '/')
      await cardsShown(page)
      const fin = await waitFor(async () => {
        const lines = await page.locator('[data-ctx="finance"] .ms__line').allInnerTexts()
        return lines.length ? lines.map((l) => l.trim()) : null
      })
      check('fit', (fin ?? []).join(' | ') === '2 notas para conferir | Nenhuma conta atrasada', 'Financeiro: as linhas vêm do /finance/me (2 notas; zero atrasada vira frase)', (fin ?? []).join(' | '))
      const heights = await page.locator('[data-mode-card]').evaluateAll((els) => [...new Set(els.map((e) => Math.round(e.getBoundingClientRect().height)))])
      check('fit', heights.length === 1, 'os quatro cartões lado a lado, da mesma altura', heights.join(','))
      const ring = await page.evaluate(() => {
        const el = document.activeElement
        return { card: el?.getAttribute('data-mode-card'), ring: el ? getComputedStyle(el, '::after').opacity : null }
      })
      check('fit', !!ring.card && ring.ring === '1', 'o cartão escolhido tem a borda e o anel na cor do modo', JSON.stringify(ring))
      const sw = page.locator('[data-testid="mode-remember"]')
      check('fit', (await sw.getAttribute('role')) === 'switch' && (await sw.getAttribute('type')) === 'checkbox', '"Sempre entrar em" é um interruptor (checkbox com role=switch)')
      const tick = await sw.evaluate((el) => getComputedStyle(el, '::before').borderRightWidth)
      check('fit', tick === '0px', 'o "v" do checkbox não vaza para o interruptor', tick)
      await shot(page, 'escolha-cartoes-1440-light')
      await ctx.close()
      for (const theme of ['light', 'dark']) {
        const m = await newContext({ token: tokens.nicolas, width: 390, height: 664, mobile: true, theme, financeMe: FINANCE_ME })
        const mp = await openPage(m, '/')
        await cardsShown(mp)
        await waitFor(async () => (await mp.locator('[data-ctx="board"]').innerText()).trim() !== '', 5000)
        const r = await mp.evaluate(() => {
          const rem = document.querySelector('.ms__remember').getBoundingClientRect()
          const cards = [...document.querySelectorAll('[data-mode-card]')].map((e) => e.getBoundingClientRect())
          return {
            cards: cards.length,
            minH: Math.round(Math.min(...cards.map((c) => c.height))),
            remBottom: Math.round(rem.bottom),
            vh: window.innerHeight,
            scroll: document.documentElement.scrollHeight - window.innerHeight,
            side: document.documentElement.scrollWidth - window.innerWidth,
          }
        })
        check('fit', r.cards === 4 && r.remBottom <= r.vh && r.scroll <= 0 && r.side <= 0, `390 x 664 (${theme}): os 4 modos e o "Sempre entrar em" cabem sem rolar`, JSON.stringify(r))
        check('fit', r.minH >= 44, `cartões com alvo de toque de 44 px ou mais (${theme})`, r.minH)
        const oneLine = await mp
          .locator('[data-ctx="finance"]')
          .evaluate((el) => Math.round(el.getBoundingClientRect().height) <= Math.ceil(parseFloat(getComputedStyle(el).lineHeight)) + 1)
        check('fit', oneLine, `no celular o que espera em cada modo é uma linha só (${theme})`)
        await mp.locator('[data-testid="mode-remember"]').check()
        check('fit', await mp.locator('[data-testid="mode-remember"]').isChecked(), `o interruptor liga pelo toque (${theme})`)
        await shot(mp, `escolha-390x664-${theme}`)
        await m.close()
      }
      await cleanPrefs()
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
      const fresh = [
        'features/modes/ModeSelectView.vue',
        'core/components/shells/shared/ModeSwitcher.vue',
        'core/components/shells/shared/AppLauncher.vue',
        'core/components/shells/shared/LauncherPanel.vue',
        'features/modes/mode-context.ts',
        'config/nav-catalog.ts',
        'features/modes/ModeWelcome.vue',
        'features/modes/mode-welcome.ts',
        'features/modes/ModeFrameSkeleton.vue',
        'features/modes/mode-hotkeys.ts',
        'features/modes/ModeHotkeys.ts',
        'features/auth/active-company.ts',
      ]
      const dash = fresh.filter((f) => fs.readFileSync(path.join(SRC, f), 'utf8').includes('—'))
      check('src', dash.length === 0, 'nenhum travessão nos arquivos novos', dash.join(','))
      // A cópia morta do menu saiu (v1.1): nem os arquivos, nem o export.
      const dead = ['core/components/NavigationDrawer.vue', 'core/components/AppBar.vue'].filter((f) => fs.existsSync(path.join(SRC, f)))
      const coreIndex = fs.readFileSync(path.join(SRC, 'core/index.ts'), 'utf8')
      check('src', dead.length === 0 && !/NavigationDrawer|AppBar/.test(coreIndex.replace(/^\s*\/\/.*$/gm, '')), 'NavigationDrawer.vue e AppBar.vue removidos, sem export', dead.join(','))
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
