// Testes das peças comuns do padrão de experiência (spec
// docs/specs/2026/q4/q4-3/central/09-experiencia.md): atualização otimista,
// toast "Desfazer", pré-carregamento de rota e atraso do esqueleto.
//
// O front não tem vitest. Como o board-order.test.mjs, este roteiro compila os
// MÓDULOS DE VERDADE com o esbuild do projeto (alias `@` -> src) num pacote só
// (mesma instância de vue, vue-router e vue-query) e roda com o `node:test`. O
// vue-sonner vira um dublê que grava cada toast (os ganchos `onAutoClose`,
// `onDismiss` e a ação ficam na mão do teste).
//
// Uso: node scripts/harness/experiencia-ux.test.mjs
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

const SONNER_STUB = `
const calls = (globalThis.__sonnerCalls = [])
function push(type, message, opts) { calls.push({ type, message, opts }); return opts && opts.id }
export function toast(message, opts) { return push('default', message, opts) }
toast.error = (m, o) => push('error', m, o)
toast.success = (m, o) => push('success', m, o)
toast.warning = (m, o) => push('warning', m, o)
toast.info = (m, o) => push('info', m, o)
toast.dismiss = (id) => {
  calls.push({ type: 'dismiss', id })
  const t = calls.find((c) => c.opts && c.opts.id === id && c.type !== 'dismiss')
  if (t && t.opts.onDismiss) t.opts.onDismiss(t)
}
`

async function load() {
  const out = await esbuild.build({
    stdin: {
      contents: `
        export * from '@/composables/ux/optimistic'
        export * from '@/composables/ux/undo-toast'
        export * from '@/composables/ux/prefetch'
        export { useDelayedFlag } from '@/composables/ux/useDelayedFlag'
        export { QueryClient } from '@tanstack/vue-query'
        export { createRouter, createMemoryHistory } from 'vue-router'
        export { ref, effectScope } from 'vue'
      `,
      resolveDir: ROOT,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    alias: { '@': path.join(ROOT, 'src') },
    plugins: [
      {
        name: 'sonner-stub',
        setup(build) {
          build.onResolve({ filter: /^vue-sonner$/ }, () => ({ path: 'vue-sonner', namespace: 'stub' }))
          build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: SONNER_STUB, loader: 'js' }))
        },
      },
    ],
    define: {
      'process.env.NODE_ENV': '"production"',
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    logLevel: 'silent',
  })
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))
}

const ux = await load()
const calls = () => globalThis.__sonnerCalls
const lastOf = (type) => [...calls()].reverse().find((c) => c.type === type)
const flush = () => new Promise((r) => setImmediate(r))
const flushAll = async (n = 5) => {
  for (let i = 0; i < n; i++) await flush()
}
function setNavigator(connection) {
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true, connection }, configurable: true, writable: true })
}
setNavigator(undefined)

// ── useDelayedFlag (X1, X5) ──────────────────────────────────────────────────
test('atraso: só liga depois de 200 ms e nunca liga se a espera acabou antes', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 })
  try {
    const scope = ux.effectScope()
    scope.run(() => {
      const src = ux.ref(false)
      const flag = ux.useDelayedFlag(src, { delay: 200 })
      src.value = true
      mock.timers.tick(199)
      assert.equal(flag.value, false, 'antes de 200 ms não aparece')
      mock.timers.tick(1)
      assert.equal(flag.value, true, 'aos 200 ms aparece')
      src.value = false
      assert.equal(flag.value, false, 'sem mínimo, some junto com a origem')

      const fast = ux.ref(true)
      const never = ux.useDelayedFlag(fast, { delay: 200 })
      mock.timers.tick(150)
      fast.value = false
      mock.timers.tick(1000)
      assert.equal(never.value, false, 'rede rápida não pisca')
    })
    scope.stop()
  } finally {
    mock.timers.reset()
  }
})

