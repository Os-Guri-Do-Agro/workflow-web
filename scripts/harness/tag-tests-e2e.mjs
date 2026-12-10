// Teste por plataforma a partir das TAGS, de ponta a ponta contra a API real:
// - tag nova nasce com a sugestão pelo nome (app -> iOS e Android, api -> nada);
// - card em "Em teste" mostra só o que as tags pedem; sem tag, nenhuma faixa;
// - Revisados: a API recusa só pelo que falta das tags (409 com a frase), e
//   libera tarefa sem tag ou só com "api";
// - painel da tarefa: o checklist pedido, de onde vem, e a frase quando não pede;
// - Configurações > Tags: ligar Web na tag app grava e o card passa a pedir Web;
// - formulário de criação: a dica das tags diz o que a tarefa vai pedir.
// Apaga as tarefas que cria e devolve a tag app como estava.
//
// Pré: API (3671) e Vite (5199) do harness, banco com a migration
// 20261201120000_tag_test_platforms aplicada.
// Uso: node tag-tests-e2e.mjs   (env: WEB, API, HARNESS_DB, SHOTS)
import { chromium } from 'playwright-core'
import { mkdirSync, readFileSync } from 'node:fs'

const WEB = process.env.WEB ?? 'http://localhost:5199'
const API = process.env.API ?? 'http://127.0.0.1:3671'
const DB = process.env.HARNESS_DB ?? 'wf_tg'
const SHOTS = process.env.SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const RUN = String(Date.now()).slice(-5)

let ok = 0
let fail = 0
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
const headers = {
  Authorization: `Bearer ${login.accessToken}`,
  'x-company-id': company,
  'content-type': 'application/json',
}
const call = async (method, path, body) => {
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  let data = null
  try {
    data = await res.json()
  } catch {
    /* sem corpo */
  }
  return { status: res.status, data }
}

const quarters = (await call('GET', `/company/${company}/quarters`)).data
const nowMonth = new Date().getMonth() + 1
let monthId = null
for (const q of quarters) for (const m of q.months ?? []) if (m.number === nowMonth) monthId = m.id

const created = []
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' })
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

