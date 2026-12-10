// Testes do modelo do "Hoje" (src/features/dashboard/today/today-model.ts,
// spec docs/specs/2026/q4/q4-3/central/05-hoje.md, H7 e H9).
//
// O front não tem vitest: compila o MÓDULO DE VERDADE com o esbuild do projeto
// (alias `@` -> src) e roda com o `node:test`. O que se prova: a ordem de
// urgência das seções, a reunião que entra em "Agora", o financeiro numa fila
// por urgência, o "Tudo em dia" só de verdade (nunca com fonte falhando), o
// primeiro dia e os rótulos relativos.
//
// Uso (de qualquer pasta):
//   node scripts/harness/hoje-model.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

const out = await esbuild.build({
  entryPoints: [path.join(ROOT, 'src/features/dashboard/today/today-model.ts')],
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  alias: { '@': path.join(ROOT, 'src') },
  logLevel: 'silent',
})
const m = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'))

const NOW = Date.parse('2026-12-10T17:00:00.000Z') // 14:00 em Brasília
const iso = (ms) => new Date(ms).toISOString()
const task = (id, bucket, dueInDays = null, extra = {}) => ({
  id,
  title: id,
  status: 'TODO',
  priority: 2,
  dueDate: null,
  dueDay: null,
  dueInDays,
  bucket,
  companyId: 'c1',
  companyName: 'PetJourney',
  monthId: 'm1',
  ...extra,
})
const meeting = (key, startMs, endMs, extra = {}) => ({
  key,
  source: 'event',
  id: key,
  title: key,
  startAt: iso(startMs),
  endAt: endMs ? iso(endMs) : null,
  day: '2026-12-10',
  allDay: false,
  type: 'MEETING',
  meetLink: null,
  location: null,
  locationKind: null,
  withName: null,
  companyName: null,
  link: '/calendar',
  ...extra,
})
const base = (over = {}) => ({
  now: iso(NOW),
  date: '2026-12-10',
  tomorrow: '2026-12-11',
  timeZone: 'America/Sao_Paulo',
  tasks: { items: [], total: 0, ever: true },
  conversations: { items: [], total: 0 },
  approvals: null,
  finance: null,
  meetings: { today: [], tomorrow: [] },
  timer: { last: null, todaySec: 0 },
  errors: [],
  ...over,
})
const MIN = 60_000

test('tarefas caem na seção do grupo que a API mandou', () => {
  const v = m.buildToday(
    base({
      tasks: {
        items: [task('a', 'overdue', -2), task('b', 'today', 0), task('c', 'doing'), task('d', 'soon', 1), task('e', 'later'), task('f', 'testing')],
        total: 6,
        ever: true,
      },
    }),
    NOW,
  )
  assert.deepEqual(v.overdue.map((t) => t.id), ['a'])
  assert.deepEqual(v.dueToday.map((t) => t.id), ['b'])
  assert.deepEqual(v.doing.map((t) => t.id), ['c'])
  assert.deepEqual(v.soon.map((t) => t.id), ['d'])
  assert.deepEqual(v.later.map((t) => t.id), ['e'])
  assert.deepEqual(v.testing.map((t) => t.id), ['f'])
  assert.deepEqual(v.tomorrow.tasks.map((t) => t.id), ['d'])
  assert.equal(v.attention, 2)
  assert.equal(v.clean, false)
})

test('Agora: reunião acontecendo ou começando em até 15 min; prazo não entra', () => {
  const v = m.buildToday(
    base({
      meetings: {
        today: [
          meeting('passou', NOW - 90 * MIN, NOW - 60 * MIN),
          meeting('rolando', NOW - 10 * MIN, NOW + 20 * MIN),
          meeting('em10', NOW + 10 * MIN, NOW + 40 * MIN, { meetLink: 'https://meet.google.com/x' }),
          meeting('em20', NOW + 20 * MIN, NOW + 50 * MIN),
          meeting('prazo', NOW + 5 * MIN, null, { type: 'DEADLINE' }),
        ],
        tomorrow: [],
      },
    }),
    NOW,
  )
  assert.deepEqual(v.nowMeetings.map((x) => x.key), ['rolando', 'em10'])
  assert.deepEqual(v.agenda.map((x) => x.key), ['em20', 'prazo'])
  assert.deepEqual(v.agendaPast.map((x) => x.key), ['passou'])
  assert.equal(v.nextKey, 'em20')
  assert.equal(m.meetingWhen(v.nowMeetings[1], NOW), 'começa em 10 min')
  assert.match(m.meetingWhen(v.nowMeetings[0], NOW), /^agora, até \d{2}:\d{2}$/)
  assert.equal(m.meetingWhen(meeting('x', NOW + 125 * MIN, null), NOW), 'em 2 h')
  assert.equal(m.meetingWhen(meeting('x', NOW + 90 * MIN, null), NOW), 'em 1 h 30 min')
})

