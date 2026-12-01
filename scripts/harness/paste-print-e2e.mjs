// Colar print na tarefa, de ponta a ponta contra a API real do harness:
// - criação: Ctrl+V com o cursor na descrição e no título vira anexo (com
//   miniatura); texto + imagem (células do Excel) cola o TEXTO; botão
//   "Colar print" (API assíncrona da área de transferência); a tarefa nasce
//   com os anexos no servidor;
// - painel da tarefa: Ctrl+V na descrição sobe como anexo e avisa; o texto da
//   descrição não muda;
// - página da tarefa com o modal da subtarefa aberto: o print vai só para a
//   subtarefa, não para a tarefa de trás.
// Apaga a tarefa criada no fim.
//
// Pré: Postgres do harness, fake-storage (54329), API (3671) e Vite (5199).
// Uso: node paste-print-e2e.mjs   (env: WEB, API, HARNESS_DB, SHOTS)
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'

const WEB = process.env.WEB ?? 'http://localhost:5199'
const API = process.env.API ?? 'http://127.0.0.1:3671'
const DB = process.env.HARNESS_DB ?? 'wf_bk'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const TITLE = `Print colado ${String(Date.now()).slice(-6)}`
const SUBTASK = 'Conferir o print'
const CAPTURA = /^Captura \d{4}-\d{2}-\d{2} \d{6}(-\d+)?\.png$/

let ok = 0
let fail = 0
let skipped = 0
const check = (label, cond, extra) => {
  if (cond) {
    ok++
    console.log(`  OK    ${label}`)
  } else {
    fail++
    console.log(`  FALHA ${label}`, extra ?? '')
  }
}

const seed = JSON.parse(readFileSync(new URL(`./seed-out.${DB}.json`, import.meta.url)))
const company = seed.companies.pet
const login = await fetch(`${API}/auth/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'nicolas@nevo.test', password: 'nevo1234' }),
}).then((r) => r.json())
const auth = { Authorization: `Bearer ${login.accessToken}`, 'x-company-id': company }
const getJson = (path) => fetch(`${API}${path}`, { headers: auth }).then((r) => r.json())

const quarters = await getJson(`/company/${company}/quarters`)
const nowMonth = new Date().getMonth() + 1
let monthId = null
for (const q of quarters) for (const m of q.months ?? []) if (m.number === nowMonth) monthId = m.id
if (!monthId) throw new Error('mês atual não encontrado no seed')

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB })
await ctx.addInitScript(([t, c]) => {
  localStorage.setItem('token', t)
  localStorage.setItem('activeCompany', c)
  localStorage.setItem('ui.theme', 'dark')
  localStorage.setItem('onboarding.autoShown', '1')
  localStorage.setItem('onboarding.completed', '1')
  localStorage.setItem('ui.idlePermissionPrompt', 'done')
}, [login.accessToken, company])
const page = await ctx.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const shot = async (name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` })

/**
 * Dispara um `paste` sintético no elemento (o Chromium aceita o DataTransfer
 * no construtor do ClipboardEvent): `image` põe um PNG de verdade, desenhado
 * num canvas; `text` põe texto junto (o caso do Excel).
 */
async function paste(selector, { image = false, text = '' } = {}) {
  await page.evaluate(
    async ([sel, withImage, txt]) => {
      const el = document.querySelector(sel)
      if (!el) throw new Error(`sem alvo: ${sel}`)
      el.focus?.()
      const dt = new DataTransfer()
      if (withImage) {
        const canvas = document.createElement('canvas')
        canvas.width = 160
        canvas.height = 90
        const g = canvas.getContext('2d')
        g.fillStyle = '#2dd4bf'
        g.fillRect(0, 0, 160, 90)
        g.fillStyle = '#111'
        g.fillRect(20, 20, 60, 30)
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'))
        dt.items.add(new File([blob], 'image.png', { type: 'image/png' }))
      }
      if (txt) dt.setData('text/plain', txt)
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    },
    [selector, image, text],
  )
  await page.waitForTimeout(400)
}

async function findTask() {
  const board = await getJson(`/month/${monthId}/board`)
  const all = JSON.stringify(board)
  const m = all.match(new RegExp(`"id":"(c[a-z0-9]{20,})","title":"${TITLE}"`))
  return m?.[1] ?? null
}

const activity = (id) => getJson(`/activity/${id}`)
const names = (a) => (a.attachments ?? []).map((x) => x.filename ?? '')

