// Ponta a ponta do "Hoje" (spec docs/specs/2026/q4/q4-3/central/05-hoje.md):
// a casa dos modos Board e Tudo contra a API REAL do harness.
//
// O roteiro monta o cenário no banco (tarefas atrasadas e de hoje, reunião com
// Meet daqui a 10 min, semanal recorrente, agendamento com o espelho no
// calendário, peça esperando aprovação, conta vencida e de hoje, nota para
// conferir, a nota do mês que falta) e, pela API de comentários, uma menção e
// uma resposta; desfaz tudo no fim, passe ou falhe.
// Confere por papel (Nicolas Responsável e Dono na ala, Letícia Admin na ala,
// Ana que envia nota, Luis só Leitura no financeiro, Marcel Editor, Bia com
// tudo em dia, Caio no primeiro dia), cada ação no banco, o vazio honesto, o
// parcial, o erro e a atualização sozinha de 60 s. Prints claro e escuro em
// 375, 768 e 1440 px.
//
// Uso (Git Bash, a partir de scripts/harness):
//   PGPORT=55442 HARNESS_DB=wf_hoje API=http://127.0.0.1:3641 WEB=http://localhost:5321 node hoje-e2e.cjs
//   ONLY=nicolas,papeis,estados,acoes,refresh,prints   (partes)
//   WAIT_REFRESH=0   (pula a espera de 60 s da atualização sozinha)
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { randomUUID } = require('crypto')

