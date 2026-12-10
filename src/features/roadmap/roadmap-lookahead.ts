/**
 * "Próximos 14 dias" atravessando o ano (spec 08, pendência RM4).
 *
 * O `GET /roadmap/monthly?year=` só traz o ano aberto. A partir de 18/12 a
 * janela de 14 dias do mês corrente entra em janeiro, e sem o ano seguinte a
 * agenda mostrava "Nada marcado" para itens que existem. Estas contas são puras
 * (testadas em `scripts/harness/instantaneas-puras.test.mjs`).
 */

/** Dias da agenda do mês corrente: hoje e os 13 seguintes. */
export const AGENDA_DAYS = 14

function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number)
  const t = Date.UTC(y!, (m ?? 1) - 1, d ?? 1) + days * 86_400_000
  const date = new Date(t)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/**
 * Ano seguinte a carregar junto, ou `null`. Só quando o ano à vista é o de hoje
 * e a janela da agenda (hoje + 13) cai no ano seguinte.
 */
export function lookaheadYear(today: string, shownYear: number): number | null {
  const thisYear = Number(today.slice(0, 4))
  if (shownYear !== thisYear) return null
  const end = addDaysKey(today, AGENDA_DAYS - 1)
  return Number(end.slice(0, 4)) > thisYear ? thisYear + 1 : null
}

/** Meses do ano à vista mais os do ano seguinte que ainda não estão na lista. */
export function mergeMonths<T extends { key: string }>(shown: T[], extra: T[]): T[] {
  if (!extra.length) return shown
  const keys = new Set(shown.map((m) => m.key))
  return [...shown, ...extra.filter((m) => !keys.has(m.key))]
}
