// Descrição da agenda (spec central/18): negrito, quebras de linha e links, e
// nada de HTML. Uso: node --experimental-strip-types --no-warnings --test scripts/harness/brand-text.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBrandText, plainBrandText } from '../../src/features/booking/brand-text.ts'

test('texto puro passa inteiro', () => {
  assert.deepEqual(parseBrandText('Conversa com o Joel.'), [{ kind: 'text', value: 'Conversa com o Joel.' }])
  assert.deepEqual(parseBrandText(''), [])
  assert.deepEqual(parseBrandText(null), [])
})

test('**negrito** vira negrito, na mesma linha', () => {
  assert.deepEqual(parseBrandText('A **Sentia** protege.'), [
    { kind: 'text', value: 'A ' },
    { kind: 'bold', value: 'Sentia' },
    { kind: 'text', value: ' protege.' },
  ])
  // Não atravessa linha: as marcas ficam como texto.
  assert.deepEqual(parseBrandText('**um\ndois**'), [{ kind: 'text', value: '**um\ndois**' }])
  // Vazio não vira negrito.
  assert.deepEqual(parseBrandText('a **** b'), [{ kind: 'text', value: 'a **** b' }])
})

test('quebras de linha ficam como \\n (CRLF também)', () => {
  assert.equal(plainBrandText('um\r\ndois\rtrês'), 'um\ndois\ntrês')
})

test('links http(s) viram link, sem a pontuação do fim', () => {
  const segs = parseBrandText('Veja https://sentia.com.br/planos. Ou http://x.io!')
  assert.deepEqual(segs, [
    { kind: 'text', value: 'Veja ' },
    { kind: 'link', value: 'sentia.com.br/planos', href: 'https://sentia.com.br/planos' },
    { kind: 'text', value: '. Ou ' },
    { kind: 'link', value: 'x.io', href: 'http://x.io' },
    { kind: 'text', value: '!' },
  ])
})

test('HTML e esquemas estranhos ficam como texto', () => {
  const html = '<img src=x onerror=alert(1)> javascript:alert(1) data:text/html,oi'
  const segs = parseBrandText(html)
  assert.ok(segs.every((s) => s.kind === 'text'), JSON.stringify(segs))
  assert.equal(plainBrandText(html), html)
})

test('o texto sem marcas', () => {
  assert.equal(plainBrandText('A **Sentia** em https://sentia.com.br'), 'A Sentia em https://sentia.com.br')
})
