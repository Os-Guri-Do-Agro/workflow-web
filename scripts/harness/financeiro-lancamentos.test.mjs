// Testes de função pura dos Lançamentos do Financeiro (spec central/02 e 09):
// - entries-filter.ts: o filtro que a tela monta a partir da URL;
// - entries-trash.ts: lixeira em lote com Desfazer (o que sai, o que fica, as
//   somas da página e a volta).
//
// Como o tarefas-instantaneas.test.mjs: compila o MÓDULO DE VERDADE com o
// esbuild do projeto (alias `@` -> src) e roda com o `node:test`. O relógio fica
// parado em 10/12/2026 (Brasília), porque o filtro padrão é o mês corrente.
//
// Uso: node scripts/harness/financeiro-lancamentos.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

// Relógio parado: `new Date()` e `Date.now()` sem argumento caem em 10/12/2026 12h (Brasília).
const FIXED = Date.parse('2026-12-10T15:00:00Z')
const RealDate = Date
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [FIXED]))
  }
  static now() {
    return FIXED
  }
}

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

const { entriesFilterFrom, monthFrom, yearFrom, noteStatusFrom } = await load('src/features/finance/entries-filter.ts')
const { splitTrashable, trashMessage, trashKeptNote, withoutEntries, restoreOutcome } = await load('src/features/finance/entries-trash.ts')

// ── Filtro pela URL ─────────────────────────────────────────────────────────

test('filtro padrão dos Lançamentos (o que a tela abre sem query)', () => {
  assert.deepEqual(entriesFilterFrom({}, ['c1']), {
    companyIds: ['c1'], from: '2026-12-01', to: '2026-12-31', kind: null, status: null, category: null,
    costCenter: null, q: null, overdue: false, page: 1, pageSize: 50, sort: '-date',
  })
})

test('filtro com URL cheia', () => {
  const f = entriesFilterFrom({ mes: '2026-02', tipo: 'INCOME', situacao: 'PAID', categoria: 'Aluguel', centro: 'X', q: 'luz', ordem: 'amount', pagina: '3' }, ['a', 'b'])
  assert.equal(f.from, '2026-02-01'); assert.equal(f.to, '2026-02-28')
  assert.equal(f.kind, 'INCOME'); assert.equal(f.status, 'PAID'); assert.equal(f.sort, 'amount'); assert.equal(f.page, 3)
  assert.equal(f.category, 'Aluguel'); assert.equal(f.costCenter, 'X'); assert.equal(f.q, 'luz')
})

test('período à mão ganha do mês; vencidos zera o período', () => {
  assert.deepEqual([entriesFilterFrom({ mes: '2026-02', de: '2026-01-05', ate: '2026-01-09' }, []).from, entriesFilterFrom({ de: '2026-01-05', ate: '2026-01-09' }, []).to], ['2026-01-05', '2026-01-09'])
  const v = entriesFilterFrom({ vencidos: '1', mes: '2026-02' }, [])
  assert.equal(v.from, null); assert.equal(v.to, null); assert.equal(v.overdue, true)
})

test('valores inválidos caem no padrão', () => {
  const f = entriesFilterFrom({ tipo: 'X', situacao: ['PAID'], ordem: 'zzz', pagina: '-4', mes: '2026-13' }, [])
  assert.equal(f.kind, null); assert.equal(f.status, null); assert.equal(f.sort, '-date'); assert.equal(f.page, 1); assert.equal(f.from, '2026-12-01')
})

test('mês, ano e situação das notas', () => {
  assert.equal(monthFrom({ competencia: '2026-10' }, 'competencia', () => '2026-11'), '2026-10')
  assert.equal(monthFrom({}, 'competencia', () => '2026-11'), '2026-11')
  assert.equal(yearFrom({ ano: '2025' }), 2025)
  assert.equal(yearFrom({ ano: '1999' }), 2026)
  assert.equal(yearFrom({}), 2026)
  assert.equal(noteStatusFrom({ status: 'SENT' }), 'SENT')
  assert.equal(noteStatusFrom({ status: 'MISSING' }), null)
  assert.equal(noteStatusFrom({}), null)
})

// ── Lixeira em lote ─────────────────────────────────────────────────────────

const page = {
  items: [
    { id: 'a', kind: 'EXPENSE', status: 'PAID', amountCents: 1000 },
    { id: 'b', kind: 'EXPENSE', status: 'PLANNED', amountCents: 300 },
    { id: 'c', kind: 'INCOME', status: 'PAID', amountCents: 5000 },
    { id: 'd', kind: 'INCOME', status: 'PLANNED', amountCents: 700 },
  ],
  total: 120,
  sums: { income: 5000, expense: 1000, plannedIncome: 700, plannedExpense: 300 },
  extra: 'mantém',
}

test('splitTrashable deixa de fora o pagamento de nota', () => {
  const r = splitTrashable([{ id: '1' }, { id: '2', fiscalNoteId: 'n' }, { id: '3', fiscalNoteId: null }])
  assert.deepEqual(r.trash.map((e) => e.id), ['1', '3'])
  assert.deepEqual(r.kept.map((e) => e.id), ['2'])
})

test('mensagens no singular e no plural, sem travessão', () => {
  assert.equal(trashMessage(1), '1 lançamento na lixeira')
  assert.equal(trashMessage(3), '3 lançamentos na lixeira')
  assert.equal(trashMessage(1200), '1.200 lançamentos na lixeira')
  assert.equal(trashKeptNote(0), undefined)
  assert.match(trashKeptNote(1), /^1 pagamento de nota fiscal ficou de fora/)
  assert.match(trashKeptNote(2), /^2 pagamentos de nota fiscal ficaram de fora/)
  for (const s of [trashMessage(2), trashKeptNote(1), trashKeptNote(2)]) assert.ok(!s.includes('—'))
})

test('withoutEntries tira linha, total e somas pela regra tipo x situação', () => {
  const r = withoutEntries(page, ['a', 'd'])
  assert.deepEqual(r.items.map((e) => e.id), ['b', 'c'])
  assert.equal(r.total, 118)
  assert.deepEqual(r.sums, { income: 5000, expense: 0, plannedIncome: 0, plannedExpense: 300 })
  assert.equal(r.extra, 'mantém')
  // não muta a original
  assert.equal(page.items.length, 4)
  assert.equal(page.sums.expense, 1000)
  const r2 = withoutEntries(page, ['b', 'c'])
  assert.deepEqual(r2.sums, { income: 0, expense: 1000, plannedIncome: 700, plannedExpense: 0 })
})

test('withoutEntries devolve a mesma página quando nada dela sai', () => {
  assert.equal(withoutEntries(page, ['zz']), page)
  assert.equal(withoutEntries(page, new Set()), page)
})

test('withoutEntries nunca deixa total negativo', () => {
  assert.equal(withoutEntries({ ...page, total: 1 }, ['a', 'b']).total, 0)
})

test('restoreOutcome: 404 não é falha (já estava de volta)', () => {
  assert.deepEqual(restoreOutcome([{ ok: true }, { ok: false, status: 404 }, { ok: false, status: 403 }, { ok: false }]), {
    restored: 1,
    failed: 2,
  })
  assert.deepEqual(restoreOutcome([]), { restored: 0, failed: 0 })
})