test('financeiro numa fila por urgência', () => {
  const v = m.buildToday(
    base({
      finance: {
        notesToReview: { items: [{ id: 'n1', companyId: 'c1', companyName: 'P', competence: '2026-11', amountCents: 1, sentAt: iso(NOW), person: { id: 'u', name: 'Ana', avatarUrl: null }, link: '/x' }], total: 3 },
        payables: {
          items: [
            { id: 'p0', companyId: 'c1', companyName: 'P', description: 'hoje', counterparty: null, amountCents: 1, dueDay: '2026-12-10', lateDays: 0, link: '/x' },
            { id: 'p1', companyId: 'c1', companyName: 'P', description: 'vencida', counterparty: null, amountCents: 1, dueDay: '2026-12-01', lateDays: 9, link: '/x' },
          ],
          total: 2,
        },
        myNotes: [
          { kind: 'MISSING', noteId: null, companyId: 'c1', companyName: 'P', competence: '2026-12', dueDate: '2027-01-05', dueInDays: 26, reason: null, link: '/n' },
          { kind: 'REJECTED', noteId: 'r1', companyId: 'c1', companyName: 'P', competence: '2026-10', dueDate: null, dueInDays: null, reason: 'x', link: '/n' },
        ],
      },
    }),
    NOW,
  )
  assert.deepEqual(v.finance.map((f) => f.key), ['payable:p1', 'mine:REJECTED:r1', 'payable:p0', 'review:n1', 'mine:MISSING:c1:2026-12'])
  // O total conta o que passou do teto da API.
  assert.equal(v.financeTotal, 2 + 3 + 2)
})

test('"Tudo em dia" só com tudo vazio E todas as fontes respondendo', () => {
  const empty = m.buildToday(base({ meetings: { today: [], tomorrow: [meeting('amanha', NOW + 20 * 3600e3, null)] } }), NOW)
  assert.equal(empty.clean, true)
  assert.equal(empty.cleanButPartial, false)
  assert.equal(m.tomorrowSentence(empty.tomorrow).startsWith('Amanhã: 1 compromisso, o primeiro às'), true)

  const partial = m.buildToday(base({ approvals: null, errors: ['approvals'] }), NOW)
  assert.equal(partial.clean, false)
  assert.equal(partial.cleanButPartial, true)

  // Reunião que já passou não segura o "tudo em dia".
  const past = m.buildToday(base({ meetings: { today: [meeting('foi', NOW - 3 * 3600e3, NOW - 2 * 3600e3)], tomorrow: [] } }), NOW)
  assert.equal(past.clean, true)
  assert.equal(m.tomorrowSentence(past.tomorrow), 'Amanhã está livre por enquanto.')
})

test('primeiro dia: nunca teve tarefa nem cronômetro', () => {
  assert.equal(m.buildToday(base({ tasks: { items: [], total: 0, ever: false } }), NOW).newcomer, true)
  assert.equal(m.buildToday(base({ tasks: { items: [], total: 0, ever: true } }), NOW).newcomer, false)
  assert.equal(
    m.buildToday(base({ tasks: { items: [], total: 0, ever: false }, timer: { last: null, todaySec: 600 } }), NOW).newcomer,
    false,
  )
  assert.equal(m.buildToday(base({ tasks: null, errors: ['tasks'] }), NOW).newcomer, false)
})

test('rótulos relativos', () => {
  assert.equal(m.dueLabel(-1, null), 'venceu ontem')
  assert.equal(m.dueLabel(-3, null), 'venceu há 3 dias')
  assert.equal(m.dueLabel(0, null), 'vence hoje')
  assert.equal(m.dueLabel(1, null), 'vence amanhã')
  assert.equal(m.dueLabel(4, null), 'vence em 4 dias')
  assert.equal(m.dueLabel(12, '2026-12-22'), 'vence 22 dez')
  assert.equal(m.monthName('2026-11', '2026-12-10'), 'novembro')
  assert.equal(m.monthName('2025-12', '2026-01-10'), 'dezembro de 2025')
  assert.equal(m.duration(0), '0 min')
  assert.equal(m.duration(35 * 60), '35 min')
  assert.equal(m.duration(80 * 60), '1 h 20')
  assert.equal(m.duration(120 * 60), '2 h')
  assert.equal(m.sinceLabel(iso(NOW - 3 * 86400e3), '2026-12-10'), 'chegou há 3 dias')
  // Dia do calendário de Brasília, não 24 h: enviada ontem às 23:00 é "ontem" às 09:00.
  assert.equal(m.sinceLabel('2026-12-10T02:00:00.000Z', '2026-12-10'), 'chegou ontem')
  assert.equal(m.agoLabel(iso(NOW - 30e3), NOW, '2026-12-10'), 'agora')
  assert.equal(m.agoLabel(iso(NOW - 5 * MIN), NOW, '2026-12-10'), 'há 5 min')
  assert.equal(m.agoLabel(iso(NOW - 150 * MIN), NOW, '2026-12-10'), 'há 2 h')
  assert.equal(m.agoLabel(iso(NOW - 26 * 3600e3), NOW, '2026-12-10'), 'ontem')
  assert.equal(m.spDayKey('2026-12-11T02:30:00.000Z'), '2026-12-10')
  assert.deepEqual(m.publishLabel('2026-12-11T13:00:00.000Z', '2026-12-10', NOW), { text: `publica amanhã às ${m.clock('2026-12-11T13:00:00.000Z')}`, late: false })
  assert.equal(m.publishLabel('2026-12-10T12:00:00.000Z', '2026-12-10', NOW).late, true)
  // Nenhum travessão em texto de tela.
  for (const s of [m.dueLabel(-3, null), m.tomorrowSentence({ tasks: [task('a', 'soon', 1)], meetings: [] }), m.headerSummary(m.buildToday(base(), NOW))]) {
    assert.equal(s.includes('—'), false)
  }
})

