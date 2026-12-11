// Notas fiscais inteligentes e Pix, pela API e pela tela:
// spec docs/specs/2026/q4/q4-3/central/04-notas-inteligentes-e-pix.md. Edge headless, API real, banco do harness.
//   api      leitura do XML (NFS-e nacional) e do PDF (DANFSe gerado), 404 para quem não é dono do arquivo,
//            prévia das conferências (tomador errado, combinado escondido da pessoa), envio grava o que
//            foi lido, mesma chave = 409, dados de recebimento (validação, cifra no banco, reveal),
//            D17 (detalhe do Responsável em claro, dona sem), Pix (404 para Leitura, outra empresa e a
//            dona; 409 antes de conferir; CRC certo; histórico), "Pedir os dados" (sino da pessoa)
//   tela     Ana: soltar o XML preenche com "lido do XML", tomador errado avisa antes de enviar,
//            "você mudou", enviar; "Meus dados de recebimento" (cadastrar, mascarado)
//            Responsável: conferências em destaque, Conferir, QR + "Copiar Pix copia e cola" (o texto
//            copiado = o da API), "Marcar como paga" no bloco, sinal na lista, foco preso na folha
//   prints   claro e escuro, 375/768/1440, em prints/notas-pix/
//
// Uso: PGPORT=55442 API=http://127.0.0.1:3631 WEB=http://localhost:5311 HARNESS_DB=wf_pix node notas-pix-e2e.cjs
// Escreve só no banco do harness: zera as tabelas do financeiro no começo (roda de novo do zero).
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const pg = require('pg')
const { pickOption } = require('./app-select.cjs')

