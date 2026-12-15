// Comentários (spec docs/specs/2026/q4/q4-3/central/10-comentarios.md) de ponta
// a ponta, com DUAS pessoas em dois navegadores na mesma tarefa: Nicolas e
// Marcel (e a Letícia pela API). Confere na tela e no banco.
//
// Uso (cada agente com o seu banco, API e Vite; ver README.md):
//   API=http://127.0.0.1:3681 WEB=http://localhost:5281 HARNESS_DB=wf_com PGPORT=55442 \
//   node comentarios-e2e.cjs
//   ONLY=legado,tempo-real,mencao,responder,citar,novos,editar,apagar,reacoes,anexo,rascunho,falha,markdown,celular
//   SHOTS=<pasta>  (padrão: prints/comentarios)
//
// `legado` só roda quando o banco ainda NÃO tem as colunas novas do Comment
// (a API chegando antes da migration); com elas, sai como PULADO.
//
// Cria uma tarefa própria e apaga no fim (passe ou falhe), com os comentários,
// as leituras, os avisos e os anexos dela.
const { chromium } = require('playwright-core')
const pg = require('pg')
const fs = require('fs')
const path = require('path')

const API = process.env.API ?? 'http://127.0.0.1:3681'
const WEB = process.env.WEB ?? 'http://localhost:5281'
const DB = process.env.HARNESS_DB ?? 'wf_com'
const PGPORT = process.env.PGPORT ?? '55442'
const ONLY = process.env.ONLY ?? ''
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'comentarios')
fs.mkdirSync(SHOTS, { recursive: true })
const part = (name) => !ONLY || ONLY.split(',').includes(name)

