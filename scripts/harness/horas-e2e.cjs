// Horas por empresa (modo Financeiro) de ponta a ponta: spec docs/specs/2026/q4/q4-3/central/11-horas-por-empresa.md.
//   api       conta conferida por fora: horas por empresa e pessoa no fuso de São Paulo (entrada que
//             atravessa a virada do mês dividida), custo rateado por maior resto (fecha ao centavo),
//             quem vê o quê (Responsável, Leitura, sem papel, horas de empresa sem papel), planilha,
//             "Lançar no financeiro" idempotente (de novo, dois ao mesmo tempo, Desfazer, Leitura 403)
//   tela      Responsável a 1440: números = API, 6 meses empilhados, tabela, custo e o que falta,
//             menu do modo Financeiro, Excel baixado, Lançar com confirmação e Desfazer pela tela
//   leitura   Leitura: horas sim, nenhum R$ na página, sem Lançar
//   papel     sem papel no financeiro: aviso de quem tem acesso, sem item no menu
//   erro      API fora: "Tentar de novo" que volta a funcionar
//   celular   375 px: cartões, sem rolagem lateral, alvos de 44 px
//   prints    claro e escuro, 375 e 1440, em prints/horas/
//
// Uso: PGPORT=55442 API=http://127.0.0.1:3691 WEB=http://localhost:5291 HARNESS_DB=wf_horas node horas-e2e.cjs
//      ONLY=api,tela,... roda partes; PRINTS=0 pula os prints.
// Escreve só no banco do harness: troca TODAS as entradas de tempo e zera o financeiro no começo.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const pg = require('pg')

const API = process.env.API ?? 'http://127.0.0.1:3691'
const WEB = process.env.WEB ?? 'http://localhost:5291'
const DB = process.env.HARNESS_DB ?? 'wf_horas'
const PGPORT = process.env.PGPORT ?? '55432'
const ONLY = (process.env.ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const want = (part) => !ONLY.length || ONLY.includes(part)
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'horas')
const FILES = path.join(os.tmpdir(), `nevo-horas-e2e-${DB}`)
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(FILES, { recursive: true })

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const C = seed.companies
const U = seed.users