test('atraso: minDuration segura o indicador e delay 0 liga na hora', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 })
  try {
    const scope = ux.effectScope()
    scope.run(() => {
      const src = ux.ref(true)
      const flag = ux.useDelayedFlag(src, { delay: 200, minDuration: 400 })
      mock.timers.tick(200)
      assert.equal(flag.value, true)
      mock.timers.tick(50)
      src.value = false
      mock.timers.tick(349)
      assert.equal(flag.value, true, 'fica até completar 400 ms à vista')
      mock.timers.tick(1)
      assert.equal(flag.value, false)
      // Voltou a carregar durante o mínimo: continua ligado sem piscar.
      src.value = true
      mock.timers.tick(200)
      src.value = false
      mock.timers.tick(100)
      src.value = true
      mock.timers.tick(1000)
      assert.equal(flag.value, true)
      const now = ux.useDelayedFlag(true, { delay: 0 })
      assert.equal(now.value, true)
    })
    scope.stop()
  } finally {
    mock.timers.reset()
  }
})

// ── Otimista (X2) ────────────────────────────────────────────────────────────
function boardClient() {
  const qc = new ux.QueryClient({ defaultOptions: { queries: { retry: false } } })
  qc.setQueryData(['boards', 'm1', { filtro: 'todos' }], [{ id: 't1', status: 'TODO' }, { id: 't2', status: 'TODO' }])
  qc.setQueryData(['boards', 'm1', { filtro: 'meus' }], [{ id: 't1', status: 'TODO' }])
  qc.setQueryData(['activity', 't1'], { id: 't1', status: 'TODO' })
  return qc
}
const setStatus = (list, v) => list.map((t) => (t.id === v.id ? { ...t, status: v.status } : t))
const moveOptions = (extra = {}) => ({
  mutationFn: async () => ({}),
  optimistic: (v) => [
    { queryKey: ['boards', 'm1'], update: (list) => setStatus(list, v) },
    { queryKey: ['activity', v.id], exact: true, update: (a) => ({ ...a, status: v.status }) },
  ],
  ...extra,
})

test('otimista: muda todas as listas da chave na hora e invalida no fim', async () => {
  const qc = boardClient()
  const invalidated = []
  const orig = qc.invalidateQueries.bind(qc)
  qc.invalidateQueries = (f) => (invalidated.push(JSON.stringify(f.queryKey)), orig(f))
  const h = ux.optimisticHandlers(qc, moveOptions())
  const vars = { id: 't1', status: 'IN_PROGRESS' }
  const ctx = await h.onMutate(vars)
  assert.equal(qc.getQueryData(['boards', 'm1', { filtro: 'todos' }])[0].status, 'IN_PROGRESS')
  assert.equal(qc.getQueryData(['boards', 'm1', { filtro: 'meus' }])[0].status, 'IN_PROGRESS')
  assert.equal(qc.getQueryData(['activity', 't1']).status, 'IN_PROGRESS')
  assert.equal(ctx.snapshots.length, 3)
  await h.onSettled({}, null, vars, ctx)
  assert.deepEqual(invalidated.sort(), ['["activity","t1"]', '["boards","m1"]'])
})

test('otimista: erro da API volta ao estado anterior e explica com "Tentar de novo"', async () => {
  const qc = boardClient()
  const retried = []
  const h = ux.optimisticHandlers(qc, moveOptions(), (v) => retried.push(v))
  const vars = { id: 't1', status: 'DONE' }
  const ctx = await h.onMutate(vars)
  h.onError({ isAxiosError: true, response: { status: 400, data: { message: 'Revisados pede os três testes.' } } }, vars, ctx)
  assert.equal(qc.getQueryData(['boards', 'm1', { filtro: 'todos' }])[0].status, 'TODO')
  assert.equal(qc.getQueryData(['activity', 't1']).status, 'TODO')
  const err = lastOf('error')
  assert.equal(err.message, 'Revisados pede os três testes.')
  assert.equal(err.opts.action.label, 'Tentar de novo')
  err.opts.action.onClick()
  assert.deepEqual(retried, [vars])
  await h.onSettled(undefined, new Error('x'), vars, ctx)
})

