import type { HoursCompany } from '@/service/finance/finance-hours'

/**
 * Formatos e cores de "Horas por empresa" (spec central/11).
 *
 * Cor da empresa: 6 vagas fixas sobre as cores das tags (`--tag-*`), na ordem
 * azul, laranja, roxo, verde, anil e rosa. A ordem foi escolhida pelo
 * validador de paleta (skill dataviz: claridade, croma, contraste e
 * separação para daltonismo entre vizinhos) nos dois temas; no escuro cada
 * cor leva 15% da superfície por cima, como o `MonthBars`. Vermelho e âmbar
 * ficam de fora (são sinal de erro e atraso na tela). A cor segue a empresa
 * (`colorIndex` da API, ordem alfabética), nunca a posição no mês; da 7ª em
 * diante a empresa entra em "Outras" (cinza) no gráfico.
 */
export const COMPANY_SLOTS = ['blue', 'orange', 'purple', 'green', 'indigo', 'pink'] as const

export function slotOf(colorIndex: number): number | null {
  return colorIndex >= 0 && colorIndex < COMPANY_SLOTS.length ? colorIndex : null
}

/** Variável CSS da cor da empresa (definida em `hours.css`). */
export function companyColor(c: Pick<HoursCompany, 'colorIndex'>): string {
  const slot = slotOf(c.colorIndex)
  return slot === null ? 'var(--hc-other)' : `var(--hc-${slot})`
}

/** "12h 30m", "45m", "-" para zero. */
export function fmtHours(sec: number): string {
  const s = Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0
  if (s < 60) return s > 0 ? '1m' : '-'
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h === 0) return `${m}m`
  return m ? `${h.toLocaleString('pt-BR')}h ${m}m` : `${h.toLocaleString('pt-BR')}h`
}

/** Horas para o eixo: "0", "50h", "1,5h". */
export function axisHours(sec: number): string {
  if (sec <= 0) return '0'
  const h = sec / 3600
  return `${h.toLocaleString('pt-BR', { maximumFractionDigits: h < 10 ? 1 : 0 })}h`
}

export interface Delta {
  text: string
  /** up = mais horas, down = menos, flat = igual, new = não tinha no mês anterior */
  dir: 'up' | 'down' | 'flat' | 'new' | 'none'
  pct: number | null
}

/** Comparação com o mês anterior: "+12h 30m (8%)", "−3h (12%)", "novo". */
export function delta(now: number, before: number): Delta {
  const diff = now - before
  if (!now && !before) return { text: '-', dir: 'none', pct: null }
  if (!before) return { text: 'novo no mês', dir: 'new', pct: null }
  if (Math.abs(diff) < 60) return { text: 'igual', dir: 'flat', pct: 0 }
  const pct = Math.round((Math.abs(diff) / before) * 100)
  return {
    text: `${diff > 0 ? '+' : '−'}${fmtHours(Math.abs(diff))} (${pct}%)`,
    dir: diff > 0 ? 'up' : 'down',
    pct,
  }
}

/** Parte do todo em %, uma casa: "70%", "0,5%". */
export function share(part: number, whole: number): string {
  if (!whole || !part) return '-'
  const p = (part / whole) * 100
  return `${p.toLocaleString('pt-BR', { maximumFractionDigits: p < 10 ? 1 : 0 })}%`
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}
