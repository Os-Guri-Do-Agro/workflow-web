// Atualização do app (spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md,
// Parte A, AC1 e AC2): as regras puras de src/lib/app-update.ts.
// - quando conferir o version.json (aba visível, 1 vez por minuto, a cada 10 min);
// - o que conta como versão nova (id remoto de verdade e diferente; dev nunca);
// - a próxima troca de tela vira carregamento completo (e só troca de tela);
// - vite:preloadError recarrega no destino no máximo 1 vez a cada 30 s.
// Mais as peças estáticas: o cabeçalho no-store do vercel.json e o texto do aviso.
//
// O módulo não tem import: roda direto, sem esbuild.
// Uso: node --experimental-strip-types scripts/harness/app-update.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const m = await import(pathToFileURL(path.join(ROOT, 'src/lib/app-update.ts')).href)

const T0 = Date.parse('2026-12-15T12:00:00Z')
const SEC = 1000
const MIN = 60 * SEC
const base = { now: T0, lastCheckAt: T0 - 5 * MIN, visible: true, localId: 'mj3k2a-x7f9q1' }

// ── Quando conferir ──────────────────────────────────────────────────────────
test('constantes da spec: 60 s, 10 min, trava de 30 s e a chave nevo.reloadedAt', () => {
  assert.equal(m.CHECK_MIN_GAP_MS, 60 * SEC)
  assert.equal(m.CHECK_EVERY_MS, 10 * MIN)
  assert.equal(m.RELOAD_LOCK_MS, 30 * SEC)
  assert.equal(m.RELOADED_AT_KEY, 'nevo.reloadedAt')
  assert.equal(m.DEV_BUILD_ID, 'dev')
})

test('aba escondida não confere, por motivo nenhum', () => {
  for (const reason of ['visible', 'focus', 'tick', 'chunk']) {
    assert.equal(m.shouldCheck(reason, { ...base, visible: false, lastCheckAt: T0 - 60 * MIN }), false, reason)
    assert.equal(m.shouldCheck(reason, { ...base, visible: false, lastCheckAt: null }), false, reason)
  }
})

test('voltar à aba e foco: menos de 60 s desde a última não confere; 60 s ou mais confere', () => {
  for (const reason of ['visible', 'focus']) {
    assert.equal(m.shouldCheck(reason, { ...base, lastCheckAt: T0 - 59 * SEC }), false, `${reason} 59 s`)
    assert.equal(m.shouldCheck(reason, { ...base, lastCheckAt: T0 - 1 }), false, `${reason} 1 ms`)
    assert.equal(m.shouldCheck(reason, { ...base, lastCheckAt: T0 }), false, `${reason} 0 ms`)
    assert.equal(m.shouldCheck(reason, { ...base, lastCheckAt: T0 - 60 * SEC }), true, `${reason} 60 s`)
    assert.equal(m.shouldCheck(reason, { ...base, lastCheckAt: T0 - 3 * MIN }), true, `${reason} 3 min`)
  }
})

test('relógio periódico: só a cada 10 min desde a última conferência', () => {
  assert.equal(m.shouldCheck('tick', { ...base, lastCheckAt: T0 - 1 * MIN }), false)
  assert.equal(m.shouldCheck('tick', { ...base, lastCheckAt: T0 - 9 * MIN - 59 * SEC }), false)
  assert.equal(m.shouldCheck('tick', { ...base, lastCheckAt: T0 - 10 * MIN }), true)
  assert.equal(m.shouldCheck('tick', { ...base, lastCheckAt: T0 - 45 * MIN }), true)
})

test('pedaço que sumiu fora de troca de tela: confere antes do minuto, mas não em rajada (10 s)', () => {
  assert.equal(m.shouldCheck('chunk', { ...base, lastCheckAt: T0 - 9 * SEC }), false)
  assert.equal(m.shouldCheck('chunk', { ...base, lastCheckAt: T0 - 10 * SEC }), true)
})

