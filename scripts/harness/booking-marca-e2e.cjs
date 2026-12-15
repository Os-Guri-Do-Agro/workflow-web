// Agenda em tela cheia, com a marca de quem agenda (spec
// docs/specs/2026/q4/q4-3/central/18-agenda-tela-cheia-e-marca.md) de ponta a
// ponta contra a API REAL do harness e o storage falso, conferido no banco e no
// storage.
//
// Cobre:
// - API: cor (#RRGGBB, minúscula, 400 com a frase), boas-vindas (aparada,
//   vazio vira nulo, 400 acima de 500), showPhoto como texto "false"
//   (@ToBoolean), logo e foto de verdade (PNG com transparência: a logo sai
//   WebP com alfa e a foto quadrada), recusas (SVG, PDF renomeado, acima de
//   5 MB, sem página), remover apaga o arquivo do storage, as três páginas
//   públicas com `brand` e o `host.avatarUrl` certo em cada modo de foto;
// - painel (aba Página): card Aparência, enviar logo pela tela, erro de
//   arquivo na tela sem perder o resto, cor e mensagem salvas, prévia com a cor;
// - página pública: logo, boas-vindas, cor aplicada no botão e no dia,
//   "Não mostrar foto" tira o avatar, coluna da marca da altura da janela no
//   computador, nenhuma rolagem lateral em 375, 768, 1280, 1440 e 1920;
// - prints claro e escuro em 375, 768, 1440 e 1920 (SHOTS).
//
// Uso: node booking-marca-e2e.cjs
// Env: WEB (5361), API (3661), STORAGE (54329), HARNESS_DB (wf_wave),
//      PGPORT (55442), SHOTS (prints/booking-marca; vazio = sem prints)
const { chromium } = require('playwright-core')
const { mkdirSync } = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')
const { Client } = require('pg')

const WEB = process.env.WEB ?? 'http://localhost:5361'
const API = process.env.API ?? 'http://127.0.0.1:3661'
const STORAGE = process.env.STORAGE ?? 'http://127.0.0.1:54329'
const DB = process.env.HARNESS_DB ?? 'wf_wave'
const PGPORT = process.env.PGPORT ?? '55442'
const SHOTS = process.env.SHOTS ?? path.join(__dirname, 'prints', 'booking-marca')
const RUN = String(Date.now()).slice(-6)
const SLUG = `marca-${RUN}`
const HOST_EMAIL = 'marcel@nevo.test'
// Descrição com negrito, link, HTML que NÃO pode virar tag e quebra de linha.
const DESCRIPTION =
  'Atendimento comercial da Atelier. Chegamos com uma **proposta pronta** para o seu caso.\n' +
  'Veja antes: https://atelier.example/portfolio. Texto com <img src=x onerror=alert(1)> fica como texto.'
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

const db = new Client({ connectionString: `postgresql://postgres:postgres@127.0.0.1:${PGPORT}/${DB}` })

async function api(method, url, body, token) {
  const res = await fetch(`${API}${url}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  let data = text
  try {
    data = JSON.parse(text)
  } catch {
    /* texto */
  }
  return { status: res.status, data }
}

async function upload(url, file, token) {
  const form = new FormData()
  form.append('file', new Blob([file.bytes], { type: file.type }), file.name)
  const res = await fetch(`${API}${url}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: form })
  const text = await res.text()
  let data = text
  try {
    data = JSON.parse(text)
  } catch {
    /* texto */
  }
  return { status: res.status, data }
}

const messageOf = (data) => (Array.isArray(data?.message) ? data.message.join(' ') : String(data?.message ?? ''))