let taskId = null
try {
  console.log('\n── Criação da tarefa')
  await page.goto(`${WEB}/tasks/${monthId}`)
  await page.getByRole('button', { name: 'Nova tarefa' }).first().click()
  await page.locator('.form-card').waitFor()
  const form = '.form-card'
  const desc = `${form} .task-desc .ProseMirror`
  const title = `${form} textarea[placeholder="O que precisa ser feito?"]`
  const files = page.locator(`${form} .file-list li`)

  check('dica do Ctrl+V visível no formulário', await page.getByText(/Tirou um print\? Aperte (Ctrl\+V|⌘V)/).isVisible())
  check('botão "Colar print" ao lado do seletor', await page.locator(`${form} .file-row`).getByRole('button', { name: 'Colar print' }).isVisible())

  await page.locator(desc).click()
  await paste(desc, { image: true })
  check('print colado na DESCRIÇÃO vira anexo', (await files.count()) === 1)
  const first = (await files.first().locator('.file-name').innerText()).trim()
  check('nome "Captura <data hora>.png"', CAPTURA.test(first), first)
  check('com miniatura', await files.first().locator('img.file-thumb').isVisible())
  check('descrição continua vazia', (await page.locator(desc).innerText()).trim() === '')
  check('aviso de anexado', await page.getByText(/anexado/).first().isVisible())

  await paste(desc, { image: true, text: 'Célula A\tCélula B' })
  check('texto + imagem (Excel) na descrição: NÃO anexa', (await files.count()) === 1)
  check('texto + imagem (Excel) na descrição: cola o texto', (await page.locator(desc).innerText()).includes('Célula A'))

  await page.locator(title).fill('')
  await paste(title, { image: true })
  check('print colado no TÍTULO vira anexo', (await files.count()) === 2)
  check('título não recebe nada', (await page.locator(title).inputValue()) === '')

  await paste(title, { text: 'só texto' })
  check('texto puro não vira anexo', (await files.count()) === 2)

  // Botão: escreve um PNG na área de transferência e clica.
  const wrote = await page.evaluate(async () => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 80
      canvas.height = 60
      canvas.getContext('2d').fillRect(0, 0, 80, 60)
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'))
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      return true
    } catch (e) {
      return String(e)
    }
  })
  if (wrote === true) {
    await page.locator(`${form} .file-row`).getByRole('button', { name: 'Colar print' }).click()
    await page.waitForTimeout(600)
    check('botão "Colar print" anexa a imagem copiada', (await files.count()) === 3)
  } else {
    skipped++
    console.log(`  PULADO botão com imagem (navegador sem escrita na área de transferência: ${wrote})`)
  }
  await page.evaluate(() => navigator.clipboard.writeText('só texto').catch(() => undefined))
  const before = await files.count()
  await page.locator(`${form} .file-row`).getByRole('button', { name: 'Colar print' }).click()
  await page.waitForTimeout(500)
  check('botão sem imagem copiada: explica o que fazer', await page.locator(`${form} .field-err`).innerText().then((t) => /Não tem imagem copiada/.test(t)).catch(() => false))
  check('botão sem imagem copiada: não anexa nada', (await files.count()) === before)
  await shot('1-criacao')

  // Remover um anexo libera a miniatura e some da lista.
  await files.nth(1).getByRole('button', { name: /Remover/ }).click()
  check('remover um print', (await files.count()) === before - 1)
  const expected = await files.count()

  await page.locator(title).fill(TITLE)
  await page.locator(`${form} input[placeholder="Digite um passo e tecle Enter"]`).fill(SUBTASK)
  await page.keyboard.press('Enter')
  await page.locator(`${form} .btn-primary`).click()
  await page.locator('.form-card').waitFor({ state: 'detached', timeout: 20000 })
  for (let i = 0; i < 20 && !taskId; i++) {
    taskId = await findTask()
    if (!taskId) await page.waitForTimeout(500)
  }
  check('tarefa criada', !!taskId)
  let created = taskId ? await activity(taskId) : {}
  for (let i = 0; i < 20 && (created.attachments ?? []).length < expected; i++) {
    await page.waitForTimeout(500)
    created = await activity(taskId)
  }
  const createdNames = names(created)
  check(`tarefa nasce com os ${expected} prints anexados`, createdNames.length === expected, createdNames)
  check('com o nome "Captura ..."', createdNames.length > 0 && createdNames.every((n) => CAPTURA.test(n)), createdNames)

  console.log('\n── Painel da tarefa')
  await page.goto(`${WEB}/tasks/${monthId}?task=${taskId}`)
  const panelDesc = '[role="dialog"] .task-desc .ProseMirror'
  await page.locator(panelDesc).waitFor()
  check('painel com o botão "Colar print" nos anexos', await page.locator('[role="dialog"] .files__paste').getByRole('button', { name: 'Colar print' }).isVisible())
  const descBefore = (await page.locator(panelDesc).innerText()).trim()
  await page.locator(panelDesc).click()
  await paste(panelDesc, { image: true })
  await page.getByText(/anexado à tarefa/).first().waitFor({ timeout: 15000 })
  check('aviso "anexado à tarefa"', true)
  let after = await activity(taskId)
  check('print da descrição subiu como anexo', names(after).length === expected + 1, names(after))
  check('descrição do painel não mudou', (await page.locator(panelDesc).innerText()).trim() === descBefore)
  await shot('2-painel')

  console.log('\n── Modal da subtarefa por cima da tarefa')
  const subtaskId = (after.subtasks ?? after.children ?? []).find((s) => s.title === SUBTASK)?.id
  if (!subtaskId) {
    skipped++
    console.log('  PULADO subtarefa não encontrada na resposta', Object.keys(after))
  } else {
    await page.goto(`${WEB}/tasks/${monthId}/${taskId}`)
    await page.getByText(SUBTASK).first().click()
    await page.locator('[role="dialog"] .files').waitFor({ timeout: 15000 })
    await paste('[role="dialog"] .files', { image: true })
    await page.getByText(/anexado à tarefa/).first().waitFor({ timeout: 15000 })
    await page.waitForTimeout(800)
    const parent = await activity(taskId)
    const sub = await activity(subtaskId)
    check('print foi para a subtarefa', names(sub).length === 1, names(sub))
    check('a tarefa de trás NÃO recebeu o print', names(parent).length === expected + 1, names(parent))
    await shot('3-subtarefa')
  }

  check('nenhum erro de JS', errors.length === 0, errors)
} catch (e) {
  fail++
  console.log('  FALHA (exceção)', e.message.split('\n')[0])
  await shot('erro')
} finally {
  if (taskId) {
    const del = await fetch(`${API}/activity/${taskId}`, { method: 'DELETE', headers: auth })
    console.log(`\n  limpeza: tarefa ${del.ok ? 'apagada' : `não apagada (${del.status})`}`)
  }
  await browser.close()
}
console.log(`\n${ok} ok, ${fail} falha(s)${skipped ? `, ${skipped} pulado(s)` : ''}`)
process.exit(fail ? 1 : 0)
