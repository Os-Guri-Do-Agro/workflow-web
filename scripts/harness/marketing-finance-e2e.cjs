// Dinheiro do Marketing no livro único do Financeiro, de ponta a ponta: API e tela.
// Spec: docs/specs/2026/q4/q4-3/central/14-financeiro-um-lugar-so.md (Parte 2, U1 a U14, T2.7 e T2.8).
//
// Antes (spec 02, F13) a ala tinha um segundo financeiro em /financeiro/marketing, com tabelas
// próprias. Agora o gasto da ala é FinanceEntry da empresa da marca (`marketingGroupId`), e a
// área separada saiu: /financeiro/marketing redireciona para Lançamentos com `?origem=marketing`.
// O que este roteiro prova, pela API e pela tela:
//   ala        lançar pela API da ala (fachada, U9) e ver o mesmo lançamento no Financeiro, com o
//              selo da campanha; lançar no Financeiro com campanha e ver na campanha e na ala
//   regras     vínculo de outra marca e categoria fora da lista: 400; o Responsável põe e tira do
//              Marketing; quem só tem a ala não tira
//   meta       lançamento da Meta (sourceKey) não duplica (índice único) e não muda valor nem data
//   somas      Visão geral = soma do livro (o Marketing é recorte, nunca somado de novo); o
//              resumo da ala bate com a origem Marketing do Financeiro
//   lixeira    lixeira com Desfazer (API e tela) e a regra do Editor da ala (só o que criou)
//   exportar   Excel do Financeiro com Origem e Campanha (openpyxl), PDF e zip das notas da ala
//              (bytes conferidos, .NET abre o zip), e os botões da tela única
//   acesso     Visualizador da ala e freelancer não veem lançamento da empresa (404 e ausente da
//              lista); `viewerSeesFinance = false` tira o acesso; quem é de fora não vê nada
//   telas      Lançamentos com filtro Origem, "Sem nota", diálogo com a seção Marketing, Meta
//              travada, notas da ala junto dos anexos, Orçamento com o bloco Marketing, Visão
//              geral com "Marketing no mês por marca", quem só tem a ala (T2.8), celular 375
//   acabamento lançamento rápido (Enter grava, a linha aparece antes da resposta, a recusa da
//              API some com a frase; ala grava de marketing, Responsável da empresa ou de
//              marketing pela Origem) e nota solta na linha (realce, nota da ala no marketing,
//              anexo do financeiro na empresa, "sem nota" some, tipo errado avisa, botão
//              "Anexar nota"); o menu do Financeiro na moldura de quem só tem a ala
//   redireciona /financeiro/marketing e /marketing/financeiro (mês, grupo, marca e filtros) e o
//              link "Abrir no Financeiro" da campanha
//   teto       5.001 lançamentos de marketing num mês: 400 no Excel e PDF da ala, 413 no Excel do
//              Financeiro (e a frase no aviso da tela); com 5.000 o arquivo sai
//
// Uso: PGPORT=55442 API=... WEB=... HARNESS_DB=wf_m3a node marketing-finance-e2e.cjs [pasta-das-capturas]
//   env API, WEB, HARNESS_DB, HARNESS_SEED (seed-marketing-out.<db>.json), PGPORT,
//   ONLY=api|ui|teto (sem ONLY roda tudo)
//
// Escreve só no banco do harness: apaga e recria os lançamentos de marketing do grupo do seed
// (e os da empresa que começam com "MF2E "), as notas da ala presas a eles, o orçamento da ala e
// campanha, ativação e parceiro "E2E ..." (inseridos direto no banco). Põe o Nicolas como
// Responsável do financeiro da PetJourney (ele é ADMIN dela no seed). Nunca toca produção.
//
// Conferências independentes do código da API: o .xlsx é aberto pelo openpyxl (Python) e o zip
// das notas pelo System.IO.Compression do .NET, além do leitor de zip deste arquivo.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const path = require('node:path')
const { pickOption } = require('./app-select.cjs')
const crypto = require('node:crypto')
const zlib = require('node:zlib')
const { execFileSync } = require('node:child_process')
const pg = require('pg')

const API = process.env.API ?? 'http://127.0.0.1:3631'
const WEB = process.env.WEB ?? 'http://localhost:5185'
const DB = process.env.HARNESS_DB ?? 'wf_m3a'
const ONLY = process.env.ONLY ?? ''
const seedPath = process.env.HARNESS_SEED ?? path.join(__dirname, `seed-marketing-out.${DB}.json`)
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'))
const OUT = process.argv[2] ?? path.join(__dirname, 'prints', 'marketing-finance')
// Arquivos baixados (xlsx, pdf, zip) e o cache de tokens ficam no temporário
// do sistema: não são capturas e não devem cair no git.
const FILES = process.env.FIN_E2E_FILES ?? path.join(require('node:os').tmpdir(), `nevo-finance-e2e-${DB}`)
fs.mkdirSync(OUT, { recursive: true })
fs.mkdirSync(FILES, { recursive: true })

const G = seed.groupId
const C = seed.companies
const U = seed.users
const PASS = 'nevo1234'

let fails = 0
let oks = 0
const check = (cond, msg, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} ${msg}${extra && !cond ? '  (' + String(extra).slice(0, 400) + ')' : ''}`)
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

// Mês corrente em São Paulo (o mesmo "hoje" da API)
const TODAY = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date())
const MONTH = TODAY.slice(0, 7)
const lastDay = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}
const brl = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ')

// ── API ─────────────────────────────────────────────────────────────────────
const tok = {}
const apiBad = []

// O /auth/login tem limite por minuto: o token (7 dias) é reaproveitado entre
// rodadas, e só se faz login de novo quando o /user/me recusa o guardado.
// Por GRUPO do seed: banco recriado tem ids novos e o token antigo não é de ninguém.
const TOKEN_CACHE = path.join(FILES, `tokens-${seed.groupId}.json`)
let cachedTokens = {}
try {
  cachedTokens = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'))
} catch {
  cachedTokens = {}
}

// A API conta o limite por IP e confia no X-Forwarded-For (trust proxy). As chamadas
// DIRETAS deste roteiro saem com um IP de harness por pessoa, para não disputar a cota
// com o navegador (127.0.0.1).
const WHO_IP = { nicolas: 1, leticia: 2, marcel: 3, freela: 4, diretoria: 5, luis: 6 }
const xff = (who) => ({ 'x-forwarded-for': `10.31.0.${WHO_IP[who] ?? 9}` })

async function login(key) {
  const cached = cachedTokens[`${API}|${key}`]
  if (cached) {
    const probe = await fetch(`${API}/user/me`, { headers: { authorization: `Bearer ${cached}`, ...xff(key) } })
    if (probe.ok) {
      tok[key] = cached
      return
    }
  }
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...xff(key) },
    body: JSON.stringify({ email: `${key}@nevo.test`, password: PASS }),
  })
  const j = await r.json()
  if (!j.accessToken) throw new Error(`login ${key} falhou: ${JSON.stringify(j)}`)
  tok[key] = j.accessToken
  cachedTokens[`${API}|${key}`] = j.accessToken
  fs.writeFileSync(TOKEN_CACHE, JSON.stringify(cachedTokens))
}

/** Chamada à API. Rota relativa (`/expenses`) é da fachada da ala; `/finance/...` e `/marketing/...` vão como estão. */
async function call(who, method, route, body, opts = {}) {
  const url = API + (route.startsWith('/finance') || route.startsWith('/marketing') || route.startsWith('/user') ? route : `/marketing/g/${G}/finance${route}`)
  const send = () =>
    fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${tok[who]}`,
        ...xff(who),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  let r
  try {
    r = await send()
  } catch (e) {
    // Conexão keep-alive que o servidor fechou enquanto o roteiro esperava (o openpyxl
    // lendo o Excel do teto leva mais que os 5 s do keepAliveTimeout). Leitura tenta de novo.
    if (method !== 'GET') throw e
    r = await send()
  }
  if (r.status === 401 || r.status >= 500) apiBad.push(`${r.status} ${method} ${url.replace(API, '')}`)
  const ct = r.headers.get('content-type') ?? ''
  let data
  if (opts.raw && r.ok) data = Buffer.from(await r.arrayBuffer())
  else if (ct.includes('json')) data = await r.json()
  else data = await r.text()
  return { status: r.status, data, headers: r.headers }
}
const msgOf = (r) => (Array.isArray(r.data?.message) ? r.data.message.join(' ') : String(r.data?.message ?? ''))

/** Lista do livro único (Financeiro) com o filtro dado. */
const ledger = (who, q) => call(who, 'GET', `/finance/entries?${new URLSearchParams({ pageSize: '200', ...q }).toString()}`)
const monthQ = { from: `${MONTH}-01`, to: lastDay(MONTH) }

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex')

/** Mesmo caminho da fila de envio da ala (upload-queue): ticket, PUT direto, confirm. */
async function uploadInvoice(who, expenseId, name, buf, mimeType) {
  const t = await call(who, 'POST', `/expenses/${expenseId}/invoices`, { name, mimeType, size: buf.length, sha256: sha(buf) })
  if (t.status !== 201) return { status: t.status, data: t.data }
  const put = await fetch(t.data.uploadUrl, {
    method: 'PUT',
    headers: { 'content-type': mimeType, authorization: `Bearer ${t.data.token}` },
    body: buf,
  })
  if (!put.ok) return { status: put.status, data: await put.text() }
  return call(who, 'POST', `/marketing/g/${G}/assets/${t.data.asset.id}/confirm`, {})
}

/** PDF mínimo válido e diferente a cada chamada (bytes conferidos no zip). */
function fakePdf(label) {
  return Buffer.from(
    `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\n% ${label} ${crypto.randomBytes(24).toString('hex')}\ntrailer<</Root 1 0 R>>\n%%EOF\n`,
    'latin1',
  )
}