const results = []
function check(name, ok, extra = '') {
  const line = `${ok ? 'OK     ' : 'FALHOU '} ${name}${extra !== '' ? ' :: ' + String(extra).slice(0, 300) : ''}`
  results.push({ ok, line })
  console.log(line)
}
function skip(name, why) {
  console.log(`PULADO  ${name} :: ${why}`)
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function waitFor(fn, timeout = 8000, step = 100) {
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

async function call(token, company, method, url, body) {
  const r = await fetch(API + url, {
    method,
    headers: { authorization: 'Bearer ' + token, 'x-company-id': company, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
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

// PNG 2x2 válido (o print colado).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDK+mmyQAAAABJRU5ErkJggg==',
  'base64',
)

;(async () => {
  await db.connect()
  const pet = (await one(`SELECT id FROM "Company" WHERE name='PetJourney'`)).id
  const users = Object.fromEntries((await rows(`SELECT id, email FROM "User"`)).map((u) => [u.email.split('@')[0], u.id]))
  const month = await one(
    `SELECT m.id FROM "Month" m JOIN "Quarter" q ON q.id=m."quarterId" WHERE q."companyId"=$1 AND m.number=$2 AND q.year=EXTRACT(YEAR FROM now() AT TIME ZONE 'America/Sao_Paulo')::int`,
    [pet, new Date().getMonth() + 1],
  )
  const hasNewColumns = !!(await one(
    `SELECT 1 FROM information_schema.columns WHERE table_name='Comment' AND column_name='parentId'`,
  ))
  const hasReadTable = !!(await one(`SELECT 1 FROM information_schema.tables WHERE table_name='CommentRead'`))
  const tN = await login('nicolas@nevo.test')
  const tM = await login('marcel@nevo.test')
  const tL = await login('leticia@nevo.test')

  const created = await call(tN, pet, 'POST', '/activity', { title: `E2E-com conversa ${Date.now().toString(36)}`, monthId: month.id })
  const task = created.body
  check('apoio: tarefa criada', created.status === 201, created.status)
  const taskUrl = `${WEB}/tasks/${month.id}?task=${task.id}&company=${pet}&modo=all`
  const commentRows = () => rows(`SELECT * FROM "Comment" WHERE "entityId"=$1 ORDER BY "createdAt"`, [task.id])

  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  async function newPage(token, { width = 1440, height = 900, mobile = false, theme = 'light' } = {}) {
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
    page.on('pageerror', (e) => console.log('   [erro de página]', e.message.slice(0, 200)))
    return page
  }
  const article = (page, text) => page.locator('article.ci', { hasText: text }).first()
  const mainBox = (page) => page.locator('.comments-composer textarea').first()
  async function openTask(page) {
    await page.goto(taskUrl)
    await page.waitForSelector('.comments-panel .comments-composer textarea', { timeout: 25000 })
  }
  async function menu(page, art, label) {
    await art.locator('button[aria-label="Mais ações"]').click()
    const item = page.locator('[role="menuitem"]', { hasText: label })
    await item.first().waitFor({ timeout: 3000 })
    await item.first().click()
  }

  let pN, pM
  try {
    // ── Legado: a API antes da migration ────────────────────────────────────
    if (part('legado')) {
      if (hasNewColumns) skip('legado', 'o banco já tem as colunas novas')
      else {
        const c1 = await call(tN, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: 'legado: comentário de hoje' })
        check('legado: comentar funciona sem as colunas', c1.status === 201 && c1.body?.parentId === null, `${c1.status} ${JSON.stringify(c1.body).slice(0, 120)}`)
        const r1 = await call(tM, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: 'legado: resposta', parentId: c1.body?.id })
        check('legado: resposta vira comentário solto (texto não se perde)', r1.status === 201 && r1.body?.body === 'legado: resposta', r1.status)
        const list = await call(tN, pet, 'GET', `/comments?entityType=ACTIVITY&entityId=${task.id}`)
        check('legado: lista', list.status === 200 && list.body.length === 2, list.status)
        const read = await call(tM, pet, 'POST', '/comments/read', { entityType: 'ACTIVITY', entityId: task.id })
        check('legado: marcar lido responde sem cair', read.status === 200 && read.body.available === hasReadTable, JSON.stringify(read.body))
        const unread = await call(tM, pet, 'GET', '/comments/unread?entityType=ACTIVITY')
        check('legado: não lidos responde sem cair', unread.status === 200 && unread.body.available === hasReadTable, JSON.stringify(unread.body).slice(0, 120))
        const del = await call(tN, pet, 'DELETE', `/comments/${c1.body.id}`)
        check('legado: apagar é de vez (sem desfazer)', del.status === 200 && del.body.undoable === false, JSON.stringify(del.body))
        const page = await newPage(tN)
        await openTask(page)
        await mainBox(page).fill('legado: pela tela')
        await mainBox(page).press('Control+Enter')
        const shown = await waitFor(async () => (await article(page, 'legado: pela tela').count()) && !(await page.locator('.ci--sending').count()))
        check('legado: a tela comenta e confirma', !!shown)
        await page.context().close()
        await db.query(`DELETE FROM "Comment" WHERE "entityId"=$1`, [task.id])
      }
    }
    if (!hasNewColumns) {
      console.log('Sem as colunas novas: só o legado roda. Aplique o SQL da spec no banco do harness e rode de novo.')
      return
    }

    pN = await newPage(tN, { theme: 'light' })
    pM = await newPage(tM, { theme: 'dark' })
    await Promise.all([openTask(pN), openTask(pM)])

    // ── Tempo real + menção + otimista ─────────────────────────────────────
    let rootId = null
    if (part('tempo-real') || part('mencao') || part('responder') || part('citar') || part('editar') || part('reacoes')) {
      const box = mainBox(pN)
      await box.click()
      await pN.keyboard.type('@Mar')
      const option = pN.locator('.mention-option', { hasText: 'Marcel Duarte' })
      const listed = await waitFor(() => option.count(), 3000)
      check('menção: "@Mar" lista o Marcel com foto/iniciais', !!listed && (await option.locator('.person-avatar, img, span').count()) > 0)
      check('menção: lista com papel ARIA e item ativo', (await box.getAttribute('aria-expanded')) === 'true' && !!(await box.getAttribute('aria-activedescendant')))
      await pN.locator('.block--comments').screenshot({ path: path.join(SHOTS, 'd1440-claro-mencao.png') })
      await pN.keyboard.press('Enter')
      check('menção: Enter escolhe e completa o nome', (await box.inputValue()) === '@Marcel Duarte ')
      await pN.keyboard.type('reduzi para 2048 px, **testa** de novo?')
      // API lenta (1,5 s): o comentário tem que aparecer antes da resposta.
      await pN.route('**/comments', async (route) => {
        if (route.request().method() === 'POST') await sleep(1500)
        await route.continue()
      })
      const t0 = Date.now()
      await pN.keyboard.press('Control+Enter')
      const appeared = await waitFor(() => article(pN, 'reduzi para 2048').count(), 3000, 20)
      const appearedMs = Date.now() - t0
      check('otimista: aparece antes da rede (API a 1,5 s)', !!appeared && appearedMs < 600, `${appearedMs} ms`)
      check('otimista: "Enviando…" discreto e campo livre', (await pN.locator('.ci--sending').count()) === 1 && (await box.inputValue()) === '' && !(await box.isDisabled()))
      await waitFor(async () => !(await pN.locator('.ci--sending').count()), 6000)
      await pN.unroute('**/comments')
      const live = await waitFor(() => article(pM, 'reduzi para 2048').count(), 6000)
      check('tempo real: aparece sozinho para o Marcel', !!live)
      const [row] = (await commentRows()).filter((c) => c.body.includes('reduzi para 2048'))
      rootId = row?.id
      check('menção gravada só com o Marcel', JSON.stringify(row?.mentions) === JSON.stringify([users.marcel]), JSON.stringify(row?.mentions))
      check('markdown: **testa** vira negrito nos dois', (await article(pN, 'reduzi').locator('strong', { hasText: 'testa' }).count()) === 1 && (await article(pM, 'reduzi').locator('strong', { hasText: 'testa' }).count()) === 1)
      check('menção: "mencionou você" para o Marcel', (await article(pM, 'reduzi').locator('.ci-you').count()) === 1)
      check('só um comentário (otimista + socket + resposta não duplicam)', (await pN.locator('article.ci', { hasText: 'reduzi para 2048' }).count()) === 1)
    }

    // ── Aviso no sino com link que abre no comentário ──────────────────────
    if (part('mencao') && rootId) {
      const notice = await one(`SELECT type, title, link FROM "Notification" WHERE "userId"=$1 AND link LIKE $2`, [users.marcel, `%comment=${rootId}%`])
      check('aviso: menção no sino com quem e onde', notice?.type === 'COMMENT_MENTION' && /Nicolas Castela mencionou você em "E2E-com/.test(notice.title), notice?.title)
      check('aviso: link leva o comentário', !!notice && notice.link.startsWith(`/activity/${task.id}?company=${pet}&comment=${rootId}`), notice?.link)
      // Conversa longa para o comentário ficar fora da tela.
      for (let i = 1; i <= 8; i++) {
        await call(tL, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: `enchendo a conversa ${i}` })
      }
      const p2 = await newPage(tM, { height: 700, theme: 'dark' })
      await p2.goto(`${WEB}${notice.link}&modo=all`)
      const target = await waitFor(() => p2.locator(`article.ci--target[data-comment-id="${rootId}"]`).count(), 15000)
      check('link do aviso: abre a tarefa com o comentário destacado', !!target)
      await sleep(900)
      const box = await p2.locator(`article[data-comment-id="${rootId}"]`).boundingBox()
      check('link do aviso: comentário dentro da tela', !!box && box.y >= 0 && box.y + box.height <= 700, box ? `${Math.round(box.y)}..${Math.round(box.y + box.height)}` : 'sem caixa')
      await p2.screenshot({ path: path.join(SHOTS, 'd1440-escuro-link-do-aviso.png') })
      check('link do aviso: o parâmetro sai da barra', !p2.url().includes('comment='), p2.url().replace(WEB, ''))
      await sleep(2600)
      check('link do aviso: o destaque se apaga sozinho', (await p2.locator('article.ci--target').count()) === 0)
      await p2.context().close()
      await db.query(`DELETE FROM "Comment" WHERE "entityId"=$1 AND body LIKE 'enchendo a conversa%'`, [task.id])
      await Promise.all([openTask(pN), openTask(pM)])
    }

    // ── Responder ──────────────────────────────────────────────────────────
    if (part('responder') && rootId) {
      const root = article(pM, 'reduzi para 2048')
      await root.locator('button[aria-label="Responder"]').click()
      const replyBox = pM.locator('.thread-composer textarea')
      await replyBox.waitFor({ timeout: 3000 })
      check('responder: abre o campo da resposta já com o foco', await replyBox.evaluate((el) => el === document.activeElement))
      await replyBox.fill('Testei no Moto G7, agora foi')
      await replyBox.press('Control+Enter')
      const inThread = await waitFor(() => pN.locator('.thread-replies article.ci', { hasText: 'Testei no Moto G7' }).count(), 6000)
      check('responder: a resposta aparece embaixo do comentário, ao vivo', !!inThread)
      const reply = (await commentRows()).find((c) => c.body.startsWith('Testei no Moto G7'))
      check('responder: gravada com o pai', reply?.parentId === rootId, reply?.parentId)
      const replyNotice = await one(`SELECT type, title FROM "Notification" WHERE "userId"=$1 AND type='COMMENT_REPLY' AND link LIKE $2`, [users.nicolas, `%${reply?.id}%`])
      check('responder: o autor recebe "respondeu seu comentário"', /Marcel Duarte respondeu seu comentário/.test(replyNotice?.title ?? ''), replyNotice?.title)
      // Responder a uma resposta: mesmo pai e já chama quem escreveu.
      await pN.locator('.thread-replies article.ci', { hasText: 'Testei no Moto G7' }).locator('button[aria-label="Responder"]').click()
      const nBox = pN.locator('.thread-composer textarea')
      await nBox.waitFor({ timeout: 3000 })
      check('responder a uma resposta: começa com "@Marcel Duarte "', (await nBox.inputValue()) === '@Marcel Duarte ', await nBox.inputValue())
      await nBox.type('valeu, fechando')
      await nBox.press('Control+Enter')
      await waitFor(async () => (await commentRows()).some((c) => c.body.includes('valeu, fechando')))
      const second = (await commentRows()).find((c) => c.body.includes('valeu, fechando'))
      check('responder a uma resposta: vai para o mesmo pai (um nível)', second?.parentId === rootId, second?.parentId)
      // Muitas respostas: "N respostas" recolhe e abre.
      for (let i = 1; i <= 3; i++) {
        await call(tL, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: `resposta extra ${i}`, parentId: rootId })
      }
      await waitFor(() => pN.locator('.thread-replies article.ci', { hasText: 'resposta extra 3' }).count(), 6000)
      const toggle = pN.locator('.thread-toggle').first()
      check('responder: "Recolher respostas" na conversa com novidade', (await toggle.innerText()).includes('Recolher respostas'))
      await toggle.click()
      check('responder: recolhida mostra "5 respostas"', (await toggle.innerText()).includes('5 respostas') && (await pN.locator('.thread-replies article.ci').count()) === 0, await toggle.innerText())
      await toggle.click()
      check('responder: abre de novo', (await pN.locator('.thread-replies article.ci').count()) === 5)
      await pN.locator('.block--comments').screenshot({ path: path.join(SHOTS, 'd1440-claro-conversa.png') })
      await pM.locator('.block--comments').screenshot({ path: path.join(SHOTS, 'd1440-escuro-conversa.png') })
    }

    // ── Citar ──────────────────────────────────────────────────────────────
    if (part('citar')) {
      const target = pN.locator('article.ci', { hasText: 'Testei no Moto G7' }).first()
      if (await target.count()) {
        await menu(pN, target, 'Citar')
        const value = await mainBox(pN).inputValue()
        check('citar: o trecho entra no campo como citação', value.startsWith('> **Marcel Duarte:** Testei no Moto G7, agora foi'), value.slice(0, 80))
        await mainBox(pN).fill('')
        await sleep(400)
      } else skip('citar', 'sem a resposta (rode com responder)')
    }

    // ── Novos desde a última visita ────────────────────────────────────────
    if (part('novos')) {
      await sleep(2500) // o painel aberto do Marcel já marcou o que chegou
      await pM.goto(`${WEB}/tasks/${month.id}?modo=all`)
      await sleep(1200)
      await call(tL, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: 'novo 1: subi a correção' })
      await call(tL, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: 'novo 2: @Marcel Duarte confere?', mentions: [users.marcel] })
      const unread = await call(tM, pet, 'GET', '/comments/unread?entityType=ACTIVITY')
      const item = unread.body?.items?.find((i) => i.entityId === task.id)
      check('não lidos (API do board): 2 novos e com menção', item?.count === 2 && item?.mentioned === true, JSON.stringify(item))
      const scoped = await call(tM, pet, 'GET', `/comments/unread?entityType=ACTIVITY&ids=${task.id}`)
      check('não lidos: `ids` limita', scoped.body?.items?.length === 1, JSON.stringify(scoped.body).slice(0, 100))
      await openTask(pM)
      const chip = await waitFor(() => pM.locator('.comments-new-chip').innerText().catch(() => ''), 6000)
      check('novos: "2 novos" no topo', chip === '2 novos', chip)
      const divider = pM.locator('.comments-divider')
      check('novos: linha "Novos" antes do primeiro novo', (await divider.count()) === 1 && (await pM.locator('.thread', { has: divider }).locator('article.ci').first().innerText()).includes('novo 1'))
      check('novos: o seguinte com o rótulo "novo"', (await article(pM, 'novo 2').locator('.ci-new').count()) === 1)
      await pM.locator('.comments-new-chip').click()
      await sleep(600)
      const box = await article(pM, 'novo 1').boundingBox()
      check('novos: o "2 novos" leva ao primeiro', !!box && box.y > 0 && box.y < 900)
      await pM.locator('.block--comments').screenshot({ path: path.join(SHOTS, 'd1440-escuro-novos.png') })
      const after = await waitFor(async () => {
        const r = await call(tM, pet, 'GET', '/comments/unread?entityType=ACTIVITY')
        return !r.body.items.some((i) => i.entityId === task.id) && r
      }, 5000)
      check('novos: abrir marca como lido (o board zera)', !!after)
      const read = await one(`SELECT "lastReadAt" FROM "CommentRead" WHERE "userId"=$1 AND "entityId"=$2`, [users.marcel, task.id])
      check('novos: leitura gravada', !!read)
    }

    // ── Editar (só o seu) ──────────────────────────────────────────────────
    if (part('editar') && rootId) {
      // Pelo id: editando, o texto sai do corpo e vai para o campo (o `hasText` deixa de achar).
      const mine = pN.locator(`article[data-comment-id="${rootId}"]`)
      await menu(pN, mine, 'Editar')
      const editBox = mine.locator('.ci-edit textarea')
      await editBox.waitFor({ timeout: 3000 })
      await editBox.fill('@Marcel Duarte reduzi para 2048 px (e 1080 no Android), testa?')
      await editBox.press('Control+Enter')
      const edited = await waitFor(() => article(pM, '1080 no Android').locator('.ci-edited').count(), 6000)
      check('editar: "editado" aparece para os dois, ao vivo', !!edited && (await article(pN, '1080 no Android').locator('.ci-edited').count()) === 1)
      const row = await one(`SELECT "editedAt" FROM "Comment" WHERE id=$1`, [rootId])
      check('editar: editedAt gravado', !!row?.editedAt)
      // Marcel não vê Editar/Apagar no do Nicolas, e a API recusa.
      await article(pM, '1080 no Android').locator('button[aria-label="Mais ações"]').click()
      await pM.locator('[role="menuitem"]', { hasText: 'Citar' }).waitFor({ timeout: 3000 })
      const items = await pM.locator('[role="menuitem"]').allInnerTexts()
      check('editar: no comentário dos outros não há Editar nem Apagar', !items.some((t) => /Editar|Apagar/.test(t)), items.join(','))
      await pM.keyboard.press('Escape')
      const patch = await call(tM, pet, 'PATCH', `/comments/${rootId}`, { body: 'hack' })
      const del = await call(tM, pet, 'DELETE', `/comments/${rootId}`)
      const restore = await call(tM, pet, 'POST', `/comments/${rootId}/restore`)
      check('editar/apagar: a API recusa quem não é o autor (403)', patch.status === 403 && del.status === 403 && restore.status === 403, `${patch.status}/${del.status}/${restore.status}`)
    }

    // ── Apagar com Desfazer ────────────────────────────────────────────────
    if (part('apagar')) {
      await mainBox(pN).fill('este eu vou apagar')
      await mainBox(pN).press('Control+Enter')
      await waitFor(async () => (await article(pN, 'este eu vou apagar').count()) && !(await pN.locator('.ci--sending').count()))
      await waitFor(() => article(pM, 'este eu vou apagar').count(), 6000)
      const t0 = Date.now()
      await menu(pN, article(pN, 'este eu vou apagar'), 'Apagar')
      const gone = await waitFor(async () => !(await article(pN, 'este eu vou apagar').count()), 2000, 20)
      check('apagar: some na hora, sem "tem certeza?"', !!gone && Date.now() - t0 < 1500 && (await pN.locator('[role="alertdialog"]').count()) === 0)
      const toast = pN.locator('[data-sonner-toast]', { hasText: 'Comentário apagado' })
      check('apagar: toast "Comentário apagado" com "Desfazer"', !!(await waitFor(() => toast.count(), 3000)) && (await toast.locator('button', { hasText: 'Desfazer' }).count()) === 1)
      check('apagar: some para o Marcel também', !!(await waitFor(async () => !(await article(pM, 'este eu vou apagar').count()), 6000)))
      await toast.locator('button', { hasText: 'Desfazer' }).click()
      check('desfazer: volta para os dois', !!(await waitFor(() => article(pN, 'este eu vou apagar').count(), 4000)) && !!(await waitFor(() => article(pM, 'este eu vou apagar').count(), 6000)))
      const back = await one(`SELECT "deletedAt" FROM "Comment" WHERE body='este eu vou apagar' AND "entityId"=$1`, [task.id])
      check('desfazer: deletedAt limpo no banco', back && back.deletedAt === null)
      await menu(pN, article(pN, 'este eu vou apagar'), 'Apagar')
      await sleep(7000)
      const done = await one(`SELECT "deletedAt" FROM "Comment" WHERE body='este eu vou apagar' AND "entityId"=$1`, [task.id])
      check('apagar: sem desfazer, fica apagado', !!done?.deletedAt && (await article(pN, 'este eu vou apagar').count()) === 0)
    }

    // ── Reações ────────────────────────────────────────────────────────────
    if (part('reacoes') && rootId) {
      const target = pM.locator(`article[data-comment-id="${rootId}"]`)
      await target.locator('button[aria-label="Reagir"]').click()
      await pM.locator('[aria-label="Reagir com 👍"]').click()
      const mine = await waitFor(() => target.locator('.ci-reaction--mine', { hasText: '1' }).count(), 3000, 30)
      check('reação: aparece na hora, marcada como sua', !!mine)
      const live = await waitFor(() => pN.locator(`article[data-comment-id="${rootId}"] .ci-reaction`, { hasText: '👍' }).count(), 6000)
      check('reação: aparece ao vivo para o Nicolas', !!live)
    }

    // ── Print e arquivo no comentário ──────────────────────────────────────
    if (part('anexo')) {
      const toastsBefore = await pN.locator('[data-sonner-toast]', { hasText: 'anexado à tarefa' }).count()
      await mainBox(pN).click()
      await pN.evaluate((b64) => {
        const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
        const dt = new DataTransfer()
        dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }))
        document.querySelector('.comments-composer textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
      }, PNG.toString('base64'))
      const chip = await waitFor(() => pN.locator('.comments-composer .composer-file img').count(), 8000)
      check('anexo: Ctrl+V do print vira arquivo do comentário (miniatura)', !!chip)
      const prints = await rows(`SELECT id FROM "Attachment" WHERE "activityId"=$1 AND filename LIKE 'Captura%'`, [task.id])
      check('anexo: o print NÃO vai para a tarefa por fora (um arquivo só, sem o aviso da tarefa)', prints.length === 1 && (await pN.locator('[data-sonner-toast]', { hasText: 'anexado à tarefa' }).count()) === toastsBefore, prints.length)
      // Arrastar um arquivo e tirar antes de enviar (sai da tarefa também).
      await pN.evaluate(() => {
        const dt = new DataTransfer()
        dt.items.add(new File(['log do crash'], 'crash.txt', { type: 'text/plain' }))
        const form = document.querySelector('.comments-composer')
        form.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }))
        form.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
      })
      const txt = await waitFor(() => pN.locator('.comments-composer .composer-file', { hasText: 'crash.txt' }).count(), 8000)
      check('anexo: arrastar põe o arquivo no comentário', !!txt)
      await pN.locator('.comments-composer button[aria-label="Tirar crash.txt"]').click()
      const removed = await waitFor(async () => !(await one(`SELECT 1 FROM "Attachment" WHERE "activityId"=$1 AND filename LIKE '%crash%'`, [task.id])), 5000)
      check('anexo: tirar antes de enviar apaga da tarefa', !!removed)
      await mainBox(pN).fill('segue o print do recorte')
      await mainBox(pN).press('Control+Enter')
      const thumb = await waitFor(() => article(pM, 'segue o print').locator('.ci-thumb img').count(), 8000)
      check('anexo: o comentário chega com a miniatura (ao vivo)', !!thumb)
      const row = (await commentRows()).find((c) => c.body === 'segue o print do recorte')
      const att = row?.attachmentIds?.[0] ? await one(`SELECT filename, "activityId" FROM "Attachment" WHERE id=$1`, [row.attachmentIds[0]]) : null
      check('anexo: comentário guarda o id do anexo da tarefa', !!att && att.activityId === task.id && /^Captura .*\.png$/.test(att.filename), att?.filename)
      await article(pM, 'segue o print').locator('.ci-thumb').click()
      const viewer = await waitFor(() => pM.locator('[role="dialog"] img').count(), 4000)
      check('anexo: clicar abre o visualizador', !!viewer)
      await pM.keyboard.press('Escape')
      // Id de anexo de outra tarefa é ignorado.
      const otherTask = await one(`SELECT a.id FROM "Attachment" a WHERE a."activityId" <> $1 LIMIT 1`, [task.id])
      if (otherTask) {
        const forged = await call(tM, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: 'forjado', attachmentIds: [otherTask.id] })
        check('anexo: id de outra tarefa não entra', forged.status === 201 && forged.body.attachments.length === 0, JSON.stringify(forged.body?.attachments))
      }
    }

    // ── Rascunho ───────────────────────────────────────────────────────────
    if (part('rascunho')) {
      await mainBox(pN).fill('rascunho que não pode sumir')
      await sleep(500)
      await pN.keyboard.press('Escape')
      await sleep(600)
      await openTask(pN)
      check('rascunho: volta ao reabrir a tarefa', (await mainBox(pN).inputValue()) === 'rascunho que não pode sumir')
      await pN.reload()
      await pN.waitForSelector('.comments-composer textarea', { timeout: 25000 })
      check('rascunho: volta depois de recarregar', (await mainBox(pN).inputValue()) === 'rascunho que não pode sumir')
      await mainBox(pN).fill('')
      await sleep(500)
    }

    // ── Falha e reenvio ────────────────────────────────────────────────────
    if (part('falha')) {
      await pN.route('**/comments', (route) => (route.request().method() === 'POST' ? route.abort('failed') : route.continue()))
      await mainBox(pN).fill('vai falhar e voltar')
      await mainBox(pN).press('Control+Enter')
      const failed = await waitFor(() => pN.locator('article.ci--failed', { hasText: 'vai falhar e voltar' }).count(), 5000)
      check('falha: fica "Não foi enviado" com "Tentar de novo"', !!failed && (await pN.locator('article.ci--failed button', { hasText: 'Tentar de novo' }).count()) === 1)
      await pN.unroute('**/comments')
      await pN.locator('article.ci--failed button', { hasText: 'Tentar de novo' }).click()
      const ok = await waitFor(async () => !(await pN.locator('article.ci--failed').count()) && !(await pN.locator('.ci--sending').count()), 6000)
      const count = (await commentRows()).filter((c) => c.body === 'vai falhar e voltar').length
      check('falha: "Tentar de novo" envia uma vez só', !!ok && count === 1, count)
    }

    // ── Markdown leve e prévia ─────────────────────────────────────────────
    if (part('markdown')) {
      const text = 'Passos:\n- abrir a câmera\n- recortar com `cropper.ts`\n\n[doc](https://nevo.app/doc) e [x](javascript:alert(1))'
      await mainBox(pN).fill(text)
      await pN.locator('.comments-composer .tool--preview').click()
      const prev = pN.locator('.comments-composer .composer-preview')
      check('prévia: mostra a lista e o código como vai sair', (await prev.locator('li').count()) === 2 && (await prev.locator('code', { hasText: 'cropper.ts' }).count()) === 1)
      await pN.locator('.comments-composer .tool--preview').click()
      await mainBox(pN).press('Control+Enter')
      const art = article(pM, 'abrir a câmera')
      await waitFor(() => art.count(), 6000)
      check('markdown: lista, código e link seguro', (await art.locator('ul li').count()) === 2 && (await art.locator('code', { hasText: 'cropper.ts' }).count()) === 1 && (await art.locator('a[href="https://nevo.app/doc"][target="_blank"][rel*="noopener"]').count()) === 1)
      check('markdown: link javascript: vira texto', (await art.locator('a[href^="javascript"]').count()) === 0)
    }

    // ── Celular ────────────────────────────────────────────────────────────
    if (part('celular')) {
      if (!(await commentRows()).length) {
        await call(tN, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: '@Marcel Duarte testa no **Moto G7**?', mentions: [users.marcel] })
        await call(tL, pet, 'POST', '/comments', { entityType: 'ACTIVITY', entityId: task.id, body: 'Subi o recorte novo.' })
      }
      for (const theme of ['claro', 'escuro']) {
        const p = await newPage(tM, { width: 375, height: 812, mobile: true, theme: theme === 'claro' ? 'light' : 'dark' })
        await openTask(p)
        await p.locator('.comments-panel').scrollIntoViewIfNeeded()
        await sleep(600)
        const geo = await p.evaluate(() => {
          const send = document.querySelector('.comments-composer .composer-send')
          const list = document.querySelector('.comments-list')
          return {
            scrollW: document.documentElement.scrollWidth,
            send: send ? Math.round(send.getBoundingClientRect().height) : 0,
            listMax: list ? getComputedStyle(list).maxHeight : 'none',
            listOverflow: list ? getComputedStyle(list).overflowY : 'visible',
          }
        })
        check(`375 (${theme}): sem rolagem lateral`, geo.scrollW <= 375, geo.scrollW)
        check(`375 (${theme}): sem rolagem dentro da rolagem`, geo.listMax === 'none' && geo.listOverflow === 'visible', `${geo.listMax}/${geo.listOverflow}`)
        check(`375 (${theme}): botão de enviar com 44 px`, geo.send >= 44, geo.send)
        await p.screenshot({ path: path.join(SHOTS, `m375-${theme}.png`) })
        // Responder no celular: o campo abre e a tab bar não cobre.
        const first = p.locator('article.ci').first()
        await first.locator('button[aria-label="Responder"]').tap()
        await p.locator('.thread-composer textarea').waitFor({ timeout: 3000 })
        await p.screenshot({ path: path.join(SHOTS, `m375-${theme}-responder.png`) })
        await p.context().close()
      }
    }
  } catch (err) {
    console.log(String(err.message ?? err).slice(0, 2000))
    check('roteiro sem exceção', false, (err.message ?? String(err)).split(String.fromCharCode(10))[0])
  } finally {
    await browser.close()
    // Devolve o banco: comentários, leituras, avisos e a tarefa (anexos em cascata).
    await db.query(`DELETE FROM "Comment" WHERE "entityId"=$1`, [task.id])
    if (hasReadTable) await db.query(`DELETE FROM "CommentRead" WHERE "entityId"=$1`, [task.id])
    await db.query(`DELETE FROM "Notification" WHERE link LIKE $1`, [`%${task.id}%`])
    await db.query(`DELETE FROM "FeedEvent" WHERE "entityId"=$1`, [task.id])
    await db.query(`DELETE FROM "Activity" WHERE id=$1`, [task.id])
    await db.end()
    const failed = results.filter((r) => !r.ok)
    console.log(`\n${results.length - failed.length}/${results.length} OK`)
    if (failed.length) {
      console.log('Falhas:\n' + failed.map((f) => f.line).join('\n'))
      process.exitCode = 1
    }
  }
})()