test('conversa: conta como pendente; some quando todos os seus comentários estão nos ocultos', () => {
  const conv = (key, kind, ids) => ({
    key, kind, commentId: ids[0], notificationId: kind === 'MENTION' ? 'n-' + key : null, taskId: 't', taskTitle: 'T',
    companyId: 'c1', companyName: 'P', author: { id: 'u', name: 'Ana', avatarUrl: null }, excerpt: 'oi',
    createdAt: iso(NOW - 60e3), count: ids.length, commentIds: ids, link: '/board?task=t',
  })
  const data = base({ conversations: { items: [conv('mention:k1', 'MENTION', ['k1']), conv('reply:t2', 'REPLY', ['r1', 'r2'])], total: 2 } })
  const v = m.buildToday(data, NOW)
  assert.deepEqual(v.conversations.map((c) => c.key), ['mention:k1', 'reply:t2'])
  assert.equal(v.attention, 2)
  assert.equal(v.clean, false)
  // Viu só uma das respostas: continua; viu as duas: some.
  assert.equal(m.buildToday(data, NOW, new Set(['r1'])).conversations.length, 2)
  const seen = m.buildToday(data, NOW, new Set(['r1', 'r2']))
  assert.deepEqual(seen.conversations.map((c) => c.key), ['mention:k1'])
  assert.equal(seen.conversationsTotal, 1)
  // Menção na janela do "Desfazer" (o aviso do sino ainda não foi lido): some também.
  const both = m.buildToday(data, NOW, new Set(['r1', 'r2', 'k1']))
  assert.deepEqual(both.conversations, [])
  assert.equal(both.clean, true)
})

test('dia inteiro: nunca "Agora", nunca "já passou", não pede nada', () => {
  const ferias = meeting('ferias', Date.parse('2026-12-10T12:00:00.000Z'), Date.parse('2026-12-11T12:00:00.000Z'), { allDay: true })
  const oficina = meeting('oficina', NOW - 60 * MIN, NOW + 6 * 3600e3)
  const v = m.buildToday(base({ meetings: { today: [ferias, oficina], tomorrow: [] } }), NOW)
  assert.deepEqual(v.nowMeetings, [])
  assert.deepEqual(v.agenda.map((x) => x.key), ['ferias', 'oficina'])
  // A oficina (com hora) pede; as férias só informam.
  assert.equal(v.attention, 1)
  assert.equal(v.nextKey, 'oficina')
  const soFerias = m.buildToday(base({ meetings: { today: [ferias], tomorrow: [] } }), NOW)
  assert.equal(soFerias.clean, true)
})

test('adiar a partir do dia de São Paulo', () => {
  // 10/12/2026 é quinta: amanhã 11, próxima segunda 14, semana 17.
  assert.deepEqual(m.postponeFrom('2026-12-10').map((o) => o.date), ['2026-12-11', '2026-12-14', '2026-12-17'])
  // Domingo: a próxima segunda é amanhã mesmo.
  assert.deepEqual(m.postponeFrom('2026-12-13').map((o) => o.date), ['2026-12-14', '2026-12-14', '2026-12-20'])
  // Segunda: a próxima segunda é daqui a 7 dias (nunca hoje). Virada de ano.
  assert.deepEqual(m.postponeFrom('2026-12-28').map((o) => o.date), ['2026-12-29', '2027-01-04', '2027-01-04'])
})

test('bucketFor: o mesmo grupo da API para a mudança otimista', () => {
  assert.equal(m.bucketFor('IN_PROGRESS', -1), 'overdue')
  assert.equal(m.bucketFor('IN_TESTING', 0), 'today')
  assert.equal(m.bucketFor('IN_PROGRESS', 3), 'doing')
  assert.equal(m.bucketFor('TESTING', null), 'testing')
  assert.equal(m.bucketFor('TODO', 1), 'soon')
  assert.equal(m.bucketFor('TODO', 8), 'later')
  assert.equal(m.bucketFor('TODO', null), 'later')
})