test('otimista: sem rede a frase diz o que fazer; mensagem própria e error:false', async () => {
  const qc = boardClient()
  const h = ux.optimisticHandlers(qc, moveOptions())
  const vars = { id: 't2', status: 'DONE' }
  let ctx = await h.onMutate(vars)
  h.onError({ isAxiosError: true }, vars, ctx)
  assert.match(lastOf('error').message, /^Sem conexão\. A mudança foi desfeita/)
  await h.onSettled(undefined, {}, vars, ctx)
  const own = ux.optimisticHandlers(qc, moveOptions({ error: 'Não deu para mover a tarefa.' }))
  ctx = await own.onMutate(vars)
  own.onError(new Error('boom'), vars, ctx)
  assert.equal(lastOf('error').message, 'Não deu para mover a tarefa.')
  await own.onSettled(undefined, {}, vars, ctx)
  const before = calls().length
  const quiet = ux.optimisticHandlers(qc, moveOptions({ error: false }))
  ctx = await quiet.onMutate(vars)
  quiet.onError(new Error('boom'), vars, ctx)
  assert.equal(calls().filter((c) => c.type === 'error').length, calls().slice(0, before).filter((c) => c.type === 'error').length)
  await quiet.onSettled(undefined, {}, vars, ctx)
})

test('otimista: duas escritas seguidas na mesma lista só buscam de novo depois da última', async () => {
  const qc = boardClient()
  const invalidated = []
  const orig = qc.invalidateQueries.bind(qc)
  qc.invalidateQueries = (f) => (invalidated.push(JSON.stringify(f.queryKey)), orig(f))
  const h = ux.optimisticHandlers(qc, moveOptions())
  const a = { id: 't1', status: 'IN_PROGRESS' }
  const b = { id: 't2', status: 'DONE' }
  const ca = await h.onMutate(a)
  const cb = await h.onMutate(b)
  assert.equal(ux.hasPendingWrite(['boards', 'm1']), true)
  await h.onSettled({}, null, a, ca)
  assert.ok(!invalidated.includes('["boards","m1"]'), 'a primeira não busca: a segunda ainda está no ar')
  await h.onSettled({}, null, b, cb)
  assert.ok(invalidated.includes('["boards","m1"]'), 'a última busca')
  assert.equal(ux.hasPendingWrite(['boards', 'm1']), false)
})

test('otimista: erro com outra escrita no ar não apaga a mudança dela (rollback ou busca)', async () => {
  const qc = boardClient()
  const h = ux.optimisticHandlers(qc, moveOptions({ error: false }))
  const a = { id: 't1', status: 'IN_PROGRESS' }
  const b = { id: 't2', status: 'DONE' }
  const ca = await h.onMutate(a)
  const cb = await h.onMutate(b)
  h.onError(new Error('a falhou'), a, ca)
  // Sem rollback: a foto de antes apagaria t2; fica para a busca do servidor.
  assert.equal(qc.getQueryData(['boards', 'm1', { filtro: 'todos' }])[1].status, 'DONE')
  await h.onSettled(undefined, {}, a, ca)
  await h.onSettled({}, null, b, cb)

  const qc2 = boardClient()
  const withRollback = ux.optimisticHandlers(qc2, {
    mutationFn: async () => ({}),
    error: false,
    optimistic: (v) => [
      {
        queryKey: ['boards', 'm1'],
        update: (list) => setStatus(list, v),
        rollback: (list) => setStatus(list, { id: v.id, status: 'TODO' }),
      },
    ],
  })
  const c1 = await withRollback.onMutate(a)
  const c2 = await withRollback.onMutate(b)
  withRollback.onError(new Error('a falhou'), a, c1)
  const list = qc2.getQueryData(['boards', 'm1', { filtro: 'todos' }])
  assert.equal(list[0].status, 'TODO', 'a voltou pela inversa')
  assert.equal(list[1].status, 'DONE', 'b continua')
  await withRollback.onSettled(undefined, {}, a, c1)
  await withRollback.onSettled({}, null, b, c2)
})

test('otimista: busca em andamento é cancelada e não sobrescreve a tela', async () => {
  const qc = boardClient()
  let release
  const slow = qc.fetchQuery({
    queryKey: ['activity', 't1'],
    queryFn: () => new Promise((r) => (release = () => r({ id: 't1', status: 'TODO', velho: true }))),
    staleTime: 0,
  }).catch(() => 'cancelada')
  await flush()
  const h = ux.optimisticHandlers(qc, moveOptions())
  const vars = { id: 't1', status: 'IN_TESTING' }
  const ctx = await h.onMutate(vars)
  release()
  await slow
  await flushAll()
  assert.equal(qc.getQueryData(['activity', 't1']).status, 'IN_TESTING')
  assert.equal(qc.getQueryData(['activity', 't1']).velho, undefined)
  await h.onSettled({}, null, vars, ctx)
})

