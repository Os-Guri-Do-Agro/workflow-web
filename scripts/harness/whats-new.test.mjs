// "O que há de novo" (src/features/whats-new/releases.ts): as funções puras e as
// regras de TODA entrada do catálogo (a cada publicação entra uma nova, e este
// teste segura o formato). Compila o módulo de verdade com o esbuild do projeto.
//
// Uso: node scripts/harness/whats-new.test.mjs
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
  entryPoints: [path.join(ROOT, 'src/features/whats-new/releases.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
})
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'whats-new-')), 'm.mjs')
fs.writeFileSync(tmp, out.outputFiles[0].text)
const m = await import(pathToFileURL(tmp).href)

const list = [{ id: 'c' }, { id: 'b' }, { id: 'a' }]

test('não vistas: as que vêm antes da última vista; primeira vez e id sumido contam tudo', () => {
  assert.equal(m.unseenCount('c', list), 0)
  assert.equal(m.unseenCount('b', list), 1)
  assert.equal(m.unseenCount('a', list), 2)
  assert.equal(m.unseenCount(null, list), 3)
  assert.equal(m.unseenCount('sumiu', list), 3)
  assert.equal(m.latestReleaseId(list), 'c')
  assert.equal(m.latestReleaseId([]), null)
})

test('data da entrada: dia e mês, e o ano só quando não é o corrente', () => {
  const today = new Date('2026-12-15T12:00:00')
  assert.equal(m.releaseDateLabel('2026-12-15', today), '15 de dez')
  assert.equal(m.releaseDateLabel('2025-03-02', today), '2 de mar de 2025')
})

test('o catálogo: id único, da mais nova para a mais antiga, item com texto, link interno, sem travessão', () => {
  const ids = m.RELEASES.map((r) => r.id)
  assert.equal(new Set(ids).size, ids.length, 'id repetido')
  for (let i = 1; i < m.RELEASES.length; i++) {
    assert.ok(m.RELEASES[i - 1].date >= m.RELEASES[i].date, `fora de ordem: ${ids[i - 1]} antes de ${ids[i]}`)
  }
  for (const r of m.RELEASES) {
    assert.match(r.date, /^\d{4}-\d{2}-\d{2}$/)
    assert.ok(r.id.startsWith(r.date), `id ${r.id} não começa pela data`)
    assert.ok(r.items.length > 0, `${r.id} sem itens`)
    for (const item of r.items) {
      assert.ok(item.title.trim() && item.text.trim(), `${r.id}: item sem título ou texto`)
      assert.ok(['novo', 'melhoria', 'correcao'].includes(item.kind))
      if (item.to) assert.ok(item.to.startsWith('/') && !item.to.startsWith('//'), `${r.id}: link externo ${item.to}`)
    }
    const all = JSON.stringify(r)
    assert.ok(!all.includes('—'), `${r.id} tem travessão`)
  }
})
