// Roteiro de API do módulo Financeiro e notas fiscais (spec
// docs/specs/2026/q4/q4-3/central/02-financeiro-e-notas.md, Contrato da API),
// contra a API REAL e o storage falso, com cada papel:
//   nicolas   ADMIN de tudo; vira o primeiro responsável (MANAGER) da PetJourney
//   diretoria ADMIN da PetJourney SEM papel no financeiro (entra pela própria API)
//             e VIEWER da ala Marketing (vê o financeiro da ala)
//   marcel    WORKER da PetJourney, VIEWER do financeiro
//   ana       WORKER da PetJourney e do Nevo Studio, dona das notas (envia nota)
//   luis      membro de OUTRAS empresas (Sentia, Emmitec, Nevo), nunca da PetJourney
//   leticia   WORKER da PetJourney, MANAGER por um instante (regra do último MANAGER)
//
// Uso (banco e API do agente, harness já no ar):
//   cd scripts/harness && PGPORT=55442 bash marketing-db.sh wf_fin
//   API=http://127.0.0.1:3681 HARNESS_DB=wf_fin PGPORT=55442 node finance-api-e2e.cjs
// Env: API, HARNESS_DB, PGPORT, STORAGE (padrão http://127.0.0.1:54329), DRIVE_BUCKET.
//
// Idempotente: no começo zera as tabelas do financeiro do banco do harness (só
// dele), os avisos FINANCE_ e o vínculo da diretoria com a PetJourney, e tira do
// storage falso os objetos que a rodada anterior deixou. Login com cache de
// token num arquivo temporário (a API limita 10 logins por minuto por processo).
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const pg = require('pg')

const API = process.env.API ?? 'http://127.0.0.1:3681'
const DB = process.env.HARNESS_DB ?? 'wf_fin'
const PGPORT = process.env.PGPORT ?? '55442'
const STORAGE = process.env.STORAGE ?? 'http://127.0.0.1:54329'
const BUCKET = process.env.DRIVE_BUCKET ?? 'drive-files'
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-marketing-out.${DB}.json`), 'utf8'))
const U = seed.users
const C = seed.companies

let fails = 0
let oks = 0
const check = (crit, cond, msg, extra) => {
  const tail = extra !== undefined && extra !== '' ? `  (${String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 400)})` : ''
  console.log(`${cond ? 'OK  ' : 'FAIL'} [${crit}] ${msg}${cond ? '' : tail}`)
  if (cond) oks++
  else fails++
}

// ── Datas (São Paulo) ───────────────────────────────────────────────────────
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
}
const addDays = (ymd, n) => {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
const thisMonth = today.slice(0, 7)
const prev = addMonths(thisMonth, -1)
const prev2 = addMonths(thisMonth, -2)
const lastDay = (ym) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate()

// ── Login com cache ─────────────────────────────────────────────────────────
const TOKEN_CACHE = path.join(os.tmpdir(), `nevo-harness-tokens-${DB}-${new URL(API).port}.json`)
async function token(email) {
  let cache = {}
  try {
    cache = JSON.parse(fs.readFileSync(TOKEN_CACHE, 'utf8'))
  } catch {}
  if (cache[email]) {
    const r = await fetch(`${API}/user/me`, { headers: { authorization: `Bearer ${cache[email]}` } })
    if (r.ok) return cache[email]
  }
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'nevo1234' }),
  })
  if (!r.ok) throw new Error(`login ${email}: ${r.status}`)
  cache[email] = (await r.json()).accessToken
  fs.writeFileSync(TOKEN_CACHE, JSON.stringify(cache))
  return cache[email]
}

// ── API ─────────────────────────────────────────────────────────────────────
async function api(tok, method, route, body, headers = {}) {
  const r = await fetch(`${API}${route}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}`, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const buf = Buffer.from(await r.arrayBuffer())
  let data = null
  const type = r.headers.get('content-type') ?? ''
  if (type.includes('json')) {
    try {
      data = JSON.parse(buf.toString('utf8'))
    } catch {}
  }
  return { status: r.status, data, buf, headers: r.headers }
}
const msg = (res) => (res.data && res.data.message ? res.data.message : res.status)

// ── Arquivos ────────────────────────────────────────────────────────────────
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n')
const PDF2 = Buffer.from('%PDF-1.7\n% nota corrigida\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n')
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
const XML = Buffer.from('<?xml version="1.0" encoding="UTF-8"?><nfeProc><NFe/></nfeProc>')
const EXE = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 0x90), Buffer.from('This program cannot be run in DOS mode')])

/** Ticket, PUT direto no storage e confirm (o mesmo caminho do navegador). */
async function upload(tok, ticketRoute, meta, buffer) {
  const t = await api(tok, 'POST', ticketRoute, { ...meta, size: meta.size ?? buffer.length })
  if (t.status !== 201) return { ticket: t }
  const put = await fetch(t.data.uploadUrl, { method: 'PUT', headers: t.data.headers, body: buffer })
  const c = await api(tok, 'POST', `/finance/files/${t.data.fileId}/confirm`)
  return { ticket: t, put: put.status, confirm: c, fileId: t.data.fileId }
}

/** Entradas de um zip pelo diretório central. */
function zipNames(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (eocd < 0) return null
  const count = buf.readUInt16LE(eocd + 10)
  let off = buf.readUInt32LE(eocd + 16)
  const names = []
  for (let i = 0; i < count; i++) {
    const len = buf.readUInt16LE(off + 28)
    const extra = buf.readUInt16LE(off + 30)
    const comment = buf.readUInt16LE(off + 32)
    names.push(buf.subarray(off + 46, off + 46 + len).toString('utf8'))
    off += 46 + len + extra + comment
  }
  return names
}

async function inbox(tok, companyId) {
  const r = await api(tok, 'GET', '/inbox', undefined, companyId ? { 'x-company-id': companyId } : {})
  return Array.isArray(r.data) ? r.data : []
}

// ── Banco ───────────────────────────────────────────────────────────────────
const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })

async function reset() {
  const files = await db.query('SELECT "storagePath" FROM "FinanceFile"')
  if (files.rowCount) {
    await fetch(`${STORAGE}/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', authorization: 'Bearer harness', apikey: 'harness' },
      body: JSON.stringify({ prefixes: files.rows.map((r) => r.storagePath) }),
    }).catch(() => {})
  }
  for (const t of ['FinanceReminder', 'FinanceLog', 'FinanceFile', 'FinanceEntry', 'FinanceRecurring', 'FinanceBudget', 'FiscalNote', 'FinanceSettings', 'FinanceMember']) {
    await db.query(`DELETE FROM "${t}"`)
  }
  await db.query(`DELETE FROM "Notification" WHERE type LIKE 'FINANCE_%'`)
  await db.query('DELETE FROM "UserCompany" WHERE "userId"=$1 AND "companyId"=$2', [U.diretoria, C.pet])
}

