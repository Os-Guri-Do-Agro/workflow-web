/**
 * Nome do mês (como a API grava em `Month.name`) para o número 1 a 12.
 * A API grava em português ("Novembro"); o inglês fica de reserva porque o
 * comentário do schema ainda documenta "January", e empresa antiga pode ter
 * nascido assim.
 */
const MONTH_NUMBER: Record<string, number> = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
}

export function monthNumberFromName(name: string): number | null {
  const key = name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
  return MONTH_NUMBER[key] ?? null
}

/** O mínimo de trimestre que a busca usa (o do menu, o do quadro, o da API). */
export interface CurrentMonthQuarter {
  year?: number | null
  months: readonly { id: string; name: string; number?: number | null; year?: number | null }[]
}

/**
 * Id do mês corrente: o mês do ANO corrente (spec tarefas-com-ano, D7). Com
 * dois anos carregados, "Janeiro" existe duas vezes; quem decide é o `year` e
 * o `number` do mês (o nome só quando o número não vem). Mês sem ano (a API de
 * antes) casa só pelo número, como antes, e só quando nenhum mês do ano certo
 * apareceu. `null` se a empresa não tem o mês.
 */
export function currentMonthId(quarters: readonly CurrentMonthQuarter[], today = new Date()): string | null {
  const wantedMonth = today.getMonth() + 1
  const wantedYear = today.getFullYear()
  let withoutYear: string | null = null
  for (const quarter of quarters) {
    for (const month of quarter.months) {
      const number = month.number ?? monthNumberFromName(month.name)
      if (number !== wantedMonth) continue
      const year = month.year ?? quarter.year ?? null
      if (year === wantedYear) return month.id
      if (year === null && withoutYear === null) withoutYear = month.id
    }
  }
  return withoutYear
}