// ─── Imagens de teste (PNG feito à mão, sem dependência) ──────────────────────

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body))
  return Buffer.concat([len, body, crc])
}
/** PNG RGBA w x h; `pixel(x, y)` devolve [r, g, b, a]. */
function png(w, h, pixel, level = 6) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    const row = y * (w * 4 + 1)
    raw[row] = 0
    for (let x = 0; x < w; x++) {
      const [r, g, b, a] = pixel(x, y)
      const i = row + 1 + x * 4
      raw[i] = r
      raw[i + 1] = g
      raw[i + 2] = b
      raw[i + 3] = a
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Logo larga (1200 x 300) com fundo TRANSPARENTE: um quadrado violeta e uma faixa. */
const LOGO = {
  name: 'logo.png',
  type: 'image/png',
  bytes: png(1200, 300, (x, y) => {
    if (x >= 40 && x < 280 && y >= 30 && y < 270) return [124, 58, 237, 255]
    if (x >= 330 && x < 1160 && y >= 120 && y < 180) return [124, 58, 237, 255]
    return [0, 0, 0, 0]
  }),
}
/** Foto retangular (900 x 600): o servidor corta em quadrado. */
const PHOTO = {
  name: 'foto.png',
  type: 'image/png',
  bytes: png(900, 600, (x, y) => [40 + ((x * 3) % 180), 90 + ((y * 2) % 120), 160, 255]),
}
const SVG = { name: 'logo.svg', type: 'image/svg+xml', bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>') }
const FAKE_PNG = { name: 'contrato.png', type: 'image/png', bytes: Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n') }
/** PNG válido acima de 5 MB (sem compressão). */
const BIG = { name: 'grande.png', type: 'image/png', bytes: png(1200, 1110, (x, y) => [x % 256, y % 256, (x + y) % 256, 255], 0) }

/** WebP com canal alfa (VP8X com a marca de alfa, ou VP8L com alpha_is_used). */
function webpHasAlpha(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return false
  const kind = buf.toString('ascii', 12, 16)
  if (kind === 'VP8X') return (buf[20] & 0x10) !== 0
  if (kind === 'VP8L') return ((buf[24] >> 4) & 1) === 1
  return false
}
/** Largura e altura do WebP (VP8X, VP8L ou VP8). */
function webpSize(buf) {
  const kind = buf.toString('ascii', 12, 16)
  if (kind === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) }
  if (kind === 'VP8L') {
    const b = buf.readUInt32LE(21)
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }
  }
  return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff }
}

/** Largura e altura do JPEG (primeiro marcador SOF), ou null se não for JPEG. */
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null
  let i = 2
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) return null
    const marker = buf[i + 1]
    const len = buf.readUInt16BE(i + 2)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }
    }
    i += 2 + len
  }
  return null
}

async function fetchBytes(url) {
  const res = await fetch(url)
  return { status: res.status, type: res.headers.get('content-type') ?? '', bytes: Buffer.from(await res.arrayBuffer()) }
}

// ─── Roteiro ──────────────────────────────────────────────────────────────────