async function main() {
  await db.connect()
  await reset()
  const T = {
    nicolas: await token('nicolas@nevo.test'),
    diretoria: await token('diretoria@nevo.test'),
    marcel: await token('marcel@nevo.test'),
    ana: await token('ana@nevo.test'),
    luis: await token('luis@nevo.test'),
    leticia: await token('leticia@nevo.test'),
  }
  const pet = C.pet

  // ── A. Acesso, primeiro responsável, equipe ────────────────────────────────
  {
    const add = await api(T.nicolas, 'POST', `/company/${pet}/member`, { userId: U.diretoria, role: 'ADMIN' })
    check('A0', add.status === 201, 'Nicolas põe a Carla (diretoria) como ADMIN da PetJourney pela API', msg(add))

    const meN = await api(T.nicolas, 'GET', '/finance/me')
    check('A1', meN.status === 200 && meN.data.companies.length === 0 && meN.data.bootstrap.some((b) => b.companyId === pet), 'ADMIN sem MANAGER: sem empresa no financeiro e com o primeiro responsável da PetJourney', meN.data)
    check('A1', meN.data.marketing.length === 1 && meN.data.marketing[0].canEdit === true, 'ala Marketing do Nicolas (OWNER) em /finance/me.marketing', meN.data.marketing)
    check('A1', meN.data.noteCompanies.length === 4 && meN.data.noteCompanies.every((c) => c.hasManager === false && c.dueDay === 5), 'noteCompanies: as 4 empresas, sem MANAGER, dia limite 5', meN.data.noteCompanies)

    const meD = await api(T.diretoria, 'GET', '/finance/me')
    check('A2', meD.status === 200 && meD.data.available === true && meD.data.companies.length === 0 && meD.data.marketing.length === 1 && meD.data.marketing[0].canEdit === false, 'Carla: modo Financeiro só pela ala (VIEWER da ala, sem empresa)', meD.data)

    const meL = await api(T.luis, 'GET', '/finance/me')
    check('A2', meL.status === 200 && meL.data.available === false && meL.data.bootstrap.length === 0, 'Luis (WORKER, sem ala): sem modo Financeiro', meL.data)

    for (const [who, tok] of [['luis', T.luis], ['marcel', T.marcel]]) {
      const r = await api(tok, 'GET', `/finance/c/${pet}/members`)
      check('A3', r.status === 404, `${who} não lista a equipe da PetJourney (404)`, msg(r))
      const s = await api(tok, 'GET', `/finance/c/${pet}/settings`)
      check('A3', s.status === 404, `${who} não lê as configurações da PetJourney (404)`, msg(s))
    }

    const membersBoot = await api(T.nicolas, 'GET', `/finance/c/${pet}/members`)
    check('A4', membersBoot.status === 200 && membersBoot.data.some((m) => m.userId === U.ana) && membersBoot.data.every((m) => m.expectedAmountCents === null), 'primeiro responsável: ADMIN lista a equipe sem valor combinado', membersBoot.data?.length)
    const bootDeal = await api(T.nicolas, 'PUT', `/finance/c/${pet}/members/${U.ana}`, { sendsInvoice: true })
    check('A4', bootDeal.status === 403, 'primeiro responsável: só papel, combinado de nota é 403', msg(bootDeal))
    const bootSettings = await api(T.nicolas, 'PUT', `/finance/c/${pet}/settings`, { noteDueDay: 10 })
    check('A4', bootSettings.status === 403, 'primeiro responsável: configurações só depois de ter MANAGER (403)', msg(bootSettings))
    const self = await api(T.nicolas, 'PUT', `/finance/c/${pet}/members/${U.nicolas}`, { financeRole: 'MANAGER' })
    check('A5', self.status === 200 && self.data.financeRole === 'MANAGER', 'Nicolas se define MANAGER (primeiro responsável)', self.data)

    const noticeD = (await inbox(T.diretoria)).find((n) => n.type === 'FINANCE_TEAM_CHANGED')
    check('A5', !!noticeD && noticeD.link.includes(pet), 'o outro ADMIN (Carla) recebe FINANCE_TEAM_CHANGED com link da equipe', noticeD)

    const meD2 = await api(T.diretoria, 'GET', '/finance/me')
    check('A6', !meD2.data.bootstrap.some((b) => b.companyId === pet), 'com MANAGER, a Carla (ADMIN) sai do primeiro responsável', meD2.data.bootstrap)
    // Caso EMMI (10/12): o ADMIN sem papel segue definindo os papéis, sem valores.
    check('A6', (meD2.data.adminTeam ?? []).some((b) => b.companyId === pet && b.hasManager === true), 'mas segue na equipe como Admin (adminTeam)', meD2.data.adminTeam)
    const memD = await api(T.diretoria, 'GET', `/finance/c/${pet}/members`)
    const memList = Array.isArray(memD.data) ? memD.data : []
    check('A6', memD.status === 200 && memList.length > 0 && memList.every((m) => m.expectedAmountCents === null), 'ADMIN sem papel lê a equipe, sem valor combinado', msg(memD))
    const getSD = await api(T.diretoria, 'GET', `/finance/c/${pet}/settings`)
    check('A6', getSD.status === 200, 'ADMIN sem papel lê as configurações', msg(getSD))
    const putSD = await api(T.diretoria, 'PUT', `/finance/c/${pet}/settings`, { noteDueDay: 9 })
    check('A6', putSD.status === 403, 'ADMIN sem papel não grava configurações (403)', msg(putSD))
    const dealD = await api(T.diretoria, 'PUT', `/finance/c/${pet}/members/${U.ana}`, { sendsInvoice: true })
    check('A6', dealD.status === 403, 'ADMIN sem papel não mexe em combinado de nota (403)', msg(dealD))
    const selfD = await api(T.diretoria, 'PUT', `/finance/c/${pet}/members/${U.diretoria}`, { financeRole: 'MANAGER' })
    check('A6', selfD.status === 200 && selfD.data.financeRole === 'MANAGER', 'ADMIN se põe como Responsável com MANAGER já definido', msg(selfD))
    const noticeN = (await inbox(T.nicolas)).find((n) => n.type === 'FINANCE_TEAM_CHANGED' && JSON.stringify(n).includes('como Admin da empresa'))
    check('A6', !!noticeN, 'quem já era Responsável (Nicolas) recebe o aviso', noticeN)
    const backD = await api(T.diretoria, 'PUT', `/finance/c/${pet}/members/${U.diretoria}`, { financeRole: null })
    check('A6', backD.status === 200 && backD.data.financeRole === null, 'e sai do papel (o Nicolas segue Responsável)', msg(backD))

    const last = await api(T.nicolas, 'PUT', `/finance/c/${pet}/members/${U.nicolas}`, { financeRole: 'VIEWER' })
    check('A7', last.status === 409, 'último MANAGER não sai do papel (409)', msg(last))

    const v = await api(T.nicolas, 'PUT', `/finance/c/${pet}/members/${U.marcel}`, { financeRole: 'VIEWER' })
    check('A8', v.status === 200 && v.data.financeRole === 'VIEWER', 'Marcel vira VIEWER', v.data)
    const deal = await api(T.nicolas, 'PUT', `/finance/c/${pet}/members/${U.ana}`, { sendsInvoice: true, invoiceDueDay: 28, expectedAmountCents: 500000 })
    check('A8', deal.status === 200 && deal.data.sendsInvoice && deal.data.invoiceDueDay === 28 && deal.data.expectedAmountCents === 500000, 'Ana envia nota (dia 28, combinado R$ 5.000)', deal.data)
    const outsider = await api(T.nicolas, 'PUT', `/finance/c/${pet}/members/${U.luis}`, { financeRole: 'VIEWER' })
    check('A8', outsider.status === 404, 'não dá papel a quem não é da empresa (404)', msg(outsider))
    const lt = await api(T.nicolas, 'PUT', `/finance/c/${pet}/members/${U.leticia}`, { financeRole: 'MANAGER' })
    const ltOut = await api(T.leticia, 'PUT', `/finance/c/${pet}/members/${U.leticia}`, { financeRole: null })
    check('A9', lt.status === 200 && ltOut.status === 200 && ltOut.data.financeRole === null, 'com dois MANAGERs, um sai do papel', [lt.status, ltOut.status])

    const vSet = await api(T.marcel, 'GET', `/finance/c/${pet}/settings`)
    check('A10', vSet.status === 200 && vSet.data.expenseCategories.includes('Pessoas e prestadores'), 'VIEWER lê as configurações (filtros)', msg(vSet))
    const vPut = await api(T.marcel, 'PUT', `/finance/c/${pet}/settings`, { noteDueDay: 9 })
    check('A10', vPut.status === 403, 'VIEWER não grava configurações (403)', msg(vPut))
    const vMembers = await api(T.marcel, 'GET', `/finance/c/${pet}/members`)
    check('A10', vMembers.status === 404, 'VIEWER não vê a equipe (404)', msg(vMembers))
    const badCat = await api(T.nicolas, 'PUT', `/finance/c/${pet}/settings`, { noteCategory: 'Inexistente' })
    check('A11', badCat.status === 400, 'categoria do pagamento de nota fora da lista: 400', msg(badCat))
    const dup = await api(T.nicolas, 'PUT', `/finance/c/${pet}/settings`, { expenseCategories: ['A', 'a'] })
    check('A11', dup.status === 400, 'categoria repetida: 400', msg(dup))
    const okSet = await api(T.nicolas, 'PUT', `/finance/c/${pet}/settings`, { costCenters: ['Produto', 'Comercial'] })
    check('A11', okSet.status === 200 && okSet.data.costCenters.length === 2 && okSet.data.updatedBy?.id === U.nicolas, 'MANAGER grava centros de custo', okSet.data)

    const meM = await api(T.marcel, 'GET', '/finance/me')
    check('A12', meM.data.companies.some((c) => c.companyId === pet && c.role === 'VIEWER'), 'Marcel: VIEWER da PetJourney em /finance/me', meM.data.companies)
    // Auditoria M2 (10/12): o combinado só vale depois do aceite da própria Ana.
    const pendA = (await api(T.ana, 'GET', '/finance/me')).data.noteCompanies.find((c) => c.companyId === pet)
    check('A12', pendA?.sendsInvoice === false && !!pendA?.invoiceRequest, 'Ana: pedido de nota mensal esperando o aceite (nada cobrado ainda)', pendA)
    const acc = await api(T.ana, 'POST', `/finance/my-invoice-requests/${pet}/accept`)
    check('A12', acc.status === 200, 'Ana aceita o pedido', msg(acc))
    const meA = await api(T.ana, 'GET', '/finance/me')
    const petA = meA.data.noteCompanies.find((c) => c.companyId === pet)
    check('A12', meA.data.available === false && petA?.sendsInvoice === true && petA?.dueDay === 28 && petA?.hasManager === true, 'Ana: sem modo Financeiro, mas envia nota para a PetJourney (dia 28, tem MANAGER)', meA.data)
    const expectedMissing = Number(today.slice(8, 10)) <= 28 ? 1 : 0
    check('A12', meA.data.badges.myNotesMissing === expectedMissing, `Ana deve ${expectedMissing} nota (competência ${prev}, combinado de hoje)`, meA.data.badges)
  }

  // ── B. Notas fiscais ───────────────────────────────────────────────────────
  let n1
  let f1
  {
    const bad = [
      [{ companyId: pet, name: 'nota.pdf', mimeType: 'image/png' }, 'nome .pdf com tipo PNG'],
      [{ companyId: pet, name: 'virus.exe', mimeType: 'application/octet-stream' }, '.exe'],
      [{ companyId: pet, name: 'grande.pdf', mimeType: 'application/pdf', size: 11 * 1024 * 1024 }, 'acima de 10 MB'],
      [{ companyId: pet, name: 'planilha.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, '.xlsx'],
    ]
    for (const [meta, label] of bad) {
      const r = await api(T.ana, 'POST', '/finance/my-notes/upload-url', { size: 100, ...meta })
      check('B1', r.status === 400, `upload-url recusa ${label} (400)`, msg(r))
    }
    const outsider = await api(T.luis, 'POST', '/finance/my-notes/upload-url', { companyId: pet, name: 'n.pdf', mimeType: 'application/pdf', size: 100 })
    check('B1', outsider.status === 404, 'quem não é da empresa não sobe nota para ela (404)', msg(outsider))

    const exe = await upload(T.ana, '/finance/my-notes/upload-url', { companyId: pet, name: 'nota.pdf', mimeType: 'application/pdf' }, EXE)
    check('B2', exe.ticket.status === 201 && exe.put === 200 && exe.confirm.status === 400, '.exe renomeado para .pdf: o confirm recusa (o conteúdo não é PDF)', msg(exe.confirm))
    const exeAgain = await api(T.ana, 'POST', `/finance/files/${exe.fileId}/confirm`)
    const exeRow = await db.query('SELECT 1 FROM "FinanceFile" WHERE id=$1', [exe.fileId])
    check('B2', exeAgain.status === 404 && exeRow.rowCount === 0, 'o arquivo recusado sai do banco (e do storage)', msg(exeAgain))
    const ghost = await api(T.ana, 'POST', '/finance/my-notes/upload-url', { companyId: pet, name: 'nada.pdf', mimeType: 'application/pdf', size: 100 })
    const ghostConfirm = await api(T.ana, 'POST', `/finance/files/${ghost.data.fileId}/confirm`)
    check('B2', ghostConfirm.status === 400, 'confirm sem o PUT: 400 (não chegou ao storage)', msg(ghostConfirm))

    const up = await upload(T.ana, '/finance/my-notes/upload-url', { companyId: pet, name: 'NF 123 novembro.pdf', mimeType: 'application/pdf' }, PDF)
    f1 = up.fileId
    check('B3', up.ticket.status === 201 && up.ticket.data.headers['content-type'] === 'application/pdf' && up.put === 200, 'ticket com headers e PUT direto no storage', up.ticket.data)
    check('B3', up.confirm.status === 200 && up.confirm.data.status === 'READY' && up.confirm.data.size === PDF.length, 'confirm confere o objeto e marca READY', up.confirm.data)
    const otherConfirm = await api(T.nicolas, 'POST', `/finance/files/${f1}/confirm`)
    check('B3', otherConfirm.status === 404, 'só quem enviou confirma (404 para os outros)', msg(otherConfirm))
    const xml = await upload(T.ana, '/finance/my-notes/upload-url', { companyId: pet, name: 'nfe.xml', mimeType: 'text/xml' }, XML)
    check('B3', xml.confirm.status === 200, 'XML da NF-e aceito', msg(xml.confirm))

    const future = await api(T.ana, 'POST', '/finance/my-notes', { companyId: pet, competence: addMonths(thisMonth, 1), amountCents: 500000, fileIds: [f1] })
    check('B4', future.status === 400, 'competência de mês que não começou: 400', msg(future))
    const foreignFile = await api(T.marcel, 'POST', '/finance/my-notes', { companyId: pet, competence: prev, amountCents: 1000, fileIds: [f1] })
    check('B4', foreignFile.status === 400, 'arquivo de outra pessoa não entra na nota (400)', msg(foreignFile))
    const created = await api(T.ana, 'POST', '/finance/my-notes', { companyId: pet, competence: prev, amountCents: 500000, number: '123', issueDate: `${thisMonth}-01`, description: 'Desenvolvimento', notes: 'Obrigada!', fileIds: [f1, xml.fileId] })
    n1 = created.data?.id
    check('B4', created.status === 201 && created.data.status === 'SENT' && created.data.files.length === 2 && created.data.companyName === 'PetJourney', 'Ana envia a nota com PDF e XML (Enviada)', created.data)
    check('B4', created.data && !('financeNotes' in created.data) && !('expectedAmountCents' in created.data), 'a pessoa não recebe as chaves internas do financeiro', Object.keys(created.data ?? {}))
    const reuse = await api(T.ana, 'POST', '/finance/my-notes', { companyId: pet, competence: prev, amountCents: 1, fileIds: [f1] })
    check('B4', reuse.status === 400, 'arquivo que já está noutra nota: 400', msg(reuse))

    const sentN = (await inbox(T.nicolas, C.sentia)).find((n) => n.type === 'FINANCE_NOTE_SENT' && n.link.includes(n1))
    check('B5', !!sentN && sentN.companyId === pet, 'MANAGER recebe FINANCE_NOTE_SENT no sino com OUTRA empresa ativa (Sentia)', sentN)

    const mine = await api(T.ana, 'GET', `/finance/my-notes?year=${prev.slice(0, 4)}`)
    const exp = mine.data.expected.find((e) => e.companyId === pet && e.competence === prev)
    check('B6', mine.status === 200 && mine.data.items.some((n) => n.id === n1) && exp?.status === 'SENT' && exp.dueDate === `${thisMonth}-${String(Math.min(28, lastDay(thisMonth))).padStart(2, '0')}`, 'Minhas notas: a nota e o esperado de novembro como Enviada (limite dia 28)', exp)
    const nicoMine = await api(T.nicolas, 'GET', '/finance/my-notes')
    check('B6', nicoMine.status === 200 && !nicoMine.data.items.some((n) => n.id === n1), 'Minhas notas do Nicolas não trazem a nota da Ana', nicoMine.data.items.length)

    // Matriz da nota
    const detail = {}
    for (const who of ['ana', 'nicolas', 'marcel', 'diretoria', 'luis']) detail[who] = await api(T[who], 'GET', `/finance/notes/${n1}`)
    check('B7', detail.ana.status === 200 && !('financeNotes' in detail.ana.data) && Array.isArray(detail.ana.data.log), 'dona abre a nota (sem campos internos, com histórico)', detail.ana.status)
    check('B7', detail.nicolas.status === 200 && 'financeNotes' in detail.nicolas.data && detail.nicolas.data.expectedAmountCents === 500000, 'MANAGER abre a nota com observação interna e valor combinado', detail.nicolas.data?.expectedAmountCents)
    for (const who of ['marcel', 'diretoria', 'luis']) check('B7', detail[who].status === 404 && !detail[who].buf.toString().includes('500000'), `${who} não abre a nota (404, sem valor)`, detail[who].status)
    for (const who of ['marcel', 'diretoria', 'luis', 'ana']) {
      const r = await api(T[who], 'GET', '/finance/notes')
      check('B7', r.status === 404, `${who}: GET /finance/notes 404`, msg(r))
      const rc = await api(T[who], 'GET', `/finance/notes?companyIds=${pet}`)
      check('B7', rc.status === 404, `${who}: GET /finance/notes?companyIds=PetJourney 404`, msg(rc))
    }
    const list = await api(T.nicolas, 'GET', `/finance/notes?competence=${prev}`)
    const anaExp = list.data?.expected?.find((e) => e.userId === U.ana)
    check('B7', list.status === 200 && list.data.items.some((n) => n.id === n1) && anaExp?.status === 'SENT' && anaExp.name === 'Ana Beatriz Ramos', 'MANAGER lista as notas e as esperadas da competência', anaExp)

    // Download do arquivo da nota
    for (const who of ['ana', 'nicolas']) {
      const r = await api(T[who], 'GET', `/finance/files/${f1}/download`)
      const body = r.status === 200 ? Buffer.from(await (await fetch(r.data.url)).arrayBuffer()) : null
      check('B8', r.status === 200 && body?.equals(PDF), `${who} baixa o PDF da nota por URL assinada (bytes iguais)`, msg(r))
    }
    const inline = await api(T.nicolas, 'GET', `/finance/files/${f1}/download?inline=1`)
    check('B8', inline.status === 200 && !String(inline.data.url).includes('download='), '?inline=1 devolve a URL que abre no navegador', inline.data?.url)
    const xmlInline = await api(T.nicolas, 'GET', `/finance/files/${xml.fileId}/download?inline=1`)
    check('B8', xmlInline.status === 200 && String(xmlInline.data.url).includes('download='), 'XML nunca abre no navegador (inline vira download)', xmlInline.data?.url)
    for (const who of ['marcel', 'diretoria', 'luis']) {
      const r = await api(T[who], 'GET', `/finance/files/${f1}/download`)
      check('B8', r.status === 404, `${who} não baixa o arquivo da nota (404)`, msg(r))
    }

    // Devolver, corrigir e reenviar
    const rejV = await api(T.marcel, 'POST', `/finance/notes/${n1}/reject`, { reason: 'Valor errado' })
    check('B9', rejV.status === 404, 'VIEWER não devolve (404)', msg(rejV))
    const rejShort = await api(T.nicolas, 'POST', `/finance/notes/${n1}/reject`, { reason: 'abc' })
    check('B9', rejShort.status === 400, 'motivo com menos de 5 caracteres: 400', msg(rejShort))
    const payEarly = await api(T.nicolas, 'POST', `/finance/notes/${n1}/pay`, { paidAt: today })
    check('B9', payEarly.status === 409, 'pagar antes de conferir: 409', msg(payEarly))
    const rej = await api(T.nicolas, 'POST', `/finance/notes/${n1}/reject`, { reason: 'O valor não bate com o combinado' })
    check('B9', rej.status === 200 && rej.data.status === 'REJECTED' && rej.data.rejectReason === 'O valor não bate com o combinado', 'MANAGER devolve com motivo', rej.data?.status)
    const rejNotice = (await inbox(T.ana, C.nevo)).find((n) => n.type === 'FINANCE_NOTE_REJECTED')
    check('B9', !!rejNotice && rejNotice.body.includes('O valor não bate') && rejNotice.link === `/notas-fiscais?nota=${n1}`, 'Ana recebe a devolução com o motivo, com o Nevo Studio ativo', rejNotice)

    const up2 = await upload(T.ana, '/finance/my-notes/upload-url', { companyId: pet, name: 'NF 123 corrigida.pdf', mimeType: 'application/pdf' }, PDF2)
    const fix = await api(T.ana, 'PATCH', `/finance/my-notes/${n1}`, { amountCents: 510000, fileIds: [up2.fileId], removeFileIds: [f1] })
    check('B10', fix.status === 200 && fix.data.status === 'SENT' && fix.data.rejectReason === null && fix.data.amountCents === 510000 && fix.data.files.length === 2 && !fix.data.files.some((f) => f.id === f1), 'Ana corrige e reenvia (volta a Enviada, troca o PDF)', fix.data)
    const oldFile = await api(T.ana, 'GET', `/finance/files/${f1}/download`)
    check('B10', oldFile.status === 404, 'o PDF tirado da nota some (404)', msg(oldFile))
    const resent = (await inbox(T.nicolas)).find((n) => n.type === 'FINANCE_NOTE_SENT' && n.title.includes('reenviou'))
    check('B10', !!resent, 'MANAGER recebe o aviso de reenvio', resent?.title)
    const noFiles = await api(T.ana, 'PATCH', `/finance/my-notes/${n1}`, { removeFileIds: fix.data.files.map((f) => f.id) })
    check('B10', noFiles.status === 400, 'nota sem arquivo nenhum: 400', msg(noFiles))

    // Conferir, pagar (com lançamento), desfazer, reabrir
    const ap = await api(T.nicolas, 'POST', `/finance/notes/${n1}/approve`)
    check('B11', ap.status === 200 && ap.data.status === 'APPROVED' && ap.data.reviewedBy?.id === U.nicolas, 'MANAGER confere', ap.data?.status)
    const apAgain = await api(T.nicolas, 'POST', `/finance/notes/${n1}/approve`)
    check('B11', apAgain.status === 409, 'conferir de novo: 409', msg(apAgain))
    const editLocked = await api(T.ana, 'PATCH', `/finance/my-notes/${n1}`, { amountCents: 1 })
    const delLocked = await api(T.ana, 'DELETE', `/finance/my-notes/${n1}`)
    const fileLocked = await api(T.ana, 'DELETE', `/finance/files/${up2.fileId}`)
    check('B11', editLocked.status === 409 && delLocked.status === 409 && fileLocked.status === 409, 'conferida: a pessoa não edita, não retira nem tira arquivo (409)', [editLocked.status, delLocked.status, fileLocked.status])
    const futurePay = await api(T.nicolas, 'POST', `/finance/notes/${n1}/pay`, { paidAt: addDays(today, 5) })
    check('B12', futurePay.status === 400, 'pagamento no futuro: 400', msg(futurePay))
    const [p1, p2] = await Promise.all([
      api(T.nicolas, 'POST', `/finance/notes/${n1}/pay`, { paidAt: today }),
      api(T.nicolas, 'POST', `/finance/notes/${n1}/pay`, { paidAt: today }),
    ])
    const paid = p1.status === 200 ? p1 : p2
    check('B12', [p1.status, p2.status].sort().join(',') === '200,409', 'dois "pagar" juntos: um passa, o outro 409', [p1.status, p2.status])
    check('B12', paid.data.status === 'PAID' && paid.data.paidAt === today && !!paid.data.entryId, 'nota Paga com o lançamento ligado', paid.data)
    const entryCount = await db.query('SELECT count(*)::int AS n FROM "FinanceEntry" WHERE "fiscalNoteId"=$1', [n1])
    check('B12', entryCount.rows[0].n === 1, 'um único lançamento do pagamento no banco', entryCount.rows[0])
    const entry = await api(T.nicolas, 'GET', `/finance/entries/${paid.data.entryId}`)
    check('B12', entry.status === 200 && entry.data.kind === 'EXPENSE' && entry.data.status === 'PAID' && entry.data.amountCents === 510000 && entry.data.category === 'Pessoas e prestadores' && entry.data.counterparty === 'Ana Beatriz Ramos' && entry.data.documentNumber === '123' && entry.data.fiscalNote?.id === n1 && entry.data.date === today, 'lançamento de saída PAID com valor, categoria, contraparte, documento e link da nota', entry.data)
    const paidNotice = (await inbox(T.ana)).find((n) => n.type === 'FINANCE_NOTE_PAID')
    check('B12', !!paidNotice, 'Ana recebe FINANCE_NOTE_PAID', paidNotice?.title)
    const entryAmount = await api(T.nicolas, 'PATCH', `/finance/entries/${paid.data.entryId}`, { amountCents: 1 })
    const entryNotes = await api(T.nicolas, 'PATCH', `/finance/entries/${paid.data.entryId}`, { notes: 'Pago por PIX', costCenter: 'Produto', amountCents: 510000 })
    const entryDel = await api(T.nicolas, 'DELETE', `/finance/entries/${paid.data.entryId}`)
    check('B13', entryAmount.status === 409 && entryNotes.status === 200 && entryNotes.data.notes === 'Pago por PIX' && entryDel.status === 409, 'lançamento da nota: valor 409, observação e centro de custo 200, lixeira 409', [entryAmount.status, entryNotes.status, entryDel.status])
    const viewerEntry = await api(T.marcel, 'GET', `/finance/entries/${paid.data.entryId}`)
    check('B13', viewerEntry.status === 200, 'VIEWER lê o lançamento do pagamento (é do caixa)', viewerEntry.status)

    const unpay = await api(T.nicolas, 'POST', `/finance/notes/${n1}/unpay`)
    const gone = await api(T.nicolas, 'GET', `/finance/entries/${paid.data.entryId}`)
    check('B14', unpay.status === 200 && unpay.data.status === 'APPROVED' && unpay.data.entryId === null && gone.status === 404, 'desfazer: nota volta a Conferida e o lançamento some', [unpay.status, unpay.data?.status, gone.status])
    const trashHas = await api(T.nicolas, 'GET', '/finance/trash')
    check('B14', !trashHas.data.items.some((e) => e.id === paid.data.entryId), 'o lançamento desfeito não vai para a lixeira', trashHas.data.items.length)
    const reopen = await api(T.nicolas, 'POST', `/finance/notes/${n1}/reopen`)
    check('B14', reopen.status === 200 && reopen.data.status === 'SENT', 'reabrir a conferência: volta a Enviada', reopen.data?.status)

    const internalV = await api(T.marcel, 'PATCH', `/finance/notes/${n1}/internal`, { financeNotes: 'x' })
    const internal = await api(T.nicolas, 'PATCH', `/finance/notes/${n1}/internal`, { financeNotes: 'Conferir CNPJ', dueDate: addDays(today, 3) })
    const anaView = await api(T.ana, 'GET', `/finance/notes/${n1}`)
    check('B15', anaView.data && !anaView.data.log.some((l) => l.verb === 'internal'), 'quem enviou não vê no histórico que houve observação interna', anaView.data?.log?.map((l) => l.verb))
    check('B15', internalV.status === 404 && internal.status === 200 && internal.data.financeNotes === 'Conferir CNPJ' && anaView.status === 200 && !('financeNotes' in anaView.data) && anaView.data.dueDate === addDays(today, 3), 'observação interna só do MANAGER; a pessoa vê a previsão de pagamento', [internalV.status, internal.status])
    check('B15', Array.isArray(detail.nicolas.data.log) && (await api(T.nicolas, 'GET', `/finance/notes/${n1}`)).data.log.length >= 6, 'histórico da nota registra envio, devolução, reenvio, conferência, pagamento e desfazer', '')

    // Lote e zip
    const upB = await upload(T.ana, '/finance/my-notes/upload-url', { companyId: pet, name: 'nf-outubro.png', mimeType: 'image/png' }, PNG)
    const n2 = (await api(T.ana, 'POST', '/finance/my-notes', { companyId: pet, competence: prev2, amountCents: 480000, fileIds: [upB.fileId] })).data
    check('B16', n2?.status === 'SENT', 'segunda nota (PNG) enviada', n2?.status)
    const bulk = await api(T.nicolas, 'POST', '/finance/notes/bulk', { ids: [n1, n2.id, 'nao-existe'], action: 'approve' })
    check('B16', bulk.status === 200 && bulk.data.done === 2 && bulk.data.skipped.length === 1 && bulk.data.skipped[0].id === 'nao-existe', 'conferir em lote: 2 feitas, 1 pulada com motivo', bulk.data)
    const bulkPay = await api(T.nicolas, 'POST', '/finance/notes/bulk', { ids: [n2.id], action: 'pay', paidAt: today })
    check('B16', bulkPay.status === 200 && bulkPay.data.done === 1, 'pagar em lote', bulkPay.data)
    const bulkV = await api(T.marcel, 'POST', '/finance/notes/bulk', { ids: [n1], action: 'approve' })
    check('B16', bulkV.status === 200 && bulkV.data.done === 0 && bulkV.data.skipped.length === 1, 'VIEWER em lote: nada feito', bulkV.data)

    const zip = await api(T.nicolas, 'GET', `/finance/notes/download.zip?ids=${n1},${n2.id}`)
    const names = zip.status === 200 ? zipNames(zip.buf) : null
    check('B17', zip.status === 200 && zip.headers.get('content-type') === 'application/zip' && names?.length === 3, 'zip das notas (3 arquivos)', names ?? msg(zip))
    const wantNames = [`${prev2} - Ana Beatriz Ramos - PetJourney - 1.png`, `${prev} - Ana Beatriz Ramos - PetJourney - 1.xml`, `${prev} - Ana Beatriz Ramos - PetJourney - 2.pdf`]
    check('B17', !!names && JSON.stringify(names) === JSON.stringify(wantNames), 'nomes AAAA-MM - Pessoa - Empresa - n.ext (n pela ordem de envio)', names)
    for (const who of ['marcel', 'diretoria', 'luis', 'ana']) {
      const r = await api(T[who], 'GET', `/finance/notes/download.zip?ids=${n1}`)
      check('B17', r.status === 404, `${who} não baixa o zip (404)`, msg(r))
    }
    const tooMany = await api(T.nicolas, 'GET', `/finance/notes/download.zip?ids=${Array.from({ length: 101 }, (_, i) => `x${i}`).join(',')}`)
    check('B17', tooMany.status === 400, 'zip com mais de 100 notas: 400', msg(tooMany))

    // Empresa sem ninguém no financeiro, retirar a nota
    const upNevo = await upload(T.ana, '/finance/my-notes/upload-url', { companyId: C.nevo, name: 'nf-nevo.pdf', mimeType: 'application/pdf' }, PDF)
    const n3 = (await api(T.ana, 'POST', '/finance/my-notes', { companyId: C.nevo, competence: prev, amountCents: 99000, fileIds: [upNevo.fileId] })).data
    const need = (await inbox(T.nicolas)).find((n) => n.type === 'FINANCE_MANAGER_NEEDED')
    check('B18', n3?.status === 'SENT' && !!need && !need.body.includes('990') && need.link.includes(C.nevo), 'nota para empresa sem MANAGER: ADMINs recebem FINANCE_MANAGER_NEEDED sem valor', need)
    const withdraw = await api(T.ana, 'DELETE', `/finance/my-notes/${n3.id}`)
    const afterW = await api(T.ana, 'GET', `/finance/notes/${n3.id}`)
    const fileW = await api(T.ana, 'GET', `/finance/files/${upNevo.fileId}/download`)
    const rowW = await db.query('SELECT 1 FROM "FinanceFile" WHERE id=$1', [upNevo.fileId])
    check('B18', withdraw.status === 200 && afterW.status === 404 && fileW.status === 404 && rowW.rowCount === 0, 'Ana retira a nota: some, e o arquivo sai do banco e do storage', [withdraw.status, afterW.status, fileW.status])
    const otherDel = await api(T.luis, 'DELETE', `/finance/my-notes/${n1}`)
    check('B18', otherDel.status === 404, 'outra pessoa não retira a nota (404)', msg(otherDel))
  }

  // ── C. Lançamentos ─────────────────────────────────────────────────────────
  let e1
  {
    const base = { companyId: pet, kind: 'EXPENSE', date: today, description: 'Servidor de dezembro', amountCents: 25000, category: 'Infraestrutura', status: 'PLANNED', dueDate: addDays(today, -1), counterparty: 'Nuvem SA', costCenter: 'Produto' }
    // Livro único (spec central/14, U8): o Marcel é Leitura na empresa e Editor
    // da ala, então lança SÓ gasto de marketing (o grupo vem da marca) e a
    // categoria da empresa é recusada com a frase; a Carla (Visualizadora da
    // ala) não lança; quem não é de nenhum dos dois segue com 404.
    const forbidden = [['marcel', 400, /categorias da ala/], ['diretoria', 403, /Visualizador/], ['luis', 404, null], ['ana', 404, null]]
    for (const [who, code, why] of forbidden) {
      const r = await api(T[who], 'POST', '/finance/entries', base)
      check('C1', r.status === code && (!why || why.test(msg(r))), `${who} cria lançamento: ${code}`, msg(r))
    }
    const badCat = await api(T.nicolas, 'POST', '/finance/entries', { ...base, category: 'Vendas' })
    const badCc = await api(T.nicolas, 'POST', '/finance/entries', { ...base, costCenter: 'RH' })
    const badDate = await api(T.nicolas, 'POST', '/finance/entries', { ...base, date: '2026-02-30' })
    check('C1', badCat.status === 400 && badCc.status === 400 && badDate.status === 400, 'categoria de entrada numa saída, centro de custo fora da lista e data que não existe: 400', [badCat.status, badCc.status, badDate.status])
    const c1 = await api(T.nicolas, 'POST', '/finance/entries', base)
    e1 = c1.data?.id
    check('C2', c1.status === 201 && c1.data.overdue === true && c1.data.paidAt === null && c1.data.createdBy?.id === U.nicolas, 'MANAGER lança uma conta a pagar vencida', c1.data)
    const inc = await api(T.nicolas, 'POST', '/finance/entries', { companyId: pet, kind: 'INCOME', date: today, description: 'Assinaturas do app', amountCents: 300000, category: 'Assinaturas', status: 'PAID' })
    check('C2', inc.status === 201 && inc.data.paidAt === today, 'entrada recebida (paidAt padrão = data)', inc.data?.paidAt)

    const list = await api(T.nicolas, 'GET', `/finance/entries?companyIds=${pet}&from=${thisMonth}-01&to=${thisMonth}-${lastDay(thisMonth)}`)
    check('C3', list.status === 200 && list.data.total >= 2 && list.data.sums.income >= 300000 && list.data.sums.plannedExpense >= 25000, 'lista do mês com total e somas do filtro', list.data?.sums)
    const overdue = await api(T.nicolas, 'GET', '/finance/entries?overdue=1')
    check('C3', overdue.status === 200 && overdue.data.items.every((e) => e.overdue) && overdue.data.items.some((e) => e.id === e1), 'filtro "vencidos"', overdue.data?.total)
    const q = await api(T.nicolas, 'GET', '/finance/entries?q=nuvem&pageSize=1&sort=-amount')
    check('C3', q.status === 200 && q.data.items.length === 1 && q.data.items[0].id === e1 && q.data.pageSize === 1, 'busca, página e ordem', q.data?.items?.[0]?.id)
    const viewerList = await api(T.marcel, 'GET', '/finance/entries')
    check('C3', viewerList.status === 200 && viewerList.data.items.some((e) => e.id === e1), 'VIEWER lê os lançamentos', viewerList.data?.total)
    const dList = await api(T.diretoria, 'GET', '/finance/entries')
    check('C3', dList.status === 200 && dList.data.total === 0, 'ADMIN sem papel: lista vazia', dList.data?.total)
    for (const who of ['diretoria', 'luis']) {
      const r = await api(T[who], 'GET', `/finance/entries?companyIds=${pet}`)
      // A Carla vê o financeiro da ala da PetJourney: 200, mas SÓ lançamento de marketing.
      const onlyMkt = r.status === 200 && (r.data.items ?? []).every((e) => !!e.marketing) && !(r.data.items ?? []).some((e) => e.id === e1)
      check('C3', who === 'diretoria' ? onlyMkt : r.status === 404, `${who} pede a PetJourney na lista: ${who === 'diretoria' ? '200 só com Marketing' : '404'}`, msg(r))
      const one = await api(T[who], 'GET', `/finance/entries/${e1}`)
      check('C3', one.status === 404, `${who} abre o lançamento: 404`, msg(one))
    }

    const vPatch = await api(T.marcel, 'PATCH', `/finance/entries/${e1}`, { status: 'PAID' })
    check('C4', vPatch.status === 403, 'VIEWER edita: 403', msg(vPatch))
    const move = await api(T.nicolas, 'PATCH', `/finance/entries/${e1}`, { companyId: C.sentia })
    check('C4', move.status === 400, 'trocar a empresa do lançamento: 400', msg(move))

    // Anexo do lançamento
    const att = await upload(T.nicolas, `/finance/entries/${e1}/files/upload-url`, { name: 'boleto.png', mimeType: 'image/png' }, PNG)
    check('C5', att.confirm.status === 200, 'MANAGER anexa um PNG ao lançamento', msg(att.confirm))
    const attV = await api(T.marcel, 'POST', `/finance/entries/${e1}/files/upload-url`, { name: 'x.png', mimeType: 'image/png', size: 10 })
    check('C5', attV.status === 403, 'VIEWER não anexa (403)', msg(attV))
    const withFile = await api(T.marcel, 'GET', `/finance/entries/${e1}`)
    check('C5', withFile.data?.files?.some((f) => f.id === att.fileId), 'o anexo aparece no lançamento', withFile.data?.files)
    const dlV = await api(T.marcel, 'GET', `/finance/files/${att.fileId}/download`)
    const dlD = await api(T.diretoria, 'GET', `/finance/files/${att.fileId}/download`)
    const delV = await api(T.marcel, 'DELETE', `/finance/files/${att.fileId}`)
    check('C5', dlV.status === 200 && dlD.status === 404 && delV.status === 403, 'anexo: VIEWER baixa, ADMIN sem papel 404, VIEWER não apaga', [dlV.status, dlD.status, delV.status])

    const pay = await api(T.nicolas, 'PATCH', `/finance/entries/${e1}`, { status: 'PAID' })
    check('C6', pay.status === 200 && pay.data.status === 'PAID' && pay.data.paidAt === today && pay.data.overdue === false, 'marcar como pago (paidAt = hoje)', pay.data)
    const back = await api(T.nicolas, 'PATCH', `/finance/entries/${e1}`, { status: 'PLANNED' })
    check('C6', back.status === 200 && back.data.paidAt === null, 'voltar a "a pagar" limpa o paidAt', back.data?.paidAt)

    const del = await api(T.nicolas, 'DELETE', `/finance/entries/${e1}`)
    const trash = await api(T.nicolas, 'GET', '/finance/trash')
    const trashV = await api(T.marcel, 'GET', `/finance/trash?companyIds=${pet}`)
    const fileTrashed = await api(T.marcel, 'GET', `/finance/files/${att.fileId}/download`)
    check('C7', del.status === 200 && trash.data.items.some((e) => e.id === e1 && e.deletedBy?.id === U.nicolas) && trashV.status === 200 && !(trashV.data.items ?? []).some((e) => e.id === e1 || !e.marketing) && fileTrashed.status === 404, 'lixeira: some da lista, aparece na lixeira do MANAGER (o Marcel, da ala, só vê a de marketing), anexo some', [del.status, trashV.status, fileTrashed.status])
    const restore = await api(T.nicolas, 'POST', `/finance/entries/${e1}/restore`)
    check('C7', restore.status === 200 && restore.data.id === e1 && !restore.data.deletedAt, 'restaurar', restore.status)

    const e3 = (await api(T.nicolas, 'POST', '/finance/entries', { ...base, description: 'Licenças', amountCents: 9900 })).data
    const bulk = await api(T.nicolas, 'POST', '/finance/entries/bulk', { ids: [e1, e3.id, 'nao-existe'], action: 'pay' })
    check('C8', bulk.status === 200 && bulk.data.done === 2 && bulk.data.skipped === 1, 'pagar em lote: 2 feitos, 1 pulado', bulk.data)
    const bulkV = await api(T.marcel, 'POST', '/finance/entries/bulk', { ids: [e1], action: 'delete' })
    check('C8', bulkV.status === 200 && bulkV.data.done === 0, 'VIEWER em lote: nada feito', bulkV.data)
    const bulkDel = await api(T.nicolas, 'POST', '/finance/entries/bulk', { ids: [e3.id], action: 'delete' })
    check('C8', bulkDel.data?.done === 1, 'mandar para a lixeira em lote', bulkDel.data)

    const xlsx = await api(T.nicolas, 'GET', `/finance/export.xlsx?companyIds=${pet}&from=${thisMonth}-01&to=${thisMonth}-${lastDay(thisMonth)}`)
    check('C9', xlsx.status === 200 && xlsx.buf.subarray(0, 2).toString() === 'PK' && /attachment/.test(xlsx.headers.get('content-disposition') ?? ''), 'Excel do período (xlsx)', xlsx.status)
    const xlsxV = await api(T.marcel, 'GET', '/finance/export.xlsx')
    const xlsxD = await api(T.diretoria, 'GET', `/finance/export.xlsx?companyIds=${pet}`)
    check('C9', xlsxV.status === 200 && xlsxD.status === 200, 'Excel: VIEWER 200; a Carla (ala) 200, só com o Marketing', [xlsxV.status, xlsxD.status])
    await db.query(
      `INSERT INTO "FinanceEntry"(id,"companyId",kind,date,description,"amountCents",category,status,"updatedAt")
       SELECT 'e2ebulk' || g, $1, 'EXPENSE', $2, 'carga', 100, 'Outros', 'PAID', now() FROM generate_series(1, 5001) g`,
      [pet, `${prev2}-15`],
    )
    try {
      const big = await api(T.nicolas, 'GET', `/finance/export.xlsx?companyIds=${pet}&from=${prev2}-01&to=${prev2}-${lastDay(prev2)}`)
      check('C9', big.status === 413 && /5\.000/.test(msg(big)), 'Excel acima de 5.000 linhas: 413 com a frase', msg(big))
      const sumBig = await api(T.nicolas, 'GET', `/finance/summary?companyIds=${pet}&month=${prev2}`)
      check('C9', sumBig.status === 200 && sumBig.data.expense >= 500100, 'resumo soma no banco os 5.001 lançamentos', sumBig.data?.expense)
    } finally {
      await db.query(`DELETE FROM "FinanceEntry" WHERE id LIKE 'e2ebulk%'`)
    }
  }

  // ── D. Recorrentes ─────────────────────────────────────────────────────────
  {
    const rule = { companyId: pet, kind: 'EXPENSE', description: 'Aluguel', amountCents: 350000, category: 'Aluguel e escritório', dayOfMonth: 31, startMonth: thisMonth }
    for (const [who, code, why] of [['marcel', 400, /categorias da ala/], ['diretoria', 403, /Visualizador/], ['luis', 404, null]]) {
      const r = await api(T[who], 'POST', '/finance/recurring', rule)
      check('D1', r.status === code && (!why || why.test(msg(r))), `${who} cria recorrente: ${code}`, msg(r))
    }
    const r1 = await api(T.nicolas, 'POST', '/finance/recurring', rule)
    check('D1', r1.status === 201 && r1.data.monthState === 'LAUNCHED' && !!r1.data.monthEntryId, 'criar a regra já gera o lançamento do mês', r1.data)
    const gen = await db.query('SELECT date, "dueDate", status FROM "FinanceEntry" WHERE "recurringId"=$1', [r1.data.id])
    const want = `${thisMonth}-${String(lastDay(thisMonth)).padStart(2, '0')}`
    check('D1', gen.rowCount === 1 && gen.rows[0].date === want && gen.rows[0].dueDate === want && gen.rows[0].status === 'PLANNED', `dia 31 cai no último dia do mês (${want}), PLANNED`, gen.rows)
    const again = await api(T.nicolas, 'PATCH', `/finance/recurring/${r1.data.id}`, { amountCents: 360000 })
    const count = await db.query('SELECT count(*)::int AS n FROM "FinanceEntry" WHERE "recurringId"=$1', [r1.data.id])
    check('D2', again.status === 200 && count.rows[0].n === 1, 'editar a regra não gera de novo no mesmo mês', count.rows[0])
    const listV = await api(T.marcel, 'GET', '/finance/recurring')
    const listD = await api(T.diretoria, 'GET', `/finance/recurring?companyIds=${pet}`)
    check('D2', listV.status === 200 && listV.data.items.some((r) => r.id === r1.data.id) && listD.status === 200 && !(listD.data.items ?? []).some((r) => r.id === r1.data.id), 'VIEWER lista; a Carla (ala) não vê a regra da empresa', [listV.status, listD.status])
    const del = await api(T.nicolas, 'DELETE', `/finance/recurring/${r1.data.id}`)
    const trash = await api(T.nicolas, 'GET', '/finance/trash')
    const kept = await db.query('SELECT count(*)::int AS n FROM "FinanceEntry" WHERE "recurringId"=$1 AND "deletedAt" IS NULL', [r1.data.id])
    check('D3', del.status === 200 && trash.data.recurring.some((r) => r.id === r1.data.id) && kept.rows[0].n === 1, 'regra na lixeira; o lançamento já gerado fica', [del.status, kept.rows[0].n])
    const res = await api(T.nicolas, 'POST', `/finance/recurring/${r1.data.id}/restore`)
    check('D3', res.status === 200 && res.data.monthState === 'LAUNCHED', 'restaurar a regra', res.data?.monthState)

    // D4 (spec central/15, D8): "Lançar pendentes do mês" pela API do Financeiro, com a regra do cron.
    // Tira o lançamento do mês (de verdade) para a regra voltar a ficar pendente.
    await db.query('DELETE FROM "FinanceEntry" WHERE "recurringId"=$1', [r1.data.id])
    const g1 = await api(T.nicolas, 'POST', '/finance/recurring/generate', { companyIds: [pet] })
    const row = await db.query('SELECT status, "paidAt", date FROM "FinanceEntry" WHERE "recurringId"=$1', [r1.data.id])
    check(
      'D4',
      g1.status === 200 && g1.data.month === thisMonth && g1.data.created >= 1 && row.rowCount === 1 && row.rows[0].status === 'PLANNED' && row.rows[0].paidAt === null && row.rows[0].date === want,
      'Lançar pendentes (Responsável): lança o mês da regra como a pagar, na data da regra',
      [g1.status, g1.data, row.rows],
    )
    const g2 = await api(T.nicolas, 'POST', '/finance/recurring/generate', { companyIds: [pet] })
    const n2 = await db.query('SELECT count(*)::int AS n FROM "FinanceEntry" WHERE "recurringId"=$1', [r1.data.id])
    check('D4', g2.status === 200 && g2.data.created === 0 && g2.data.existing >= 1 && n2.rows[0].n === 1, 'rodar de novo não duplica (o que já tinha vem em `existing`)', [g2.data, n2.rows[0]])
    const gd = await api(T.diretoria, 'POST', '/finance/recurring/generate', { companyIds: [pet] })
    const gl = await api(T.luis, 'POST', '/finance/recurring/generate', { companyIds: [pet] })
    check('D4', gd.status === 403 && gl.status === 404, 'Lançar pendentes: Visualizador da ala 403, sem papel 404', [gd.status, gl.status, msg(gd)])
  }

  // ── E. Orçamento ───────────────────────────────────────────────────────────
  {
    const b = { companyId: pet, month: thisMonth, category: 'Infraestrutura', amountCents: 100000 }
    const v = await api(T.marcel, 'PUT', '/finance/budgets', b)
    const d = await api(T.diretoria, 'PUT', '/finance/budgets', b)
    const ok = await api(T.nicolas, 'PUT', '/finance/budgets', b)
    const total = await api(T.nicolas, 'PUT', '/finance/budgets', { ...b, category: '', amountCents: 900000 })
    const bad = await api(T.nicolas, 'PUT', '/finance/budgets', { ...b, category: 'Vendas' })
    check('E1', v.status === 403 && d.status === 404 && ok.status === 200 && total.status === 200 && bad.status === 400, 'orçamento: VIEWER 403, ADMIN sem papel 404, MANAGER 200, categoria de entrada 400', [v.status, d.status, ok.status, total.status, bad.status])
    const listV = await api(T.marcel, 'GET', `/finance/budgets?companyId=${pet}&year=${thisMonth.slice(0, 4)}`)
    const listL = await api(T.luis, 'GET', `/finance/budgets?companyId=${pet}`)
    check('E1', listV.status === 200 && listV.data.items.length === 2 && listL.status === 404, 'VIEWER lê o orçamento; outra empresa 404', [listV.status, listL.status])
    const delV = await api(T.marcel, 'DELETE', '/finance/budgets', { companyId: pet, month: thisMonth, category: 'Infraestrutura' })
    const delN = await api(T.nicolas, 'DELETE', '/finance/budgets', { companyId: pet, month: thisMonth, category: 'Infraestrutura' })
    const delAgain = await api(T.nicolas, 'DELETE', '/finance/budgets', { companyId: pet, month: thisMonth, category: 'Infraestrutura' })
    check('E2', delV.status === 403 && delN.status === 200 && delAgain.status === 404, 'tirar orçamento: VIEWER 403, MANAGER 200, de novo 404', [delV.status, delN.status, delAgain.status])
    await api(T.nicolas, 'PUT', '/finance/budgets', b)
  }

  // ── F. Visão geral, ano, /finance/me ──────────────────────────────────────
  {
    const s = await api(T.nicolas, 'GET', `/finance/summary?companyIds=${pet}&month=${thisMonth}`)
    const infra = s.data?.byCategory?.find((c) => c.category === 'Infraestrutura')
    check('F1', s.status === 200 && s.data.income === 300000 && s.data.balance === s.data.income - s.data.expense && s.data.budgetTotal === 900000, 'resumo do mês: entradas, saldo e orçamento total', { income: s.data?.income, expense: s.data?.expense, budgetTotal: s.data?.budgetTotal })
    check('F1', !!infra && infra.budget === 100000 && infra.expense === 25000, 'orçamento x realizado por categoria', infra)
    check('F1', s.data.series.length === 12 && s.data.series[11].month === thisMonth && s.data.series[11].income === 300000, 'série de 12 meses até o mês pedido', s.data.series?.[11])
    check('F1', s.data.notes && s.data.notes.competence === thisMonth && Array.isArray(s.data.notes.missing), 'quadro de notas para o MANAGER', s.data.notes)
    check('F1', Array.isArray(s.data.marketing) && s.data.marketing.some((m) => m.companyId === pet), 'total da ala por marca para quem vê a ala', s.data.marketing)
    const sPrev = await api(T.nicolas, 'GET', `/finance/summary?companyIds=${pet}&month=${prev}`)
    check('F1', sPrev.data.notes.expected >= 1 && sPrev.data.notes.approved === 1 && sPrev.data.notes.missing.length === 0, `notas de ${prev}: esperada da Ana chegou e está conferida`, sPrev.data.notes)
    const sv = await api(T.marcel, 'GET', '/finance/summary')
    check('F2', sv.status === 200 && sv.data.notes === null && sv.data.income === 300000, 'VIEWER: resumo sem o quadro de notas', sv.data?.notes)
    const sd = await api(T.diretoria, 'GET', '/finance/summary')
    check('F2', sd.status === 200 && sd.data.income === 0 && sd.data.notes === null && sd.data.marketing.length >= 1, 'só ala (Carla): zeros e o total da ala', sd.data?.marketing)
    const sdp = await api(T.diretoria, 'GET', `/finance/summary?companyIds=${pet}`)
    const sl = await api(T.luis, 'GET', `/finance/summary?companyIds=${pet}`)
    check('F2', sdp.status === 200 && sdp.data.income === 0 && sl.status === 404, 'resumo da PetJourney: a Carla (ala) não vê a receita da empresa; Luis 404', [sdp.status, sdp.data?.income, sl.status])
    const y = await api(T.marcel, 'GET', `/finance/year?year=${thisMonth.slice(0, 4)}`)
    const assin = y.data?.rows?.find((r) => r.kind === 'INCOME' && r.category === 'Assinaturas')
    const idx = Number(thisMonth.slice(5, 7)) - 1
    check('F3', y.status === 200 && y.data.months.length === 12 && assin?.values[idx] === 300000 && y.data.totals.income[idx] === 300000 && y.data.rows[0].kind === 'INCOME', 'ano: matriz meses x categorias com totais (entradas primeiro)', assin)
    const yl = await api(T.luis, 'GET', `/finance/year?companyIds=${pet}`)
    check('F3', yl.status === 404, 'ano de empresa sem papel: 404', yl.status)
    const due = { companyId: pet, kind: 'EXPENSE', description: 'Conta do contador', amountCents: 45000, category: 'Serviços contratados', status: 'PLANNED' }
    await api(T.nicolas, 'POST', '/finance/entries', { ...due, date: addDays(today, -10), dueDate: addDays(today, -2) })
    await api(T.nicolas, 'POST', '/finance/entries', { ...due, date: addDays(today, -10), dueDate: today })
    await api(T.nicolas, 'POST', '/finance/entries', { ...due, kind: 'INCOME', category: 'Vendas', date: addDays(today, -10), dueDate: addDays(today, -3) })
    const me = await api(T.nicolas, 'GET', '/finance/me')
    check('F4', me.data.companies.some((c) => c.companyId === pet && c.role === 'MANAGER') && me.data.badges.notesToReview === 0 && me.data.badges.payablesOverdue === 1 && me.data.badges.payablesDueToday === 1, 'contadores do lançador: 1 conta vencida e 1 vencendo hoje (a receber não conta)', me.data.badges)
    const meV = await api(T.marcel, 'GET', '/finance/me')
    check('F4', meV.data.badges.payablesOverdue === 1 && meV.data.badges.notesToReview === 0, 'VIEWER vê as contas vencidas, não as notas', meV.data.badges)
    const s2 = await api(T.nicolas, 'GET', `/finance/summary?companyIds=${pet}`)
    check('F4', s2.data.overdue.length === 2 && s2.data.overdue.every((e) => e.overdue) && s2.data.dueSoon.some((e) => e.dueDate === today), 'resumo: vencidas (saída e entrada) e próximos 7 dias', { overdue: s2.data.overdue.length, dueSoon: s2.data.dueSoon.length })
  }

  // ── G. Deploy antes da migration ──────────────────────────────────────────
  {
    await db.query('ALTER TABLE "FinanceMember" RENAME TO "FinanceMember_e2e"')
    try {
      const me = await api(T.nicolas, 'GET', '/finance/me')
      check('G1', me.status === 200 && me.data.available === false && me.data.companies.length === 0, 'sem a tabela: /finance/me responde available:false (sem 500)', me.status)
      const list = await api(T.nicolas, 'GET', '/finance/entries')
      check('G1', list.status === 503, 'sem a tabela: as outras rotas 503 com frase', msg(list))
    } finally {
      await db.query('ALTER TABLE "FinanceMember_e2e" RENAME TO "FinanceMember"')
    }
    const back = await api(T.nicolas, 'GET', '/finance/me')
    check('G1', back.data.available === true, 'tabela de volta: financeiro volta', back.status)
  }

  // ── H. Autenticação ───────────────────────────────────────────────────────
  {
    for (const route of ['/finance/me', '/finance/entries', '/finance/notes', '/finance/my-notes']) {
      const r = await fetch(`${API}${route}`)
      check('H1', r.status === 401, `sem token: ${route} 401`, r.status)
    }
  }

  await db.end()
  console.log(`\n${fails === 0 ? 'VERDE' : 'VERMELHO'}: ${oks} ok, ${fails} falha(s)`)
  process.exit(fails ? 1 : 0)
}

main().catch(async (error) => {
  console.error(error)
  try {
    await db.query('ALTER TABLE IF EXISTS "FinanceMember_e2e" RENAME TO "FinanceMember"')
    await db.end()
  } catch {}
  process.exit(2)
})
