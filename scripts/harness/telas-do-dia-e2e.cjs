// Telas do dia (spec docs/specs/2026/q4/q4-3/central/08-telas-do-dia.md): cada
// correção da auditoria de uso, pela tela e conferida no banco.
//
// Uso (cada agente com o seu banco, API e Vite; ver README.md):
//   API=http://127.0.0.1:3661 WEB=http://localhost:5351 HARNESS_DB=wf_dia PGPORT=55442 \
//   node telas-do-dia-e2e.cjs
//   ONLY=relatorio,agenda,painel,board,tempo,notas,drive,roadmap,texto  roda partes
//   (comentários ficaram com o agente COMENTARIOS e saíram daqui)
//   SHOTS=<pasta>  (padrão: prints/telas-do-dia/depois)
//
// Escreve só no banco do harness e devolve o que mexeu: o relatório do Q do mês
// volta ao texto de antes, o status da tarefa usada no painel volta, as notas,
// arquivos, entradas de tempo e tarefas que o roteiro cria saem no fim (passe
// ou falhe). Cria o que precisa (uma tarefa com imagem e prazo) quando o banco
// não tem, então roda num `marketing-db.sh` recém-criado.
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3599'
const WEB = process.env.WEB ?? 'http://localhost:5174'
const DB = process.env.HARNESS_DB ?? 'wf'
const PGPORT = process.env.PGPORT ?? '55432'
const ONLY = process.env.ONLY ?? ''
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'telas-do-dia', 'depois')
const TAG = 'E2E-dia'
fs.mkdirSync(SHOTS, { recursive: true })
const part = (name) => !ONLY || ONLY.split(',').includes(name)

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra !== '' ? ' :: ' + String(extra).slice(0, 300) : ''}`
  results.push({ ok, line })
  console.log(line)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, timeout = 8000, step = 120) {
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

const cleanup = []
// Fora do try: com exceção no meio, o `finally` fecha o navegador (senão o
// processo ficava vivo com o Edge aberto e a rodada travava).
let browser = null
const db = new pg.Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })
const rows = async (s, p) => (await db.query(s, p)).rows
const one = async (s, p) => (await rows(s, p))[0]

async function login(email) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'nevo1234' }),
  })
  const body = await r.json()
  if (!body.accessToken) throw new Error('login falhou: ' + JSON.stringify(body).slice(0, 200))
  return body.accessToken
}

async function apiCall(token, company, method, url, body) {
  const isForm = body instanceof FormData
  const r = await fetch(API + url, {
    method,
    headers: { authorization: 'Bearer ' + token, 'x-company-id': company, ...(isForm ? {} : { 'content-type': 'application/json' }) },
    body: isForm ? body : body ? JSON.stringify(body) : undefined,
  })
  const text = await r.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = text
  }
  return { status: r.status, body: json }
}

// PNG 2x2 válido (capa de teste).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDK+mmyQAAAABJRU5ErkJggg==',
  'base64',
)

;(async () => {
  await db.connect()
  const pet = (await one(`SELECT id FROM "Company" WHERE name='PetJourney'`)).id
  const nicolasId = (await one(`SELECT id FROM "User" WHERE email='nicolas@nevo.test'`)).id
  const monthNumber = new Date().getMonth() + 1
  const month = await one(
    `SELECT m.id, m."quarterId" FROM "Month" m JOIN "Quarter" q ON q.id=m."quarterId" WHERE q."companyId"=$1 AND m.number=$2 AND q.year=EXTRACT(YEAR FROM now() AT TIME ZONE 'America/Sao_Paulo')::int`,
    [pet, monthNumber],
  )
  const token = await login('nicolas@nevo.test')

  // Tarefa de apoio: com prazo daqui a 2 dias e uma imagem anexada (capa).
  const created = await apiCall(token, pet, 'POST', '/activity', {
    title: `${TAG} capa e prazo ${Date.now().toString(36)}`,
    monthId: month.id,
    priorityNumber: 3,
    dueDate: new Date(Date.now() + 2 * 864e5).toISOString(),
  })
  const task = created.body
  cleanup.push(() => db.query(`DELETE FROM "Activity" WHERE id=$1`, [task.id]))
  const fd = new FormData()
  fd.append('file', new Blob([PNG], { type: 'image/png' }), 'capa-e2e.png')
  const att = await apiCall(token, pet, 'POST', `/activity/${task.id}/attachment`, fd)
  check('apoio: tarefa com imagem criada', created.status === 201 && att.status === 201, `${created.status}/${att.status}`)
  const key = 'PJ-' + task.id.slice(-6).toUpperCase()

  browser = await chromium.launch({ channel: 'msedge', headless: true })
  async function newPage({ width = 1440, height = 900, mobile = false, theme = 'light' } = {}) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      isMobile: mobile,
      hasTouch: mobile,
      deviceScaleFactor: mobile ? 2 : 1,
      timezoneId: 'America/Sao_Paulo',
    })
    await ctx.addInitScript(
      ([t, c, th]) => {
        localStorage.setItem('token', t)
        localStorage.setItem('activeCompany', c)
        sessionStorage.setItem('ui.mode', 'all')
        localStorage.setItem('onboarding.completed', '1')
        localStorage.setItem('onboarding.autoShown', '1')
        localStorage.setItem('ui.idlePermissionPrompt', 'done')
        localStorage.setItem('ui.theme', th)
        localStorage.setItem('ui.timerSounds', 'false')
        localStorage.setItem('nevo.idle.protectionSnoozedUntil', String(Date.now() + 864e5))
      },
      [token, pet, theme],
    )
    const page = await ctx.newPage()
    page.setDefaultTimeout(10000)
    // Vite de desenvolvimento frio (ou máquina cheia) passa de 10 s na primeira carga.
    page.setDefaultNavigationTimeout(60000)
    page.errors = []
    page.on('pageerror', (e) => page.errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push(m.text().slice(0, 200))
    })
    return page
  }
  const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) }).catch(() => {})
  // Navega pelo roteador da SPA sem esperar a navegação terminar: com uma
  // pergunta de "sair sem salvar" na frente, a promessa só resolve depois da
  // resposta, e esperar por ela travaria o roteiro.
  const router = (page, to) =>
    page.evaluate((url) => {
      void document.querySelector('#app').__vue_app__.config.globalProperties.$router.push(url)
    }, to)

  // ── Relatório (R1 a R4) ──────────────────────────────────────────────────
  if (part('relatorio')) {
    const before = await one(`SELECT report FROM "Quarter" WHERE id=$1`, [month.quarterId])
    cleanup.push(() => db.query(`UPDATE "Quarter" SET report=$2 WHERE id=$1`, [month.quarterId, before.report]))
    await db.query(`UPDATE "Quarter" SET report=NULL WHERE id=$1`, [month.quarterId])
    const p = await newPage()
    await p.goto(`${WEB}/relatorio/${month.quarterId}`)
    const ed = p.locator('.ProseMirror').first()
    await ed.waitFor({ timeout: 15000 })
    const placeholderOnly = (await ed.innerText()).trim() === ''
    check('relatório vazio abre vazio (sem texto de reserva como conteúdo)', placeholderOnly, await ed.innerText())
    await ed.click()
    await p.keyboard.type('Resumo do trimestre')
    await p.locator('button[aria-label="Título 2"]').first().click()
    await p.keyboard.press('End')
    await p.keyboard.press('Enter')
    await p.keyboard.type('Entregamos a versão 1.4 no prazo.')
    await p.locator('button[aria-label="Centralizar"]').first().click()
    await p.keyboard.press('Enter')
    await p.locator('button[aria-label="Alinhar à esquerda"]').first().click()
    await p.locator('button[aria-label="Tabela"], button[aria-label="Inserir tabela"]').first().click()
    await p.keyboard.type('Meta')
    const dirty = await waitFor(() => p.locator('.rv-state').filter({ hasText: /não salv/i }).isVisible(), 3000)
    check('relatório: mostra que há alteração não salva', !!dirty)
    await p.keyboard.press('Control+s')
    const saved = await waitFor(async () => {
      const r = (await one(`SELECT report FROM "Quarter" WHERE id=$1`, [month.quarterId])).report ?? ''
      return r.includes('<h2') ? r : null
    })
    check('Ctrl+S salva', !!saved)
    const r = saved ?? ''
    check('banco guarda o Título 2 com o texto', /<h2[^>]*>Resumo do trimestre<\/h2>/.test(r), r.slice(0, 160))
    check('banco guarda o alinhamento centralizado', /<p style="text-align:center">Entregamos a versão 1\.4 no prazo\.<\/p>/.test(r), r.slice(0, 300))
    check('banco guarda a tabela', /<table[\s\S]*<td[\s\S]*Meta|<table[\s\S]*<th[\s\S]*Meta/.test(r), r.slice(-300))
    await p.reload()
    await ed.waitFor({ timeout: 15000 })
    await sleep(600)
    check('depois do F5 o título e a tabela continuam na tela', (await p.locator('.ProseMirror h2').count()) === 1 && (await p.locator('.ProseMirror table').count()) === 1)
    // Saída com alteração pendente pergunta antes.
    await ed.click()
    await p.keyboard.press('Control+End')
    await p.keyboard.type(' mais')
    await router(p, '/roadmap')
    const asked = await waitFor(() => p.locator('[role="dialog"]').filter({ hasText: /Sair sem salvar/ }).isVisible(), 3000)
    check('relatório: sair com alteração pendente pergunta', !!asked)
    await shot(p, 'd1440-relatorio-sair')
    if (asked) {
      await p.locator('.confirm-cancel').filter({ hasText: 'Continuar editando' }).click()
      await sleep(400)
      check('"Continuar editando" mantém a tela e o texto', p.url().includes('/relatorio/') && (await ed.innerText()).includes('mais'))
    }
    await shot(p, 'd1440-relatorio')
    // Celular: cabeçalho sem estouro.
    const m = await newPage({ width: 375, height: 812, mobile: true })
    await m.goto(`${WEB}/relatorio/${month.quarterId}`)
    await m.locator('.ProseMirror').first().waitFor({ timeout: 15000 })
    await sleep(500)
    const ovf = await m.evaluate(() => {
      const main = document.querySelector('main')
      return { doc: document.documentElement.scrollWidth > innerWidth + 1, main: main ? main.scrollWidth > main.clientWidth + 1 : false }
    })
    check('relatório em 375 px: zero rolagem lateral', !ovf.doc && !ovf.main, JSON.stringify(ovf))
    const btnsInside = await m.evaluate(() => [...document.querySelectorAll('.rv-actions button')].every((b) => b.getBoundingClientRect().right <= innerWidth))
    check('relatório em 375 px: os botões cabem na tela', btnsInside)
    await shot(m, 'm375-relatorio')
    check('relatório: zero erro de console', p.errors.length + m.errors.length === 0, [...p.errors, ...m.errors].join(' | '))
    await p.context().close()
    await m.context().close()
  }

  // ── Agenda do mês com os prazos (T1) ─────────────────────────────────────
  if (part('agenda')) {
    const p = await newPage()
    await p.goto(`${WEB}/tasks/${month.id}?vista=agenda`)
    const chip = p.locator('.agenda-task').filter({ hasText: task.title }).first()
    const seen = await waitFor(() => chip.isVisible(), 10000)
    check('agenda: a tarefa com prazo aparece no dia dela', !!seen)
    const expected = await rows(
      `SELECT a.id FROM "Activity" a WHERE a."monthId"=$1 AND a."parentId" IS NULL AND a."dueDate" IS NOT NULL`,
      [month.id],
    )
    const shown = await p.locator('.agenda-task').count()
    // Prazo fora do mês (raro) não entra na grade; o resto entra todo.
    // O dia do prazo é o componente UTC do ISO (a API grava meio-dia UTC), a
    // mesma leitura do card ("Hoje", "Atrasada").
    const inMonth = await rows(
      `SELECT a.id FROM "Activity" a WHERE a."monthId"=$1 AND a."parentId" IS NULL AND a."dueDate" IS NOT NULL
         AND extract(month from a."dueDate")::int = $2`,
      [month.id, monthNumber],
    )
    check('agenda: mostra todas as tarefas com prazo no mês', shown === inMonth.length, `${shown} na tela, ${inMonth.length} no mês (${expected.length} com prazo)`)
    const dayCell = await chip.evaluate((el) => el.closest('[data-date]')?.getAttribute('data-date'))
    const dueDay = new Date(task.dueDate).toISOString().slice(0, 10)
    check('agenda: no dia do prazo (mesma leitura do card)', dayCell === dueDay, `${dayCell} x ${dueDay}`)
    await chip.click()
    const opened = await waitFor(() => p.url().includes(`task=${task.id}`) && p.locator('.task-panel').isVisible(), 6000)
    check('agenda: clicar abre o painel da tarefa', !!opened, p.url().replace(WEB, ''))
    await shot(p, 'd1440-agenda-painel')
    await p.keyboard.press('Escape')
    const back = await waitFor(() => p.url().includes('vista=agenda') && !p.url().includes('task='), 4000)
    check('agenda: fechar o painel volta para a Agenda', !!back, p.url().replace(WEB, ''))
    await shot(p, 'd1440-agenda')
    // Celular: lista por dia.
    const m = await newPage({ width: 375, height: 812, mobile: true })
    await m.goto(`${WEB}/tasks/${month.id}?vista=agenda`)
    const mchip = m.locator('.agenda-task').filter({ hasText: task.title }).first()
    check('agenda 375: a tarefa aparece na lista do dia', !!(await waitFor(() => mchip.isVisible(), 10000)))
    const ovf = await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
    check('agenda 375: zero rolagem lateral', !ovf)
    const tall = await mchip.evaluate((el) => el.getBoundingClientRect().height)
    check('agenda 375: linha com alvo de 44 px', tall >= 44, String(tall))
    await shot(m, 'm375-agenda')
    check('agenda: zero erro de console', p.errors.length + m.errors.length === 0, [...p.errors, ...m.errors].join(' | '))
    await p.context().close()
    await m.context().close()
  }

  // ── Painel no celular: propriedades no topo (T2) ─────────────────────────
  if (part('painel')) {
    const before = await one(`SELECT status, position, "updatedAt" FROM "Activity" WHERE id=$1`, [task.id])
    cleanup.push(() => db.query(`UPDATE "Activity" SET status=$2, position=$3, "updatedAt"=$4 WHERE id=$1`, [task.id, before.status, before.position, before.updatedAt]))
    for (const theme of ['light', 'dark']) {
      const m = await newPage({ width: 375, height: 812, mobile: true, theme })
      await m.goto(`${WEB}/tasks/${month.id}?task=${task.id}`)
      await m.locator('.task-panel .lozenge').waitFor({ timeout: 30000 })
      await sleep(400)
      const geo = await m.evaluate(() => {
        const top = (sel) => {
          const el = document.querySelector(sel)
          return el ? Math.round(el.getBoundingClientRect().top) : null
        }
        return { lozenge: top('.task-panel .lozenge'), prazo: top('.task-panel input[aria-label="Prazo"]'), desc: top('.task-panel .block--desc'), comments: top('.task-panel .block--comments') }
      })
      check(`painel 375 (${theme}): status na primeira tela`, geo.lozenge !== null && geo.lozenge < 400, JSON.stringify(geo))
      check(`painel 375 (${theme}): prazo antes da descrição`, geo.prazo !== null && geo.desc !== null && geo.prazo < geo.desc, JSON.stringify(geo))
      check(`painel 375 (${theme}): comentários depois da descrição`, geo.comments !== null && geo.comments > geo.desc)
      await shot(m, `m375-painel-${theme}`)
      if (theme === 'light') {
        await m.locator('.task-panel .lozenge').click()
        await m.locator('[role="menuitemradio"]').filter({ hasText: 'Em andamento' }).click()
        const st = await waitFor(async () => (await one(`SELECT status FROM "Activity" WHERE id=$1`, [task.id])).status === 'IN_PROGRESS', 6000)
        check('painel 375: trocar status grava', !!st)
      }
      const wide = await m.evaluate(() => document.querySelector('.task-panel').scrollWidth > innerWidth + 1)
      check(`painel 375 (${theme}): zero rolagem lateral`, !wide)
      check(`painel 375 (${theme}): zero erro de console`, m.errors.length === 0, m.errors.join(' | '))
      await m.context().close()
    }
    // Desktop não muda: duas colunas.
    const p = await newPage()
    await p.goto(`${WEB}/tasks/${month.id}?task=${task.id}`)
    await p.locator('.task-panel .lozenge').waitFor({ timeout: 30000 })
    const cols = await p.evaluate(() => {
      const side = document.querySelector('.task-side').getBoundingClientRect()
      const main = document.querySelector('.task-main').getBoundingClientRect()
      return side.left > main.left + 200
    })
    check('painel 1440: continua em duas colunas', cols)
    await p.context().close()
  }

  // ── Board: capa, chave e .md (B1, B2, T3) ─────────────────────────────────
  if (part('board')) {
    const p = await newPage()
    await p.goto(`${WEB}/board`)
    const card = p.locator(`.card[data-id="${task.id}"]`)
    await waitFor(() => card.isVisible(), 12000)
    const cover = await waitFor(() => card.locator('.card__cover img').count(), 6000)
    check('/board: card com imagem tem capa', cover === 1)
    const src = await card.locator('.card__cover img').getAttribute('src').catch(() => '')
    const loaded = await card.locator('.card__cover img').evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false)
    check('/board: a capa carrega', loaded, src)
    await p.locator('.search-input').fill(key.toLowerCase())
    await sleep(300)
    const visible = await p.locator('.card:visible').count()
    check('/board: busca pela chave acha a tarefa (sem caixa)', visible === 1 && (await card.isVisible()), `${key}: ${visible}`)
    await p.locator('.search-input').fill('')
    const sub = await p.locator('.page-sub').innerText()
    check('/board: plural de empresa', !/empresa\(s\)/.test(sub) && /empresas?$/.test(sub.trim()), sub)
    await shot(p, 'd1440-board')
    check('/board: zero erro de console', p.errors.length === 0, p.errors.join(' | '))
    await p.context().close()
    // Mesmo card no board do mês: mesma capa.
    const q = await newPage()
    await q.goto(`${WEB}/tasks/${month.id}`)
    const mcard = q.locator(`.card[data-id="${task.id}"]`)
    await waitFor(() => mcard.isVisible(), 12000)
    check('board do mês: a mesma capa', (await mcard.locator('.card__cover img').count()) === 1)
    // "Subir .md" com uma imagem: a tela recusa antes de mandar, com a frase.
    await q.goto(`${WEB}/tasks/${month.id}?task=${task.id}`)
    await q.locator('.task-panel .lozenge').waitFor({ timeout: 30000 })
    const docPosts = []
    q.on('request', (r) => {
      if (r.method() === 'POST' && /\/doc$/.test(r.url())) docPosts.push(r.url())
    })
    await q.locator('.task-panel input[type="file"][accept*=".md"]').first().setInputFiles({ name: 'print.png', mimeType: 'image/png', buffer: PNG })
    const said = await waitFor(() => q.locator('[data-sonner-toast]').filter({ hasText: /não é markdown/i }).isVisible(), 5000)
    check('"Subir .md" com imagem: a tela explica e não envia', !!said && docPosts.length === 0, `${docPosts.length} POST`)
    check('"Subir .md" com imagem: zero erro de console', q.errors.length === 0, q.errors.join(' | '))
    await q.context().close()
    // Pela API (outro cliente lendo a imagem como texto): 400 em PT-BR, nada criado.
    const docRes = await apiCall(token, pet, 'POST', `/activity/${task.id}/doc`, { title: 'print', filename: 'print.png', content: PNG.toString('utf8') })
    const docs = await rows(`SELECT id FROM "ActivityDoc" WHERE "activityId"=$1`, [task.id])
    check('documento binário pela API: 400 com frase (não 500)', docRes.status === 400 && /texto|markdown/i.test(JSON.stringify(docRes.body)), `${docRes.status} ${JSON.stringify(docRes.body).slice(0, 160)}`)
    check('documento binário pela API: nada gravado', docs.length === 0)
  }

  // ── Meu tempo (M1, M2, M5, M8) ───────────────────────────────────────────
  if (part('tempo')) {
    const entriesBefore = (await rows(`SELECT id FROM "TimeEntry" WHERE "userId"=$1`, [nicolasId])).map((r) => r.id)
    cleanup.push(() => db.query(`DELETE FROM "TimeEntry" WHERE "userId"=$1 AND NOT (id = ANY($2))`, [nicolasId, entriesBefore]))
    await db.query(`UPDATE "TimeEntry" SET "endedAt"=now(), "durationSec"=60 WHERE "userId"=$1 AND "endedAt" IS NULL`, [nicolasId])
    const p = await newPage()
    const statementCalls = []
    p.on('request', (r) => {
      if (r.url().includes('/time/statement')) statementCalls.push(Date.now())
    })
    await p.goto(`${WEB}/time`)
    await p.locator('button:has-text("Iniciar")').first().waitFor({ timeout: 30000 })
    await p.locator('input[placeholder="No que você está trabalhando?"]').fill(`${TAG} revisar PR`)
    await p.locator('button:has-text("Iniciar")').first().click()
    await waitFor(async () => !!(await one(`SELECT id FROM "TimeEntry" WHERE "userId"=$1 AND "endedAt" IS NULL`, [nicolasId])), 6000)
    await sleep(1200)
    const beforeStop = statementCalls.length
    await p.locator('button:has-text("Parar")').first().click()
    await waitFor(async () => !(await one(`SELECT id FROM "TimeEntry" WHERE "userId"=$1 AND "endedAt" IS NULL`, [nicolasId])), 6000)
    const refetched = await waitFor(() => statementCalls.length > beforeStop, 4000)
    check('parar o timer atualiza o extrato do banco de horas (saldo acumulado)', !!refetched, `${beforeStop} -> ${statementCalls.length}`)
    // Cabeçalho do dia: maiúscula só na primeira letra.
    const dayLabels = await p.locator('.tv-group-day').allInnerTexts()
    const weird = dayLabels.filter((t) => / De /.test(t))
    check('Meu tempo: data do grupo sem "De" maiúsculo', weird.length === 0, dayLabels.slice(0, 4).join(' | '))
    // Alvos de 44 px no celular vêm depois; aqui o contraste do "Faturável".
    const bill = await p.locator('.tv-total-label--bill').first().evaluate((el) => getComputedStyle(el).color).catch(() => null)
    check('Meu tempo: "Faturável" com cor de texto legível (não o verde claro)', !!bill && bill !== 'rgb(18, 183, 106)', String(bill))
    await shot(p, 'd1440-tempo')
    // Fechamento: a linha de hoje não fica negativa antes do dia fechar.
    await p.locator('button:has-text("Fechamento")').first().click()
    await sleep(1200)
    const todayRow = p.locator('.rep-day--today, li[data-today="true"]').first()
    const hasRow = await waitFor(() => todayRow.count(), 5000)
    if (hasRow) {
      const cls = (await todayRow.locator('.rep-day-diff').getAttribute('class')) ?? ''
      check('Fechamento: hoje não aparece devendo antes de fechar', !cls.includes('rep-down'), cls)
    } else {
      check('Fechamento: linha de hoje encontrada', false)
    }
    await shot(p, 'd1440-fechamento')
    check('Meu tempo: zero erro de console', p.errors.length === 0, p.errors.join(' | '))
    await p.context().close()
    // Celular: setas do período, ações da entrada e abas com 44 px.
    const m = await newPage({ width: 375, height: 812, mobile: true })
    await m.goto(`${WEB}/time`)
    await m.locator('.tv-tab').first().waitFor({ timeout: 30000 })
    await sleep(800)
    const sizes = await m.evaluate(() => {
      const hit = (el) => {
        const r = el.getBoundingClientRect()
        const cx = r.left + r.width / 2
        const cy = r.top + r.height / 2
        const at = (x, y) => {
          const h = document.elementFromPoint(x, y)
          return h && (h === el || el.contains(h))
        }
        return at(cx - 21, cy) && at(cx + 21, cy) && at(cx, cy - 21) && at(cx, cy + 21)
      }
      const sel = ['.tv-tab', '.pp-arrow:not(:disabled)', '.tv-icon-btn']
      return sel.map((s) => {
        // A lista de entradas fica abaixo da dobra no celular: rola até o
        // primeiro controle antes de medir.
        document.querySelector(s)?.scrollIntoView({ block: 'center' })
        const els = [...document.querySelectorAll(s)].filter((e) => {
          const r = e.getBoundingClientRect()
          return r.width && r.top > 0 && r.bottom < innerHeight - 90
        })
        return { s, n: els.length, ok: els.filter(hit).length }
      })
    })
    for (const s of sizes) check(`Meu tempo 375: ${s.s} com alvo de 44 px`, s.n > 0 && s.ok === s.n, `${s.ok}/${s.n}`)
    await shot(m, 'm375-tempo')
    await m.context().close()
  }

  // ── Notas (N1 a N4) ──────────────────────────────────────────────────────
  if (part('notas')) {
    const notesBefore = (await rows(`SELECT id FROM "Note" WHERE "createdById"=$1`, [nicolasId])).map((r) => r.id)
    cleanup.push(() => db.query(`DELETE FROM "Note" WHERE "createdById"=$1 AND NOT (id = ANY($2))`, [nicolasId, notesBefore]))
    const made = await apiCall(token, pet, 'POST', '/notes', { title: `${TAG} nota`, content: '<p>Primeira linha.</p>' })
    const noteId = made.body.id
    const p = await newPage()
    await p.goto(`${WEB}/notes/${noteId}`)
    const ed = p.locator('.ProseMirror').first()
    await ed.waitFor({ timeout: 30000 })
    await sleep(500)
    // Fixar e continuar digitando: nada recarrega por cima.
    await p.locator('button[aria-label="Fixar nota"]').first().click()
    await waitFor(async () => (await one(`SELECT "isPinned" FROM "Note" WHERE id=$1`, [noteId])).isPinned, 5000)
    await ed.click()
    await p.keyboard.press('Control+End')
    await p.keyboard.type(' Depois de fixar.')
    const kept = await waitFor(async () => ((await one(`SELECT content FROM "Note" WHERE id=$1`, [noteId])).content ?? '').includes('Depois de fixar.'), 8000)
    check('nota: fixar e seguir digitando grava o texto', !!kept)
    const reloaded = await p.locator('[data-sonner-toast]').filter({ hasText: /Recarregando|editada em outro lugar/i }).count()
    check('nota: fixar não dispara conflito', reloaded === 0)
    check('nota: o texto digitado continua na tela', (await ed.innerText()).includes('Depois de fixar.'))
    // Outro aparelho grava no meio: o texto daqui fica e a pessoa escolhe.
    await db.query(`UPDATE "Note" SET content='<p>Versão do celular.</p>', "updatedAt"=now() + interval '1 second' WHERE id=$1`, [noteId])
    await ed.click()
    await p.keyboard.press('Control+End')
    await p.keyboard.type(' Texto daqui.')
    const banner = await waitFor(() => p.locator('.note-conflict').isVisible(), 8000)
    check('nota: conflito real mostra a escolha', !!banner)
    check('nota: conflito não apaga o texto daqui', (await ed.innerText()).includes('Texto daqui.'))
    const notSaved = await p.locator('.save-status, [class*="save-status"]').filter({ hasText: /^Salvo/ }).count()
    check('nota: conflito não diz "Salvo"', notSaved === 0)
    await shot(p, 'd1440-nota-conflito')
    if (banner) {
      await p.locator('.note-conflict button').filter({ hasText: 'Manter a minha' }).click()
      const mine = await waitFor(async () => ((await one(`SELECT content FROM "Note" WHERE id=$1`, [noteId])).content ?? '').includes('Texto daqui.'), 8000)
      check('nota: "Manter a minha" grava o texto daqui', !!mine)
      check('nota: escolha some depois de resolver', !(await p.locator('.note-conflict').isVisible()))
    }
    // Nova nota com outra aberta: começa limpa.
    await router(p, '/notes/new')
    await sleep(800)
    const title = await p.locator('textarea.note-title, .note-title').first().inputValue().catch(() => '?')
    const body = (await p.locator('.ProseMirror').first().innerText()).trim()
    check('nota nova com outra aberta: título vazio', title === '', JSON.stringify(title))
    check('nota nova com outra aberta: corpo vazio', body === '', JSON.stringify(body.slice(0, 60)))
    await p.keyboard.type(`${TAG} nova limpa`)
    await waitFor(async () => !!(await one(`SELECT id FROM "Note" WHERE title=$1`, [`${TAG} nova limpa`])), 8000)
    const orig = await one(`SELECT title, content FROM "Note" WHERE id=$1`, [noteId])
    check('nota nova não grava por cima da anterior', orig.title === `${TAG} nota` && orig.content.includes('Texto daqui.'), orig.title)
    check('notas: zero erro de console', p.errors.length === 0, p.errors.join(' | '))
    await p.context().close()
    // Quem não é dono não vê "Fixar".
    await apiCall(token, pet, 'POST', `/notes/${noteId}/access`, { userId: (await one(`SELECT id FROM "User" WHERE email='marcel@nevo.test'`)).id, level: 'EDIT' }).catch(() => null)
    const mtoken = await login('marcel@nevo.test')
    const mctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    await mctx.addInitScript(([t, c]) => {
      localStorage.setItem('token', t)
      localStorage.setItem('activeCompany', c)
      sessionStorage.setItem('ui.mode', 'all')
      localStorage.setItem('onboarding.completed', '1')
      localStorage.setItem('onboarding.autoShown', '1')
      localStorage.setItem('ui.idlePermissionPrompt', 'done')
    }, [mtoken, pet])
    const mp = await mctx.newPage()
    await mp.goto(`${WEB}/notes/${noteId}`)
    const opened = await waitFor(() => mp.locator('.ProseMirror').first().isVisible(), 10000)
    if (opened) check('nota compartilhada: quem não é dono não vê "Fixar"', (await mp.locator('button[aria-label="Fixar nota"], button[aria-label="Desafixar nota"]').count()) === 0)
    else check('nota compartilhada abriu para o convidado', false)
    await mctx.close()
  }

  // ── Drive (D1 a D4, D7) ──────────────────────────────────────────────────
  if (part('drive')) {
    const filesBefore = (await rows(`SELECT id FROM "DriveFile"`)).map((r) => r.id)
    const foldersBefore = (await rows(`SELECT id FROM "DriveFolder"`)).map((r) => r.id)
    cleanup.push(async () => {
      await db.query(`DELETE FROM "DriveFile" WHERE NOT (id = ANY($1))`, [filesBefore])
      await db.query(`DELETE FROM "DriveFolder" WHERE NOT (id = ANY($1))`, [foldersBefore])
    })
    const fa = (await apiCall(token, pet, 'POST', '/drive/folders', { name: `${TAG} A`, companyId: pet })).body
    const fb = (await apiCall(token, pet, 'POST', '/drive/folders', { name: `${TAG} B`, companyId: pet })).body
    const p = await newPage()
    // Cada envio demora 1,2 s: dá tempo de trocar de pasta com a fila andando.
    await p.route('**/drive/files', async (route) => {
      if (route.request().method() === 'POST') await sleep(1200)
      await route.continue()
    })
    await p.goto(`${WEB}/drive?scope=${pet}&folder=${fa.id}`)
    await p.locator('button:has-text("Enviar")').first().waitFor({ timeout: 30000 })
    await sleep(600)
    const files = [1, 2, 3, 4, 5].map((n) => ({ name: `${TAG}-${n}.txt`, mimeType: 'text/plain', buffer: Buffer.from('arquivo ' + n) }))
    await p.locator('input[type="file"]').first().setInputFiles(files)
    await sleep(300)
    await router(p, `/drive?scope=${pet}&folder=${fb.id}`)
    const all = await waitFor(async () => {
      const r = await rows(`SELECT "folderId" FROM "DriveFile" WHERE name LIKE $1`, [`${TAG}-%`])
      return r.length === 5 ? r : null
    }, 20000)
    check('Drive: os 5 arquivos subiram', !!all, String(all?.length))
    check('Drive: todos na pasta onde foram soltos (trocar de pasta no meio não muda o destino)', !!all && all.every((r) => r.folderId === fa.id), JSON.stringify((all ?? []).map((r) => r.folderId === fa.id)))
    await shot(p, 'd1440-drive-fila')
    // Erro ao listar não vira "pasta vazia".
    await p.unroute('**/drive/files')
    await p.route('**/drive/files?**', (route) => (route.request().method() === 'GET' ? route.fulfill({ status: 500, body: '{"message":"x"}' }) : route.continue()))
    await p.goto(`${WEB}/drive?scope=${pet}&folder=${fb.id}`)
    const err = await waitFor(() => p.locator('.drive-error').isVisible(), 10000)
    check('Drive: erro ao listar mostra o erro', !!err)
    check('Drive: erro ao listar não diz "pasta vazia"', (await p.locator(':text("Esta pasta está vazia"), :text("Comece seu Drive")').count()) === 0)
    await shot(p, 'd1440-drive-erro')
    await p.unroute('**/drive/files?**')
    await p.locator('.drive-error button').filter({ hasText: 'Tentar de novo' }).click()
    check('Drive: "Tentar de novo" volta a listar', !!(await waitFor(async () => !(await p.locator('.drive-error').isVisible()), 8000)))
    check('Drive: zero erro de console (fora o 500 provocado)', p.errors.filter((e) => !/500/.test(e)).length === 0, p.errors.join(' | '))
    await p.context().close()
    // Celular: sem rolagem lateral e fila acima da tab bar.
    for (const theme of ['light', 'dark']) {
      const m = await newPage({ width: 375, height: 812, mobile: true, theme })
      await m.goto(`${WEB}/drive?scope=${pet}`)
      await m.locator('button:has-text("Enviar")').first().waitFor({ timeout: 30000 })
      await sleep(900)
      const ovf = await m.evaluate(() => {
        const main = document.querySelector('main')
        return { doc: document.documentElement.scrollWidth > innerWidth + 1, main: main ? main.scrollWidth > main.clientWidth + 1 : false }
      })
      check(`Drive 375 (${theme}): zero rolagem lateral`, !ovf.doc && !ovf.main, JSON.stringify(ovf))
      await shot(m, `m375-drive-${theme}`)
      await m.context().close()
    }
  }

  // ── Roadmap (RM1, RM2, RM3) ──────────────────────────────────────────────
  if (part('roadmap')) {
    const p = await newPage()
    await p.goto(`${WEB}/roadmap`)
    await p.locator('button:has-text("Ano")').first().waitFor({ timeout: 30000 })
    await p.locator('button:has-text("Ano")').first().click()
    const summary = p.locator('.ryv-summary')
    await summary.waitFor({ timeout: 8000 })
    await sleep(800)
    const year = new Date().getFullYear()
    const expected = await one(
      `SELECT count(*)::int AS n, count(*) FILTER (WHERE status='DONE')::int AS done FROM "Activity" a
         JOIN "Month" m ON m.id=a."monthId" JOIN "Quarter" q ON q.id=m."quarterId"
        WHERE q."companyId"=$1 AND a."parentId" IS NULL AND a."dueDate" IS NOT NULL
          AND extract(year from a."dueDate")=$2`,
      [pet, year],
    )
    const text = await summary.innerText()
    const n = Number((text.match(/(\d+) com prazo/) ?? [])[1])
    check(`roadmap Ano ${year}: "com prazo" conta as tarefas com prazo no ano`, n === expected.n, `${text} | banco ${expected.n}`)
    await p.locator('button[aria-label="Ano anterior"]').first().click()
    await sleep(1500)
    const prevText = await summary.innerText()
    const prevN = Number((prevText.match(/(\d+) com prazo/) ?? [])[1])
    const prevExp = await one(
      `SELECT count(*)::int AS n FROM "Activity" a JOIN "Month" m ON m.id=a."monthId" JOIN "Quarter" q ON q.id=m."quarterId"
        WHERE q."companyId"=$1 AND a."parentId" IS NULL AND a."dueDate" IS NOT NULL
          AND extract(year from a."dueDate")=$2`,
      [pet, year - 1],
    )
    check(`roadmap Ano ${year - 1}: o resumo muda com o ano`, prevN === prevExp.n, `${prevText} | banco ${prevExp.n}`)
    await shot(p, 'd1440-roadmap-ano')
    // "N" com o foco no filtro de pessoa não abre o diálogo.
    await p.goto(`${WEB}/roadmap`)
    const trigger = p.locator('[role="combobox"]').first()
    await trigger.waitFor({ timeout: 8000 })
    await trigger.focus()
    await p.keyboard.press('n')
    await sleep(400)
    const dialog = await p.locator('[role="dialog"][aria-modal="true"]').count()
    check('roadmap: "N" no filtro não abre o diálogo de adicionar', dialog === 0)
    await p.keyboard.press('Escape')
    await p.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {})
    await p.keyboard.press('n')
    const add = await waitFor(() => p.locator('[role="dialog"][aria-modal="true"]').count(), 3000)
    check('roadmap: "N" fora do filtro continua abrindo', !!add)
    await p.keyboard.press('Escape')
    check('roadmap: zero erro de console', p.errors.length === 0, p.errors.join(' | '))
    await p.context().close()
  }

  // ── Texto e acessibilidade (D12) ─────────────────────────────────────────
  if (part('texto')) {
    const p = await newPage()
    await p.goto(`${WEB}/tasks/${month.id}?task=${task.id}`)
    await p.locator('.task-panel .lozenge').waitFor({ timeout: 30000 })
    const unnamed = await p.evaluate(() =>
      [...document.querySelectorAll('.task-panel .tiptap, .task-panel .taginput__field')].filter((el) => !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')).length,
    )
    check('painel: editor e campo de tags com nome acessível', unnamed === 0, String(unnamed))
    await p.goto(`${WEB}/time`)
    await p.locator('.tv-tab').first().waitFor({ timeout: 30000 })
    await sleep(800)
    const bar = await p.evaluate(() => [...document.querySelectorAll('[role="progressbar"]')].filter((el) => !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')).length)
    check('Meu tempo: barra de progresso com nome', bar === 0, String(bar))
    await p.context().close()
  }

  await browser.close()
  browser = null
})()
  .catch((e) => {
    console.error(e)
    check('roteiro sem exceção', false, e.message)
  })
  .finally(async () => {
    for (const fn of cleanup.reverse()) {
      try {
        await fn()
      } catch (e) {
        console.log('limpeza falhou: ' + e.message)
      }
    }
    if (browser) await browser.close().catch(() => {})
    await db.end().catch(() => {})
    const failed = results.filter((r) => !r.ok)
    console.log(`\n${results.length - failed.length}/${results.length} OK`)
    if (failed.length) {
      console.log('Falharam:\n' + failed.map((f) => f.line).join('\n'))
      process.exitCode = 1
    }
  })