let fails = 0
let oks = 0
const check = (crit, cond, msg, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} [${crit}] ${msg}${extra && !cond ? '  (' + String(extra).slice(0, 500) + ')' : ''}`)
  if (cond) oks++
  else fails++
}
const section = (t) => console.log(`\n== ${t} ==`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, timeout = 8000, step = 150) {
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

// ── Tempo em São Paulo (-03:00, sem horário de verão desde 2019) ──────────────
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = ymd(new Date())
const MONTH = TODAY.slice(0, 7)
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
const PREV = addMonths(MONTH, -1) // mês fechado: a conta de verdade
const daysIn = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}
const lastDay = (ym) => `${ym}-${String(daysIn(ym)).padStart(2, '0')}`
const at = (day, hm) => new Date(`${day}T${hm}:00-03:00`)
const winOf = (ym) => ({ start: at(`${ym}-01`, '00:00').getTime(), end: at(`${addMonths(ym, 1)}-01`, '00:00').getTime() })
const overlap = (e, ym, now) => {
  const w = winOf(ym)
  const end = e.endedAt ? e.endedAt.getTime() : Math.min(now.getTime(), e.startedAt.getTime() + 12 * 3600e3)
  const s = Math.max(e.startedAt.getTime(), w.start)
  const f = Math.min(end, w.end)
  return f > s ? Math.round((f - s) / 1000) : 0
}
const brl = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ')
const norm = (s) => s.replace(/ /g, ' ')
const fmtHours = (sec) => {
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return s > 0 ? '1m' : '-'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h === 0) return `${m}m`
  return m ? `${h.toLocaleString('pt-BR')}h ${m}m` : `${h.toLocaleString('pt-BR')}h`
}
/** Maior resto, empate pela chave menor (a mesma regra da API). */
function allocate(total, weights) {
  const rows = [...weights.entries()].filter(([, w]) => w > 0)
  const sum = rows.reduce((a, [, w]) => a + w, 0)
  const out = new Map()
  if (total <= 0 || sum <= 0) return out
  const shares = rows.map(([key, w]) => {
    const exact = (total * w) / sum
    return { key, floor: Math.floor(exact), rest: exact - Math.floor(exact) }
  })
  let left = total - shares.reduce((a, s) => a + s.floor, 0)
  for (const s of [...shares].sort((a, b) => b.rest - a.rest || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))) {
    if (left <= 0) break
    s.floor++
    left--
  }
  for (const s of shares) out.set(s.key, s.floor)
  return out
}

// ── API ───────────────────────────────────────────────────────────────────────
const tok = {}
const TOKEN_CACHE = path.join(FILES, 'tokens.json')
let cached = {}
try {
  cached = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'))
} catch {
  cached = {}
}
const WHO_IP = { nicolas: 1, leticia: 2, marcel: 3, luis: 4, ana: 5 }
const xff = (who) => ({ 'x-forwarded-for': `10.47.0.${WHO_IP[who] ?? 9}` })
async function login(who) {
  const key = `${API}|${DB}|${who}`
  if (cached[key]) {
    const probe = await fetch(`${API}/user/me`, { headers: { authorization: `Bearer ${cached[key]}`, ...xff(who) } })
    if (probe.ok) return void (tok[who] = cached[key])
  }
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...xff(who) },
    body: JSON.stringify({ email: `${who}@nevo.test`, password: 'nevo1234' }),
  })
  const j = await r.json()
  if (!j.accessToken) throw new Error(`login ${who}: ${JSON.stringify(j)}`)
  tok[who] = j.accessToken
  cached[key] = j.accessToken
  fs.writeFileSync(TOKEN_CACHE, JSON.stringify(cached))
}
const apiBad = []
async function api(who, method, route, body) {
  const r = await fetch(API + route, {
    method,
    headers: { authorization: `Bearer ${tok[who]}`, ...xff(who), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (r.status === 401 || r.status >= 500) apiBad.push(`${r.status} ${method} ${route}`)
  const type = r.headers.get('content-type') ?? ''
  if (type.includes('spreadsheetml')) return { status: r.status, data: Buffer.from(await r.arrayBuffer()), type }
  let data = null
  try {
    data = await r.json()
  } catch {
    data = null
  }
  return { status: r.status, data, type }
}
const hours = async (who, month) => api(who, 'GET', `/finance/hours?month=${month}`)

/** Nomes das abas de um .xlsx (zip; deflate pelo zlib). */
function sheetNames(buffer) {
  const zlib = require('node:zlib')
  let i = 0
  while (i < buffer.length - 30 && buffer.readUInt32LE(i) === 0x04034b50) {
    const method = buffer.readUInt16LE(i + 8)
    const size = buffer.readUInt32LE(i + 18)
    const nameLen = buffer.readUInt16LE(i + 26)
    const extra = buffer.readUInt16LE(i + 28)
    const name = buffer.toString('utf8', i + 30, i + 30 + nameLen)
    const start = i + 30 + nameLen + extra
    const data = buffer.subarray(start, start + size)
    if (name === 'xl/workbook.xml') {
      const xml = (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8')
      return [...xml.matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => m[1])
    }
    i = start + size
  }
  return []
}

const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })

// ── Semeadura: 6 meses de cronômetro, 5 pessoas, 4 empresas ──────────────────
// Rodízio por pessoa (proporção das horas em cada empresa; null = sem empresa).
const PATTERN = {
  marcel: ['pet', 'pet', 'pet', 'pet', 'pet', 'pet', 'pet', 'emmitec', 'emmitec', 'nevo'],
  ana: ['pet', 'pet', 'pet', 'nevo', 'nevo', 'pet', 'nevo', 'pet', null, 'pet'],
  leticia: ['pet', 'sentia', 'pet', 'sentia', 'pet', 'sentia', 'pet', 'pet', 'sentia', 'sentia'],
  luis: ['sentia', 'emmitec', 'sentia', 'emmitec', 'nevo', 'sentia', 'emmitec', 'nevo', 'sentia', 'emmitec'],
  nicolas: ['pet', 'sentia', 'emmitec', 'nevo', null, 'pet', 'pet', 'sentia', 'nevo', 'pet'],
}
const SEEDED = [] // { userId, who, companyKey, companyId, activityId, startedAt, endedAt }
const NOW = new Date()

async function setup() {
  for (const t of ['FinanceFile', 'FinanceEntry', 'FiscalNote', 'FinanceRecurring', 'FinanceBudget', 'FinanceLog', 'FinanceReminder', 'FinanceSettings', 'FinanceMember']) {
    await db.query(`DELETE FROM "${t}"`)
  }
  await db.query(`DELETE FROM "Notification" WHERE type LIKE 'FINANCE_%'`)
  await db.query('DELETE FROM "TimeEntry"')
  const acts = (await db.query(
    'SELECT a.id, a.title, q."companyId" FROM "Activity" a JOIN "Month" m ON m.id = a."monthId" JOIN "Quarter" q ON q.id = m."quarterId" WHERE a."parentId" IS NULL ORDER BY a.title',
  )).rows
  const actsOf = (companyId) => acts.filter((a) => a.companyId === companyId)
  const yesterday = new Date(Date.UTC(...TODAY.split('-').map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)))) - 864e5).toISOString().slice(0, 10)
  const rows = []
  const push = (who, companyKey, startedAt, endedAt, activityIdx) => {
    const companyId = companyKey ? C[companyKey] : null
    const list = companyId ? actsOf(companyId) : []
    const activityId = list.length && activityIdx !== null ? list[activityIdx % list.length].id : null
    const e = { who, userId: U[who], companyKey, companyId, activityId, startedAt, endedAt }
    SEEDED.push(e)
    rows.push(e)
  }
  for (let k = 5; k >= 0; k--) {
    const ym = addMonths(MONTH, -k)
    for (let d = 1; d <= daysIn(ym); d++) {
      const day = `${ym}-${String(d).padStart(2, '0')}`
      if (day > yesterday) break
      const dow = new Date(`${day}T12:00:00Z`).getUTCDay()
      if (dow === 0 || dow === 6) continue
      for (const [pi, who] of Object.keys(PATTERN).entries()) {
        // Um pouco de variação de mês a mês: cada pessoa folga em dias diferentes.
        if ((d + pi * 3 + k) % 11 === 0) continue
        const p = PATTERN[who]
        const slot = (n) => p[(d * 2 + n + k) % p.length]
        push(who, slot(0), at(day, '09:00'), at(day, who === 'nicolas' ? '11:30' : '12:00'), d + pi)
        push(who, slot(1), at(day, '13:30'), at(day, who === 'ana' ? '17:00' : '17:45'), d + pi + 1)
      }
    }
  }
  // Atravessa a meia-noite do último dia do mês fechado: 1 h fica em cada mês.
  push('marcel', 'pet', at(lastDay(PREV), '23:00'), at(`${MONTH}-01`, '01:00'), 0)
  // 21:30 do último dia em São Paulo já é o mês seguinte em UTC: conta no mês fechado.
  push('ana', 'pet', at(lastDay(PREV), '21:30'), at(lastDay(PREV), '22:30'), 1)
  // Cronômetro aberto agora (Luis, Sentia).
  push('luis', 'sentia', new Date(NOW.getTime() - 75 * 60e3), null, 2)

  for (let i = 0; i < rows.length; i += 400) {
    const chunk = rows.slice(i, i + 400)
    const values = []
    const params = []
    chunk.forEach((e, j) => {
      const b = j * 8
      values.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8},false,now())`)
      params.push(
        'te' + crypto.randomUUID().replace(/-/g, '').slice(0, 22),
        e.userId,
        'E2E horas',
        // Texto ISO em UTC: a coluna é timestamp sem fuso (o Prisma lê como UTC); um Date
        // iria pelo fuso da máquina e deslocaria tudo 3 h.
        e.startedAt.toISOString(),
        e.endedAt ? e.endedAt.toISOString() : null,
        e.endedAt ? Math.round((e.endedAt - e.startedAt) / 1000) : null,
        e.companyId,
        e.activityId,
      )
    })
    await db.query(`INSERT INTO "TimeEntry"(id,"userId",description,"startedAt","endedAt","durationSec","companyId","activityId",billable,"updatedAt") VALUES ${values.join(',')}`, params)
  }

  // Papéis pelo fluxo da API (primeiro responsável: Nicolas é ADMIN das quatro).
  const put = async (company, user, body) => {
    const r = await api('nicolas', 'PUT', `/finance/c/${company}/members/${user}`, body)
    if (r.status >= 300) throw new Error(`member ${company}/${user}: ${r.status} ${JSON.stringify(r.data)}`)
  }
  await put(C.pet, U.nicolas, { financeRole: 'MANAGER' })
  await put(C.sentia, U.nicolas, { financeRole: 'MANAGER' })
  await put(C.nevo, U.nicolas, { financeRole: 'MANAGER' })
  // Emmitec fica sem ninguém no financeiro: as horas dos outros lá não aparecem para o Nicolas.
  await put(C.pet, U.leticia, { financeRole: 'VIEWER' })
  await put(C.pet, U.marcel, { sendsInvoice: true, expectedAmountCents: 600000 })
  await put(C.pet, U.ana, { sendsInvoice: true, expectedAmountCents: 380000 })
  await put(C.pet, U.leticia, { sendsInvoice: true })
  await put(C.nevo, U.luis, { sendsInvoice: true, expectedAmountCents: 450000 })
}

