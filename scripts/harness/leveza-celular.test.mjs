// Testes de função pura da rodada LEVEZA-E-CELULAR (spec central/09 e 13).
// Uso: node --experimental-strip-types scripts/harness/leveza-celular.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let passed = 0
const test = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok  ${name}`)
}

// keyboard-inset.ts importa só `vue` (resolvido do node_modules do projeto).
const kb = await import(pathToFileURL(path.join(root, 'src/core/components/shells/shared/keyboard-inset.ts')).href)

await test('sem teclado: altura coberta zero', () => {
  assert.equal(kb.keyboardInset(800, 800, 0), 0)
})
await test('barra de endereço encolhendo (< 120 px) não conta como teclado', () => {
  assert.equal(kb.keyboardInset(800, 744, 0), 0)
  assert.equal(kb.keyboardInset(800, 681, 0), 0)
})
await test('teclado aberto: a altura coberta embaixo', () => {
  assert.equal(kb.keyboardInset(812, 476, 0), 336)
})
await test('iOS rolou o viewport visual para cima: desconta o deslocamento', () => {
  assert.equal(kb.keyboardInset(812, 476, 120), 216)
})
await test('valores quebrados não viram espaço', () => {
  assert.equal(kb.keyboardInset(Number.NaN, 400, 0), 0)
  assert.equal(kb.keyboardInset(812, 476, -30), 336)
})

// vercel.json: JSON válido, regras antigas intactas, cache longo só nos assets.
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'))
await test('vercel.json: assets com cache imutável e regras antigas preservadas', () => {
  const assets = vercel.headers.find((h) => h.source === '/assets/(.*)')
  assert.ok(assets, 'regra de cabeçalho dos assets')
  assert.deepEqual(assets.headers, [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }])
  const sources = vercel.rewrites.map((r) => r.source)
  assert.deepEqual(sources, ['/agendar/:slug', '/agendar/:slug/:eventSlug', '/((?!assets/).*)'])
  assert.equal(vercel.rewrites.at(-1).destination, '/index.html')
  // Asset que não existe (deploy antigo) não pode virar index.html com cache de
  // um ano: o catch-all do SPA não pega /assets/ (10/12: o rewrite de /assets
  // para ele mesmo não parava a cadeia na Vercel; conferido em produção).
  const spa = new RegExp(`^${vercel.rewrites.at(-1).source}$`)
  assert.ok(spa.test('/board') && !spa.test('/assets/index-Abc.js'))
  assert.ok(vercel.headers.some((h) => h.headers.some((x) => x.key === 'Content-Security-Policy')))
  assert.ok(vercel.headers.some((h) => h.headers.some((x) => x.key === 'X-Frame-Options')))
})

console.log(`\n${passed} casos passaram`)
