import { computed, ref, toValue, type MaybeRefOrGetter } from 'vue'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import { safeStorage } from '@/utils/safe-storage'
import { monthFrom, yearFrom } from '../entries-filter'
import { addMonths, currentYm, previousYm } from '../finance-labels'

/**
 * Empresas e período das telas do Financeiro.
 *
 * Empresas: `?empresas=a,b` na URL (link colado abre igual) com a última escolha
 * guardada no navegador, para a seleção seguir de uma tela para outra pelo menu
 * (que não leva a query). Vazio = "Todas" as que a pessoa vê NAQUELA tela.
 */
const STORE_KEY = 'finance.companies'

function parseIds(value: unknown): string[] | null {
  if (typeof value !== 'string') return null
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

function readStored(): string[] {
  try {
    const raw = JSON.parse(safeStorage.getItem(STORE_KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

const stored = ref<string[]>(readStored())

export interface ScopeCompany {
  companyId: string
  name: string
}

/** A última escolha de empresas guardada no navegador. */
export function storedScope(): string[] {
  return stored.value
}

/**
 * Empresas escolhidas (pura, também usada pelo pré-carregamento da rota): a da
 * URL, senão a última guardada; só as que a tela mostra. Tela de UMA empresa:
 * a primeira válida, ou a primeira da lista.
 */
export function scopeSelection(list: ScopeCompany[], urlValue: unknown, storedIds: string[], single = false): string[] {
  const ids = (parseIds(urlValue) ?? storedIds).filter((id) => list.some((c) => c.companyId === id))
  if (!single) return ids
  const first = ids[0] ?? list[0]?.companyId
  return first ? [first] : []
}

/** Ids que vão para a API: a escolha ou, em "Todas", todas as da tela. */
export function scopeApiIds(list: ScopeCompany[], selected: string[]): string[] {
  return selected.length ? selected : list.map((c) => c.companyId)
}

/** Troca só as chaves de `patch` na query (null apaga). */
export function useQueryPatch() {
  const route = useRoute()
  const router = useRouter()
  return (patch: Record<string, string | null | undefined>, push = false) => {
    const query: LocationQueryRaw = { ...route.query }
    for (const [k, v] of Object.entries(patch)) {
      if (v) query[k] = v
      else delete query[k]
    }
    return push ? router.push({ query }) : router.replace({ query })
  }
}

/**
 * @param companies as empresas que esta tela pode mostrar
 * @param single    tela de UMA empresa (orçamento, configurações): sem "Todas"
 */
export function useCompanyScope(companies: MaybeRefOrGetter<ScopeCompany[]>, single = false) {
  const route = useRoute()
  const patch = useQueryPatch()

  const list = computed(() => toValue(companies))

  const selected = computed<string[]>(() => scopeSelection(list.value, route.query.empresas, stored.value, single))

  /** Ids que vão para a API: a escolha ou, em "Todas", todas as da tela. */
  const companyIds = computed(() => scopeApiIds(list.value, selected.value))
  const companyId = computed(() => companyIds.value[0] ?? '')
  const isAll = computed(() => !single && selected.value.length === 0)
  /** Mais de uma empresa na tela: as linhas mostram de qual empresa são. */
  const multi = computed(() => companyIds.value.length > 1)

  function write(ids: string[]) {
    stored.value = ids
    safeStorage.setItem(STORE_KEY, JSON.stringify(ids))
    void patch({ empresas: ids.length ? ids.join(',') : null, pagina: null })
  }

  function setAll() {
    write([])
  }

  /** Liga ou desliga uma empresa (em "Todas", começa só com ela). */
  function toggle(id: string) {
    if (single) return write([id])
    const cur = selected.value
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    // Todas marcadas uma a uma é o mesmo que "Todas".
    write(next.length === list.value.length ? [] : next)
  }

  function only(id: string) {
    write([id])
  }

  const nameOf = (id: string) => list.value.find((c) => c.companyId === id)?.name ?? ''

  return { companies: list, selected, companyIds, companyId, isAll, multi, setAll, toggle, only, nameOf }
}

/** Mês na URL (`?mes=` por padrão), com o mês corrente quando falta. */
export function useMonthParam(param = 'mes', fallback: () => string = currentYm) {
  const route = useRoute()
  const patch = useQueryPatch()
  const month = computed(() => monthFrom(route.query, param, fallback))
  const isDefault = computed(() => month.value === fallback())
  function setMonth(ym: string | null) {
    void patch({ [param]: ym && ym !== fallback() ? ym : null, pagina: null })
  }
  const shift = (n: number) => setMonth(addMonths(month.value, n))
  return { month, isDefault, setMonth, shift }
}

/** Competência das notas (`?competencia=`), padrão o mês anterior. */
export function useCompetenceParam() {
  return useMonthParam('competencia', previousYm)
}

/** Ano na URL (`?ano=`), padrão o ano corrente. */
export function useYearParam(param = 'ano') {
  const route = useRoute()
  const patch = useQueryPatch()
  const thisYear = () => Number(currentYm().slice(0, 4))
  const year = computed(() => yearFrom(route.query, param))
  const isDefault = computed(() => year.value === thisYear())
  function setYear(y: number | null) {
    void patch({ [param]: y && y !== thisYear() ? String(y) : null })
  }
  return { year, isDefault, setYear, shift: (n: number) => setYear(year.value + n) }
}