const API = process.env.API ?? 'http://127.0.0.1:3631'
const WEB = process.env.WEB ?? 'http://localhost:5311'
const DB = process.env.HARNESS_DB ?? 'wf_pix'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'notas-pix')
const FILES = path.join(os.tmpdir(), `nevo-notas-pix-e2e-${DB}`)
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
const ISSUE = ymd(new Date(Date.now() - 2 * 86400000))
const brDate = (s) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`
const txt = async (loc) => (await loc.innerText()).replace(/ /g, ' ')

// ── Documentos e arquivos de nota (dados fictícios, estrutura de verdade) ───
const PRESTADOR = '11222333000181'
const OUTRA = '99888777000100'
const CPF_ANA = '52998224725'
let TOMADOR = '' // o CNPJ da PetJourney no banco (lido no setup)
const RUN = crypto.randomBytes(3).toString('hex')
let keySeq = Number.parseInt(RUN, 16) % 900000000

function nfseKey(number) {
  keySeq++
  return '3550308' + '2' + '2' + PRESTADOR + String(number).padStart(13, '0') + TODAY.slice(2, 4) + TODAY.slice(5, 7) + String(keySeq).padStart(9, '0') + '1'
}
function nfseXml({ toma = TOMADOR, number = 123, vServ = '8000.00', key = nfseKey(number) } = {}) {
  return {
    key,
    buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">
  <infNFSe Id="NFS${key}">
    <xLocEmi>São Paulo</xLocEmi><nNFSe>${number}</nNFSe><cLocIncid>3550308</cLocIncid><ambGer>2</ambGer><tpEmis>1</tpEmis><cStat>100</cStat>
    <dhProc>${ISSUE}T10:15:32-03:00</dhProc>
    <emit><CNPJ>${PRESTADOR}</CNPJ><IM>12345678</IM><xNome>ANA BEATRIZ DESENVOLVIMENTO DE SOFTWARE LTDA</xNome></emit>
    <valores><vBC>${vServ}</vBC><pAliqAplic>2.00</pAliqAplic><vISSQN>160.00</vISSQN><vTotalRet>0.00</vTotalRet><vLiq>${vServ}</vLiq></valores>
    <DPS versao="1.00"><infDPS Id="DPS355030821122233300018100001${String(number).padStart(15, '0')}">
      <tpAmb>1</tpAmb><dhEmi>${ISSUE}T10:14:50-03:00</dhEmi><serie>1</serie><nDPS>${number}</nDPS><dCompet>${PREV}-28</dCompet>
      <prest><CNPJ>${PRESTADOR}</CNPJ></prest>
      <toma><CNPJ>${toma}</CNPJ><xNome>PETJOURNEY TECNOLOGIA LTDA</xNome></toma>
      <serv><cServ><cTribNac>010101</cTribNac><xDescServ>Desenvolvimento do aplicativo</xDescServ></cServ></serv>
      <valores><vServPrest><vServ>${vServ}</vServ></vServPrest></valores>
    </infDPS></DPS>
  </infNFSe>
</NFSe>
`, 'utf8'),
  }
}
/** DANFSe em PDF (gerado com o pdfkit da API, como o teste unitário). */
function danfsePdf(key) {
  const PDFDocument = require(path.join(__dirname, '../../../workflow-api/node_modules/pdfkit'))
  return new Promise((resolve) => {
    const doc = new PDFDocument({ autoFirstPage: false })
    const chunks = []
    doc.on('data', (c) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.addPage()
    doc.fontSize(8)
    const row = (y, cells) => cells.forEach(([x, t]) => doc.text(t, x, y, { lineBreak: false }))
    const fmt = (d) => `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    row(40, [[40, 'DANFSe v1.0'], [200, 'Documento Auxiliar da NFS-e']])
    row(60, [[40, 'Chave de Acesso da NFS-e']])
    row(72, [[40, key]])
    row(95, [[40, 'Número da NFS-e'], [200, 'Competência da NFS-e'], [360, 'Data e Hora da emissão da NFS-e']])
    row(107, [[40, '321'], [200, `28/${PREV.slice(5, 7)}/${PREV.slice(0, 4)}`], [360, `${brDate(ISSUE)} 10:15:32`]])
    row(160, [[40, 'EMITENTE DA NFS-e'], [200, 'CNPJ / CPF / NIF']])
    row(172, [[40, 'Prestador do Serviço'], [200, fmt(PRESTADOR)]])
    row(220, [[40, 'TOMADOR DO SERVIÇO'], [200, 'CNPJ / CPF / NIF']])
    row(232, [[200, fmt(TOMADOR)]])
    row(362, [[40, 'Valor do Serviço'], [200, 'Desconto Condicionado']])
    row(374, [[40, 'R$ 3.210,00'], [200, '-']])
    doc.end()
  })
}

// CRC16-CCITT (0x1021, 0xFFFF): a mesma conta do Banco Central, para conferir o payload.
function crc16(s) {
  let crc = 0xffff
  for (const b of Buffer.from(s, 'utf8')) {
    crc ^= b << 8
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}
function tlv(payload) {
  const out = {}
  let i = 0
  while (i < payload.length) {
    const id = payload.slice(i, i + 2)
    const len = Number(payload.slice(i + 2, i + 4))
    out[id] = payload.slice(i + 4, i + 4 + len)
    i += 4 + len
  }
  return out
}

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
const xff = (who) => ({ 'x-forwarded-for': `10.43.0.${WHO_IP[who] ?? 9}` })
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
  const data = ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer())
  return { status: r.status, data }
}
const inbox = async (who, companyId) => {
  const r = await api(who, 'GET', '/inbox', undefined, { 'x-company-id': companyId })
  return Array.isArray(r.data) ? r.data : (r.data?.items ?? [])
}
async function upload(who, companyId, name, mimeType, bytes) {
  const t = await api(who, 'POST', '/finance/my-notes/upload-url', { companyId, name, mimeType, size: bytes.length })
  if (t.status >= 300) throw new Error(`upload-url ${t.status} ${JSON.stringify(t.data)}`)
  const put = await fetch(t.data.uploadUrl, { method: 'PUT', headers: { 'content-type': mimeType, ...(t.data.headers ?? {}) }, body: bytes })
  if (!put.ok) throw new Error(`PUT ${put.status}`)
  const c = await api(who, 'POST', `/finance/files/${t.data.fileId}/confirm`)
  if (c.status >= 300) throw new Error(`confirm ${c.status} ${JSON.stringify(c.data)}`)
  return t.data.fileId
}

const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
async function setup() {
  for (const t of ['FinanceFile', 'FinanceEntry', 'FiscalNote', 'FinanceRecurring', 'FinanceBudget', 'FinanceLog', 'FinanceReminder', 'FinanceSettings', 'FinanceMember', 'FinancePaymentProfile']) {
    await db.query(`DELETE FROM "${t}"`)
  }
  await db.query(`DELETE FROM "Notification" WHERE type LIKE 'FINANCE_%'`)
  TOMADOR = (await db.query('SELECT cnpj FROM "Company" WHERE id=$1', [C.pet])).rows[0].cnpj.replace(/\D/g, '')
  const put = (company, user, body) => api('nicolas', 'PUT', `/finance/c/${company}/members/${user}`, body)
  const r = await put(C.pet, U.nicolas, { financeRole: 'MANAGER' })
  if (r.status >= 300) throw new Error(`bootstrap: ${r.status} ${JSON.stringify(r.data)}`)
  await put(C.pet, U.leticia, { financeRole: 'VIEWER' })
  await put(C.pet, U.ana, { sendsInvoice: true, invoiceDueDay: 28, expectedAmountCents: 750000 })
  await put(C.pet, U.marcel, { sendsInvoice: true, invoiceDueDay: 28 })
  // Auditoria M2: o combinado só vale depois do aceite da própria pessoa.
  for (const who of ['ana', 'marcel']) await api(who, 'POST', `/finance/my-invoice-requests/${C.pet}/accept`)
  // O Luis cuida do financeiro da Sentia (onde a Ana não está): MANAGER sem nota dela.
  const s = await put(C.sentia, U.luis, { financeRole: 'MANAGER' })
  if (s.status >= 300) throw new Error(`sentia: ${s.status} ${JSON.stringify(s.data)}`)
}

const S = {}

async function partApi() {
  section('api: leitura, conferências, dados de recebimento e Pix')
  // Leitura do XML
  const x = nfseXml()
  const f1 = await upload('ana', C.pet, 'nfse.xml', 'application/xml', x.buffer)
  const read = await api('ana', 'POST', `/finance/files/${f1}/read`)
  const fl = read.data.fields ?? {}
  check('api', read.status === 200 && read.data.source === 'xml' && read.data.layout === 'nfse-nacional', 'leitura: XML da NFS-e nacional reconhecido', JSON.stringify(read.data).slice(0, 300))
  check(
    'api',
    fl.number === '123' && fl.amountCents === 800000 && fl.issueDate === ISSUE && fl.competence === PREV && fl.takerDoc === TOMADOR && fl.issuerDoc === PRESTADOR && fl.verificationCode === x.key,
    'leitura: número, valor, emissão, competência, tomador, prestador e chave',
    JSON.stringify(fl),
  )
  check('api', read.data.confidence?.amountCents === 'high', 'leitura: confiança alta no XML')
  for (const who of ['marcel', 'nicolas']) {
    const r = await api(who, 'POST', `/finance/files/${f1}/read`)
    check('api', r.status === 404, `leitura: ${who} (não é dono do arquivo) leva 404`, r.status)
  }
  // Leitura do PDF (DANFSe)
  const fpdf = await upload('ana', C.pet, 'danfse.pdf', 'application/pdf', await danfsePdf(nfseKey(321)))
  const rp = await api('ana', 'POST', `/finance/files/${fpdf}/read`)
  check('api', rp.status === 200 && rp.data.source === 'pdf' && rp.data.fields.amountCents === 321000 && rp.data.fields.number === '321' && rp.data.fields.takerDoc === TOMADOR, 'leitura: DANFSe em PDF pelo texto (valor, número, tomador)', JSON.stringify(rp.data.fields))
  check('api', rp.data.confidence?.amountCents === 'medium', 'leitura: PDF com confiança média (a tela pede para conferir)')
  // Prévia: tomador errado e o combinado escondido da pessoa
  const wrong = nfseXml({ toma: OUTRA, number: 124 })
  const fw = await upload('ana', C.pet, 'nfse-errada.xml', 'application/xml', wrong.buffer)
  const pv = await api('ana', 'POST', '/finance/my-notes/checks', { companyId: C.pet, competence: PREV, amountCents: 800000, fileIds: [fw] })
  const codes = (pv.data.checks ?? []).map((c) => c.code)
  check('api', pv.status === 200 && codes.includes('TAKER_MISMATCH'), 'prévia: tomador diferente do CNPJ da empresa avisa', JSON.stringify(pv.data))
  check('api', !codes.includes('AMOUNT_DEAL') && !JSON.stringify(pv.data).includes('7.500'), 'prévia: o combinado (só do Responsável) não aparece para a pessoa')
  // Envio grava o que foi lido; a mesma chave bloqueia
  const sent = await api('ana', 'POST', '/finance/my-notes', { companyId: C.pet, competence: PREV, amountCents: 800000, number: '123', fileIds: [f1] })
  S.apiNote = sent.data
  check('api', sent.status === 201 && sent.data.takerDoc === TOMADOR && sent.data.verificationCode === x.key && sent.data.reading?.source === 'xml', 'envio: a nota guarda tomador, chave e a origem da leitura', JSON.stringify(sent.data).slice(0, 300))
  check('api', (sent.data.checks ?? []).length === 0, 'envio: para a dona, nenhuma conferência (o combinado não aparece)', JSON.stringify(sent.data.checks))
  const row = (await db.query('SELECT checks, extracted FROM "FiscalNote" WHERE id=$1', [sent.data.id])).rows[0]
  check('api', Array.isArray(row.checks) && row.checks.some((c) => c.code === 'AMOUNT_DEAL' && c.audience === 'manager') && row.extracted?.source === 'xml', 'banco: checks com o combinado (para o Responsável) e extracted gravados', JSON.stringify(row).slice(0, 300))
  const asManager = await api('nicolas', 'GET', `/finance/notes/${sent.data.id}`)
  check('api', (asManager.data.checks ?? []).some((c) => c.code === 'AMOUNT_DEAL'), 'Responsável vê "valor diferente do combinado" no detalhe')
  const listM = await api('nicolas', 'GET', `/finance/notes?companyIds=${C.pet}&competence=${PREV}`)
  const inList = (listM.data.items ?? []).find((n) => n.id === sent.data.id)
  check('api', inList && (inList.checks ?? []).some((c) => c.code === 'AMOUNT_DEAL') && inList.payment === null, 'lista do Responsável: conferências e o resumo de Pix (ainda sem dados)', JSON.stringify(inList).slice(0, 300))
  const dupFile = await upload('ana', C.pet, 'nfse-de-novo.xml', 'application/xml', x.buffer)
  const pvDup = await api('ana', 'POST', '/finance/my-notes/checks', { companyId: C.pet, competence: PREV, amountCents: 800000, fileIds: [dupFile] })
  check('api', (pvDup.data.checks ?? [])[0]?.code === 'DUPLICATE_KEY' && pvDup.data.checks[0].level === 'error', 'prévia: mesma chave de acesso já enviada aparece como erro')
  const dup = await api('ana', 'POST', '/finance/my-notes', { companyId: C.pet, competence: PREV, amountCents: 800000, fileIds: [dupFile] })
  check('api', dup.status === 409 && /mesma chave de acesso/.test(dup.data.message), 'envio repetido (mesma chave): 409 com a frase', JSON.stringify(dup.data))
  // Dados de recebimento
  const badCpf = await api('ana', 'PUT', '/finance/my-payment-profile', { pixKeyType: 'CPF', pixKey: '529.982.247-24', holderName: 'Ana', city: 'São Paulo' })
  check('api', badCpf.status === 400 && /CPF inválido/.test(badCpf.data.message), 'chave CPF com dígito errado: 400 com a frase', JSON.stringify(badCpf.data))
  const badPhone = await api('ana', 'PUT', '/finance/my-payment-profile', { pixKeyType: 'PHONE', pixKey: '(11) 3123-4567', holderName: 'Ana', city: 'São Paulo' })
  check('api', badPhone.status === 400, 'celular sem o 9: 400')
  const pp = await api('ana', 'PUT', '/finance/my-payment-profile', { pixKeyType: 'CPF', pixKey: '529.982.247-25', holderName: 'Ana Beatriz Conceição', city: 'São Paulo', bankName: 'Banco Exemplo', bankAccount: '0001 / 12345-6' })
  check('api', pp.status === 200 && pp.data.pixKeyMasked === '***.982.247-**' && pp.data.pixKey === undefined && pp.data.pixReady, 'dados salvos e devolvidos mascarados', JSON.stringify(pp.data))
  const dbRow = (await db.query('SELECT * FROM "FinancePaymentProfile" WHERE "userId"=$1', [U.ana])).rows[0]
  check('api', dbRow && !JSON.stringify(dbRow).includes(CPF_ANA) && !JSON.stringify(dbRow).includes('12345-6') && /^[0-9a-z:]{40,}$/i.test(dbRow.pixKeyEnc), 'banco: chave e conta cifradas (nada em claro)')
  const rev = await api('ana', 'GET', '/finance/my-payment-profile?reveal=1')
  check('api', rev.data.pixKey === CPF_ANA && rev.data.bankAccount === '0001 / 12345-6', 'a própria pessoa lê em claro pedindo (reveal)')
  // D17 e o Pix
  const dAna = await api('ana', 'GET', `/finance/notes/${sent.data.id}`)
  check('api', dAna.status === 200 && dAna.data.paymentProfile === undefined, 'a dona abre a nota sem o bloco de dados de quem paga')
  const dNico = await api('nicolas', 'GET', `/finance/notes/${sent.data.id}`)
  check('api', (dNico.data.paymentProfile ?? null) === null && !JSON.stringify(dNico.data).includes(CPF_ANA), 'nota só Enviada: nem o Responsável recebe os dados em claro (D17 estreita)')
  const pixSent = await api('nicolas', 'GET', `/finance/notes/${sent.data.id}/pix`)
  check('api', pixSent.status === 409 && /Confira a nota/.test(pixSent.data.message), 'Pix de nota ainda não conferida: 409 com a frase')
  await api('nicolas', 'POST', `/finance/notes/${sent.data.id}/approve`)
  const dNico2 = await api('nicolas', 'GET', `/finance/notes/${sent.data.id}`)
  check('api', dNico2.data.paymentProfile?.pixKey === CPF_ANA, 'nota Conferida: o Responsável lê os dados em claro para pagar')
  const viewed = await waitFor(async () => (await inbox('ana', C.nevo)).find((n) => n.type === 'FINANCE_PAYMENT_VIEWED'), 8000)
  check('api', !!viewed && /viu seus dados de recebimento/.test(viewed.title), 'a Ana recebe no sino quem viu os dados dela', viewed)
  const viewLog = (await db.query(`SELECT count(*)::int n FROM "FinanceLog" WHERE "entityId"=$1 AND verb='payment_viewed'`, [sent.data.id])).rows[0].n
  check('api', viewLog === 1, 'a leitura fica no histórico da nota (uma vez por dia)', viewLog)
  for (const who of ['leticia', 'luis', 'ana', 'marcel']) {
    const r = await api(who, 'GET', `/finance/notes/${sent.data.id}/pix`)
    check('api', r.status === 404 && !JSON.stringify(r.data).includes(CPF_ANA), `Pix: ${who} leva 404 sem dado nenhum`, r.status)
  }
  const pix = await api('nicolas', 'GET', `/finance/notes/${sent.data.id}/pix`)
  const p = pix.data.payload ?? ''
  const t = tlv(p)
  check('api', pix.status === 200 && crc16(p.slice(0, -4)) === p.slice(-4), 'Pix: payload com CRC16 certo', p)
  check('api', tlv(t['26'] ?? '')['01'] === CPF_ANA && t['54'] === '8000.00' && t['59'] === 'Ana Beatriz Conceicao' && t['60'] === 'Sao Paulo' && t['58'] === 'BR' && t['53'] === '986', 'Pix: chave, valor da nota, nome e cidade sem acento', JSON.stringify(t))
  S.pixPayload = p
  const logs = (await db.query(`SELECT "actorId", summary FROM "FinanceLog" WHERE "entityId"=$1 AND verb='pix'`, [sent.data.id])).rows
  check('api', logs.length === 1 && logs[0].actorId === U.nicolas, 'histórico: quem gerou o Pix', JSON.stringify(logs))
  // "Pedir os dados" para o Marcel (sem dados)
  const fm = await upload('marcel', C.pet, 'nf-marcel.xml', 'application/xml', nfseXml({ number: 900 }).buffer)
  const nm = await api('marcel', 'POST', '/finance/my-notes', { companyId: C.pet, competence: PREV, amountCents: 800000, fileIds: [fm] })
  S.marcelNote = nm.data
  check('api', nm.status === 201, 'nota do Marcel enviada', JSON.stringify(nm.data).slice(0, 200))
  await api('nicolas', 'POST', `/finance/notes/${nm.data.id}/approve`)
  const noPix = await api('nicolas', 'GET', `/finance/notes/${nm.data.id}/pix`)
  check('api', noPix.status === 409 && /ainda não cadastrou/.test(noPix.data.message), 'Pix de quem não cadastrou: 409 pedindo os dados')
  const ask = await api('nicolas', 'POST', `/finance/notes/${nm.data.id}/ask-payment`)
  check('api', ask.status === 200 && ask.data.sent === true, '"Pedir os dados": enviado')
  const ask2 = await api('nicolas', 'POST', `/finance/notes/${nm.data.id}/ask-payment`)
  check('api', ask2.data.sent === false, '"Pedir os dados" de novo no mesmo dia: não repete')
  const bell = await waitFor(async () => (await inbox('marcel', C.emmitec)).find((n) => n.type === 'FINANCE_PAYMENT_REQUESTED'), 8000)
  check('api', !!bell && bell.link === '/notas-fiscais?recebimento=1', 'o Marcel recebe no sino (com outra empresa ativa) o pedido com o link dos dados')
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
  })
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB })
  await ctx.addInitScript(([tk, th, c]) => {
    localStorage.setItem('token', tk)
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
const noHScroll = async (page) =>
  page.evaluate(() => ({ doc: document.documentElement.scrollWidth - document.documentElement.clientWidth, main: (document.querySelector('main')?.scrollWidth ?? 0) - (document.querySelector('main')?.clientWidth ?? 0) }))

async function openSendDialog(page) {
  await page.locator('[data-testid="send-note"]').click()
  const dlg = page.locator('[data-testid="note-dialog"]')
  await dlg.waitFor()
  const combo = dlg.getByRole('combobox', { name: 'Empresa' })
  if (await combo.count()) await pickOption(page, combo, 'PetJourney')
  return dlg
}

async function partTelaAna(vp = 'd1440') {
  section(`tela: Ana envia soltando o XML (${vp})`)
  const { ctx, page, bad, errors } = await open('ana', '/notas-fiscais', vp)
  // Tomador errado: avisa antes de enviar
  let dlg = await openSendDialog(page)
  const wrong = nfseXml({ toma: OUTRA, number: 555 })
  await dlg.locator('.fd-input').setInputFiles({ name: 'nfse-tomador-errado.xml', mimeType: 'application/xml', buffer: wrong.buffer })
  const taker = dlg.locator('[data-testid="note-checks"] [data-code="TAKER_MISMATCH"]')
  await taker.waitFor({ timeout: 15000 })
  const msg = await txt(taker)
  check('tela', msg.includes('99.888.777/0001-00'), 'tomador errado: aviso com o CNPJ do tomador antes de enviar', msg)
  check('tela', !(await txt(dlg)).includes('combinado'), 'o combinado nunca aparece para a Ana')
  if (vp === 'd1440') await shot(page, 'enviar-tomador-errado-light-d1440')
  await dlg.getByRole('button', { name: 'Cancelar' }).click()
  await dlg.waitFor({ state: 'detached' })
  // O XML certo preenche
  dlg = await openSendDialog(page)
  const good = nfseXml({ number: vp === 'd1440' ? 777 : 778, vServ: '8000.00' })
  await dlg.locator('.fd-input').setInputFiles({ name: 'nfse-novembro.xml', mimeType: 'application/xml', buffer: good.buffer })
  const tag = dlg.locator('[data-testid="read-tag"]').first()
  await tag.waitFor({ timeout: 15000 })
  check('tela', (await dlg.locator('.fnd-field.is-fresh').count()) >= 3, 'os campos preenchidos ganham o destaque de chegada (transição)')
  const amount = await waitFor(async () => {
    const v = await dlg.locator('#fnd-amount').inputValue()
    return v === '8.000,00' ? v : null
  }, 8000)
  check('tela', amount === '8.000,00', 'soltar o XML preenche o valor', await dlg.locator('#fnd-amount').inputValue())
  check('tela', (await dlg.locator('[data-testid="note-number"]').inputValue()) === String(vp === 'd1440' ? 777 : 778), 'preenche o número')
  // Os campos de data e de mês do app mostram dd/mm/aaaa e mm/aaaa (o valor gravado segue ISO).
  check('tela', (await dlg.locator('[data-testid="note-issue-date"]').inputValue()) === brDate(ISSUE), 'preenche a data de emissão')
  check('tela', (await dlg.locator('[data-month-field] input').inputValue()) === `${PREV.slice(5, 7)}/${PREV.slice(0, 4)}`, 'preenche a competência')
  const dest = await txt(dlg.locator('[data-testid="note-destination"]'))
  check('tela', dest.includes('PetJourney') && dest.includes('CNPJ') && dest.includes('Nicolas'), 'o envio mostra para qual empresa vai (CNPJ) e quem recebe', dest)
  const tags = await dlg.locator('[data-testid="read-tag"]').allInnerTexts()
  check('tela', tags.filter((t) => t.includes('lido do XML')).length >= 4, 'origem à vista: "lido do XML" ao lado dos campos', JSON.stringify(tags))
  if (vp === 'd1440') await shot(page, 'enviar-lido-do-xml-light-d1440')
  // Mudar um valor: a etiqueta vira "você mudou" e a prévia avisa a diferença com o arquivo
  await dlg.locator('[data-testid="note-number"]').fill('779')
  await dlg.locator('[data-testid="read-tag"]', { hasText: 'você mudou' }).first().waitFor({ timeout: 5000 })
  check('tela', true, 'campo trocado pela pessoa mostra "você mudou"')
  await dlg.locator('[data-testid="note-checks"] [data-code="FILE_NUMBER"]').waitFor({ timeout: 8000 })
  check('tela', true, 'a prévia avisa que o número difere do arquivo')
  await dlg.locator('[data-testid="note-number"]').fill(String(vp === 'd1440' ? 777 : 778))
  await waitFor(async () => (await dlg.locator('[data-code="FILE_NUMBER"]').count()) === 0, 8000)
  await dlg.getByRole('button', { name: /^Enviar/ }).click()
  await dlg.waitFor({ state: 'detached', timeout: 15000 })
  const mine = (await api('ana', 'GET', `/finance/my-notes?year=${PREV.slice(0, 4)}`)).data.items
  const n = mine.find((x) => x.verificationCode === good.key)
  check('tela', n && n.status === 'SENT' && n.amountCents === 800000 && n.takerDoc === TOMADOR, 'nota enviada pela tela com o que foi lido', JSON.stringify(mine.map((x) => [x.number, x.status])))
  if (vp === 'd1440') S.uiNote = n
  // A mesma nota de novo: a prévia mostra o erro e o envio não passa
  dlg = await openSendDialog(page)
  await dlg.locator('.fd-input').setInputFiles({ name: 'nfse-repetida.xml', mimeType: 'application/xml', buffer: good.buffer })
  await dlg.locator('[data-testid="note-checks"] [data-code="DUPLICATE_KEY"]').waitFor({ timeout: 15000 })
  check('tela', (await dlg.getByRole('button', { name: /^Enviar/ }).isDisabled()), 'mesma chave: a prévia mostra o erro e o botão de enviar trava')
  if (vp === 'd1440') await shot(page, 'enviar-repetida-light-d1440')
  await dlg.getByRole('button', { name: 'Cancelar' }).click()
  const sw = await noHScroll(page)
  check('tela', sw.doc <= 0 && sw.main <= 1, `${vp}: sem rolagem lateral`, JSON.stringify(sw))
  check('tela', bad.length === 0 && errors.length === 0, `${vp}: sem 401/5xx nem erro de página`, [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partDadosAna() {
  section('tela: Ana responde ao pedido de nota mensal e cadastra os dados de recebimento')
  // Novo pedido (desliga e liga de novo): fica esperando o aceite da Ana.
  await api('nicolas', 'PUT', `/finance/c/${C.pet}/members/${U.ana}`, { sendsInvoice: false })
  await api('nicolas', 'PUT', `/finance/c/${C.pet}/members/${U.ana}`, { sendsInvoice: true, invoiceDueDay: 28 })
  const pend = (await api('ana', 'GET', '/finance/me')).data.noteCompanies.find((c) => c.companyId === C.pet)
  check('dados', pend.sendsInvoice === false && !!pend.invoiceRequest, 'pedido novo: nada é cobrado antes do aceite', pend)
  await api('ana', 'DELETE', '/finance/my-payment-profile')
  const { ctx, page, bad, errors } = await open('ana', '/notas-fiscais?recebimento=1', 'm375')
  const req = page.locator(`[data-testid="invoice-requests"] [data-company="${C.pet}"]`)
  await req.waitFor({ timeout: 10000 })
  const reqText = await txt(req)
  check('dados', reqText.includes('pediu que você envie nota fiscal todo mês') && reqText.includes('Nicolas') && reqText.includes('CNPJ'), 'cartão do pedido: quem pediu, quando, CNPJ e quem vê as notas', reqText)
  await shot(page, 'pedido-nota-mensal-light-m375')
  await req.locator('[data-testid="invoice-accept"]').click()
  const accepted = await waitFor(async () => (await api('ana', 'GET', '/finance/me')).data.noteCompanies.find((c) => c.companyId === C.pet)?.sendsInvoice === true, 8000)
  check('dados', !!accepted, 'Aceitar: o combinado passa a valer')
  const card = page.locator('[data-testid="payment-profile"]')
  await card.waitFor()
  const form = card.locator('[data-testid="payment-form"]')
  await form.waitFor({ timeout: 8000 })
  check('dados', true, '?recebimento=1 rola até a seção e abre o formulário (sem dados)')
  await pickOption(page, form.getByRole('combobox', { name: 'Tipo da chave Pix' }), 'CPF')
  await form.locator('[data-testid="payment-key"]').fill('529.982.247-24')
  await form.locator('[data-testid="payment-holder"]').fill('Ana Beatriz Conceição')
  await form.locator('[data-testid="payment-city"]').fill('São Paulo')
  await form.locator('[data-testid="payment-save"]').click()
  const err = await waitFor(async () => (await form.locator('[data-testid="payment-error"]').count()) && (await txt(form.locator('[data-testid="payment-error"]'))), 8000)
  check('dados', /CPF inválido/.test(err || ''), 'CPF com dígito errado: a frase da API na tela, sem perder o formulário', err)
  await shot(page, 'dados-erro-light-m375')
  await form.locator('[data-testid="payment-key"]').fill('529.982.247-25')
  await form.locator('[data-testid="payment-save"]').click()
  const masked = card.locator('[data-testid="payment-masked"]')
  await masked.waitFor({ timeout: 8000 })
  const mt = await txt(masked)
  check('dados', mt.includes('***.982.247-**') && !mt.includes('529.982.247-25'), 'depois de salvo aparece mascarado', mt)
  await shot(page, 'dados-salvos-light-m375', true)
  // Editar traz em claro só para ela
  await card.locator('[data-testid="payment-edit"]').click()
  await form.waitFor()
  check('dados', (await form.locator('[data-testid="payment-key"]').inputValue()) === '52998224725', 'Editar traz a chave em claro para a própria pessoa')
  await form.getByRole('button', { name: 'Cancelar' }).click()
  const sw = await noHScroll(page)
  check('dados', sw.doc <= 0 && sw.main <= 1, '375: sem rolagem lateral', JSON.stringify(sw))
  check('dados', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partResponsavel() {
  section('tela: Responsável confere e paga com Pix')
  const note = S.uiNote
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/notas?empresas=${C.pet}&competencia=${PREV}`)
  // Sinal na lista
  const row = page.locator(`tr[data-note="${note.id}"]`)
  await row.waitFor({ timeout: 10000 })
  check('resp', (await row.locator('[data-testid="note-signal-checks"]').count()) === 1, 'lista: sinal de conferência na nota (valor diferente do combinado)')
  await row.click()
  const panel = page.locator('[data-testid="note-panel"]')
  await panel.waitFor()
  const conf = panel.locator('[data-testid="note-conference"]')
  await conf.waitFor({ timeout: 8000 })
  const ct = await txt(conf)
  check('resp', ct.includes('combinado') && ct.includes('Lido do XML'), 'detalhe: conferências em destaque e a origem da leitura', ct)
  await shot(page, 'detalhe-conferencias-light-d1440')
  // Conferir é otimista (spec 09, X2): com a API atrasada, a nota já aparece Conferida.
  await page.route(`**/finance/notes/${note.id}/approve`, async (route) => {
    await sleep(1500)
    await route.continue().catch(() => {})
  })
  const t0 = Date.now()
  await panel.getByRole('button', { name: /^Conferir/ }).click()
  await panel.locator('.ndp-amount', { hasText: 'Conferida' }).waitFor({ timeout: 1200 })
  check('resp', Date.now() - t0 < 1200, 'Conferir é otimista: Conferida antes da resposta (API atrasada 1,5 s)', Date.now() - t0)
  await page.unroute(`**/finance/notes/${note.id}/approve`)
  const block = panel.locator('[data-testid="pix-block"]')
  await block.waitFor({ timeout: 10000 })
  await block.locator('.qr-preview svg, .qr-preview canvas').first().waitFor({ timeout: 10000 })
  check('resp', true, 'nota Conferida: bloco "Pagar com Pix" com o QR desenhado')
  check('resp', (await txt(block.locator('[data-testid="pix-amount"]'))).includes('8.000,00'), 'o bloco mostra o valor da nota')
  await shot(page, 'detalhe-pix-light-d1440')
  await block.locator('[data-testid="pix-copy"]').click()
  check('resp', (await txt(block.locator('[data-testid="pix-copy"]'))).includes('Copiado'), 'copiar dá retorno na hora ("Copiado")')
  const clip = await waitFor(() => page.evaluate(() => navigator.clipboard.readText()), 5000)
  const apiPix = (await api('nicolas', 'GET', `/finance/notes/${note.id}/pix`)).data.payload
  check('resp', clip && clip === apiPix && crc16(clip.slice(0, -4)) === clip.slice(-4), '"Copiar Pix copia e cola" copia o payload da API (CRC certo)', clip)
  await block.locator('[data-testid="pix-pay"]').click()
  const pay = page.locator('[data-testid="pay-dialog"]')
  await pay.waitFor()
  // Pagar pede a data (confirmação); depois de confirmado, otimista também.
  await page.route(`**/finance/notes/${note.id}/pay`, async (route) => {
    await sleep(1500)
    await route.continue().catch(() => {})
  })
  const t1 = Date.now()
  await pay.getByRole('button', { name: /Marcar paga/ }).click()
  await panel.locator('.ndp-amount', { hasText: 'Paga' }).waitFor({ timeout: 1200 })
  check('resp', Date.now() - t1 < 1200, 'Marcar como paga, depois da confirmação, mostra Paga antes da resposta', Date.now() - t1)
  await page.unroute(`**/finance/notes/${note.id}/pay`)
  await waitFor(async () => (await api('nicolas', 'GET', `/finance/notes/${note.id}`)).data.status === 'PAID', 10000)
  const after = await api('nicolas', 'GET', `/finance/notes/${note.id}`)
  check('resp', after.data.status === 'PAID' && after.data.entry?.amountCents === 800000, '"Marcar como paga" do bloco: nota Paga e lançamento de saída criado', JSON.stringify(after.data.entry))
  check('resp', (await block.count()) === 0, 'depois de paga o bloco do Pix sai')
  // Nota do Marcel (sem dados): aviso claro e "Pedir os dados"
  await page.goto(`${WEB}/financeiro/notas?empresas=${C.pet}&competencia=${PREV}&nota=${S.marcelNote.id}`, { waitUntil: 'networkidle' })
  await panel.waitFor()
  const missing = panel.locator('[data-testid="pix-missing"]')
  await missing.waitFor({ timeout: 8000 })
  check('resp', (await txt(missing)).includes('ainda não cadastrou a chave Pix'), 'sem dados: aviso claro no bloco')
  check('resp', (await panel.locator('[data-testid="pix-ask"]').count()) === 1, 'sem dados: botão "Pedir os dados"')
  await shot(page, 'detalhe-sem-dados-light-d1440')
  check('resp', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partFolha() {
  section('tela: folha sobreposta (768) prende o foco')
  const { ctx, page, bad, errors } = await open('nicolas', `/financeiro/notas?empresas=${C.pet}&competencia=${PREV}&nota=${S.marcelNote.id}`, 't768')
  const panel = page.locator('[data-testid="note-panel"].is-overlay')
  await panel.waitFor({ timeout: 10000 })
  let outside = 0
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    const inside = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="note-panel"]'))
    if (!inside) outside++
  }
  check('folha', outside === 0, 'Tab circula dentro da folha (40 vezes, nunca sai)', outside)
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+Tab')
  check('folha', await page.evaluate(() => !!document.activeElement?.closest('[data-testid="note-panel"]')), 'Shift+Tab também fica dentro')
  await page.keyboard.press('Escape')
  await page.locator('[data-testid="note-panel"]').waitFor({ state: 'detached', timeout: 5000 })
  check('folha', true, 'Esc fecha a folha')
  check('folha', bad.length === 0 && errors.length === 0, 'sem 401/5xx nem erro de página', [...bad, ...errors].join(', '))
  await ctx.close()
}

async function partPrints() {
  section('prints: claro e escuro, 375/768/1440')
  // Uma nota conferida da Ana com Pix para os prints do detalhe.
  const x = nfseXml({ number: 990 })
  const f = await upload('ana', C.pet, 'nfse-print.xml', 'application/xml', x.buffer)
  const n = (await api('ana', 'POST', '/finance/my-notes', { companyId: C.pet, competence: PREV, amountCents: 800000, number: '990', fileIds: [f] })).data
  await api('nicolas', 'POST', `/finance/notes/${n.id}/approve`)
  let count = 0
  for (const theme of ['light', 'dark']) {
    for (const vp of ['m375', 't768', 'd1440']) {
      {
        const { ctx, page } = await open('ana', '/notas-fiscais', vp, theme)
        await page.locator('[data-testid="payment-profile"]').waitFor()
        await shot(page, `minhas-notas-dados-${theme}-${vp}`, true)
        const dlg = await openSendDialog(page)
        await dlg.locator('.fd-input').setInputFiles({ name: 'nfse.xml', mimeType: 'application/xml', buffer: nfseXml({ toma: OUTRA, number: 1000 + count }).buffer })
        await dlg.locator('[data-testid="note-checks"]').waitFor({ timeout: 15000 })
        await page.waitForTimeout(300)
        await shot(page, `enviar-lido-${theme}-${vp}`)
        await ctx.close()
        count += 2
      }
      {
        const { ctx, page } = await open('nicolas', `/financeiro/notas?empresas=${C.pet}&competencia=${PREV}&nota=${n.id}`, vp, theme)
        const panel = page.locator('[data-testid="note-panel"]')
        await panel.waitFor()
        await panel.locator('.qr-preview svg, .qr-preview canvas').first().waitFor({ timeout: 10000 })
        await page.waitForTimeout(400)
        await shot(page, `detalhe-pix-${theme}-${vp}`)
        await ctx.close()
        count++
      }
    }
  }
  check('prints', count === 18, `${count} prints em prints/notas-pix`)
}

;(async () => {
  await db.connect()
  try {
    for (const who of ['nicolas', 'leticia', 'marcel', 'luis', 'ana']) await login(who)
    await setup()
    await partApi()
    browser = await chromium.launch({ channel: 'msedge', headless: true })
    await partTelaAna('d1440')
    await partTelaAna('m375')
    await partDadosAna()
    await partResponsavel()
    await partFolha()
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
