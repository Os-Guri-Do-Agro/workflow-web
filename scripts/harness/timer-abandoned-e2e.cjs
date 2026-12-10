// Roteiro do diálogo "Seu cronômetro ficou aberto" (30/11/2026). Achado em
// produção: na volta, o batimento do navegador empurrava a "última atividade"
// para a hora da volta, e o "Registrar até a última atividade" fechava ali,
// com a ausência inteira contada como trabalho (o diálogo prometia outra hora).
// E o diálogo ficava de pé quando o timer era parado em outro aparelho.
// Prova, pela API e pela tela (Edge headless), no banco do harness:
//   api      o sinal da volta não empurra a última atividade; a consulta e o
//            "até a última atividade" usam a hora de antes do sumiço
//   tela     o diálogo mostra a hora de antes do sumiço e fecha nela, mesmo com
//            o batimento da tela nova (atividade = agora) chegando antes do clique
//   outro    timer parado em outro aparelho com o diálogo aberto: ele some
//   continuo "Continuo trabalhando nisto" mantém a entrada aberta e o relógio volta
//
// Uso: PGPORT=55442 API=http://127.0.0.1:3661 WEB=http://localhost:5174 HARNESS_DB=wf_tmr \
//      node timer-abandoned-e2e.cjs
// Escreve só no banco do harness e apaga as entradas que cria.
const { chromium } = require('playwright-core')
const fs = require('node:fs')
const path = require('node:path')
const pg = require('pg')
// As colunas são `timestamp` sem fuso e o Prisma grava em UTC: lê como UTC.
pg.types.setTypeParser(1114, (v) => new Date(v.replace(' ', 'T') + 'Z'))

const API = process.env.API ?? 'http://127.0.0.1:3661'
const WEB = process.env.WEB ?? 'http://localhost:5174'
const DB = process.env.HARNESS_DB ?? 'wf'
const PGPORT = process.env.PGPORT ?? '55432'
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, `seed-out.${DB}.json`), 'utf8'))
const EMAIL = 'marcel@nevo.test'

let fails = 0
const check = (crit, cond, msg, extra = '') => {
  console.log(`${cond ? 'OK  ' : 'FAIL'} [${crit}] ${msg}${extra ? '  (' + String(extra).slice(0, 300) + ')' : ''}`)
  if (!cond) fails++
}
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