const API = process.env.API ?? 'http://127.0.0.1:3641'
const WEB = process.env.WEB ?? 'http://localhost:5321'
const PGPORT = process.env.PGPORT ?? '55442'
const DB = process.env.HARNESS_DB ?? 'wf_hoje'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'hoje')
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const WAIT_REFRESH = process.env.WAIT_REFRESH !== '0'
const part = (name) => !ONLY.length || ONLY.includes(name)

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra ? ' :: ' + extra : ''}`
  results.push(line)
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

// ── Datas de São Paulo ──────────────────────────────────────────────────────
const SP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' })
const spKey = (d) => SP.format(d)
const addDays = (key, n) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}
// Horários vão ao banco como texto ISO em UTC: um `Date` o `pg` grava na hora LOCAL da
// máquina (coluna sem fuso), e a API lê como UTC (o seed antigo tem esse desvio).
const iso = (d) => new Date(d).toISOString()
const noon = (key) => `${key}T12:00:00.000Z`
const spHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
/** 00:30 de um dia de São Paulo (UTC-3, sem horário de verão desde 2019). */
const spAt = (key, h, m = 0) => `${key}T${String(h + 3).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000Z`

// ── Login com cache próprio (a API limita 10 logins por minuto) ──────────────
const CACHE = path.join(os.tmpdir(), `nevo-hoje-tokens-${DB}.json`)
async function login(email) {
  const cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE, 'utf8')) : {}
  const hit = cache[email]
  if (hit && hit.exp > Date.now()) {
    const r = await fetch(API + '/user/me', { headers: { authorization: 'Bearer ' + hit.token } }).catch(() => null)
    if (r?.ok && (await r.json()).email === email) return hit.token
  }
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'nevo1234' }),
  }).then((res) => res.json())
  if (!r.accessToken) throw new Error('login falhou: ' + JSON.stringify(r))
  cache[email] = { token: r.accessToken, exp: Date.now() + 6 * 3600e3 }
  fs.writeFileSync(CACHE, JSON.stringify(cache))
  return r.accessToken
}

// ── Navegador ───────────────────────────────────────────────────────────────
async function newContext(browser, token, company, { width = 1440, height = 900, theme = 'light', mode = 'board' } = {}) {
  const mobile = width < 700
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    reducedMotion: 'reduce',
  })
  await ctx.addInitScript(
    ([t, c, th, md]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', md)
      localStorage.setItem('ui.theme', th)
      localStorage.setItem('dashboard.tab', 'today')
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
      localStorage.setItem('ui.timerSounds', 'false')
      localStorage.setItem('nevo.idle.protectionSnoozedUntil', String(Date.now() + 864e5))
    },
    [token, company, theme, mode],
  )
  return ctx
}

async function openHome(ctx, { wait = true } = {}) {
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
  await page.addStyleTag({ content: '#__vue-devtools-container__{display:none!important}' }).catch(() => {})
  if (wait) await page.waitForSelector('.today-list [data-today-section], .today-list [data-today-state]', { timeout: 20000 })
  await sleep(400)
  return page
}

const sections = (page) => page.$$eval('.today-list [data-today-section]', (els) => els.map((e) => e.getAttribute('data-today-section')))
const sectionText = (page, key) => page.locator(`.today-list [data-today-section="${key}"]`).first().innerText().catch(() => '')
const hasSection = async (page, key) => (await page.locator(`.today-list [data-today-section="${key}"]`).count()) > 0

/** Print da página inteira: o conteúdo rola dentro do <main>, então cresce o viewport. */
async function shot(page, name) {
  fs.mkdirSync(SHOTS, { recursive: true })
  const vp = page.viewportSize()
  const need = await page.evaluate(() => {
    const main = document.querySelector('main')
    return Math.max(document.documentElement.scrollHeight, main ? main.scrollHeight + main.getBoundingClientRect().top : 0)
  })
  const cap = vp.width < 700 ? 1900 : 2400
  await page.setViewportSize({ width: vp.width, height: Math.min(cap, Math.max(vp.height, need + 24)) })
  await sleep(300)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
  await page.setViewportSize(vp)
}

;(async () => {
  const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
  await db.connect()
  const q = (sql, p) => db.query(sql, p)
  const one = async (sql, p) => (await q(sql, p)).rows[0]
  const id = () => 'c' + randomUUID().replace(/-/g, '').slice(0, 24)

  const U = {}
  for (const k of ['nicolas', 'leticia', 'ana', 'luis', 'marcel', 'bia', 'caio']) {
    U[k] = (await one(`SELECT id FROM "User" WHERE email=$1`, [`${k}@nevo.test`]))?.id
  }
  const C = {}
  for (const [k, name] of [['pet', 'PetJourney'], ['emmitec', 'Emmitec'], ['sentia', 'Sentia']]) {
    C[k] = (await one(`SELECT id FROM "Company" WHERE name=$1`, [name])).id
  }
  const G = (await one(`SELECT id FROM "CompanyGroup" WHERE name='Grupo Fluvio'`))?.id

  const today = spKey(new Date())
  const tomorrow = addDays(today, 1)
  const monthNumber = Number(today.slice(5, 7))
  const prevMonthKey = (() => {
    const [y, m] = today.split('-').map(Number)
    const d = new Date(Date.UTC(y, m - 2, 1))
    return d.toISOString().slice(0, 7)
  })()
  const prevMonthName = MONTHS[Number(prevMonthKey.slice(5, 7)) - 1]
  const monthPet = (await one(`SELECT m.id FROM "Month" m JOIN "Quarter" qq ON qq.id=m."quarterId" WHERE qq."companyId"=$1 AND m.number=$2 AND qq.year=EXTRACT(YEAR FROM now() AT TIME ZONE 'America/Sao_Paulo')::int`, [C.pet, monthNumber])).id

  // ── Cenário ──────────────────────────────────────────────────────────────
  const daily = await one(`SELECT id, "startDate", "endDate" FROM "Event" WHERE title='Daily do time' LIMIT 1`)
  const timeBefore = (await q(`SELECT id FROM "TimeEntry"`)).rows.map((r) => r.id)
  const S = {}

  async function cleanup() {
    await q(`DELETE FROM "TimeEntry" WHERE NOT (id = ANY($1))`, [timeBefore])
    await q(`DELETE FROM "Activity" WHERE title LIKE '[hoje]%'`)
    await q(`DELETE FROM "Event" WHERE title LIKE '[hoje]%' OR (title='Conversa de 30 min' AND "createdById"=$1)`, [U.nicolas])
    await q(`DELETE FROM "BookingPage" WHERE slug='nicolas-hoje'`)
    await q(`DELETE FROM "MarketingCard" WHERE title LIKE '[hoje]%'`)
    await q(`DELETE FROM "FinanceEntry" WHERE description LIKE '[hoje]%'`)
    await q(`DELETE FROM "FiscalNote" WHERE description='[hoje]'`)
    await q(`DELETE FROM "FinanceMember" WHERE "addedById"='hoje-e2e'`)
    await q(`DELETE FROM "FinanceLog" WHERE summary='[hoje] combinado'`)
    await q(`DELETE FROM "Notification" WHERE type='COMMENT_MENTION' AND body LIKE '[hoje]%'`)
    await q(`DELETE FROM "Comment" WHERE body LIKE '[hoje]%'`)
  }

  async function prepare() {
    await cleanup()
    // O Daily do seed vai para 00:30 de hoje: sempre já passou (o "tudo em dia" da Bia não depende da hora).
    if (daily) await q(`UPDATE "Event" SET "startDate"=$2, "endDate"=$3 WHERE id=$1`, [daily.id, spAt(today, 0, 30), spAt(today, 0, 45)])

    const act = async (title, status, dueKey, prio, who) => {
      const aid = id()
      await q(
        `INSERT INTO "Activity"(id,title,"priorityNumber",status,position,"dueDate","monthId","createdAt","updatedAt") VALUES ($1,$2,$3,$4,0,$5,$6,now(),now())`,
        [aid, title, prio, status, dueKey ? noon(dueKey) : null, monthPet],
      )
      await q(`INSERT INTO "ActivityResponsible"("userId","activityId") VALUES ($1,$2)`, [who, aid])
      return aid
    }
    S.late = await act('[hoje] Corrigir login no Safari', 'TODO', addDays(today, -2), 3, U.nicolas)
    S.due = await act('[hoje] Revisar proposta do cliente', 'TODO', today, 2, U.nicolas)
    S.doing = await act('[hoje] Publicar a versão 1.4', 'IN_PROGRESS', today, 2, U.nicolas)

    // Agenda do Nicolas: reunião com Meet daqui a 10 min (pessoal) e a semanal recorrente.
    const now = Date.now()
    S.soonOk = spHour() < 23 && spKey(new Date(now + 45 * 60e3)) === today
    if (S.soonOk) {
      S.meetSoon = 'https://meet.google.com/hoj-alin-ham'
      await q(
        `INSERT INTO "Event"(id,title,"startDate","endDate",type,"createdById","companyId",attendees,"meetLink","updatedAt") VALUES ($1,$2,$3,$4,'MEETING',$5,NULL,$6,$7,now())`,
        [id(), '[hoje] Alinhamento com a Sentia', iso(now + 10 * 60e3), iso(now + 40 * 60e3), U.nicolas, [], S.meetSoon],
      )
    }
    const weeklyAt = new Date(now + 2 * 3600e3)
    S.weeklyOk = spKey(weeklyAt) === today
    if (S.weeklyOk) {
      await q(
        `INSERT INTO "Event"(id,title,"startDate","endDate",type,recurrence,"createdById","companyId",attendees,"updatedAt") VALUES ($1,$2,$3,$4,'MEETING','FREQ=WEEKLY',$5,$6,$7,now())`,
        [id(), '[hoje] Planejamento semanal', iso(weeklyAt.getTime() - 21 * 86400e3), iso(weeklyAt.getTime() - 21 * 86400e3 + 30 * 60e3), U.nicolas, C.pet, ['nicolas@nevo.test']],
      )
    }
    // Agendamento: o Nicolas é o anfitrião; o espelho no calendário não pode aparecer duas vezes.
    const bookingAt = new Date(now + 60 * 60e3)
    S.bookingOk = spKey(bookingAt) === today
    const pageId = id()
    const typeId = id()
    await q(`INSERT INTO "BookingPage"(id,"userId",slug,"weeklyHours","updatedAt") VALUES ($1,$2,'nicolas-hoje','[]',now())`, [pageId, U.nicolas])
    await q(`INSERT INTO "BookingEventType"(id,"pageId",slug,title,"durationMin","updatedAt") VALUES ($1,$2,'conversa-hoje','Conversa de 30 min',30,now())`, [typeId, pageId])
    const mirror = id()
    S.meetBooking = 'https://meet.google.com/hoj-carl-aso'
    await q(
      `INSERT INTO "Event"(id,title,"startDate","endDate",type,"createdById","companyId",attendees,"updatedAt") VALUES ($1,'Conversa de 30 min',$2,$3,'MEETING',$4,NULL,$5,now())`,
      [mirror, iso(bookingAt), iso(bookingAt.getTime() + 30 * 60e3), U.nicolas, []],
    )
    await q(
      // Com o `googleEventId` (já confirmada no Google) e datas explícitas em UTC: a varredura de
      // órfãs do agendamento (a cada 5 min) derruba reserva sem evento com mais de 3 min, e o
      // `now()` deste Postgres fica na hora local da máquina.
      `INSERT INTO "Booking"(id,"eventTypeId","hostId","startAt","endAt","inviteeName","inviteeEmail","inviteeTimezone","manageToken","meetLink","eventId","googleEventId","scheduledAt","createdAt","updatedAt")
       VALUES ($1,$2,$3,$4,$5,'Carla Souza','carla.hoje@cliente.test','America/Sao_Paulo',$6,$7,$8,$9,$10,$10,$10)`,
      [id(), typeId, U.nicolas, iso(bookingAt), iso(bookingAt.getTime() + 30 * 60e3), randomUUID(), S.meetBooking, mirror, `nevohoje${Date.now()}`, iso(Date.now())],
    )

    // Ala: peça esperando aprovação (quem produz é o Marcel).
    S.card = id()
    await q(
      `INSERT INTO "MarketingCard"(id,"groupId","companyId",kind,title,status,networks,"publishAt","assigneeId","createdById",position,"updatedAt")
       VALUES ($1,$2,$3,'CAROUSEL','[hoje] Carrossel: vacinas do filhote','AWAITING_APPROVAL',$4,$5,$6,$7,9999,now())`,
      [S.card, G, C.pet, ['INSTAGRAM'], spAt(tomorrow, 10), U.marcel, U.leticia],
    )

    // Financeiro: Nicolas Responsável da PetJourney; Ana envia nota (combinado desde o dia 10 do mês passado);
    // Luis só Leitura na Emmitec (a conta da Emmitec não é de ninguém aqui).
    await q(`INSERT INTO "FinanceMember"("companyId","userId",role,"addedById","updatedAt") VALUES ($1,$2,'MANAGER','hoje-e2e',now())`, [C.pet, U.nicolas])
    await q(
      `INSERT INTO "FinanceMember"("companyId","userId",role,"sendsInvoice","invoiceDueDay","addedById","createdAt","updatedAt") VALUES ($1,$2,NULL,true,5,'hoje-e2e',$3,now())`,
      [C.pet, U.ana, `${prevMonthKey}-10T12:00:00.000Z`],
    )
    // O combinado só vale com o aceite da própria pessoa (regra do financeiro, auditoria M2): a Ana
    // ligou para si mesma no dia 10 do mês passado (`invoice_on` com ela de autora = aceito).
    await q(
      `INSERT INTO "FinanceLog"(id,"companyId","actorId","entityType","entityId",verb,summary,"createdAt") VALUES ($1,$2,$3,'member',$3,'invoice_on','[hoje] combinado',$4)`,
      [id(), C.pet, U.ana, `${prevMonthKey}-10T12:00:00.000Z`],
    )
    await q(`INSERT INTO "FinanceMember"("companyId","userId",role,"addedById","updatedAt") VALUES ($1,$2,'VIEWER','hoje-e2e',now())`, [C.emmitec, U.luis])
    S.note = id()
    await q(
      `INSERT INTO "FiscalNote"(id,"companyId","userId",competence,"amountCents",status,description,"createdAt","updatedAt") VALUES ($1,$2,$3,$4,450000,'SENT','[hoje]',$5,now())`,
      [S.note, C.pet, U.leticia, prevMonthKey, iso(Date.now() - 2 * 86400e3)],
    )
    const entry = async (company, description, cents, dueKey, category, counterparty) => {
      const eid = id()
      await q(
        `INSERT INTO "FinanceEntry"(id,"companyId",kind,date,"dueDate",description,"amountCents",category,status,counterparty,"updatedAt") VALUES ($1,$2,'EXPENSE',$3,$3,$4,$5,$6,'PLANNED',$7,now())`,
        [eid, company, dueKey, description, cents, category, counterparty],
      )
      return eid
    }
    S.rent = await entry(C.pet, '[hoje] Aluguel do escritório', 320000, addDays(today, -3), 'Aluguel e escritório', 'Imobiliária Centro')
    S.host = await entry(C.pet, '[hoje] Hospedagem do servidor', 18990, today, 'Infraestrutura', null)
    S.erp = await entry(C.emmitec, '[hoje] Licença do ERP', 99000, addDays(today, -1), 'Ferramentas e assinaturas', null)
  }

  async function restore() {
    await cleanup().catch((e) => console.error('cleanup', e.message))
    if (daily) await q(`UPDATE "Event" SET "startDate"=$2, "endDate"=$3 WHERE id=$1`, [daily.id, daily.startDate, daily.endDate]).catch(() => {})
  }

  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    // Sem a faixa de boas-vindas dos modos no topo (spec central/01 v1.1): não é sobre ela.
    if (fs.existsSync(path.join(__dirname, 'modes-seen.cjs'))) await require('./modes-seen.cjs').markModesSeen(db)
    await prepare()
    const tk = {}
    for (const k of ['nicolas', 'leticia', 'ana', 'luis', 'marcel', 'bia', 'caio']) tk[k] = await login(`${k}@nevo.test`)

    // Conversa pela API de comentários de verdade (grava o comentário e o aviso do sino da menção):
    // a Letícia menciona o Nicolas na tarefa atrasada; o Marcel responde na tarefa em andamento dele.
    const comment = async (who, entityId, body, mentions = []) => {
      const r = await fetch(API + '/comments', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tk[who], 'x-company-id': C.pet },
        body: JSON.stringify({ entityType: 'ACTIVITY', entityId, body, mentions }),
      })
      if (!r.ok) throw new Error(`comentário ${r.status}: ${await r.text()}`)
      return (await r.json()).id
    }
    S.mentionText = '[hoje] @Nicolas consegue revisar o login antes da reunião?'
    S.replyText = '[hoje] Subi a correção do build, pode testar'
    S.mention = await comment('leticia', S.late, S.mentionText, [U.nicolas])
    await sleep(50)
    S.reply = await comment('marcel', S.doing, S.replyText)

    // ── API direto: o contrato e o vazamento entre papéis ───────────────────
    const getToday = async (who) => (await fetch(API + '/user/today', { headers: { authorization: 'Bearer ' + tk[who] } })).json()
    {
      const n = await getToday('nicolas')
      check('API: dia de São Paulo', n.date === today && n.timeZone === 'America/Sao_Paulo', `${n.date}`)
      check('API: sem fonte falhando', Array.isArray(n.errors) && n.errors.length === 0, JSON.stringify(n.errors))
      const titles = (n.finance?.payables?.items ?? []).map((p) => p.description)
      check('API Nicolas: contas vencidas e de hoje só da empresa em que é Responsável', titles.includes('[hoje] Aluguel do escritório') && titles.includes('[hoje] Hospedagem do servidor') && !titles.includes('[hoje] Licença do ERP'), titles.join(' | '))
      const bookingRows = (n.meetings?.today ?? []).filter((m) => m.title === 'Conversa de 30 min')
      check('API Nicolas: agendamento uma vez só (o espelho do calendário sai)', !S.bookingOk || (bookingRows.length === 1 && bookingRows[0].source === 'booking'), JSON.stringify(bookingRows.map((m) => m.key)))
      const luis = await getToday('luis')
      check('API Luis (Leitura): nada de contas nem notas', !luis.finance || (luis.finance.payables === null && luis.finance.notesToReview === null), JSON.stringify(luis.finance))
      const ana = await getToday('ana')
      check('API Ana: a nota que falta, sem contas nem notas de ninguém', ana.finance?.payables === null && ana.finance?.notesToReview === null && ana.finance?.myNotes.some((m) => m.kind === 'MISSING' && m.competence === prevMonthKey), JSON.stringify(ana.finance))
      const conv = (n.conversations?.items ?? []).map((c) => `${c.kind}:${c.excerpt}`)
      check('API Nicolas: menção e resposta na conversa', conv.includes(`MENTION:${S.mentionText}`) && conv.includes(`REPLY:${S.replyText}`), conv.join(' | '))
      const anaConv = (ana.conversations?.items ?? []).map((c) => c.excerpt)
      check('API Ana: não vê a conversa dos outros', !anaConv.some((t) => t.startsWith('[hoje]')), anaConv.join(' | '))
      const marcel = await getToday('marcel')
      check('API Marcel (Editor na ala): não aprova', marcel.approvals === null, JSON.stringify(marcel.approvals))
      const noAuth = await fetch(API + '/user/today')
      check('API sem token: 401', noAuth.status === 401, String(noAuth.status))
    }

    // ── Nicolas no desktop ───────────────────────────────────────────────────
    if (part('nicolas') || part('acoes') || part('refresh')) {
      const ctx = await newContext(browser, tk.nicolas, C.pet)
      const page = await openHome(ctx)
      const order = (await sections(page)).filter((s) => ['now', 'overdue', 'today', 'conversations', 'approvals', 'finance', 'agenda'].includes(s))
      const want = [...(S.soonOk ? ['now'] : []), 'overdue', 'today', 'conversations', 'approvals', 'finance', ...(S.bookingOk || S.weeklyOk ? ['agenda'] : [])]
      check('Nicolas: seções em ordem de urgência', JSON.stringify(order) === JSON.stringify(want), order.join(' > '))
      const overdue = await sectionText(page, 'overdue')
      check('Nicolas: atrasadas com o prazo relativo', overdue.includes('[hoje] Corrigir login no Safari') && overdue.includes('venceu há 2 dias') && overdue.includes('Crash ao abrir galeria'), overdue.replace(/\n/g, ' | ').slice(0, 200))
      const dueToday = await sectionText(page, 'today')
      check('Nicolas: vence hoje', dueToday.includes('[hoje] Revisar proposta do cliente') && dueToday.includes('[hoje] Publicar a versão 1.4'), dueToday.replace(/\n/g, ' | ').slice(0, 200))
      const appr = page.locator('[data-today-section="approvals"] [data-kind="approval"]', { hasText: 'vacinas do filhote' })
      check('Nicolas: peça para aprovar com quem produz (avatar)', (await appr.count()) === 1 && (await appr.locator('.person-avatar').count()) === 1 && (await appr.innerText()).includes('Marcel'))
      check('Nicolas: "Revisar" leva ao card no grupo', ((await appr.locator('a.act').getAttribute('href')) ?? '').startsWith(`/marketing/cards/${S.card}?grupo=`))
      const fin = await sectionText(page, 'finance')
      const iRent = fin.indexOf('Aluguel do escritório')
      const iHost = fin.indexOf('Hospedagem do servidor')
      const iNote = fin.indexOf(`Nota de ${prevMonthName}`)
      check('Nicolas: financeiro com conta vencida, de hoje e nota para conferir, nessa ordem', iRent >= 0 && iHost > iRent && iNote > iHost && fin.includes('de Letícia Moraes'), `${iRent} ${iHost} ${iNote}`)
      check('Nicolas: conta vencida com os dias de atraso e o valor', fin.includes('venceu há 3 dias') && fin.includes('3.200,00'))
      check('Nicolas: a conta da Emmitec (sem papel lá) não aparece', !fin.includes('Licença do ERP'))
      if (S.soonOk) {
        const nowRow = page.locator('[data-today-section="now"] .ti--now', { hasText: 'Alinhamento com a Sentia' })
        const txt = (await nowRow.innerText().catch(() => '')) || ''
        check('Nicolas: reunião de daqui a 10 min em "Agora" com "começa em"', /começa em (9|10|11) min/.test(txt), txt.replace(/\n/g, ' | '))
        check('Nicolas: "Entrar" aponta para o Meet', (await nowRow.locator('a.act--primary').getAttribute('href')) === S.meetSoon)
      }
      const agenda = await sectionText(page, 'agenda')
      if (S.bookingOk) {
        const rows = page.locator('[data-today-section="agenda"] [data-kind="meeting"]', { hasText: 'Conversa de 30 min' })
        check('Nicolas: agendamento na agenda com o convidado, uma vez só', (await rows.count()) === 1 && agenda.includes('com Carla Souza'))
        check('Nicolas: "Entrar" do agendamento aponta para o Meet', (await rows.first().locator('a[href^="https://meet"]').getAttribute('href')) === S.meetBooking)
      }
      if (S.weeklyOk) check('Nicolas: a semanal criada há 3 semanas cai hoje', agenda.includes('[hoje] Planejamento semanal'))
      check('Nicolas: o compromisso de amanhã não está na agenda de hoje', !agenda.includes('Review com a PetJourney'))
      check('Nicolas: "Próxima" na primeira da agenda', !(S.bookingOk || S.weeklyOk) || agenda.includes('Próxima'))
      check('Nicolas: resumo do cabeçalho', /pedem você/.test((await page.locator('[data-today-summary]').innerText().catch(() => '')) || ''))
      const mentionRow = page.locator('[data-kind="mention"]', { hasText: S.mentionText })
      const mentionTxt = (await mentionRow.innerText().catch(() => '')) || ''
      check('Conversa: menção com quem, a tarefa e há quanto tempo', mentionTxt.includes('Letícia') && mentionTxt.includes('mencionou você') && mentionTxt.includes('em [hoje] Corrigir login no Safari') && /agora|há \d+ (min|h)/.test(mentionTxt), mentionTxt.replace(/\n/g, ' | '))
      check('Conversa: avatar de quem escreveu', (await mentionRow.locator('.person-avatar').count()) === 1)
      const replyRow = page.locator('[data-kind="reply"]', { hasText: S.replyText })
      const replyTxt = (await replyRow.innerText().catch(() => '')) || ''
      check('Conversa: resposta na tarefa dele', replyTxt.includes('Marcel') && replyTxt.includes('respondeu') && replyTxt.includes('em [hoje] Publicar a versão 1.4'), replyTxt.replace(/\n/g, ' | '))

      if (part('nicolas') || part('acoes')) {
        // Menção: "Marcar como visto" some na hora, com "Desfazer"; o aviso do sino é lido quando o "Desfazer" fecha (6 s).
        await mentionRow.hover()
        await mentionRow.locator('button[aria-label^="Marcar como visto"]').click()
        check('Visto: a menção some na hora', !!(await waitFor(async () => (await page.locator('[data-kind="mention"]', { hasText: S.mentionText }).count()) === 0, 600, 50)))
        const mentionRead = async () => (await one(`SELECT read FROM "Notification" WHERE "userId"=$1 AND type='COMMENT_MENTION' AND body LIKE '[hoje]%'`, [U.nicolas]))?.read === true
        await page.locator('[data-sonner-toast] button', { hasText: 'Desfazer' }).first().click()
        check('Visto: "Desfazer" traz a menção de volta e não lê o aviso', !!(await waitFor(async () => (await page.locator('[data-kind="mention"]', { hasText: S.mentionText }).count()) === 1)) && !(await mentionRead()))
        await sleep(400)
        await page.locator('[data-kind="mention"]', { hasText: S.mentionText }).hover()
        await page.locator('[data-kind="mention"]', { hasText: S.mentionText }).locator('button[aria-label^="Marcar como visto"]').click()
        check('Visto: o aviso da menção fica lido no banco quando o "Desfazer" fecha', !!(await waitFor(mentionRead, 12000)))
        check('Visto: a menção continua fora', (await page.locator('[data-kind="mention"]', { hasText: S.mentionText }).count()) === 0)
        // Resposta: "Abrir" leva à tarefa no comentário e conta como vista.
        await page.locator('[data-kind="reply"]', { hasText: S.replyText }).locator('button', { hasText: 'Abrir' }).click()
        // O link leva `comment=<id>` (o dos avisos); o painel de comentários novo tira o parâmetro depois de rolar.
        const sawLink = []
        page.on('framenavigated', (f) => { if (f === page.mainFrame()) sawLink.push(f.url()) })
        const opened = await waitFor(async () => {
          const u = new URL(page.url())
          return u.pathname === '/board' && u.searchParams.get('task') === S.doing
        }, 10000)
        check('Abrir a conversa: tarefa no painel do board, no comentário', !!opened, page.url().replace(WEB, ''))
        const revealed = await waitFor(
          () =>
            page.evaluate(
              ([id, text]) => {
                const card =
                  document.getElementById(`comment-${id}`) ||
                  [...document.querySelectorAll('.comments-panel .comment-card')].find((c) => (c.textContent || '').includes(text))
                if (!card) return false
                const r = card.getBoundingClientRect()
                return r.top >= 0 && r.bottom <= window.innerHeight + 1
              },
              [S.reply, S.replyText.slice(0, 30)],
            ),
          14000,
        )
        check('Abrir a conversa: o comentário fica à vista no painel', !!revealed)
        check('Abrir a conversa: o link leva o comentário (`comment=`)', sawLink.some((u) => u.includes(`comment=${S.reply}`)) || page.url().includes(`comment=${S.reply}`), sawLink.join(' , ').replace(new RegExp(WEB, 'g'), ''))
        await page.goto(WEB + '/')
        await page.waitForSelector('.today-list [data-today-section]', { timeout: 20000 })
        check('Abrir a conversa: a resposta vista some do Hoje', (await page.locator('[data-kind="reply"]', { hasText: S.replyText }).count()) === 0)

        // Concluir com "Desfazer"
        const lateRow = page.locator('.row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).first()
        await lateRow.hover()
        await lateRow.locator('button[aria-label^="Concluir"]').click()
        const done = await waitFor(async () => (await one(`SELECT status FROM "Activity" WHERE id=$1`, [S.late])).status === 'DONE')
        check('Concluir: a tarefa vai para Concluído no banco', !!done)
        const gone = await waitFor(async () => (await page.locator('.row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).count()) === 0)
        check('Concluir: some da lista', !!gone)
        await page.locator('[data-sonner-toast] button', { hasText: 'Desfazer' }).first().click()
        const undone = await waitFor(async () => (await one(`SELECT status FROM "Activity" WHERE id=$1`, [S.late])).status === 'TODO')
        check('Concluir: "Desfazer" devolve o status', !!undone)
        const back = await waitFor(async () => (await page.locator('[data-today-section="overdue"] .row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).count()) === 1)
        check('Concluir: "Desfazer" devolve a linha às atrasadas', !!back)

        // Otimista (spec central/09, X2): com a API atrasada 2 s, a linha some antes da resposta.
        await sleep(6500) // o aviso anterior fecha
        await page.route('**/activity/*/status', async (route) => {
          await sleep(2000)
          await route.continue().catch(() => {})
        })
        const lateRow2 = page.locator('.row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).first()
        await lateRow2.hover()
        const t0 = Date.now()
        await lateRow2.locator('button[aria-label^="Concluir"]').click()
        const goneFast = await waitFor(async () => (await page.locator('.row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).count()) === 0, 1500, 30)
        check('Otimista: a linha some antes de a API responder', !!goneFast && Date.now() - t0 < 1500, `${Date.now() - t0} ms`)
        await waitFor(async () => (await one(`SELECT status FROM "Activity" WHERE id=$1`, [S.late])).status === 'DONE', 8000)
        await page.unroute('**/activity/*/status')
        await page.locator('[data-sonner-toast] button', { hasText: 'Desfazer' }).first().click()
        await waitFor(async () => (await one(`SELECT status FROM "Activity" WHERE id=$1`, [S.late])).status === 'TODO', 8000)
        await waitFor(async () => (await page.locator('[data-today-section="overdue"] .row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).count()) === 1, 8000)
        // A API recusa: a linha volta e o aviso explica.
        await sleep(6500)
        await page.route('**/activity/*/status', (route) => route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ message: 'A tarefa mudou de status enquanto isso.' }) }))
        const lateRow3 = page.locator('.row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).first()
        await lateRow3.hover()
        await lateRow3.locator('button[aria-label^="Concluir"]').click()
        const returned = await waitFor(async () => (await page.locator('[data-today-section="overdue"] .row-wrap', { hasText: '[hoje] Corrigir login no Safari' }).count()) === 1, 5000)
        const errToast = await waitFor(async () => (await page.locator('[data-sonner-toast]', { hasText: 'mudou de status' }).count()) > 0, 5000)
        check('Otimista: API recusando, a linha volta e o aviso explica', !!returned && !!errToast)
        check('Otimista: recusa não muda o banco', (await one(`SELECT status FROM "Activity" WHERE id=$1`, [S.late])).status === 'TODO')
        await page.unroute('**/activity/*/status')

        // Cronômetro na linha, faixa e "Continuar"
        const dueRow = page.locator('.row-wrap', { hasText: '[hoje] Revisar proposta do cliente' }).first()
        await dueRow.hover()
        await dueRow.locator('button[aria-label^="Ligar o timer"]').click()
        const running = await waitFor(async () => (await one(`SELECT "activityId" FROM "TimeEntry" WHERE "userId"=$1 AND "endedAt" IS NULL`, [U.nicolas]))?.activityId === S.due)
        check('Cronômetro: liga na linha da tarefa', !!running)
        check('Cronômetro: linha destacada', !!(await waitFor(async () => (await page.locator('.row-wrap--live').count()) === 1)))
        const strip = page.locator('[data-today-timer]')
        check('Cronômetro: a faixa mostra o relógio e a tarefa', !!(await waitFor(async () => /\d+:\d{2}/.test(await strip.innerText()) && (await strip.innerText()).includes('Revisar proposta'))))
        await shot(page, 'nicolas-1440-claro-cronometro')
        await strip.locator('button[aria-label="Parar o cronômetro"]').click()
        const stopped = await waitFor(async () => !(await one(`SELECT 1 AS x FROM "TimeEntry" WHERE "userId"=$1 AND "endedAt" IS NULL`, [U.nicolas])))
        check('Cronômetro: "Parar" na faixa para', !!stopped)
        const cont = await waitFor(async () => (await strip.innerText()).includes('Continuar') && (await strip.innerText()).includes('Revisar proposta'))
        check('Cronômetro: parado, a faixa oferece continuar a última tarefa', !!cont, (await strip.innerText()).replace(/\n/g, ' | '))
        await strip.locator('button', { hasText: 'Continuar' }).click()
        const again = await waitFor(async () => (await one(`SELECT "activityId" FROM "TimeEntry" WHERE "userId"=$1 AND "endedAt" IS NULL`, [U.nicolas]))?.activityId === S.due)
        check('Cronômetro: "Continuar" liga na última tarefa', !!again)
        await waitFor(async () => (await strip.locator('button[aria-label="Parar o cronômetro"]').count()) === 1)
        await strip.locator('button[aria-label="Parar o cronômetro"]').click()
        await waitFor(async () => !(await one(`SELECT 1 AS x FROM "TimeEntry" WHERE "userId"=$1 AND "endedAt" IS NULL`, [U.nicolas])))

        // Mandar pra teste e Adiar
        const doingRow = page.locator('.row-wrap', { hasText: '[hoje] Publicar a versão 1.4' }).first()
        await doingRow.hover()
        await doingRow.locator('button', { hasText: 'Mandar pra teste' }).click()
        check('Mandar pra teste: grava Em teste', !!(await waitFor(async () => (await one(`SELECT status FROM "Activity" WHERE id=$1`, [S.doing])).status === 'IN_TESTING')))
        const dueRow2 = page.locator('.row-wrap', { hasText: '[hoje] Revisar proposta do cliente' }).first()
        await dueRow2.hover()
        await dueRow2.locator('button[aria-label^="Adiar"]').click()
        await page.locator('.dd-item', { hasText: 'Amanhã' }).click()
        const moved = await waitFor(async () => {
          const r = await one(`SELECT "dueDate" FROM "Activity" WHERE id=$1`, [S.due])
          return r.dueDate && new Date(r.dueDate).toISOString().slice(0, 10) === tomorrow
        })
        check('Adiar: prazo para amanhã no banco', !!moved)
        check('Adiar: sai de "Vence hoje" e vai para a fila', !!(await waitFor(async () => (await sectionText(page, 'soon')).includes('[hoje] Revisar proposta do cliente'))))

        // Marcar a conta como paga, com "Desfazer"
        const hostRow = page.locator('[data-kind="payable"]', { hasText: 'Hospedagem do servidor' })
        await hostRow.hover()
        await hostRow.locator('button', { hasText: 'Marcar como paga' }).click()
        check('Pagar: lançamento PAID no banco', !!(await waitFor(async () => (await one(`SELECT status FROM "FinanceEntry" WHERE id=$1`, [S.host])).status === 'PAID')))
        check('Pagar: some do Hoje', !!(await waitFor(async () => (await page.locator('[data-kind="payable"]', { hasText: 'Hospedagem do servidor' }).count()) === 0)))
        await page.locator('[data-sonner-toast] button', { hasText: 'Desfazer' }).first().click()
        check('Pagar: "Desfazer" volta a a pagar', !!(await waitFor(async () => (await one(`SELECT status, "paidAt" FROM "FinanceEntry" WHERE id=$1`, [S.host])).status === 'PLANNED')))

        // Links de abrir
        await page.locator('[data-kind="note-review"] a.act', { hasText: 'Conferir' }).click()
        check('Conferir: abre a nota no Financeiro', !!(await waitFor(async () => page.url().includes(`/financeiro/notas?nota=${S.note}`))), page.url().replace(WEB, ''))
        await page.goBack()
        await page.waitForSelector('[data-kind="approval"]', { timeout: 15000 })
        await page.locator('[data-kind="approval"] a.act', { hasText: 'Revisar' }).click()
        check('Revisar: abre a peça no Marketing', !!(await waitFor(async () => new URL(page.url()).pathname === `/marketing/cards/${S.card}`)), page.url().replace(WEB, ''))
        await page.goBack()
        await page.waitForSelector('.today-list [data-today-section]', { timeout: 15000 })
      }

      if (part('refresh') && WAIT_REFRESH) {
        // Sem recarregar: uma tarefa nova atrasada aparece sozinha (60 s com a aba visível).
        const aid = id()
        await q(`INSERT INTO "Activity"(id,title,"priorityNumber",status,position,"dueDate","monthId","updatedAt") VALUES ($1,'[hoje] Chegou sem recarregar',2,'TODO',0,$2,$3,now())`, [aid, noon(addDays(today, -1)), monthPet])
        await q(`INSERT INTO "ActivityResponsible"("userId","activityId") VALUES ($1,$2)`, [U.nicolas, aid])
        const t0 = Date.now()
        const seen = await waitFor(async () => (await sectionText(page, 'overdue')).includes('Chegou sem recarregar'), 75000, 1000)
        check('Atualiza sozinho em até 60 s com a aba visível', !!seen, `${Math.round((Date.now() - t0) / 1000)} s`)
      }
      check('Nicolas: sem erro de página', page.errors.length === 0, page.errors.join(' | '))
      await ctx.close()
    }

    // ── Papéis ───────────────────────────────────────────────────────────────
    if (part('papeis')) {
      // Ana no celular: a nota dela, nada do financeiro dos outros.
      const ctx = await newContext(browser, tk.ana, C.pet, { width: 375, height: 812 })
      const page = await openHome(ctx)
      const fin = await sectionText(page, 'finance')
      check('Ana: "Sua nota de <mês> ainda não foi enviada"', fin.includes(`Sua nota de ${prevMonthName} ainda não foi enviada`), fin.replace(/\n/g, ' | '))
      check('Ana: "Enviar nota" leva a /notas-fiscais', (await page.locator('[data-kind="my-note-missing"] a.act').getAttribute('href')) === '/notas-fiscais')
      check('Ana: não vê contas nem notas de ninguém', !fin.includes('Aluguel') && !fin.includes('Hospedagem') && !fin.includes('Letícia'))
      check('Ana: sem aprovações (não está na ala)', !(await hasSection(page, 'approvals')))
      const geo = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth - window.innerWidth,
        main: (() => { const m = document.querySelector('main'); return m ? m.scrollWidth - m.clientWidth : 0 })(),
      }))
      check('Ana 375: sem rolagem lateral', geo.doc <= 0 && geo.main <= 0, JSON.stringify(geo))
      const opacity = await page.evaluate(() => getComputedStyle(document.querySelector('.today-list .ti-actions')).opacity)
      check('Ana 375: ações à vista sem hover', opacity === '1', opacity)
      check('Ana: a tarefa dela está na fila', (await page.locator('.today-list').innerText()).includes('Ajustar textos da loja'))
      await shot(page, 'ana-375-claro')
      check('Ana: sem erro de página', page.errors.length === 0, page.errors.join(' | '))
      await ctx.close()

      // Letícia (Admin na ala), tablet escuro.
      const lctx = await newContext(browser, tk.leticia, C.pet, { width: 768, height: 1024, theme: 'dark' })
      const lp = await openHome(lctx)
      check('Letícia: a peça esperando a aprovação dela', (await sectionText(lp, 'approvals')).includes('vacinas do filhote'))
      check('Letícia: sem financeiro (sem papel e não envia nota)', !(await hasSection(lp, 'finance')))
      await shot(lp, 'leticia-768-escuro')
      await lctx.close()

      // Luis: Leitura no financeiro da Emmitec não vira "conta para pagar".
      const uctx = await newContext(browser, tk.luis, C.sentia)
      const up = await openHome(uctx)
      check('Luis (Leitura): sem a seção Financeiro', !(await hasSection(up, 'finance')))
      check('Luis: sem aprovações', !(await hasSection(up, 'approvals')))
      check('Luis: as atrasadas dele', (await sectionText(up, 'overdue')).includes('Formulário de contato não envia no Safari'))
      await uctx.close()

      // Marcel (Editor): não aprova.
      const mctx = await newContext(browser, tk.marcel, C.pet)
      const mp = await openHome(mctx)
      check('Marcel (Editor): sem "Para aprovar"', !(await hasSection(mp, 'approvals')))
      await mctx.close()
    }

    // ── Estados ──────────────────────────────────────────────────────────────
    if (part('estados')) {
      // Tudo em dia de verdade, com o resumo de amanhã.
      for (const [width, theme] of [[1440, 'light'], [375, 'dark']]) {
        const ctx = await newContext(browser, tk.bia, C.pet, { width, height: width < 700 ? 812 : 900, theme })
        const page = await openHome(ctx)
        const clean = page.locator('[data-today-state="clean"]')
        check(`Bia ${width}: "Tudo em dia"`, (await clean.count()) === 1 && (await clean.innerText()).includes('Tudo em dia'))
        const tomorrowText = (await page.locator('[data-today-tomorrow]').innerText().catch(() => '')) || ''
        check(`Bia ${width}: resumo de amanhã`, /^Amanhã/.test(tomorrowText) && tomorrowText.includes('Review com a PetJourney'), tomorrowText)
        check(`Bia ${width}: sem nada mais hoje, a agenda some`, !(await hasSection(page, 'agenda')))
        await shot(page, `vazio-bia-${width}-${theme === 'light' ? 'claro' : 'escuro'}`)
        await ctx.close()
      }
      // Primeiro dia.
      {
        const ctx = await newContext(browser, tk.caio, C.pet)
        const page = await openHome(ctx)
        check('Caio: primeiro dia com os três passos', (await page.locator('[data-today-state="newcomer"] .tl-step').count()) === 3)
        check('Caio: nunca "Tudo em dia" no primeiro dia', (await page.locator('[data-today-state="clean"]').count()) === 0)
        await shot(page, 'primeiro-dia-1440-claro')
        await ctx.close()
      }
      // Parcial: a ala falhou; o resto aparece, com "Tentar de novo".
      {
        const ctx = await newContext(browser, tk.nicolas, C.pet)
        const page = await ctx.newPage()
        await page.route('**/user/today', async (route) => {
          const res = await route.fetch()
          const body = await res.json()
          body.approvals = null
          body.errors = ['approvals']
          await route.fulfill({ response: res, json: body })
        })
        page.errors = []
        await page.goto(WEB + '/')
        await page.waitForSelector('[data-today-state="partial"]', { timeout: 20000 })
        const banner = await page.locator('[data-today-state="partial"]').innerText()
        check('Parcial: a faixa diz o que não veio', banner.includes('aprovações da ala') && banner.includes('Tentar de novo'), banner.replace(/\n/g, ' | '))
        check('Parcial: o resto aparece', (await hasSection(page, 'overdue')) && (await hasSection(page, 'finance')) && !(await hasSection(page, 'approvals')))
        await shot(page, 'parcial-1440-claro')
        await page.unroute('**/user/today')
        await page.locator('[data-today-state="partial"] button', { hasText: 'Tentar de novo' }).click()
        check('Parcial: "Tentar de novo" traz a ala de volta', !!(await waitFor(async () => (await hasSection(page, 'approvals')) && (await page.locator('[data-today-state="partial"]').count()) === 0)))
        // Nada pendente MAS com fonte falhando: nunca "Tudo em dia".
        await page.route('**/user/today', async (route) => {
          const res = await route.fetch()
          const body = await res.json()
          body.tasks = { items: [], total: 0, ever: true }
          body.conversations = { items: [], total: 0 }
          body.approvals = null
          body.finance = null
          body.meetings = { today: [], tomorrow: [] }
          body.errors = ['finance']
          await route.fulfill({ response: res, json: body })
        })
        await page.reload()
        await page.waitForSelector('[data-today-state="partial"]', { timeout: 20000 })
        check('Parcial vazio: "Nada pendente no que carregou", nunca "Tudo em dia"', (await page.locator('[data-today-state="clean-partial"]').count()) === 1 && (await page.locator('[data-today-state="clean"]').count()) === 0)
        await page.unroute('**/user/today')
        await ctx.close()
      }
      // Erro e carregando.
      {
        const ctx = await newContext(browser, tk.nicolas, C.pet, { width: 375, height: 812 })
        const page = await ctx.newPage()
        await page.route('**/user/today', (route) => route.abort())
        await page.goto(WEB + '/')
        const err = await waitFor(async () => (await page.locator('[data-today-state="error"]').count()) === 1, 25000)
        check('Erro: "Não deu para carregar" com "Tentar de novo"', !!err && (await page.locator('[data-today-state="error"] button', { hasText: 'Tentar de novo' }).count()) === 1)
        await shot(page, 'erro-375-claro')
        await page.unroute('**/user/today')
        await page.locator('[data-today-state="error"] button').click()
        check('Erro: "Tentar de novo" carrega o dia', !!(await waitFor(async () => hasSection(page, 'overdue'), 15000)))
        await page.route('**/user/today', async (route) => {
          await sleep(4000)
          await route.continue().catch(() => {})
        })
        await page.reload({ waitUntil: 'domcontentloaded' })
        // A cópia da aba deixa a segunda visita instantânea: para ver o esqueleto, o primeiro acesso da aba.
        await page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith('today.snapshot.')).forEach((k) => sessionStorage.removeItem(k)))
        await page.reload({ waitUntil: 'domcontentloaded' })
        const loading = await waitFor(async () => (await page.locator('[data-today-state="loading"] .shimmer').count()) > 0, 6000, 50)
        check('Carregando: esqueleto (com a forma da lista) enquanto a API responde', !!loading)
        await shot(page, 'carregando-375-claro')
        await page.unroute('**/user/today')
        // Segunda visita (recarregar a página): a casa aparece na hora, da cópia da aba, com a API lenta.
        await waitFor(async () => hasSection(page, 'overdue'), 15000)
        // A medida é contra a resposta da API (o Vite de desenvolvimento leva 2 a 3 s para carregar a página).
        let responded = false
        await page.route('**/user/today', async (route) => {
          await sleep(3000)
          responded = true
          await route.continue().catch(() => {})
        })
        await page.reload({ waitUntil: 'domcontentloaded' })
        const instant = await waitFor(async () => hasSection(page, 'overdue'), 8000, 50)
        check('Segunda visita: a lista aparece antes de a API responder', !!instant && !responded, `respondeu antes: ${responded}`)
        await page.unroute('**/user/today')
        await ctx.close()
      }
    }

    // ── Prints do Nicolas: claro e escuro, 375, 768 e 1440 ───────────────────
    if (part('prints')) {
      for (const theme of ['light', 'dark']) {
        for (const [width, height] of [[1440, 900], [768, 1024], [375, 812]]) {
          const ctx = await newContext(browser, tk.nicolas, C.pet, { width, height, theme })
          const page = await openHome(ctx)
          if (width === 375) {
            const geo = await page.evaluate(() => {
              const m = document.querySelector('main')
              return { doc: document.documentElement.scrollWidth - window.innerWidth, main: m ? m.scrollWidth - m.clientWidth : 0 }
            })
            check(`Nicolas 375 ${theme}: sem rolagem lateral`, geo.doc <= 0 && geo.main <= 0, JSON.stringify(geo))
            const op = await page.evaluate(() => [...document.querySelectorAll('.today-list .row-actions, .today-list .ti-actions')].every((e) => getComputedStyle(e).opacity === '1'))
            check(`Nicolas 375 ${theme}: todas as ações à vista`, op)
          }
          await shot(page, `nicolas-${width}-${theme === 'light' ? 'claro' : 'escuro'}`)
          check(`Nicolas ${width} ${theme}: sem erro de página`, page.errors.length === 0, page.errors.join(' | '))
          await ctx.close()
        }
      }
    }
  } catch (err) {
    check('roteiro rodou até o fim', false, err.stack?.split('\n').slice(0, 3).join(' / '))
  } finally {
    // KEEP=1 deixa o cenário no banco (para depurar); o próximo `prepare` limpa antes de semear.
    if (!process.env.KEEP) await restore()
    await browser.close()
    await db.end()
    const failed = results.filter((r) => r.startsWith('FALHOU')).length
    console.log(`\n${results.length - failed} OK, ${failed} FALHOU`)
    process.exitCode = failed ? 1 : 0
  }
})()