/** A conta do mês feita aqui, só com o que foi semeado (sem passar pela API). */
function expected(month, viewer) {
  const roles = viewer === 'nicolas' ? { pet: 'MANAGER', sentia: 'MANAGER', nevo: 'MANAGER' } : { pet: 'VIEWER' }
  const visible = SEEDED.filter((e) => e.who === viewer || (e.companyKey && roles[e.companyKey]))
  const byCompany = {}
  let total = 0
  let open = 0
  for (const e of visible) {
    const s = overlap(e, month, NOW)
    if (!s) continue
    const k = e.companyKey ?? 'none'
    byCompany[k] = (byCompany[k] ?? 0) + s
    total += s
    if (!e.endedAt) open += s
  }
  let cost = null
  if (viewer === 'nicolas') {
    const pools = { marcel: 600000, ana: 380000, luis: 450000 }
    const companies = {}
    const people = {}
    let other = 0
    let none = 0
    for (const [who, pool] of Object.entries(pools)) {
      const w = new Map()
      for (const e of SEEDED.filter((x) => x.who === who)) {
        const s = overlap(e, month, NOW)
        if (s) w.set(e.companyId ?? '__none__', (w.get(e.companyId ?? '__none__') ?? 0) + s)
      }
      const parts = allocate(pool, w)
      people[who] = {}
      for (const [key, cents] of parts) {
        const ck = Object.keys(C).find((k) => C[k] === key)
        if (key === '__none__') none += cents
        else if (roles[ck]) {
          companies[ck] = (companies[ck] ?? 0) + cents
          people[who][ck] = cents
        } else other += cents
      }
    }
    cost = { companies, people, other, none, amount: 1430000 }
  }
  return { byCompany, total, open, cost }
}

