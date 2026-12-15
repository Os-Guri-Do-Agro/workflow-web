/**
 * Ano das tarefas (spec docs/specs/2026/q4/q4-3/tarefas-com-ano.md, D7).
 *
 * O trimestre ganhou ano: cada mês de cada ano tem o seu id, então todo link
 * `/tasks/:monthId` continua valendo. O que muda na tela é o que procura mês
 * por número ou por nome, o que lista meses e o que escreve o nome do mês:
 *
 * - o menu de Tarefas mostra os trimestres do ANO EM VISTA (seletor no topo da
 *   árvore), que segue o mês aberto, fica em `localStorage` `tasks.year` e,
 *   sem escolha, é o ano corrente;
 * - "Q1 2027 • Jan-Fev-Mar" e "Relatório Q1 2027" só fora do ano corrente;
 * - o quadro escreve "Janeiro de 2027" e as setas atravessam o ano;
 * - as escolhas de mês agrupam por ano.
 *
 * Funções PURAS e sem import de runtime: o teste
 * (`scripts/harness/task-years.test.mjs`) roda este arquivo direto com
 * `node --experimental-strip-types`.
 */

/** O produto existe desde 2026: a API recusa ano anterior (400 "Ano fora do intervalo"). */
export const FIRST_TASK_YEAR = 2026

/** `localStorage` do ano em vista no menu de Tarefas. */
export const TASKS_YEAR_KEY = 'tasks.year'

export const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const

/** Mês como a tela usa: sempre com número (1 a 12) e ano. */
export interface TaskMonth {
  id: string
  name: string
  number: number
  year: number
}

/** Trimestre de UM ano (`GET /company/:id/quarters?year=`). */
export interface TaskQuarter {
  id: string
  label: string
  year: number
  months: TaskMonth[]
}

/** `GET /company/:id/quarters/years`. */
export interface QuarterYears {
  years: number[]
  current: number
}

// ─── Ano corrente e intervalo ────────────────────────────────────────────────

/** Ano pelo relógio de quem olha (reserva enquanto a API não disse o `current`). */
export function localCurrentYear(now: Date = new Date()): number {
  return now.getFullYear()
}

/** O intervalo que a API aceita: 2026 até o ano corrente mais 1 (nada de 2099 por URL). */
export function yearInRange(year: number, current: number): boolean {
  return Number.isInteger(year) && year >= FIRST_TASK_YEAR && year <= current + 1
}

// ─── Nome do mês ─────────────────────────────────────────────────────────────

const NUMBER_BY_NAME: Record<string, number> = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6,
  july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
}

/** Número do mês (1 a 12) pelo nome gravado na API ("Março", "marco", "March"). */
export function monthNumberOf(name: string | null | undefined): number | null {
  if (!name) return null
  const key = name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
  return NUMBER_BY_NAME[key] ?? null
}

// ─── O contrato da API, normalizado ──────────────────────────────────────────

interface RawMonth {
  id?: unknown
  name?: unknown
  number?: unknown
  year?: unknown
}

interface RawQuarter {
  id?: unknown
  label?: unknown
  name?: unknown
  year?: unknown
  months?: unknown
}

const asInt = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) ? value : null

function listOf(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  const data = (raw as { data?: unknown } | null | undefined)?.data
  return Array.isArray(data) ? data : []
}

/**
 * Lista de anos da API em ordem, sem repetir, sempre com o corrente. Resposta
 * estranha (ou a API de antes, sem a rota) vira só o ano corrente.
 */
export function normalizeYears(raw: unknown, fallbackCurrent: number): QuarterYears {
  const body = (raw ?? {}) as { years?: unknown; current?: unknown }
  const current = asInt(body.current) ?? fallbackCurrent
  const years = new Set<number>([current])
  if (Array.isArray(body.years)) {
    for (const y of body.years) {
      const year = asInt(y)
      if (year !== null && yearInRange(year, current)) years.add(year)
    }
  }
  return { years: [...years].sort((a, b) => a - b), current }
}

/**
 * Trimestres de UM ano, como a tela usa: mês com número e ano, meses em ordem,
 * trimestres de Q1 a Q4.
 *
 * A API de antes do ano devolvia os trimestres sem `year` e ignorava o
 * `?year=`. Essa resposta vale só para o ano corrente: pedida para outro ano,
 * ela repetiria os mesmos meses (os mesmos ids) como se fossem de 2027, então
 * volta vazia. Trimestre de outro ano que venha junto fica de fora.
 */