async function api(token, method, route, body) {
  const r = await fetch(`${API}${route}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let data = null
  try {
    data = await r.json()
  } catch {}
  return { status: r.status, data }
}

const hhmm = (d) => new Date(d).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })

async function main() {
  const login = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: 'nevo1234' }),
  })
  if (!login.ok) throw new Error(`login ${login.status}`)
  const token = (await login.json()).accessToken
  const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
  await db.connect()
  const created = []

  /** Abre um timer e simula o navegador que sumiu: começou há 3h, última atividade há 125 min, último sinal há 120 min. */
  async function abandonedEntry() {
    await api(token, 'POST', '/time/stop')
    const s = await api(token, 'POST', '/time/start', { description: 'E2E abandonado' })
    if (s.status >= 300) throw new Error(`start ${s.status} ${JSON.stringify(s.data)}`)
    created.push(s.data.id)
    const { rows } = await db.query(
      `UPDATE "TimeEntry" SET "startedAt" = date_trunc('second', (now() AT TIME ZONE 'UTC') - interval '180 minutes'),
         "lastActivityAt" = date_trunc('second', (now() AT TIME ZONE 'UTC') - interval '125 minutes'),
         "lastSeenAt" = (now() AT TIME ZONE 'UTC') - interval '120 minutes', "staleSince" = NULL
       WHERE id = $1 RETURNING "lastActivityAt", "startedAt"`,
      [s.data.id],
    )
    return { id: s.data.id, before: rows[0].lastActivityAt, startedAt: rows[0].startedAt }
  }
  const row = async (id) => (await db.query(`SELECT * FROM "TimeEntry" WHERE id = $1`, [id])).rows[0]

  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  try {
    // ── api ────────────────────────────────────────────────────────────────
    const a = await abandonedEntry()
    const hb = await api(token, 'POST', '/time/heartbeat', { lastActivityAt: new Date().toISOString(), source: 'tab' })
    check('api', hb.data?.running && new Date(hb.data.lastActivityAt).getTime() === a.before.getTime(), 'o sinal da volta (atividade = agora) não empurra a última atividade', hb.data?.lastActivityAt)
    const ab = await api(token, 'GET', '/time/abandoned')
    check('api', ab.data && new Date(ab.data.lastActivityAt).getTime() === a.before.getTime(), 'a pergunta mostra a hora de antes do sumiço', ab.data?.lastActivityAt)
    check('api', ab.data && ab.data.pendingSec >= 124 * 60, 'o que está em jogo é a ausência inteira (~125 min)', ab.data?.pendingSec)
    await api(token, 'POST', '/time/heartbeat', { lastActivityAt: new Date().toISOString(), source: 'tab' })
    const res = await api(token, 'POST', `/time/entries/${a.id}/resolve`, { action: 'activity' })
    const ra = await row(a.id)
    check('api', res.status < 300 && ra.endedAt && ra.endedAt.getTime() === a.before.getTime(), '"Registrar até a última atividade" fecha na hora de antes do sumiço', `${res.status} ${ra.endedAt?.toISOString()}`)
    check('api', ra.durationSec === 55 * 60, 'duração = 3h menos a ausência (55 min)', ra.durationSec)

    // ── tela ───────────────────────────────────────────────────────────────
    const newPage = async () => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' })
      await ctx.addInitScript(
        ([t, c]) => {
          localStorage.setItem('token', t)
          localStorage.setItem('activeCompany', c)
          // Aba já num modo: sem isto a home vira a escolha de modo (spec central/01),
          // que não tem a moldura logada onde o diálogo do cronômetro mora.
          sessionStorage.setItem('ui.mode', 'all')
          localStorage.setItem('onboarding.autoShown', '1')
          localStorage.setItem('onboarding.completed', '1')
          localStorage.setItem('ui.idlePermissionPrompt', 'done')
          localStorage.setItem('ui.timerSounds', 'false')
          localStorage.setItem('nevo.idle.protectionSnoozedUntil', String(Date.now() + 864e5))
        },
        [token, seed.companies.pet],
      )
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      return { ctx, page, errors }
    }
    const dialog = (page) => page.locator('[role="dialog"][aria-label="Cronômetro em aberto"]')

    const b = await abandonedEntry()
    const t1 = await newPage()
    const beats = []
    t1.page.on('request', (r) => r.url().endsWith('/time/heartbeat') && beats.push(Date.now()))
    await t1.page.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
    await dialog(t1.page).waitFor({ timeout: 15000 })
    // O batimento da tela nova sai na hora, com "atividade = agora": é a volta.
    await waitFor(() => beats.length > 0, 8000)
    await sleep(800)
    const shown = await dialog(t1.page).locator('.ab-fact strong').innerText()
    check('tela', beats.length > 0, 'a tela mandou o sinal da volta antes do clique', beats.length)
    check('tela', shown.includes(hhmm(b.before)), 'o diálogo mostra a hora de antes do sumiço', `${shown} / esperado ${hhmm(b.before)}`)
    await dialog(t1.page).getByRole('button', { name: /Registrar até a última atividade/ }).click()
    await waitFor(async () => !(await dialog(t1.page).isVisible()), 6000)
    const rb = await row(b.id)
    check('tela', rb.endedAt && rb.endedAt.getTime() === b.before.getTime(), 'clicar fecha exatamente na hora mostrada', rb.endedAt?.toISOString())
    check('tela', !(await dialog(t1.page).isVisible()), 'o diálogo fecha depois de responder')
    check('tela', t1.errors.length === 0, 'nenhum erro de página', t1.errors.join(' | '))
    await t1.ctx.close()

    // ── outro aparelho ─────────────────────────────────────────────────────
    const c = await abandonedEntry()
    const t2 = await newPage()
    await t2.page.goto(WEB + '/', { waitUntil: 'domcontentloaded' })
    await dialog(t2.page).waitFor({ timeout: 15000 })
    const stopped = await api(token, 'POST', '/time/stop')
    check('outro', stopped.status < 300, 'o timer é parado em outro aparelho (API)', stopped.status)
    const gone = await waitFor(async () => !(await dialog(t2.page).isVisible()), 10000)
    check('outro', !!gone, 'o diálogo some sozinho, sem clique')
    const toasts = await t2.page.evaluate(() => [...document.querySelectorAll('[data-sonner-toast]')].map((t) => t.textContent?.trim() ?? ''))
    check('outro', !toasts.some((t) => /Não foi possível/.test(t)), 'sem toast de erro', toasts.join(' | '))
    check('outro', t2.errors.length === 0, 'nenhum erro de página', t2.errors.join(' | '))
    await t2.ctx.close()
    void c

    // ── continuo ───────────────────────────────────────────────────────────
    const d = await abandonedEntry()
    const cont = await api(token, 'POST', `/time/entries/${d.id}/resolve`, { action: 'continue' })
    const agora = new Date()
    const hb2 = await api(token, 'POST', '/time/heartbeat', { lastActivityAt: agora.toISOString(), source: 'tab' })
    const rd = await row(d.id)
    check('continuo', cont.status < 300 && rd.endedAt === null && rd.staleSince === null, '"Continuo trabalhando nisto" mantém aberta e baixa a pendência')
    check('continuo', hb2.data && Math.abs(new Date(hb2.data.lastActivityAt).getTime() - agora.getTime()) < 1000, 'depois disso a última atividade volta a andar', hb2.data?.lastActivityAt)
    const ab2 = await api(token, 'GET', '/time/abandoned')
    check('continuo', ab2.data === null, 'sem pergunta pendente', JSON.stringify(ab2.data))
  } finally {
    await browser.close()
    await api(token, 'POST', '/time/stop')
    if (created.length) await db.query(`DELETE FROM "TimeEntry" WHERE id = ANY($1)`, [created])
    await db.end()
    console.log(`\n${fails ? `FALHAS: ${fails}` : 'TUDO OK'}`)
    process.exitCode = fails ? 1 : 0
  }
}

main().catch((e) => {
  console.error(e)
  console.log('FALHA: o roteiro parou no meio (erro acima).')
  process.exitCode = 1
})
