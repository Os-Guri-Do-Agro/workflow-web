// "Na sua agenda" da confirmação (spec central/18, parte C): qual agenda sugerir.
// Uso: node --experimental-strip-types --no-warnings --test scripts/harness/calendar-pick.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  calendarHint,
  calendarPlan,
  googleDayUrl,
  isAppleDevice,
  providerOf,
} from '../../src/features/booking/calendar-pick.ts'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'

test('provedor pelo domínio do e-mail', () => {
  assert.equal(providerOf('maria@gmail.com'), 'google')
  assert.equal(providerOf('  Maria@GMAIL.com '), 'google')
  assert.equal(providerOf('joao@googlemail.com'), 'google')
  for (const e of ['a@hotmail.com', 'a@hotmail.com.br', 'a@outlook.com', 'a@outlook.com.br', 'a@live.com', 'a@live.co.uk', 'a@msn.com', 'a@hotmail.fr']) {
    assert.equal(providerOf(e), 'microsoft', e)
  }
  for (const e of ['a@icloud.com', 'a@me.com', 'a@mac.com']) assert.equal(providerOf(e), 'apple', e)
  // E-mail de empresa: pode ser Google Workspace ou Microsoft 365, sem palpite.
  assert.equal(providerOf('ana@fluviotec.com'), null)
  assert.equal(providerOf('ana@gmail.com.evil.test'), null)
  assert.equal(providerOf('ana@outlook.evil.example.com'), null)
  assert.equal(providerOf(''), null)
  assert.equal(providerOf(null), null)
  assert.equal(providerOf('sem-arroba'), null)
})

test('aparelho da Apple (o iPadOS se diz Macintosh)', () => {
  assert.equal(isAppleDevice(IPHONE), true)
  assert.equal(isAppleDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15'), true)
  assert.equal(isAppleDevice(WINDOWS), false)
  assert.equal(isAppleDevice(ANDROID), false)
  assert.equal(isAppleDevice(null), false)
})

test('Gmail: conferir o dia, sem o link de modelo do Google (duplicaria)', () => {
  const p = calendarPlan('maria@gmail.com', WINDOWS)
  assert.equal(p.primary, 'google-day')
  assert.deepEqual(p.others, ['outlook', 'office', 'ics'])
  assert.equal(p.appleIcs, false)
  assert.equal(calendarPlan('maria@gmail.com', IPHONE).appleIcs, true)
})

test('Outlook e iCloud ganham a agenda deles em destaque', () => {
  const ms = calendarPlan('joao@hotmail.com', ANDROID)
  assert.equal(ms.primary, 'outlook')
  assert.deepEqual(ms.others, ['google', 'office', 'ics'])
  const apple = calendarPlan('ana@icloud.com', WINDOWS)
  assert.equal(apple.primary, 'ics')
  assert.deepEqual(apple.others, ['google', 'outlook', 'office'])
  assert.equal(apple.appleIcs, true, 'o .ics do iCloud é o Calendário da Apple em qualquer aparelho')
})

test('sem palpite: as quatro opções iguais, na ordem fixa', () => {
  const p = calendarPlan('ana@fluviotec.com', WINDOWS)
  assert.equal(p.primary, null)
  assert.deepEqual(p.others, ['google', 'outlook', 'office', 'ics'])
  assert.equal(calendarPlan('ana@fluviotec.com', IPHONE).appleIcs, true)
  assert.equal(calendarPlan(null).primary, null)
})

test('frase de cada caso, sem travessão', () => {
  for (const prov of ['google', 'microsoft', 'apple', null]) {
    const h = calendarHint(prov)
    assert.ok(h.length > 10)
    assert.ok(!h.includes('—'), h)
  }
  assert.match(calendarHint('google'), /Gmail/)
})

test('dia aberto no Google Agenda é o do fuso de quem marcou', () => {
  // 23h30 de 18/12 em São Paulo = 02h30 de 19/12 em UTC e em Lisboa.
  const start = '2026-12-19T02:30:00.000Z'
  assert.equal(googleDayUrl(start, 'America/Sao_Paulo'), 'https://calendar.google.com/calendar/r/day/2026/12/18')
  assert.equal(googleDayUrl(start, 'Europe/Lisbon'), 'https://calendar.google.com/calendar/r/day/2026/12/19')
  // Fuso inválido cai em UTC, sem quebrar a tela.
  assert.equal(googleDayUrl(start, 'Nada/Disso'), 'https://calendar.google.com/calendar/r/day/2026/12/19')
})