// ── Tela ──────────────────────────────────────────────────────────────────────
const VP = {
  d1440: { width: 1440, height: 900, mobile: false },
  m375: { width: 375, height: 812, mobile: true },
}
let browser
async function open(who, route, vpName = 'd1440', theme = 'light', opts = {}) {
  const vp = VP[vpName]
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  await ctx.addInitScript(([t, th, c]) => {
    localStorage.setItem('token', t)
    localStorage.setItem('ui.theme', th)
    if (c) localStorage.setItem('activeCompany', c)
    localStorage.setItem('onboarding.autoShown', '1')
    localStorage.setItem('onboarding.completed', '1')
    localStorage.setItem('ui.idlePermissionPrompt', 'done')
    localStorage.setItem('ui.timerSounds', 'false')
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style')
      st.textContent = '#__vue-devtools-container__,#vue-inspector-container{display:none!important}'
      document.head.appendChild(st)
    })
  }, [tok[who], theme, C.pet])
  const page = await ctx.newPage()
  const bad = []
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (res) => {
    const u = res.url()
    if (u.startsWith(API) && (res.status() === 401 || res.status() >= 500)) bad.push(`${res.status()} ${u.replace(API, '')}`)
  })
  if (opts.before) await opts.before(page)
  const sep = route.includes('?') ? '&' : '?'
  await page.goto(`${WEB}${route}${sep}modo=finance`, { waitUntil: 'networkidle' })
  await page.locator('.fm-page').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(300)
  return { ctx, page, bad, errors }
}
async function sideScroll(page) {
  return page.evaluate(() => {
    const m = document.querySelector('main')
    return { doc: document.documentElement.scrollWidth, w: innerWidth, main: m ? m.scrollWidth - m.clientWidth : 0 }
  })
}
async function shot(page, name, tall = true) {
  if (tall) {
    const vp = page.viewportSize()
    const h = await page.evaluate(() => {
      const m = document.querySelector('main')
      return Math.max(m ? m.scrollHeight + 80 : 0, document.documentElement.scrollHeight)
    })
    const cap = vp.width < 900 ? 4200 : 3200
    await page.setViewportSize({ width: vp.width, height: Math.min(cap, Math.max(vp.height, h)) })
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
    await page.setViewportSize(vp)
  } else {
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
  }
}
const txt = async (loc) => norm(await loc.innerText())
const launched = async (month) =>
  (await db.query(`SELECT id, "companyId", "amountCents", status, "deletedAt", "documentNumber", category, date, "dueDate" FROM "FinanceEntry" WHERE "documentNumber" = $1 ORDER BY "createdAt"`, [`HORAS-${month}`])).rows

