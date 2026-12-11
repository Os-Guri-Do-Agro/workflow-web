// Notas fiscais por pessoa, pela tela: spec docs/specs/2026/q4/q4-3/central/02-financeiro-e-notas.md
// (telas 6 e 9 e os AC de nota). Edge headless, API real, banco do harness.
//   envio     Ana (WORKER, sem papel) no CELULAR: "Esperado de você", aviso da empresa sem responsável,
//             folha cheia, upload direto assinado com progresso até "pronto", .exe renomeado para .pdf
//             recusado pelo servidor sem perder o formulário, .txt e 6 arquivos recusados na tela,
//             envio = Enviada, aviso no sino do Responsável com OUTRA empresa ativa, competência repetida
//   equipe    Nicolas (Responsável) no desktop: esperadas x recebidas com quem falta, painel com o
//             arquivo, combinado x valor, Devolver com motivo (sino da Ana com o motivo)
//   corrigir  Ana corrige e reenvia a devolvida (status volta a Enviada)
//   pagar     Conferir, Marcar paga em data: lançamento de saída PAID na categoria configurada e ligado
//             à nota (aparece em Lançamentos); Desfazer: o lançamento some e a nota volta a Conferida
//   lote      seleção: Conferir, Marcar pagas com data e baixar o zip (nomes AAAA-MM - Pessoa - Empresa)
//   acesso    Leitura e quem é de fora: 404 na nota e no download do arquivo
//   prints    celular e desktop, claro e escuro, em prints/finance/
//
// Uso: PGPORT=55442 API=http://127.0.0.1:3701 WEB=http://localhost:5301 HARNESS_DB=wf_finweb node fiscal-notes-e2e.cjs
// Escreve só no banco do harness: zera as tabelas do financeiro no começo.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const zlib = require('node:zlib')
const pg = require('pg')
const { pickOption } = require('./app-select.cjs')

const API = process.env.API ?? 'http://127.0.0.1:3701'
const WEB = process.env.WEB ?? 'http://localhost:5301'
const DB = process.env.HARNESS_DB ?? 'wf_finweb'
const PGPORT = process.env.PGPORT ?? '55432'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'finance')
const FILES = path.join(os.tmpdir(), `nevo-fiscal-e2e-${DB}`)
fs.mkdirSync(SHOTS, { recursive: true })
fs.mkdirSync(FILES, { recursive: true })

const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const C = seed.companies
const U = seed.users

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

