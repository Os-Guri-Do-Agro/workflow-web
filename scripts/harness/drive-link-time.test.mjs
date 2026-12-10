// Testes das regras de tempo do Drive (src/features/drive/link-time.ts, spec
// docs/specs/2026/q4/q4-3/central/08-telas-do-dia.md, D14): quando a URL
// renovada da capa fica velha e como o prazo do link público aparece.
//
// Mesmo padrão do share-kit.test.mjs: compila o MÓDULO DE VERDADE com o esbuild
// do projeto e roda com o `node:test`.
//
// Uso: node scripts/harness/drive-link-time.test.mjs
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
    entryPoints: [path.join(ROOT, 'src/features/drive/link-time.ts')],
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

const lt = await load()
// Datas locais (o rótulo usa a hora local, como a tela).
const now = new Date(2026, 11, 10, 16, 30, 0)

test('URL renovada: nova até 50 min, velha a partir daí', () => {
  const t = now.getTime()
  assert.equal(lt.isPreviewFresh(t, t), true)
  assert.equal(lt.isPreviewFresh(t, t + 49 * 60_000), true)
  assert.equal(lt.isPreviewFresh(t, t + 50 * 60_000), false)
  assert.equal(lt.isPreviewFresh(t, t + 61 * 60_000), false)
})

test('link sem prazo', () => {
  assert.deepEqual(lt.shareExpiry(null, now), { expired: false, label: 'Sem prazo' })
  assert.deepEqual(lt.shareExpiry('lixo', now), { expired: false, label: 'Sem prazo' })
})

test('link que ainda vale: "Expira em DD/MM às HH:MM"', () => {
  const at = new Date(2026, 11, 17, 9, 5).toISOString()
  assert.deepEqual(lt.shareExpiry(at, now), { expired: false, label: 'Expira em 17/12 às 09:05' })
})

test('link vencido não é ativo: "Expirou em"', () => {
  const at = new Date(2026, 11, 3, 10, 0).toISOString()
  assert.deepEqual(lt.shareExpiry(at, now), { expired: true, label: 'Expirou em 03/12 às 10:00' })
})

test('no instante exato ainda vale (mesma regra da API: expiresAt < agora recusa)', () => {
  assert.equal(lt.shareExpiry(now.toISOString(), now).expired, false)
  assert.equal(lt.shareExpiry(new Date(now.getTime() - 1).toISOString(), now).expired, true)
})

test('ano aparece só quando não é o corrente', () => {
  const at = new Date(2027, 0, 9, 18, 0).toISOString()
  assert.equal(lt.shareExpiry(at, now).label, 'Expira em 09/01/2027 às 18:00')
})

test('nenhum travessão no texto', () => {
  for (const at of [null, new Date(2026, 11, 17).toISOString(), new Date(2026, 0, 1).toISOString()]) {
    assert.ok(!/[–—]/.test(lt.shareExpiry(at, now).label))
  }
})