export function normalizeYearQuarters(raw: unknown, year: number, current: number): TaskQuarter[] {
  const out: TaskQuarter[] = []
  for (const item of listOf(raw)) {
    const q = (item ?? {}) as RawQuarter
    const id = typeof q.id === 'string' ? q.id : ''
    if (!id) continue
    const declared = asInt(q.year)
    if (declared === null && year !== current) continue
    const qYear = declared ?? year
    if (qYear !== year) continue
    const label = typeof q.label === 'string' ? q.label : typeof q.name === 'string' ? q.name : ''
    const months: TaskMonth[] = []
    for (const rawMonth of Array.isArray(q.months) ? (q.months as RawMonth[]) : []) {
      const mId = typeof rawMonth?.id === 'string' ? rawMonth.id : ''
      if (!mId) continue
      const name = typeof rawMonth.name === 'string' ? rawMonth.name : ''
      const number = asInt(rawMonth.number) ?? monthNumberOf(name) ?? 0
      months.push({ id: mId, name: name || MONTH_NAMES[number - 1] || '', number, year: asInt(rawMonth.year) ?? qYear })
    }
    months.sort((a, b) => a.number - b.number)
    out.push({ id, label, year: qYear, months })
  }
  return sortQuarters(out)
}

/** Ordem do calendário: ano, depois Q1 a Q4. */
export function sortQuarters<T extends { year: number; label: string }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => a.year - b.year || a.label.localeCompare(b.label))
}

/** O mês e o trimestre dele, em qualquer ano carregado. */
export function findMonth<Q extends TaskQuarter>(
  quarters: readonly Q[],
  monthId: string | null | undefined,
): { month: Q['months'][number]; quarter: Q } | null {
  if (!monthId) return null
  for (const quarter of quarters) {
    const month = quarter.months.find((m) => m.id === monthId)
    if (month) return { month, quarter }
  }
  return null
}

// ─── Setas do quadro (atravessam o ano) ──────────────────────────────────────

/** Todos os meses carregados em sequência de calendário (Dezembro de 2026, Janeiro de 2027...). */
export function monthSequence(quarters: readonly TaskQuarter[]): TaskMonth[] {
  return quarters
    .flatMap((q) => q.months)
    .slice()
    .sort((a, b) => a.year * 12 + a.number - (b.year * 12 + b.number))
}

/**
 * Mês anterior e próximo do aberto. Só existe vizinho que está carregado: o
 * ano seguinte vem da lista de anos da API (que o cria sob demanda); fora do
 * intervalo 2026..corrente+1 não há lista, então não há seta.
 */
export function neighborMonths(
  quarters: readonly TaskQuarter[],
  monthId: string | null | undefined,
): { prev: TaskMonth | null; next: TaskMonth | null } {
  const seq = monthSequence(quarters)
  const at = seq.findIndex((m) => m.id === monthId)
  if (at === -1) return { prev: null, next: null }
  const here = seq[at]!
  const ordinal = (m: TaskMonth) => m.year * 12 + m.number
  const prev = seq[at - 1] ?? null
  const next = seq[at + 1] ?? null
  // Só o mês VIZINHO de calendário: com um ano no meio ainda carregando, a
  // seta espera em vez de pular para longe.
  return {
    prev: prev && ordinal(here) - ordinal(prev) === 1 ? prev : null,
    next: next && ordinal(next) - ordinal(here) === 1 ? next : null,
  }
}

// ─── Agrupar por ano (escolhas de mês) ───────────────────────────────────────

export interface YearGroup<Q extends { year: number } = TaskQuarter> {
  year: number
  quarters: Q[]
}

/** Trimestres agrupados por ano, na ordem do calendário. */
export function groupByYear<Q extends { year: number; label: string }>(quarters: readonly Q[]): YearGroup<Q>[] {
  const groups: YearGroup<Q>[] = []
  for (const quarter of sortQuarters(quarters)) {
    const last = groups[groups.length - 1]
    if (last && last.year === quarter.year) last.quarters.push(quarter)
    else groups.push({ year: quarter.year, quarters: [quarter] })
  }
  return groups
}

// ─── Ano em vista do menu ────────────────────────────────────────────────────

/** O ano guardado em `tasks.year`, se ainda for um ano que a API aceita. */
export function parseStoredYear(raw: string | null | undefined, current: number): number | null {
  if (raw === null || raw === undefined || raw.trim() === '') return null
  const year = Number(raw)
  return yearInRange(year, current) ? year : null
}

/**
 * O que vai para `tasks.year`: o ano em vista quando NÃO é o corrente; o
 * corrente apaga a chave (`null`). Sem escolha, vale o corrente, e o ano que
 * passa não fica preso no menu: em janeiro, um "2027" guardado em dezembro já
 * é o corrente.
 */
export function storedYearFor(year: number, current: number): string | null {
  return year === current ? null : String(year)
}

/**
 * O ano que o menu mostra: o escolhido (ou seguido) quando a empresa tem esse
 * ano; sem escolha, o corrente. Antes de a lista de anos chegar, vale o
 * intervalo da API.
 */
