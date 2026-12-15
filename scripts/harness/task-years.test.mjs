// Testes do ano das tarefas (spec docs/specs/2026/q4/q4-3/tarefas-com-ano.md, D7):
// - o ano em vista do menu: segue o mês aberto, o guardado em `tasks.year`, o padrão;
// - rótulos com e sem ano ("Q1 2027 • Jan-Fev-Mar", "Relatório Q1 2027",
//   "Janeiro de 2027");
// - mês anterior e próximo atravessando o ano (Dezembro de 2026 <-> Janeiro de 2027);
// - `currentMonthId` com dois anos carregados;
// - agrupar meses por ano (painel e cartão do assistente);
// - o contrato normalizado (API nova e a de antes do ano) e o prazo ao mudar de ano.
//
// Os módulos só têm `import type`: rodam direto, sem esbuild.
// Uso: node --experimental-strip-types scripts/harness/task-years.test.mjs
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href)

let passed = 0
const test = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok  ${name}`)
}

const y = await load('src/features/tasks/task-years.ts')
const cm = await load('src/core/components/shells/shared/current-month.ts')
const aa = await load('src/components/assistant/assistant-actions.ts')
const date = await load('src/utils/date.ts')

// ── Dados: Q4 de 2026 e Q1 de 2027, como a API nova devolve ───────────────────
const month = (id, name, number, year) => ({ id, name, number, year })
const Q4_2026 = {
  id: 'q4-26',
  label: 'Q4',
  year: 2026,
  months: [month('out26', 'Outubro', 10, 2026), month('nov26', 'Novembro', 11, 2026), month('dez26', 'Dezembro', 12, 2026)],
}
const Q1_2026 = {
  id: 'q1-26',
  label: 'Q1',
  year: 2026,
  months: [month('jan26', 'Janeiro', 1, 2026), month('fev26', 'Fevereiro', 2, 2026), month('mar26', 'Março', 3, 2026)],
}
const Q1_2027 = {
  id: 'q1-27',
  label: 'Q1',
  year: 2027,
  months: [month('jan27', 'Janeiro', 1, 2027), month('fev27', 'Fevereiro', 2, 2027), month('mar27', 'Março', 3, 2027)],
}
const TWO_YEARS = y.sortQuarters([Q1_2027, Q4_2026, Q1_2026])

// ── Ano em vista ─────────────────────────────────────────────────────────────
await test('ano guardado: vale se a API aceita (2026..corrente+1), senão nada', () => {
  assert.equal(y.parseStoredYear('2027', 2026), 2027)
  assert.equal(y.parseStoredYear('2026', 2026), 2026)
  assert.equal(y.parseStoredYear(null, 2026), null)
  assert.equal(y.parseStoredYear('', 2026), null)
  assert.equal(y.parseStoredYear('abc', 2026), null)
  assert.equal(y.parseStoredYear('2025', 2026), null, 'antes de 2026 o produto não existia')
  assert.equal(y.parseStoredYear('2099', 2026), null, 'nada de 2099 por URL nem por storage')
  assert.equal(y.parseStoredYear('2028', 2027), 2028, 'em 2027 o seguinte é 2028')
})

await test('o que fica em tasks.year: só o ano fora do corrente (o corrente apaga a chave)', () => {
  assert.equal(y.storedYearFor(2027, 2026), '2027')
  assert.equal(y.storedYearFor(2026, 2026), null)
  // Guardado em dezembro, "2027" volta como o corrente em janeiro: nada preso.
  assert.equal(y.viewYearFor({ picked: y.parseStoredYear('2027', 2027), current: 2027, years: [2026, 2027, 2028] }), 2027)
})

await test('padrão: sem escolha, o ano corrente', () => {
  assert.equal(y.viewYearFor({ picked: null, current: 2026, years: [2026, 2027] }), 2026)
  assert.equal(y.viewYearFor({ picked: null, current: 2026 }), 2026)
})

await test('guardado: o escolhido vale quando a empresa tem o ano; senão, o corrente', () => {
  assert.equal(y.viewYearFor({ picked: 2027, current: 2026, years: [2026, 2027] }), 2027)
  assert.equal(y.viewYearFor({ picked: 2028, current: 2026, years: [2026, 2027] }), 2026)
  // Lista de anos ainda carregando: vale o intervalo da API.
  assert.equal(y.viewYearFor({ picked: 2027, current: 2026, years: null }), 2027)
  assert.equal(y.viewYearFor({ picked: 2030, current: 2026, years: null }), 2026)
})

await test('segue o mês aberto: um mês de 2027 põe 2027 no menu, uma vez por abertura', () => {
  const open = (id) => ({ key: `month:${id}`, year: y.openYearOf(TWO_YEARS, { kind: 'month', id }) })
  // Abriu Janeiro de 2027: segue.
  const first = y.followOpenMonth(null, open('jan27'))
  assert.deepEqual(first, { year: 2027, followed: 'month:jan27' })
  // Ainda em Janeiro de 2027 (a pessoa escolheu 2026 no seletor): não volta a forçar.
  assert.equal(y.followOpenMonth(first.followed, open('jan27')), null)
  // Abriu Dezembro de 2026 pela seta: segue de novo.
  assert.deepEqual(y.followOpenMonth(first.followed, open('dez26')), { year: 2026, followed: 'month:dez26' })
  // Ano ainda desconhecido (lista carregando): espera, sem gastar a abertura.
  assert.equal(y.followOpenMonth(null, { key: 'month:xyz', year: null }), null)
  // Fora de Tarefas: nada.
  assert.equal(y.followOpenMonth('month:jan27', null), null)
})

await test('o que está aberto: mês, página cheia da tarefa e relatório', () => {
  assert.deepEqual(y.openTargetOf('/tasks/jan27'), { kind: 'month', id: 'jan27' })
  assert.deepEqual(y.openTargetOf('/tasks/jan27/t1'), { kind: 'month', id: 'jan27' })
  assert.deepEqual(y.openTargetOf('/relatorio/q1-27'), { kind: 'quarter', id: 'q1-27' })
  assert.equal(y.openTargetOf('/board'), null)
  assert.equal(y.openYearOf(TWO_YEARS, { kind: 'quarter', id: 'q1-27' }), 2027)
  assert.equal(y.openYearOf(TWO_YEARS, { kind: 'month', id: 'jan26' }), 2026)
  assert.equal(y.openYearOf(TWO_YEARS, { kind: 'month', id: 'nao-existe' }), null)
})

// ── Rótulos ──────────────────────────────────────────────────────────────────
await test('menu: o ano só fora do ano corrente', () => {
  assert.equal(y.quarterMenuTitle(Q4_2026, y.monthsShortLabel(Q4_2026.months), 2026), 'Q4 • Out-Nov-Dez')
  assert.equal(y.quarterMenuTitle(Q1_2027, y.monthsShortLabel(Q1_2027.months), 2026), 'Q1 2027 • Jan-Fev-Mar')
  assert.equal(y.reportTitle(Q4_2026, 2026), 'Relatório Q4')
  assert.equal(y.reportTitle(Q1_2027, 2026), 'Relatório Q1 2027')
  // Em 2027, o Q4 de 2026 é que ganha o ano.
  assert.equal(y.reportTitle(Q4_2026, 2027), 'Relatório Q4 2026')
  assert.equal(y.quarterTitle({ label: 'Q2' }, 2026), 'Q2', 'sem ano (API de antes): sem sufixo')
})

await test('quadro: título sempre com o ano; rótulo curto com o ano fora do corrente', () => {
  assert.equal(y.monthTitle(Q1_2027.months[0]), 'Janeiro de 2027')
  assert.equal(y.monthTitle(Q4_2026.months[2]), 'Dezembro de 2026')
  assert.equal(y.monthTitle({ name: 'Março' }), 'Março')
  assert.equal(y.monthLabelFor(Q4_2026.months[2], 2026), 'Dezembro')
  assert.equal(y.monthLabelFor(Q1_2027.months[0], 2026), 'Janeiro de 2027')
})

// ── Setas do quadro ──────────────────────────────────────────────────────────
await test('setas atravessam o ano: Dezembro de 2026 <-> Janeiro de 2027', () => {
  const dez = y.neighborMonths(TWO_YEARS, 'dez26')
  assert.equal(dez.next?.id, 'jan27')
  assert.equal(dez.prev?.id, 'nov26')
  const jan = y.neighborMonths(TWO_YEARS, 'jan27')
  assert.equal(jan.prev?.id, 'dez26')
  assert.equal(jan.next?.id, 'fev27')
})

await test('setas: sem o ano vizinho carregado (ou fora do intervalo), sem seta', () => {
  // Só 2026 carregado: Dezembro não tem próximo.
  assert.equal(y.neighborMonths([Q1_2026, Q4_2026], 'dez26').next, null)
  // Janeiro de 2026 é o primeiro mês do produto: não há anterior.
  assert.equal(y.neighborMonths(TWO_YEARS, 'jan26').prev, null)
  // Q2 e Q3 de 2026 fora da lista: de Março de 2026 a seta espera, não pula para Outubro.
  assert.equal(y.neighborMonths(TWO_YEARS, 'mar26').next, null)
  assert.deepEqual(y.neighborMonths(TWO_YEARS, 'nao-existe'), { prev: null, next: null })
})

await test('sequência de calendário: ano, depois o número do mês', () => {
  assert.deepEqual(
    y.monthSequence(TWO_YEARS).map((m) => m.id),
    ['jan26', 'fev26', 'mar26', 'out26', 'nov26', 'dez26', 'jan27', 'fev27', 'mar27'],
  )
})

// ── Mês corrente ─────────────────────────────────────────────────────────────
await test('currentMonthId com dois anos: o mês do ANO corrente, não só o nome', () => {
  assert.equal(cm.currentMonthId(TWO_YEARS, new Date(2026, 11, 15)), 'dez26')
  assert.equal(cm.currentMonthId(TWO_YEARS, new Date(2027, 0, 10)), 'jan27', 'Janeiro de 2027, não o de 2026')
  assert.equal(cm.currentMonthId(TWO_YEARS, new Date(2026, 0, 10)), 'jan26')
  // Ano sem trimestre carregado: nada (nunca o Janeiro de outro ano).
  assert.equal(cm.currentMonthId([Q1_2026], new Date(2027, 0, 10)), null)
})

await test('currentMonthId: o ano do trimestre vale quando o mês não traz o dele', () => {
  const q = { year: 2027, months: [{ id: 'j', name: 'Janeiro' }] }
  assert.equal(cm.currentMonthId([q], new Date(2027, 0, 2)), 'j')
  assert.equal(cm.currentMonthId([q], new Date(2026, 0, 2)), null)
})

await test('currentMonthId: API de antes do ano (sem year) casa pelo nome, como antes', () => {
  const legacy = [{ months: [{ id: 'm11', name: 'Novembro' }, { id: 'm12', name: 'Dezembro' }] }]
  assert.equal(cm.currentMonthId(legacy, new Date(2026, 11, 15)), 'm12')
  // Com o mês certo do ano certo na lista, ele ganha do sem ano.
  assert.equal(cm.currentMonthId([...legacy, Q4_2026], new Date(2026, 11, 15)), 'dez26')
})

// ── Agrupar por ano ──────────────────────────────────────────────────────────
await test('agrupa os trimestres por ano, na ordem do calendário', () => {
  const groups = y.groupByYear([Q1_2027, Q4_2026, Q1_2026])
  assert.deepEqual(
    groups.map((g) => [g.year, g.quarters.map((q) => q.id)]),
    [
      [2026, ['q1-26', 'q4-26']],
      [2027, ['q1-27']],
    ],
  )
  assert.deepEqual(y.groupByYear([]), [])
})

await test('cartão do assistente: meses agrupados por ano, com o ano no rótulo fora do corrente', () => {
  const items = aa.proposalMonthItems([Q1_2027, Q4_2026], 2026)
  assert.deepEqual(items.slice(0, 4), [
    { label: 'Outubro (Q4)', value: 'out26', group: '2026' },
    { label: 'Novembro (Q4)', value: 'nov26', group: '2026' },
    { label: 'Dezembro (Q4)', value: 'dez26', group: '2026' },
    { label: 'Janeiro de 2027 (Q1)', value: 'jan27', group: '2027' },
  ])
  // Um ano só: lista plana, sem cabeçalho.
  assert.equal(aa.proposalMonthItems([Q4_2026], 2026)[0].group, undefined)
  // Mês da proposta fora da lista: entra no topo com o rótulo da API.
  const withProposed = aa.proposalMonthItems([Q4_2026], 2026, { monthId: 'outra', monthLabel: 'Abril' })
  assert.deepEqual(withProposed[0], { label: 'Abril', value: 'outra' })
})

await test('cartão do assistente: monthLabel com o ano quando não é o corrente', () => {
  const qs = [Q4_2026, Q1_2027]
  assert.equal(aa.proposalMonthLabel(qs, 'jan27', 'Janeiro', 2026), 'Janeiro de 2027')
  assert.equal(aa.proposalMonthLabel(qs, 'dez26', 'Dezembro', 2026), 'Dezembro')
  assert.equal(aa.proposalMonthLabel(qs, 'fora', 'Abril', 2026), 'Abril', 'fora da lista: o da API')
  // O ano do trimestre vale quando o mês não traz o dele.
  assert.equal(aa.proposalMonthLabel([{ label: 'Q1', year: 2027, months: [{ id: 'j', name: 'Janeiro' }] }], 'j', '', 2026), 'Janeiro de 2027')
})

// ── Contrato normalizado ─────────────────────────────────────────────────────
await test('lista de anos: em ordem, sem repetir, sempre com o corrente, só o intervalo', () => {
  assert.deepEqual(y.normalizeYears({ years: [2027, 2026, 2027], current: 2026 }, 2026), { years: [2026, 2027], current: 2026 })
  assert.deepEqual(y.normalizeYears({ years: [2099, 2025], current: 2026 }, 2026), { years: [2026], current: 2026 })
  assert.deepEqual(y.normalizeYears(undefined, 2026), { years: [2026], current: 2026 })
})

await test('trimestres de um ano: número e ano no mês, meses e trimestres em ordem', () => {
  const raw = [
    { id: 'q1', label: 'Q1', year: 2027, months: [{ id: 'b', name: 'Fevereiro', number: 2, year: 2027 }, { id: 'a', name: 'Janeiro', number: 1, year: 2027 }] },
    { id: 'q0', label: 'Q4', year: 2026, months: [] },
  ]
  const out = y.normalizeYearQuarters(raw, 2027, 2026)
  assert.deepEqual(out.map((q) => q.id), ['q1'], 'trimestre de outro ano fica de fora')
  assert.deepEqual(out[0].months.map((m) => [m.id, m.number, m.year]), [['a', 1, 2027], ['b', 2, 2027]])
  // Envelopado em { data } também serve.
  assert.equal(y.normalizeYearQuarters({ data: raw }, 2027, 2026).length, 1)
})

await test('API de antes do ano: vale só para o ano corrente (não repete os meses em 2027)', () => {
  const legacy = [{ id: 'q4', label: 'Q4', months: [{ id: 'm12', name: 'Dezembro' }] }]
  const now = y.normalizeYearQuarters(legacy, 2026, 2026)
  assert.deepEqual(now[0].months[0], { id: 'm12', name: 'Dezembro', number: 12, year: 2026 })
  assert.deepEqual(y.normalizeYearQuarters(legacy, 2027, 2026), [])
})

// ── Mover para outro ano ─────────────────────────────────────────────────────
await test('prazo vai para o mês E o ano do destino (D4)', () => {
  assert.equal(date.dateOnlyInMonth('2026-12-31', 1, 2027), '2027-01-31')
  assert.equal(date.dateOnlyInMonth('2026-12-31', 2, 2027), '2027-02-28', 'dia que não existe recorta')
  assert.equal(date.dateOnlyInMonth('2026-12-31', 11), '2026-11-30', 'sem ano, mantém o ano')
})

await test('aviso de mudar de ano: o prazo novo de uma tarefa, o ano de várias', () => {
  assert.equal(y.yearMoveNote({ count: 1, fromYear: 2026, toYear: 2027, newDue: '2027-01-31' }), 'Prazo novo: 31/01/2027.')
  assert.equal(y.yearMoveNote({ count: 1, fromYear: 2026, toYear: 2027, newDue: '2027-01-31T12:00:00.000Z' }), 'Prazo novo: 31/01/2027.')
  assert.equal(y.yearMoveNote({ count: 3, fromYear: 2026, toYear: 2027 }), 'Os prazos foram junto para 2027.')
  assert.equal(y.yearMoveNote({ count: 1, fromYear: 2026, toYear: 2027, newDue: null }), '', 'sem prazo, nada a dizer')
  assert.equal(y.yearMoveNote({ count: 2, fromYear: 2026, toYear: 2026 }), '', 'mesmo ano: nada')
})

// ── Nenhum travessão no texto visível ────────────────────────────────────────
await test('rótulos e avisos sem travessão', () => {
  const texts = [
    y.quarterMenuTitle(Q1_2027, 'Jan-Fev-Mar', 2026),
    y.reportTitle(Q1_2027, 2026),
    y.monthTitle(Q1_2027.months[0]),
    y.yearMoveNote({ count: 1, fromYear: 2026, toYear: 2027, newDue: '2027-01-31' }),
    y.yearMoveNote({ count: 2, fromYear: 2026, toYear: 2027 }),
    ...aa.proposalMonthItems([Q4_2026, Q1_2027], 2026).map((i) => i.label),
  ]
  for (const t of texts) assert.ok(!t.includes('—'), t)
})

console.log(`\n${passed} testes passaram`)