/** Leitor de zip deste roteiro (independente do da API). */
function readZip(buf) {
  let end = -1
  for (let i = buf.length - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break }
  if (end < 0) throw new Error('sem registro final')
  const count = buf.readUInt16LE(end + 10)
  let p = buf.readUInt32LE(end + 16)
  const out = []
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('central inválido')
    const method = buf.readUInt16LE(p + 10)
    const crc = buf.readUInt32LE(p + 16)
    const csize = buf.readUInt32LE(p + 20)
    const size = buf.readUInt32LE(p + 24)
    const nl = buf.readUInt16LE(p + 28)
    const el = buf.readUInt16LE(p + 30)
    const cl = buf.readUInt16LE(p + 32)
    const off = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nl).toString('utf8')
    p += 46 + nl + el + cl
    const at = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28)
    const raw = buf.subarray(at, at + csize)
    const data = method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw)
    out.push({ name, size, crcOk: (zlib.crc32(data) >>> 0) === crc && data.length === size, data })
  }
  return out
}

function python(code, ...args) {
  return execFileSync('python', ['-I', '-c', code, ...args], { encoding: 'utf8' })
}

const OPENPYXL = `
import sys, json, openpyxl
wb = openpyxl.load_workbook(sys.argv[1], data_only=True)
out = {'sheets': wb.sheetnames, 'data': {}}
for name in wb.sheetnames:
    ws = wb[name]
    out['data'][name] = [[(v.isoformat() if hasattr(v, 'isoformat') else v) for v in r] for r in ws.iter_rows(values_only=True)]
print(json.dumps(out, default=str))
`