export function viewYearFor(opts: {
  picked: number | null
  current: number
  years?: readonly number[] | null
}): number {
  const { picked, current, years } = opts
  if (picked === null) return current
  if (years && years.length) return years.includes(picked) ? picked : current
  return yearInRange(picked, current) ? picked : current
}

/** O que está aberto na tela: um mês (`/tasks/:month`) ou um relatório (`/relatorio/:quarterId`). */
export type OpenTarget = { kind: 'month'; id: string } | { kind: 'quarter'; id: string }

/** O que a rota abre, pelo caminho. */
export function openTargetOf(path: string): OpenTarget | null {
  const month = /^\/tasks\/([^/?#]+)/.exec(path)
  if (month) return { kind: 'month', id: decodeURIComponent(month[1]!) }
  const report = /^\/relatorio\/([^/?#]+)/.exec(path)
  if (report) return { kind: 'quarter', id: decodeURIComponent(report[1]!) }
  return null
}

/** O ano do que está aberto, procurado em todos os anos carregados. */
export function openYearOf(quarters: readonly TaskQuarter[], open: OpenTarget | null): number | null {
  if (!open) return null
  if (open.kind === 'quarter') return quarters.find((q) => q.id === open.id)?.year ?? null
  return findMonth(quarters, open.id)?.month.year ?? null
}

/**
 * "Segue o mês aberto": abrir um mês (ou relatório) põe o ano DELE no menu,
 * uma vez por abertura. Depois disso, a escolha no seletor vale até a pessoa
 * abrir outro mês; o ano ainda desconhecido (lista carregando) espera.
 *
 * Devolve o ano a aplicar e a chave do que foi seguido, ou `null`.
 */
export function followOpenMonth(
  lastFollowed: string | null,
  open: { key: string; year: number | null } | null,
): { year: number; followed: string } | null {
  if (!open || open.year === null) return null
  if (open.key === lastFollowed) return null
  return { year: open.year, followed: open.key }
}

// ─── Rótulos ─────────────────────────────────────────────────────────────────

/** "Q1" no ano corrente, "Q1 2027" fora dele. */
export function withYear(text: string, year: number | null | undefined, current: number): string {
  return year && year !== current ? `${text} ${year}` : text
}

export function quarterTitle(quarter: { label: string; year?: number | null }, current: number): string {
  return withYear(quarter.label, quarter.year, current)
}

/** "Jan-Fev-Mar". */
export function monthsShortLabel(months: readonly { name: string }[]): string {
  return months.map((m) => m.name.slice(0, 3)).join('-')
}

/** Item do menu: "Q4 • Out-Nov-Dez" no ano corrente, "Q1 2027 • Jan-Fev-Mar" fora dele. */
export function quarterMenuTitle(
  quarter: { label: string; year?: number | null },
  monthsLabel: string,
  current: number,
): string {
  const title = quarterTitle(quarter, current)
  return monthsLabel ? `${title} • ${monthsLabel}` : title
}

/** "Relatório Q4" no ano corrente, "Relatório Q1 2027" fora dele. */
export function reportTitle(quarter: { label: string; year?: number | null }, current: number): string {
  return `Relatório ${quarterTitle(quarter, current)}`
}

/** Título do quadro: sempre com o ano ("Dezembro de 2026", "Janeiro de 2027"). */
export function monthTitle(month: { name: string; year?: number | null }): string {
  return month.year ? `${month.name} de ${month.year}` : month.name
}

/** Rótulo curto: "Dezembro" no ano corrente, "Janeiro de 2027" fora dele. */
export function monthLabelFor(month: { name: string; year?: number | null }, current: number): string {
  return month.year && month.year !== current ? monthTitle(month) : month.name
}

// ─── Mover para outro ano ────────────────────────────────────────────────────

/** 'YYYY-MM-DD' (ou ISO) em dd/mm/aaaa, sem passar por `Date`. */
export function formatDateBr(dateOnly: string): string {
  const d = dateOnly.slice(0, 10)
  return `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
}

/**
 * Complemento do aviso de "movida para" quando a tarefa muda de ANO (a API
 * leva o prazo para o mesmo dia no mês e no ano do destino, D4). Uma tarefa
 * com prazo diz o prazo novo; várias dizem o ano. Mesmo ano: nada.
 */
export function yearMoveNote(opts: {
  count: number
  fromYear: number | null | undefined
  toYear: number | null | undefined
  /** Prazo novo ('YYYY-MM-DD' ou ISO), quando é uma tarefa só. */
  newDue?: string | null
}): string {
  const { count, fromYear, toYear, newDue } = opts
  if (!fromYear || !toYear || fromYear === toYear || count < 1) return ''
  if (count === 1) return newDue ? `Prazo novo: ${formatDateBr(newDue)}.` : ''
  return `Os prazos foram junto para ${toYear}.`
}
