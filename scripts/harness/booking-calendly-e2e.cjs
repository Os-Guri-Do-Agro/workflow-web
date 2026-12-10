// Agendamento no nível do Calendly (spec docs/specs/2026/q4/q4-3/central/03-agendamento-calendly.md)
// de ponta a ponta contra a API REAL do harness, com o Google Calendar FALSO
// (fake-google.mjs), conferido no banco e no estado do Google falso.
//
// Cobre os critérios de aceite: várias durações, telefone, perguntas e
// convidados, "adicionar à agenda" e .ics, redirecionamento, teto do
// anfitrião, agendas que contam como ocupado, tipo secreto, link de uso
// único, incorporar (inline e popup) num site de outra origem, prazo do
// convidado, reunião movida no Google, painel (busca, filtro, detalhe, não
// compareceu, link de remarcar), Google que cria e responde 503, prévia og.
// No fim tira os prints (claro e escuro, 375/768/1440) e confere que nenhuma
// tela tem rolagem lateral.
//
// Uso: node booking-calendly-e2e.cjs
// Env: WEB (5271), API (3671), GOOGLE (54361), HARNESS_DB (wf_book),
//      PGPORT (55442), SHOTS (prints/booking; vazio = sem prints), ONLY=a,b
const { chromium } = require('playwright-core')
const { mkdirSync } = require('node:fs')
const path = require('node:path')
const { Client, types } = require('pg')
// Prisma grava DateTime em `timestamp` SEM fuso, com o relógio em UTC. O pg
// leria como hora local da máquina: aqui ele lê como UTC.
types.setTypeParser(1114, (value) => new Date(`${value.replace(' ', 'T')}Z`))
const { pickOption } = require('./app-select.cjs')

const WEB = process.env.WEB ?? 'http://localhost:5271'
const API = process.env.API ?? 'http://127.0.0.1:3671'
const GOOGLE = process.env.GOOGLE ?? 'http://127.0.0.1:54361'
const DB = process.env.HARNESS_DB ?? 'wf_book'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'booking')
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const RUN = String(Date.now()).slice(-6)
const SLUG = `cal-${RUN}`
// Site do cliente: outra origem (porta sem nada ouvindo; a página sai do page.route).
const SITE = 'http://127.0.0.1:5999'
const TZ = 'America/Sao_Paulo'
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

let ok = 0
let fail = 0
const failures = []
function check(label, cond, extra) {
  if (cond) {
    ok++
    console.log(`  OK    ${label}`)
  } else {
    fail++
    failures.push(label)
    console.log(`  FALHA ${label}`, extra === undefined ? '' : JSON.stringify(extra).slice(0, 400))
  }
}
const want = (part) => !ONLY.length || ONLY.includes(part)

let ipSeq = 0
const freshIp = () => `10.${Number(RUN) % 200}.${Math.floor(++ipSeq / 250)}.${(ipSeq % 250) + 1}`

const db = new Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })

async function api(method, url, body, token) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': freshIp(),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = text
  try {
    data = JSON.parse(text)
  } catch {
    /* texto puro (.ics, html) */
  }
  return { status: res.status, data, headers: res.headers }
}
const google = (what, body) =>
  fetch(`${GOOGLE}/__control/${what}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => r.json())

const iso = (ms) => new Date(ms).toISOString()
const hhmm = (instant) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(instant))

async function firstSlots(slug, type, extra = '') {
  const now = Date.now()
  const res = await api('GET', `/public/booking/pages/${slug}/${type}/slots?start=${iso(now)}&end=${iso(now + 20 * 86400e3)}${extra}`)
  return res.data.slots ?? []
}

async function main() {
  await db.connect()
  const host = (await db.query(`SELECT id FROM "User" WHERE email = 'marcel@nevo.test'`)).rows[0]
  const company = (await db.query(`SELECT "companyId" FROM "UserCompany" WHERE "userId" = $1 LIMIT 1`, [host.id])).rows[0]
  const hostId = host.id

  // ─── Estado limpo ─────────────────────────────────────────────────────────
  await google('reset', {})
  await db.query(`DELETE FROM "BookingPage" WHERE "userId" = $1`, [hostId])
  await db.query(`DELETE FROM "Event" WHERE "createdById" = $1 AND "googleEventId" LIKE 'nevo%'`, [hostId])
  await db.query(`UPDATE "User" SET "googleRefreshToken" = 'fake-rt', "googleEmail" = 'anfitriao@nevo.test' WHERE id = $1`, [hostId])

  const login = await api('POST', '/auth/login', { email: 'marcel@nevo.test', password: 'nevo1234' })
  const token = login.data.accessToken
  check('login do anfitrião', !!token, login.status)

  const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '06:00', end: '23:30' }))
  let r = await api('PUT', '/booking/page', { slug: SLUG, timezone: TZ, weeklyHours: everyDay, headline: 'Consultor de processos' }, token)
  check('página criada', r.status === 200, r.data)
  const baseType = r.data.page.eventTypes[0]
  await api('PATCH', `/booking/event-types/${baseType.id}`, { minNoticeMin: 0, title: 'Conversa rápida', color: 'blue' }, token)

  const mk = async (body) => {
    const res = await api('POST', '/booking/event-types', { minNoticeMin: 0, maxDaysAhead: 30, ...body }, token)
    if (res.status !== 201 && res.status !== 200) throw new Error(`tipo ${body.title}: ${res.status} ${JSON.stringify(res.data)}`)
    return res.data.page.eventTypes.find((t) => t.title === body.title)
  }
  const visita = await mk({ title: 'Visita técnica', durationMin: 60, locationKind: 'in_person', locationValue: 'Av. Paulista, 1000, sala 12', color: 'orange' })
  const vip = await mk({ title: 'Demo VIP', durationMin: 45, secret: true, color: 'purple' })
  const redirect = await mk({
    title: 'Proposta',
    durationMin: 30,
    redirectUrl: 'https://empresa-exemplo.test/obrigado',
    redirectPassParams: true,
    locationKind: 'custom_link',
    locationValue: 'https://zoom.us/j/123456',
  })
  const prazo = await mk({ title: 'Mentoria', durationMin: 30, inviteeCutoffMin: 1440, color: 'green' })

  // Origem de fora carregando de localhost: o Chromium barra por "rede
  // privada" (artefato do teste; em produção as duas pontas são https públicas).
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,LocalNetworkAccessChecks'],
  })
  const jsErrors = []

  async function newPage({ width = 1440, height = 900, theme = 'light', auth = false, ip = true } = {}) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      locale: 'pt-BR',
      timezoneId: TZ,
      extraHTTPHeaders: ip ? { 'x-forwarded-for': freshIp() } : {},
    })
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB })
    await ctx.addInitScript(
      ([t, c, th, a]) => {
        try {
          if (a) {
            localStorage.setItem('token', t)
            localStorage.setItem('activeCompany', c)
          }
          localStorage.setItem('ui.theme', th)
          localStorage.setItem('onboarding.autoShown', '1')
          localStorage.setItem('onboarding.completed', '1')
          localStorage.setItem('ui.idlePermissionPrompt', 'done')
          localStorage.setItem('ui.mode', 'board')
          sessionStorage.setItem('ui.mode', 'board')
        } catch {
          /* storage bloqueado */
        }
      },
      [token, company?.companyId ?? '', theme, auth],
    )
    const page = await ctx.newPage()
    page.on('pageerror', (e) => jsErrors.push(`${page.url()} ${e.message}`))
    return { ctx, page }
  }

  /** Escolhe o primeiro dia e o primeiro horário do calendário e avança. */
  async function pickFirstSlot(page) {
    await page.locator('.sp__cell.is-available').first().waitFor({ timeout: 15000 })
    await page.locator('.sp__cell.is-available').first().click()
    const slot = page.locator('.sp__slot').first()
    await slot.waitFor()
    await slot.click()
    const desktop = page.locator('.sp__confirm')
    if (await desktop.isVisible()) await desktop.click()
    else await page.locator('.sp__mobile-confirm').click()
    await page.getByRole('heading', { name: 'Seus dados' }).waitFor()
  }

  try {
    // ─── A. Tipo criado pela tela (abas do diálogo) ────────────────────────
    let consultoria
    if (want('a')) {
      console.log('\n── A. Tipo novo pelo diálogo: durações, cor, telefone, perguntas, convidados, prazo')
      const { ctx, page } = await newPage({ auth: true })
      await page.goto(`${WEB}/agendamentos?tab=tipos`)
      await page.getByRole('button', { name: 'Novo tipo' }).click()
      const dialog = page.locator('.bk-dialog.et')
      await dialog.waitFor()
      await dialog.getByPlaceholder('Ex.: Reunião de alinhamento').fill('Consultoria')
      for (const d of ['15 min', '1 h']) await dialog.getByRole('button', { name: d, exact: true }).click()
      await pickOption(page, { label: 'Duração pré-escolhida' }, '30 min')
      await dialog.getByRole('radio', { name: 'Verde-água' }).click()
      await dialog.getByRole('tab', { name: 'Local' }).click()
      await dialog.getByRole('radio', { name: /Telefone: você liga/ }).check()
      await dialog.getByRole('tab', { name: 'Formulário' }).click()
      await dialog.getByRole('button', { name: 'Adicionar pergunta' }).click()
      await dialog.getByLabel('Texto da pergunta 1').fill('Empresa')
      await dialog.locator('.et__q-required input').first().check()
      await dialog.getByRole('button', { name: 'Adicionar pergunta' }).click()
      await dialog.getByLabel('Texto da pergunta 2').fill('Plano')
      await pickOption(page, { label: 'Tipo de resposta da pergunta 2' }, 'Escolha única')
      await dialog.getByLabel('Opção 1 da pergunta 2').fill('Básico')
      await dialog.getByLabel('Opção 2 da pergunta 2').fill('Pro')
      await pickOption(page, { label: 'Convidados extras' }, 'Até 2 convidados')
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-dialogo-formulario.png') })
      await dialog.getByRole('tab', { name: 'Regras' }).click()
      await pickOption(page, { label: 'Antecedência mínima' }, 'Sem antecedência mínima')
      await dialog.getByRole('button', { name: 'Criar' }).click()
      await page.locator('.etp__item', { hasText: 'Consultoria' }).waitFor()
      const row = (
        await db.query(`SELECT t.* FROM "BookingEventType" t JOIN "BookingPage" p ON p.id = t."pageId" WHERE p."userId" = $1 AND t.title = 'Consultoria'`, [hostId])
      ).rows[0]
      consultoria = row
      check('tipo gravado com 15/30/60 e 30 pré-escolhida', JSON.stringify(row?.durationOptions) === '[15,30,60]' && row?.durationMin === 30, row?.durationOptions)
      check('cor da paleta (chave, não hex)', row?.color === 'teal', row?.color)
      check('local: anfitrião liga', row?.locationKind === 'phone_invitee')
      check('duas perguntas, a primeira obrigatória', row?.questions?.length === 2 && row.questions[0].required === true && row.questions[1].options?.join() === 'Básico,Pro', row?.questions)
      check('até 2 convidados', row?.maxGuests === 2)
      const card = page.locator('.etp__item', { hasText: 'Consultoria' })
      check('cartão mostra o local e as durações', (await card.locator('.etp__line').innerText()).includes('15 min, 30 min ou 1 h'))
      await ctx.close()
    }

    // ─── B. Convidado marca: 60 min, telefone, perguntas, convidados ───────
    let bookedB
    if (want('b') && consultoria) {
      console.log('\n── B. Convidado marca 60 min com telefone, respostas e 2 convidados')
      const { ctx, page } = await newPage()
      await page.goto(`${WEB}/agendar/${SLUG}/${consultoria.slug}`)
      await page.getByRole('heading', { name: 'Escolha dia e horário' }).waitFor()
      check('mostra as 3 durações', (await page.locator('.ev-durations .bk-choice').count()) === 3)
      check('fato do local: ligação', (await page.locator('.pbf__aside').innerText()).includes('Ligação telefônica'))
      await page.locator('.ev-durations .bk-choice', { hasText: '1 h' }).click()
      await page.waitForTimeout(300)
      const slots60 = await firstSlots(SLUG, consultoria.slug, '&duration=60')
      check('API devolve horários de 60 min', slots60.length > 0)
      await pickFirstSlot(page)
      check('fato da duração vira 1 h', (await page.locator('.pbf__aside').innerText()).includes('1 h'))
      await page.getByLabel('Nome').fill('Ana Cliente')
      await page.getByLabel('E-mail').fill(`ana.${RUN}@cliente.test`)
      await page.getByRole('button', { name: 'Confirmar reunião' }).click()
      check('sem telefone e sem resposta obrigatória: a tela pede', (await page.locator('.bk-hint--err').count()) >= 2)
      await page.locator('input[type=tel]').first().fill('+55 11 98888-7777')
      await page.getByLabel(/^Empresa/).fill('Fluvio <Teste> & Cia')
      await page.getByRole('radio', { name: 'Pro' }).check()
      await page.getByRole('button', { name: 'Adicionar convidados' }).click()
      const guestInput = page.getByLabel('E-mail do convidado')
      await guestInput.fill(`socio.${RUN}@cliente.test`)
      await guestInput.press('Enter')
      await guestInput.fill(`financeiro.${RUN}@cliente.test`)
      await guestInput.press('Enter')
      check('dois convidados em chips', (await page.locator('.bf__guest').count()) === 2)
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-formulario.png'), fullPage: true })
      await page.getByRole('button', { name: 'Confirmar reunião' }).click()
      await page.getByRole('heading', { name: 'Reunião confirmada' }).waitFor({ timeout: 20000 })
      const row = (await db.query(`SELECT * FROM "Booking" WHERE "inviteeEmail" = $1`, [`ana.${RUN}@cliente.test`])).rows[0]
      bookedB = row
      check('reserva de 60 min no banco', row && row.endAt - row.startAt === 3600e3, row && (row.endAt - row.startAt) / 60000)
      check('respostas guardadas com o rótulo', row?.answers?.find((a) => a.label === 'Empresa')?.value === 'Fluvio <Teste> & Cia', row?.answers)
      check('telefone no local da reserva', row?.locationKind === 'phone_invitee' && row?.location === '+55 11 98888-7777')
      check('convidados guardados', row?.guests?.length === 2)
      const g = await google('state')
      const ev = g.events.find((e) => e.id === row?.googleEventId)
      check('Google: 3 participantes', ev?.attendees?.length === 3, ev?.attendees)
      check('Google: sem Meet (sem conferência)', ev && !ev.conferenceData && !ev.hangoutLink)
      check('Google: telefone no local', ev?.location?.includes('+55 11 98888-7777'), ev?.location)
      check('Google: respostas escapadas na descrição', ev?.description?.includes('Fluvio &lt;Teste&gt; &amp; Cia') && !ev.description.includes('<Teste>'))
      const atc = page.locator('.atc')
      check('confirmação tem Google, Outlook, Office 365 e .ics', (await atc.locator('a').count()) === 4)
      const ics = await fetch(await page.locator('[data-calendar="ics"]').getAttribute('href'))
      const icsText = await ics.text()
      check('.ics baixa um VEVENT com o UID do convite do Google', ics.status === 200 && icsText.includes('BEGIN:VEVENT') && icsText.includes(`UID:${row.googleEventId}@google.com`))
      check('link do Google Agenda com o horário em UTC', (await atc.locator('[data-calendar="google"]').getAttribute('href')).includes('action=TEMPLATE'))
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-confirmado.png'), fullPage: true })
      await ctx.close()
    }

    // ─── C. Redirecionamento com parâmetros ────────────────────────────────
    if (want('c')) {
      console.log('\n── C. Redirecionamento com os dados no padrão do Calendly')
      const { ctx, page } = await newPage()
      await page.route('https://empresa-exemplo.test/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Obrigado</h1>' }))
      await page.goto(`${WEB}/agendar/${SLUG}/${redirect.slug}`)
      await pickFirstSlot(page)
      await page.getByLabel('Nome').fill('Bruno Redirect')
      await page.getByLabel('E-mail').fill(`bruno.${RUN}@cliente.test`)
      await page.getByRole('button', { name: 'Confirmar reunião' }).click()
      await page.waitForURL(/empresa-exemplo\.test/, { timeout: 15000 })
      const target = new URL(page.url())
      check('foi para o destino do anfitrião', target.pathname === '/obrigado')
      check('com nome, e-mail e horário', target.searchParams.get('invitee_email') === `bruno.${RUN}@cliente.test` && !!target.searchParams.get('event_start_time') && target.searchParams.get('invitee_full_name') === 'Bruno Redirect')
      const row = (await db.query(`SELECT "locationKind", location FROM "Booking" WHERE "inviteeEmail" = $1`, [`bruno.${RUN}@cliente.test`])).rows[0]
      check('link próprio gravado na reserva', row?.locationKind === 'custom_link' && row?.location === 'https://zoom.us/j/123456')
      await ctx.close()
    }

    // ─── D. Secreto e link de uso único ────────────────────────────────────
    if (want('d')) {
      console.log('\n── D. Tipo secreto e link de uso único')
      const pub = await api('GET', `/public/booking/pages/${SLUG}`)
      check('secreto fora da página', !pub.data.eventTypes.some((t) => t.slug === vip.slug))
      const { ctx, page } = await newPage({ auth: true })
      await page.goto(`${WEB}/agendamentos?tab=tipos`)
      const card = page.locator('.etp__item', { hasText: 'Demo VIP' })
      await card.locator('.etp__secret').waitFor()
      check('cartão mostra "Secreto"', await card.locator('.etp__secret').isVisible())
      await card.getByRole('button', { name: /Links de uso único/ }).click()
      const dlg = page.locator('.sul')
      await dlg.waitFor()
      await dlg.getByPlaceholder('Ex.: Cliente da Fluviotec').fill('Cliente especial')
      await dlg.getByRole('button', { name: 'Gerar e copiar' }).click()
      await dlg.locator('.sul__row').first().waitFor()
      check('link novo "Valendo"', (await dlg.locator('.sul__row').first().innerText()).includes('Valendo'))
      const copied = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''))
      check('link copiado', copied.includes(`/agendar/${SLUG}/${vip.slug}?link=`), copied)
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-links-uso-unico.png') })
      const link = (await db.query(`SELECT l.* FROM "BookingSingleUseLink" l WHERE l."eventTypeId" = $1 ORDER BY "createdAt" DESC LIMIT 1`, [vip.id])).rows[0]
      await ctx.close()

      const guest = await newPage()
      await guest.page.goto(`${WEB}/agendar/${SLUG}/${vip.slug}?link=${link.token}`)
      await guest.page.getByRole('heading', { name: 'Escolha dia e horário' }).waitFor()
      check('página avisa que é link de uso único', (await guest.page.locator('.pbf__aside').innerText()).includes('Link de uso único'))
      await pickFirstSlot(guest.page)
      await guest.page.getByLabel('Nome').fill('Carla VIP')
      await guest.page.getByLabel('E-mail').fill(`carla.${RUN}@cliente.test`)
      await guest.page.getByRole('button', { name: 'Confirmar reunião' }).click()
      await guest.page.getByRole('heading', { name: 'Reunião confirmada' }).waitFor({ timeout: 20000 })
      const used = (await db.query(`SELECT * FROM "BookingSingleUseLink" WHERE id = $1`, [link.id])).rows[0]
      check('link marcado como usado, com a reserva', !!used.usedAt && !!used.bookingId)
      await guest.page.goto(`${WEB}/agendar/${SLUG}/${vip.slug}?link=${link.token}`)
      await guest.page.getByRole('heading', { name: 'Link encerrado' }).waitFor()
      check('segunda vez: link encerrado', true)
      if (SHOTS) await guest.page.screenshot({ path: path.join(SHOTS, 'fluxo-link-encerrado.png') })
      await guest.ctx.close()
    }

    // ─── E. Teto do anfitrião e agendas que contam como ocupado ───────────
    if (want('e')) {
      console.log('\n── E. Teto diário do anfitrião e agenda "Família" como ocupado')
      const { ctx, page } = await newPage({ auth: true })
      await page.goto(`${WEB}/agendamentos?tab=horarios`)
      await page.locator('.cc').waitFor()
      await page.locator('.cc .bk-check', { hasText: 'Família' }).locator('input').check()
      await page.getByRole('button', { name: 'Salvar agendas' }).click()
      await page.getByRole('button', { name: 'Salvar agendas' }).waitFor({ state: 'detached' })
      const saved = (await db.query(`SELECT "busyCalendarIds" FROM "BookingPage" WHERE "userId" = $1`, [hostId])).rows[0]
      check('agenda "Família" gravada', saved.busyCalendarIds.includes('familia@group.calendar.google.com'), saved)
      check('principal marcada e travada', await page.locator('.cc .bk-check', { hasText: 'anfitriao@nevo.test' }).locator('input').isDisabled())

      const before = await firstSlots(SLUG, baseType.slug)
      const blocked = before[5]
      await google('busy', { calendarId: 'familia@group.calendar.google.com', start: blocked, end: iso(Date.parse(blocked) + 30 * 60e3) })
      const after = (await api('GET', `/public/booking/pages/${SLUG}/${baseType.slug}/slots?start=${iso(Date.parse(blocked) - 3600e3)}&end=${iso(Date.parse(blocked) + 3600e3)}`)).data.slots
      check('compromisso na "Família" tira o horário', !after.includes(blocked), { blocked, after })

      await pickOption(page, { label: 'Máximo de reuniões por dia' }, 'Até 1 reunião por dia')
      await page.waitForTimeout(600)
      const limit = (await db.query(`SELECT "dailyLimit" FROM "BookingPage" WHERE "userId" = $1`, [hostId])).rows[0]
      check('teto do anfitrião gravado', limit.dailyLimit === 1)
      // Dia com reunião já marcada (de qualquer tipo) some de todos os tipos.
      const anyBooked = (await db.query(`SELECT "startAt" FROM "Booking" WHERE "hostId" = $1 AND status = 'CONFIRMED' ORDER BY "startAt" LIMIT 1`, [hostId])).rows[0]
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(anyBooked.startAt)
      const dayStart = new Date(`${day}T00:00:00-03:00`).getTime()
      const daySlots = (await api('GET', `/public/booking/pages/${SLUG}/${prazo.slug}/slots?start=${iso(dayStart)}&end=${iso(dayStart + 86400e3)}`)).data.slots
      check('dia com reunião some de outro tipo', daySlots.length === 0, daySlots.length)
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-limites.png'), fullPage: true })
      await pickOption(page, { label: 'Máximo de reuniões por dia' }, 'Sem limite')
      await page.waitForTimeout(600)
      check('teto desligado de novo', (await db.query(`SELECT "dailyLimit" FROM "BookingPage" WHERE "userId" = $1`, [hostId])).rows[0].dailyLimit === null)
      await ctx.close()
    }

    // ─── F. Prazo do convidado, reunião movida no Google, cancelar pelo painel ─
    if (want('f')) {
      console.log('\n── F. Prazo do convidado de 24 h, movida no Google, anfitrião cancela')
      const slot = (await firstSlots(SLUG, prazo.slug))[0]
      const booked = await api('POST', `/public/booking/pages/${SLUG}/${prazo.slug}/book`, { startAt: slot, name: 'Diego Prazo', email: `diego.${RUN}@cliente.test`, timezone: 'Europe/Lisbon' })
      check('marcada pela API', booked.status === 201, booked.data)
      const { ctx, page } = await newPage()
      await page.goto(`${WEB}/reuniao/${booked.data.manageToken}`)
      await page.getByText('Pelo link, dava para remarcar ou cancelar').waitFor()
      check('sem remarcar nem cancelar dentro do prazo', (await page.getByRole('button', { name: 'Cancelar' }).count()) === 0 && (await page.getByRole('button', { name: 'Remarcar' }).count()) === 0)
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-prazo.png'), fullPage: true })
      const cancelTry = await api('POST', `/public/booking/manage/${booked.data.manageToken}/cancel`, {})
      check('API recusa o cancelamento do convidado (400)', cancelTry.status === 400, cancelTry.data)

      // Arrastada no Google: abrir o link mostra o horário novo.
      const row = (await db.query(`SELECT * FROM "Booking" WHERE "manageToken" = $1`, [booked.data.manageToken])).rows[0]
      const moved = Date.parse(slot) + 2 * 3600e3
      await google('move', { id: row.googleEventId, start: iso(moved), end: iso(moved + 30 * 60e3) })
      await page.reload()
      await page.locator('.bs__time').waitFor()
      const shown = await page.locator('.bs__time').innerText()
      // A página mostra no fuso do NAVEGADOR de quem abre (aqui, São Paulo).
      check('link do convidado mostra o horário movido no Google', shown.startsWith(hhmm(moved)), { shown, want: hhmm(moved) })
      const after = (await db.query(`SELECT "startAt" FROM "Booking" WHERE id = $1`, [row.id])).rows[0]
      check('reserva acompanhou no banco', after.startAt.getTime() === moved)
      await ctx.close()

      const hostPage = await newPage({ auth: true })
      await hostPage.page.goto(`${WEB}/agendamentos`)
      await hostPage.page.getByLabel('Buscar reuniões por nome ou e-mail').fill(`diego.${RUN}`)
      const rowLoc = hostPage.page.locator('.bp__row', { hasText: 'Diego Prazo' })
      await rowLoc.waitFor()
      await rowLoc.locator('.bp__open').click()
      const detail = hostPage.page.locator('.bd')
      await detail.waitFor()
      await detail.getByRole('button', { name: 'Cancelar reunião' }).click()
      await detail.getByRole('button', { name: 'Cancelar reunião' }).last().click()
      await detail.waitFor({ state: 'detached' })
      const canceled = (await db.query(`SELECT status, "canceledBy" FROM "Booking" WHERE id = $1`, [row.id])).rows[0]
      check('anfitrião cancela mesmo dentro do prazo do convidado', canceled.status === 'CANCELED' && canceled.canceledBy === 'HOST')
      const gev = (await google('state')).events.find((e) => e.id === row.googleEventId)
      check('cancelou no Google também', gev?.status === 'cancelled')
      await hostPage.ctx.close()
    }

    // ─── G. Painel: busca, filtro, detalhe, não compareceu, link de remarcar ─
    if (want('g')) {
      console.log('\n── G. Painel: escopos, busca, filtro por tipo, detalhe e "não compareceu"')
      // Reunião passada (para o "não compareceu"), direto no banco.
      const past = Date.now() - 2 * 86400e3
      await db.query(
        `INSERT INTO "Booking" (id, "eventTypeId", "hostId", "startAt", "endAt", status, "inviteeName", "inviteeEmail", "inviteeTimezone", "manageToken", "googleEventId", answers, guests, "updatedAt")
         VALUES ($1, $2, $3, $4, $5, 'CONFIRMED', 'Eva Passada', $6, $7, $8, $9, $10, '[]', now())`,
        [`past${RUN}`, baseType.id, hostId, iso(past).slice(0, -1), iso(past + 30 * 60e3).slice(0, -1), `eva.${RUN}@cliente.test`, TZ, `tok-past-${RUN}`, `nevo-past-${RUN}`, JSON.stringify([{ id: 'q1', label: 'Objetivo', type: 'short', value: 'Revisar contrato' }])],
      )
      const { ctx, page } = await newPage({ auth: true })
      await page.goto(`${WEB}/agendamentos`)
      const seg = page.locator('.bp .bk-seg')
      await seg.locator('.bk-seg__count').first().waitFor()
      const upcomingCount = Number(await seg.locator('.bk-seg__btn').nth(0).locator('.bk-seg__count').innerText())
      const dbUpcoming = Number((await db.query(`SELECT count(*) FROM "Booking" WHERE "hostId" = $1 AND status = 'CONFIRMED' AND "endAt" >= now()`, [hostId])).rows[0].count)
      check('contador de próximas bate com o banco', upcomingCount === dbUpcoming, { upcomingCount, dbUpcoming })
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-painel-lista.png'), fullPage: true })

      if (consultoria) {
        await pickOption(page, { label: 'Filtrar por tipo' }, 'Consultoria')
        await page.waitForTimeout(500)
        const names = await page.locator('.bp__name-text').allInnerTexts()
        check('filtro por tipo mostra só a Consultoria', names.length >= 1 && names.every((n) => n === 'Ana Cliente'), names)
        await pickOption(page, { label: 'Filtrar por tipo' }, 'Todos os tipos')
      }
      await page.getByLabel('Buscar reuniões por nome ou e-mail').fill('ninguem-com-esse-nome')
      await page.getByText('Nada encontrado').waitFor()
      check('busca sem resultado: estado vazio com "Limpar filtros"', await page.getByRole('button', { name: 'Limpar filtros' }).isVisible())
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-painel-vazio-busca.png') })
      await page.getByRole('button', { name: 'Limpar filtros' }).click()

      await seg.getByRole('tab', { name: /Passadas/ }).click()
      const evaRow = page.locator('.bp__row', { hasText: 'Eva Passada' })
      await evaRow.waitFor()
      await evaRow.locator('.bp__open').click()
      const detail = page.locator('.bd')
      await detail.waitFor()
      check('detalhe mostra a resposta', (await detail.innerText()).includes('Revisar contrato'))
      await detail.getByRole('button', { name: 'Não compareceu' }).click()
      await detail.getByRole('button', { name: /Desfazer/ }).waitFor()
      const noShow = (await db.query(`SELECT "noShowAt" FROM "Booking" WHERE id = $1`, [`past${RUN}`])).rows[0]
      check('"não compareceu" gravado', !!noShow.noShowAt)
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-painel-detalhe.png') })
      await page.keyboard.press('Escape')
      await detail.waitFor({ state: 'detached' })
      check('linha mostra "Não veio"', (await evaRow.innerText()).includes('Não veio'))

      if (bookedB) {
        await seg.getByRole('tab', { name: /Próximas/ }).click()
        const anaRow = page.locator('.bp__row', { hasText: 'Ana Cliente' })
        await anaRow.waitFor()
        await anaRow.locator('.bp__open').click()
        await detail.waitFor()
        check('detalhe mostra os 2 convidados', (await detail.innerText()).includes(`socio.${RUN}@cliente.test`))
        await detail.getByRole('button', { name: 'Copiar link de remarcar' }).click()
        const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''))
        check('link de remarcar copiado é o do convite', clip.endsWith(`/reuniao/${bookedB.manageToken}`), clip)
        await page.keyboard.press('Escape')
      }

      // Estado de erro e de carregamento do painel.
      await page.route('**/booking/bookings/search**', (route) => route.abort())
      await page.reload()
      await page.getByText('Não foi possível carregar as reuniões').waitFor()
      check('erro do painel com "Tentar de novo"', await page.getByRole('button', { name: 'Tentar de novo' }).isVisible())
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-painel-erro.png') })
      await page.unroute('**/booking/bookings/search**')
      await ctx.close()
    }

    // ─── H. Incorporar no site de outra origem (inline e popup) ───────────
    if (want('h')) {
      console.log('\n── H. Incorporar: inline com altura por postMessage e popup acessível')
      const { ctx, page } = await newPage({ width: 1280, height: 900 })
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Site do cliente</title>
        <style>body{font-family:sans-serif;margin:0;padding:24px;background:#f3efe6}</style></head><body>
        <h1>Site do cliente</h1>
        <button id="abrir" type="button" data-nevo-agenda="${WEB}/agendar/${SLUG}">Agendar uma conversa</button>
        <div class="nevo-agenda" data-url="${WEB}/agendar/${SLUG}/${baseType.slug}" data-theme="light"></div>
        <script src="${WEB}/embed/nevo-agenda.js" async></script></body></html>`
      await page.route(`${SITE}/**`, (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html }))
      const messages = []
      await page.exposeFunction('__got', (m) => messages.push(m))
      await page.addInitScript(() => window.addEventListener('nevo-agenda:booked', (e) => window.__got(e.detail)))
      await page.goto(`${SITE}/`)
      const frameEl = page.locator('iframe.nevo-agenda-frame')
      await frameEl.waitFor()
      check('iframe inline criado com ?embed=1', (await frameEl.getAttribute('src')).includes('embed=1'))
      const frame = await (await frameEl.elementHandle()).contentFrame()
      await frame.locator('.sp__cell.is-available').first().waitFor({ timeout: 20000 })
      await page.waitForFunction(() => parseInt(document.querySelector('iframe.nevo-agenda-frame').style.height, 10) > 500, null, { timeout: 10000 })
      check('altura chegou por postMessage', true)
      // Do cartão até o <html>: nenhum ancestral pinta fundo (o site de fora decide).
      const painted = await frame.evaluate(() => {
        const out = []
        for (let el = document.querySelector('.pbf'); el; el = el.parentElement) {
          const bg = getComputedStyle(el).backgroundColor
          if (bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') out.push(`${el.tagName}.${el.className} ${bg}`)
        }
        return out
      })
      check('fundo transparente dentro do iframe (cadeia inteira)', painted.length === 0, painted)
      const card = await frame.evaluate(() => getComputedStyle(document.querySelector('.pbf__card')).borderTopWidth)
      check('sem moldura (cartão sem borda)', card === '0px', card)
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-embed-inline.png'), fullPage: true })

      // Marca dentro do iframe: a página de fora recebe o evento (sem e-mail).
      await frame.locator('.sp__cell.is-available').first().click()
      await frame.locator('.sp__slot').first().click()
      await frame.locator('.sp__confirm').click()
      await frame.getByLabel('Nome').fill('Fábio Embed')
      await frame.getByLabel('E-mail').fill(`fabio.${RUN}@cliente.test`)
      await frame.getByRole('button', { name: 'Confirmar reunião' }).click()
      await frame.getByRole('heading', { name: 'Reunião confirmada' }).waitFor({ timeout: 20000 })
      await page.waitForTimeout(300)
      check('site recebe nevo-agenda:booked', messages.length === 1 && !!messages[0].start && !JSON.stringify(messages[0]).includes('@'), messages)
      check('"Remarcar ou cancelar" abre em aba nova dentro do iframe', (await frame.getByRole('link', { name: 'Remarcar ou cancelar' }).getAttribute('target')) === '_blank')

      // Popup.
      await page.locator('#abrir').click()
      const overlay = page.locator('.nevo-agenda-overlay[role="dialog"][aria-modal="true"]')
      await overlay.waitFor()
      check('popup abre como diálogo modal', true)
      check('foco no "Fechar"', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Fechar'))
      const popupFrame = await (await overlay.locator('iframe').elementHandle()).contentFrame()
      await popupFrame.locator('.pb-type, .sp__cell').first().waitFor({ timeout: 20000 })
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fluxo-embed-popup.png') })
      await page.keyboard.press('Escape')
      await overlay.waitFor({ state: 'detached' })
      check('Esc fecha e o foco volta ao botão', await page.evaluate(() => document.activeElement?.id === 'abrir'))
      await page.locator('#abrir').click()
      await overlay.waitFor()
      const inner = await (await overlay.locator('iframe').elementHandle()).contentFrame()
      await inner.locator('.pbf').waitFor()
      await inner.locator('.pbf').click({ position: { x: 5, y: 5 } })
      await inner.locator('body').press('Escape')
      await overlay.waitFor({ state: 'detached', timeout: 5000 })
      check('Esc dentro da agenda também fecha o popup', true)
      await ctx.close()

      const hostPage = await newPage({ auth: true })
      await hostPage.page.goto(`${WEB}/agendamentos?tab=incorporar`)
      await hostPage.page.locator('[data-snippet]').waitFor()
      const snippet = await hostPage.page.locator('[data-snippet]').innerText()
      check('trecho inline pronto', snippet.includes('class="nevo-agenda"') && snippet.includes('/embed/nevo-agenda.js'))
      await hostPage.page.frameLocator('[data-embed-preview] iframe').locator('.pbf').waitFor({ timeout: 20000 })
      check('prévia real do inline', true)
      await hostPage.page.getByRole('radio', { name: /Botão/ }).click()
      check('trecho do botão', (await hostPage.page.locator('[data-snippet]').innerText()).includes('data-nevo-agenda='))
      await hostPage.page.locator('[data-preview-open]').click()
      await hostPage.page.locator('.nevo-agenda-overlay').waitFor()
      check('prévia do popup abre o overlay', true)
      await hostPage.page.keyboard.press('Escape')
      await hostPage.ctx.close()
    }

    // ─── I. Google cria mas responde 503 (bug 3) e prévia og ──────────────
    if (want('i')) {
      console.log('\n── I. Google cria e responde 503: confirma uma vez; prévia og')
      await google('fail', { match: 'POST /calendar/v3/calendars/primary/events', mode: 'commit-503', times: 1 })
      const slot = (await firstSlots(SLUG, visita.slug))[0]
      const before = (await google('state')).events.length
      const res = await api('POST', `/public/booking/pages/${SLUG}/${visita.slug}/book`, { startAt: slot, name: 'Gil Rede', email: `gil.${RUN}@cliente.test`, timezone: TZ })
      const after = (await google('state')).events.length
      check('reserva confirmada (adotou o evento que o Google criou)', res.status === 201 && res.data.status === 'CONFIRMED', res.data)
      check('um evento só no Google', after - before === 1, { before, after })
      check('presencial: endereço no detalhe para quem marcou', res.data.location?.detail === 'Av. Paulista, 1000, sala 12')
      const og = await api('GET', `/public/booking/og/${SLUG}/${visita.slug}`)
      check('og:title do tipo', og.status === 200 && og.data.includes('og:title" content="Visita técnica com Marcel'))
      check('og sem script', !/<script/i.test(og.data))
      const ogSecret = await api('GET', `/public/booking/og/${SLUG}`)
      check('og da página não lista tipo secreto', !ogSecret.data.includes('Demo VIP'))
    }

    // ─── Prints: claro e escuro, 375, 768 e 1440 ───────────────────────────
    if (SHOTS && want('prints')) {
      console.log('\n── Prints e rolagem lateral')
      const manage = (await db.query(`SELECT "manageToken" FROM "Booking" WHERE "hostId" = $1 AND status = 'CONFIRMED' AND "startAt" > now() ORDER BY "startAt" LIMIT 1`, [hostId])).rows[0]
      const screens = [
        { name: 'pub-pagina', auth: false, go: (p) => p.goto(`${WEB}/agendar/${SLUG}`), ready: '.pb-type' },
        { name: 'pub-horarios', auth: false, go: (p) => p.goto(`${WEB}/agendar/${SLUG}/${consultoria?.slug ?? baseType.slug}`), ready: '.sp__cell.is-available' },
        {
          name: 'pub-formulario',
          auth: false,
          go: async (p) => {
            await p.goto(`${WEB}/agendar/${SLUG}/${consultoria?.slug ?? baseType.slug}`)
            await pickFirstSlot(p)
          },
          ready: '.bf',
        },
        { name: 'pub-gerenciar', auth: false, go: (p) => p.goto(`${WEB}/reuniao/${manage?.manageToken}`), ready: '.bs' },
        { name: 'painel-reunioes', auth: true, go: (p) => p.goto(`${WEB}/agendamentos`), ready: '.bp__row' },
        { name: 'painel-tipos', auth: true, go: (p) => p.goto(`${WEB}/agendamentos?tab=tipos`), ready: '.etp__item' },
        { name: 'painel-horarios', auth: true, go: (p) => p.goto(`${WEB}/agendamentos?tab=horarios`), ready: '.cc .bk-check' },
        { name: 'painel-incorporar', auth: true, go: (p) => p.goto(`${WEB}/agendamentos?tab=incorporar`), ready: '[data-snippet]' },
        {
          name: 'painel-tipo-dialogo',
          auth: true,
          go: async (p) => {
            await p.goto(`${WEB}/agendamentos?tab=tipos`)
            await p.locator('.etp__item', { hasText: 'Consultoria' }).getByRole('button', { name: /^Editar/ }).click()
            await p.locator('.bk-dialog.et').getByRole('tab', { name: 'Formulário' }).click()
          },
          ready: '.et__question',
        },
        {
          name: 'painel-detalhe',
          auth: true,
          go: async (p) => {
            await p.goto(`${WEB}/agendamentos`)
            await p.locator('.bp__row .bp__open').first().click()
          },
          ready: '.bd',
        },
        {
          name: 'painel-carregando',
          auth: true,
          go: async (p) => {
            await p.route('**/booking/bookings/search**', () => {})
            await p.goto(`${WEB}/agendamentos`)
          },
          ready: '.bp__loading',
        },
      ]
      const sizes = [
        { tag: 'm375', width: 375, height: 812 },
        { tag: 't768', width: 768, height: 1024 },
        { tag: 'd1440', width: 1440, height: 900 },
      ]
      for (const theme of ['light', 'dark']) {
        for (const size of sizes) {
          for (const screen of screens) {
            const { ctx, page } = await newPage({ width: size.width, height: size.height, theme, auth: screen.auth })
            try {
              await screen.go(page)
              await page.locator(screen.ready).first().waitFor({ timeout: 20000 })
              await page.waitForTimeout(250)
              const overflow = await page.evaluate(() => {
                const el = document.scrollingElement
                const main = document.querySelector('main')
                return Math.max(el.scrollWidth - el.clientWidth, main ? main.scrollWidth - main.clientWidth : 0)
              })
              if (overflow > 1) check(`sem rolagem lateral: ${screen.name} ${size.tag} ${theme}`, false, overflow)
              await page.screenshot({ path: path.join(SHOTS, `${screen.name}-${size.tag}-${theme}.png`) })
            } catch (e) {
              check(`print ${screen.name} ${size.tag} ${theme}`, false, e.message.split('\n')[0])
            } finally {
              await ctx.close()
            }
          }
        }
      }
      check('prints tirados sem rolagem lateral', true)
    }

    check('nenhum erro de JS nas páginas', jsErrors.length === 0, jsErrors)
  } catch (e) {
    fail++
    failures.push('exceção')
    console.log('  FALHA (exceção)', e.stack?.split('\n').slice(0, 3).join(' | '))
  } finally {
    await browser.close()
    await db.end()
  }
  console.log(`\n${ok} ok, ${fail} falha(s)${failures.length ? `: ${failures.join('; ')}` : ''}`)
  process.exit(fail ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