test('não confere: build dev, ida já no ar ou versão nova já detectada', () => {
  assert.equal(m.shouldCheck('visible', { ...base, localId: 'dev' }), false)
  assert.equal(m.shouldCheck('tick', { ...base, localId: 'dev', lastCheckAt: null }), false)
  assert.equal(m.shouldCheck('visible', { ...base, localId: '' }), false)
  assert.equal(m.shouldCheck('visible', { ...base, inFlight: true }), false)
  assert.equal(m.shouldCheck('visible', { ...base, updateReady: true }), false)
  assert.equal(m.isCheckableBuild('dev'), false)
  assert.equal(m.isCheckableBuild(undefined), false)
  assert.equal(m.isCheckableBuild('mj3k2a-x7f9q1'), true)
})

test('nunca conferiu, ou relógio que voltou para trás: confere (com a aba visível)', () => {
  assert.equal(m.shouldCheck('focus', { ...base, lastCheckAt: null }), true)
  assert.equal(m.shouldCheck('focus', { ...base, lastCheckAt: T0 + 5 * MIN }), true)
})

// ── O que conta como versão nova ─────────────────────────────────────────────
test('id igual, vazio, ausente ou que não é texto: não é versão nova', () => {
  const local = 'mj3k2a-x7f9q1'
  for (const body of [
    { id: local },
    { id: ` ${local} ` },
    { id: '' },
    { id: '   ' },
    {},
    { version: 'outra' },
    { id: 123 },
    { id: null },
    null,
    undefined,
    'outra',
    42,
    [],
    [{ id: 'outra' }],
  ]) {
    assert.equal(m.isNewVersion(local, body), false, JSON.stringify(body))
  }
})

test('build dev nunca acha versão nova, nem com id remoto diferente', () => {
  assert.equal(m.isNewVersion('dev', { id: 'mj3k2a-x7f9q1' }), false)
  assert.equal(m.isNewVersion('', { id: 'mj3k2a-x7f9q1' }), false)
})

test('id remoto diferente do local: versão nova', () => {
  assert.equal(m.isNewVersion('mj3k2a-x7f9q1', { id: 'mj3k9z-a1b2c3' }), true)
  assert.equal(m.remoteBuildId({ id: ' mj3k9z-a1b2c3\n' }), 'mj3k9z-a1b2c3')
  assert.equal(m.remoteBuildId({ id: '' }), null)
})

// ── Próxima troca de tela ────────────────────────────────────────────────────
test('com versão nova, só a TROCA DE TELA (registro novo) vira carregamento completo', () => {
  const layout = { path: '/marketing' }
  const board = { path: '/board' }
  const note = { path: '/notes/:id' }
  const cards = { path: 'cartoes' }
  const ideas = { path: 'ideias' }
  const go = (from, to, updateReady = true) => m.shouldHardNavigate({ updateReady, fromMatched: from, toMatched: to })
  assert.equal(go([board], [note]), true, 'outra tela')
  assert.equal(go([layout, cards], [layout, ideas]), true, 'outra aba dentro do mesmo layout')
  assert.equal(go([note], [note]), false, 'mesma tela: nota nova que ganha id, filtro na URL')
  assert.equal(go([layout, cards], [layout]), false, 'subir para o pai não precisa de código novo')
  assert.equal(go([], [board]), false, 'primeira navegação: a página acabou de carregar')
  assert.equal(go([board], [note], false), false, 'sem versão nova, nada muda')
})

// ── vite:preloadError ────────────────────────────────────────────────────────
test('preloadError: permite a 1ª, recusa a 2ª em menos de 30 s e permite depois de 30 s', () => {
  // A mesma sequência que o runtime faz: lê nevo.reloadedAt, decide, grava.
  const session = new Map()
  const attempt = (now) => {
    const lastReloadAt = m.parseReloadedAt(session.get(m.RELOADED_AT_KEY) ?? null)
    const ok = m.shouldReloadOnPreloadError({ now, lastReloadAt, online: true, canRemember: true })
    if (ok) session.set(m.RELOADED_AT_KEY, String(now))
    return ok
  }
  assert.equal(attempt(T0), true, '1ª: recarrega')
  assert.equal(attempt(T0 + 1 * SEC), false, '2ª logo depois: não (sem laço)')
  assert.equal(attempt(T0 + 29 * SEC + 999), false, '29,999 s: ainda não')
  assert.equal(attempt(T0 + 30 * SEC), true, '30 s: pode de novo')
  assert.equal(attempt(T0 + 31 * SEC), false, 'e a trava recomeça do último')
  assert.equal(attempt(T0 + 2 * MIN), true)
})

