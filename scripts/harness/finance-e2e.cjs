// Módulo Financeiro (telas) de ponta a ponta: spec docs/specs/2026/q4/q4-3/central/02-financeiro-e-notas.md.
// Cobre os AC de tela da spec 02 (o de notas fiscais fica no fiscal-notes-e2e.cjs):
//   visao     Visão geral: 4 números = resumo da API, alertas com link para a lista filtrada,
//             12 meses em SVG, orçamento x realizado, quadro de notas (Responsável), quadro
//             "Marketing no mês por marca" (recorte do total, livro único da spec central/14)
//   lanc      Lançamentos: lista = API, totais do filtro, filtro na URL, criar no diálogo com anexo
//             arrastado (sobe ao lançar), editar, lote (marcar pago, lixeira) e Restaurar, Excel
//   recor     Recorrente de dia 31 criado na tela gera o lançamento do mês (a pagar)
//   orc       Orçamento: edita na célula (Enter grava), realizado embaixo
//   ano       Ano: matriz meses x categorias com totais e saldo
//   config    Primeiro responsável (ADMIN, empresa sem ninguém) + aviso aos outros ADMINs;
//             categorias reordenadas e notas (dia limite) gravadas
//   papeis    Leitura (VIEWER) sem botões de editar e sem Notas/Configurações; WORKER sem papel vê o aviso;
//             quem só vê a ala tem a mesma Visão geral, com os números do Marketing das marcas dele
//             (spec central/14, T2.8); API sem valor para quem não deve
//   erro      API fora (rota abortada): estado de erro com "Tentar de novo" que volta a funcionar
//   celular   375 px: sem rolagem lateral, alvos de 44 px
//   prints    as 9 telas, claro e escuro, 375, 768 e 1440 em prints/finance/
//
// Uso: PGPORT=55442 API=http://127.0.0.1:3701 WEB=http://localhost:5301 HARNESS_DB=wf_finweb node finance-e2e.cjs
//      ONLY=visao,lanc,... roda partes; SHOTS=<pasta> troca a pasta dos prints; PRINTS=0 pula os prints.
// Escreve só no banco do harness: zera as tabelas do financeiro no começo e devolve o papel do Luis no fim.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const pg = require('pg')
const { pickOption } = require('./app-select.cjs')

const API = process.env.API ?? 'http://127.0.0.1:3701'
const WEB = process.env.WEB ?? 'http://localhost:5301'
const DB = process.env.HARNESS_DB ?? 'wf_finweb'
const PGPORT = process.env.PGPORT ?? '55432'
const ONLY = (process.env.ONLY ?? '').split(',').map((s) => s.trim()).filter(Boolean)
const want = (part) => !ONLY.length || ONLY.includes(part)
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'finance')
const FILES = path.join(os.tmpdir(), `nevo-finance-e2e-${DB}`)
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(FILES, { recursive: true })

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const seedMk = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-marketing-out.${DB}.json`), 'utf8'))
const C = seed.companies
const U = { ...seed.users, ...seedMk.users }

let fails = 0
let oks = 0
const check = (crit, cond, msg, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} [${crit}] ${msg}${extra && !cond ? '  (' + String(extra).slice(0, 400) + ')' : ''}`)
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

// Hoje e o mês em Brasília (o mesmo da API).
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = ymd(new Date())
const MONTH = TODAY.slice(0, 7)
const addDays = (s, n) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}
const lastDay = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}
const brl = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ')
const txt = async (loc) => (await loc.innerText()).replace(/ /g, ' ')

