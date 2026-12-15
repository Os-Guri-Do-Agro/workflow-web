// Prévia de link (og) do agendamento: a regra ESTÁTICA da Vercel (spec
// central/03, C15). A Vercel não roda `has` no `vercel dev` nem no Vite, então
// a prova local é estrutural: lê o vercel.json de verdade e confere que
//   1. as regras de robô vêm ANTES do catch-all do SPA;
//   2. só existem em /agendar/:slug e /agendar/:slug/:eventSlug;
//   3. a expressão do user-agent pega os robôs de prévia e NÃO pega navegador
//      (Chrome, Safari, Firefox, Edge, navegadores internos do Facebook,
//      Instagram, LinkedIn e WhatsApp);
//   4. `?abrir=1` (o link do HTML da prévia) passa direto para o SPA;
//   5. o frame só fica liberado em /agendar/* (o resto segue SAMEORIGIN).
// Com API=http://127.0.0.1:3671 no ar, confere também o HTML da prévia que a
// API devolve (o destino das regras), com o slug de AGENDA_SLUG.
//
// Uso: node --test scripts/harness/booking-og-vercel.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'))
const API_DEST = 'https://srhub.up.railway.app/public/booking/og/'

const BOTS = [
  'WhatsApp/2.23.20.0 A',
  'WhatsApp/2.2343.2 i',
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  'Mozilla/5.0 (compatible; Facebot/1.0)',
  'Twitterbot/1.0',
  'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
  'TelegramBot (like TwitterBot)',
  'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
  'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  // iMessage se apresenta como o robô do Facebook e do X.
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
]

const PEOPLE = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  'Mozilla/5.0 (Linux; Android 14; SM-S911B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  // Navegadores internos (a pessoa tocou no link dentro do app).
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/490.0.0.40.107;FBBV/123]',
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Instagram 359.0.0.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.30.1',
]

/** Fonte da Vercel (path-to-regexp simples) como RegExp ancorada. */
function sourceRegex(source) {
  const body = source
    .replace(/:(\w+)/g, '([^/]+)')
  return new RegExp(`^${body}$`)
}

const rewrites = vercel.rewrites
const botRules = rewrites.filter((r) => r.has)
const catchAllIndex = rewrites.findIndex((r) => r.destination === '/index.html')

test('as regras de robô vêm antes do catch-all do SPA', () => {
  assert.equal(botRules.length, 2)
  assert.equal(catchAllIndex, rewrites.length - 1)
  for (const rule of botRules) assert.ok(rewrites.indexOf(rule) < catchAllIndex)
})

// A Vercel encadeia rewrites: um "/assets/(.*)" para ele mesmo NÃO para a
// cadeia, e o asset que sumiu num deploy caía no index.html (guardado um ano
// pelo cabeçalho immutable). Em produção, 10/12/2026: 200 text/html. O catch-all
// precisa excluir /assets/ e nenhum outro rewrite pode tocar em /assets/.
test('asset que não existe dá 404: o catch-all do SPA não pega /assets/', () => {
  const spa = new RegExp(`^${rewrites[catchAllIndex].source}$`)
  for (const path of ['/', '/board', '/agendar/emilio', '/financeiro/configuracoes', '/assetsx', '/x/assets/y.js']) {
    assert.ok(spa.test(path), `o SPA devia pegar ${path}`)
  }
  for (const path of ['/assets/index-Abc123.js', '/assets/sumiu.css', '/assets/']) {
    assert.ok(!spa.test(path), `o SPA não pode pegar ${path}`)
  }
  for (const rule of rewrites) {
    assert.ok(!rule.source.startsWith('/assets'), `rewrite em /assets: ${rule.source}`)
  }
})

test('só em /agendar/:slug e /agendar/:slug/:eventSlug, para a rota og da API', () => {
  assert.deepEqual(
    botRules.map((r) => r.source),
    ['/agendar/:slug', '/agendar/:slug/:eventSlug'],
  )
  for (const rule of botRules) {
    assert.ok(rule.destination.startsWith(API_DEST), rule.destination)
    assert.equal(rule.has.length, 1)
    assert.equal(rule.has[0].type, 'header')
    assert.equal(rule.has[0].key, 'user-agent')
  }
  const page = sourceRegex(botRules[0].source)
  const type = sourceRegex(botRules[1].source)
  assert.ok(page.test('/agendar/emilio'))
  assert.ok(!page.test('/agendar/emilio/30min'))
  assert.ok(type.test('/agendar/emilio/30min'))
  for (const path of ['/', '/agendamentos', '/reuniao/abc', '/board', '/assets/index.js', '/embed/nevo-agenda.js']) {
    assert.ok(!page.test(path) && !type.test(path), path)
  }
})