test('otimista: undo mostra o toast Desfazer na hora e some se a escrita falhar', async () => {
  const qc = boardClient()
  const undone = []
  const h = ux.optimisticHandlers(
    qc,
    moveOptions({ error: false, undo: { message: (v) => `Tarefa movida para ${v.status}`, run: (v) => undone.push(v) } }),
  )
  const vars = { id: 't1', status: 'IN_TESTING' }
  const ctx = await h.onMutate(vars)
  const shown = lastOf('default')
  assert.equal(shown.message, 'Tarefa movida para IN_TESTING')
  assert.equal(shown.opts.action.label, 'Desfazer')
  h.onError(new Error('x'), vars, ctx)
  assert.equal(lastOf('dismiss').id, shown.opts.id, 'o Desfazer some quando a mudança nem aconteceu')
  assert.equal(undone.length, 0)
  await h.onSettled(undefined, {}, vars, ctx)
})

// ── Toast "Desfazer" (X3) ────────────────────────────────────────────────────
test('desfazer: 6 s, "Desfazer", e o clique desfaz uma vez só', async () => {
  let undos = 0
  let commits = 0
  const handle = ux.undoToast({ message: 'Tarefa arquivada', undo: () => undos++, commit: () => commits++ })
  const t = lastOf('default')
  assert.equal(t.message, 'Tarefa arquivada')
  assert.equal(t.opts.duration, 6000)
  assert.equal(t.opts.action.label, 'Desfazer')
  assert.equal(t.opts.testId, 'undo-toast')
  assert.equal(ux.openUndoToasts() >= 1, true)
  t.opts.action.onClick({ preventDefault() {} })
  assert.equal(await handle.settled, 'undone')
  t.opts.onAutoClose(t)
  t.opts.onDismiss(t)
  await flushAll()
  assert.equal(undos, 1)
  assert.equal(commits, 0, 'desfeito não grava')
  assert.equal(await handle.undo(), false)
})

test('desfazer: tempo acabou grava (modo adiado); fechar no X também', async () => {
  let commits = 0
  const a = ux.undoToast({ message: 'Nota na lixeira', undo: () => {}, commit: () => commits++ })
  const ta = lastOf('default')
  ta.opts.onAutoClose(ta)
  assert.equal(await a.settled, 'committed')
  await flushAll()
  assert.equal(commits, 1)
  assert.equal(await a.undo(), false, 'depois de gravar não desfaz')
  const b = ux.undoToast({ message: 'Outra', undo: () => {}, commit: () => commits++ })
  b.dismiss()
  assert.equal(await b.settled, 'committed')
  await flushAll()
  assert.equal(commits, 2)
})

test('desfazer: falha ao desfazer ou ao gravar vira toast de erro com frase de gente', async () => {
  const a = ux.undoToast({ message: 'X', undo: () => Promise.reject(new Error('rede')) })
  await a.undo()
  assert.equal(lastOf('error').message, 'Não deu para desfazer agora. Tente de novo em instantes.')
  let reverted = false
  ux.undoToast({ message: 'Y', undo: () => {}, commit: () => Promise.reject(new Error('400')), onCommitError: () => (reverted = true) })
  const t = lastOf('default')
  t.opts.onAutoClose(t)
  await flushAll()
  assert.equal(reverted, true)
  assert.equal(lastOf('error').message, 'Não deu para salvar. A mudança foi desfeita.')
})

// ── Pré-carregamento (X4) ────────────────────────────────────────────────────
function prefetchSetup() {
  const log = []
  const viewA = (ctx) => log.push(['view-a', ctx.route.fullPath])
  const routes = [
    { path: '/', name: 'home', component: () => (log.push(['code', 'home']), Promise.resolve({ default: {} })) },
    { path: '/a', name: 'a', component: () => (log.push(['code', 'a']), Promise.resolve({ default: {}, prefetch: viewA })) },
    {
      path: '/b/:id',
      name: 'b',
      component: () => (log.push(['code', 'b']), Promise.resolve({ default: {} })),
      meta: { prefetch: ({ route }) => log.push(['meta-b', route.params.id]) },
    },
    { path: '/c', name: 'c', component: { render: () => null } },
  ]
  const router = ux.createRouter({ history: ux.createMemoryHistory(), routes })
  const qc = new ux.QueryClient()
  let session = true
  ux.installPrefetch(router, qc, { links: false, canFetch: () => session })
  return { router, qc, log, setSession: (v) => (session = v) }
}

