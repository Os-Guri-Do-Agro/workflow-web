// Reunião com o time e kit de divulgação (spec
// docs/specs/2026/q4/q4-3/central/06-reuniao-com-o-time.md) de ponta a ponta
// contra a API REAL do harness, com o Google Calendar FALSO de várias pessoas
// (fake-google.mjs, POST /__control/users), conferido no banco e no estado do
// Google falso.
//
// Cobre: interseção em fusos diferentes (São Paulo e Lisboa), Google de cada
// um, reunião do Nevo de quem não tem Google (sem vazar o título), "falta só
// 1" (expedientes que não se encontram), marcar pela tela (id fixo, Meet,
// convites, espelhos, sino), a visão de quem foi convidado, a página pública
// contando a reunião do time (T12), 409 de quem ficou ocupado, Google que cria
// e responde 503 (uma reunião só), cancelar, e o kit (lembrete, QR em PNG,
// assinatura no clipboard, WhatsApp, links por tipo). No fim, prints claro e
// escuro em 375, 768 e 1440 e a checagem de rolagem lateral.
//
// Uso: node reuniao-time-e2e.cjs
// Env: WEB (5331), API (3651), GOOGLE (54371), HARNESS_DB (wf_time),
//      PGPORT (55442), SHOTS (prints/reuniao-time; vazio = sem prints), ONLY=a,b
// Entre rodadas, espere 1 minuto (cache de 45 s do free/busy na API e o
// limite de 10 logins por minuto).
const { chromium } = require('playwright-core')
const { mkdirSync, readFileSync } = require('node:fs')
const path = require('node:path')
const { Client, types } = require('pg')
types.setTypeParser(1114, (value) => new Date(`${value.replace(' ', 'T')}Z`))

const WEB = process.env.WEB ?? 'http://localhost:5331'
const API = process.env.API ?? 'http://127.0.0.1:3651'
const GOOGLE = process.env.GOOGLE ?? 'http://127.0.0.1:54371'
const DB = process.env.HARNESS_DB ?? 'wf_time'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'reuniao-time')
const ONLY = (process.env.ONLY ?? '').split(',').filter(Boolean)
const RUN = String(Date.now()).slice(-6)
const SP = 'America/Sao_Paulo'
const LISBOA = 'Europe/Lisbon'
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
    console.log(`  FALHA ${label}`, extra === undefined ? '' : JSON.stringify(extra).slice(0, 500))
  }
}
const want = (part) => !ONLY.length || ONLY.includes(part)

const db = new Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })

async function api(method, url, body, token, headers = {}) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = text
  try {
    data = JSON.parse(text)
  } catch {
    /* texto puro */
  }
  return { status: res.status, data }
}
const google = (what, body) =>
  fetch(`${GOOGLE}/__control/${what}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((r) => r.json())

/**
 * Instante para coluna `timestamp` SEM fuso (como o Prisma grava: relógio em
 * UTC). Um `Date` passado ao pg vira a hora LOCAL da máquina e desloca tudo.
 */
const isoUtc = (ms) => new Date(ms).toISOString().replace('T', ' ').replace('Z', '')
const hex = (text) => Buffer.from(text, 'utf8').toString('hex')
const fixedId = (meetingId) => `nevot${hex(meetingId)}`
const clock = (instant, timeZone) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(instant),
  )
const weekday = (instant, timeZone) =>
  new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' }).format(new Date(instant))
const dayKey = (instant, timeZone) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(instant),
  )

/** Próximo dia útil depois de hoje, em São Paulo, como "YYYY-MM-DD". */
function nextBusinessDay() {
  let t = Date.now() + 86400e3
  while (['Sat', 'Sun'].includes(weekday(t, SP))) t += 86400e3
  return dayKey(t, SP)
}
const at = (date, hhmmZ) => Date.parse(`${date}T${hhmmZ}:00Z`)
const inWork = (instant, end, timeZone) => {
  const s = clock(instant, timeZone)
  const e = clock(end, timeZone)
  return !['Sat', 'Sun'].includes(weekday(instant, timeZone)) && s >= '09:00' && (e <= '18:00' || e === '00:00') && e > s
}

async function main() {
  await db.connect()
  const ids = {}
  for (const key of ['nicolas', 'leticia', 'marcel', 'ana', 'luis']) {
    ids[key] = (await db.query(`SELECT id FROM "User" WHERE email = $1`, [`${key}@nevo.test`])).rows[0].id
  }
  const company = Object.fromEntries(
    (await db.query(`SELECT id, name FROM "Company"`)).rows.map((r) => [r.name, r.id]),
  )

  // ─── Estado limpo ─────────────────────────────────────────────────────────
  await google('reset', {})
  await google('users', {
    users: [
      { token: 'rt-time-nicolas', email: 'nicolas.g@nevo.test', timeZone: SP },
      { token: 'rt-time-leticia', email: 'leticia.g@nevo.test', timeZone: LISBOA },
      { token: 'rt-time-marcel', email: 'marcel.g@nevo.test', timeZone: SP },
      { token: 'rt-time-luis', email: 'luis.g@nevo.test', timeZone: 'Asia/Tokyo' },
    ],
  })
  await db.query(`DELETE FROM "TeamMeeting"`)
  await db.query(`DELETE FROM "Event" WHERE "googleEventId" LIKE 'nevot%' OR title = 'Dentista (e2e)'`)
  await db.query(`DELETE FROM "Notification" WHERE type LIKE 'TEAM_MEETING_%'`)
  // Outros roteiros no mesmo banco deixam página para o Marcel (booking-calendly)
  // e para o Luis: aqui eles valem pelo expediente padrão (sem página).
  await db.query(`DELETE FROM "BookingPage" WHERE "userId" = ANY($1)`, [[ids.nicolas, ids.leticia, ids.marcel, ids.luis]])
  for (const key of ['nicolas', 'leticia', 'marcel', 'luis']) {
    await db.query(`UPDATE "User" SET "googleRefreshToken" = $2, "googleEmail" = $3 WHERE id = $1`, [
      ids[key],
      `rt-time-${key}`,
      `${key}.g@nevo.test`,
    ])
  }
  await db.query(`UPDATE "User" SET "googleRefreshToken" = NULL, "googleEmail" = NULL WHERE id = $1`, [ids.ana])

  const login = async (key) => {
    const r = await api('POST', '/auth/login', { email: `${key}@nevo.test`, password: 'nevo1234' })
    if (!r.data.accessToken) throw new Error(`login ${key}: ${r.status} ${JSON.stringify(r.data)}`)
    return r.data.accessToken
  }
  const token = { nicolas: await login('nicolas'), leticia: await login('leticia') }
  check('logins', !!token.nicolas && !!token.leticia)

  // Letícia tem página em Lisboa (expediente 9-18 lá); os outros, não.
  const lisbonWeek = [1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '18:00' }))
  let r = await api('PUT', '/booking/page', { slug: `leti-${RUN}`, timezone: LISBOA, weeklyHours: lisbonWeek }, token.leticia)
  check('página da Letícia em Lisboa', r.status === 200, r.data)
  const letiPage = r.data.page
  await api('PATCH', `/booking/event-types/${letiPage.eventTypes[0].id}`, { minNoticeMin: 0 }, token.leticia)

  // Dia de referência: próximo dia útil. Marcel ocupado no Google 13-14Z;
  // Ana (sem Google) com um evento do Nevo 15-16Z.
  const D = nextBusinessDay()
  await google('busy', { calendarId: 'marcel.g@nevo.test', start: new Date(at(D, '13:00')).toISOString(), end: new Date(at(D, '14:00')).toISOString() })
  await db.query(
    `INSERT INTO "Event"(id, title, description, "startDate", "endDate", type, "createdById", attendees, "createdAt", "updatedAt")
     VALUES ($1, 'Dentista (e2e)', 'consulta sigilosa', $2, $3, 'PERSONAL', $4, '{}', now(), now())`,
    [`e2e-dent-${RUN}`, isoUtc(at(D, '15:00')), isoUtc(at(D, '16:00')), ids.ana],
  )

  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const jsErrors = []
  async function newPage({ width = 1440, height = 900, theme = 'light', who = 'nicolas', companyId = company.PetJourney } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height }, locale: 'pt-BR', timezoneId: SP, acceptDownloads: true })
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB })
    await ctx.addInitScript(
      ([t, c, th]) => {
        try {
          localStorage.setItem('token', t)
          localStorage.setItem('activeCompany', c)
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
      [token[who], companyId, theme],
    )
    const page = await ctx.newPage()
    page.on('pageerror', (e) => jsErrors.push(`${page.url()} ${e.message}`))
    return { ctx, page }
  }
  const pickPeople = async (page, names) => {
    await page.locator('.tpp__list').waitFor({ timeout: 20000 })
    for (const name of names) await page.locator(`input[data-person="${name}"]`).check()
  }

  let meetingId = null
  try {
    // ─── A. Busca pela API: fusos, Google, Nevo, privacidade ─────────────────
    if (want('a')) {
      console.log('\n── A. Horários em comum pela API')
      r = await api('GET', '/booking/team/people', undefined, token.nicolas)
      const names = (r.data.people ?? []).map((p) => p.name)
      check('pessoas: quem divide empresa comigo', names.includes('Letícia Moraes') && names.includes('Ana Beatriz Ramos'), names)
      check('pessoas: Ana sem Google, Marcel com', r.data.people.find((p) => p.id === ids.ana)?.googleConnected === false && r.data.people.find((p) => p.id === ids.marcel)?.googleConnected === true)

      const q = `people=${ids.leticia},${ids.marcel},${ids.ana}&duration=30&window=two_weeks&workingHours=true&timezone=${encodeURIComponent(SP)}`
      r = await api('GET', `/booking/team/availability?${q}`, undefined, token.nicolas)
      check('busca 200', r.status === 200, r.data)
      const data = r.data
      const cal = Object.fromEntries(data.people.map((p) => [p.name.split(' ')[0], p.calendar]))
      check('agenda de cada um: Ana sem Google', cal.Ana === 'none' && cal.Letícia === 'google' && cal.Marcel === 'google' && cal.Nicolas === 'google', cal)
      const leti = data.people.find((p) => p.id === ids.leticia)
      check('Letícia: horário da página, fuso de Lisboa', leti.hours === 'page' && leti.timezone === LISBOA, leti)
      const marcel = data.people.find((p) => p.id === ids.marcel)
      check('Marcel: padrão 9-18 no fuso da agenda do Google', marcel.hours === 'default' && marcel.timezone === SP, marcel)
      check('todos os horários no expediente de SP e de Lisboa', data.slots.length > 0 && data.slots.every((s) => inWork(s.start, s.end, SP) && inWork(s.start, s.end, LISBOA)), data.slots.slice(0, 3))
      const onD = data.slots.filter((s) => dayKey(s.start, SP) === D).map((s) => clock(s.start, 'UTC'))
      check(
        `dia ${D}: 12-18Z menos o Google do Marcel (13-14Z) e o evento do Nevo da Ana (15-16Z)`,
        JSON.stringify(onD) === JSON.stringify(['12:00', '12:30', '14:00', '14:30', '16:00', '16:30', '17:00', '17:30']),
        onD,
      )
      check('privacidade: nenhum título de compromisso na resposta', !JSON.stringify(data).includes('Dentista') && !JSON.stringify(data).includes('sigilosa'))
      check('melhores: até 5, sem sobreposição', data.best.length > 0 && data.best.length <= 5)
      r = await api('GET', `/booking/team/availability?people=nada&duration=30&window=week`, undefined, token.nicolas)
      check('quem não divide empresa: 400', r.status === 400, r.data)
      r = await api('GET', `/booking/team/availability?people=${ids.leticia}&duration=31&window=week`, undefined, token.nicolas)
      check('duração fora da lista: 400', r.status === 400, r.data)

      // Expedientes que não se encontram: Luis no fuso de Tóquio.
      r = await api('GET', `/booking/team/availability?people=${ids.luis}&duration=30&window=two_weeks&timezone=${encodeURIComponent(SP)}`, undefined, token.nicolas)
      check('Tóquio x São Paulo: nenhum horário em comum', r.data.slots.length === 0, r.data.slots.length)
      check('"falta só 1" por estar fora do horário', r.data.near.length > 0 && r.data.near.every((n) => n.reason === 'outside'), r.data.near.slice(0, 2))
      r = await api('GET', `/booking/team/availability?people=${ids.luis}&duration=30&window=two_weeks&workingHours=false&timezone=${encodeURIComponent(SP)}`, undefined, token.nicolas)
      check('horário amplo: aparece com a marca de quem fica fora', r.data.slots.length > 0 && r.data.slots.every((s) => s.outside.length > 0), r.data.slots.slice(0, 2))
    }

    // ─── B. Marcar pela tela ─────────────────────────────────────────────────
    if (want('b')) {
      console.log('\n── B. Marcar pela tela: id fixo, Meet, convites, espelho, sino')
      const { ctx, page } = await newPage()
      await page.goto(`${WEB}/agendamentos?tab=time`)
      await pickPeople(page, ['Letícia Moraes', 'Marcel Duarte', 'Ana Beatriz Ramos'])
      await page.locator('.tsr[data-ready] [data-best]').first().waitFor({ timeout: 20000 })
      const note = await page.locator('[data-calendar-note]').allInnerTexts()
      check('Ana marcada: sem agenda conectada', note.some((t) => t.includes('Ana Beatriz Ramos') && t.includes('sem agenda conectada: só o horário de trabalho conta')), note)
      const start = await page.locator('[data-best]').first().getAttribute('data-start')
      await page.locator('[data-best]').first().click()
      const dialog = page.locator('.tcd')
      await dialog.waitFor()
      check('título sugerido', (await page.locator('[data-title]').inputValue()) === 'Reunião com Ana, Letícia e Marcel', await page.locator('[data-title]').inputValue())
      await page.locator('[data-title]').fill(`Planejamento ${RUN}`)
      await page.locator('[data-description]').fill('Pauta: <a href="https://x.test">link</a> & metas')
      await page.locator('[data-confirm]').click()
      await dialog.waitFor({ state: 'detached', timeout: 30000 })
      await page.locator('[data-team-meeting]', { hasText: `Planejamento ${RUN}` }).waitFor({ timeout: 15000 })
      check('aparece em "Próximas com o time"', true)

      const row = (await db.query(`SELECT * FROM "TeamMeeting" WHERE title = $1`, [`Planejamento ${RUN}`])).rows[0]
      meetingId = row?.id
      check('linha gravada no horário escolhido', !!row && row.startAt.toISOString() === start && row.endAt - row.startAt === 30 * 60e3, row)
      check('id do evento FIXO (nevot + hex do id)', row?.googleEventId === fixedId(row.id), row?.googleEventId)
      check('participantes', JSON.stringify([...row.participantIds].sort()) === JSON.stringify([ids.leticia, ids.marcel, ids.ana].sort()))
      const state = await google('state')
      const ev = state.events.find((e) => e.id === row.googleEventId)
      check('evento no Google de quem marcou', ev?.organizer?.email === 'nicolas.g@nevo.test', ev?.organizer)
      check(
        'convidados: conta Google de quem tem, e-mail do Nevo de quem não tem',
        JSON.stringify((ev?.attendees ?? []).map((a) => a.email).sort()) === JSON.stringify(['ana@nevo.test', 'leticia.g@nevo.test', 'marcel.g@nevo.test']),
        ev?.attendees,
      )
      check('com Meet', !!ev?.hangoutLink && row.meetLink === ev.hangoutLink, { meet: ev?.hangoutLink, row: row.meetLink })
      check('convites pelo Google (sendUpdates=all)', state.calls.some((c) => c.method === 'POST' && c.path.endsWith('/events') && c.query.sendUpdates === 'all'))
      check('descrição escapada', ev?.description?.includes('Pauta: &lt;a href="https://x.test"&gt;link&lt;/a&gt; &amp; metas') && ev.description.includes('Marcada por Nicolas Castela pelo Nevo.'), ev?.description)
      const mirrors = (await db.query(`SELECT "createdById" FROM "Event" WHERE "googleEventId" = $1`, [row.googleEventId])).rows.map((m) => m.createdById)
      check('espelho de quem marcou e de quem não tem Google (Ana)', JSON.stringify(mirrors.sort()) === JSON.stringify([ids.nicolas, ids.ana].sort()), mirrors)
      const notices = (await db.query(`SELECT "userId", "companyId", title FROM "Notification" WHERE type = 'TEAM_MEETING_INVITE'`)).rows
      check('sino: um aviso para cada convidado', JSON.stringify(notices.map((n) => n.userId).sort()) === JSON.stringify([ids.leticia, ids.marcel, ids.ana].sort()), notices)
      check('sino na empresa ativa de quem marcou (PetJourney)', notices.every((n) => n.companyId === company.PetJourney), notices)
      check('texto do aviso', notices.every((n) => n.title === 'Nicolas Castela marcou uma reunião com você'))
      const free = (await google('state')).calls.filter((c) => c.path === '/calendar/v3/freeBusy')
      check('free/busy pedido com a identidade de cada pessoa', new Set(free.map((c) => c.user)).size >= 3, [...new Set(free.map((c) => c.user))])
      await ctx.close()
    }

    // ─── C. Quem foi convidado ───────────────────────────────────────────────
    if (want('c') && meetingId) {
      console.log('\n── C. A visão da Letícia (convidada)')
      r = await api('GET', '/booking/team/meetings', undefined, token.leticia)
      const item = r.data.items?.find((i) => i.id === meetingId)
      check('na lista dela, sem ser quem marcou', !!item && item.isOrganizer === false && item.organizer.name === 'Nicolas Castela', r.data)
      r = await api('GET', '/inbox', undefined, token.leticia, { 'x-company-id': company.PetJourney })
      check('aviso no sino dela', (r.data ?? []).some((n) => n.type === 'TEAM_MEETING_INVITE' && n.link === '/agendamentos?tab=time'), r.data)
      r = await api('POST', `/booking/team/meetings/${meetingId}/cancel`, {}, token.leticia)
      check('convidada não cancela (403)', r.status === 403, r.data)
      const { ctx, page } = await newPage({ who: 'leticia' })
      await page.goto(`${WEB}/agendamentos?tab=time`)
      const li = page.locator('[data-team-meeting]', { hasText: `Planejamento ${RUN}` })
      await li.waitFor({ timeout: 20000 })
      check('tela dela: "Nicolas marcou com você"', (await li.innerText()).includes('Nicolas marcou com você'), await li.innerText())
      check('tela dela: sem botão de cancelar, com o Meet', (await li.locator('[data-cancel]').count()) === 0 && (await li.locator('[data-meet]').count()) === 1)
      await ctx.close()
    }

    // ─── D. A página pública conta a reunião do time (T12) ──────────────────
    if (want('d')) {
      console.log('\n── D. Página pública da Letícia não oferece horário de reunião do time')
      const type = letiPage.eventTypes[0]
      const slotsOf = async () =>
        (await api('GET', `/public/booking/pages/leti-${RUN}/${type.slug}/slots?start=${new Date(at(D, '00:00')).toISOString()}&end=${new Date(at(D, '23:59')).toISOString()}`)).data.slots ?? []
      const before = await slotsOf()
      const x = before.find((s) => !s.endsWith('12:00:00.000Z')) ?? before[0]
      check('a página oferece horários no dia', !!x, before)
      if (x) {
        // Linha de reunião do time SEM evento no Google (a janela entre gravar e o Google saber).
        await db.query(
          `INSERT INTO "TeamMeeting"(id, "organizerId", "participantIds", title, "startAt", "endAt", timezone, status, "createdAt", "updatedAt")
           VALUES ($1, $2, $3, 'T12', $4, $5, $6, 'confirmed', now(), now())`,
          [`e2e-t12-${RUN}`, ids.nicolas, [ids.leticia], isoUtc(Date.parse(x)), isoUtc(Date.parse(x) + 30 * 60e3), SP],
        )
        const after = await slotsOf()
        check('horário da reunião do time sai da página pública', !after.includes(x) && after.length < before.length, { x, after })
        await db.query(`DELETE FROM "TeamMeeting" WHERE id = $1`, [`e2e-t12-${RUN}`])
      }
    }

    // ─── E. 409: alguém ficou ocupado depois da busca ────────────────────────
    if (want('e')) {
      console.log('\n── E. Quem ficou ocupado depois da busca: 409 com o nome')
      const { ctx, page } = await newPage()
      await page.goto(`${WEB}/agendamentos?tab=time`)
      await pickPeople(page, ['Letícia Moraes'])
      await page.locator('.tsr[data-ready] [data-best]').first().waitFor({ timeout: 20000 })
      // Marcou mais alguém: a lista da busca anterior fica esmaecida e não
      // aceita clique até a nova chegar (senão marcaria sem o Marcel).
      await page.locator('input[data-person="Marcel Duarte"]').check()
      const staleNow = await page.locator('.tsr.is-stale').count()
      await page.locator('[data-best]').first().click({ force: true }).catch(() => undefined)
      check('lista velha esmaecida e sem clique enquanto a busca nova não chega', staleNow === 1 && (await page.locator('.tcd').count()) === 0, staleNow)
      await page.locator('.tsr[data-ready] [data-best]').first().waitFor({ timeout: 20000 })
      const start = await page.locator('[data-best]').first().getAttribute('data-start')
      await google('busy', { calendarId: 'marcel.g@nevo.test', start, end: new Date(Date.parse(start) + 30 * 60e3).toISOString() })
      await page.locator('[data-best]').first().click()
      await page.locator('[data-confirm]').click()
      const err = page.locator('[data-error]')
      await err.waitFor({ timeout: 20000 })
      check('mensagem com o nome', (await err.innerText()).includes('Marcel Duarte ficou ocupado nesse horário'), await err.innerText())
      await page.keyboard.press('Escape')
      await page.locator('.tcd').waitFor({ state: 'detached' })
      await page.waitForFunction((s) => !document.querySelector(`[data-start="${s}"]`), start, { timeout: 20000 }).catch(() => undefined)
      check('a lista recarregou sem o horário', (await page.locator(`[data-start="${start}"]`).count()) === 0)
      const n = (await db.query(`SELECT count(*)::int AS n FROM "TeamMeeting" WHERE "startAt" = $1`, [isoUtc(Date.parse(start))])).rows[0].n
      check('nada gravado', n === 0, n)
      await ctx.close()
    }

    // ─── F. Google cria e responde 503: uma reunião só ───────────────────────
    let adoptedId = null
    if (want('f')) {
      console.log('\n── F. Google cria e responde 503: adota pelo id fixo')
      const { ctx, page } = await newPage()
      await page.goto(`${WEB}/agendamentos?tab=time`)
      await pickPeople(page, ['Letícia Moraes'])
      await page.locator('.tsr[data-ready] [data-slot]').last().waitFor({ timeout: 20000 })
      const start = await page.locator('[data-slot]').last().getAttribute('data-start')
      await google('fail', { match: 'POST /calendar/v3/calendars/primary/events', mode: 'commit-503', times: 1 })
      await page.locator('[data-slot]').last().click()
      await page.locator('[data-title]').fill(`Adotada ${RUN}`)
      await page.locator('[data-confirm]').click()
      await page.locator('.tcd').waitFor({ state: 'detached', timeout: 30000 })
      const rows = (await db.query(`SELECT * FROM "TeamMeeting" WHERE title = $1`, [`Adotada ${RUN}`])).rows
      adoptedId = rows[0]?.id
      check('uma linha só', rows.length === 1 && rows[0].startAt.toISOString() === start, rows.length)
      const events = (await google('state')).events.filter((e) => e.summary === `Adotada ${RUN}`)
      check('um evento só no Google, com o id fixo', events.length === 1 && events[0].id === fixedId(rows[0].id), events.map((e) => e.id))
      check('linha com o evento adotado', rows[0]?.googleEventId === fixedId(rows[0]?.id))
      await ctx.close()
    }

    // ─── G. Cancelar ─────────────────────────────────────────────────────────
    if (want('g') && meetingId) {
      console.log('\n── G. Cancelar: Google, espelhos e sino')
      const { ctx, page } = await newPage()
      await page.goto(`${WEB}/agendamentos?tab=time`)
      const li = page.locator('[data-team-meeting]', { hasText: `Planejamento ${RUN}` })
      await li.waitFor({ timeout: 20000 })
      await li.locator('[data-cancel]').click()
      await page.getByRole('button', { name: 'Cancelar reunião' }).click()
      await li.waitFor({ state: 'detached', timeout: 20000 })
      const row = (await db.query(`SELECT status, "googleEventId" FROM "TeamMeeting" WHERE id = $1`, [meetingId])).rows[0]
      check('linha cancelada', row.status === 'canceled', row)
      const ev = (await google('state')).events.find((e) => e.id === row.googleEventId)
      check('evento cancelado no Google (avisa os convidados)', ev?.status === 'cancelled', ev?.status)
      const mirrors = (await db.query(`SELECT count(*)::int AS n FROM "Event" WHERE "googleEventId" = $1`, [row.googleEventId])).rows[0].n
      check('espelhos removidos', mirrors === 0, mirrors)
      const notices = (await db.query(`SELECT count(*)::int AS n FROM "Notification" WHERE type = 'TEAM_MEETING_CANCELED'`)).rows[0].n
      check('sino avisa os 3 convidados', notices === 3, notices)
      await ctx.close()
    }
    if (adoptedId) await api('POST', `/booking/team/meetings/${adoptedId}/cancel`, {}, token.nicolas)

    // ─── H. Kit de divulgação ────────────────────────────────────────────────
    if (want('h')) {
      console.log('\n── H. Kit: lembrete, QR, assinatura, WhatsApp, links por tipo')
      r = await api('PUT', '/booking/page', { slug: `nic-${RUN}`, timezone: SP, displayName: 'Nicolas <Castela>', headline: 'Sócio & fundador' }, token.nicolas)
      check('página do Nicolas criada', r.status === 200, r.data)
      check('overview: nunca compartilhou', r.data.page.sharedAt === null && r.data.page.everBooked === false, r.data.page)
      const publicUrl = r.data.page.publicUrl

      if (SHOTS) {
        for (const theme of ['light', 'dark']) {
          for (const size of SIZES) {
            const { ctx, page } = await newPage({ width: size.width, height: size.height, theme })
            await page.goto(`${WEB}/agendamentos`)
            await page.locator('[data-share-reminder]').waitFor({ timeout: 20000 })
            await shot(page, `lembrete-${size.tag}-${theme}`)
            await ctx.close()
          }
        }
      }

      const { ctx, page } = await newPage()
      await page.goto(`${WEB}/agendamentos`)
      await page.locator('[data-share-reminder]').waitFor({ timeout: 20000 })
      check('lembrete aparece (no ar, nunca compartilhou)', true)
      await page.locator('[data-share-reminder]').getByRole('button', { name: 'Divulgar o link' }).click()
      await page.locator('[data-qr] svg').waitFor({ timeout: 15000 })
      check('aba Divulgar com o QR', page.url().includes('tab=divulgar'))
      const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-download-qr]').click()])
      const file = await download.path()
      const png = readFileSync(file)
      check('QR baixado em PNG', png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) && download.suggestedFilename() === `agenda-nic-${RUN}.png`, download.suggestedFilename())
      await page.waitForFunction(() => !document.querySelector('[data-share-reminder]'), null, { timeout: 10000 }).catch(() => undefined)
      check('lembrete sumiu depois de usar o kit', (await page.locator('[data-share-reminder]').count()) === 0)
      const shared = (await db.query(`SELECT "sharedAt" FROM "BookingPage" WHERE "userId" = $1`, [ids.nicolas])).rows[0]
      check('sharedAt gravado', !!shared?.sharedAt, shared)

      await page.locator('[data-copy-signature]').click()
      const clip = await page.evaluate(async () => {
        const items = await navigator.clipboard.read()
        const item = items[0]
        const html = item.types.includes('text/html') ? await (await item.getType('text/html')).text() : ''
        const text = item.types.includes('text/plain') ? await (await item.getType('text/plain')).text() : ''
        return { html, text }
      })
      check('assinatura no clipboard em HTML com o link', clip.html.includes('>Agendar uma conversa</a>') && clip.html.includes(`href="${publicUrl}"`), clip.html.slice(0, 300))
      check('assinatura escapada', clip.html.includes('Nicolas &lt;Castela&gt;') && clip.html.includes('Sócio &amp; fundador') && !clip.html.includes('<Castela>'), clip.html.slice(0, 300))
      check('assinatura em texto junto', clip.text.includes(`Agendar uma conversa: ${publicUrl}`), clip.text)
      const preview = await page.frameLocator('[data-sig-preview]').locator('a').innerText()
      check('prévia da assinatura', preview === 'Agendar uma conversa', preview)

      const wa = await page.locator('[data-wa-open]').getAttribute('href')
      check('WhatsApp: wa.me com a mensagem e o link', wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa.split('text=')[1]).includes(publicUrl), wa)
      const types = await page.locator('[data-type-link]').count()
      check('link direto de cada tipo ativo', types >= 1, types)
      await ctx.close()

      r = await api('POST', '/booking/page/shared', { channel: 'link' }, token.nicolas)
      check('marcar compartilhado de novo é idempotente', r.status === 200 || r.status === 201, r.data)
    }

    // ─── I. Experiência (spec central/09): folha, teclado, retorno imediato ──
    if (want('i')) {
      console.log('\n── I. Experiência: folha de baixo, teclado, copiar na hora')
      {
        const { ctx, page } = await newPage({ width: 375, height: 812 })
        await page.goto(`${WEB}/agendamentos?tab=time`)
        await pickPeople(page, ['Letícia Moraes'])
        await page.locator('.tsr[data-ready] [data-best]').first().click()
        await page.locator('.bk-sheet .tcd').waitFor({ timeout: 10000 })
        check('celular: confirmar abre na folha de baixo, com puxador', (await page.locator('.bk-sheet__grip').count()) === 1)
        await page.keyboard.press('Escape')
        await page.locator('.bk-sheet').waitFor({ state: 'detached', timeout: 5000 })
        check('celular: Esc fecha a folha', true)
        await ctx.close()
      }
      {
        const { ctx, page } = await newPage()
        await page.goto(`${WEB}/agendamentos?tab=time`)
        await pickPeople(page, ['Letícia Moraes'])
        await page.locator('.tsr[data-ready] [data-best]').first().waitFor({ timeout: 20000 })
        const asked = []
        page.on('request', (req) => {
          if (req.url().includes('/booking/team/availability')) asked.push(new URL(req.url()).searchParams.get('duration'))
        })
        await page.locator('[role="radio"][aria-checked="true"]', { hasText: '30 min' }).focus()
        await page.keyboard.press('ArrowRight')
        const now = await page.locator('.tmp__seg--duration [aria-checked="true"]').innerText()
        const focused = await page.evaluate(() => document.activeElement?.textContent?.trim())
        check('teclado: seta escolhe a duração seguinte e leva o foco', now.trim() === '45 min' && focused === '45 min', { now, focused })
        await page.locator('.tsr[data-ready] [data-best]').first().waitFor({ timeout: 20000 })
        check('a busca refaz sozinha, sem botão "calcular"', asked.includes('45'), asked)
        await page.keyboard.press('End')
        check('teclado: End vai à última duração', (await page.locator('.tmp__seg--duration [aria-checked="true"]').innerText()).trim() === '2 h')

        await page.goto(`${WEB}/agendamentos?tab=divulgar`)
        await page.locator('[data-copy-link]').waitFor({ timeout: 15000 })
        // Clipboard lento de propósito: o "Copiado" tem que aparecer antes de ele responder.
        await page.evaluate(() => {
          const original = navigator.clipboard.writeText.bind(navigator.clipboard)
          navigator.clipboard.writeText = (text) => new Promise((resolve) => setTimeout(() => resolve(original(text)), 1500))
        })
        await page.locator('[data-copy-link]').click()
        const label = await page.locator('[data-copy-link]').innerText()
        check('copiar: "Copiado" na hora, antes do clipboard responder', label.includes('Copiado'), label)
        await ctx.close()
      }
    }

    // ─── Prints: claro e escuro, 375, 768 e 1440 ───────────────────────────
    if (SHOTS && want('prints')) {
      console.log('\n── Prints e rolagem lateral')
      const screens = [
        { name: 'time-vazio', go: (p) => p.goto(`${WEB}/agendamentos?tab=time`), ready: '.tsr .empty-state, .tpp__list' },
        {
          name: 'time-resultados',
          go: async (p) => {
            await p.goto(`${WEB}/agendamentos?tab=time`)
            await pickPeople(p, ['Letícia Moraes', 'Marcel Duarte', 'Ana Beatriz Ramos'])
          },
          ready: '.tsr[data-ready] [data-best]',
          focus: '.tsr',
        },
        {
          name: 'time-confirmar',
          go: async (p) => {
            await p.goto(`${WEB}/agendamentos?tab=time`)
            await pickPeople(p, ['Letícia Moraes', 'Ana Beatriz Ramos'])
            await p.locator('.tsr[data-ready] [data-best]').first().click()
          },
          ready: '.tcd',
        },
        {
          name: 'time-falta-um',
          go: async (p) => {
            await p.goto(`${WEB}/agendamentos?tab=time`)
            await pickPeople(p, ['Luis Gustavo Nascimento'])
          },
          ready: '.tsr[data-ready] [data-near-slot]',
          focus: '[data-near]',
        },
        {
          name: 'time-carregando',
          go: async (p) => {
            await p.route('**/booking/team/availability**', () => {})
            await p.goto(`${WEB}/agendamentos?tab=time`)
            await pickPeople(p, ['Letícia Moraes'])
          },
          ready: '.tsr__loading',
          focus: '.tsr',
        },
        {
          name: 'time-erro',
          go: async (p) => {
            await p.route('**/booking/team/availability**', (route) =>
              route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ statusCode: 503, message: 'O Google Calendar não respondeu.' }) }),
            )
            await p.goto(`${WEB}/agendamentos?tab=time`)
            await pickPeople(p, ['Letícia Moraes'])
          },
          ready: '.tsr__error',
          focus: '.tsr',
        },
        { name: 'divulgar', go: (p) => p.goto(`${WEB}/agendamentos?tab=divulgar`), ready: '[data-qr] svg' },
      ]
      for (const theme of ['light', 'dark']) {
        for (const size of SIZES) {
          for (const screen of screens) {
            const { ctx, page } = await newPage({ width: size.width, height: size.height, theme })
            try {
              await screen.go(page)
              const ready = page.locator(screen.ready).first()
              await ready.waitFor({ timeout: 20000 })
              // Mostra o que a tela tem de principal (o conteúdo rola dentro do <main>).
              if (screen.focus) await page.locator(screen.focus).first().scrollIntoViewIfNeeded()
              else await page.evaluate(() => document.querySelector('main')?.scrollTo(0, 0))
              await shot(page, `${screen.name}-${size.tag}-${theme}`)
            } catch (e) {
              check(`print ${screen.name} ${size.tag} ${theme}`, false, e.message.split('\n')[0])
            } finally {
              await ctx.close()
            }
          }
        }
      }
      check('prints tirados', true)
    }

    check('nenhum erro de JS nas páginas', jsErrors.length === 0, jsErrors)
  } catch (e) {
    fail++
    failures.push('exceção')
    console.log('  FALHA (exceção)', e.stack?.split('\n').slice(0, 4).join(' | '))
  } finally {
    await browser.close()
    await db.query(`DELETE FROM "Event" WHERE title = 'Dentista (e2e)'`).catch(() => undefined)
    // Devolve o banco como os outros roteiros esperam (o booking-real-e2e quer o
    // Nicolas sem Google e sem página).
    await db
      .query(`UPDATE "User" SET "googleRefreshToken" = NULL, "googleEmail" = NULL WHERE id = ANY($1)`, [
        [ids.nicolas, ids.leticia, ids.marcel, ids.luis],
      ])
      .catch(() => undefined)
    await db.query(`DELETE FROM "BookingPage" WHERE "userId" = ANY($1)`, [[ids.nicolas, ids.leticia]]).catch(() => undefined)
    await db.end()
  }
  console.log(`\n${ok} ok, ${fail} falha(s)${failures.length ? `: ${failures.join('; ')}` : ''}`)
  process.exit(fail ? 1 : 0)
}

const SIZES = [
  { tag: 'm375', width: 375, height: 812 },
  { tag: 't768', width: 768, height: 1024 },
  { tag: 'd1440', width: 1440, height: 900 },
]

async function shot(page, name) {
  await page.waitForTimeout(300)
  const overflow = await page.evaluate(() => {
    const el = document.scrollingElement
    const main = document.querySelector('main')
    return Math.max(el.scrollWidth - el.clientWidth, main ? main.scrollWidth - main.clientWidth : 0)
  })
  check(`sem rolagem lateral: ${name}`, overflow <= 1, overflow)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) })
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