// ── Partes ────────────────────────────────────────────────────────────────────
async function partApi() {
  section(`api: conta de ${PREV} conferida por fora`)
  const exp = expected(PREV, 'nicolas')
  const r = (await hours('nicolas', PREV)).data
  check('api', r && r.month === PREV && r.previousMonth === addMonths(PREV, -1), 'mês e mês anterior', JSON.stringify(r?.month))
  check('api', r.totals.seconds === exp.total, `total do mês = soma do semeado (${fmtHours(exp.total)})`, `${r.totals.seconds} / ${exp.total}`)
  for (const [k, sec] of Object.entries(exp.byCompany)) {
    if (k === 'none') {
      check('api', r.noCompany?.seconds === sec, `sem empresa (só as suas) = ${fmtHours(sec)}`, JSON.stringify(r.noCompany))
      continue
    }
    const c = r.companies.find((x) => x.companyId === C[k])
    check('api', c?.seconds === sec, `${k}: ${fmtHours(sec)} no mês`, `${c?.seconds} / ${sec}`)
  }
  const emm = r.companies.find((x) => x.companyId === C.emmitec)
  const myEmm = SEEDED.filter((e) => e.who === 'nicolas' && e.companyKey === 'emmitec').reduce((a, e) => a + overlap(e, PREV, NOW), 0)
  check('api', emm?.scope === 'own' && emm.role === null && emm.seconds === myEmm, 'Emmitec (sem papel): só as horas do próprio Nicolas', JSON.stringify(emm && { scope: emm.scope, s: emm.seconds, myEmm }))
  const marcelRow = r.people.find((p) => p.userId === U.marcel)
  check('api', marcelRow && !marcelRow.byCompany.some((b) => b.companyId === C.emmitec), 'horas do Marcel na Emmitec não aparecem (sem papel lá)', JSON.stringify(marcelRow?.byCompany))
  // Virada do mês: 23:00 do último dia até 01:00 do dia 1 = 1 h em cada mês.
  const cross = SEEDED.find((e) => e.who === 'marcel' && e.endedAt && e.endedAt - e.startedAt === 2 * 3600e3 && e.startedAt.getUTCHours() === 2)
  check('api', overlap(cross, PREV, NOW) === 3600 && overlap(cross, MONTH, NOW) === 3600, 'entrada que atravessa a meia-noite do fim do mês: 1 h em cada mês (conferida também no total)')

  // Custo
  const c = r.cost
  check('api', !!c && c.amountCents === exp.cost.amount, `custo: ${brl(exp.cost.amount)} combinados (Marcel, Ana, Luis)`, c?.amountCents)
  for (const [k, cents] of Object.entries(exp.cost.companies)) {
    const row = c.companies.find((x) => x.companyId === C[k])
    check('api', row?.cents === cents, `custo da ${k} = ${brl(cents)} (rateio por maior resto, conferido por fora)`, `${row?.cents} / ${cents}`)
  }
  check('api', c.otherCompaniesCents === exp.cost.other, `outras empresas (Emmitec, sem nome) = ${brl(exp.cost.other)}`, `${c.otherCompaniesCents} / ${exp.cost.other}`)
  check('api', c.noCompanyCents === exp.cost.none, `sem empresa (horas da Ana sem empresa) = ${brl(exp.cost.none)}`, `${c.noCompanyCents} / ${exp.cost.none}`)
  check('api', c.allocatedCents + c.otherCompaniesCents + c.noCompanyCents + c.noHoursCents === c.amountCents, 'empresas + outras + sem empresa + sem horas = combinado, ao centavo')
  check('api', c.people.every((p) => p.byCompany.reduce((a, b) => a + b.cents, 0) + p.otherCompanies.cents + p.noCompany.cents + p.unallocatedCents === p.amountCents), 'cada pessoa fecha o próprio valor combinado')
  const marcel = c.people.find((p) => p.userId === U.marcel)
  check('api', marcel && !marcel.byCompany.some((b) => b.companyId === C.emmitec) && marcel.otherCompanies.cents > 0, 'parte do Marcel na Emmitec vai para "outras empresas", sem nome')
  const let_ = c.withoutAmount.find((w) => w.userId === U.leticia)
  check('api', let_?.reason === 'NO_AMOUNT', 'Letícia envia nota sem valor combinado: fora da conta, com o motivo', JSON.stringify(let_))
  const me = c.withoutAmount.find((w) => w.userId === U.nicolas)
  check('api', me?.reason === 'NOT_INVOICING' && me.isMe, 'Nicolas (não envia nota) aparece como fora da conta')

  // Mês corrente: cronômetro aberto do Luis
  const cur = (await hours('nicolas', MONTH)).data
  const expCur = expected(MONTH, 'nicolas')
  // A API conta o aberto até o "agora" dela; aqui a conta foi feita no começo do roteiro.
  const slack = Math.ceil((Date.now() - NOW.getTime()) / 1000) + 5
  check('api', cur.totals.openSeconds >= expCur.open && cur.totals.openSeconds - expCur.open <= slack, 'mês corrente: cronômetro aberto conta até agora', `${cur.totals.openSeconds} / ${expCur.open} (+${slack})`)
  check('api', cur.totals.seconds >= expCur.total && cur.totals.seconds - expCur.total <= slack, 'mês corrente: total = semeado (com o aberto)', `${cur.totals.seconds} / ${expCur.total} (+${slack})`)

  section('api: quem vê o quê')
  const lr = await hours('leticia', PREV)
  const expL = expected(PREV, 'leticia')
  check('api', lr.status === 200 && lr.data.cost === null, 'Leitura: 200 e cost null')
  check('api', !JSON.stringify(lr.data).includes('600000') && !JSON.stringify(lr.data).includes('380000'), 'Leitura: nenhum valor combinado na resposta')
  const lpet = lr.data.companies.find((x) => x.companyId === C.pet)
  check('api', lpet?.seconds === expL.byCompany.pet && lpet.role === 'VIEWER', 'Leitura vê todas as horas da PetJourney', `${lpet?.seconds} / ${expL.byCompany.pet}`)
  const lsentia = lr.data.companies.find((x) => x.companyId === C.sentia)
  check('api', lsentia?.scope === 'own' && lsentia.seconds === expL.byCompany.sentia, 'Leitura vê na Sentia só as horas dela', `${lsentia?.seconds} / ${expL.byCompany.sentia}`)
  check('api', !lr.data.people.some((p) => p.userId === U.luis), 'Leitura não vê o Luis (ele não trabalha na PetJourney)')
  const mr = await hours('marcel', PREV)
  check('api', mr.status === 404, 'sem papel no financeiro: 404', mr.status)
  check('api', (await api('nicolas', 'GET', '/finance/hours?month=2026-13')).status === 400, 'mês inválido: 400')

  section('api: planilha')
  const xn = await api('nicolas', 'GET', `/finance/hours/export.xlsx?month=${PREV}`)
  check('api', xn.status === 200 && xn.type.includes('spreadsheetml'), 'Excel do Responsável: 200 xlsx')
  check('api', JSON.stringify(sheetNames(xn.data)) === JSON.stringify(['Empresas', 'Pessoas', 'Tarefas', 'Custo estimado']), 'abas: Empresas, Pessoas, Tarefas e Custo estimado', sheetNames(xn.data))
  const xl = await api('leticia', 'GET', `/finance/hours/export.xlsx?month=${PREV}`)
  check('api', xl.status === 200 && JSON.stringify(sheetNames(xl.data)) === JSON.stringify(['Empresas', 'Pessoas', 'Tarefas']), 'Excel da Leitura: sem a aba de custo', sheetNames(xl.data))
  check('api', (await api('marcel', 'GET', `/finance/hours/export.xlsx?month=${PREV}`)).status === 404, 'Excel sem papel: 404')

  section('api: Lançar no financeiro')
  check('api', (await api('leticia', 'POST', '/finance/hours/launch', { month: PREV, companyIds: [C.pet] })).status === 403, 'Leitura não lança (403)')
  check('api', (await api('nicolas', 'POST', '/finance/hours/launch', { month: PREV, companyIds: [C.emmitec] })).status === 404, 'empresa sem papel: 404')
  const l1 = await api('nicolas', 'POST', '/finance/hours/launch', { month: PREV, companyIds: [C.pet, C.nevo] })
  check('api', l1.status === 200 && l1.data.items.every((i) => i.action === 'created'), 'lança PetJourney e Nevo Studio (criados)', JSON.stringify(l1.data))
  let rows = await launched(PREV)
  const petRow = rows.find((x) => x.companyId === C.pet)
  check('api', rows.length === 2 && petRow.amountCents === exp.cost.companies.pet && petRow.status === 'PLANNED' && petRow.category === 'Pessoas e prestadores' && petRow.date === lastDay(PREV), 'lançamento a pagar com o custo, na categoria e no último dia do mês', JSON.stringify(petRow))
  check('api', petRow.dueDate >= TODAY, 'não nasce vencido (vencimento no futuro)', petRow.dueDate)
  const l2 = await api('nicolas', 'POST', '/finance/hours/launch', { month: PREV, companyIds: [C.pet, C.nevo] })
  check('api', l2.data.items.every((i) => i.action === 'unchanged') && (await launched(PREV)).length === 2, 'lançar de novo não duplica (inalterado)')
  const ent = await api('nicolas', 'GET', `/finance/entries?companyIds=${C.pet}&from=${PREV}-01&to=${lastDay(PREV)}&q=HORAS-${PREV}`)
  check('api', ent.data.items.length === 1 && ent.data.items[0].amountCents === exp.cost.companies.pet, 'aparece em Lançamentos (busca pela marca)')
  const leitorEntries = await api('leticia', 'GET', `/finance/entries?companyIds=${C.pet}&from=${PREV}-01&to=${lastDay(PREV)}&q=HORAS-${PREV}`)
  const leitorRow = leitorEntries.data.items[0]
  check('api', leitorRow && !/Marcel|Ana|600\.000|380\.000/.test(`${leitorRow.description} ${leitorRow.notes}`), 'o texto do lançamento não traz nome nem valor de pessoa (a Leitura vê)', JSON.stringify(leitorRow && { d: leitorRow.description, n: leitorRow.notes }))
  const u1 = await api('nicolas', 'POST', '/finance/hours/launch/undo', { month: PREV, items: l1.data.items.map((i) => ({ entryId: i.entryId, previous: i.previous })) })
  rows = await launched(PREV)
  check('api', u1.status === 200 && u1.data.done === 2 && rows.length === 0, 'Desfazer tira os dois lançamentos', JSON.stringify(u1.data))
  const [p1, p2] = await Promise.all([
    api('nicolas', 'POST', '/finance/hours/launch', { month: PREV, companyIds: [C.pet] }),
    api('nicolas', 'POST', '/finance/hours/launch', { month: PREV, companyIds: [C.pet] }),
  ])
  rows = await launched(PREV)
  check('api', rows.length === 1 && [p1.data.items[0].action, p2.data.items[0].action].sort().join() === 'created,unchanged', 'dois cliques ao mesmo tempo: um lançamento só', JSON.stringify([p1.data, p2.data]))
  // Volta ao começo para a tela lançar de verdade.
  await db.query(`DELETE FROM "FinanceEntry" WHERE "documentNumber" = $1`, [`HORAS-${PREV}`])
}

