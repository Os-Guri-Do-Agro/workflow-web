// Testes de função pura dos campos de data, mês e hora (spec central/15, B2).
// Uso: node --experimental-strip-types scripts/harness/date-field.test.mjs
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let passed = 0
const test = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok  ${name}`)
}

// date-field-core.ts não importa nada: roda direto com --experimental-strip-types.
const core = await import(pathToFileURL(path.join(root, 'src/components/ui/date-field-core.ts')).href)

// "Hoje" fixo: sexta-feira, 11/12/2026.
const TODAY = '2026-12-11'
const ctx = (extra = {}) => ({ today: TODAY, ...extra })
const date = (text, extra) => core.parseDateText(text, ctx(extra))
const ok = (value, range = 'ok') => ({ kind: 'value', value, range })
const bad = (reason) => ({ kind: 'invalid', reason })

// ── Datas inválidas ─────────────────────────────────────────────────────────
await test('31/02 não existe', () => {
  assert.deepEqual(date('31/02/2026'), bad('value'))
  assert.deepEqual(date('31/04/2026'), bad('value'))
  assert.deepEqual(date('00/12/2026'), bad('value'))
  assert.deepEqual(date('15/13/2026'), bad('value'))
})
await test('29/02 só em ano bissexto (inclusive a regra dos 100 e dos 400 anos)', () => {
  assert.deepEqual(date('29/02/2026'), bad('value'))
  assert.deepEqual(date('29/02/2028'), ok('2028-02-29'))
  assert.deepEqual(date('29/02/2000'), ok('2000-02-29'))
  assert.deepEqual(date('29/02/2100'), bad('value'))
  assert.equal(core.isLeapYear(2024), true)
  assert.equal(core.isLeapYear(1900), false)
  assert.equal(core.daysInMonth(2026, 2), 28)
  assert.equal(core.daysInMonth(2028, 2), 29)
  assert.equal(core.daysInMonth(2026, 11), 30)
  assert.equal(core.daysInMonth(2026, 12), 31)
})
await test('texto que não é data', () => {
  assert.deepEqual(date('abc'), bad('format'))
  assert.deepEqual(date('15/12/202'), bad('format'))
  assert.deepEqual(date('152'), bad('format'))
  assert.deepEqual(date('1512202'), bad('format'))
  assert.deepEqual(date('2026-12'), bad('format'))
  assert.deepEqual(date('123/12/2026'), bad('format'))
})

// ── Formatos aceitos ───────────────────────────────────────────────────────
await test('dd/mm/aaaa, com barra, traço, ponto e sem zero à esquerda', () => {
  assert.deepEqual(date('15/12/2026'), ok('2026-12-15'))
  assert.deepEqual(date('15-12-2026'), ok('2026-12-15'))
  assert.deepEqual(date('15.12.2026'), ok('2026-12-15'))
  assert.deepEqual(date('1/2/2027'), ok('2027-02-01'))
  assert.deepEqual(date('  15/12/2026  '), ok('2026-12-15'))
})
await test('"15/12" é do ano atual e "15" é do mês atual', () => {
  assert.deepEqual(date('15/12'), ok('2026-12-15'))
  assert.deepEqual(date('1/3'), ok('2026-03-01'))
  assert.deepEqual(date('15'), ok('2026-12-15'))
  assert.deepEqual(date('1512'), ok('2026-12-15'))
})
await test('só dígitos: 15122026 e 151226', () => {
  assert.deepEqual(date('15122026'), ok('2026-12-15'))
  assert.deepEqual(date('151226'), ok('2026-12-15'))
  assert.deepEqual(date('31022026'), bad('value'))
})
await test('ano de 2 dígitos: janela de 50 anos para trás e 49 para a frente', () => {
  assert.deepEqual(date('15/12/26'), ok('2026-12-15'))
  assert.deepEqual(date('01/01/00'), ok('2000-01-01'))
  assert.deepEqual(date('01/01/75'), ok('2075-01-01'))
  assert.deepEqual(date('01/01/76'), ok('1976-01-01'))
  assert.deepEqual(date('01/01/99'), ok('1999-01-01'))
  assert.equal(core.expandYear(26, 2026), 2026)
  assert.equal(core.expandYear(75, 2026), 2075)
  assert.equal(core.expandYear(76, 2026), 1976)
})
await test('ISO (o formato do nativo e do v-model) e ISO com hora', () => {
  assert.deepEqual(date('2026-12-15'), ok('2026-12-15'))
  assert.deepEqual(date('2026-02-30'), bad('value'))
  assert.deepEqual(date('2026-12-15T10:30'), ok('2026-12-15'))
  assert.deepEqual(date('2026-12-15T10:30:00'), ok('2026-12-15'))
  assert.equal(core.isIsoDate('2026-12-15'), true)
  assert.equal(core.isIsoDate('2026-12-15T10:00'), false)
  assert.equal(core.isIsoDate('2026-13-01'), false)
})
await test('palavras: hoje, amanhã (com e sem acento), ontem', () => {
  assert.deepEqual(date('hoje'), ok('2026-12-11'))
  assert.deepEqual(date('Amanhã'), ok('2026-12-12'))
  assert.deepEqual(date('amanha'), ok('2026-12-12'))
  assert.deepEqual(date('ontem'), ok('2026-12-10'))
})
await test('vazio', () => {
  assert.deepEqual(date(''), { kind: 'empty' })
  assert.deepEqual(date('   '), { kind: 'empty' })
  assert.deepEqual(core.parseMonthText('', ctx()), { kind: 'empty' })
  assert.deepEqual(core.parseTimeText(''), { kind: 'empty' })
  assert.equal(core.formatDateBr(''), '')
  assert.equal(core.formatDateBr(null), '')
  assert.equal(core.formatMonthBr(undefined), '')
  assert.equal(core.normalizeTime(''), '')
  assert.deepEqual(core.splitDateTime(''), { date: '', time: '' })
  assert.equal(core.joinDateTime('2026-12-15', ''), '')
  assert.equal(core.joinDateTime('', '10:00'), '')
})

// ── min e max ───────────────────────────────────────────────────────────────
await test('min/max: fora do intervalo continua valor, com o lado marcado (como o nativo)', () => {
  const range = { min: '2026-12-01', max: '2026-12-31' }
  assert.deepEqual(date('15/12/2026', range), ok('2026-12-15'))
  assert.deepEqual(date('30/11/2026', range), ok('2026-11-30', 'min'))
  assert.deepEqual(date('01/01/2027', range), ok('2027-01-01', 'max'))
  assert.deepEqual(date('01/12/2026', range), ok('2026-12-01'))
  assert.deepEqual(date('31/12/2026', range), ok('2026-12-31'))
})
await test('min/max vazio ou inválido não limita (min="" do nativo)', () => {
  assert.deepEqual(date('15/12/2026', { min: '', max: undefined }), ok('2026-12-15'))
  assert.deepEqual(date('15/12/2026', { min: 'lixo', max: null }), ok('2026-12-15'))
  assert.equal(core.dateBound(''), null)
  assert.equal(core.dateBound('2026-12-01'), '2026-12-01')
})
await test('clampToRange e as mensagens de limite', () => {
  assert.equal(core.clampToRange('2026-11-30', '2026-12-01', '2026-12-31'), '2026-12-01')
  assert.equal(core.clampToRange('2027-01-05', '2026-12-01', '2026-12-31'), '2026-12-31')
  assert.equal(core.clampToRange('2026-12-15', null, null), '2026-12-15')
  assert.equal(core.dateRangeMessage('min', '2026-12-01', null), 'Escolha uma data a partir de 01/12/2026.')
  assert.equal(core.dateRangeMessage('max', null, '2026-12-11'), 'Escolha uma data até 11/12/2026.')
  assert.equal(core.dateRangeMessage('ok', '2026-12-01', null), '')
  assert.equal(core.timeRangeMessage('max', null, '18:00'), 'Escolha um horário até 18:00.')
  assert.equal(core.monthRangeMessage('min', '2026-12', null), 'Escolha um mês a partir de 12/2026.')
})

// ── Calendário: dias, semanas e virada ─────────────────────────────────────
await test('virada de ano e de mês nos dias e nos meses', () => {
  assert.equal(core.addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(core.addDays('2027-01-01', -1), '2026-12-31')
  assert.equal(core.addDays('2028-02-28', 1), '2028-02-29')
  assert.equal(core.addMonths('2026-12-15', 1), '2027-01-15')
  assert.equal(core.addMonths('2027-01-15', -1), '2026-12-15')
  assert.equal(core.addMonths('2026-01-31', 1), '2026-02-28')
  assert.equal(core.addMonths('2028-01-31', 1), '2028-02-29')
  assert.equal(core.addMonths('2026-12-31', -10), '2026-02-28')
  assert.equal(core.addMonths('2026-06-15', 12), '2027-06-15')
})
await test('MonthField: troca de ano na virada (dez para jan e de volta)', () => {
  assert.equal(core.addMonthsToMonth('2026-12', 1), '2027-01')
  assert.equal(core.addMonthsToMonth('2026-01', -1), '2025-12')
  assert.equal(core.addMonthsToMonth('2026-11', 3), '2027-02')
  assert.equal(core.addMonthsToMonth('2026-05', -12), '2025-05')
  assert.equal(core.addMonthsToMonth('2026-05', 12), '2027-05')
})
await test('grade do mês: 42 casas, domingo primeiro, atravessando o ano', () => {
  const dec = core.calendarDays(2026, 12)
  assert.equal(dec.length, 42)
  assert.equal(dec[0], '2026-11-29')
  assert.equal(core.weekdayOf(dec[0]), 0)
  assert.ok(dec.includes('2026-12-01') && dec.includes('2026-12-31'))
  assert.equal(dec[41], '2027-01-09')
  const jan = core.calendarDays(2027, 1)
  assert.equal(jan[0], '2026-12-27')
  // Fevereiro de 2026 começa num domingo: a grade abre no dia 1.
  assert.equal(core.calendarDays(2026, 2)[0], '2026-02-01')
})
await test('semana de domingo a sábado e a próxima segunda', () => {
  assert.equal(core.weekdayOf('2026-12-11'), 5)
  assert.equal(core.startOfWeek('2026-12-11'), '2026-12-06')
  assert.equal(core.endOfWeek('2026-12-11'), '2026-12-12')
  assert.equal(core.startOfWeek('2026-12-06'), '2026-12-06')
  assert.equal(core.endOfWeek('2026-12-31'), '2027-01-02')
  // De domingo a sábado: sempre a segunda seguinte; numa segunda, a da outra semana.
  assert.equal(core.nextMonday('2026-12-06'), '2026-12-07')
  assert.equal(core.nextMonday('2026-12-07'), '2026-12-14')
  assert.equal(core.nextMonday('2026-12-11'), '2026-12-14')
  assert.equal(core.nextMonday('2026-12-12'), '2026-12-14')
  assert.equal(core.nextMonday('2026-12-28'), '2027-01-04')
})
await test('textos: dd/mm/aaaa, rótulo longo e título do mês', () => {
  assert.equal(core.formatDateBr('2026-12-15'), '15/12/2026')
  assert.equal(core.formatDateBr('2026-01-05'), '05/01/2026')
  assert.equal(core.formatDateBr('2026-02-30'), '')
  assert.equal(core.formatDateBr('15/12/2026'), '')
  assert.equal(core.longDateLabel('2026-12-15'), 'terça-feira, 15 de dezembro de 2026')
  assert.equal(core.monthTitle(2026, 3), 'Março de 2026')
  assert.equal(core.todayIso(new Date(2026, 11, 11, 23, 59)), '2026-12-11')
})
await test('texto completo grava sem Enter; incompleto espera', () => {
  assert.equal(core.isCompleteDateText('15/12/2026'), true)
  assert.equal(core.isCompleteDateText('15-12-2026'), true)
  // Trocando só o dia de 15/12/2026, o texto passa por "1/12/2026": não grava o dia 1.
  assert.equal(core.isCompleteDateText('1/12/2026'), false)
  assert.equal(core.isCompleteDateText('1/2/2026'), false)
  assert.equal(core.isCompleteDateText('15122026'), true)
  assert.equal(core.isCompleteDateText('2026-12-15'), true)
  assert.equal(core.isCompleteDateText('15/12/202'), false)
  assert.equal(core.isCompleteDateText('15/12'), false)
  assert.equal(core.isCompleteDateText('15/12/26'), false)
  assert.equal(core.isCompleteDateText('151226'), false)
})

// ── Mês ─────────────────────────────────────────────────────────────────────
await test('mês: formatos aceitos', () => {
  const month = (text, extra) => core.parseMonthText(text, ctx(extra))
  assert.deepEqual(month('12/2026'), ok('2026-12'))
  assert.deepEqual(month('3/2027'), ok('2027-03'))
  assert.deepEqual(month('12/26'), ok('2026-12'))
  assert.deepEqual(month('122026'), ok('2026-12'))
  assert.deepEqual(month('1226'), ok('2026-12'))
  assert.deepEqual(month('5'), ok('2026-05'))
  assert.deepEqual(month('2026-12'), ok('2026-12'))
  assert.deepEqual(month('dez'), ok('2026-12'))
  assert.deepEqual(month('dez/2027'), ok('2027-12'))
  assert.deepEqual(month('Dezembro de 2027'), ok('2027-12'))
  assert.deepEqual(month('março 2027'), ok('2027-03'))
  assert.deepEqual(month('marco'), ok('2026-03'))
  assert.deepEqual(month('set 26'), ok('2026-09'))
})
await test('mês: inválidos, limites e saída', () => {
  const month = (text, extra) => core.parseMonthText(text, ctx(extra))
  assert.deepEqual(month('13/2026'), bad('value'))
  assert.deepEqual(month('0'), bad('value'))
  assert.deepEqual(month('ma'), bad('format'))
  assert.deepEqual(month('xyz'), bad('format'))
  assert.deepEqual(month('12345'), bad('format'))
  assert.deepEqual(month('11/2026', { min: '2026-12' }), ok('2026-11', 'min'))
  assert.deepEqual(month('01/2027', { max: '2026-12' }), ok('2027-01', 'max'))
  assert.equal(core.formatMonthBr('2026-12'), '12/2026')
  assert.equal(core.formatMonthBr('2026-13'), '')
  assert.equal(core.monthLongLabel('2026-03'), 'março de 2026')
  assert.equal(core.isCompleteMonthText('12/2026'), true)
  assert.equal(core.isCompleteMonthText('1/2026'), false)
  assert.equal(core.isCompleteMonthText('12/26'), false)
  assert.equal(core.isIsoMonth('2026-12'), true)
  assert.equal(core.isIsoMonth('2026-00'), false)
})

// ── Hora ────────────────────────────────────────────────────────────────────
await test('"24:00" não existe e "9:5" é 09:05', () => {
  assert.deepEqual(core.parseTimeText('24:00'), bad('value'))
  assert.deepEqual(core.parseTimeText('9:5'), ok('09:05'))
  assert.deepEqual(core.parseTimeText('12:60'), bad('value'))
  assert.deepEqual(core.parseTimeText('23:59'), ok('23:59'))
  assert.deepEqual(core.parseTimeText('00:00'), ok('00:00'))
})
await test('hora digitada: "930", "9", "14h", "14h30", "1430", "14.30" e com segundos', () => {
  assert.deepEqual(core.parseTimeText('930'), ok('09:30'))
  assert.deepEqual(core.parseTimeText('9'), ok('09:00'))
  assert.deepEqual(core.parseTimeText('14h'), ok('14:00'))
  assert.deepEqual(core.parseTimeText('14 h'), ok('14:00'))
  assert.deepEqual(core.parseTimeText('14h30'), ok('14:30'))
  assert.deepEqual(core.parseTimeText('9h05min'), ok('09:05'))
  assert.deepEqual(core.parseTimeText('1430'), ok('14:30'))
  assert.deepEqual(core.parseTimeText('14.30'), ok('14:30'))
  assert.deepEqual(core.parseTimeText('14:30:59'), ok('14:30'))
  assert.deepEqual(core.parseTimeText('2400'), bad('value'))
  assert.deepEqual(core.parseTimeText('12345'), bad('format'))
  assert.deepEqual(core.parseTimeText('dez'), bad('format'))
})
await test('hora: agora, meio-dia, meia-noite e limites', () => {
  assert.deepEqual(core.parseTimeText('agora', { now: '14:37' }), ok('14:37'))
  assert.deepEqual(core.parseTimeText('agora'), bad('format'))
  assert.deepEqual(core.parseTimeText('meio-dia'), ok('12:00'))
  assert.deepEqual(core.parseTimeText('Meia-noite'), ok('00:00'))
  assert.deepEqual(core.parseTimeText('08:00', { min: '09:00' }), ok('08:00', 'min'))
  assert.deepEqual(core.parseTimeText('19:00', { max: '18:00' }), ok('19:00', 'max'))
  assert.equal(core.nowTime(new Date(2026, 11, 11, 9, 5)), '09:05')
})
await test('hora: formato de saída e valor do nativo com segundos', () => {
  assert.equal(core.toTime(9, 5), '09:05')
  assert.equal(core.normalizeTime('09:30:00'), '09:30')
  assert.equal(core.normalizeTime('25:00'), '')
  assert.equal(core.isTime('09:30'), true)
  assert.equal(core.isTime('9:30'), false)
  assert.equal(core.minutesToTime(-15), '23:45')
  assert.equal(core.minutesToTime(1440), '00:00')
  assert.equal(core.isCompleteTimeText('14:30'), true)
  assert.equal(core.isCompleteTimeText('1430'), true)
  assert.equal(core.isCompleteTimeText('930'), false)
  // Trocando a hora de 09:30, o texto passa por "1:30": não grava 01:30.
  assert.equal(core.isCompleteTimeText('1:30'), false)
})
await test('sugestões no passo do campo (step em segundos, padrão 15 min)', () => {
  assert.equal(core.suggestionStepMinutes(undefined), 15)
  assert.equal(core.suggestionStepMinutes('60'), 15)
  assert.equal(core.suggestionStepMinutes('300'), 5)
  assert.equal(core.suggestionStepMinutes(1800), 30)
  const quarter = core.timeSuggestions(15)
  assert.equal(quarter.length, 96)
  assert.equal(quarter[0], '00:00')
  assert.equal(quarter.at(-1), '23:45')
  assert.equal(core.timeSuggestions(5).length, 288)
  assert.deepEqual(core.timeSuggestions(60, '09:00', '12:00'), ['09:00', '10:00', '11:00', '12:00'])
  assert.equal(core.nearestTime(quarter, '14:37'), '14:30')
  assert.equal(core.nearestTime(quarter, '14:38'), '14:45')
  assert.equal(core.nearestTime(quarter, ''), '00:00')
  assert.equal(core.nearestTime([], '10:00'), null)
})

// ── Data e hora ─────────────────────────────────────────────────────────────
await test('data e hora: partes, junção e valor do nativo com segundos', () => {
  assert.deepEqual(core.splitDateTime('2026-12-15T14:30'), { date: '2026-12-15', time: '14:30' })
  assert.deepEqual(core.splitDateTime('2026-12-15T14:30:00'), { date: '2026-12-15', time: '14:30' })
  assert.deepEqual(core.splitDateTime('2026-12-15T14:30:00.000'), { date: '2026-12-15', time: '14:30' })
  assert.deepEqual(core.splitDateTime('2026-02-30T14:30'), { date: '', time: '' })
  assert.deepEqual(core.splitDateTime('2026-12-15T24:00'), { date: '', time: '' })
  assert.deepEqual(core.splitDateTime('2026-12-15'), { date: '', time: '' })
  assert.equal(core.joinDateTime('2026-12-15', '14:30'), '2026-12-15T14:30')
})
await test('data e hora digitadas de uma vez', () => {
  assert.deepEqual(core.parseDateTimeText('2026-12-15T16:45', TODAY), { date: '2026-12-15', time: '16:45' })
  assert.deepEqual(core.parseDateTimeText('2026-12-15 16:45', TODAY), { date: '2026-12-15', time: '16:45' })
  assert.deepEqual(core.parseDateTimeText('15/12/2026 16:45', TODAY), { date: '2026-12-15', time: '16:45' })
  assert.deepEqual(core.parseDateTimeText('15/12 às 14h', TODAY), { date: '2026-12-15', time: '14:00' })
  assert.deepEqual(core.parseDateTimeText('15/12/2026, 9:5', TODAY), { date: '2026-12-15', time: '09:05' })
  // "15 12" é uma data com espaço, não dia 15 às 12h.
  assert.equal(core.parseDateTimeText('15 12', TODAY), null)
  assert.equal(core.parseDateTimeText('15/12/2026', TODAY), null)
  assert.equal(core.parseDateTimeText('31/02/2026 10:00', TODAY), null)
  assert.equal(core.parseDateTimeText('15/12/2026 24:00', TODAY), null)
})
await test('min/max do datetime-local: a hora só limita no dia do limite', () => {
  const max = '2026-12-11T14:30'
  assert.deepEqual(core.dateTimeLimits(null, max, '2026-12-11'), { dateMin: null, dateMax: '2026-12-11', timeMin: null, timeMax: '14:30' })
  assert.deepEqual(core.dateTimeLimits(null, max, '2026-12-10'), { dateMin: null, dateMax: '2026-12-11', timeMin: null, timeMax: null })
  assert.deepEqual(core.dateTimeLimits('2026-12-01T08:00', '', '2026-12-01'), { dateMin: '2026-12-01', dateMax: null, timeMin: '08:00', timeMax: null })
})

console.log(`\n${passed} casos passaram`)
