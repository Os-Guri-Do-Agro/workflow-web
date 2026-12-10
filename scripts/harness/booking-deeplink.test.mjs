// Testes do endereço de uma reunião (src/features/booking/booking-deeplink.ts,
// spec docs/specs/2026/q4/q4-3/central/03-agendamento-calendly.md, C21):
// `/agendamentos?reuniao=<id>` abre o detalhe da reunião.
//
// Mesmo padrão do drive-link-time.test.mjs: compila o MÓDULO DE VERDADE com o
// esbuild do projeto e roda com o `node:test`.
//
// Uso: node scripts/harness/booking-deeplink.test.mjs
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
    entryPoints: [path.join(ROOT, 'src/features/booking/booking-deeplink.ts')],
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

const dl = await load()

test('lê o id da URL', () => {
  assert.equal(dl.MEETING_PARAM, 'reuniao')
  assert.equal(dl.meetingIdFrom({ reuniao: 'cm4abc_12-x' }), 'cm4abc_12-x')
  assert.equal(dl.meetingIdFrom({ reuniao: '  cm4abc  ' }), 'cm4abc')
  assert.equal(dl.meetingIdFrom({ reuniao: ['a1', 'b2'] }), 'a1')
})

test('recusa vazio, ausente e texto estranho', () => {
  assert.equal(dl.meetingIdFrom({}), null)
  assert.equal(dl.meetingIdFrom({ reuniao: '' }), null)
  assert.equal(dl.meetingIdFrom({ reuniao: null }), null)
  assert.equal(dl.meetingIdFrom({ reuniao: [null] }), null)
  assert.equal(dl.meetingIdFrom({ reuniao: '../x' }), null)
  assert.equal(dl.meetingIdFrom({ reuniao: '<script>' }), null)
  assert.equal(dl.meetingIdFrom({ reuniao: 'a'.repeat(65) }), null)
})

test('monta o link do Hoje', () => {
  assert.deepEqual(dl.bookingMeetingLink('b1'), { path: '/agendamentos', query: { reuniao: 'b1' } })
})

test('acha no cache nos dois formatos de lista', () => {
  const entries = [
    [['booking', 'overview'], { page: null }],
    [['booking', 'bookings', 'upcoming'], [{ id: 'x1' }, { id: 'x2', inviteeName: 'Ana' }]],
    [['booking', 'search', {}], { items: [{ id: 'y1' }], total: 1 }],
    [['booking', 'calendars'], undefined],
  ]
  assert.equal(dl.findCachedBooking(entries, 'x2').inviteeName, 'Ana')
  assert.equal(dl.findCachedBooking(entries, 'y1').id, 'y1')
  assert.equal(dl.findCachedBooking(entries, 'zz'), null)
  assert.equal(dl.findCachedBooking([], 'x1'), null)
})