async function main() {
  await db.connect()
  const host = (await db.query(`SELECT id FROM "User" WHERE email = $1`, [HOST_EMAIL])).rows[0]
  const company = (await db.query(`SELECT "companyId" FROM "UserCompany" WHERE "userId" = $1 LIMIT 1`, [host.id])).rows[0]
  await db.query(`DELETE FROM "BookingPage" WHERE "userId" = $1`, [host.id])

  const login = await api('POST', '/auth/login', { email: HOST_EMAIL, password: 'nevo1234' })
  const token = login.data.accessToken
  check('login do anfitrião', !!token, login.status)

  console.log('\n# API')
  let r = await upload('/booking/page/logo', LOGO, token)
  check('logo sem página: 404 com a frase', r.status === 404 && /Crie sua página de agendamento primeiro/.test(messageOf(r.data)), r)

  const weekly = [1, 2, 3, 4, 5].map((day) => ({ day, start: '09:00', end: '18:00' }))
  r = await api('PUT', '/booking/page', { slug: SLUG, timezone: 'America/Sao_Paulo', weeklyHours: weekly, headline: 'Consultor de processos' }, token)
  check('página criada', r.status === 200, r.data)
  const p0 = r.data.page
  check(
    'overview nasce sem marca (foto do perfil, sem logo, sem cor, sem mensagem)',
    p0.showPhoto === true && p0.photoUrl === null && p0.logoUrl === null && p0.brandColor === null && p0.welcomeMessage === null,
    p0,
  )
  check('publicUrl usa o FRONTEND_URL', typeof p0.publicUrl === 'string' && p0.publicUrl.endsWith(`/agendar/${SLUG}`), p0.publicUrl)

  r = await api('PUT', '/booking/page', { brandColor: '#12' }, token)
  check('cor inválida: 400 "Use uma cor no formato #RRGGBB."', r.status === 400 && /Use uma cor no formato #RRGGBB\./.test(messageOf(r.data)), r)
  r = await api('PUT', '/booking/page', { brandColor: '#7C3AED' }, token)
  check('cor gravada em minúsculas', r.status === 200 && r.data.page.brandColor === '#7c3aed', r.data?.page?.brandColor)
  r = await api('PUT', '/booking/page', { welcomeMessage: 'x'.repeat(1001) }, token)
  check('descrição acima de 1000: 400 com a frase', r.status === 400 && /Use até 1000 caracteres na descrição\./.test(messageOf(r.data)), r)
  r = await api('PUT', '/booking/page', { welcomeMessage: 'x'.repeat(1000) }, token)
  check('descrição com 1000 cabe', r.status === 200 && r.data.page.welcomeMessage?.length === 1000, r.status)
  r = await api('PUT', '/booking/page', { pageTitle: 'n'.repeat(81) }, token)
  check('nome da agenda acima de 80: 400 com a frase', r.status === 400 && /Use até 80 caracteres no nome da agenda\./.test(messageOf(r.data)), r)
  r = await api('PUT', '/booking/page', { pageTitle: '  Agenda Comercial da Atelier  ' }, token)
  check('nome da agenda aparado', r.status === 200 && r.data.page.pageTitle === 'Agenda Comercial da Atelier', r.data?.page?.pageTitle)
  r = await api('PUT', '/booking/page', { pageTitle: '' }, token)
  check('nome da agenda vazio vira nulo', r.status === 200 && r.data.page.pageTitle === null, r.data?.page?.pageTitle)
  r = await api('PUT', '/booking/page', { welcomeMessage: '   ' }, token)
  check('boas-vindas só com espaço vira nulo', r.status === 200 && r.data.page.welcomeMessage === null, r.data?.page?.welcomeMessage)
  const WELCOME = '  Que bom ter você aqui! Escolha o melhor horário.  '
  r = await api('PUT', '/booking/page', { welcomeMessage: WELCOME }, token)
  check('boas-vindas aparada', r.status === 200 && r.data.page.welcomeMessage === WELCOME.trim(), r.data?.page?.welcomeMessage)
  r = await api('PUT', '/booking/page', { showPhoto: 'false' }, token)
  check('showPhoto "false" (texto) vira false', r.status === 200 && r.data.page.showPhoto === false, r.data?.page?.showPhoto)
  r = await api('PUT', '/booking/page', { showPhoto: true }, token)
  check('showPhoto volta a true', r.status === 200 && r.data.page.showPhoto === true)

  for (const [label, file, re] of [
    ['SVG', SVG, /Envie uma imagem JPG, PNG ou WebP\./],
    ['PDF renomeado para .png', FAKE_PNG, /Envie uma imagem JPG, PNG ou WebP\./],
    ['PNG acima de 5 MB', BIG, /A imagem passa de 5 MB\./],
  ]) {
    const res = await upload('/booking/page/logo', file, token)
    check(`logo ${label}: 400 com a frase`, res.status === 400 && re.test(messageOf(res.data)), { status: res.status, message: messageOf(res.data) })
  }
  check('o arquivo grande do teste passa mesmo de 5 MB', BIG.bytes.length > 5 * 1024 * 1024, BIG.bytes.length)

  r = await upload('/booking/page/logo', LOGO, token)
  check('logo enviada', r.status === 200 || r.status === 201, { status: r.status, message: messageOf(r.data) })
  const logoUrl = r.data?.page?.logoUrl
  check('logo é URL https/http do bucket avatars', typeof logoUrl === 'string' && /\/avatars\/booking\//.test(logoUrl), logoUrl)
  let row = (await db.query(`SELECT "logoPath", "logoUrl" FROM "BookingPage" WHERE "userId" = $1`, [host.id])).rows[0]
  check('banco tem o caminho da logo', !!row?.logoPath && row.logoPath.startsWith(`booking/${host.id}/logo-`), row)
  let img = await fetchBytes(logoUrl)
  check('logo no storage é WebP', img.status === 200 && img.bytes.toString('ascii', 8, 12) === 'WEBP', { status: img.status, type: img.type })
  check('logo mantém a transparência (WebP com alfa)', webpHasAlpha(img.bytes))
  const logoSize = webpSize(img.bytes)
  check('logo cabe em 640 x 240 e mantém a proporção 4:1', logoSize.w <= 640 && logoSize.h <= 240 && Math.abs(logoSize.w / logoSize.h - 4) < 0.05, logoSize)

  // Trocar a logo apaga a antiga depois de gravar a nova.
  const oldLogoUrl = logoUrl
  r = await upload('/booking/page/logo', LOGO, token)
  const newLogoUrl = r.data?.page?.logoUrl
  check('trocar a logo gera outro arquivo', !!newLogoUrl && newLogoUrl !== oldLogoUrl, { oldLogoUrl, newLogoUrl })
  img = await fetchBytes(oldLogoUrl)
  check('a logo antiga saiu do storage', img.status >= 400, img.status)

  r = await upload('/booking/page/photo', PHOTO, token)
  check('foto da agenda enviada', r.status === 200 || r.status === 201, { status: r.status, message: messageOf(r.data) })
  const photoUrl = r.data?.page?.photoUrl
  img = await fetchBytes(photoUrl)
  const photoSize = webpSize(img.bytes)
  check('foto quadrada de até 512 px em WebP', img.status === 200 && photoSize.w === photoSize.h && photoSize.w <= 512, photoSize)
  check('overview traz a foto do perfil separada', 'profilePhotoUrl' in (r.data?.page ?? {}), Object.keys(r.data?.page ?? {}))

  console.log('\n# Páginas públicas')
  let pub = await api('GET', `/public/booking/pages/${SLUG}`)
  check('página pública com brand (logo, cor, boas-vindas)', pub.data?.brand?.logoUrl === newLogoUrl && pub.data.brand.color === '#7c3aed' && pub.data.brand.welcome === WELCOME.trim(), pub.data?.brand)
  check('foto própria no lugar da do perfil', pub.data?.host?.avatarUrl === photoUrl, pub.data?.host)
  const typeSlug = pub.data?.eventTypes?.[0]?.slug
  const ev = await api('GET', `/public/booking/pages/${SLUG}/${typeSlug}`)
  check('página do tipo também traz brand', ev.data?.brand?.color === '#7c3aed' && ev.data?.host?.avatarUrl === photoUrl, ev.data?.brand)
  check('sem nome da agenda: brand.title nulo', pub.data?.brand?.title === null, pub.data?.brand)
  await api('PUT', '/booking/page', { pageTitle: 'Agenda Comercial' }, token)
  pub = await api('GET', `/public/booking/pages/${SLUG}`)
  check('brand.title na página pública', pub.data?.brand?.title === 'Agenda Comercial', pub.data?.brand)
  const og = await fetch(`${API}/public/booking/og/${SLUG}`).then((res) => res.text()).catch(() => '')
  check('prévia do link com o nome da agenda no og:title', /property="og:title" content="Agenda Comercial"/.test(og), og.slice(0, 300))
  // Prévia do link com logo: JPEG próprio de 1200x630 e fundo opaco, nunca a logo WebP crua.
  const ogImage = og.match(/property="og:image" content="([^"]+)"/)?.[1] ?? ''
  check('og:image é a imagem da prévia, não a logo WebP', /\/booking-og\/booking\/.+\/og-.+\.jpg$/.test(ogImage) && ogImage !== newLogoUrl, ogImage)
  check('og:image declara 1200 x 630', /og:image:width" content="1200"/.test(og) && /og:image:height" content="630"/.test(og))
  const ogBytes = await fetchBytes(ogImage)
  const ogSize = jpegSize(ogBytes.bytes)
  check('imagem da prévia é JPEG 1200 x 630 abaixo de 300 KB', ogBytes.status === 200 && ogSize?.w === 1200 && ogSize?.h === 630 && ogBytes.bytes.length < 300 * 1024, { status: ogBytes.status, ogSize, kb: Math.round(ogBytes.bytes.length / 1024) })
  let ogRow = (await db.query(`SELECT "ogImagePath" FROM "BookingPage" WHERE "userId" = $1`, [host.id])).rows[0]
  check('banco tem o caminho da imagem da prévia', !!ogRow?.ogImagePath && ogRow.ogImagePath.startsWith(`booking/${host.id}/og-`), ogRow)

  await api('PUT', '/booking/page', { showPhoto: false }, token)
  pub = await api('GET', `/public/booking/pages/${SLUG}`)
  check('"Não mostrar foto": avatarUrl nulo e brand.showPhoto false', pub.data?.host?.avatarUrl === null && pub.data?.brand?.showPhoto === false, { host: pub.data?.host, brand: pub.data?.brand })
  await api('PUT', '/booking/page', { showPhoto: true }, token)

  r = await api('DELETE', '/booking/page/photo', undefined, token)
  check('remover a foto da agenda', r.status === 200 && r.data.page.photoUrl === null, r.status)
  img = await fetchBytes(photoUrl)
  check('a foto saiu do storage', img.status >= 400, img.status)
  pub = await api('GET', `/public/booking/pages/${SLUG}`)
  check('sem foto própria, volta a do perfil', pub.data?.host?.avatarUrl === (r.data.page.profilePhotoUrl ?? null), { got: pub.data?.host?.avatarUrl, profile: r.data.page.profilePhotoUrl })

  r = await api('DELETE', '/booking/page/logo', undefined, token)
  check('remover a logo', r.status === 200 && r.data.page.logoUrl === null, r.status)
  img = await fetchBytes(newLogoUrl)
  check('a logo saiu do storage', img.status >= 400, img.status)
  row = (await db.query(`SELECT "logoPath", "ogImagePath", "ogImageUrl" FROM "BookingPage" WHERE "userId" = $1`, [host.id])).rows[0]
  check('banco sem o caminho da logo', row.logoPath === null, row)
  check('banco sem a imagem da prévia', row.ogImagePath === null && row.ogImageUrl === null, row)
  img = await fetchBytes(ogImage)
  check('a imagem da prévia saiu do storage', img.status >= 400, img.status)

  // Voltar do Google no domínio de onde a pessoa saiu (revisão da spec 18): a
  // origem vai assinada no state, e só uma da lista do CORS entra.
  const stateOf = async (origin) => {
    const res = await fetch(`${API}/auth/google/link`, { headers: { Authorization: `Bearer ${token}`, Origin: origin } })
    const url = (await res.json().catch(() => ({}))).url ?? ''
    const state = new URL(url, 'http://x').searchParams.get('state') ?? ''
    try {
      return JSON.parse(Buffer.from(state.split('.')[0], 'base64url').toString('utf8'))
    } catch {
      return null
    }
  }
  const fromOld = await stateOf('https://srhub.vercel.app')
  check('Google: state leva a origem do domínio antigo', fromOld?.o === 'https://srhub.vercel.app', fromOld)
  const fromNew = await stateOf('https://nevo.fluviotec.com')
  check('Google: state leva a origem do domínio novo', fromNew?.o === 'https://nevo.fluviotec.com', fromNew)
  const fromEvil = await stateOf('https://evil.example')
  check('Google: origem fora da lista não entra no state', fromEvil && !('o' in fromEvil), fromEvil)

  // Estado para a tela: sem logo (a tela envia), cor e mensagem limpas.
  await api('PUT', '/booking/page', { brandColor: null, welcomeMessage: null, pageTitle: null, showPhoto: true }, token)

  console.log('\n# Painel (Aparência)')
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const errors = []
  async function open(url, { width = 1440, height = 900, theme = 'light', logged = true } = {}) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      isMobile: width < 700,
      hasTouch: width < 700,
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      reducedMotion: 'reduce',
      colorScheme: theme,
    })
    await ctx.addInitScript(
      ([t, c, th, isLogged]) => {
        if (isLogged) {
          localStorage.setItem('token', t)
          localStorage.setItem('activeCompany', c)
          sessionStorage.setItem('ui.mode', 'all')
          localStorage.setItem('ui.theme', th)
        }
        localStorage.setItem('onboarding.autoShown', '1')
        localStorage.setItem('onboarding.completed', '1')
        localStorage.setItem('ui.idlePermissionPrompt', 'done')
        localStorage.setItem('whatsNew.seen', '9999')
        localStorage.setItem('modes.seen', JSON.stringify({ board: true, marketing: true, finance: true, all: true }))
      },
      [token, company.companyId, theme, logged],
    )
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(`${url}: ${String(e.message).slice(0, 160)}`))
    await page.goto(WEB + url, { waitUntil: 'domcontentloaded' })
    return { ctx, page }
  }

  {
    const { ctx, page } = await open('/agendamentos?tab=pagina')
    const card = page.getByTestId('brand-card')
    await card.waitFor({ timeout: 20000 })
    check('card Aparência na aba Página', await card.isVisible())

    // Arquivo errado pela tela: a frase aparece e o resto do card fica.
    await page.getByTestId('brand-welcome').fill('Rascunho que não pode sumir')
    await page.getByTestId('brand-logo-input').setInputFiles({ name: SVG.name, mimeType: SVG.type, buffer: SVG.bytes })
    const err = page.getByTestId('brand-error').first()
    await err.waitFor({ timeout: 5000 }).catch(() => {})
    check('SVG pela tela: "Envie uma imagem JPG, PNG ou WebP."', /Envie uma imagem JPG, PNG ou WebP\./.test((await err.textContent().catch(() => '')) ?? ''))
    await page.getByTestId('brand-logo-input').setInputFiles({ name: FAKE_PNG.name, mimeType: FAKE_PNG.type, buffer: FAKE_PNG.bytes })
    await page.waitForResponse((res) => res.url().includes('/booking/page/logo'), { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(300)
    check(
      'PDF renomeado pela tela: a frase do servidor aparece',
      /Envie uma imagem JPG, PNG ou WebP\./.test((await page.getByTestId('brand-error').first().textContent().catch(() => '')) ?? ''),
    )
    check('o rascunho da mensagem continua', (await page.getByTestId('brand-welcome').inputValue()) === 'Rascunho que não pode sumir')

    // Logo de verdade pela tela.
    await page.getByTestId('brand-logo-input').setInputFiles({ name: LOGO.name, mimeType: LOGO.type, buffer: LOGO.bytes })
    await page.waitForResponse((res) => res.url().includes('/booking/page/logo') && res.ok(), { timeout: 15000 }).catch(() => {})
    await page.getByTestId('brand-logo-remove').waitFor({ timeout: 5000 }).catch(() => {})
    check('logo enviada pela tela aparece com "Remover"', await page.getByTestId('brand-logo-remove').isVisible().catch(() => false))
    check('o rascunho sobreviveu ao envio da logo', (await page.getByTestId('brand-welcome').inputValue()) === 'Rascunho que não pode sumir')

    // Cor por sugestão, depois por texto, e a prévia muda junto.
    await page.locator('[data-testid="brand-swatch"][data-hex="#2563eb"]').click()
    const previewAccent = () => page.getByTestId('brand-preview').evaluate((el) => getComputedStyle(el).getPropertyValue('--accent').trim())
    check('prévia com a cor escolhida', (await previewAccent()) === '#2563eb', await previewAccent())
    await page.getByTestId('brand-color-input').fill('ffe600')
    check('cor digitada sem # vale', (await previewAccent()) === '#ffe600', await previewAccent())
    await page.getByTestId('brand-color-input').fill('#zz')
    check('cor inválida mostra a frase e trava o Salvar', (await page.getByTestId('brand-save').isDisabled()) && /RRGGBB/.test((await page.getByTestId('brand-error').first().textContent()) ?? ''))
    await page.getByTestId('brand-color-input').fill('#ffe600')
    await page.getByTestId('brand-title').fill('Agenda Comercial da Atelier')
    await page.getByTestId('brand-welcome').fill(DESCRIPTION)
    check('prévia mostra o nome da agenda', ((await page.getByTestId('brand-preview').locator('.bp__title').textContent()) ?? '').includes('Agenda Comercial da Atelier'))
    check('prévia desenha o **negrito**', ((await page.getByTestId('brand-preview').locator('strong').first().textContent()) ?? '') === 'proposta pronta')
    await page.getByTestId('brand-save').click()
    await page.waitForResponse((res) => res.url().endsWith('/booking/page') && res.request().method() === 'PUT', { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(400)
    row = (await db.query(`SELECT "brandColor", "welcomeMessage", "pageTitle", "logoPath" FROM "BookingPage" WHERE "userId" = $1`, [host.id])).rows[0]
    check('cor e descrição gravadas no banco', row.brandColor === '#ffe600' && row.welcomeMessage === DESCRIPTION, row)
    check('nome da agenda gravado no banco', row.pageTitle === 'Agenda Comercial da Atelier', row.pageTitle)
    check('logo gravada no banco', !!row.logoPath, row)

    // "Não mostrar foto" pela tela.
    await page.getByTestId('brand-photo-none').click()
    await page.waitForResponse((res) => res.url().endsWith('/booking/page') && res.request().method() === 'PUT', { timeout: 10000 }).catch(() => {})
    await page.waitForTimeout(300)
    row = (await db.query(`SELECT "showPhoto" FROM "BookingPage" WHERE "userId" = $1`, [host.id])).rows[0]
    check('"Não mostrar foto" gravado', row.showPhoto === false, row)
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'painel-aparencia-d1440-light.png'), fullPage: true })
    await ctx.close()
  }

  console.log('\n# Página pública')
  {
    const { ctx, page } = await open(`/agendar/${SLUG}/${typeSlug}`, { logged: false })
    await page.locator('.pbf__brand').waitFor({ timeout: 15000 })
    await page.waitForTimeout(500)
    check('logo no topo da coluna', await page.getByTestId('pbf-logo').isVisible())
    const logoH = await page.getByTestId('pbf-logo').evaluate((el) => el.getBoundingClientRect().height)
    check('logo com até 48 px de altura', logoH > 0 && logoH <= 48.5, logoH)
    check('descrição na coluna', /Atendimento comercial/.test((await page.getByTestId('pbf-welcome').textContent()) ?? ''))
    check('nome da agenda na coluna', ((await page.getByTestId('pbf-title').textContent()) ?? '').trim() === 'Agenda Comercial da Atelier')
    const welcome = page.getByTestId('pbf-welcome')
    check('**negrito** vira <strong>, sem os asteriscos', ((await welcome.locator('strong').first().textContent()) ?? '') === 'proposta pronta' && !((await welcome.textContent()) ?? '').includes('**'))
    const link = welcome.locator('a').first()
    check(
      'link da descrição abre em aba nova, com noopener',
      (await link.getAttribute('href')) === 'https://atelier.example/portfolio' &&
        (await link.getAttribute('target')) === '_blank' &&
        /noopener/.test((await link.getAttribute('rel')) ?? ''),
    )
    check('HTML da descrição não vira tag', (await welcome.locator('img').count()) === 0 && ((await welcome.textContent()) ?? '').includes('<img'))
    check('sem avatar com "Não mostrar foto"', (await page.getByTestId('pbf-avatar').count()) === 0)
    const brandAttr = await page.locator('.pbf').getAttribute('data-brand-color')
    check('raiz com a cor da marca', brandAttr === '#ffe600', brandAttr)
    const accentFg = await page.locator('.pbf').evaluate((el) => getComputedStyle(el).getPropertyValue('--accent-fg').trim())
    check('texto em cima do amarelo é escuro', accentFg === '#0a0c11' || accentFg === '#000000', accentFg)
    const col = await page.locator('.pbf__brand').evaluate((el) => {
      const r = el.getBoundingClientRect()
      return { w: Math.round(r.width), h: Math.round(r.height), vh: innerHeight, pos: getComputedStyle(el).position }
    })
    check('coluna da marca: 400 px, altura da janela, presa ao rolar', col.w === 400 && col.h === col.vh && col.pos === 'sticky', col)
    const html = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())
    check('o acento do app (<html>) não mudou', html !== '#ffe600', html)
    await ctx.close()
  }

  // A foto volta para a página (para os prints mostrarem a foto do perfil).
  await api('PUT', '/booking/page', { showPhoto: true }, token)

  console.log('\n# Larguras e prints')
  const widths = [
    { name: 'm375', width: 375, height: 812 },
    { name: 't768', width: 768, height: 1024 },
    { name: 'd1280', width: 1280, height: 800 },
    { name: 'd1440', width: 1440, height: 900 },
    { name: 'd1920', width: 1920, height: 1080 },
  ]
  for (const theme of ['light', 'dark']) {
    for (const vp of widths) {
      for (const [label, url] of [
        ['lista', `/agendar/${SLUG}`],
        ['tipo', `/agendar/${SLUG}/${typeSlug}`],
      ]) {
        const { ctx, page } = await open(url, { width: vp.width, height: vp.height, theme, logged: false })
        await page.locator('.pbf__step').waitFor({ timeout: 15000 })
        await page.waitForTimeout(600)
        const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
        if (theme === 'light') check(`${label} ${vp.name}: sem rolagem lateral`, m.sw <= m.cw + 1, m)
        if (SHOTS && vp.name !== 'd1280') await page.screenshot({ path: path.join(SHOTS, `pub-${label}-${vp.name}-${theme}.png`), fullPage: true })
        await ctx.close()
      }
    }
  }

  check('nenhum erro de página', errors.length === 0, errors)
  await browser.close()

  // Limpeza: a página do teste e os arquivos dela.
  await api('DELETE', '/booking/page/logo', undefined, token)
  await api('DELETE', '/booking/page/photo', undefined, token)
  await db.query(`DELETE FROM "BookingPage" WHERE "userId" = $1`, [host.id])
  await db.end()

  console.log(`\n${ok} OK, ${fail} falhas`)
  if (fail) {
    console.log('Falhas:\n- ' + failures.join('\n- '))
    process.exit(1)
  }
}

main().catch(async (e) => {
  console.error(e)
  await db.end().catch(() => {})
  process.exit(1)
})