const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = ymd(new Date())
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}
const PREV = addMonths(TODAY.slice(0, 7), -1)
/** Como os campos de data e de mês do app mostram (e aceitam digitado): dd/mm/aaaa e mm/aaaa. */
const dateTyped = (ymdValue) => ymdValue.split('-').reverse().join('/')
const monthTyped = (ym) => `${ym.slice(5, 7)}/${ym.slice(0, 4)}`
const MONTHS =['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
const monthTitle = (ym) => {
  const s = `${MONTHS[Number(ym.slice(5, 7)) - 1]} de ${ym.slice(0, 4)}`
  return s[0].toUpperCase() + s.slice(1)
}
const txt = async (loc) => (await loc.innerText()).replace(/ /g, ' ')

// ── API ─────────────────────────────────────────────────────────────────────
const tok = {}
const TOKEN_CACHE = path.join(FILES, 'tokens.json')
let cached = {}
try {
  cached = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'))
} catch {
  cached = {}
}
const WHO_IP = { nicolas: 1, leticia: 2, marcel: 3, luis: 4, ana: 5 }
const xff = (who) => ({ 'x-forwarded-for': `10.42.0.${WHO_IP[who] ?? 9}` })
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
  const ct = r.headers.get('content-type') ?? ''
  let data = null
  if (ct.includes('json')) data = await r.json()
  else data = Buffer.from(await r.arrayBuffer())
  return { status: r.status, data, headers: r.headers }
}
const inbox = async (who, companyId) => {
  const r = await api(who, 'GET', '/inbox', undefined, { 'x-company-id': companyId })
  return Array.isArray(r.data) ? r.data : (r.data?.items ?? [])
}
/** Envio de arquivo pela API, o mesmo caminho da tela: upload-url, PUT direto, confirm. */
async function upload(who, companyId, name, mimeType, bytes) {
  const t = await api(who, 'POST', '/finance/my-notes/upload-url', { companyId, name, mimeType, size: bytes.length })
  if (t.status >= 300) throw new Error(`upload-url ${t.status} ${JSON.stringify(t.data)}`)
  const put = await fetch(t.data.uploadUrl, { method: 'PUT', headers: { 'content-type': mimeType, ...(t.data.headers ?? {}) }, body: bytes })
  if (!put.ok) throw new Error(`PUT ${put.status}`)
  const c = await api(who, 'POST', `/finance/files/${t.data.fileId}/confirm`)
  if (c.status >= 300) throw new Error(`confirm ${c.status} ${JSON.stringify(c.data)}`)
  return t.data.fileId
}
function pdfBytes(label) {
  return Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\n% ${label} ${crypto.randomBytes(16).toString('hex')}\ntrailer<</Root 1 0 R>>\n%%EOF\n`, 'latin1')
}
function readZipNames(buf) {
  let end = -1
  for (let i = buf.length - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break }
  if (end < 0) return []
  const count = buf.readUInt16LE(end + 10)
  let p = buf.readUInt32LE(end + 16)
  const out = []
  for (let n = 0; n < count; n++) {
    const nl = buf.readUInt16LE(p + 28)
    const el = buf.readUInt16LE(p + 30)
    const cl = buf.readUInt16LE(p + 32)
    out.push(buf.subarray(p + 46, p + 46 + nl).toString('utf8'))
    p += 46 + nl + el + cl
  }
  void zlib
  return out
}

const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
async function setup() {
  for (const t of ['FinanceFile', 'FinanceEntry', 'FiscalNote', 'FinanceRecurring', 'FinanceBudget', 'FinanceLog', 'FinanceReminder', 'FinanceSettings', 'FinanceMember']) {
    await db.query(`DELETE FROM "${t}"`)
  }
  await db.query(`DELETE FROM "Notification" WHERE type LIKE 'FINANCE_%'`)
  const put = (company, user, body) => api('nicolas', 'PUT', `/finance/c/${company}/members/${user}`, body)
  const r = await put(C.pet, U.nicolas, { financeRole: 'MANAGER' })
  if (r.status >= 300) throw new Error(`bootstrap: ${r.status} ${JSON.stringify(r.data)}`)
  await put(C.pet, U.leticia, { financeRole: 'VIEWER' })
  await put(C.pet, U.ana, { sendsInvoice: true, invoiceDueDay: 28, expectedAmountCents: 380000 })
  await put(C.pet, U.marcel, { sendsInvoice: true, invoiceDueDay: 1, expectedAmountCents: 450000 })
  // Auditoria M2 (10/12): o combinado só vale depois do aceite da própria pessoa.
  for (const who of ['ana', 'marcel']) await api(who, 'POST', `/finance/my-invoice-requests/${C.pet}/accept`)
  // A Nevo Studio fica SEM responsável: a Ana vê o aviso "sua nota fica guardada".
}

// ── Tela ────────────────────────────────────────────────────────────────────
const VP = {
  d1440: { width: 1440, height: 900, mobile: false },
  t768: { width: 768, height: 1024, mobile: true },
  m375: { width: 375, height: 812, mobile: true },
}
let browser
async function open(who, route, vpName = 'd1440', theme = 'light', company = C.pet) {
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
  }, [tok[who], theme, company])
  const page = await ctx.newPage()
  const bad = []
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (res) => {
    const u = res.url()
    if (u.startsWith(API) && (res.status() === 401 || res.status() >= 500)) bad.push(`${res.status()} ${u.replace(API, '')}`)
  })
  await page.goto(WEB + route, { waitUntil: 'networkidle' })
  await page.locator('.fm-page').first().waitFor({ timeout: 15000 })
  await page.waitForTimeout(400)
  return { ctx, page, bad, errors }
}
async function shot(page, name, tall = false) {
  if (tall) {
    const vp = page.viewportSize()
    const h = await page.evaluate(() => {
      const m = document.querySelector('main')
      return Math.max(m ? m.scrollHeight + 80 : 0, document.documentElement.scrollHeight)
    })
    await page.setViewportSize({ width: vp.width, height: Math.min(vp.width < 900 ? 1900 : 2400, Math.max(vp.height, h)) })
    await page.waitForTimeout(300)
    await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
    await page.setViewportSize(vp)
  } else await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}
const myNotes = async () => (await api('ana', 'GET', `/finance/my-notes?year=${PREV.slice(0, 4)}`)).data.items
const S = {} // estado entre as partes

async function partEnvio() {
  section('envio: Ana pelo celular')
  const { ctx, page, bad, errors } = await open('ana', '/notas-fiscais', 'm375')
  const exp = page.locator('[data-testid="expected"]')
  await exp.locator(`[data-status="MISSING"]`).first().waitFor({ timeout: 10000 })
  check('envio', (await txt(exp)).includes(monthTitle(PREV)) && (await txt(exp)).includes('PetJourney'), `"Esperado de você" mostra ${monthTitle(PREV)} da PetJourney`)
  const nm = page.locator('[data-testid="no-manager"]').first()
  check('envio', (await nm.count()) === 1 && (await txt(nm)).includes('Nevo Studio') && (await txt(nm)).includes('fica guardada'), 'aviso: a Nevo Studio ainda não tem ninguém no financeiro')
  await shot(page, 'minhas-notas-esperado-light-m375', true)
  // Enviar pelo "Esperado de você": empresa e competência já vêm escolhidas
  await exp.getByRole('button', { name: new RegExp(`Enviar a nota de ${monthTitle(PREV)} para PetJourney`) }).click()
  const dlg = page.locator('[data-testid="note-dialog"]')
  await dlg.waitFor()
  const box = await page.locator('[role="dialog"]').boundingBox()
  check('envio', box && box.width >= 374 && box.height >= 800, 'no celular o diálogo vira folha cheia', JSON.stringify(box))
  check('envio', (await dlg.locator('[data-month-field] input').inputValue()) === monthTyped(PREV), 'competência já preenchida')
  await dlg.locator('#fnd-amount').fill('3.800,00')
  await dlg.locator('input[inputmode="numeric"]').fill('2026/123')
  // Arquivo de verdade: sobe e fica pronto
  await dlg.locator('.fd-input').setInputFiles({ name: 'nf-novembro.pdf', mimeType: 'application/pdf', buffer: pdfBytes('ana') })
  await dlg.locator('.fd-item[data-status="ready"]').waitFor({ timeout: 15000 })
  check('envio', true, 'PDF sobe direto ao storage e fica pronto (confirmado no servidor)')
  // .exe renomeado: o servidor confere o conteúdo e recusa; o formulário fica
  const exe = Buffer.concat([Buffer.from('MZ\x90\x00\x03\x00\x00\x00', 'latin1'), crypto.randomBytes(2048)])
  await dlg.locator('.fd-input').setInputFiles({ name: 'nota-falsa.pdf', mimeType: 'application/pdf', buffer: exe })
  const bad1 = dlg.locator('.fd-item[data-status="error"]', { hasText: 'nota-falsa.pdf' })
  await bad1.waitFor({ timeout: 15000 })
  const msg1 = await txt(bad1)
  check('envio', /não é PDF|tipo do arquivo não bate|original/i.test(msg1), '.exe renomeado para .pdf: o servidor recusa e a tela mostra a frase', msg1)
  check('envio', (await dlg.locator('#fnd-amount').inputValue()) === '3.800,00', 'o formulário não se perde (valor continua)')
  await shot(page, 'minhas-notas-envio-erro-arquivo-light-m375')
  await bad1.getByRole('button', { name: /Remover/ }).click()
  // Tipo errado na tela, antes de gastar rede
  await dlg.locator('.fd-input').setInputFiles({ name: 'anotacoes.txt', mimeType: 'text/plain', buffer: Buffer.from('oi') })
  check('envio', (await txt(dlg.locator('.fd-item[data-status="error"]', { hasText: 'anotacoes.txt' }))).includes('não é PDF, XML, JPG ou PNG'), '.txt recusado na tela com a frase')
  await dlg.locator('.fd-item', { hasText: 'anotacoes.txt' }).getByRole('button', { name: /Remover/ }).click()
  // Mais de 5
  await dlg.locator('.fd-input').setInputFiles(Array.from({ length: 5 }, (_, i) => ({ name: `extra-${i}.png`, mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...crypto.randomBytes(64)]) })))
  check('envio', (await dlg.locator('.mk-error', { hasText: 'Até 5 arquivos' }).count()) === 1, 'passar de 5 arquivos avisa e deixa de fora')
  await waitFor(async () => (await dlg.locator('.fd-item[data-status="uploading"]').count()) === 0, 15000)
  for (const n of ['extra-0.png', 'extra-1.png', 'extra-2.png', 'extra-3.png']) {
    const it = dlg.locator('.fd-item', { hasText: n })
    if (await it.count()) await it.getByRole('button', { name: /Remover/ }).click()
  }
  check('envio', (await dlg.locator('.fd-item').count()) === 1, 'sobra só a nota')
  await dlg.getByRole('button', { name: 'Enviar nota' }).click()
  await page.locator('[data-status="SENT"][data-note]').first().waitFor({ timeout: 15000 })
  const notes = await myNotes()
  S.ana = notes[0]
  check('envio', notes.length === 1 && S.ana.status === 'SENT' && S.ana.amountCents === 380000 && S.ana.files.length === 1 && S.ana.number === '2026/123', 'nota Enviada com 1 arquivo, valor e número', JSON.stringify(notes.map((n) => [n.status, n.amountCents, n.files.length])))
  const bell = await waitFor(async () => (await inbox('nicolas', C.sentia)).find((n) => n.type === 'FINANCE_NOTE_SENT'), 8000)
  check('envio', !!bell, 'o Responsável recebe o aviso no sino com OUTRA empresa ativa (Sentia)')
  await shot(page, 'minhas-notas-enviada-light-m375', true)
  // Competência repetida e empresa sem responsável, no mesmo diálogo
  await page.locator('[data-testid="send-note"]').click()
  await dlg.waitFor()
  await pickOption(page, dlg.getByRole('combobox', { name: 'Empresa' }), 'PetJourney')
  await dlg.locator('[data-testid="duplicate-warning"]').waitFor({ timeout: 8000 })
  check('envio', (await txt(dlg.locator('[data-testid="duplicate-warning"]'))).includes('Você já enviou uma nota'), 'competência repetida: avisa antes de enviar')
  check('envio', (await dlg.getByRole('button', { name: 'Enviar outra nota' }).count()) === 1, 'o botão diz "Enviar outra nota"')
  await shot(page, 'minhas-notas-repetida-light-m375')
  await pickOption(page, dlg.getByRole('combobox', { name: 'Empresa' }), 'Nevo Studio')
  check('envio', (await dlg.locator('[data-testid="no-manager"]').count()) === 1, 'escolher empresa sem responsável mostra o aviso no diálogo')
  await dlg.getByRole('button', { name: 'Cancelar' }).click()
  const sw = await page.evaluate(() => ({ doc: document.documentElement.scrollWidth, main: (document.querySelector('main')?.scrollWidth ?? 0) - (document.querySelector('main')?.clientWidth ?? 0) }))
  check('envio', sw.doc <= 375 && sw.main <= 1, 'celular sem rolagem lateral', JSON.stringify(sw))
  check('envio', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partEquipe() {
  section('equipe: Responsável confere e devolve')
  // A nota do Marcel (pela API, o mesmo caminho da tela) para o lote depois.
  const f = await upload('marcel', C.pet, 'nf-marcel.pdf', 'application/pdf', pdfBytes('marcel'))
  const m = await api('marcel', 'POST', '/finance/my-notes', { companyId: C.pet, competence: PREV, amountCents: 450000, number: '77', fileIds: [f] })
  S.marcel = m.data
  check('equipe', m.status < 300 && m.data.status === 'SENT', 'nota do Marcel enviada pela API', m.status)
  // A terceira esperada, que falta e está atrasada: a Letícia "passou a enviar nota" há 40 dias
  // (o início do combinado é o histórico invoice_on), com o dia limite 1 já vencido.
  await api('nicolas', 'PUT', `/finance/c/${C.pet}/members/${U.leticia}`, { sendsInvoice: true, invoiceDueDay: 1 })
  await api('leticia', 'POST', `/finance/my-invoice-requests/${C.pet}/accept`)
  await db.query(`UPDATE "FinanceLog" SET "createdAt" = now() - interval '40 days' WHERE "entityType"='member' AND "entityId"=$1 AND verb IN ('invoice_on','invoice_accepted')`, [U.leticia])
  await db.query(`UPDATE "FinanceMember" SET "createdAt" = now() - interval '40 days' WHERE "userId"=$1 AND "companyId"=$2`, [U.leticia, C.pet])
  // Sino na tela, com OUTRA empresa ativa (Sentia): rótulo do financeiro e o clique leva à nota.
  {
    const b = await open('nicolas', '/financeiro', 'd1440', 'light', C.sentia)
    await b.page.locator('.inbox-trigger').first().click()
    const item = b.page.locator('.inbox-item', { hasText: 'Nota fiscal recebida' }).first()
    await item.waitFor({ timeout: 8000 })
    check('equipe', true, 'sino mostra o aviso com o rótulo "Nota fiscal recebida" com outra empresa ativa')
    await item.locator('.inbox-item-main').click()
    // O mais recente é o da nota do Marcel (enviada logo acima); qualquer um dos dois serve.
    await b.page.waitForURL((u) => u.pathname === '/financeiro/notas' && [S.ana.id, S.marcel.id].includes(u.searchParams.get('nota')), { timeout: 8000 })
    await b.page.locator('[data-testid="note-panel"]').waitFor({ timeout: 8000 })
    check('equipe', true, 'clicar no aviso abre a nota no painel')
    await b.ctx.close()
  }
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/notas?empresas=${C.pet}`)
  const board = page.locator('[data-testid="expected-board"]')
  await page.locator(`[data-note="${S.ana.id}"]`).waitFor({ timeout: 10000 })
  const bt = await txt(board)
  check('equipe', /Esperadas\s*3/.test(bt) && /Recebidas\s*2/.test(bt), 'esperadas x recebidas (3 e 2)', bt)
  check('equipe', (await board.locator('[data-testid="missing"] li.is-late', { hasText: 'Letícia' }).count()) === 1, 'quem falta aparece em destaque, atrasada (Letícia)')
  check('equipe', (await page.locator('.fnv-table tbody tr').count()) === 2, 'tabela com as 2 notas')
  await page.locator(`[data-note="${S.ana.id}"]`).click()
  const panel = page.locator('[data-testid="note-panel"]')
  await panel.waitFor()
  check('equipe', page.url().includes(`nota=${S.ana.id}`), 'painel aberto vai para a URL (?nota=)')
  await panel.locator('[data-testid="note-preview"] object, [data-testid="note-preview"] img').first().waitFor({ timeout: 10000 }).catch(() => {})
  check('equipe', (await panel.locator('[data-testid="note-preview"] object, [data-testid="note-preview"] img').count()) === 1, 'painel mostra o arquivo (PDF embutido, URL assinada na hora)')
  check('equipe', (await txt(panel.locator('[data-testid="note-deal"]'))).includes('R$ 3.800,00'), 'painel mostra o valor combinado')
  await shot(page, 'notas-painel-light-d1440')
  // Devolver
  await panel.getByRole('button', { name: 'Devolver' }).click()
  const rd = page.locator('[data-testid="reject-dialog"]')
  await rd.waitFor()
  await rd.getByRole('button', { name: 'Devolver' }).click()
  check('equipe', (await rd.locator('.mk-error').innerText()).includes('pelo menos 5'), 'motivo curto é recusado na tela')
  await rd.locator('textarea').fill('O CNPJ do tomador está errado.')
  await rd.getByRole('button', { name: 'Devolver' }).click()
  await panel.locator('.fm-note--err').waitFor({ timeout: 8000 })
  // Devolver é otimista depois do motivo (spec central/09): espera o servidor.
  const after =
    (await waitFor(async () => {
      const d = (await api('nicolas', 'GET', `/finance/notes/${S.ana.id}`)).data
      return d.status === 'REJECTED' ? d : null
    }, 10000)) ?? (await api('nicolas', 'GET', `/finance/notes/${S.ana.id}`)).data
  check('equipe', after.status === 'REJECTED' && after.rejectReason === 'O CNPJ do tomador está errado.', 'API: nota Devolvida com o motivo')
  check('equipe', (after.log ?? []).length >= 2, 'histórico com envio e devolução', (after.log ?? []).length)
  const bell = await waitFor(async () => (await inbox('ana', C.nevo)).find((n) => n.type === 'FINANCE_NOTE_REJECTED'), 8000)
  check('equipe', bell && `${bell.title ?? ''} ${bell.message ?? bell.body ?? ''}`.includes('CNPJ'), 'a Ana recebe o aviso no sino com o motivo', JSON.stringify(bell))
  check('equipe', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partCorrigir() {
  section('corrigir: Ana corrige e reenvia')
  // Pelo link do aviso (FINANCE_LINKS.myNote): a nota vem destacada.
  const { ctx, page, bad, errors } = await open('ana', `/notas-fiscais?nota=${S.ana.id}`, 'm375')
  const rej = page.locator('[data-testid="rejected-notes"]')
  await rej.waitFor({ timeout: 10000 })
  check('corrigir', (await page.locator(`[data-note="${S.ana.id}"].is-focus`).count()) === 1, 'o link do aviso (?nota=) destaca a nota')
  check('corrigir', (await txt(rej)).includes('O CNPJ do tomador está errado.'), 'devolvida em destaque, com o motivo')
  await shot(page, 'minhas-notas-devolvida-light-m375', true)
  await rej.getByRole('button', { name: 'Corrigir e reenviar' }).click()
  const dlg = page.locator('[data-testid="note-dialog"]')
  await dlg.waitFor()
  check('corrigir', (await txt(dlg)).includes('Motivo da devolução'), 'o diálogo mostra o motivo')
  await dlg.locator('#fnd-amount').fill('3.850,00')
  await dlg.locator('.fd-input').setInputFiles({ name: 'nf-novembro-corrigida.pdf', mimeType: 'application/pdf', buffer: pdfBytes('corrigida') })
  await dlg.locator('.fd-item[data-status="ready"]', { hasText: 'corrigida' }).waitFor({ timeout: 15000 })
  await dlg.locator('.fd-item', { hasText: 'nf-novembro.pdf' }).getByRole('button', { name: /Remover/ }).click()
  await dlg.getByRole('button', { name: 'Reenviar' }).click()
  await waitFor(async () => (await rej.count()) === 0, 10000)
  const n = (await myNotes()).find((x) => x.id === S.ana.id)
  check('corrigir', n && n.status === 'SENT' && n.amountCents === 385000 && n.files.length === 1 && n.files[0].name.includes('corrigida'), 'reenviada: volta a Enviada com o valor e o arquivo novos', JSON.stringify(n && [n.status, n.amountCents, n.files.map((f) => f.name)]))
  check('corrigir', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partPagar() {
  section('pagar: conferir, pagar e desfazer')
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/notas?empresas=${C.pet}&nota=${S.ana.id}`)
  const panel = page.locator('[data-testid="note-panel"]')
  await panel.getByRole('button', { name: 'Conferir' }).click()
  await panel.getByRole('button', { name: 'Marcar paga' }).waitFor({ timeout: 8000 })
  const approvedNow = await waitFor(async () => (await api('nicolas', 'GET', `/finance/notes/${S.ana.id}`)).data.status === 'APPROVED', 10000)
  check('pagar', !!approvedNow, 'Conferir: nota Conferida')
  await panel.getByRole('button', { name: 'Marcar paga' }).click()
  const pd = page.locator('[data-testid="pay-dialog"]')
  await pd.waitFor()
  const paidAt = TODAY
  await pd.locator('[data-date-field] input').fill(dateTyped(paidAt))
  await pd.getByRole('button', { name: 'Marcar paga' }).click()
  await panel.locator('[data-testid="note-entry"]').waitFor({ timeout: 8000 })
  // A tela é otimista (spec central/09, X2): mostra Paga antes da API responder; espera o servidor.
  const paid =
    (await waitFor(async () => {
      const d = (await api('nicolas', 'GET', `/finance/notes/${S.ana.id}`)).data
      return d.status === 'PAID' && d.entry ? d : null
    }, 10000)) ?? (await api('nicolas', 'GET', `/finance/notes/${S.ana.id}`)).data
  check('pagar', paid.status === 'PAID' && paid.paidAt === paidAt && !!paid.entry, 'nota Paga com a data e o lançamento ligado')
  const entries = (await api('nicolas', 'GET', `/finance/entries?companyIds=${C.pet}&from=${paidAt.slice(0, 7)}-01&to=${paidAt.slice(0, 7)}-31`)).data.items
  const e = entries.find((x) => x.fiscalNoteId === S.ana.id)
  check('pagar', e && e.kind === 'EXPENSE' && e.status === 'PAID' && e.amountCents === 385000 && e.category === 'Pessoas e prestadores', 'lançamento de saída PAID, valor da nota, categoria configurada', JSON.stringify(e))
  await shot(page, 'notas-paga-light-d1440')
  // Lançamentos mostram a nota
  await panel.getByRole('link', { name: 'Ver lançamento' }).click()
  await page.locator('[data-entry]', { hasText: 'Nota de Ana' }).waitFor({ timeout: 10000 })
  check('pagar', true, '"Ver lançamento" abre Lançamentos com a saída da nota')
  await page.locator('[data-entry]', { hasText: 'Nota de Ana' }).click()
  const ed = page.locator('[data-testid="entry-dialog"]')
  await ed.waitFor()
  check('pagar', (await txt(ed)).includes('Pagamento da nota fiscal de Ana') && (await ed.locator('#fed-amount').isDisabled()), 'lançamento da nota: valor travado e link para a nota')
  check('pagar', (await ed.getByRole('button', { name: 'Lixeira' }).count()) === 0, 'lançamento da nota não vai para a lixeira pela tela')
  await ed.getByRole('button', { name: 'Cancelar' }).click()
  // Desfazer
  await page.goto(`${WEB}/financeiro/notas?empresas=${C.pet}&nota=${S.ana.id}`, { waitUntil: 'networkidle' })
  await panel.getByRole('button', { name: 'Desfazer pagamento' }).click()
  await panel.getByRole('button', { name: 'Marcar paga' }).waitFor({ timeout: 8000 })
  // Otimista também: espera o servidor desfazer.
  const undone =
    (await waitFor(async () => {
      const d = (await api('nicolas', 'GET', `/finance/notes/${S.ana.id}`)).data
      return d.status === 'APPROVED' ? d : null
    }, 10000)) ?? (await api('nicolas', 'GET', `/finance/notes/${S.ana.id}`)).data
  const left = (await api('nicolas', 'GET', `/finance/entries?companyIds=${C.pet}&from=${paidAt.slice(0, 7)}-01&to=${paidAt.slice(0, 7)}-31`)).data.items.filter((x) => x.fiscalNoteId === S.ana.id)
  check('pagar', undone.status === 'APPROVED' && left.length === 0, 'Desfazer: o lançamento some e a nota volta a Conferida')
  check('pagar', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partLote() {
  section('lote: conferir, pagar e zip')
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/notas?empresas=${C.pet}`)
  await page.locator(`[data-note="${S.marcel.id}"]`).waitFor({ timeout: 10000 })
  await page.getByRole('checkbox', { name: 'Selecionar todas' }).check()
  const bulk = page.locator('[data-testid="notes-bulk"]')
  check('lote', (await txt(bulk)).includes('2 notas selecionadas'), 'selecionar todas')
  await bulk.getByRole('button', { name: 'Conferir' }).click()
  await waitFor(async () => (await api('nicolas', 'GET', `/finance/notes/${S.marcel.id}`)).data.status === 'APPROVED', 8000)
  check('lote', (await api('nicolas', 'GET', `/finance/notes/${S.marcel.id}`)).data.status === 'APPROVED', 'lote: a Enviada fica Conferida (a já conferida fica de fora)')
  await page.waitForTimeout(500)
  await page.getByRole('checkbox', { name: 'Selecionar todas' }).check()
  await bulk.getByRole('button', { name: 'Marcar pagas' }).click()
  const pd = page.locator('[data-testid="pay-dialog"]')
  await pd.waitFor()
  await pd.getByRole('button', { name: 'Marcar pagas' }).click()
  await waitFor(async () => (await api('nicolas', 'GET', `/finance/notes/${S.marcel.id}`)).data.status === 'PAID', 8000)
  const both = await Promise.all([S.ana.id, S.marcel.id].map(async (id) => (await api('nicolas', 'GET', `/finance/notes/${id}`)).data.status))
  check('lote', both.every((s) => s === 'PAID'), 'lote: as duas pagas com a data', both.join(','))
  await page.waitForTimeout(400)
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: /Baixar todas/ }).click()])
  const zp = path.join(FILES, dl.suggestedFilename())
  await dl.saveAs(zp)
  const buf = fs.readFileSync(zp)
  const names = readZipNames(buf)
  check('lote', buf.subarray(0, 2).toString('latin1') === 'PK' && names.length === 2, 'zip baixado com os 2 arquivos', names.join(' | '))
  check('lote', names.every((n) => n.startsWith(`${PREV} - `) && n.includes('PetJourney')), 'nomes AAAA-MM - Pessoa - Empresa', names.join(' | '))
  await shot(page, 'notas-lote-light-d1440')
  check('lote', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partAcesso() {
  section('acesso: quem não deve, não vê')
  const fileId = S.marcel.files?.[0]?.id
  for (const who of ['leticia', 'luis']) {
    const n = await api(who, 'GET', `/finance/notes/${S.marcel.id}`)
    check('acesso', n.status === 404, `${who}: GET da nota = 404`, n.status)
    const d = await api(who, 'GET', `/finance/files/${fileId}/download`)
    check('acesso', d.status === 404, `${who}: download do arquivo da nota = 404`, d.status)
  }
  const own = await api('marcel', 'GET', `/finance/notes/${S.marcel.id}`)
  check('acesso', own.status === 200 && own.data.financeNotes === undefined, 'dono abre a própria nota sem a observação interna')
}

async function partPrints() {
  section('prints: notas, claro e escuro')
  for (const theme of ['light', 'dark']) {
    for (const vp of ['m375', 't768', 'd1440']) {
      {
        const { ctx, page } = await open('ana', '/notas-fiscais', vp, theme)
        await page.waitForTimeout(400)
        await shot(page, `fluxo-minhas-notas-${theme}-${vp}`, true)
        await page.locator('[data-testid="send-note"]').click()
        await page.locator('[data-testid="note-dialog"]').waitFor()
        await page.waitForTimeout(300)
        await shot(page, `fluxo-enviar-nota-${theme}-${vp}`)
        await ctx.close()
      }
      {
        const { ctx, page } = await open('nicolas', `/financeiro/notas?empresas=${C.pet}&nota=${S.marcel.id}`, vp, theme)
        await page.locator('[data-testid="note-panel"]').waitFor()
        await page.waitForTimeout(500)
        await shot(page, `fluxo-notas-equipe-painel-${theme}-${vp}`)
        await ctx.close()
      }
    }
  }
  check('prints', true, '18 prints do fluxo de notas em prints/finance')
}

;(async () => {
  await db.connect()
  try {
    for (const who of ['nicolas', 'leticia', 'marcel', 'luis', 'ana']) await login(who)
    await setup()
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    await partEnvio()
    await partEquipe()
    await partCorrigir()
    await partPagar()
    await partLote()
    await partAcesso()
    if (process.env.PRINTS !== '0') await partPrints()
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
