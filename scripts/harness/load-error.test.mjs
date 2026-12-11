// Testes do erro honesto ao carregar uma tela (src/lib/load-error.ts, spec
// docs/specs/2026/q4/q4-3/central/15-acabamento-geral.md, D7).
//
// Compila o MÓDULO DE VERDADE com o esbuild do projeto e roda com `node:test`,
// como o nav-catalog.test.mjs. Os erros são objetos no formato do axios (o
// helper não importa o axios: lê `response.status`, `code` e `isAxiosError`).
//
// Uso (de qualquer pasta):
//   node scripts/harness/load-error.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

async function loadModule(entry) {
  const out = await esbuild.build({
    entryPoints: [path.join(ROOT, entry)],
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

const { describeLoadError, loadErrorKind, errorStatus } = await loadModule('src/lib/load-error.ts')

/** Erro do axios com resposta. */
const http = (status) => ({ isAxiosError: true, message: `Request failed with status code ${status}`, response: { status, data: {} } })
/** Erro do axios sem resposta (rede caiu ou tempo esgotado). */
const noResponse = (code = 'ERR_NETWORK') => ({ isAxiosError: true, code, message: 'Network Error', request: {} })

test('404 e 410: não existe (tentar de novo não adianta, a ação é sair)', () => {
  for (const s of [404, 410]) {
    const info = describeLoadError(http(s), {}, true)
    assert.equal(info.kind, 'not-found', String(s))
    assert.equal(info.action, 'leave')
    assert.equal(info.status, s)
  }
})

test('401 e 403: sem acesso', () => {
  for (const s of [401, 403]) assert.equal(loadErrorKind(http(s), true), 'forbidden', String(s))
  assert.equal(describeLoadError(http(403), {}, true).title, 'Sem acesso')
})

test('5xx e outros status: erro do servidor, com "Tentar de novo"', () => {
  for (const s of [500, 502, 503, 504, 400, 409, 422]) {
    const info = describeLoadError(http(s), {}, true)
    assert.equal(info.kind, 'server', String(s))
    assert.equal(info.action, 'retry')
    assert.equal(info.actionLabel, 'Tentar de novo')
  }
})

test('Sem resposta (rede, tempo esgotado, cancelado) ou navegador offline: sem conexão', () => {
  for (const code of ['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT']) {
    const info = describeLoadError(noResponse(code), {}, true)
    assert.equal(info.kind, 'offline', code)
    assert.equal(info.title, 'Sem conexão')
    assert.equal(info.status, null)
  }
  // Erro qualquer com o navegador sem internet.
  assert.equal(loadErrorKind(new Error('x'), false), 'offline')
  // fetch sem rede.
  assert.equal(loadErrorKind(new TypeError('Failed to fetch'), true), 'offline')
})

test('Erro de código (sem status, com internet): erro do servidor, nunca "sem conexão"', () => {
  assert.equal(loadErrorKind(new Error('Cannot read properties of undefined'), true), 'server')
  assert.equal(loadErrorKind(undefined, true), 'server')
  assert.equal(loadErrorKind(null, null), 'server')
  assert.equal(errorStatus('texto'), null)
})

test('O texto da tela entra por cima do padrão só no caso dela', () => {
  const texts = { 'not-found': { title: 'Esse mês não existe ou o link está errado', actionLabel: 'Ir para o mês atual' } }
  const nf = describeLoadError(http(404), texts, true)
  assert.equal(nf.title, 'Esse mês não existe ou o link está errado')
  assert.equal(nf.actionLabel, 'Ir para o mês atual')
  assert.ok(nf.description.length > 0, 'a descrição padrão fica')
  const off = describeLoadError(noResponse(), texts, true)
  assert.equal(off.title, 'Sem conexão')
})

test('Nenhum texto com travessão nem "A conexão com o servidor falhou" para o que não é rede', () => {
  const all = [http(404), http(403), http(500), noResponse()].map((e) => describeLoadError(e, {}, true))
  for (const info of all) {
    for (const t of [info.title, info.description, info.actionLabel]) assert.ok(!t.includes('—'), t)
  }
  for (const info of all.filter((i) => i.kind !== 'offline')) assert.ok(!/conex/i.test(info.title + info.description), info.kind)
})