test('pré-carregamento: espera 80 ms de intenção, baixa código e consulta da rota', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 })
  try {
    const { router, log } = prefetchSetup()
    await router.push('/')
    log.length = 0
    ux.prefetchRoute('/b/7')
    mock.timers.tick(79)
    await flushAll()
    assert.deepEqual(log, [], 'antes de 80 ms nada')
    mock.timers.tick(1)
    await flushAll()
    assert.deepEqual(log, [['meta-b', '7'], ['code', 'b']], 'consulta sai junto com o código')
    // Na mesma janela de 10 s a consulta não repete (o código vem do cache).
    log.length = 0
    await ux.prefetchRouteNow('/b/7')
    assert.deepEqual(log, [['code', 'b']])
    mock.timers.tick(10_001)
    log.length = 0
    await ux.prefetchRouteNow('/b/7')
    assert.deepEqual(log, [['meta-b', '7'], ['code', 'b']], 'passados 10 s, busca de novo')
    // Consulta exportada pela própria view roda quando o código chega.
    log.length = 0
    await ux.prefetchRouteNow('/a')
    assert.deepEqual(log, [['code', 'a'], ['view-a', '/a']])
  } finally {
    mock.timers.reset()
  }
})

test('pré-carregamento: um alvo por vez, cancelar, rota atual e rota que não existe', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 2_000_000 })
  try {
    const { router, log } = prefetchSetup()
    await router.push('/')
    log.length = 0
    ux.prefetchRoute('/a')
    mock.timers.tick(40)
    ux.prefetchRoute('/b/1')
    mock.timers.tick(80)
    await flushAll()
    assert.deepEqual(log.map((l) => l[1]), ['1', 'b'], 'o ponteiro que passou por /a não baixou /a')
    log.length = 0
    ux.prefetchRoute('/b/2')
    mock.timers.tick(50)
    ux.cancelPrefetchRoute('/b/2')
    mock.timers.tick(200)
    await flushAll()
    assert.deepEqual(log, [], 'cancelado antes dos 80 ms')
    await ux.prefetchRouteNow('/')
    await ux.prefetchRouteNow('/nao/existe/mesmo')
    await ux.prefetchRouteNow('/c')
    assert.deepEqual(log, [], 'rota atual, desconhecida e sem pedaço: nada')
  } finally {
    mock.timers.reset()
  }
})

test('pré-carregamento: rede lenta só código, 2G e economia nada, sem sessão só código', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 3_000_000 })
  try {
    const { router, log, setSession } = prefetchSetup()
    await router.push('/')
    setNavigator({ effectiveType: '3g' })
    log.length = 0
    await ux.prefetchRouteNow('/b/30')
    assert.deepEqual(log, [['code', 'b']])
    setNavigator({ effectiveType: '2g' })
    log.length = 0
    await ux.prefetchRouteNow('/b/31')
    assert.deepEqual(log, [])
    setNavigator({ effectiveType: '4g', saveData: true })
    await ux.prefetchRouteNow('/b/32')
    assert.deepEqual(log, [])
    setNavigator(undefined)
    setSession(false)
    await ux.prefetchRouteNow('/b/33')
    assert.deepEqual(log, [['code', 'b']])
  } finally {
    setNavigator(undefined)
    mock.timers.reset()
  }
})

test('pré-carregamento: busca que falha não deixa erro no cache', async () => {
  const qc = new ux.QueryClient()
  await ux.prefetchQuerySafely(qc, { queryKey: ['x', 1], queryFn: () => Promise.reject(new Error('404')) })
  assert.equal(qc.getQueryCache().find({ queryKey: ['x', 1] }), undefined)
  await ux.prefetchQuerySafely(qc, { queryKey: ['x', 2], queryFn: () => Promise.resolve({ ok: 1 }) })
  assert.deepEqual(qc.getQueryData(['x', 2]), { ok: 1 })
})
