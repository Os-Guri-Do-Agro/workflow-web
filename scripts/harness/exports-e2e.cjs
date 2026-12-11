// Planilhas do financeiro (spec docs/specs/2026/q4/q4-3/central/17-planilhas-com-evolucao.md)
// de ponta a ponta: baixa pela TELA "Este período" e "Todos os meses" em
// Lançamentos, Horas por empresa, Orçamento (aba Ano) e Notas fiscais, abre
// cada arquivo (zip + XML) e confere as abas e números de cada uma contra o banco.
// Confere também quem NÃO pode baixar (Leitor sem notas, pessoa sem papel).
//
// Uso (Git Bash, a partir de scripts/harness):
//   PGPORT=55442 HARNESS_DB=wf_wave API=http://127.0.0.1:3661 WEB=http://localhost:5361 node exports-e2e.cjs
// Os arquivos baixados ficam em SHOTS (padrão prints/exports) para abrir no Excel.
// Apaga o financeiro do banco no começo (como o finance-e2e): rode num banco do grupo financeiro.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const pg = require('pg')

const API = process.env.API ?? 'http://127.0.0.1:3661'
const WEB = process.env.WEB ?? 'http://localhost:5361'
const DB = process.env.HARNESS_DB ?? 'wf_wave'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'exports')
fs.mkdirSync(SHOTS, { recursive: true })

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const C = seed.companies
const U = seed.users

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra !== '' ? ' :: ' + String(extra).slice(0, 300) : ''}`
  results.push({ ok, line })
  console.log(line)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = ymd(new Date())
const MONTH = TODAY.slice(0, 7)
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 7)
}

// ── Zip e XML mínimos (o .xlsx é um zip de XML) ──────────────────────────────
function unzip(buf) {
  let eocd = buf.length - 22
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--
  if (eocd < 0) throw new Error('zip sem diretório central')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const files = {}
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10)
    const csize = buf.readUInt32LE(p + 20)
    const nlen = buf.readUInt16LE(p + 28)
    const elen = buf.readUInt16LE(p + 30)
    const clen = buf.readUInt16LE(p + 32)
    const off = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nlen)
    const lnlen = buf.readUInt16LE(off + 26)
    const lelen = buf.readUInt16LE(off + 28)
    const data = buf.subarray(off + 30 + lnlen + lelen, off + 30 + lnlen + lelen + csize)
    files[name] = (method === 8 ? zlib.inflateRawSync(data) : data).toString('utf8')
    p += 46 + nlen + elen + clen
  }
  return files
}
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
function workbook(buf) {
  const f = unzip(buf)
  const names = [...f['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map((m) => unxml(m[1]))
  const strings = [...(f['xl/sharedStrings.xml'] ?? '').matchAll(/<si>(.*?)<\/si>/gs)].map((m) =>
    unxml([...m[1].matchAll(/<t[^>]*>(.*?)<\/t>/gs)].map((t) => t[1]).join('')),
  )
  const sheets = names.map((name, i) => {
    const xml = f[`xl/worksheets/sheet${i + 1}.xml`] ?? ''
    const cells = {}
    for (const m of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const v = /<v>(.*?)<\/v>/s.exec(m[3] ?? '')?.[1]
      if (v === undefined) continue
      cells[m[1]] = / t="s"/.test(m[2]) ? strings[Number(v)] : Number(v)
    }
    return { name, xml, cells }
  })
  return { names, sheets, files: f }
}
/** Todos os textos de uma aba (para achar rótulo) e o valor da célula à direita dele na mesma linha. */
function rowOf(sheet, label) {
  const ref = Object.keys(sheet.cells).find((k) => sheet.cells[k] === label)
  if (!ref) return null
  const row = ref.replace(/^[A-Z]+/, '')
  return Object.fromEntries(Object.entries(sheet.cells).filter(([k]) => k.replace(/^[A-Z]+/, '') === row))
}

// ── API e banco ─────────────────────────────────────────────────────────────
const tok = {}
const IP = { nicolas: 61, leticia: 62, ana: 63 }
async function login(who) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.61.0.${IP[who]}` },
    body: JSON.stringify({ email: `${who}@nevo.test`, password: 'nevo1234' }),
  }).then((x) => x.json())
  if (!r.accessToken) throw new Error(`login ${who}: ${JSON.stringify(r)}`)
  tok[who] = r.accessToken
}
async function api(who, method, route, body) {
  const r = await fetch(API + route, {
    method,
    headers: { authorization: `Bearer ${tok[who]}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  let data = null
  try {
    data = await r.json()
  } catch {}
  return { status: r.status, data }
}
const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })

async function setup() {
  for (const t of ['FinanceFile', 'FinanceEntry', 'FiscalNote', 'FinanceRecurring', 'FinanceBudget', 'FinanceLog', 'FinanceReminder', 'FinanceSettings', 'FinanceMember']) {
    await db.query(`DELETE FROM "${t}"`)
  }
  const put = (company, user, body) => api('nicolas', 'PUT', `/finance/c/${company}/members/${user}`, body)
  const r = await put(C.pet, U.nicolas, { financeRole: 'MANAGER' })
  if (r.status >= 300) throw new Error(`bootstrap: ${r.status} ${JSON.stringify(r.data)}`)
  await put(C.nevo, U.nicolas, { financeRole: 'MANAGER' })
  await put(C.pet, U.leticia, { financeRole: 'VIEWER' })
  await put(C.pet, U.ana, { sendsInvoice: true, invoiceDueDay: 10, expectedAmountCents: 380000 })
  await api('ana', 'POST', `/finance/my-invoice-requests/${C.pet}/accept`)
  // O combinado da Ana começou há 100 dias (o início é o histórico do aceite): as
  // competências fechadas desde então sem nota viram "Falta" na planilha.
  await db.query(`UPDATE "FinanceLog" SET "createdAt" = now() - interval '100 days' WHERE "entityType"='member' AND "entityId"=$1 AND verb IN ('invoice_on','invoice_accepted')`, [U.ana])
  await db.query(`UPDATE "FinanceMember" SET "createdAt" = now() - interval '100 days' WHERE "userId"=$1 AND "companyId"=$2`, [U.ana, C.pet])
  const entry = async (body) => {
    const res = await api('nicolas', 'POST', '/finance/entries', body)
    if (res.status >= 300) throw new Error(`entry ${body.description}: ${res.status} ${JSON.stringify(res.data)}`)
  }
  // Quatro meses: três para trás e o atual, com valores que dá para conferir de cabeça.
  for (const back of [3, 2, 1, 0]) {
    const m = addMonths(MONTH, -back)
    await entry({ companyId: C.pet, kind: 'INCOME', date: `${m}-05`, description: `EXP Receita ${m}`, amountCents: 1000000 + back * 100000, category: 'Vendas', status: 'PAID', paidAt: `${m}-05` })
    await entry({ companyId: C.pet, kind: 'EXPENSE', date: `${m}-08`, description: `EXP Folha ${m}`, amountCents: 400000 + back * 50000, category: 'Pessoas e prestadores', status: 'PAID', paidAt: `${m}-08` })
    await entry({ companyId: C.nevo, kind: 'EXPENSE', date: `${m}-09`, description: `EXP Figma ${m}`, amountCents: 25000, category: 'Ferramentas e assinaturas', status: 'PAID', paidAt: `${m}-09` })
  }
  await api('nicolas', 'PUT', '/finance/budgets', { companyId: C.pet, month: MONTH, category: 'Pessoas e prestadores', amountCents: 500000 })
}

// ── Tela ────────────────────────────────────────────────────────────────────
let browser
async function open(who, route) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce', acceptDownloads: true })
  await ctx.addInitScript(
    ([t, c]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', 'finance')
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
    },
    [tok[who], C.pet],
  )
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.goto(WEB + route, { waitUntil: 'domcontentloaded' })
  await sleep(2500)
  return page
}
/** Clica e devolve o arquivo baixado (nome sugerido e o conteúdo). */
async function download(page, clickFn, saveAs) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), clickFn()])
  const file = path.join(SHOTS, saveAs)
  await dl.saveAs(file)
  return { name: dl.suggestedFilename(), buf: fs.readFileSync(file) }
}
async function fromMenu(page, menuId, itemId, saveAs) {
  return download(
    page,
    async () => {
      await page.locator(`[data-testid="${menuId}"]`).first().click()
      await page.locator(`[data-testid="${itemId}"]`).first().click()
    },
    saveAs,
  )
}
const hasEmDash = (wb) => Object.values(wb.files).some((x) => typeof x === 'string' && x.includes('—'))

;(async () => {
  await db.connect()
  for (const who of ['nicolas', 'leticia', 'ana']) await login(who)
  await setup()
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true })
  try {
    // Lançamentos
    const p1 = await open('nicolas', '/financeiro/lancamentos')
    const per = await download(p1, () => p1.locator('[data-testid="export-xlsx"]').first().click(), 'periodo.xlsx')
    const wbPer = workbook(per.buf)
    check('lançamentos: "Excel" baixa o período (Resumo + Lançamentos)', wbPer.names.includes('Lançamentos') && wbPer.names.includes('Resumo'), wbPer.names.join(', '))
    const hist = await fromMenu(p1, 'export-xlsx-menu', 'export-xlsx-history', 'todos-os-meses.xlsx')
    const wb = workbook(hist.buf)
    check('lançamentos: "Todos os meses" tem as abas da evolução', ['Resumo', 'Saídas por categoria', 'Entradas por categoria', 'Por empresa', 'Orçado x realizado', 'Lançamentos'].every((n) => wb.names.includes(n)), wb.names.join(', '))
    const resumo = wb.sheets.find((s) => s.name === 'Resumo')
    const meses = Object.values(resumo?.cells ?? {}).filter((v) => typeof v === 'string' && /^[A-Z][a-z]{2}\/\d{4}$/.test(v))
    check('lançamentos: o Resumo tem uma linha por mês (4 meses)', new Set(meses).size >= 4, meses.join(' '))
    const total = rowOf(resumo, 'Total')
    const sums = await db.query(`SELECT kind, sum("amountCents")::bigint AS c FROM "FinanceEntry" WHERE "deletedAt" IS NULL AND status = 'PAID' GROUP BY kind`)
    const paid = Object.fromEntries(sums.rows.map((r) => [r.kind, Number(r.c) / 100]))
    const nums = Object.values(total ?? {}).filter((v) => typeof v === 'number')
    check('lançamentos: total de entradas do Resumo bate com o banco', nums.some((v) => Math.abs(v - paid.INCOME) < 0.01), `banco ${paid.INCOME} | linha ${nums.join(' ')}`)
    check('lançamentos: total de saídas do Resumo bate com o banco', nums.some((v) => Math.abs(v - paid.EXPENSE) < 0.01), `banco ${paid.EXPENSE} | linha ${nums.join(' ')}`)
    check('lançamentos: nome do arquivo diz que é a evolução', /\.xlsx$/.test(hist.name) && hist.name !== per.name, `${per.name} | ${hist.name}`)
    check('lançamentos: nenhum travessão dentro da planilha', !hasEmDash(wb) && !hasEmDash(wbPer))
    check('lançamentos: sem erro de página', p1.errors.length === 0, p1.errors.join(' | '))
    await p1.context().close()

    // Horas
    const p2 = await open('nicolas', '/financeiro/horas')
    const h = await fromMenu(p2, 'hours-export-menu', 'hours-export-history', 'horas-todos.xlsx')
    const wbH = workbook(h.buf)
    check('horas: "Todos os meses" baixa com o Resumo', wbH.names[0] === 'Resumo', wbH.names.join(', '))
    await p2.context().close()

    // Orçamento, aba Ano
    const p3 = await open('nicolas', '/financeiro/orcamento?aba=ano')
    const y = await fromMenu(p3, 'year-export-menu', 'year-export-all', 'ano-todos.xlsx')
    const wbY = workbook(y.buf)
    check('ano: "Todos os meses" baixa a evolução', wbY.names.includes('Resumo') && wbY.names.includes('Saídas por categoria'), wbY.names.join(', '))
    await p3.context().close()

    // Notas fiscais
    const p4 = await open('nicolas', '/financeiro/notas')
    const n = await fromMenu(p4, 'notes-export-menu', 'notes-export-all', 'notas-todas.xlsx')
    const wbN = workbook(n.buf)
    check('notas: "Todos os meses" baixa Resumo e Notas', wbN.names.includes('Resumo') && wbN.names.includes('Notas'), wbN.names.join(', '))
    const temAna = Object.values(wbN.sheets[0].cells).some((v) => typeof v === 'string' && /Ana/.test(v))
    const falta = Object.values(wbN.sheets[0].cells).filter((v) => v === 'Falta').length
    check('notas: quem envia nota e não mandou aparece no Resumo com "Falta"', temAna && falta >= 2, `Ana ${temAna}, Falta ${falta}`)
    await p4.context().close()

    // Acesso
    const from = addMonths(MONTH, -3)
    const a1 = await fetch(`${API}/finance/notes/export.xlsx?from=${from}&to=${MONTH}`, { headers: { authorization: `Bearer ${tok.leticia}` } })
    check('acesso: Leitor não baixa a planilha das notas da equipe', a1.status === 404 || a1.status === 403, a1.status)
    const a2 = await fetch(`${API}/finance/export-history.xlsx`, { headers: { authorization: `Bearer ${tok.leticia}` } })
    check('acesso: Leitor baixa a evolução (lê o livro)', a2.status === 200, a2.status)
    // Contrato do livro (igual ao export do período): sem papel e sem empresa pedida, a planilha
    // sai sem nenhum lançamento; pedindo a empresa, 404 (a API não confirma o que existe).
    const a3 = await fetch(`${API}/finance/export-history.xlsx`, { headers: { authorization: `Bearer ${tok.ana}` } })
    const vazio = a3.status === 200 ? workbook(Buffer.from(await a3.arrayBuffer())) : null
    const linhasAna = vazio?.sheets.find((s) => s.name === 'Lançamentos')?.cells ?? {}
    const semDado = !Object.values(linhasAna).some((v) => typeof v === 'string' && v.startsWith('EXP '))
    check('acesso: sem papel no financeiro, a evolução sai sem nenhum lançamento', a3.status === 200 && semDado, a3.status)
    const a4 = await fetch(`${API}/finance/export-history.xlsx?companyIds=${C.pet}`, { headers: { authorization: `Bearer ${tok.ana}` } })
    check('acesso: sem papel, pedir a empresa dá 404', a4.status === 404, a4.status)
  } finally {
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
