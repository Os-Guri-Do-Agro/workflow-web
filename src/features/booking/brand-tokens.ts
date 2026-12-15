/**
 * Cor da marca da página pública de agendamento (spec
 * docs/specs/2026/q4/q4-3/central/18-agenda-tela-cheia-e-marca.md, D4).
 *
 * A cor vem de quem agenda e pode ser qualquer uma (um amarelo claro, um azul
 * quase preto), então os tons da página não podem ser `color-mix` às cegas como
 * o acento do app (`plugins/tokens.ts`): aqui cada tom sai de uma conta de
 * contraste, e o texto passa AA (4,5:1) em qualquer cor e nos dois temas.
 *
 * Puro, sem DOM. Testado em `scripts/harness/brand-tokens.test.mjs`.
 */

export type BrandTheme = 'light' | 'dark'

export interface BrandTokens {
  /** A cor da marca, como veio: fundo do botão principal e do dia escolhido. */
  accent: string
  /** Texto em cima do `accent` (claro ou escuro, o que contrastar mais). */
  accentFg: string
  /** Fundo suave (dia com horário, selo), já composto sobre a superfície. */
  soft: string
  /** Texto e ícone na cor da marca, legível sobre a superfície e sobre o `soft`. */
  ink: string
  /** Toque de cor da coluna da marca. */
  wash: string
}

/** Sugestões do painel (a pessoa também digita qualquer `#RRGGBB`). */
export const BRAND_SWATCHES: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: '#0d9488', name: 'Verde-água' },
  { hex: '#2563eb', name: 'Azul' },
  { hex: '#4f46e5', name: 'Anil' },
  { hex: '#7c3aed', name: 'Violeta' },
  { hex: '#db2777', name: 'Rosa' },
  { hex: '#ea580c', name: 'Laranja' },
  { hex: '#16a34a', name: 'Verde' },
  { hex: '#334155', name: 'Grafite' },
]

/**
 * Superfícies e textos da página pública (`styles/public-page.css`): a página
 * (`--surface`), a coluna da marca e os blocos cinza (`--pb-side`,
 * `--surface-2`) e o texto (`--text`). A tinta da marca passa AA em todas.
 */
const SURFACE: Record<BrandTheme, string> = { light: '#ffffff', dark: '#191919' }
const SIDE: Record<BrandTheme, string> = { light: '#f7f7f5', dark: '#202020' }
const TEXT: Record<BrandTheme, string> = { light: '#1d1d1f', dark: '#f1f1ef' }
const ON_DARK = '#ffffff'
const ON_LIGHT = '#0a0c11'

/**
 * Alfa do `soft` e do `wash` (o mesmo desenho do acento do app). O `wash` fica
 * em 6% nos dois temas: com 8% no escuro, uma cor clara (amarelo) deixava a
 * coluna da marca com cara de oliva.
 */
const SOFT_ALPHA: Record<BrandTheme, number> = { light: 0.13, dark: 0.18 }
const WASH_ALPHA: Record<BrandTheme, number> = { light: 0.06, dark: 0.06 }

export const AA = 4.5

const HEX6 = /^#[0-9a-f]{6}$/

/** `#rrggbb` (seis dígitos, com a cerquilha). */
export function isBrandHex(value: unknown): value is string {
  return typeof value === 'string' && HEX6.test(value.toLowerCase())
}

/**
 * O que a pessoa digitou, como `#rrggbb` minúsculo, ou `null`. Aceita sem a
 * cerquilha e a forma curta (`#0af` vira `#00aaff`).
 */
export function normalizeBrandHex(value: unknown): string | null {
  if (typeof value !== 'string') return null
  let v = value.trim().toLowerCase()
  if (!v) return null
  if (!v.startsWith('#')) v = `#${v}`
  if (/^#[0-9a-f]{3}$/.test(v)) v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`
  return HEX6.test(v) ? v : null
}

type Rgb = [number, number, number]

function toRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`
}

/** `a` por cima de `b` com opacidade `t` (0 = só `b`, 1 = só `a`). */
export function mix(a: string, b: string, t: number): string {
  const x = toRgb(a)
  const y = toRgb(b)
  return toHex([x[0] * t + y[0] * (1 - t), x[1] * t + y[1] * (1 - t), x[2] * t + y[2] * (1 - t)])
}

function channel(c: number): number {
  const s = c / 255
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

/** Luminância relativa (WCAG 2). */
export function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex)
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

/** Razão de contraste (WCAG 2), de 1 a 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a)
  const lb = luminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

/** Texto em cima da cor: o que contrastar mais; se nem assim passa, branco ou preto puros. */
function foregroundFor(accent: string): string {
  const light = contrast(accent, ON_DARK)
  const dark = contrast(accent, ON_LIGHT)
  if (Math.max(light, dark) >= AA) return light >= dark ? ON_DARK : ON_LIGHT
  return contrast(accent, '#ffffff') >= contrast(accent, '#000000') ? '#ffffff' : '#000000'
}

/**
 * A cor da marca puxada para o texto do tema, o mínimo para passar AA sobre
 * todos os fundos dados. Cor que já passa fica igual.
 */
function inkOver(brand: string, theme: BrandTheme, backgrounds: string[]): string {
  for (let step = 0; step <= 20; step++) {
    const candidate = mix(TEXT[theme], brand, step / 20)
    if (backgrounds.every((bg) => contrast(candidate, bg) >= AA)) return candidate
  }
  return TEXT[theme]
}

/** Os tons da página pública para a cor da marca, no tema dado. */
export function brandTokens(hex: string, theme: BrandTheme): BrandTokens {
  const accent = normalizeBrandHex(hex) ?? '#0d9488'
  const surface = SURFACE[theme]
  const soft = mix(accent, surface, SOFT_ALPHA[theme])
  const wash = mix(accent, surface, WASH_ALPHA[theme])
  return {
    accent,
    accentFg: foregroundFor(accent),
    soft,
    ink: inkOver(accent, theme, [surface, SIDE[theme], soft, wash]),
    wash,
  }
}

/**
 * As variáveis CSS que a página pública prende na própria raiz (nunca no
 * `<html>`: o tema do app não muda). `null` = sem cor de marca, valem as do Nevo.
 */
export function brandStyle(hex: string | null | undefined, theme: BrandTheme): Record<string, string> | null {
  const valid = normalizeBrandHex(hex)
  if (!valid) return null
  const t = brandTokens(valid, theme)
  return {
    '--accent': t.accent,
    '--accent-fg': t.accentFg,
    '--accent-soft': t.soft,
    '--accent-ink': t.ink,
    '--accent-wash': t.wash,
    '--bk-brand-wash': t.wash,
  }
}
