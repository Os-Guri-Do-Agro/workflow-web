// Testes das pendências da spec 08 ("Ficou para depois") que viraram regra pura:
// - roadmap-lookahead.ts: "Próximos 14 dias" carrega o ano seguinte de 18/12 em diante;
// - note-draft.ts: o que fazer com o rascunho local da nota ao abrir.
//
// Como o board-order.test.mjs: compila o MÓDULO DE VERDADE com o esbuild do
// projeto (alias `@` -> src) e roda com o `node:test`.
//
// Uso: node scripts/harness/dia-pendencias.test.mjs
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

const { lookaheadYear, mergeMonths, AGENDA_DAYS } = await load('src/features/roadmap/roadmap-lookahead.ts')
const { draftDecision, textHash, CONFLICT_BASE, DRAFT_MAX_AGE_MS } = await load('src/features/notes/note-draft.ts')

test('agenda de 14 dias: hoje e os 13 seguintes', () => {
  assert.equal(AGENDA_DAYS, 14)
})

test('lookaheadYear: pede o ano seguinte quando a janela entra em janeiro (de 19/12 em diante)', () => {
  // A janela é hoje + 13 (14 dias): 18/12 vai até 31/12; 19/12 já pega 01/01.
  assert.equal(lookaheadYear('2026-12-17', 2026), null, '17/12 + 13 = 30/12')
  assert.equal(lookaheadYear('2026-12-18', 2026), null, '18/12 + 13 = 31/12, ainda no ano')
  assert.equal(lookaheadYear('2026-12-19', 2026), 2027, '19/12 + 13 = 01/01')
  assert.equal(lookaheadYear('2026-12-31', 2026), 2027)
  assert.equal(lookaheadYear('2026-06-10', 2026), null)
})

test('lookaheadYear: só com o ano de hoje à vista', () => {
  assert.equal(lookaheadYear('2026-12-25', 2025), null)
  assert.equal(lookaheadYear('2026-12-25', 2027), null)
})

test('mergeMonths: junta sem repetir o mês', () => {
  const shown = [{ key: '2026-11' }, { key: '2026-12' }]
  const extra = [{ key: '2027-01' }, { key: '2026-12' }]
  assert.deepEqual(mergeMonths(shown, extra).map((m) => m.key), ['2026-11', '2026-12', '2027-01'])
  assert.equal(mergeMonths(shown, []), shown, 'sem extra devolve a mesma lista')
})

const server = { title: 'Ata', content: '<p>um</p>' }
const now = Date.now()
const draft = (text, baseHash, writtenAt = now) => ({ ...text, baseHash, writtenAt })

test('rascunho: nenhum', () => {
  assert.equal(draftDecision(null, server, now), 'none')
})

test('rascunho igual ao servidor (o keepalive chegou depois): stale', () => {
  assert.equal(draftDecision(draft(server, textHash(server)), server, now), 'stale')
})

test('rascunho sobre o texto que o servidor ainda tem: recover', () => {
  const mine = { title: 'Ata', content: '<p>um dois</p>' }
  assert.equal(draftDecision(draft(mine, textHash(server)), server, now), 'recover')
})

test('outro lugar mudou o texto depois do rascunho: conflict', () => {
  const mine = { title: 'Ata', content: '<p>um dois</p>' }
  const theirs = { title: 'Ata', content: '<p>um três</p>' }
  assert.equal(draftDecision(draft(mine, textHash(server)), theirs, now), 'conflict')
})

test('rascunho escrito com a faixa de conflito aberta pergunta de novo', () => {
  const mine = { title: 'Ata', content: '<p>um dois</p>' }
  assert.equal(draftDecision(draft(mine, CONFLICT_BASE), server, now), 'conflict')
})

test('rascunho velho (mais de 30 dias) é esquecido', () => {
  const mine = { title: 'Ata', content: '<p>um dois</p>' }
  assert.equal(draftDecision(draft(mine, textHash(server), now - DRAFT_MAX_AGE_MS - 1), server, now), 'stale')
})

test('textHash separa título de texto', () => {
  assert.notEqual(textHash({ title: 'ab', content: 'c' }), textHash({ title: 'a', content: 'bc' }))
  assert.equal(textHash(server), textHash({ ...server }))
})
