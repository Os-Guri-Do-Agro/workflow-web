import { computed } from 'vue'
import type { Ref } from 'vue'
import { useQueries, useQuery } from '@tanstack/vue-query'
import quartersService from '@/service/quarters/quarters-service'
import { queryClient } from '@/service/query-client'
import {
  localCurrentYear,
  normalizeYearQuarters,
  normalizeYears,
  sortQuarters,
  yearInRange,
  type QuarterYears,
  type TaskQuarter,
} from '@/features/tasks/task-years'

/**
 * Trimestres da empresa, um ano por consulta (spec
 * docs/specs/2026/q4/q4-3/tarefas-com-ano.md, D5 e D7).
 *
 * Chaves do Vue Query:
 * - `['quarters', empresa, ano]`: os trimestres daquele ano;
 * - `['quarters', empresa, 'years']`: a lista de anos e o corrente;
 * - `['quarters', empresa]` é o PREFIXO das duas. Quem invalidava a chave
 *   antiga (o socket de atividade, `useRealtimeQuerySync`) continua
 *   invalidando por ela e pega todos os anos e a lista de anos de uma vez.
 */
export const quarterKeys = {
  company: (companyId: string) => ['quarters', companyId] as const,
  years: (companyId: string) => ['quarters', companyId, 'years'] as const,
  year: (companyId: string, year: number) => ['quarters', companyId, year] as const,
}

/** A lista de anos muda uma vez por ano (ou quando alguém abre um ano novo). */
const YEARS_STALE_MS = 10 * 60_000

/** O que a consulta de um ano guarda: o ano junto, para o mapa não depender da ordem. */
export interface YearQuartersData {
  year: number
  quarters: TaskQuarter[]
}

export function quarterYearsQuery(companyId: string) {
  return {
    queryKey: quarterKeys.years(companyId),
    queryFn: async (): Promise<QuarterYears> =>
      normalizeYears(await quartersService.getQuarterYears(companyId), localCurrentYear()),
    staleTime: YEARS_STALE_MS,
  }
}

export function yearQuartersQuery(companyId: string, year: number) {
  return {
    queryKey: quarterKeys.year(companyId, year),
    queryFn: async (): Promise<YearQuartersData> => ({
      year,
      quarters: normalizeYearQuarters(
        await quartersService.getCompanyQuarters(companyId, year),
        year,
        localCurrentYear(),
      ),
    }),
  }
}

/**
 * Todos os anos da empresa, para a tela que procura um mês ou um trimestre
 * por id em qualquer ano (relatório). Lê do cache quando ele está fresco.
 * Sem a rota de anos (API de antes), vale só o ano corrente.
 */
export async function fetchAllTaskQuarters(companyId: string): Promise<{ current: number; quarters: TaskQuarter[] }> {
  let info: QuarterYears
  try {
    info = await queryClient.fetchQuery(quarterYearsQuery(companyId))
  } catch {
    const current = localCurrentYear()
    info = { years: [current], current }
  }
  const lists = await Promise.all(
    info.years.map((year) => queryClient.fetchQuery(yearQuartersQuery(companyId, year))),
  )
  return { current: info.current, quarters: sortQuarters(lists.flatMap((l) => l.quarters)) }
}

/**
 * Trimestres de TODOS os anos da empresa (a lista de `/quarters/years`), cada
 * ano na sua chave. É o que o menu, o quadro e as escolhas de mês leem.
 *
 * Antes de a lista de anos chegar, busca o ano corrente e os anos de `also`
 * (o ano guardado do menu), para o primeiro desenho não esperar duas idas.
 * Sem a rota de anos (API de antes do ano), fica só o ano corrente.
 */
export function useTaskQuarters(
  companyId: Ref<string | null | undefined>,
  opts: { also?: Ref<readonly number[]> } = {},
) {
  const yearsQuery = useQuery({
    queryKey: computed(() => quarterKeys.years(companyId.value ?? '')),
    queryFn: () => quarterYearsQuery(companyId.value!).queryFn(),
    enabled: computed(() => !!companyId.value),
    staleTime: YEARS_STALE_MS,
  })

  const yearsKnown = computed(() => !!yearsQuery.data.value)
  /** A rota de anos falhou (API de antes do ano, ou erro): vale só o ano corrente. */
  const yearsFailed = computed(() => !yearsQuery.data.value && yearsQuery.isError.value)
  const currentYear = computed(() => yearsQuery.data.value?.current ?? localCurrentYear())
  const years = computed<number[]>(() => yearsQuery.data.value?.years ?? [currentYear.value])

  /** Os anos buscados (sempre em ordem: a ordem das consultas não pula). */
  const wanted = computed<number[]>(() => {
    const set = new Set(years.value)
    if (!yearsKnown.value && !yearsFailed.value) {
      for (const year of opts.also?.value ?? []) if (yearInRange(year, currentYear.value)) set.add(year)
    }
    return [...set].sort((a, b) => a - b)
  })

  const yearQueries = useQueries({
    queries: computed(() =>
      wanted.value.map((year) => ({
        ...yearQuartersQuery(companyId.value ?? '', year),
        enabled: !!companyId.value,
      })),
    ),
  })

  /** Trimestres por ano, só dos anos que já chegaram. */
  const byYear = computed(() => {
    const map = new Map<number, TaskQuarter[]>()
    for (const result of yearQueries.value) {
      const data = result.data as YearQuartersData | undefined
      if (data) map.set(data.year, data.quarters)
    }
    return map
  })

  /** Todos os trimestres carregados, na ordem do calendário. */
  const quarters = computed<TaskQuarter[]>(() => sortQuarters([...byYear.value.values()].flat()))

  const isLoading = computed(
    () => yearsQuery.isLoading.value || yearQueries.value.some((result) => result.isLoading),
  )

  return { years, currentYear, yearsKnown, yearsFailed, byYear, quarters, isLoading }
}
