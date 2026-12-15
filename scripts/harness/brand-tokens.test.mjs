// Cor da marca da agenda (spec docs/specs/2026/q4/q4-3/central/18-agenda-tela-cheia-e-marca.md, D4, AC5).
// Uso: node --experimental-strip-types --no-warnings scripts/harness/brand-tokens.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as m from '../../src/features/booking/brand-tokens.ts'

const THEMES = ['light', 'dark']
const SURFACE = { light: '#ffffff', dark: '#191919' }
// Coluna da marca e blocos cinza da página pública (`--pb-side`, `--surface-2`).
const SIDE = { light: '#f7f7f5', dark: '#202020' }
// Cores difíceis: amarelo claro, quase branco, quase preto, meio-termo, as sugestões.
const HARD = ['#ffe600', '#fafafa', '#0a0a0a', '#777777', '#ff8800', '#00ff00', '#1e3a8a', ...m.BRAND_SWATCHES.map((s) => s.hex)]

test('normalizeBrandHex: aceita sem cerquilha, curta e maiúscula; recusa o resto', () => {
  assert.equal(m.normalizeBrandHex('#0D9488'), '#0d9488')
  assert.equal(m.normalizeBrandHex('0d9488'), '#0d9488')
  assert.equal(m.normalizeBrandHex(' #0af '), '#00aaff')
  for (const bad of ['', '#12345', '#ggg000', 'red', null, undefined, 42, '#1234567']) {
    assert.equal(m.normalizeBrandHex(bad), null, String(bad))
  }
  assert.ok(m.isBrandHex('#a1b2c3'))
  assert.ok(!m.isBrandHex('a1b2c3'))
})

test('contraste: preto e branco dão 21, iguais dão 1', () => {
  assert.equal(Math.round(m.contrast('#000000', '#ffffff')), 21)
  assert.equal(m.contrast('#336699', '#336699'), 1)
})

test('texto em cima da cor passa AA em qualquer cor', () => {
  for (const hex of HARD) {
    for (const theme of THEMES) {
      const t = m.brandTokens(hex, theme)
      assert.ok(m.contrast(t.accent, t.accentFg) >= m.AA, `${hex} ${theme}: ${m.contrast(t.accent, t.accentFg).toFixed(2)}`)
    }
  }
})

test('tinta da marca passa AA sobre a superfície, a coluna, o suave e o toque, nos dois temas', () => {
  for (const hex of HARD) {
    for (const theme of THEMES) {
      const t = m.brandTokens(hex, theme)
      for (const bg of [SURFACE[theme], SIDE[theme], t.soft, t.wash]) {
        assert.ok(m.contrast(t.ink, bg) >= m.AA, `${hex} ${theme} sobre ${bg}: ${m.contrast(t.ink, bg).toFixed(2)}`)
      }
    }
  }
})

test('cor que já passa não muda na tinta (fidelidade à marca)', () => {
  const t = m.brandTokens('#1e3a8a', 'light')
  assert.equal(t.ink, '#1e3a8a')
  assert.equal(t.accent, '#1e3a8a')
})

test('amarelo claro: o botão fica com texto escuro e a tinta escurece', () => {
  const t = m.brandTokens('#ffe600', 'light')
  assert.equal(t.accent, '#ffe600')
  assert.ok(m.luminance(t.accentFg) < 0.1)
  assert.ok(m.luminance(t.ink) < m.luminance('#ffe600'))
})

test('brandStyle: sem cor válida devolve null; com cor, as variáveis do acento', () => {
  assert.equal(m.brandStyle(null, 'light'), null)
  assert.equal(m.brandStyle('azul', 'light'), null)
  const s = m.brandStyle('#2563EB', 'dark')
  assert.equal(s['--accent'], '#2563eb')
  for (const k of ['--accent-fg', '--accent-soft', '--accent-ink', '--accent-wash']) assert.match(s[k], /^#[0-9a-f]{6}$/)
})

test('sugestões: 8, únicas, válidas e com nome', () => {
  assert.equal(m.BRAND_SWATCHES.length, 8)
  assert.equal(new Set(m.BRAND_SWATCHES.map((s) => s.hex)).size, 8)
  for (const s of m.BRAND_SWATCHES) {
    assert.ok(m.isBrandHex(s.hex) && s.name.trim())
  }
})
