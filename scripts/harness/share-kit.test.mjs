// Testes do kit de divulgação (src/features/booking/share-kit.ts, spec
// docs/specs/2026/q4/q4-3/central/06-reuniao-com-o-time.md, K1 e K3).
//
// O front não tem vitest: este roteiro compila o MÓDULO DE VERDADE com o
// esbuild do projeto e roda com o `node:test` (mesmo padrão do
// board-order.test.mjs). Nada de cópia da regra aqui dentro.
//
// Uso: node scripts/harness/share-kit.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

async function load() {
  const out = await esbuild.build({
    entryPoints: [path.join(ROOT, 'src/features/booking/share-kit.ts')],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    alias: { '@': path.join(ROOT, 'src') },
    logLevel: 'silent',
  })
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))
}

const kit = await load()
const URL = 'https://nevo.app/agendar/nicolas'

test('assinatura: nome, frase e rótulo escapados (nada de HTML injetado)', () => {
  const html = kit.signatureHtml({
    name: 'Ana <script>alert(1)</script> & "Cia"',
    headline: "Diretora d'<b>Sentia</b>",
    url: URL,
    label: '<img src=x onerror=alert(1)>',
  })
  assert.ok(!html.includes('<script>'), 'script cru')
  assert.ok(!html.includes('<b>'), 'negrito cru')
  assert.ok(!html.includes('<img src=x'), 'imagem injetada pelo rótulo')
  assert.ok(html.includes('Ana &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;Cia&quot;'))
  assert.ok(html.includes('Diretora d&#39;&lt;b&gt;Sentia&lt;/b&gt;'))
  assert.ok(html.includes(`href="${URL}"`))
})

test('assinatura: tabela com estilo em linha, link "Agendar uma conversa" e foto https', () => {
  const html = kit.signatureHtml({
    name: 'Nicolas Castela',
    headline: 'Nevo',
    url: URL,
    photoUrl: 'https://cdn.nevo.app/avatars/nic.webp',
  })
  assert.match(html, /^<table [^>]*style="border-collapse:collapse;/)
  assert.ok(html.includes('>Agendar uma conversa</a>'))
  assert.ok(html.includes('<img src="https://cdn.nevo.app/avatars/nic.webp" width="64" height="64" alt="Nicolas Castela"'))
  assert.ok(!html.includes('class='), 'classe some no Gmail/Outlook')
  assert.ok(!html.includes('var(--'), 'variável CSS não existe no e-mail')
  assert.ok(!/#[0-9a-f]{3,8}\b/i.test(html), 'sem hex')
})

test('assinatura: foto só https; sem foto, sai sem imagem', () => {
  for (const photo of ['http://inseguro.test/a.webp', '/avatars/a.webp', 'javascript:alert(1)', 'data:image/png;base64,AAA', null]) {
    const html = kit.signatureHtml({ name: 'Ana', url: URL, photoUrl: photo })
    assert.ok(!html.includes('<img'), `foto ${photo} entrou`)
  }
})

test('assinatura: link que não é http(s) não gera nada', () => {
  assert.equal(kit.signatureHtml({ name: 'Ana', url: 'javascript:alert(1)' }), '')
  assert.equal(kit.signatureHtml({ name: 'Ana', url: 'https://user:senha@nevo.app/x' }), '')
  assert.equal(kit.signatureText({ name: 'Ana', url: 'nada' }), '')
})

test('assinatura em texto puro', () => {
  assert.equal(
    kit.signatureText({ name: 'Ana Ramos', headline: 'Sentia', url: URL }),
    `Ana Ramos\nSentia\nAgendar uma conversa: ${URL}`,
  )
  assert.equal(kit.signatureText({ name: 'Ana', url: URL }), `Ana\nAgendar uma conversa: ${URL}`)
})

test('WhatsApp: wa.me com a mensagem inteira codificada (acento, &, ?, # e quebra de linha)', () => {
  const message = 'Olá! Reunião & café?\nVeja: https://nevo.app/agendar/ana?x=1#y'
  const link = kit.whatsappLink(message)
  assert.ok(link.startsWith('https://wa.me/?text='))
  const text = link.slice('https://wa.me/?text='.length)
  assert.ok(!/[&?#\s]/.test(text), 'caractere que quebra a URL sem codificar')
  assert.equal(decodeURIComponent(text), message)
  assert.equal(new globalThis.URL(link).searchParams.get('text'), message)
})

test('WhatsApp: mensagem padrão leva o link; texto longo é cortado', () => {
  const message = kit.defaultWhatsappMessage(URL, 'Mentoria')
  assert.ok(message.includes(URL))
  assert.ok(message.includes('(Mentoria)'))
  assert.ok(!message.includes('—'), 'travessão proibido')
  const long = kit.whatsappLink('a'.repeat(5000))
  assert.equal(decodeURIComponent(long.split('text=')[1]).length, kit.WHATSAPP_MAX)
})