test('a expressão pega os robôs de prévia e não pega navegador de gente', () => {
  for (const rule of botRules) {
    // A Vercel pode casar a expressão inteira ou um pedaço: com .* nas duas
    // pontas, as duas leituras dão o mesmo resultado.
    const anchored = new RegExp(`^${rule.has[0].value}$`)
    const partial = new RegExp(rule.has[0].value)
    for (const ua of BOTS) assert.ok(anchored.test(ua) && partial.test(ua), `robô não casou: ${ua}`)
    for (const ua of PEOPLE) assert.ok(!anchored.test(ua) && !partial.test(ua), `pessoa casou: ${ua}`)
  }
})

test('?abrir=1 deixa passar direto para o SPA (o link do HTML da prévia)', () => {
  for (const rule of botRules) {
    assert.deepEqual(rule.missing, [{ type: 'query', key: 'abrir' }])
  }
})

test('o frame só é liberado em /agendar/* (o resto continua SAMEORIGIN)', () => {
  const frameRule = vercel.headers.find((h) => h.headers.some((x) => x.key === 'X-Frame-Options'))
  const re = new RegExp(`^${frameRule.source}$`)
  for (const path of ['/', '/agendamentos', '/reuniao/abc', '/board', '/financeiro']) {
    assert.ok(re.test(path), `deveria bloquear frame: ${path}`)
  }
  for (const path of ['/agendar/emilio', '/agendar/emilio/30min']) {
    assert.ok(!re.test(path), `deveria liberar frame: ${path}`)
  }
  const csp = frameRule.headers.find((x) => x.key === 'Content-Security-Policy').value
  assert.match(csp, /frame-ancestors 'self'/)
  const open = vercel.headers.find((h) => new RegExp(`^${h.source}$`).test('/agendar/emilio') && h.source !== '/(.*)')
  assert.ok(open, 'regra de CSP para /agendar/*')
  const openCsp = open.headers.find((x) => x.key === 'Content-Security-Policy').value
  assert.doesNotMatch(openCsp, /frame-ancestors/)
})

// Spec central/18, D1: link antigo do agendamento (srhub.vercel.app) termina no
// endereço certo. Só /agendar e /reuniao, e só no host antigo: o resto do app
// NÃO redireciona (a sessão é por domínio, quem está logado lá sairia). A agenda
// incorporada (`?embed=`) fica onde está: o script de quem incorporou confere a
// origem das mensagens, e o iframe redirecionado perderia a altura.
test('link antigo do agendamento redireciona (308) para nevo.fluviotec.com', () => {
  const redirects = vercel.redirects ?? []
  assert.deepEqual(
    redirects.map((r) => r.source),
    ['/agendar/:path*', '/reuniao/:path*'],
  )
  for (const rule of redirects) {
    assert.equal(rule.permanent, true, '308 (mantém o método e o corpo)')
    assert.deepEqual(rule.has, [{ type: 'host', value: 'srhub.vercel.app' }])
    const prefix = rule.source.replace('/:path*', '')
    assert.equal(rule.destination, `https://nevo.fluviotec.com${prefix}/:path*`)
  }
  const agendar = redirects.find((r) => r.source.startsWith('/agendar'))
  assert.deepEqual(agendar.missing, [{ type: 'query', key: 'embed' }])
  const reuniao = redirects.find((r) => r.source.startsWith('/reuniao'))
  assert.equal(reuniao.missing, undefined)
  const any = redirects.map((r) => new RegExp(`^${r.source.replace('/:path*', '/(.*)')}$`))
  for (const path of ['/agendar/emilio', '/agendar/emilio/30min', '/reuniao/tok123']) {
    assert.ok(any.some((re) => re.test(path)), `devia redirecionar: ${path}`)
  }
  for (const path of ['/', '/login', '/agendamentos', '/board', '/embed/nevo-agenda.js', '/version.json']) {
    assert.ok(!any.some((re) => re.test(path)), `não pode redirecionar: ${path}`)
  }
})

test('o HTML que a API devolve (destino da regra) tem og completo', { skip: !process.env.API }, async () => {
  const slug = process.env.AGENDA_SLUG ?? 'nao-existe'
  const res = await fetch(`${process.env.API}/public/booking/og/${slug}`, { headers: { 'user-agent': BOTS[0] } })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type') ?? '', /text\/html/)
  const html = await res.text()
  for (const tag of ['og:title', 'og:description', 'og:image', 'og:url']) assert.ok(html.includes(`property="${tag}"`), tag)
  assert.doesNotMatch(html, /<script/i)
})
