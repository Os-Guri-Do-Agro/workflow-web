// Menção no texto do comentário (src/components/collaboration/comment-mentions.ts,
// spec central/08-telas-do-dia): o "@" no cursor, a lista filtrada e quem fica
// mencionado pelo texto final. Compila o MÓDULO DE VERDADE com o esbuild do
// projeto, como o board-order.test.mjs.
// Uso: node scripts/harness/comment-mentions.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

const out = await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/components/collaboration/comment-mentions.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
})
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mentions-')), 'm.mjs')
fs.writeFileSync(tmp, out.outputFiles[0].text)
const m = await import(pathToFileURL(tmp).href)

const people = [
  { id: 'u1', name: 'Marcel Duarte', email: 'marcel@nevo.test' },
  { id: 'u2', name: 'Letícia Moraes', email: 'leticia@nevo.test' },
  { id: 'u3', name: 'Ana Beatriz Ramos', email: 'ana@nevo.test' },
  { id: 'u4', name: 'Ana Lima', email: 'analima@nevo.test' },
  { id: 'u5', name: 'Luis Gustavo Nascimento', email: 'luis@nevo.test' },
]

test('o "@" no cursor abre a menção; e-mail não', () => {
  assert.deepEqual(m.mentionAtCaret('Oi @Mar', 7), { start: 3, query: 'Mar' })
  assert.deepEqual(m.mentionAtCaret('@', 1), { start: 0, query: '' })
  assert.deepEqual(m.mentionAtCaret('olha @Letí', 10), { start: 5, query: 'Letí' })
  assert.equal(m.mentionAtCaret('mande para nicolas@nevo', 23), null)
  assert.equal(m.mentionAtCaret('@Marcel Duarte já viu', 21), null)
  assert.equal(m.mentionAtCaret('sem arroba', 10), null)
})

test('lista filtra por nome, sobrenome e e-mail, sem acento', () => {
  assert.deepEqual(m.filterCandidates(people, 'leti').map((p) => p.id), ['u2'])
  assert.deepEqual(m.filterCandidates(people, 'ana').map((p) => p.id), ['u3', 'u4'])
  assert.deepEqual(m.filterCandidates(people, 'ramos').map((p) => p.id), ['u3'])
  assert.deepEqual(m.filterCandidates(people, 'analima').map((p) => p.id), ['u4'])
  assert.equal(m.filterCandidates(people, '').length, 5)
})

test('quem fica mencionado pelo texto final', () => {
  assert.deepEqual(m.resolveMentions('@Marcel Duarte testa no Moto G7', people), ['u1'])
  // Primeiro nome único vale; "Ana" é de duas pessoas e não vale sozinho.
  assert.deepEqual(m.resolveMentions('@marcel e @leticia, olhem', people).sort(), ['u1', 'u2'])
  assert.deepEqual(m.resolveMentions('@Ana pode ver?', people), [])
  assert.deepEqual(m.resolveMentions('@Ana Beatriz Ramos pode ver?', people), ['u3'])
  // Pontuação fecha a menção; colado em outra palavra não.
  assert.deepEqual(m.resolveMentions('valeu, @Luis.', people), ['u5'])
  assert.deepEqual(m.resolveMentions('@Marcelo não existe', people), [])
  assert.deepEqual(m.resolveMentions('email marcel@nevo.test', people), [])
})

test('destaque das menções na leitura', () => {
  const parts = m.splitMentions('Boa! @Marcel Duarte testa e @Letícia Moraes revisa', ['Marcel Duarte', 'Letícia Moraes'])
  assert.deepEqual(parts.filter((p) => p.mention).map((p) => p.text), ['@Marcel Duarte', '@Letícia Moraes'])
  assert.equal(parts.map((p) => p.text).join(''), 'Boa! @Marcel Duarte testa e @Letícia Moraes revisa')
  assert.deepEqual(m.splitMentions('sem menção', []), [{ text: 'sem menção', mention: false }])
  // Primeiro nome e sem acento também acendem; e-mail e palavra colada não.
  const loose = m.splitMentions('  @leticia e @Marcel, olhem; marcel@nevo.test', ['Letícia Moraes', 'Marcel Duarte'])
  assert.deepEqual(loose.filter((p) => p.mention).map((p) => p.text), ['@leticia', '@Marcel'])
  assert.equal(loose.map((p) => p.text).join(''), '  @leticia e @Marcel, olhem; marcel@nevo.test')
})
