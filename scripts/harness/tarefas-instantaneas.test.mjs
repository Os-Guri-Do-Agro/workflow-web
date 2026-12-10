// Testes de função pura da rodada TAREFAS-INSTANTANEAS (spec central/08, D15):
// - card-unread-label.ts: o rótulo acessível dos comentários novos no card.
//
// Como o board-order.test.mjs: compila o MÓDULO DE VERDADE com o esbuild do
// projeto (alias `@` -> src) e roda com o `node:test`.
//
// Uso: node scripts/harness/tarefas-instantaneas.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

async function load(rel) {
  const out = await esbuild.build({
    entryPoints: [path.join(ROOT, rel)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    alias: { '@': path.join(ROOT, 'src') },
    define: { 'process.env.NODE_ENV': '"production"' },
    logLevel: 'silent',
  })
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))
}

const { unreadLabel } = await load('src/components/tasks/card-unread-label.ts')

test('sem comentário novo, o card não mostra nada', () => {
  assert.equal(unreadLabel(0, false), null)
  assert.equal(unreadLabel(0, true), null)
  assert.equal(unreadLabel(-1, false), null)
  assert.equal(unreadLabel(Number.NaN, false), null)
})

test('contagem no singular e no plural', () => {
  assert.equal(unreadLabel(1, false), '1 comentário novo')
  assert.equal(unreadLabel(2, false), '2 comentários novos')
  assert.equal(unreadLabel(12, false), '12 comentários novos')
})

test('menção ganha a frase própria', () => {
  assert.equal(unreadLabel(1, true), 'Mencionaram você num comentário novo')
  assert.equal(unreadLabel(3, true), 'Mencionaram você em 3 comentários novos')
})

test('nenhum rótulo com travessão', () => {
  for (const [n, m] of [[1, false], [2, false], [1, true], [5, true]]) {
    assert.ok(!/[—–]/.test(unreadLabel(n, m)), `${n} ${m}`)
  }
})