// ── API ─────────────────────────────────────────────────────────────────────
// O login tem limite por minuto: token em cache entre rodadas; cada pessoa sai
// com um IP de harness próprio (a API confia no X-Forwarded-For).
const tok = {}
const TOKEN_CACHE = path.join(FILES, 'tokens.json')
let cached = {}
try {
  cached = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'))
} catch {
  cached = {}
}
const WHO_IP = { nicolas: 1, leticia: 2, marcel: 3, luis: 4, ana: 5, freela: 6, diretoria: 7 }
const xff = (who) => ({ 'x-forwarded-for': `10.41.0.${WHO_IP[who] ?? 9}` })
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
async function api(who, method, route, body, headers = {}) {
  const r = await fetch(API + route, {
    method,
    headers: { authorization: `Bearer ${tok[who]}`, ...xff(who), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (r.status === 401 || r.status >= 500) apiBad.push(`${r.status} ${method} ${route}`)
  let data = null
  try {
    data = await r.json()
  } catch {
    data = null
  }
  return { status: r.status, data }
}

const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })

async function resetFinance() {
  for (const t of ['FinanceFile', 'FinanceEntry', 'FiscalNote', 'FinanceRecurring', 'FinanceBudget', 'FinanceLog', 'FinanceReminder', 'FinanceSettings', 'FinanceMember']) {
    await db.query(`DELETE FROM "${t}"`)
  }
  await db.query(`DELETE FROM "Notification" WHERE type LIKE 'FINANCE_%'`)
}

const E = {} // ids criados
async function setup() {
  await resetFinance()
  const put = (company, user, body) => api('nicolas', 'PUT', `/finance/c/${company}/members/${user}`, body)
  // Primeiro responsável (Nicolas é ADMIN): PetJourney e Nevo Studio.
  let r = await put(C.pet, U.nicolas, { financeRole: 'MANAGER' })
  if (r.status >= 300) throw new Error(`bootstrap pet: ${r.status} ${JSON.stringify(r.data)}`)
  await put(C.nevo, U.nicolas, { financeRole: 'MANAGER' })
  await put(C.pet, U.leticia, { financeRole: 'VIEWER' })
  await put(C.pet, U.marcel, { sendsInvoice: true, expectedAmountCents: 450000 })
  await put(C.pet, U.ana, { sendsInvoice: true, invoiceDueDay: 10, expectedAmountCents: 380000 })
  // Auditoria M2 (10/12): o combinado só vale depois do aceite da própria pessoa.
  for (const who of ['marcel', 'ana']) await api(who, 'POST', `/finance/my-invoice-requests/${C.pet}/accept`)
  const entry = async (body) => {
    const res = await api('nicolas', 'POST', '/finance/entries', body)
    if (res.status >= 300) throw new Error(`entry ${body.description}: ${res.status} ${JSON.stringify(res.data)}`)
    return res.data.id
  }
  const firstOfMonth = `${MONTH}-01`
  const inMonth = (d) => (d < firstOfMonth ? firstOfMonth : d > lastDay(MONTH) ? lastDay(MONTH) : d)
  E.income = await entry({ companyId: C.pet, kind: 'INCOME', date: firstOfMonth, description: 'E2E Assinaturas do app', amountCents: 1250000, category: 'Assinaturas', status: 'PAID', paidAt: firstOfMonth })
  E.aws = await entry({ companyId: C.pet, kind: 'EXPENSE', date: firstOfMonth, description: 'E2E Servidor AWS', amountCents: 89000, category: 'Infraestrutura', status: 'PAID', paidAt: firstOfMonth, counterparty: 'Amazon' })
  E.contador = await entry({ companyId: C.pet, kind: 'EXPENSE', date: inMonth(addDays(TODAY, -2)), dueDate: addDays(TODAY, -2), description: 'E2E Contador', amountCents: 120000, category: 'Serviços contratados', status: 'PLANNED' })
  E.aluguel = await entry({ companyId: C.pet, kind: 'EXPENSE', date: inMonth(TODAY), dueDate: TODAY, description: 'E2E Aluguel', amountCents: 300000, category: 'Aluguel e escritório', status: 'PLANNED' })
  E.imposto = await entry({ companyId: C.pet, kind: 'EXPENSE', date: inMonth(addDays(TODAY, 3)), dueDate: addDays(TODAY, 3), description: 'E2E Imposto', amountCents: 54000, category: 'Impostos e taxas', status: 'PLANNED' })
  E.figma = await entry({ companyId: C.nevo, kind: 'EXPENSE', date: firstOfMonth, description: 'E2E Figma', amountCents: 25000, category: 'Ferramentas e assinaturas', status: 'PAID', paidAt: firstOfMonth })
  // Livro único (spec central/14): um gasto da ala é lançamento da PetJourney (marca do grupo), com a categoria da ala.
  E.mkt = await entry({ companyId: C.pet, kind: 'EXPENSE', date: firstOfMonth, description: 'E2E Impulsionamento da marca', amountCents: 33000, category: 'Tráfego pago', status: 'PAID', paidAt: firstOfMonth, marketingGroupId: seedMk.groupId, noInvoiceNeeded: true })
  for (const back of [1, 2, 3]) {
    const m = addMonths(MONTH, -back)
    await entry({ companyId: C.pet, kind: 'INCOME', date: `${m}-05`, description: `E2E Receita ${m}`, amountCents: 900000 + back * 50000, category: 'Vendas', status: 'PAID', paidAt: `${m}-05` })
    await entry({ companyId: C.pet, kind: 'EXPENSE', date: `${m}-08`, description: `E2E Folha ${m}`, amountCents: 600000 + back * 30000, category: 'Pessoas e prestadores', status: 'PAID', paidAt: `${m}-08` })
  }
  await api('nicolas', 'PUT', '/finance/budgets', { companyId: C.pet, month: MONTH, category: 'Infraestrutura', amountCents: 50000 })
  await api('nicolas', 'PUT', '/finance/budgets', { companyId: C.pet, month: MONTH, category: '', amountCents: 800000 })
}

// ── Tela ────────────────────────────────────────────────────────────────────
const VP = {
  d1440: { width: 1440, height: 900, mobile: false },
  t768: { width: 768, height: 1024, mobile: true },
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
    // O botão do Vue DevTools (só no Vite de desenvolvimento) cobriria a barra de baixo nos prints.
    document.addEventListener('DOMContentLoaded', () => {
      const st = document.createElement('style')
      st.textContent = '#__vue-devtools-container__,#vue-inspector-container{display:none!important}'
      document.head.appendChild(st)
    })
  }, [tok[who], theme, opts.company === undefined ? C.pet : opts.company])
  const page = await ctx.newPage()
  const bad = []
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (res) => {
    const u = res.url()
    if (u.startsWith(API) && (res.status() === 401 || res.status() >= 500)) bad.push(`${res.status()} ${u.replace(API, '')}`)
  })
  if (opts.before) await opts.before(page)
  await page.goto(WEB + route, { waitUntil: 'networkidle' })
  await page.locator('.fm-page').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(400)
  return { ctx, page, bad, errors }
}
const main = (page) => page.locator('.fm-page').first()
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
    const cap = vp.width < 900 ? 1900 : 2400
    await page.setViewportSize({ width: vp.width, height: Math.min(cap, Math.max(vp.height, h)) })
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
    await page.setViewportSize(vp)
  } else {
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
  }
}
function pdfBytes(label) {
  return Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\n% ${label} ${crypto.randomBytes(16).toString('hex')}\ntrailer<</Root 1 0 R>>\n%%EOF\n`, 'latin1')
}
/** Solta arquivos numa área (DragEvent com DataTransfer, como o navegador faz). */
async function dropFiles(locator, files) {
  await locator.evaluate((el, list) => {
    const dt = new DataTransfer()
    for (const f of list) dt.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.type }))
    for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }))
  }, files.map((f) => ({ name: f.name, type: f.type, bytes: [...f.bytes] })))
}

// ── Partes ──────────────────────────────────────────────────────────────────
async function partVisao() {
  section('visao: Visão geral (Responsável, PetJourney)')
  const sum = (await api('nicolas', 'GET', `/finance/summary?companyIds=${C.pet}&month=${MONTH}`)).data
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro?empresas=${C.pet}`)
  await page.locator('[data-testid="kpis"]').waitFor({ timeout: 10000 })
  const kpi = async (k) => txt(page.locator(`[data-kpi="${k}"] dd`))
  check('visao', (await kpi('in')) === brl(sum.income), 'Entradas = resumo da API', `${await kpi('in')} / ${brl(sum.income)}`)
  check('visao', (await kpi('out')) === brl(sum.expense), 'Saídas = resumo da API', `${await kpi('out')} / ${brl(sum.expense)}`)
  check('visao', (await kpi('bal')) === brl(sum.balance), 'Saldo = resumo da API', `${await kpi('bal')} / ${brl(sum.balance)}`)
  check('visao', (await kpi('due')) === brl(sum.plannedExpense), 'A pagar no mês = resumo da API', `${await kpi('due')} / ${brl(sum.plannedExpense)}`)
  check('visao', (await page.locator('[data-alert="overdue"]').count()) === 1, 'alerta de conta vencida')
  check('visao', (await page.locator('[data-alert="today"]').count()) === 1, 'alerta de conta que vence hoje')
  const bars = page.locator('[data-testid="month-bars"]')
  check('visao', (await bars.count()) === 1 && (await bars.locator('.mb-x').count()) === 12, '12 meses em SVG próprio')
  check('visao', (await bars.locator('path.mb-bar').count()) >= 6, 'barras de entradas e saídas desenhadas')
  const infra = page.locator('.fov-budget tr', { hasText: 'Infraestrutura' })
  check('visao', (await infra.count()) === 1 && (await infra.locator('.fin-neg').count()) === 1, 'orçamento x realizado: Infraestrutura estourada em vermelho')
  check('visao', (await page.locator('[data-testid="notes-board"]').count()) === 1, 'quadro de notas do mês (Responsável)')
  check('visao', (await page.locator('[data-testid="marketing-board"]').count()) === 1, 'quadro "Marketing no mês por marca" (vê a ala)')
  // Livro único (spec central/14, T2.6): o Marketing é recorte das saídas, nunca somado de novo.
  const mkOut = (sum.marketing ?? []).reduce((a, l) => a + (l.paid ?? 0), 0)
  const outSub = await txt(page.locator('[data-kpi="out"]'))
  check('visao', !outSub.includes('na ala Marketing') && (mkOut === 0 || outSub.includes(`inclui ${brl(mkOut)} do Marketing`)), 'Saídas não somam a ala de novo (o sub só diz quanto do total é Marketing)', outSub)
  check('visao', (await page.locator('[data-testid="marketing-board-open"]').getAttribute('href') ?? '').includes('origem=marketing'), 'o quadro leva aos Lançamentos de origem Marketing')
  // A mesma informação do gráfico em tabela
  await page.getByRole('button', { name: 'Ver em tabela' }).click()
  check('visao', (await page.locator('.mb-table tbody tr').count()) === 12, '"Ver em tabela" mostra os 12 meses')
  await page.getByRole('button', { name: 'Ver gráfico' }).click()
  // Alerta leva à lista filtrada
  await page.locator('[data-alert="overdue"] a').click()
  await page.waitForURL(/\/financeiro\/lancamentos\?.*vencidos=1/, { timeout: 8000 })
  await page.locator('[data-entry]').first().waitFor({ timeout: 8000 })
  const rows = await page.locator('[data-entry]').allInnerTexts()
  check('visao', rows.length >= 1 && rows.every((t) => !t.includes('E2E Servidor')) && rows.some((t) => t.includes('E2E Contador')), 'o alerta abre Lançamentos só com as vencidas', rows.join(' | '))
  check('visao', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partLanc() {
  section('lanc: Lançamentos')
  const listApi = async (q = '') => (await api('nicolas', 'GET', `/finance/entries?companyIds=${C.pet}&from=${MONTH}-01&to=${lastDay(MONTH)}${q}`)).data
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/lancamentos?empresas=${C.pet}`)
  await page.locator('[data-entry]').first().waitFor({ timeout: 10000 })
  let a = await listApi()
  check('lanc', (await page.locator('[data-entry]').count()) === a.items.length, 'linhas = API', `${await page.locator('[data-entry]').count()} / ${a.items.length}`)
  const sums = await txt(page.locator('[data-testid="entries-sums"]'))
  check('lanc', sums.includes(brl(a.sums.income)) && sums.includes(brl(a.sums.expense)), 'totais do filtro no rodapé', sums)
  const firstRow = await txt(page.locator('[data-entry]', { hasText: 'E2E Servidor AWS' }))
  check('lanc', firstRow.includes('−R$ 890,00'), 'saída com sinal (−R$ 890,00)', firstRow)
  check('lanc', (await txt(page.locator('[data-entry]', { hasText: 'E2E Assinaturas' }))).includes('+R$ 12.500,00'), 'entrada com sinal (+R$ 12.500,00)')
  // Filtro na URL
  await page.locator('.fen-filters .fm-seg').getByRole('button', { name: 'Entradas' }).click()
  await page.waitForURL(/tipo=INCOME/)
  await page.waitForTimeout(500)
  const inRows = await page.locator('[data-entry]').allInnerTexts()
  check('lanc', inRows.length > 0 && inRows.every((t) => t.includes('+R$')), 'filtro Entradas vai para a URL e só mostra entradas', inRows.length)
  await page.reload({ waitUntil: 'networkidle' })
  await page.locator('[data-entry]').first().waitFor()
  check('lanc', (await page.locator('.fen-filters .fm-seg button[aria-pressed="true"]').innerText()) === 'Entradas', 'recarregar mantém o filtro (URL)')
  await page.locator('.fen-filters .fm-seg').getByRole('button', { name: 'Todos' }).click()
  await page.waitForTimeout(400)

  // Criar com anexo arrastado
  await page.locator('[data-testid="new-entry"]').click()
  const dlg = page.locator('[data-testid="entry-dialog"]')
  await dlg.waitFor()
  await dlg.locator('input[placeholder^="Ex.: Servidor"]').fill('E2E Licença do editor')
  await dlg.locator('#fed-amount').fill('432,10')
  await pickOption(page, dlg.getByRole('combobox', { name: 'Categoria', exact: true }), 'Ferramentas e assinaturas')
  await dropFiles(dlg.locator('.fd-zone'), [{ name: 'recibo-licenca.pdf', type: 'application/pdf', bytes: pdfBytes('licenca') }])
  check('lanc', (await dlg.locator('.fd-item[data-status="queued"]').count()) === 1, 'lançamento novo: anexo fica na fila ("Sobe ao lançar")')
  await shot(page, 'lancamentos-dialogo-novo-light-d1440', false)
  await dlg.getByRole('button', { name: 'Lançar' }).click()
  await page.locator('[data-entry]', { hasText: 'E2E Licença do editor' }).waitFor({ timeout: 15000 })
  a = await listApi('&q=Licen')
  const lic = a.items[0]
  check('lanc', lic && lic.amountCents === 43210 && lic.category === 'Ferramentas e assinaturas' && lic.files.length === 1, 'diálogo grava valor, categoria e sobe o anexo', JSON.stringify(lic))
  // Editar
  await page.locator('[data-entry]', { hasText: 'E2E Licença do editor' }).click()
  await dlg.waitFor()
  check('lanc', (await dlg.locator('.fd-item[data-status="ready"]').count()) === 1, 'editar mostra o anexo')
  await dlg.locator('input[placeholder^="Ex.: Servidor"]').fill('E2E Licença do editor (anual)')
  await dlg.getByRole('button', { name: 'Salvar' }).click()
  await page.locator('[data-entry]', { hasText: '(anual)' }).waitFor({ timeout: 10000 })
  check('lanc', (await listApi('&q=anual')).items.length === 1, 'editar grava a descrição')
  // Validação no diálogo, sem gravar
  await page.locator('[data-testid="new-entry"]').click()
  await dlg.waitFor()
  await dlg.getByRole('button', { name: 'Lançar' }).click()
  check('lanc', (await dlg.locator('[data-testid="entry-error"]').innerText()).includes('Descreva'), 'validação aparece no diálogo')
  await dlg.getByRole('button', { name: 'Cancelar' }).click()

  // Lote: marcar pago
  for (const d of ['E2E Aluguel', 'E2E Imposto']) {
    await page.locator('[data-entry]', { hasText: d }).locator('input[type=checkbox]').check()
  }
  check('lanc', (await page.locator('[data-testid="entries-bulk"]').innerText()).includes('2 lançamentos selecionados'), 'barra de lote com a contagem')
  await page.locator('[data-testid="entries-bulk"]').getByRole('button', { name: 'Marcar pago' }).click()
  await page.locator('[data-testid="pay-dialog"]').waitFor()
  await page.locator('[data-testid="pay-dialog"]').getByRole('button', { name: 'Marcar pago' }).click()
  await waitFor(async () => (await listApi('&status=PAID&q=E2E%20Aluguel')).items.length === 1, 8000)
  const paid = await listApi('&status=PAID')
  check('lanc', ['E2E Aluguel', 'E2E Imposto'].every((d) => paid.items.some((e) => e.description === d && e.paidAt === TODAY)), 'lote marca os dois como pagos com a data')
  // Lote: lixeira e Restaurar
  await page.waitForTimeout(500)
  await page.locator('[data-entry]', { hasText: 'E2E Imposto' }).locator('input[type=checkbox]').check()
  // Lixeira em lote é na hora, com Desfazer (spec central/02, decisão 14): sem diálogo.
  await page.locator('[data-testid="entries-bulk"]').getByRole('button', { name: 'Mandar para a lixeira' }).click()
  await waitFor(async () => (await page.locator('[data-entry]', { hasText: 'E2E Imposto' }).count()) === 0, 8000)
  // A linha some na hora (otimista); a ida ao servidor termina logo depois.
  const inTrash = async () => {
    const trash = (await api('nicolas', 'GET', `/finance/trash?companyIds=${C.pet}`)).data
    return (Array.isArray(trash) ? trash : trash?.items ?? []).some((e) => e.id === E.imposto)
  }
  const trashed = !!(await waitFor(inTrash, 8000))
  check('lanc', trashed, 'lote manda para a lixeira (API)')
  await page.locator('[data-testid="open-trash"]').click()
  const td = page.locator('[data-testid="trash-dialog"]')
  await td.locator('li', { hasText: 'E2E Imposto' }).waitFor({ timeout: 8000 })
  await shot(page, 'lancamentos-lixeira-light-d1440', false)
  await td.locator('li', { hasText: 'E2E Imposto' }).getByRole('button', { name: 'Restaurar' }).click()
  await waitFor(async () => (await listApi('&q=Imposto')).items.length === 1, 8000)
  check('lanc', (await listApi('&q=Imposto')).items.length === 1, 'Restaurar devolve o lançamento')
  await td.getByRole('button', { name: 'Fechar' }).click()
  // Excel
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: 'Excel' }).click()])
  const xp = path.join(FILES, dl.suggestedFilename())
  await dl.saveAs(xp)
  check('lanc', fs.readFileSync(xp).subarray(0, 2).toString('latin1') === 'PK', 'Excel do período baixa (.xlsx)', dl.suggestedFilename())
  check('lanc', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partRecor() {
  section('recor: Recorrentes')
  // Recorrentes é a aba `?aba=recorrentes` de Lançamentos (spec central/14); a rota antiga redireciona mantendo os parâmetros.
  const old = await open('nicolas', `/financeiro/recorrentes?empresas=${C.pet}`)
  await old.page.locator('[data-tab="recorrentes"].is-active').waitFor({ timeout: 10000 })
  check('recor', old.page.url().includes('/financeiro/lancamentos') && old.page.url().includes('aba=recorrentes') && old.page.url().includes(`empresas=${C.pet}`), '/financeiro/recorrentes redireciona para a aba, mantendo ?empresas=', old.page.url())
  await old.ctx.close()
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/lancamentos?aba=recorrentes&empresas=${C.pet}`)
  await page.locator('[data-testid="new-recurring"]').click()
  const dlg = page.locator('[data-testid="recurring-dialog"]')
  await dlg.waitFor()
  await dlg.locator('input[placeholder^="Ex.: Aluguel"]').fill('E2E Plano de saúde')
  await dlg.locator('#frd-amount').fill('780,00')
  await dlg.locator('input[type=number]').fill('31')
  await pickOption(page, dlg.getByRole('combobox', { name: 'Categoria', exact: true }), 'Pessoas e prestadores')
  await dlg.getByRole('button', { name: 'Salvar' }).click()
  await page.locator('tr', { hasText: 'E2E Plano de saúde' }).waitFor({ timeout: 10000 })
  const rules = (await api('nicolas', 'GET', `/finance/recurring?companyIds=${C.pet}`)).data
  const rule = (Array.isArray(rules) ? rules : rules.items).find((r) => r.description === 'E2E Plano de saúde')
  check('recor', rule && rule.dayOfMonth === 31 && rule.amountCents === 78000, 'tela cria a regra (dia 31, R$ 780,00)', JSON.stringify(rule))
  const gen = await waitFor(async () => {
    const l = (await api('nicolas', 'GET', `/finance/entries?companyIds=${C.pet}&from=${MONTH}-01&to=${lastDay(MONTH)}&q=Plano`)).data
    return l.items.find((e) => e.recurringId === rule?.id)
  }, 8000)
  check('recor', gen && gen.status === 'PLANNED' && gen.date === lastDay(MONTH), `a regra gera o lançamento do mês como a pagar no último dia (${lastDay(MONTH)})`, JSON.stringify(gen))
  check('recor', (await txt(page.locator('[data-testid="recurring-sums"]'))).includes('R$ 780,00'), 'total mensal das regras ativas')
  check('recor', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partOrc() {
  section('orc: Orçamento')
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/orcamento?empresas=${C.pet}`)
  await page.locator('.fbv-table').waitFor({ timeout: 10000 })
  const mi = Number(MONTH.slice(5, 7)) - 1
  const short = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'][mi]
  const row = page.locator('.fbv-table tbody tr', { hasText: 'Infraestrutura' })
  check('orc', (await row.locator('.fbv-real.fin-neg').count()) >= 1, 'realizado acima do orçado em vermelho')
  await page.getByRole('button', { name: `Editar orçado de Infraestrutura em ${short}` }).click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('1.000')
  await page.keyboard.press('Enter')
  const ok = await waitFor(async () => {
    const b = (await api('nicolas', 'GET', `/finance/budgets?companyId=${C.pet}&year=${MONTH.slice(0, 4)}`)).data
    return (Array.isArray(b) ? b : b.items).some((x) => x.month === MONTH && x.category === 'Infraestrutura' && x.amountCents === 100000)
  }, 8000)
  check('orc', !!ok, 'Enter na célula grava R$ 1.000,00 (API)')
  await page.waitForTimeout(600)
  check('orc', (await row.locator('.fbv-real.fin-neg').count()) === 0, 'com o orçado novo, o realizado deixa de estar estourado')
  check('orc', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partAno() {
  section('ano: Ano')
  const y = (await api('nicolas', 'GET', `/finance/year?companyIds=${C.pet}&year=${MONTH.slice(0, 4)}`)).data
  // Ano é a aba `?aba=ano` de Orçamento (spec central/14); a rota antiga redireciona mantendo ?ano= e ?empresas=.
  const old = await open('nicolas', `/financeiro/ano?empresas=${C.pet}&ano=${MONTH.slice(0, 4)}`)
  await old.page.locator('[data-tab="ano"].is-active').waitFor({ timeout: 10000 })
  const oldUrl = old.page.url()
  check('ano', oldUrl.includes('/financeiro/orcamento') && oldUrl.includes('aba=ano') && oldUrl.includes(`ano=${MONTH.slice(0, 4)}`) && oldUrl.includes(`empresas=${C.pet}`), '/financeiro/ano redireciona para a aba, mantendo ?ano= e ?empresas=', oldUrl)
  await old.ctx.close()
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/orcamento?aba=ano&empresas=${C.pet}`)
  await page.locator('.fyv-table').waitFor({ timeout: 10000 })
  check('ano', (await page.locator('.fyv-table thead th').count()) === 14, 'categoria + 12 meses + total')
  const bal = await txt(page.locator('.fyv-balance'))
  const total = y.totals.balance.reduce((s, v) => s + v, 0)
  check('ano', bal.includes((total / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 }).replace(/ /g, ' ')), 'saldo do ano = API', bal)
  const mi = Number(MONTH.slice(5, 7)) - 1
  await page.locator('.fyv-month').nth(mi).click()
  await page.waitForURL(new RegExp(`/financeiro/lancamentos\\?mes=${MONTH}`))
  check('ano', true, 'clicar no mês abre os lançamentos dele')
  check('ano', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partConfig() {
  section('config: primeiro responsável, categorias e notas')
  // Luis vira ADMIN da Emmitec só neste trecho: é "o outro ADMIN" que recebe o aviso.
  await db.query(`UPDATE "UserCompany" SET role='ADMIN' WHERE "userId"=$1 AND "companyId"=$2`, [U.luis, C.emmitec])
  try {
    const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/configuracoes?empresa=${C.emmitec}&aba=equipe`)
    await page.locator('[data-testid="bootstrap-note"]').waitFor({ timeout: 10000 })
    check('config', !page.url().includes('empresa='), 'o ?empresa= do aviso escolhe a empresa e sai da URL')
    // Uma aba só (a Equipe): sem a barra de abas (spec central/15, C5).
    check('config', (await page.locator('.fsv-tab').count()) === 0, 'empresa sem ninguém: só a Equipe, sem a barra de abas')
    // "O que cada papel pode" abre e fecha; começa aberto porque ninguém cuida do financeiro.
    check('config', (await page.locator('[data-testid="roles-legend"][open]').count()) === 1, 'ninguém cuida do financeiro: "O que cada papel pode" já vem aberto')
    const roles = await txt(page.locator('.fst-roles'))
    check('config', roles.includes('inclusive os pagamentos de notas às pessoas') && roles.includes('Não abre as notas fiscais'), 'a Equipe explica que a Leitura vê os pagamentos de notas, sem abrir as notas', roles)
    await shot(page, 'configuracoes-primeiro-responsavel-light-d1440', false)
    const me = page.locator(`[data-user="${U.nicolas}"]`)
    await pickOption(page, me.getByRole('combobox'), 'Responsável: cuida de tudo')
    await waitFor(async () => (await page.locator('[data-testid="bootstrap-note"]').count()) === 0, 8000)
    check('config', (await page.locator('[data-testid="bootstrap-note"]').count()) === 0, 'definir-se Responsável tira o aviso de primeiro responsável')
    const m = (await api('nicolas', 'GET', '/finance/me')).data
    check('config', m.companies.some((c) => c.companyId === C.emmitec && c.role === 'MANAGER'), 'API: Nicolas é Responsável da Emmitec')
    const inbox = await waitFor(async () => {
      const r = await api('luis', 'GET', '/inbox', undefined, { 'x-company-id': C.sentia })
      return (Array.isArray(r.data) ? r.data : r.data?.items ?? []).find((n) => n.type === 'FINANCE_TEAM_CHANGED')
    }, 8000)
    check('config', !!inbox, 'o outro ADMIN recebe o aviso no sino com outra empresa ativa')
    check('config', (await page.locator('.fsv-tab').count()) === 4, 'com responsável, as 4 abas aparecem')
    // Categorias
    await page.getByRole('tab', { name: 'Categorias' }).click()
    const out = page.locator('.fsv-block', { hasText: 'Categorias de saída' })
    await out.getByRole('textbox', { name: 'Acrescentar em Categorias de saída' }).fill('E2E Eventos')
    await out.getByRole('button', { name: 'Acrescentar' }).click()
    await out.getByRole('button', { name: 'Subir E2E Eventos' }).click()
    check('config', (await page.getByText('Alterações não salvas.').count()) === 1, 'rascunho marcado como não salvo')
    // O aviso de sucesso de antes passa por cima da barra de ações por 3 s (com
    // o ponteiro em cima o tempo dele pausa): sai de cima e espera ele fechar.
    // A barra em si desvia do mascote do assistente (`--launcher-clearance`).
    await page.mouse.move(5, 5)
    await waitFor(async () => (await page.locator('[data-sonner-toast]').count()) === 0, 8000)
    const saveOnTop = await page.getByRole('button', { name: 'Salvar', exact: true }).evaluate((el) => {
      const r = el.getBoundingClientRect()
      const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
      return !!t && (t === el || el.contains(t))
    })
    check('config', saveOnTop, 'o Salvar fica à vista, fora do canto do mascote do assistente')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    const saved = await waitFor(async () => {
      const s = (await api('nicolas', 'GET', `/finance/c/${C.emmitec}/settings`)).data
      const list = s.expenseCategories ?? s.data?.expenseCategories ?? []
      return list.includes('E2E Eventos') ? list : null
    }, 8000)
    check('config', saved && saved.indexOf('E2E Eventos') === saved.length - 2, 'categoria nova gravada na ordem escolhida (penúltima)', JSON.stringify(saved))
    // Notas
    await page.getByRole('tab', { name: 'Notas fiscais' }).click()
    await page.locator('.fsv-day input').fill('7')
    await page.getByRole('button', { name: 'Salvar', exact: true }).click()
    const day = await waitFor(async () => {
      const s = (await api('nicolas', 'GET', `/finance/c/${C.emmitec}/settings`)).data
      return (s.noteDueDay ?? s.data?.noteDueDay) === 7
    }, 8000)
    check('config', !!day, 'dia limite das notas gravado (7)')
    await shot(page, 'configuracoes-notas-light-d1440', false)
    // Equipe com responsável: envia nota, dia limite e valor
    await page.goto(`${WEB}/financeiro/configuracoes?empresas=${C.pet}`, { waitUntil: 'networkidle' })
    const ana = page.locator(`[data-user="${U.ana}"]`)
    await ana.waitFor({ timeout: 10000 })
    check('config', (await ana.locator('input[type=checkbox]').isChecked()) && (await ana.locator('.fst-day').inputValue()) === '10', 'Equipe mostra envia nota e o dia limite da Ana')
    // Admin sem ser Responsável numa empresa que JÁ tem Responsável (caso EMMI,
    // 10/12): abre a Equipe com o aviso, não vê valor e se põe como Responsável.
    {
      const lu = await open('luis', `/financeiro/configuracoes?empresa=${C.emmitec}&aba=equipe`)
      await lu.page.locator('[data-testid="admin-team-note"]').waitFor({ timeout: 10000 })
      check('config', (await lu.page.locator('.fsv-tab').count()) === 0, 'Admin sem ser Responsável: só a Equipe (sem a barra de abas), com o aviso')
      // A empresa já tem Responsável: a legenda dos papéis começa fechada.
      check('config', (await lu.page.locator('[data-testid="roles-legend"]:not([open])').count()) === 1, 'com Responsável: "O que cada papel pode" começa fechado')
      check('config', (await lu.page.locator('.fst-num').count()) === 0, 'Admin sem ser Responsável: sem valor combinado na tela')
      await pickOption(lu.page, lu.page.locator(`[data-user="${U.luis}"]`).getByRole('combobox'), 'Responsável: cuida de tudo')
      await waitFor(async () => (await lu.page.locator('[data-testid="admin-team-note"]').count()) === 0, 8000)
      const mm = (await api('luis', 'GET', '/finance/me')).data
      check('config', mm.companies.some((c) => c.companyId === C.emmitec && c.role === 'MANAGER'), 'API: o Admin se pôs como Responsável da Emmitec')
      check('config', (await lu.page.locator('.fsv-tab').count()) === 4, 'virou Responsável: as 4 abas aparecem sem recarregar')
      const log = await db.query(`SELECT summary FROM "FinanceLog" WHERE "companyId"=$1 AND verb='role_changed' ORDER BY "createdAt" DESC LIMIT 1`, [C.emmitec])
      check('config', /como Admin da empresa/.test(log.rows[0]?.summary ?? ''), 'histórico registra que foi como Admin da empresa', log.rows[0]?.summary)
      const bell = await waitFor(async () => {
        const r = await api('nicolas', 'GET', '/inbox', undefined, { 'x-company-id': C.emmitec })
        return (Array.isArray(r.data) ? r.data : r.data?.items ?? []).find((n) => n.type === 'FINANCE_TEAM_CHANGED' && JSON.stringify(n).includes('como Admin da empresa'))
      }, 8000)
      check('config', !!bell, 'quem já era Responsável (Nicolas) recebe o aviso')
      check('config', lu.bad.length === 0 && lu.errors.length === 0, 'Admin: sem 401/5xx nem erro de página', [...lu.bad, ...lu.errors].join(', '))
      await api('nicolas', 'PUT', `/finance/c/${C.emmitec}/members/${U.luis}`, { financeRole: null })
      await lu.ctx.close()
    }
    check('config', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
    await ctx.close()
  } finally {
    await db.query(`UPDATE "UserCompany" SET role='WORKER' WHERE "userId"=$1 AND "companyId"=$2`, [U.luis, C.emmitec])
  }
}

async function partPapeis() {
  section('papeis: Leitura, sem papel e só a ala')
  // API: quem não deve não vê valor
  const notes = await api('leticia', 'GET', `/finance/notes?companyIds=${C.pet}&competence=${addMonths(MONTH, -1)}`)
  const noVal = notes.status === 404 || notes.status === 403 || (notes.data && (notes.data.items ?? []).length === 0 && (notes.data.expected ?? []).length === 0)
  check('papeis', noVal, 'Leitura: GET /finance/notes não devolve nota nem esperada', `${notes.status} ${JSON.stringify(notes.data).slice(0, 200)}`)
  const anaList = await api('ana', 'GET', `/finance/entries?companyIds=${C.pet}`)
  check('papeis', anaList.status === 404 || anaList.status === 403 || (anaList.data?.items ?? []).length === 0, 'sem papel: GET /finance/entries não devolve lançamento', anaList.status)
  {
    // A Letícia é Leitura no financeiro da PetJourney E Admin da ala (o seed da ala). No livro
    // único (spec central/14, U8) ela lê tudo da empresa e edita só o que é do Marketing.
    const { ctx, page, bad } = await open('leticia', `/financeiro/lancamentos?empresas=${C.pet}`)
    await page.locator('[data-entry]').first().waitFor({ timeout: 10000 })
    check('papeis', (await page.locator('[data-entry][data-origin="manual"] input[type=checkbox]').count()) === 0, 'Leitura: sem seleção em lote nas linhas da empresa')
    check('papeis', (await page.locator('[data-entry][data-origin="marketing"] input[type=checkbox]').count()) >= 1, 'Admin da ala: seleciona a linha de marketing (canEdit da linha)')
    const dlg = page.locator('[data-testid="entry-dialog"]')
    // "Novo lançamento" para ela é sempre do Marketing (quem lança pela ala, U8).
    await page.locator('[data-testid="new-entry"]').click()
    await dlg.waitFor()
    check('papeis', (await dlg.locator('[data-testid="entry-marketing"]').count()) === 1 && (await dlg.locator('[data-testid="entry-marketing-toggle"]').count()) === 0, 'Leitura + ala: "Novo lançamento" só lança gasto do Marketing (sem o interruptor)')
    await dlg.getByRole('button', { name: 'Cancelar' }).click()
    await page.locator('[data-entry][data-origin="manual"]').first().click()
    await dlg.waitFor()
    check('papeis', (await dlg.getByRole('button', { name: 'Salvar' }).count()) === 0 && (await dlg.locator('input').first().isDisabled()), 'Leitura abre o lançamento da empresa só para ler')
    await dlg.getByRole('button', { name: 'Fechar' }).last().click()
    await page.goto(`${WEB}/financeiro/notas`, { waitUntil: 'networkidle' })
    await page.getByText('Só quem cuida do financeiro abre as notas da equipe').waitFor({ timeout: 8000 })
    check('papeis', page.url().endsWith('/financeiro/notas'), 'Notas fiscais: aviso de quem tem acesso, sem redirecionar')
    await shot(page, 'notas-sem-acesso-light-d1440', false)
    await page.goto(`${WEB}/financeiro/configuracoes`, { waitUntil: 'networkidle' })
    check('papeis', (await page.getByText('Configurações são de quem cuida do financeiro').count()) === 1, 'Configurações: aviso para Leitura')
    check('papeis', bad.length === 0, 'Leitura: sem 401/5xx', bad.join(', '))
    await ctx.close()
  }
  {
    const { ctx, page } = await open('ana', '/financeiro')
    await page.getByText('O Financeiro não está liberado para você').waitFor({ timeout: 8000 })
    check('papeis', (await page.getByRole('link', { name: 'Minhas notas fiscais' }).count()) >= 1, 'sem papel: aviso com o caminho para "Minhas notas fiscais"')
    await shot(page, 'visao-sem-acesso-light-d1440', false)
    await ctx.close()
  }
  {
    // Só a ala (spec central/14, T2.8): a mesma Visão geral, já no Marketing das marcas dele.
    const { ctx, page, bad } = await open('diretoria', '/financeiro', 'd1440', 'light', { company: null })
    await page.locator('[data-testid="marketing-board"]').first().waitFor({ timeout: 10000 })
    check('papeis', (await page.locator('[data-testid="overview-marketing-only"]').count()) === 1, 'só a ala: Visão geral marcada como Marketing')
    check('papeis', (await page.locator('[data-kpi="in"]').count()) === 0 && (await page.locator('[data-kpi="out"]').count()) === 1, 'só a ala: números do Marketing (sem Entradas da empresa)')
    check('papeis', (await page.locator('[data-testid="notes-board"]').count()) === 0, 'só a ala: sem o quadro de notas')
    await shot(page, 'visao-so-marketing-light-d1440', false)
    await page.goto(`${WEB}/financeiro/lancamentos`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="entries-marketing-only"]').waitFor({ timeout: 10000 })
    const rowsAla = await page.locator('[data-entry]').evaluateAll((els) => els.map((e) => e.getAttribute('data-origin')))
    check('papeis', rowsAla.every((o) => o === 'marketing'), 'só a ala: Lançamentos abre e só tem linha de marketing', rowsAla.join(','))
    check('papeis', (await page.locator('[data-filter="origem"]').count()) === 0, 'só a ala: sem o filtro Origem (já é tudo Marketing)')
    await page.goto(`${WEB}/financeiro/notas`, { waitUntil: 'networkidle' })
    await page.getByText('Só quem cuida do financeiro abre as notas da equipe').waitFor({ timeout: 8000 })
    check('papeis', true, 'só a ala: Notas fiscais seguem fechadas')
    check('papeis', bad.length === 0, 'só a ala: sem 401/5xx', bad.join(', '))
    await ctx.close()
  }
}

async function partErro() {
  section('erro: API fora do ar')
  for (const [route, frag, wait] of [
    ['/financeiro', '/finance/me', '[data-testid="kpis"]'],
    [`/financeiro/lancamentos?empresas=${C.pet}`, '/finance/entries', '[data-entry]'],
    ['/notas-fiscais', '/finance/my-notes', '[data-testid="send-note"]'],
  ]) {
    let down = true
    const { ctx, page } = await open('nicolas', route, 'd1440', 'light', {
      before: (p) => p.route(`${API}/**`, (r) => (down && r.request().url().includes(frag) ? r.abort('connectionrefused') : r.continue())),
    })
    const err = page.locator('[data-testid="load-error"]')
    await err.first().waitFor({ timeout: 15000 })
    check('erro', (await err.first().getByRole('button', { name: 'Tentar de novo' }).count()) === 1, `${route}: estado de erro com "Tentar de novo"`)
    if (route === '/financeiro') await shot(page, 'erro-api-fora-light-d1440', false)
    down = false
    await err.first().getByRole('button', { name: 'Tentar de novo' }).click()
    await page.locator(wait).first().waitFor({ timeout: 10000 })
    check('erro', (await err.count()) === 0, `${route}: "Tentar de novo" volta a carregar`)
    await ctx.close()
  }
}

async function partCelular() {
  section('celular: 375 px')
  for (const route of [`/financeiro?empresas=${C.pet}`, `/financeiro/lancamentos?empresas=${C.pet}`, `/financeiro/lancamentos?aba=recorrentes`, `/financeiro/orcamento?empresas=${C.pet}`, `/financeiro/orcamento?aba=ano&empresas=${C.pet}`, `/financeiro/notas`, `/financeiro/configuracoes?empresas=${C.pet}`, '/financeiro/lancamentos?origem=marketing']) {
    const { ctx, page, bad, errors } = await open('nicolas', route, 'm375')
    await page.waitForTimeout(600)
    const sw = await sideScroll(page)
    check('celular', sw.doc <= 375 && sw.main <= 1, `${route}: sem rolagem lateral da página`, JSON.stringify(sw))
    const small = await page.evaluate(() => {
      const out = []
      for (const el of document.querySelectorAll('.fm-page button, .fm-page a.mk-btn, .fm-page [role="combobox"]')) {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue
        if (el.closest('table, .fbv-table, .fyv-table, .mb-plot, .fin-scroll')) continue
        if (r.height < 43.5) out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)} ${Math.round(r.height)}`)
      }
      return out
    })
    check('celular', small.length === 0, `${route}: alvos de toque com 44 px`, small.join(' | '))
    check('celular', bad.length === 0 && errors.length === 0, `${route}: sem 401/5xx nem erro de página`, [...bad, ...errors].join(', '))
    await ctx.close()
  }
}

async function partPrints() {
  section('prints: 9 telas x claro/escuro x 375/768/1440')
  const screens = [
    ['visao', `/financeiro?empresas=${C.pet}`],
    ['lancamentos', `/financeiro/lancamentos?empresas=${C.pet}`],
    ['recorrentes', '/financeiro/lancamentos?aba=recorrentes'],
    ['orcamento', `/financeiro/orcamento?empresas=${C.pet}`],
    ['ano', `/financeiro/orcamento?aba=ano&empresas=${C.pet}`],
    ['notas', `/financeiro/notas?empresas=${C.pet}`],
    // A área Marketing saiu (spec central/14): o print é Lançamentos com a origem Marketing.
    ['marketing', '/financeiro/lancamentos?origem=marketing'],
    ['configuracoes', `/financeiro/configuracoes?empresas=${C.pet}`],
    ['minhas-notas', '/notas-fiscais'],
  ]
  let n = 0
  for (const theme of ['light', 'dark']) {
    for (const vp of ['m375', 't768', 'd1440']) {
      for (const [name, route] of screens) {
        const { ctx, page, errors } = await open(name === 'minhas-notas' ? 'ana' : 'nicolas', route, vp, theme)
        await page.waitForTimeout(500)
        await shot(page, `${name}-${theme}-${vp}`)
        if (errors.length) check('prints', false, `${name} ${theme} ${vp}: erro de página`, errors.join(' | '))
        n++
        await ctx.close()
      }
    }
  }
  check('prints', n === 54, `54 prints em ${path.relative(process.cwd(), SHOTS) || SHOTS}`, n)
}

;(async () => {
  await db.connect()
  try {
    for (const who of ['nicolas', 'leticia', 'marcel', 'luis', 'ana', 'diretoria']) await login(who)
    await setup()
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    if (want('visao')) await partVisao()
    if (want('lanc')) await partLanc()
    if (want('recor')) await partRecor()
    if (want('orc')) await partOrc()
    if (want('ano')) await partAno()
    if (want('config')) await partConfig()
    if (want('papeis')) await partPapeis()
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