test('preloadError: sem rede ou sem onde guardar a trava, não recarrega', () => {
  assert.equal(m.shouldReloadOnPreloadError({ now: T0, lastReloadAt: null, online: false, canRemember: true }), false)
  assert.equal(m.shouldReloadOnPreloadError({ now: T0, lastReloadAt: null, online: true, canRemember: false }), false)
  assert.equal(m.shouldReloadOnPreloadError({ now: T0, lastReloadAt: null }), true, 'padrão: com rede e com storage')
  assert.equal(m.shouldReloadOnPreloadError({ now: T0, lastReloadAt: T0 + 5 * MIN }), true, 'relógio que voltou não prende')
})

test('nevo.reloadedAt: só número positivo vale', () => {
  assert.equal(m.parseReloadedAt(String(T0)), T0)
  for (const raw of [null, undefined, '', '  ', 'abc', '0', '-5', 'NaN', 'Infinity', 123]) {
    assert.equal(m.parseReloadedAt(raw), null, String(raw))
  }
})

test('preloadError: recarrega só no destino de uma troca de tela (em curso ou que acabou de terminar)', () => {
  const t = (state) => m.preloadReloadTarget({ now: T0, pendingPath: null, lastNavigation: null, ...state })
  assert.equal(t({ pendingPath: '/notes/abc' }), '/notes/abc', 'em curso: o destino')
  assert.equal(t({ lastNavigation: { path: '/board', at: T0 - 2 * SEC } }), '/board', 'lazy da tela que acabou de abrir')
  assert.equal(t({ lastNavigation: { path: '/board', at: T0 - 3 * SEC } }), '/board')
  assert.equal(t({ lastNavigation: { path: '/board', at: T0 - 3 * SEC - 1 } }), null, 'pessoa parada na tela: não recarrega')
  assert.equal(t({}), null, 'hover num link sem troca de tela: não recarrega')
  assert.equal(t({ pendingPath: '/time', lastNavigation: { path: '/board', at: T0 } }), '/time', 'a em curso ganha')
})

// ── Peças estáticas ──────────────────────────────────────────────────────────
test('vercel.json: /version.json sem cache', () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'))
  const rule = vercel.headers.find((h) => h.source === '/version.json')
  assert.ok(rule, 'regra de cabeçalho para /version.json')
  const cache = rule.headers.find((x) => x.key === 'Cache-Control')
  assert.match(cache?.value ?? '', /no-store/)
  // Nenhuma outra regra põe Cache-Control que case com /version.json.
  for (const h of vercel.headers) {
    if (h === rule || !new RegExp(`^${h.source}$`).test('/version.json')) continue
    assert.ok(!h.headers.some((x) => x.key === 'Cache-Control'), `outra regra com Cache-Control: ${h.source}`)
  }
})

test('aviso: o texto da spec, com "Atualizar agora", e nenhum travessão', () => {
  const runtime = fs.readFileSync(path.join(ROOT, 'src/composables/useAppUpdate.ts'), 'utf8')
  assert.ok(runtime.includes("'Saiu uma versão nova do Nevo.'"))
  assert.ok(runtime.includes("label: 'Atualizar agora'"))
  for (const file of ['src/composables/useAppUpdate.ts', 'src/lib/app-update.ts']) {
    assert.ok(!fs.readFileSync(path.join(ROOT, file), 'utf8').includes('—'), `${file} tem travessão`)
  }
})