function dotnetZip(file) {
  const ps =
    "Add-Type -AssemblyName System.IO.Compression.FileSystem; $z=[IO.Compression.ZipFile]::OpenRead($args[0]); " +
    "$z.Entries | ForEach-Object { $_.FullName + '|' + $_.Length }; $z.Dispose()"
  return execFileSync('powershell', ['-NoProfile', '-Command', `& { ${ps} }`, file], { encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean)
}

// ── Banco do harness ────────────────────────────────────────────────────────
const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${process.env.PGPORT ?? '55432'}/${DB}` })
const rid = () => 'c' + crypto.randomUUID().replace(/-/g, '').slice(0, 24)
const X = {} // ids inseridos

async function setViewerSeesFinance(value) {
  await db.query(
    `UPDATE "CompanyGroup" SET settings = COALESCE(settings,'{}'::jsonb) || jsonb_build_object('viewerSeesFinance', $2::boolean) WHERE id=$1`,
    [G, value],
  )
}

/** Lançamentos do livro que este roteiro cria: os de marketing do grupo e os da empresa "MF2E ...". */
const MINE = `"marketingGroupId"=$1 OR description LIKE 'MF2E %'`

async function resetData() {
  await db.query('DELETE FROM "MarketingAsset" WHERE "groupId"=$1 AND "expenseId" IS NOT NULL', [G])
  await db.query(`DELETE FROM "FinanceFile" WHERE "entryId" IN (SELECT id FROM "FinanceEntry" WHERE ${MINE})`, [G])
  await db.query(`DELETE FROM "FinanceEntry" WHERE ${MINE}`, [G])
  await db.query('DELETE FROM "FinanceRecurring" WHERE "marketingGroupId"=$1', [G])
  await db.query('DELETE FROM "MarketingBudget" WHERE "groupId"=$1', [G])
  // As tabelas antigas da ala ficam congeladas até a contração (U5): nada deste roteiro mora lá.
  for (const t of ['MarketingExpense', 'MarketingRecurringExpense']) {
    await db.query(`DELETE FROM "${t}" WHERE "groupId"=$1`, [G]).catch(() => undefined)
  }
  await db.query(`DELETE FROM "MarketingCampaign" WHERE "groupId"=$1 AND name LIKE 'E2E %'`, [G])
  await db.query(`DELETE FROM "MarketingActivation" WHERE "groupId"=$1 AND title LIKE 'E2E %'`, [G])
  await db.query(`DELETE FROM "MarketingPartner" WHERE "groupId"=$1 AND name LIKE 'E2E %'`, [G])
  await db.query(`UPDATE "CompanyGroup" SET settings='{}'::jsonb WHERE id=$1`, [G])
  X.campPet = rid()
  X.campEmmi = rid()
  X.atvPet = rid()
  X.partner = rid()
  await db.query(`INSERT INTO "MarketingCampaign"(id,"groupId","companyId",name,status,"updatedAt") VALUES ($1,$2,$3,$4,'ACTIVE',now())`, [X.campPet, G, C.pet, 'E2E Dia dos Pets'])
  await db.query(`INSERT INTO "MarketingCampaign"(id,"groupId","companyId",name,status,"updatedAt") VALUES ($1,$2,$3,$4,'ACTIVE',now())`, [X.campEmmi, G, C.emmitec, 'E2E Lançamento EMMI'])
  await db.query(`INSERT INTO "MarketingActivation"(id,"groupId","companyId",kind,title,"startAt","updatedAt") VALUES ($1,$2,$3,'FAIR',$4,now(),now())`, [X.atvPet, G, C.pet, 'E2E Feira Pet Campo Grande'])
  await db.query(`INSERT INTO "MarketingPartner"(id,"groupId","companyId",name,kind,status,"updatedAt") VALUES ($1,$2,NULL,$3,'PRINTER','ACTIVE',now())`, [X.partner, G, 'E2E Gráfica Rápida MS'])
}

/** O Nicolas (ADMIN da PetJourney no seed) como Responsável do financeiro dela. */
async function ensureManager() {
  const r = await call('nicolas', 'PUT', `/finance/c/${C.pet}/members/${U.nicolas}`, { financeRole: 'MANAGER' })
  if (r.status >= 300) throw new Error(`Nicolas Responsável da PetJourney: ${r.status} ${JSON.stringify(r.data)}`)
}

// ── Roteiro da API ──────────────────────────────────────────────────────────
const E = {} // lançamentos criados
const files = {} // notas subidas (bytes)

async function apiPart() {
  const exp = (who, body) => call(who, 'POST', '/expenses', body)
  const entry = (who, body) => call(who, 'POST', '/finance/entries', body)
  const day = (d) => `${MONTH}-${String(d).padStart(2, '0')}`

  section('ala: lançar pela ala (fachada) e ver no Financeiro, com a campanha')
  let r = await exp('marcel', {
    companyId: C.pet, date: day(3), description: 'Folders da Feira Pet (500 un.)', amountCents: 48000,
    category: 'Gráfica', status: 'PAID', partnerId: X.partner, activationId: X.atvPet, campaignId: X.campPet, supplier: 'Gráfica Rápida',
  })
  check(r.status === 201 && r.data.campaignName === 'E2E Dia dos Pets', 'a ala lança pela API dela (201) com a campanha', `${r.status} ${JSON.stringify(r.data).slice(0, 200)}`)
  E.folders = r.data
  r = await exp('leticia', { companyId: C.pet, date: day(12), description: 'Brindes da palestra no CRMV', amountCents: 35000, category: 'Brindes', status: 'PLANNED' })
  E.brindes = r.data
  r = await exp('marcel', { companyId: C.pet, date: day(2), description: 'CapCut Pro', amountCents: 3290, category: 'Ferramentas e assinaturas', status: 'PAID', noInvoiceNeeded: true })
  E.capcut = r.data
  r = await exp('marcel', { companyId: C.pet, date: day(8), description: 'Fotógrafo da sessão do mês', amountCents: 90000, category: 'Produção de conteúdo', status: 'PAID', supplier: 'Estúdio Luz' })
  E.foto = r.data
  r = await exp('marcel', { companyId: C.emmitec, date: day(7), description: 'E2E Anúncio LinkedIn EMMI', amountCents: 75000, category: 'Tráfego pago', status: 'PAID', campaignId: X.campEmmi })
  E.emmi = r.data
  check(['folders', 'brindes', 'capcut', 'foto', 'emmi'].every((k) => E[k]?.id), '5 gastos lançados pela ala')

  let fin = await ledger('nicolas', { companyIds: C.pet, ...monthQ })
  let row = fin.data.items?.find((e) => e.id === E.folders.id)
  check(fin.status === 200 && !!row, 'o gasto da ala aparece em Lançamentos do Financeiro da PetJourney (o MESMO id)', `${fin.status}`)
  check(row?.marketing?.groupId === G && row?.marketing?.campaign?.name === 'E2E Dia dos Pets' && row?.marketing?.activation?.title === 'E2E Feira Pet Campo Grande', 'a linha traz a seção Marketing com a campanha e a ativação', JSON.stringify(row?.marketing))
  check(row?.kind === 'EXPENSE' && row?.counterparty === 'Gráfica Rápida', 'é saída e o fornecedor da ala vira o fornecedor do lançamento', `${row?.kind} ${row?.counterparty}`)
  check(row?.canEdit === true && row?.canDelete === true, 'o Responsável da empresa edita e apaga o gasto da ala (canEdit/canDelete da linha)')

  section('ala: lançar no Financeiro com campanha e ver na campanha e na ala')
  r = await entry('nicolas', {
    companyId: C.pet, kind: 'EXPENSE', date: day(4), description: 'Impulsionar reels da semana', amountCents: 25090,
    category: 'Tráfego pago', status: 'PAID', paidAt: day(4), marketingGroupId: G, campaignId: X.campPet,
  })
  check(r.status === 201 && r.data.marketing?.campaign?.name === 'E2E Dia dos Pets', 'o Responsável lança de marketing pelo Financeiro (201)', `${r.status} ${msgOf(r)}`)
  E.reels = r.data
  const camp = await call('leticia', 'GET', `/marketing/g/${G}/campaigns/${X.campPet}`)
  const campIds = (camp.data?.expenses ?? []).map((e) => e.id)
  check(camp.status === 200 && campIds.includes(E.reels.id) && campIds.includes(E.folders.id), 'a campanha da ala mostra os dois (o lançado na ala e o lançado no Financeiro)', JSON.stringify(campIds))
  const alaList = await call('marcel', 'GET', `/expenses?month=${MONTH}&companyId=${C.pet}&campaignId=${X.campPet}`)
  check(alaList.status === 200 && alaList.data.items.some((e) => e.id === E.reels.id), 'a lista da ala (fachada) mostra o lançado no Financeiro')
  r = await entry('nicolas', { companyId: C.pet, kind: 'EXPENSE', date: day(5), description: 'MF2E Aluguel do escritório', amountCents: 300000, category: 'Aluguel e escritório', status: 'PLANNED', dueDate: day(20) })
  check(r.status === 201 && r.data.marketing === null, 'lançamento da empresa (sem grupo) é da empresa: marketing = null', `${r.status} ${msgOf(r)}`)
  E.aluguel = r.data
  r = await entry('nicolas', { companyId: C.pet, kind: 'INCOME', date: day(1), description: 'MF2E Assinaturas do app', amountCents: 900000, category: 'Assinaturas', status: 'PAID', paidAt: day(1) })
  E.receita = r.data

  section('regras: vínculo, categoria e origem')
  r = await entry('nicolas', { companyId: C.pet, kind: 'EXPENSE', date: day(5), description: 'MF2E errado', amountCents: 100, category: 'Gráfica', status: 'PAID', marketingGroupId: G, campaignId: X.campEmmi })
  check(r.status === 400 && /outra marca/.test(msgOf(r)), 'campanha da Emmitec num lançamento da PetJourney: 400', `${r.status} ${msgOf(r)}`)
  r = await entry('nicolas', { companyId: C.pet, kind: 'EXPENSE', date: day(5), description: 'MF2E errado', amountCents: 100, category: 'Aluguel e escritório', status: 'PAID', marketingGroupId: G })
  check(r.status === 400 && /lista do Marketing/.test(msgOf(r)), 'lançamento de marketing com categoria da empresa: 400 (U14)', `${r.status} ${msgOf(r)}`)
  r = await entry('nicolas', { companyId: C.pet, kind: 'EXPENSE', date: day(5), description: 'MF2E errado', amountCents: 100, category: 'Aluguel e escritório', status: 'PAID', campaignId: X.campPet })
  check(r.status === 400 && /escolha o grupo da ala/.test(msgOf(r)), 'campanha sem o grupo da ala: 400', `${r.status} ${msgOf(r)}`)
  r = await entry('nicolas', { companyId: C.pet, kind: 'INCOME', date: day(5), description: 'MF2E errado', amountCents: 100, category: 'Tráfego pago', status: 'PAID', marketingGroupId: G })
  check(r.status === 400 && /sempre saída/.test(msgOf(r)), 'lançamento de marketing é sempre saída: 400 na entrada', `${r.status} ${msgOf(r)}`)
  r = await entry('marcel', { companyId: C.pet, kind: 'EXPENSE', date: day(9), description: 'Placas de balcão das clínicas', amountCents: 26050, category: 'Gráfica', status: 'PAID', partnerId: X.partner })
  check(r.status === 201 && r.data.marketing?.groupId === G, 'quem só tem a ala lança no Financeiro e o lançamento nasce de marketing (U8)', `${r.status} ${msgOf(r)}`)
  E.placas = r.data
  r = await call('marcel', 'PATCH', `/finance/entries/${E.placas.id}`, { marketingGroupId: null })
  check(r.status === 403, 'quem só tem a ala não tira o lançamento do Marketing (só o Responsável)', `${r.status} ${msgOf(r)}`)
  r = await call('nicolas', 'PATCH', `/finance/entries/${E.aluguel.id}`, { marketingGroupId: G, category: 'Outros' })
  check(r.status === 200 && r.data.marketing?.groupId === G, 'o Responsável põe o lançamento da empresa no Marketing', `${r.status} ${msgOf(r)}`)
  r = await call('nicolas', 'PATCH', `/finance/entries/${E.aluguel.id}`, { marketingGroupId: null, category: 'Aluguel e escritório' })
  check(r.status === 200 && r.data.marketing === null, 'e tira de volta (a categoria volta a ser da empresa)', `${r.status} ${msgOf(r)}`)

  section('meta: lançamento da Meta não duplica nem muda valor e data')
  const sourceKey = `meta-ads:act_e2e:${X.campPet}:${MONTH}`
  E.meta = { id: rid() }
  await db.query(
    `INSERT INTO "FinanceEntry"(id,"companyId",kind,date,description,"amountCents",category,status,"paidAt","marketingGroupId","campaignId","sourceKey","noInvoiceNeeded","updatedAt")
     VALUES ($1,$2,'EXPENSE',$3,'Meta Ads: campanha Dia dos Pets',120000,'Tráfego pago','PAID',$3,$4,$5,$6,false,now())`,
    [E.meta.id, C.pet, day(6), G, X.campPet, sourceKey],
  )
  let dup = null
  try {
    await db.query(
      `INSERT INTO "FinanceEntry"(id,"companyId",kind,date,description,"amountCents",category,status,"marketingGroupId","sourceKey","updatedAt")
       VALUES ($1,$2,'EXPENSE',$3,'Meta Ads de novo',120000,'Tráfego pago','PAID',$4,$5,now())`,
      [rid(), C.pet, day(6), G, sourceKey],
    )
  } catch (e) {
    dup = e
  }
  check(dup?.code === '23505', 'a mesma origem da Meta no grupo não entra duas vezes (índice único marketingGroupId + sourceKey)', dup?.code ?? 'entrou de novo')
  fin = await ledger('nicolas', { companyIds: C.pet, ...monthQ, origin: 'marketing', q: 'Meta Ads' })
  check(fin.data.items?.length === 1 && fin.data.items[0].marketing?.fromMeta === true, 'a lista tem UM lançamento da Meta, marcado como da Meta', `${fin.data.items?.length}`)
  r = await call('nicolas', 'PATCH', `/finance/entries/${E.meta.id}`, { amountCents: 1 })
  check(r.status === 409 && /Meta/.test(msgOf(r)), 'valor do lançamento da Meta não muda (409)', `${r.status} ${msgOf(r)}`)
  r = await call('nicolas', 'PATCH', `/finance/entries/${E.meta.id}`, { date: day(9) })
  check(r.status === 409, 'data do lançamento da Meta não muda (409)', `${r.status}`)
  r = await call('nicolas', 'PATCH', `/finance/entries/${E.meta.id}`, { marketingGroupId: null })
  check(r.status === 409, 'o da Meta fica no Marketing (409 ao tirar)', `${r.status}`)
  r = await call('nicolas', 'PATCH', `/finance/entries/${E.meta.id}`, { notes: 'Conferido com a fatura' })
  check(r.status === 200, 'observação do lançamento da Meta muda (200)', `${r.status} ${msgOf(r)}`)

  section('notas da ala: junto dos anexos e com o download pelo Financeiro')
  files.meta = fakePdf('meta')
  r = await uploadInvoice('marcel', E.meta.id, 'NF Meta do mês.pdf', files.meta, 'application/pdf')
  check(r.status === 201 && r.data.status === 'READY', 'a ala sobe a nota no lançamento da Meta (ticket + PUT + confirm)', `${r.status}`)
  files.folders = fakePdf('folders')
  r = await uploadInvoice('marcel', E.folders.id, 'nf-123-grafica.pdf', files.folders, 'application/pdf')
  files.foldersAsset = r.data
  files.foldersXml = Buffer.from('<?xml version="1.0"?><nfeProc><NFe>123</NFe></nfeProc>')
  await uploadInvoice('marcel', E.folders.id, 'nf-123-grafica.xml', files.foldersXml, 'text/xml')
  fin = await ledger('nicolas', { companyIds: C.pet, ...monthQ })
  row = fin.data.items.find((e) => e.id === E.folders.id)
  check(row?.marketing?.invoices?.length === 2 && row?.marketing?.missingInvoice === false, 'a linha do Financeiro traz as notas da ala (2) e tira o "sem nota"', JSON.stringify(row?.marketing?.invoices))
  const asset = row?.marketing?.invoices?.[0]
  r = await call('nicolas', 'GET', `/finance/entries/${E.folders.id}/invoices/${asset?.id}/download`)
  const dlOk = r.status === 200 && !!r.data?.url
  check(dlOk, 'o Responsável baixa a nota da ala pela rota do Financeiro (URL assinada)', `${r.status}`)
  if (dlOk) {
    const got = Buffer.from(await (await fetch(r.data.url)).arrayBuffer())
    check(sha(got) === sha(files.folders) || sha(got) === sha(files.foldersXml), 'os bytes baixados são os enviados (sha256)')
  }
  r = await call('luis', 'GET', `/finance/entries/${E.folders.id}/invoices/${asset?.id}/download`)
  check(r.status === 404, 'quem é de fora não baixa a nota (404)', `${r.status}`)
  const missingNow = await ledger('marcel', { companyIds: C.pet, ...monthQ, origin: 'marketing', missingInvoice: '1' })
  const missIds = (missingNow.data.items ?? []).map((e) => e.id)
  check(missIds.includes(E.foto.id) && !missIds.includes(E.folders.id) && !missIds.includes(E.capcut.id) && !missIds.includes(E.brindes.id), 'filtro "sem nota" do Financeiro: pago sem nota, sem os que têm nota, "não precisa" e a pagar', JSON.stringify(missIds))

  section('somas: Visão geral = soma do livro, o Marketing é recorte')
  const sum = (await call('nicolas', 'GET', `/finance/summary?companyIds=${C.pet}&month=${MONTH}`)).data
  const all = (await ledger('nicolas', { companyIds: C.pet, ...monthQ })).data
  const mkt = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, origin: 'marketing' })).data
  const manual = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, origin: 'manual' })).data
  const notes = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, origin: 'notes' })).data
  check(sum.expense === all.sums.expense && sum.plannedExpense === all.sums.plannedExpense && sum.income === all.sums.income, 'Visão geral: saídas, a pagar e entradas = soma da lista (uma vez só)', JSON.stringify({ sum: [sum.expense, sum.plannedExpense], list: [all.sums.expense, all.sums.plannedExpense] }))
  check(
    all.total === mkt.total + manual.total + notes.total && all.sums.expense === mkt.sums.expense + manual.sums.expense + notes.sums.expense,
    'Origem: Todas = Marketing + Notas fiscais + Manual (contagem e soma, sem duplicar)',
    `${all.total} = ${mkt.total} + ${notes.total} + ${manual.total}`,
  )
  const line = (sum.marketing ?? []).find((l) => l.companyId === C.pet && l.groupId === G)
  check(!!line && line.expense === mkt.sums.expense + mkt.sums.plannedExpense && line.paid === mkt.sums.expense, '"Marketing no mês por marca" = a origem Marketing da lista (recorte)', JSON.stringify(line))
  const alaSum = (await call('leticia', 'GET', `/summary?month=${MONTH}&companyId=${C.pet}`)).data
  check(alaSum?.total?.paidCents === mkt.sums.expense && alaSum?.total?.plannedCents === mkt.sums.plannedExpense, 'o resumo da ala (fachada) bate com a origem Marketing do Financeiro', JSON.stringify(alaSum?.total))

  section('lixeira: Editor apaga o que criou, Desfazer devolve')
  r = await call('marcel', 'DELETE', `/finance/entries/${E.brindes.id}`)
  check(r.status === 403 && /só apaga o que você criou/.test(msgOf(r)), 'Editor da ala não apaga o lançamento da Letícia', `${r.status} ${msgOf(r)}`)
  r = await call('marcel', 'DELETE', `/finance/entries/${E.capcut.id}`)
  check(r.status === 200, 'Editor manda para a lixeira o que criou', `${r.status} ${msgOf(r)}`)
  fin = await ledger('marcel', { companyIds: C.pet, ...monthQ })
  check(!fin.data.items.some((e) => e.id === E.capcut.id), 'sai da lista e das somas')
  const trash = await call('marcel', 'GET', `/finance/trash?companyIds=${C.pet}`)
  check(trash.status === 200 && (trash.data.items ?? []).some((e) => e.id === E.capcut.id), 'aparece na lixeira do Financeiro para quem mandou', `${trash.status}`)
  r = await call('marcel', 'POST', `/finance/entries/${E.capcut.id}/restore`)
  check(r.status === 200 && r.data.marketing?.groupId === G, '"Desfazer" (restaurar) devolve o lançamento, de marketing como era', `${r.status}`)

  section('acesso: Visualizador, freelancer e quem é de fora')
  const viewer = await ledger('diretoria', { ...monthQ })
  check(viewer.status === 200 && viewer.data.items.length > 0 && viewer.data.items.every((e) => !!e.marketing), 'Visualizador da ala: a lista só tem lançamento de marketing', `${viewer.status} ${viewer.data.items?.length}`)
  check(!viewer.data.items.some((e) => e.id === E.aluguel.id || e.id === E.receita.id), 'Visualizador não vê o aluguel nem a receita da empresa')
  check(viewer.data.items.every((e) => e.canEdit === false && e.canDelete === false), 'Visualizador: nenhuma linha editável')
  r = await call('diretoria', 'GET', `/finance/entries/${E.aluguel.id}`)
  check(r.status === 404, 'Visualizador abrindo o id do lançamento da empresa: 404 (igual a "não existe")', `${r.status}`)
  const vSum = (await call('diretoria', 'GET', `/finance/summary?companyIds=${C.pet}&month=${MONTH}`)).data
  const vMkt = (await ledger('diretoria', { companyIds: C.pet, ...monthQ })).data
  check(vSum.income === 0 && vSum.expense === vMkt.sums.expense, 'resumo do Visualizador: só o Marketing (sem a receita nem o aluguel)', JSON.stringify({ in: vSum.income, out: vSum.expense, mkt: vMkt.sums.expense }))
  r = await call('diretoria', 'POST', '/finance/entries', { companyId: C.pet, kind: 'EXPENSE', date: day(5), description: 'MF2E viewer', amountCents: 100, category: 'Gráfica', status: 'PAID' })
  check(r.status === 403, 'Visualizador não lança (403)', `${r.status}`)
  const freela = await ledger('freela', { ...monthQ })
  check(freela.status === 200 && freela.data.items.length > 0 && freela.data.items.every((e) => e.companyId === C.pet && !!e.marketing), 'freelancer (só PetJourney): só o Marketing da PetJourney', `${freela.data.items?.length}`)
  r = await ledger('freela', { companyIds: C.emmitec, ...monthQ })
  check(r.status === 404, 'freelancer pedindo a Emmitec: 404', `${r.status}`)
  r = await call('freela', 'GET', `/finance/entries/${E.emmi.id}`)
  check(r.status === 404, 'freelancer abrindo o id da Emmitec: 404', `${r.status}`)
  const me = (await call('freela', 'GET', '/finance/me')).data
  const brandIds = (me?.marketing ?? []).flatMap((g) => (g.brands ?? []).map((b) => b.companyId))
  check(me?.available === true && brandIds.length === 1 && brandIds[0] === C.pet, '/finance/me do freelancer: o grupo com a marca dele (brands)', JSON.stringify(me?.marketing))
  r = await ledger('luis', { ...monthQ })
  check((r.status === 200 && r.data.items.length === 0) || r.status === 404, 'quem é de fora da ala e sem papel não vê nada', `${r.status}`)
  await setViewerSeesFinance(false)
  r = await ledger('diretoria', { ...monthQ })
  check((r.status === 200 && r.data.items.length === 0) || r.status === 404, 'viewerSeesFinance = false: o Visualizador perde o financeiro da ala no livro', `${r.status} ${r.data?.items?.length}`)
  r = await ledger('marcel', { ...monthQ, companyIds: C.pet })
  check(r.status === 200 && r.data.items.length > 0, 'o Editor segue vendo com a chave desligada')
  await setViewerSeesFinance(true)

  section('exportar: Excel do Financeiro, PDF e zip da ala')
  r = await call('nicolas', 'GET', `/finance/export.xlsx?companyIds=${C.pet}&from=${MONTH}-01&to=${lastDay(MONTH)}`, undefined, { raw: true })
  check(r.status === 200 && r.data.subarray(0, 2).toString() === 'PK', 'Excel do Financeiro do mês: 200 e é zip', `${r.status}`)
  if (r.status === 200) {
    const xlsxPath = path.join(FILES, `financeiro-livro-${MONTH}.xlsx`)
    fs.writeFileSync(xlsxPath, r.data)
    try {
      const wb = JSON.parse(python(OPENPYXL, xlsxPath))
      const rows = wb.data['Lançamentos'] ?? []
      const header = rows[0] ?? []
      const iDesc = header.indexOf('Descrição')
      const iOrig = header.indexOf('Origem')
      const iCamp = header.indexOf('Campanha')
      const folders = rows.find((x) => x[iDesc] === 'Folders da Feira Pet (500 un.)')
      const aluguel = rows.find((x) => x[iDesc] === 'MF2E Aluguel do escritório')
      check(iOrig >= 0 && iCamp >= 0, 'openpyxl abre o Excel: colunas Origem e Campanha', header.join(' | '))
      check(folders?.[iOrig] === 'Marketing' && folders?.[iCamp] === 'E2E Dia dos Pets', 'gasto da ala sai com Origem Marketing e a campanha', JSON.stringify(folders))
      check(aluguel?.[iOrig] === 'Manual' && !aluguel?.[iCamp], 'lançamento da empresa sai como Manual, sem campanha', JSON.stringify(aluguel))
      const count = rows.filter((x) => typeof x[0] === 'string' && x[0].startsWith(MONTH)).length
      check(count === all.total, 'o Excel tem cada lançamento do mês uma vez', `${count} / ${all.total}`)
    } catch (e) {
      check(false, 'openpyxl abre o Excel do Financeiro', String(e.message).slice(0, 200))
    }
  }
  r = await call('leticia', 'GET', `/export.pdf?month=${MONTH}&companyId=${C.pet}`, undefined, { raw: true })
  check(r.status === 200 && r.data.subarray(0, 5).toString() === '%PDF-', 'PDF do mês da ala (livro único): começa com %PDF', `${r.status}`)
  r = await call('leticia', 'GET', `/invoices.zip?month=${MONTH}&companyId=${C.pet}`, undefined, { raw: true })
  check(r.status === 200 && r.data.subarray(0, 2).toString() === 'PK', 'zip das notas da ala: 200', `${r.status}`)
  if (r.status === 200) {
    const zipPath = path.join(FILES, `notas-${MONTH}.zip`)
    fs.writeFileSync(zipPath, r.data)
    const zip = readZip(r.data)
    const want = [files.meta, files.folders, files.foldersXml].map(sha).sort()
    check(zip.every((z) => z.crcOk), 'CRC e tamanho de cada nota conferem')
    check(JSON.stringify(zip.map((z) => sha(z.data)).sort()) === JSON.stringify(want), 'o zip tem as 3 notas da ala do mês, bytes iguais aos enviados', zip.map((z) => z.name).join(' | '))
    try {
      const entries = dotnetZip(zipPath)
      check(entries.length === zip.length && entries.every((e) => Number(e.split('|')[1]) > 0), '.NET (System.IO.Compression) abre o zip', entries.join(' ; '))
    } catch (e) {
      check(false, '.NET abre o zip', String(e.message).slice(0, 160))
    }
  }

  // Orçamento da ala do mês (não fundiu, U3): o bloco Marketing do Orçamento mostra.
  for (const [category, amountCents] of [['Tráfego pago', 150000], ['Gráfica', 60000], ['Produção de conteúdo', 100000]]) {
    await call('leticia', 'PUT', '/budgets', { companyId: C.pet, month: MONTH, category, amountCents })
  }
  r = await call('marcel', 'PUT', '/budgets', { companyId: C.pet, month: MONTH, category: 'Brindes', amountCents: 1 })
  check(r.status === 403, 'orçamento da ala segue só para o Admin da ala (Editor: 403)', `${r.status}`)
}

// ── Teto: 5.001 lançamentos de marketing num mês ────────────────────────────
const TETO_MONTH = '2028-07'
async function tetoPart() {
  section('teto: 5.000 lançamentos por arquivo, no livro único')
  await db.query(`DELETE FROM "FinanceEntry" WHERE "marketingGroupId"=$1 AND date LIKE '2028-%'`, [G])
  await db.query(
    `INSERT INTO "FinanceEntry"(id,"companyId",kind,date,description,"amountCents",category,status,"paidAt","marketingGroupId","noInvoiceNeeded","updatedAt")
     SELECT 'cteto' || lpad(i::text, 20, '0'), $2, 'EXPENSE', '2028-07-' || lpad(((i % 28) + 1)::text, 2, '0'),
            'E2E teto ' || i, ((i % 7) + 1) * 100,
            (ARRAY['Tráfego pago','Gráfica','Brindes'])[(i % 3) + 1],
            CASE WHEN i % 4 = 0 THEN 'PLANNED' ELSE 'PAID' END,
            CASE WHEN i % 4 = 0 THEN NULL ELSE '2028-07-' || lpad(((i % 28) + 1)::text, 2, '0') END,
            $1, true, now()
     FROM generate_series(1, 5001) AS i`,
    [G, C.pet],
  )
  try {
    let r = await call('leticia', 'GET', `/export.xlsx?month=${TETO_MONTH}`)
    check(r.status === 400 && /passa do limite de 5\.000 por arquivo/.test(msgOf(r)), 'Excel da ala acima do teto: 400 com a frase', `${r.status} ${msgOf(r)}`)
    r = await call('leticia', 'GET', `/export.pdf?month=${TETO_MONTH}`)
    check(r.status === 400 && /passa do limite de 5\.000/.test(msgOf(r)), 'PDF da ala acima do teto: 400', `${r.status}`)
    r = await call('nicolas', 'GET', `/finance/export.xlsx?companyIds=${C.pet}&from=2028-07-01&to=2028-07-31`)
    check(r.status === 413 && /passa do limite de 5\.000 por planilha/.test(msgOf(r)), 'Excel do Financeiro acima do teto: 413 com a frase', `${r.status} ${msgOf(r)}`)
    r = await ledger('nicolas', { companyIds: C.pet, from: '2028-07-01', to: '2028-07-31', origin: 'marketing', pageSize: '50' })
    check(r.status === 200 && r.data.total === 5001 && r.data.items.length === 50, 'a lista do Financeiro pagina (50) e conta os 5.001', `${r.data?.total}`)
    // Tela: a frase aparece no aviso quando a pessoa clica em Excel
    const browser = await chromium.launch({ channel: 'msedge', headless: true })
    try {
      const { ctx, page, bad } = await open(browser, 'nicolas', `/financeiro/lancamentos?empresas=${C.pet}&mes=${TETO_MONTH}&origem=marketing`, desk, C.pet)
      await page.locator('[data-entry]').first().waitFor({ timeout: 20000 })
      await page.getByRole('button', { name: 'Excel', exact: true }).click()
      const toast = page.locator('[data-sonner-toast]', { hasText: 'passa do limite de 5.000' }).first()
      const shown = await toast.waitFor({ timeout: 10000 }).then(() => true).catch(() => false)
      check(shown, 'tela: clicar em Excel mostra a frase do teto no aviso', shown ? await toast.innerText() : '')
      await shot(page, 'teto-excel-d1440')
      check(bad.length === 0, 'tela do teto: nenhuma 401/5xx', bad.join(', '))
      await ctx.close()
    } finally {
      await browser.close()
    }
    await db.query(`DELETE FROM "FinanceEntry" WHERE id=$1`, ['cteto' + '5001'.padStart(20, '0')])
    r = await call('leticia', 'GET', `/export.xlsx?month=${TETO_MONTH}`, undefined, { raw: true })
    check(r.status === 200 && r.data.subarray(0, 2).toString() === 'PK', 'no teto exato (5.000) o Excel da ala sai', `${r.status}`)
    r = await call('nicolas', 'GET', `/finance/export.xlsx?companyIds=${C.pet}&from=2028-07-01&to=2028-07-31`, undefined, { raw: true })
    check(r.status === 200 && r.data.subarray(0, 2).toString() === 'PK', 'no teto exato (5.000) o Excel do Financeiro sai', `${r.status}`)
  } finally {
    await db.query(`DELETE FROM "FinanceEntry" WHERE "marketingGroupId"=$1 AND date LIKE '2028-%'`, [G])
  }
}

// ── Tela ────────────────────────────────────────────────────────────────────
async function open(browser, who, route, vp, activeCompany) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.mobile ? 2 : 1,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  await ctx.addInitScript(([tk, c]) => {
    localStorage.setItem('token', tk)
    if (c) localStorage.setItem('activeCompany', c)
    localStorage.setItem('onboarding.autoShown', '1')
    localStorage.setItem('onboarding.completed', '1')
    localStorage.setItem('ui.idlePermissionPrompt', 'done')
    // A escolha de empresas do Financeiro fica no navegador: cada roteiro começa sem ela.
    localStorage.removeItem('finance.companies')
  }, [tok[who], activeCompany ?? null])
  const page = await ctx.newPage()
  const bad = []
  page.on('response', (res) => {
    const u = res.url()
    if (u.startsWith(API) && (res.status() === 401 || res.status() >= 500)) bad.push(`${res.status()} ${u.replace(API, '')}`)
  })
  await page.goto(WEB + route, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  return { ctx, page, bad }
}

const desk = { width: 1440, height: 900, mobile: false }
const phone = { width: 375, height: 812, mobile: true }
const shot = (page, name) => page.screenshot({ path: path.join(OUT, `${name}.png`) })
/** innerText sem o NBSP que o Intl põe em "R$ 1,00" */
const txt = async (loc) => (await loc.innerText()).replace(/ /g, ' ')
const entries = (q) => `/financeiro/lancamentos?${new URLSearchParams(q).toString()}`
const origins = (page) => page.locator('[data-entry]').evaluateAll((els) => els.map((e) => e.getAttribute('data-origin')))

async function noSideScroll(page) {
  return page.evaluate(() => {
    const doc = document.documentElement.scrollWidth
    const main = document.querySelector('main')
    return { doc, main: main ? main.scrollWidth - main.clientWidth : 0, w: window.innerWidth }
  })
}

async function uiPart() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const pdfBuf = fakePdf('tela')

  section('Tela: Responsável (Nicolas), Lançamentos com a origem e o selo, 1440')
  {
    const { ctx, page, bad } = await open(browser, 'nicolas', entries({ empresas: C.pet, mes: MONTH }), desk, C.pet)
    await page.locator('[data-entry]').first().waitFor({ timeout: 15000 })
    const o = await origins(page)
    check(o.includes('marketing') && o.includes('manual'), 'Todas as origens: empresa e Marketing na mesma lista', o.join(','))
    const folders = page.locator('[data-entry]', { hasText: 'Folders da Feira' })
    check((await folders.locator('[data-origin="marketing"]').innerText()).includes('E2E Dia dos Pets'), 'selo da campanha na linha do gasto da ala')
    check((await page.locator('[data-entry]', { hasText: 'Meta Ads' }).locator('[data-origin="meta"]').count()) === 1, 'selo "Meta" na linha que veio dos anúncios')
    check((await page.locator('[data-entry]', { hasText: 'Brindes da palestra' }).locator('.fm-origin').innerText()).includes('Marketing'), 'gasto da ala sem campanha: selo "Marketing"')
    await shot(page, 'responsavel-lancamentos-todas-d1440')
    // Filtro Origem (AppSelect) vai para a URL
    await pickOption(page, page.locator('[data-filter="origem"]'), 'Marketing')
    await page.waitForURL(/origem=marketing/, { timeout: 8000 })
    await waitFor(async () => (await origins(page)).every((x) => x === 'marketing'), 8000)
    const onlyMkt = await origins(page)
    const apiMkt = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, origin: 'marketing' })).data
    check(onlyMkt.length === apiMkt.items.length && onlyMkt.every((x) => x === 'marketing'), 'Origem Marketing: só os de marketing, as mesmas linhas da API', `${onlyMkt.length} / ${apiMkt.items.length}`)
    const sums = await txt(page.locator('[data-testid="entries-sums"]'))
    check(sums.includes(brl(apiMkt.sums.expense)), 'totais do filtro = API da origem Marketing (sem duplicar)', sums)
    await shot(page, 'responsavel-lancamentos-marketing-d1440')
    // Sem nota
    await page.locator('[data-testid="filter-missing-invoice"]').click()
    await page.waitForURL(/semNota=1/, { timeout: 8000 })
    await page.waitForTimeout(600)
    const missRows = await page.locator('[data-entry]').allInnerTexts()
    check(missRows.length > 0 && missRows.every((t) => t.includes('sem nota')) && missRows.some((t) => t.includes('Fotógrafo')), '"Sem nota" só mostra pago sem nota', missRows.join(' | ').slice(0, 300))
    await page.locator('[data-testid="filter-missing-invoice"]').click()
    await page.waitForTimeout(400)
    // Diálogo: a Meta travada, as notas da ala junto dos anexos
    await page.locator('[data-entry]', { hasText: 'Meta Ads' }).click()
    const dlg = page.locator('[data-testid="entry-dialog"]')
    await dlg.waitFor()
    check((await dlg.locator('[data-testid="entry-meta"]').count()) === 1, 'lançamento da Meta mostra a origem')
    check((await dlg.locator('#fed-amount').isDisabled()) && (await dlg.locator('[data-date-field] input').first().isDisabled()), 'valor e data da Meta travados no diálogo')
    check((await dlg.locator('[data-testid="entry-ala-invoices"] li').count()) === 1, 'a nota que a ala anexou aparece nos anexos')
    const [dlRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes(`/finance/entries/${E.meta.id}/invoices/`) && res.url().includes('/download'), { timeout: 10000 }),
      dlg.locator('[data-testid="entry-ala-invoices"] li').first().getByRole('button', { name: /^Abrir/ }).click(),
    ])
    check(dlRes.status() === 200, 'abrir a nota da ala usa a rota do Financeiro (200)', `${dlRes.status()}`)
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    await shot(page, 'responsavel-dialogo-meta-d1440')
    if (await dlg.isVisible()) await dlg.getByRole('button', { name: 'Cancelar' }).click()
    // O Responsável põe um lançamento da empresa no Marketing pelo diálogo
    await page.goto(WEB + entries({ empresas: C.pet, mes: MONTH, origem: 'manual' }), { waitUntil: 'networkidle' })
    await page.locator('[data-entry]', { hasText: 'MF2E Aluguel' }).click()
    await dlg.waitFor()
    await dlg.locator('[data-testid="entry-marketing-toggle"]').check()
    await pickOption(page, dlg.getByRole('combobox', { name: 'Categoria', exact: true }), 'Outros')
    await pickOption(page, dlg.getByRole('combobox', { name: 'Campanha', exact: true }), 'E2E Dia dos Pets')
    await shot(page, 'responsavel-dialogo-marketing-d1440')
    await dlg.getByRole('button', { name: 'Salvar' }).click()
    const moved = await waitFor(async () => {
      const l = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, q: 'MF2E Aluguel' })).data
      return l.items[0]?.marketing?.campaign?.name === 'E2E Dia dos Pets' ? l.items[0] : null
    }, 8000)
    check(!!moved && moved.category === 'Outros', 'diálogo: o Responsável liga o Marketing, escolhe a campanha e a categoria da ala', JSON.stringify(moved?.marketing))
    await call('nicolas', 'PATCH', `/finance/entries/${E.aluguel.id}`, { marketingGroupId: null, category: 'Aluguel e escritório' })
    check(bad.length === 0, 'Responsável 1440: nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  section('Tela: Admin da ala (Letícia), lançar, lixeira com Desfazer e exportar, 1440')
  {
    const { ctx, page, bad } = await open(browser, 'leticia', entries({ empresas: C.pet, mes: MONTH, origem: 'marketing' }), desk, C.pet)
    await page.locator('[data-entry]').first().waitFor({ timeout: 15000 })
    // Novo lançamento: quem lança pela ala lança sempre de marketing
    await page.locator('[data-testid="new-entry"]').click()
    const dlg = page.locator('[data-testid="entry-dialog"]')
    await dlg.waitFor()
    check((await dlg.locator('[data-testid="entry-marketing"]').count()) === 1, 'diálogo novo já vem com a seção Marketing')
    await dlg.locator('input[placeholder^="Ex.: Servidor"]').fill('E2E Banner para o estande')
    await dlg.locator('#fed-amount').fill('189,00')
    await pickOption(page, dlg.getByRole('combobox', { name: 'Categoria', exact: true }), 'Eventos e ativações')
    await pickOption(page, dlg.getByRole('combobox', { name: 'Ativação', exact: true }), 'E2E Feira Pet Campo Grande')
    await pickOption(page, dlg.getByRole('combobox', { name: 'Campanha', exact: true }), 'E2E Dia dos Pets')
    await dlg.locator('.fd-zone').evaluate((el, bytes) => {
      const dt = new DataTransfer()
      dt.items.add(new File([new Uint8Array(bytes)], 'banner.pdf', { type: 'application/pdf' }))
      for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }))
    }, [...pdfBuf])
    check((await dlg.locator('.fd-item[data-status="queued"]').count()) === 1, 'anexo fica na fila até lançar')
    await shot(page, 'ala-novo-lancamento-d1440')
    await dlg.getByRole('button', { name: 'Lançar' }).click()
    await page.locator('[data-entry]', { hasText: 'E2E Banner para o estande' }).waitFor({ timeout: 15000 })
    const banner = await waitFor(async () => {
      const l = (await ledger('leticia', { companyIds: C.pet, ...monthQ, q: 'Banner' })).data
      return l.items[0]?.files?.length === 1 ? l.items[0] : null
    }, 15000)
    check(banner?.marketing?.groupId === G && banner?.marketing?.activation?.title === 'E2E Feira Pet Campo Grande' && banner?.marketing?.campaign?.name === 'E2E Dia dos Pets' && banner?.amountCents === 18900 && banner?.category === 'Eventos e ativações', 'grava de marketing, com ativação, campanha, valor e categoria da ala', JSON.stringify(banner?.marketing))
    check(banner?.files?.length === 1 && banner?.marketing?.missingInvoice === false, 'o anexo do Financeiro conta como nota (sem "sem nota")')
    const alaSide = await call('marcel', 'GET', `/expenses?month=${MONTH}&companyId=${C.pet}&q=Banner`)
    check(alaSide.data.items?.[0]?.id === banner?.id, 'o lançado no Financeiro aparece na lista da ala (mesmo livro)')
    // Lixeira em lote com Desfazer
    const bannerRow = page.locator('[data-entry]', { hasText: 'E2E Banner para o estande' })
    await bannerRow.locator('input[type=checkbox]').check()
    await page.locator('[data-testid="entries-bulk"]').getByRole('button', { name: 'Mandar para a lixeira' }).click()
    await waitFor(async () => (await bannerRow.count()) === 0, 8000)
    check((await bannerRow.count()) === 0, 'lixeira em lote: a linha some na hora (sem perguntar)')
    const toast = page.locator('[data-sonner-toast]', { hasText: '1 lançamento na lixeira' }).first()
    await toast.waitFor({ timeout: 5000 })
    await toast.locator('[data-button][data-action]').click()
    const back = await waitFor(async () => (await ledger('leticia', { companyIds: C.pet, ...monthQ, q: 'Banner' })).data.items.length === 1, 10000)
    check(!!back, '"Desfazer" devolve o lançamento (API)')
    await bannerRow.waitFor({ timeout: 10000 }).catch(() => {})
    check((await bannerRow.count()) === 1, '"Desfazer" devolve a linha na tela')
    // Exportar pela tela (Excel do Financeiro; PDF e notas da ala no Marketing de um grupo)
    for (const [btn, expected] of [
      [page.getByRole('button', { name: 'Excel', exact: true }), `Financeiro ${MONTH}-01 a ${lastDay(MONTH)}.xlsx`],
      [page.locator('[data-testid="export-ala-pdf"]'), `Relatório financeiro PetJourney ${MONTH}.pdf`],
      [page.locator('[data-testid="export-ala-zip"]'), `Notas fiscais PetJourney ${MONTH}.zip`],
    ]) {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), btn.click()])
      const name = dl.suggestedFilename()
      const p = path.join(FILES, `tela-${name}`)
      await dl.saveAs(p)
      const head = fs.readFileSync(p).subarray(0, 4).toString('latin1')
      check(name === expected && (head.startsWith('PK') || head.startsWith('%PDF')), `tela baixa "${expected}"`, `${name} ${head}`)
    }
    check(bad.length === 0, 'Admin da ala 1440: nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  // ── Acabamento: lançamento rápido e nota solta na linha (o que a aba antiga da ala tinha) ──
  const STAMP = Date.now().toString(36)
  const isCreate = (u) => u.href === `${API}/finance/entries`
  const dropOn = (row, name, type, bytes) =>
    row.evaluate(
      async (el, [n, t, b]) => {
        const dt = new DataTransfer()
        dt.items.add(new File([new Uint8Array(b)], n, { type: t }))
        const fire = (type) => el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }))
        fire('dragenter')
        fire('dragover')
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        const lit = el.classList.contains('is-drop')
        const hint = el.innerText.includes('Solte aqui')
        fire('drop')
        return { lit, hint }
      },
      [name, type, [...bytes]],
    )
  const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

  section('Tela: lançamento rápido e nota na linha, Admin da ala (Letícia, 1440)')
  {
    const { ctx, page, bad } = await open(browser, 'leticia', entries({ empresas: C.pet, mes: MONTH, origem: 'marketing' }), desk, C.pet)
    const quick = page.locator('[data-testid="quick-entry"]')
    await quick.waitFor({ timeout: 15000 })
    check((await quick.locator('[data-testid="quick-marketing"]').count()) === 1, 'lançamento rápido: quem lança pela ala grava de marketing (selo na linha rápida)')
    // A API demora 1,5 s de propósito: a linha tem que aparecer antes da resposta (otimista).
    const slow = async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      await sleep(1500)
      return route.continue()
    }
    await page.route(isCreate, slow)
    const desc = `E2E Rápido ${STAMP}`
    await quick.locator('[data-quick="description"]').fill(desc)
    await pickOption(page, quick.locator('[data-quick="category"]'), 'Brindes')
    const money = quick.getByLabel('Valor do lançamento')
    await money.fill('75,00')
    await money.press('Enter')
    const row = page.locator('tr[data-entry]', { hasText: desc })
    const early = await row.waitFor({ timeout: 800 }).then(() => true).catch(() => false)
    check(early && (await row.getAttribute('data-pending')) !== null, 'Enter grava: a linha aparece na hora, antes da resposta da API (provisória)')
    check(
      (await quick.locator('[data-quick="description"]').inputValue()) === '' &&
        (await page.evaluate(() => document.activeElement?.getAttribute('data-quick'))) === 'description',
      'depois do Enter a descrição e o valor limpam e o foco volta para a descrição (o próximo da sequência)',
    )
    await waitFor(async () => (await row.getAttribute('data-pending')) === null, 8000)
    await page.unroute(isCreate, slow)
    const quickRow = await waitFor(async () => {
      const l = (await ledger('leticia', { companyIds: C.pet, ...monthQ, q: STAMP })).data
      return l.items.find((x) => x.description === desc) ?? null
    }, 8000)
    check(
      quickRow?.marketing?.groupId === G && quickRow?.category === 'Brindes' && quickRow?.amountCents === 7500 && quickRow?.status === 'PAID' && quickRow?.companyId === C.pet,
      'grava de marketing no livro, com a categoria da ala, o valor, pago e a marca da tela',
      JSON.stringify(quickRow).slice(0, 300),
    )
    check((await row.getAttribute('data-pending')) === null && (await row.locator('.fen-missing-note').count()) === 1, 'a linha vira a do servidor (abre, seleciona) e mostra "sem nota"')
    await shot(page, 'acabamento-rapido-ala-d1440')

    // Recusa da API: a linha some, a frase dela aparece e o digitado volta.
    const refuse = (route) =>
      route.request().method() !== 'POST'
        ? route.continue()
        : route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ statusCode: 400, message: 'Categoria fora da lista do Marketing.' }) })
    await page.route(isCreate, refuse)
    const refused = `E2E Recusado ${STAMP}`
    await quick.locator('[data-quick="description"]').fill(refused)
    await money.fill('12,00')
    await money.press('Enter')
    const err = page.locator('[data-testid="quick-error"]')
    await err.waitFor({ timeout: 8000 }).catch(() => {})
    check((await err.count()) === 1 && (await err.innerText()).includes('Categoria fora da lista do Marketing.'), 'recusa da API: a frase da API aparece na linha rápida', (await err.count()) ? await err.innerText() : '')
    check((await page.locator('tr[data-entry]', { hasText: refused }).count()) === 0, 'recusa da API: a linha provisória some da lista')
    check((await quick.locator('[data-quick="description"]').inputValue()) === refused, 'recusa da API: o que foi digitado volta para os campos')
    await page.unroute(isCreate, refuse)
    await quick.locator('[data-quick="description"]').fill('')
    await money.fill('')

    // Nota solta em cima da linha (lançamento de marketing de quem edita na ala: nota fiscal da ala)
    const lit = await dropOn(row, 'nota-rapida.pdf', 'application/pdf', pdfBuf)
    check(lit.lit && lit.hint, 'arrastar a nota para a linha: a linha acende e diz "Solte aqui"', JSON.stringify(lit))
    const withNote = await waitFor(async () => {
      const l = (await ledger('leticia', { companyIds: C.pet, ...monthQ, q: STAMP })).data
      const it = l.items.find((x) => x.description === desc)
      return it?.marketing?.invoices?.length === 1 ? it : null
    }, 20000)
    check(!!withNote && withNote.marketing.missingInvoice === false && withNote.files.length === 0, 'soltar na linha: a nota vira a nota fiscal da ala (MarketingAsset) e o "sem nota" sai na API', JSON.stringify(withNote?.marketing).slice(0, 200))
    const alaList = await call('marcel', 'GET', `/expenses?month=${MONTH}&companyId=${C.pet}&q=${encodeURIComponent(STAMP)}`)
    check(alaList.data.items?.[0]?.invoices?.length === 1, 'a nota aparece no lançamento pela API da ala (entra no zip das notas)')
    await waitFor(async () => (await row.locator('.fen-missing-note').count()) === 0, 8000)
    check((await row.locator('.fen-missing-note').count()) === 0, 'o selo "sem nota" some da linha quando a nota chega')
    await shot(page, 'acabamento-nota-na-linha-ala-d1440')
    // Tipo errado: aviso claro, nada sobe.
    await dropOn(row, 'planilha.exe', 'application/octet-stream', Buffer.from('MZ nada'))
    const typeToast = page.locator('[data-sonner-toast]', { hasText: 'envie PDF, XML ou imagem' }).first()
    check(await typeToast.waitFor({ timeout: 5000 }).then(() => true).catch(() => false), 'arquivo de tipo errado na linha: aviso claro do tipo')
    // "Anexar nota" na linha (quem não arrasta): o seletor de arquivo e o mesmo caminho.
    const attachBtn = row.locator('[data-testid="row-attach"]')
    check((await attachBtn.count()) === 1, 'a linha tem o botão "Anexar nota"')
    const [chooser] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), attachBtn.click()])
    await chooser.setFiles({ name: 'comprovante.png', mimeType: 'image/png', buffer: PNG_1PX })
    const two = await waitFor(async () => {
      const l = (await ledger('leticia', { companyIds: C.pet, ...monthQ, q: STAMP })).data
      return l.items.find((x) => x.description === desc)?.marketing?.invoices?.length === 2
    }, 20000)
    check(!!two, '"Anexar nota" pelo botão sobe a segunda nota no mesmo lançamento')
    check(bad.length === 0, 'lançamento rápido e nota na linha (ala): nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  section('Tela: lançamento rápido da empresa e anexo pela linha (Nicolas, Responsável, 1440)')
  {
    const { ctx, page, bad } = await open(browser, 'nicolas', entries({ empresas: C.pet, mes: MONTH }), desk, C.pet)
    const quick = page.locator('[data-testid="quick-entry"]')
    await quick.waitFor({ timeout: 15000 })
    check((await quick.locator('[data-testid="quick-marketing"]').count()) === 0, 'Responsável em Todas as origens: a linha rápida grava da empresa (sem o selo do Marketing)')
    check((await quick.locator('[data-quick="company"]').count()) === 0, 'uma empresa na tela: sem o seletor de empresa na linha rápida')
    const desc = `MF2E Rápido ${STAMP}`
    await quick.locator('[data-quick="description"]').fill(desc)
    await pickOption(page, quick.locator('[data-quick="category"]'), 'Outros')
    const money = quick.getByLabel('Valor do lançamento')
    await money.fill('42,00')
    await money.press('Enter')
    const row = page.locator('tr[data-entry]', { hasText: desc })
    await row.waitFor({ timeout: 8000 })
    const companyRow = await waitFor(async () => {
      const l = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, q: STAMP })).data
      return l.items.find((x) => x.description === desc) ?? null
    }, 8000)
    check(!!companyRow && !companyRow.marketing && companyRow.kind === 'EXPENSE' && companyRow.amountCents === 4200 && companyRow.category === 'Outros', 'o Responsável grava da empresa (sem Marketing), saída, com a categoria da empresa', JSON.stringify(companyRow).slice(0, 200))
    await waitFor(async () => (await row.getAttribute('data-pending')) === null, 8000)
    // Anexo pela linha (lançamento da empresa: anexo do financeiro)
    const lit = await dropOn(row, 'boleto.pdf', 'application/pdf', fakePdf('boleto'))
    check(lit.lit, 'arrastar para a linha da empresa: a linha acende', JSON.stringify(lit))
    const attached = await waitFor(async () => {
      const l = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, q: STAMP })).data
      return l.items.find((x) => x.description === desc)?.files?.length === 1
    }, 20000)
    check(!!attached, 'soltar na linha da empresa: vira anexo do lançamento (FinanceFile)')
    await waitFor(async () => (await row.locator('.fen-col-files').innerText()).includes('1'), 8000)
    check((await row.locator('.fen-col-files').innerText()).includes('1'), 'a coluna de anexos da linha conta o anexo novo')
    await dropOn(row, 'planilha.txt', 'text/plain', Buffer.from('a;b'))
    const typeToast = page.locator('[data-sonner-toast]', { hasText: 'não é PDF, XML, JPG ou PNG' }).first()
    check(await typeToast.waitFor({ timeout: 5000 }).then(() => true).catch(() => false), 'tipo errado no anexo da empresa: aviso com o nome do arquivo e os tipos aceitos')
    await shot(page, 'acabamento-rapido-empresa-d1440')
    // No Marketing, o Responsável grava de marketing.
    await page.goto(WEB + entries({ empresas: C.pet, mes: MONTH, origem: 'marketing' }), { waitUntil: 'networkidle' })
    await quick.waitFor({ timeout: 10000 })
    check((await quick.locator('[data-testid="quick-marketing"]').count()) === 1, 'Responsável com a Origem em Marketing: a linha rápida grava de marketing')
    const mdesc = `E2E Rápido Responsável ${STAMP}`
    await quick.locator('[data-quick="description"]').fill(mdesc)
    await pickOption(page, quick.locator('[data-quick="category"]'), 'Outros')
    await quick.getByLabel('Valor do lançamento').fill('18,00')
    await quick.getByLabel('Valor do lançamento').press('Enter')
    const mrow = await waitFor(async () => {
      const l = (await ledger('nicolas', { companyIds: C.pet, ...monthQ, q: mdesc })).data
      return l.items[0] ?? null
    }, 8000)
    check(mrow?.marketing?.groupId === G && mrow?.amountCents === 1800, 'o Responsável no Marketing grava lançamento de marketing do grupo da marca', JSON.stringify(mrow?.marketing).slice(0, 200))
    check(bad.length === 0, 'lançamento rápido e anexo (Responsável): nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  section('Tela: Visão geral e Orçamento com o Marketing (Nicolas, 1440)')
  {
    const { ctx, page, bad } = await open(browser, 'nicolas', `/financeiro?empresas=${C.pet}`, desk, C.pet)
    const board = page.locator('[data-testid="marketing-board"]')
    await board.waitFor({ timeout: 15000 })
    const sum = (await call('nicolas', 'GET', `/finance/summary?companyIds=${C.pet}&month=${MONTH}`)).data
    const line = sum.marketing.find((l) => l.companyId === C.pet)
    check((await txt(board.locator(`tr[data-brand="${C.pet}"]`))).includes(brl(line?.expense ?? 0)), '"Marketing no mês por marca": total da marca = recorte da API', brl(line?.expense ?? 0))
    check((await txt(page.locator('[data-kpi="out"] dd'))) === brl(sum.expense), 'Saídas = resumo (o Marketing dentro, uma vez)')
    check(((await board.locator('[data-testid="marketing-board-open"]').getAttribute('href')) ?? '').includes('origem=marketing'), 'o quadro leva a Lançamentos com a origem Marketing')
    await shot(page, 'responsavel-visao-geral-d1440')
    await page.goto(`${WEB}/financeiro/orcamento?empresas=${C.pet}&mes=${MONTH}`, { waitUntil: 'networkidle' })
    const block = page.locator('[data-testid="budget-marketing"]')
    await block.waitFor({ timeout: 15000 })
    check((await page.locator('.fbv-table').count()) === 1, 'Orçamento: a grade da empresa continua')
    check((await txt(block.locator('.fb-table tbody tr', { hasText: 'Gráfica' }))).includes('R$ 600,00'), 'bloco Marketing: o orçado da ala (Gráfica R$ 600,00)')
    await block.getByRole('button', { name: 'Editar orçado de Brindes' }).click()
    await page.keyboard.type('300')
    await page.keyboard.press('Enter')
    const saved = await waitFor(async () => {
      const b = await call('leticia', 'GET', `/budgets?year=${MONTH.slice(0, 4)}&companyId=${C.pet}`)
      return (b.data ?? []).some((x) => x.month === MONTH && x.category === 'Brindes' && x.amountCents === 30000)
    }, 8000)
    check(!!saved, 'o Dono da ala edita o orçado do Marketing na célula (Enter grava R$ 300,00)')
    await shot(page, 'responsavel-orcamento-marketing-d1440')
    check(bad.length === 0, 'Visão geral e Orçamento: nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  section('Tela: redirecionamentos e o link da campanha')
  {
    const old = `/financeiro/marketing?${new URLSearchParams({ mes: MONTH, grupo: G, marca: C.pet, semNota: '1' }).toString()}`
    const { ctx, page, bad } = await open(browser, 'leticia', old, desk, C.pet)
    await page.waitForURL(/\/financeiro\/lancamentos/, { timeout: 10000 })
    const u = new URL(page.url())
    check(u.searchParams.get('origem') === 'marketing' && u.searchParams.get('mes') === MONTH && u.searchParams.get('grupo') === G && u.searchParams.get('empresas') === C.pet && u.searchParams.get('semNota') === '1', '/financeiro/marketing abre Lançamentos com origem, mês, grupo, marca e filtro', u.search)
    await page.locator('[data-entry]').first().waitFor({ timeout: 10000 }).catch(() => {})
    check((await page.locator('[data-testid="marketing-filter-chips"]').innerText()).includes('Grupo'), 'o filtro do grupo aparece em chip (e sai pelo X)')
    const o = await origins(page)
    check(o.length > 0 && o.every((x) => x === 'marketing'), 'só lançamentos de marketing', o.join(','))
    await page.goto(`${WEB}/marketing/financeiro?${new URLSearchParams({ mes: MONTH, marca: C.pet }).toString()}`, { waitUntil: 'networkidle' })
    await page.waitForURL(/\/financeiro\/lancamentos/, { timeout: 10000 })
    const u2 = new URL(page.url())
    check(u2.searchParams.get('origem') === 'marketing' && u2.searchParams.get('empresas') === C.pet, 'o link mais antigo /marketing/financeiro também cai na tela única', u2.search)
    await page.goto(`${WEB}/financeiro/marketing?${new URLSearchParams({ aba: 'orcamento', marca: C.pet, mes: MONTH }).toString()}`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="budget-marketing"]').waitFor({ timeout: 10000 })
    check(new URL(page.url()).pathname === '/financeiro/orcamento', 'a aba Orçamento da área antiga abre o Orçamento com o bloco Marketing')
    await page.goto(`${WEB}/marketing`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(400)
    check((await page.locator('a[href^="/financeiro/marketing"], a[href^="/marketing/financeiro"]').count()) === 0, 'nenhum link da ala aponta para a área antiga')
    await page.goto(`${WEB}/marketing/campanhas?campanha=${X.campPet}`, { waitUntil: 'networkidle' })
    const link = page.locator('[data-action="open-finance"]').first()
    await link.waitFor({ timeout: 10000 })
    await link.click()
    await page.waitForURL(/\/financeiro\/lancamentos/, { timeout: 10000 })
    const u3 = new URL(page.url())
    check(u3.searchParams.get('campanha') === X.campPet && u3.searchParams.get('origem') === 'marketing', '"Abrir no Financeiro" da campanha leva aos lançamentos dela', u3.search)
    await page.locator('[data-entry]').first().waitFor({ timeout: 10000 })
    const rows = await page.locator('[data-entry]').allInnerTexts()
    check(rows.length > 0 && rows.every((t) => t.includes('E2E Dia dos Pets')), 'a lista da campanha só tem lançamentos dela (selo)', rows.join(' | ').slice(0, 300))
    await shot(page, 'campanha-no-financeiro-d1440')
    check(bad.length === 0, 'redirecionamentos: nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  section('Tela: quem só tem a ala (T2.8): Visualizador 1440 e freelancer 375')
  {
    const { ctx, page, bad } = await open(browser, 'diretoria', '/financeiro/lancamentos', desk, null)
    await page.locator('[data-testid="entries-marketing-only"]').waitFor({ timeout: 15000 })
    await page.locator('[data-entry]').first().waitFor({ timeout: 10000 })
    const text = await page.locator('.fm-page').innerText()
    check(!text.includes('MF2E Aluguel') && !text.includes('MF2E Assinaturas'), 'Visualizador: nenhum lançamento da empresa na tela')
    check((await origins(page)).every((x) => x === 'marketing'), 'Visualizador: só linhas de marketing')
    check((await page.locator('[data-testid="new-entry"]').count()) === 0 && (await page.locator('[data-entry] input[type=checkbox]').count()) === 0, 'Visualizador: sem "Novo lançamento" e sem seleção')
    check((await page.locator('[data-filter="origem"]').count()) === 0, 'sem o filtro Origem (é tudo Marketing)')
    check((await page.locator('[data-testid="quick-entry"]').count()) === 0 && (await page.locator('[data-testid="row-attach"]').count()) === 0, 'Visualizador: sem lançamento rápido e sem "Anexar nota" na linha (só lê)')
    await page.locator('[data-entry]', { hasText: 'Folders da Feira' }).click()
    const dlg = page.locator('[data-testid="entry-dialog"]')
    await dlg.waitFor()
    check((await dlg.getByRole('button', { name: 'Salvar' }).count()) === 0 && (await dlg.locator('input').first().isDisabled()), 'Visualizador abre o lançamento só para ler')
    await shot(page, 'visualizador-dialogo-d1440')
    await dlg.getByRole('button', { name: 'Fechar' }).last().click()
    await page.goto(`${WEB}/financeiro`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="overview-marketing-only"]').waitFor({ timeout: 10000 })
    check((await page.locator('[data-kpi="in"]').count()) === 0 && (await page.locator('[data-testid="marketing-board"]').count()) === 1, 'Visão geral do Visualizador: números do Marketing, sem as entradas da empresa')
    await shot(page, 'visualizador-visao-geral-d1440')
    await page.goto(`${WEB}/financeiro/orcamento`, { waitUntil: 'networkidle' })
    await page.locator('[data-testid="budget-marketing"]').first().waitFor({ timeout: 10000 })
    check((await page.locator('.fbv-table').count()) === 0, 'Orçamento do Visualizador: só o bloco Marketing (sem a grade da empresa)')
    check((await page.locator('[data-testid="budget-marketing"] .fb-cell').count()) === 0, 'Visualizador não edita o orçado da ala')
    await setViewerSeesFinance(false)
    await page.goto(`${WEB}/financeiro/lancamentos`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(800)
    const denied = (await page.getByText('Esta área é de quem tem papel no financeiro').count()) + (await page.getByText('O Financeiro não está liberado para você').count())
    check(denied >= 1 && (await page.locator('[data-entry]').count()) === 0, 'viewerSeesFinance = false: a tela mostra o aviso, sem lançamento')
    await setViewerSeesFinance(true)
    check(bad.length === 0, 'Visualizador: nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }
  {
    const { ctx, page, bad } = await open(browser, 'freela', entries({ origem: 'marketing', mes: MONTH }), phone, null)
    await page.locator('[data-testid="entries-cards"]').waitFor({ timeout: 15000 })
    await shot(page, 'freela-lancamentos-m375')
    const text = await page.locator('[data-testid="entries-cards"]').innerText()
    check(!text.includes('Anúncio LinkedIn EMMI') && !text.includes('MF2E'), 'freelancer não vê a Emmitec nem a empresa')
    check(text.includes('Folders da Feira'), 'freelancer vê o Marketing da PetJourney')
    check((await page.locator('[data-testid="new-entry"]').count()) === 1, 'freelancer (Editor da marca) lança')
    check((await page.locator('[data-testid="quick-entry"]').count()) === 0, 'celular: sem a linha rápida (o caminho é o "Novo lançamento")')
    check((await page.locator('[data-testid="entries-cards"] [data-testid="row-attach"]').count()) > 0, 'celular: "Anexar nota" sempre à vista no cartão de quem edita')
    const menu = page.locator('[data-testid="mo-finance-menu"] a')
    check(
      JSON.stringify(await menu.allInnerTexts()) === JSON.stringify(['Visão geral', 'Lançamentos', 'Orçamento']) &&
        (await page.locator('[data-testid="mo-finance-menu"] [aria-current="page"]').innerText()) === 'Lançamentos',
      'moldura de quem só tem a ala: o Financeiro tem Visão geral, Lançamentos e Orçamento (Lançamentos aceso)',
      JSON.stringify(await menu.allInnerTexts()),
    )
    const sw = await noSideScroll(page)
    check(sw.doc <= 375 && sw.main <= 1, 'freelancer 375: sem rolagem lateral', JSON.stringify(sw))
    const small = await page.evaluate(() => {
      const out = []
      for (const el of document.querySelectorAll('.fm-page button, .fm-page a.mk-btn')) {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue
        if (r.height < 43.5) out.push(`${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)} ${Math.round(r.height)}`)
      }
      return out
    })
    check(small.length === 0, 'freelancer 375: alvos de toque com 44 px', small.join(' | '))
    check(bad.length === 0, 'freelancer: nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  section('Tela: Responsável no celular (375), Lançamentos de marketing')
  {
    const { ctx, page, bad } = await open(browser, 'nicolas', entries({ empresas: C.pet, origem: 'marketing', mes: MONTH }), phone, C.pet)
    await page.locator('[data-testid="entries-cards"]').waitFor({ timeout: 15000 })
    await shot(page, 'responsavel-marketing-m375')
    check((await page.locator('[data-testid="entries-cards"] [data-origin="marketing"]').count()) > 0, 'celular: o selo de Marketing aparece no cartão')
    const sw = await noSideScroll(page)
    check(sw.doc <= 375 && sw.main <= 1, 'Responsável 375: sem rolagem lateral', JSON.stringify(sw))
    await page.locator('[data-entry]', { hasText: 'Folders da Feira' }).click()
    await page.locator('[data-testid="entry-dialog"]').waitFor()
    await page.waitForTimeout(300)
    await shot(page, 'responsavel-dialogo-m375')
    const sw2 = await noSideScroll(page)
    check(sw2.doc <= 375, 'diálogo com a seção Marketing no celular sem rolagem lateral', JSON.stringify(sw2))
    check(bad.length === 0, 'Responsável 375: nenhuma 401/5xx', bad.join(', '))
    await ctx.close()
  }

  await browser.close()
}

;(async () => {
  await db.connect()
  for (const k of ['nicolas', 'leticia', 'marcel', 'freela', 'diretoria', 'luis']) await login(k)
  try {
    if (ONLY !== 'teto') {
      await ensureManager()
      if (ONLY !== 'ui') {
        await resetData()
        await apiPart()
      } else {
        // ONLY=ui reaproveita o que o último roteiro criou.
        const one = async (sql, p) => (await db.query(sql, p)).rows[0]?.id
        X.campPet = await one(`SELECT id FROM "MarketingCampaign" WHERE "groupId"=$1 AND name='E2E Dia dos Pets'`, [G])
        E.meta = { id: await one(`SELECT id FROM "FinanceEntry" WHERE "marketingGroupId"=$1 AND "sourceKey" IS NOT NULL ORDER BY "createdAt" DESC`, [G]) }
        E.aluguel = { id: await one(`SELECT id FROM "FinanceEntry" WHERE description='MF2E Aluguel do escritório' AND "deletedAt" IS NULL`) }
      }
    }
    if (ONLY !== 'api' && ONLY !== 'teto') await uiPart()
    if (ONLY !== 'api' && ONLY !== 'ui') await tetoPart()
  } catch (e) {
    check(false, 'roteiro rodou até o fim', e.stack)
  } finally {
    await setViewerSeesFinance(true).catch(() => undefined)
    await db.end()
  }
  check(apiBad.length === 0, 'chamadas diretas à API: nenhuma 401/5xx', apiBad.join(', '))
  console.log(`\n${oks} OK, ${fails} falha(s)`)
  console.log(fails ? `${fails} FALHA(S)` : 'TUDO OK')
  process.exit(fails ? 1 : 0)
})()