async function partTela() {
  section('tela: Responsável a 1440')
  const r = (await hours('nicolas', PREV)).data
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/horas?mes=${PREV}`)
  await page.locator('[data-testid="hours-kpis"]').waitFor({ timeout: 15000 })
  const kpi = async (k) => txt(page.locator(`[data-kpi="${k}"] dd`))
  check('tela', (await kpi('hours')) === fmtHours(r.totals.seconds), 'Horas do mês = API', `${await kpi('hours')} / ${fmtHours(r.totals.seconds)}`)
  check('tela', (await kpi('people')) === String(r.totals.people), 'Pessoas = API')
  check('tela', (await kpi('cost')) === brl(r.cost.allocatedCents), 'Custo de pessoas = API', `${await kpi('cost')} / ${brl(r.cost.allocatedCents)}`)
  const bars = page.locator('[data-testid="hours-bars"]')
  check('tela', (await bars.locator('[data-month]').count()) === 6, '6 meses no gráfico (SVG próprio)')
  const segs = await bars.locator(`[data-month="${PREV}"] .hb-seg`).count()
  const point = r.series.find((s) => s.month === PREV)
  check('tela', segs === point.byCompany.length + (point.noCompanySeconds ? 1 : 0), 'barra do mês empilhada por empresa (e sem empresa)', segs)
  await page.getByRole('button', { name: 'Ver em tabela' }).click()
  check('tela', (await page.locator('[data-testid="hours-bars-table"] tbody tr').count()) === 6, '"Ver em tabela" mostra os 6 meses')
  await page.getByRole('button', { name: 'Ver gráfico' }).click()
  // Tabela das empresas
  for (const c of r.companies) {
    const row = page.locator(`[data-testid="hours-companies"] tr[data-company="${c.companyId}"]`)
    const hoursCell = await txt(row.locator('[data-col="hours"]'))
    check('tela', hoursCell === fmtHours(c.seconds), `${c.name}: ${hoursCell} = API`, `${hoursCell} / ${fmtHours(c.seconds)}`)
    if (c.scope === 'own') check('tela', (await row.locator('.fh-tag', { hasText: 'Só as suas horas' }).count()) === 1, `${c.name}: marcada "Só as suas horas"`)
    const cost = r.cost.companies.find((x) => x.companyId === c.companyId)
    if (cost?.cents) check('tela', (await txt(row.locator('[data-col="cost"]'))) === brl(cost.cents), `${c.name}: custo ${brl(cost.cents)} = API`)
  }
  const noneCost = await txt(page.locator('[data-testid="hours-companies"] tr[data-company="none"] td').nth(5))
  check('tela', noneCost === '-', '"Sem empresa (só as suas)" não leva o custo sem empresa dos outros', noneCost)
  check('tela', (await txt(page.locator('[data-testid="hours-companies"] [data-col="total-cost"]'))) === brl(r.cost.allocatedCents), 'total de custo da tabela = número do topo (só o que ficou nas empresas)')
  // Custo: totais por empresa e o que falta
  const costTable = page.locator('[data-testid="hours-cost-table"]')
  check('tela', (await costTable.count()) === 1, 'quadro de custo por pessoa (Responsável)')
  const petTotal = await txt(costTable.locator(`tfoot [data-total="${C.pet}"]`))
  check('tela', petTotal === brl(r.cost.companies.find((x) => x.companyId === C.pet).cents), 'total da PetJourney no quadro de custo = API', petTotal)
  check('tela', (await page.locator('[data-testid="hours-cost-how"]').innerText()).includes('Como a conta é feita'), 'explica de onde vem a conta')
  check('tela', (await page.locator('[data-gap="no-amount"]').innerText()).includes('Letícia'), 'o que falta: Letícia sem valor combinado, com o link para a Equipe')
  check('tela', (await page.locator('[data-gap="other"]').count()) === 1, 'o que falta: parte em empresas sem papel (sem nome)')
  // Pessoas e tarefas
  check('tela', (await page.locator('[data-testid="hours-people"] tbody tr').count()) === r.people.length, 'uma linha por pessoa = API')
  check('tela', (await page.locator('[data-testid="hours-tasks"] section').count()) === r.companies.filter((c) => c.seconds > 0).length, 'tarefas que mais tomaram tempo em cada empresa')
  // Menu do modo Financeiro
  check('tela', (await page.locator('a[href="/financeiro/horas"]').count()) >= 1, 'item "Horas por empresa" no menu do modo Financeiro')
  // Mês pelo gráfico
  await bars.locator(`[data-month="${addMonths(PREV, -1)}"] .hb-hit`).click()
  await page.waitForURL(new RegExp(`mes=${addMonths(PREV, -1)}`), { timeout: 8000 })
  check('tela', (await page.locator('.fm-period__label').innerText()).length > 0, 'clicar num mês do gráfico abre o mês (URL)')
  await page.locator('.fm-period').getByRole('button', { name: 'Próximo mês' }).click()
  await page.waitForURL(new RegExp(`mes=${PREV}`), { timeout: 8000 })
  await page.locator(`[data-testid="hours-companies"]`).waitFor()

  // Excel pela tela
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.locator('[data-testid="hours-export"]').click()])
  const file = path.join(FILES, dl.suggestedFilename())
  await dl.saveAs(file)
  check('tela', dl.suggestedFilename() === `Horas por empresa ${PREV}.xlsx` && sheetNames(fs.readFileSync(file)).includes('Custo estimado'), 'Excel baixado pela tela com a aba de custo', dl.suggestedFilename())

  // Lançar com confirmação e Desfazer
  await page.locator('[data-testid="hours-launch"]').click()
  const dlg = page.locator('[data-testid="hours-launch-dialog"]')
  await dlg.waitFor()
  const items = await dlg.locator('li[data-company]').count()
  check('tela', items === r.cost.companies.filter((x) => x.launch && x.cents > 0).length, 'confirmação lista as empresas em que é Responsável com custo', items)
  await shot(page, 'horas-lancar-light-d1440', false)
  await dlg.locator('[data-testid="hours-launch-confirm"]').click()
  const toastUndo = page.getByRole('button', { name: 'Desfazer' })
  await toastUndo.waitFor({ timeout: 10000 })
  let rows = await waitFor(async () => {
    const x = await launched(PREV)
    return x.length === items ? x : null
  })
  check('tela', rows?.length === items && rows.every((x) => x.status === 'PLANNED' && !x.deletedAt), 'lançado na hora: um a pagar por empresa', rows?.length)
  await toastUndo.click()
  rows = await waitFor(async () => {
    const x = await launched(PREV)
    return x.length === 0 ? x : null
  })
  check('tela', Array.isArray(rows) && rows.length === 0, 'Desfazer do aviso tira os lançamentos')
  await page.locator('[data-testid="hours-launch"]:not([disabled])').waitFor({ timeout: 8000 })
  await page.locator('[data-testid="hours-launch"]').click()
  await dlg.waitFor()
  await dlg.locator('[data-testid="hours-launch-confirm"]').click()
  await waitFor(async () => (await launched(PREV)).length === items)
  const okRow = page.locator(`[data-testid="hours-companies"] tr[data-company="${C.pet}"] [data-col="launch"]`)
  await waitFor(async () => (await okRow.innerText()).includes('Lançado'), 10000)
  check('tela', (await okRow.innerText()).includes('Lançado'), 'PetJourney: "Lançado" na tabela, com link para Lançamentos')
  check('tela', (await page.locator('[data-testid="hours-launch"]').isDisabled()) && (await page.locator('[data-testid="hours-launch"]').innerText()).includes('Lançado no financeiro'), 'botão vira "Lançado no financeiro" (nada a lançar)')
  await shot(page, `horas-${PREV}-lancado-light-d1440`)
  check('tela', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partLeitura() {
  section('leitura: Letícia (Leitura na PetJourney)')
  const r = (await hours('leticia', PREV)).data
  const { ctx, page, bad, errors } = await open('leticia', `/financeiro/horas?mes=${PREV}`)
  await page.locator('[data-testid="hours-kpis"]').waitFor({ timeout: 15000 })
  check('leitura', (await txt(page.locator('[data-kpi="hours"] dd'))) === fmtHours(r.totals.seconds), 'vê as horas (= API)')
  check('leitura', (await page.locator('[data-kpi="cost"]').count()) === 0 && (await page.locator('[data-testid="hours-cost"]').count()) === 0, 'sem custo nem quadro de custo')
  check('leitura', (await page.locator('[data-testid="hours-launch"]').count()) === 0, 'sem "Lançar no financeiro"')
  const body = await page.locator('main').innerText()
  check('leitura', !body.includes('R$'), 'nenhum R$ na página', body.match(/.{0,30}R\$.{0,30}/)?.[0])
  check('leitura', (await page.locator(`tr[data-company="${C.sentia}"] .fh-tag`).count()) === 1, 'Sentia marcada "Só as suas horas"')
  check('leitura', (await page.locator('a[href="/financeiro/horas"]').count()) >= 1, 'item no menu para a Leitura')
  check('leitura', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await shot(page, `horas-leitura-light-d1440`)
  await ctx.close()
}

async function partPapel() {
  section('papel: Marcel (sem papel no financeiro)')
  const { ctx, page, errors } = await open('marcel', `/financeiro/horas?mes=${PREV}`)
  await page.locator('.empty-title, [data-testid="hours-kpis"]').first().waitFor({ timeout: 15000 })
  check('papel', (await page.locator('[data-testid="hours-kpis"]').count()) === 0, 'sem os números')
  check('papel', (await page.locator('.fm-page').innerText()).includes('quem tem papel no financeiro'), 'mostra quem tem acesso (não redireciona)')
  check('papel', (await page.locator('a[href="/financeiro/horas"]').count()) === 0, 'sem o item no menu')
  check('papel', errors.length === 0, 'sem erro de página', errors.join(', '))
  await ctx.close()
}

async function partErro() {
  section('erro: API fora do ar')
  let down = true
  const { ctx, page } = await open('nicolas', `/financeiro/horas?mes=${PREV}`, 'd1440', 'light', {
    before: (p) => p.route(`${API}/**`, (r) => (down && r.request().url().includes('/finance/hours') ? r.abort('connectionrefused') : r.continue())),
  })
  const err = page.locator('[data-testid="load-error"]')
  await err.first().waitFor({ timeout: 15000 })
  check('erro', (await err.first().getByRole('button', { name: 'Tentar de novo' }).count()) === 1, 'estado de erro com "Tentar de novo"')
  down = false
  await err.first().getByRole('button', { name: 'Tentar de novo' }).click()
  await page.locator('[data-testid="hours-kpis"]').waitFor({ timeout: 10000 })
  check('erro', (await err.count()) === 0, '"Tentar de novo" volta a carregar')
  await ctx.close()
}

async function partCelular() {
  section('celular: 375 px')
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/horas?mes=${PREV}`, 'm375')
  await page.locator('[data-testid="hours-kpis"]').waitFor({ timeout: 15000 })
  await page.waitForTimeout(500)
  const sw = await sideScroll(page)
  check('celular', sw.doc <= 375 && sw.main <= 1, 'sem rolagem lateral da página', JSON.stringify(sw))
  await page.locator('[data-testid="hours-cost-cards"]').waitFor({ timeout: 8000 }).catch(() => {})
  const cards = await Promise.all(['hours-companies-cards', 'hours-people-cards', 'hours-cost-cards'].map((id) => page.locator(`[data-testid="${id}"]`).count()))
  check('celular', cards.every((n) => n === 1), 'empresas, pessoas e custo em cartões', cards.join(','))
  const small = await page.evaluate(() => {
    const out = []
    for (const el of document.querySelectorAll('.fm-page button, .fm-page a.mk-btn')) {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue
      if (el.closest('table, .hb-plot')) continue
      if (r.height < 43.5) out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)} ${Math.round(r.height)}`)
    }
    return out
  })
  check('celular', small.length === 0, 'alvos de toque com 44 px', small.join(' | '))
  check('celular', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partPrints() {
  section('prints: claro e escuro, 375 e 1440')
  let n = 0
  for (const theme of ['light', 'dark']) {
    for (const vp of ['m375', 'd1440']) {
      for (const [who, name, route] of [
        ['nicolas', 'responsavel', `/financeiro/horas?mes=${PREV}`],
        ['leticia', 'leitura', `/financeiro/horas?mes=${PREV}`],
        ['nicolas', 'mes-corrente', '/financeiro/horas'],
      ]) {
        const { ctx, page, errors } = await open(who, route, vp, theme)
        await page.locator('[data-testid="hours-kpis"]').waitFor({ timeout: 15000 })
        await page.waitForTimeout(500)
        if (name === 'mes-corrente' && theme === 'light' && vp === 'd1440') {
          check('prints', (await page.locator('[data-testid="hours-open"]').count()) === 1, 'mês corrente: avisa o cronômetro aberto que entrou na conta')
        }
        await shot(page, `horas-${name}-${theme}-${vp}`)
        if (errors.length) check('prints', false, `${name} ${theme} ${vp}: erro de página`, errors.join(' | '))
        n++
        if (name === 'responsavel' && vp === 'm375') {
          await page.locator('[data-testid="hours-launch"]').click().catch(() => {})
          const d = page.locator('[data-testid="hours-launch-dialog"]')
          if (await d.count()) {
            await page.waitForTimeout(300)
            await shot(page, `horas-lancar-${theme}-${vp}`, false)
            n++
          }
        }
        await ctx.close()
      }
    }
  }
  check('prints', n >= 12, `${n} prints em ${path.relative(process.cwd(), SHOTS) || SHOTS}`, n)
}

;(async () => {
  await db.connect()
  try {
    for (const who of ['nicolas', 'leticia', 'marcel']) await login(who)
    await setup()
    if (want('api')) await partApi()
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    if (want('tela')) await partTela()
    if (want('leitura')) await partLeitura()
    if (want('papel')) await partPapel()
    if (want('erro')) await partErro()
    if (want('celular')) await partCelular()
    if (want('prints') && process.env.PRINTS !== '0') await partPrints()
  } catch (e) {
    check('roteiro', false, 'roteiro rodou até o fim', e.stack)
  } finally {
    await browser?.close()
    await db.end()
  }
  check('api', apiBad.length === 0, 'chamadas diretas à API: nenhuma 401/5xx', apiBad.join(', '))
  console.log(`\n${oks} OK, ${fails} falha(s)`)
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK')
  process.exit(fails ? 1 : 0)
})()