let appTag = null
let appBefore = null
try {
  console.log('\n── Tags: sugestão pelo nome')
  const novaApp = await call('POST', '/tag', { name: `App ${RUN}` })
  const novaApi = await call('POST', '/tag', { name: `api-${RUN}` })
  check('tag nova "App …" nasce pedindo iOS e Android', JSON.stringify(novaApp.data?.testPlatforms) === '["IOS","ANDROID"]', novaApp.data)
  check('tag nova "api-…" nasce sem teste', JSON.stringify(novaApi.data?.testPlatforms) === '[]', novaApi.data)
  // O seed padrão do harness não traz as tags de plataforma: cria as que faltam
  // (o banco do harness é descartável; o resto do roteiro devolve a "app" como achou).
  const antes = (await call('GET', '/tag?limit=200')).data ?? []
  for (const slug of ['app', 'web', 'api']) {
    if (!antes.some((t) => t.slug === slug)) await call('POST', '/tag', { name: slug })
  }
  const catalogo = (await call('GET', '/tag?limit=200')).data
  appTag = catalogo.find((t) => t.slug === 'app')
  const webTag = catalogo.find((t) => t.slug === 'web')
  const apiTag = catalogo.find((t) => t.slug === 'api')
  appBefore = appTag?.testPlatforms
  check('catálogo traz as plataformas (app, web, api)', !!appTag && !!webTag && !!apiTag && Array.isArray(appTag.testPlatforms))

  console.log('\n── Tarefas em "Em teste"')
  const nova = async (title, tagIds) => {
    const r = await call('POST', '/activity', { title, monthId, status: 'IN_TESTING', tagIds })
    if (r.data?.id) created.push(r.data.id)
    return r.data
  }
  const tApp = await nova(`App ${RUN}`, [appTag.id])
  const tSem = await nova(`Sem tag ${RUN}`, [])
  const tApi = await nova(`Só api ${RUN}`, [apiTag.id])
  const tTodas = await nova(`App e web ${RUN}`, [appTag.id, webTag.id])
  check('quatro tarefas criadas em Em teste', [tApp, tSem, tApi, tTodas].every((t) => t?.status === 'IN_TESTING'))

  await page.goto(`${WEB}/tasks/${monthId}`)
  await page.getByText(`App ${RUN}`, { exact: true }).first().waitFor({ timeout: 20000 })
  const card = (title) => page.locator('article', { has: page.getByText(title, { exact: true }) }).first()
  const chips = async (title) =>
    (await card(title).locator('.tpc__label').allTextContents()).map((t) => t.trim())
  check('card "app": só iOS e Android', JSON.stringify(await chips(`App ${RUN}`)) === '["iOS","Android"]', await chips(`App ${RUN}`))
  check('card sem tag: sem faixa de teste', (await card(`Sem tag ${RUN}`).locator('.tpc').count()) === 0)
  check('card só "api": sem faixa de teste', (await card(`Só api ${RUN}`).locator('.tpc').count()) === 0)
  check('card "app" + "web": as três', JSON.stringify(await chips(`App e web ${RUN}`)) === '["Web","iOS","Android"]', await chips(`App e web ${RUN}`))
  await shot('1-board')

  console.log('\n── Revisados na API')
  const semTag = await call('PATCH', `/activity/${tSem.id}/status`, { status: 'REVIEWED' })
  check('sem tag: vai para Revisados', semTag.status === 200, semTag)
  const soApi = await call('PATCH', `/activity/${tApi.id}/status`, { status: 'REVIEWED' })
  check('só "api": vai para Revisados', soApi.status === 200, soApi)
  const recusa = await call('PATCH', `/activity/${tApp.id}/status`, { status: 'REVIEWED' })
  check('"app" sem teste: 409', recusa.status === 409, recusa.status)
  check('frase pede só iOS e Android', recusa.data?.message === 'Marque o teste em iOS e Android antes de mover para Revisados', recusa.data?.message)
  await call('PATCH', `/activity/${tApp.id}/test-check`, { platform: 'IOS', checked: true })
  await call('PATCH', `/activity/${tApp.id}/test-check`, { platform: 'ANDROID', checked: true })
  const libera = await call('PATCH', `/activity/${tApp.id}/status`, { status: 'REVIEWED' })
  check('"app" com iOS e Android marcados: vai sem precisar de Web', libera.status === 200, libera)

  console.log('\n── Painel da tarefa')
  await page.goto(`${WEB}/tasks/${monthId}?task=${tTodas.id}`)
  const panel = page.locator('[role="dialog"]')
  await panel.locator('.tpf').waitFor({ timeout: 15000 })
  const linhas = (await panel.locator('.tpf__name').allInnerTexts()).map((t) => t.trim())
  check('painel: as três linhas (app + web)', JSON.stringify(linhas) === '["Web","iOS","Android"]', linhas)
  const fonte = await panel.locator('.checks-source').innerText()
  check('painel diz de onde vem', /app \(iOS e Android\)/i.test(fonte) && /web \(Web\)/i.test(fonte), fonte)
  check('painel com atalho para ajustar', await panel.getByRole('link', { name: 'Ajustar nas tags' }).isVisible())
  await shot('2-painel')

  const tSem2 = await nova(`Sem tag 2 ${RUN}`, [])
  await page.goto(`${WEB}/tasks/${monthId}?task=${tSem2.id}`)
  await page.locator('[role="dialog"] .checks-none').waitFor({ timeout: 15000 })
  check('painel sem tag: frase no lugar do checklist', (await page.locator('[role="dialog"] .tpf').count()) === 0)

  console.log('\n── Configurações > Tags')
  await page.goto(`${WEB}/settings#tags`)
  const row = page.locator('.tts-row', { has: page.locator('.tag', { hasText: /^app$/i }) }).first()
  await row.waitFor({ timeout: 15000 })
  const ligadas = async () =>
    (await row.locator('.tts-platform.is-on').allInnerTexts()).map((t) => t.trim())
  check('linha "app" com iOS e Android ligados', JSON.stringify(await ligadas()) === '["iOS","Android"]', await ligadas())
  await row.getByRole('button', { name: /Web \(navegador\) para a tag app$/i }).click()
  await page.waitForTimeout(800)
  const depois = (await call('GET', '/tag?q=app&limit=200')).data.find((t) => t.slug === 'app')
  check('ligar Web na tag app grava', JSON.stringify(depois?.testPlatforms) === '["WEB","IOS","ANDROID"]', depois?.testPlatforms)
  await shot('3-config')
  const tApp2 = await nova(`App depois ${RUN}`, [appTag.id])
  await page.goto(`${WEB}/tasks/${monthId}`)
  await page.getByText(`App depois ${RUN}`, { exact: true }).first().waitFor({ timeout: 20000 })
  check('card "app" agora pede as três', JSON.stringify(await chips(`App depois ${RUN}`)) === '["Web","iOS","Android"]', await chips(`App depois ${RUN}`))
  void tApp2

  console.log('\n── Criação: dica das tags')
  await call('PATCH', `/tag/${appTag.id}`, { testPlatforms: appBefore })
  await page.goto(`${WEB}/tasks/${monthId}`)
  await page.getByRole('button', { name: 'Nova tarefa' }).first().click()
  await page.locator('.form-card').waitFor()
  const dica = page.locator('.form-card .field-hint', { hasText: /Revisados|vai pedir|pede teste/ }).first()
  check('sem tag: avisa que não pede teste', (await dica.innerText()).includes('Sem tag, a tarefa vai para Revisados sem teste de plataforma'), await dica.innerText())
  await page.locator('.form-card input[placeholder="Adicionar tag..."]').fill('app')
  const opcao = page.locator('[role="option"]', { has: page.locator('.tag', { hasText: /^app$/i }) }).first()
  await opcao.waitFor({ timeout: 10000 })
  check('sugestão de tag mostra os ícones do teste', (await opcao.locator('.taginput__tests svg').count()) === 2)
  await opcao.click()
  await page.waitForTimeout(300)
  check('com "app": vai pedir iOS e Android', /Em teste, vai pedir teste em iOS e Android, pela tag app\./i.test(await dica.innerText()), await dica.innerText())
  await shot('4-criacao')

  check('nenhum erro de JS', errors.length === 0, errors)
} catch (e) {
  fail++
  console.log('  FALHA (exceção)', e.message.split('\n')[0])
  await shot('erro')
} finally {
  for (const id of created) await call('DELETE', `/activity/${id}`)
  if (appTag && appBefore) await call('PATCH', `/tag/${appTag.id}`, { testPlatforms: appBefore })
  console.log(`\n  limpeza: ${created.length} tarefas apagadas, tag app devolvida`)
  await browser.close()
}
console.log(`\n${ok} ok, ${fail} falha(s)`)
process.exit(fail ? 1 : 0)
