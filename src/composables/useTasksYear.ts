import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { createSharedComposable } from '@vueuse/core'
import { useActiveCompanyId } from '@/stores/authStores'
import { useTaskQuarters } from '@/composables/useCompanyQuarters'
import {
  followOpenMonth,
  localCurrentYear,
  openTargetOf,
  openYearOf,
  parseStoredYear,
  storedYearFor,
  TASKS_YEAR_KEY,
  viewYearFor,
  type TaskQuarter,
} from '@/features/tasks/task-years'

/**
 * Ano em vista do menu de Tarefas (spec docs/specs/2026/q4/q4-3/tarefas-com-ano.md, D7).
 *
 * UM estado para todas as molduras (lista do Command, coluna do Focus, menu do
 * Canvas, folha "Mais" do celular):
 * - segue o mês aberto: abrir um mês (ou relatório) de 2027 põe 2027 no menu;
 * - o ano em vista fica em `localStorage` `tasks.year` (só fora do ano
 *   corrente: escolher o corrente apaga a chave) e a escolha no seletor vale
 *   até a pessoa abrir outro mês;
 * - sem escolha (ou com um ano que a empresa não tem), vale o corrente.
 *
 * Os trimestres de todos os anos vêm do `useTaskQuarters`, cada ano na chave
 * `['quarters', empresa, ano]`.
 */

function readStoredYear(): number | null {
  try {
    return parseStoredYear(localStorage.getItem(TASKS_YEAR_KEY), localCurrentYear())
  } catch {
    return null
  }
}

/** Guarda o ano fora do corrente; o corrente apaga a chave (`storedYearFor`). */
function writeStoredYear(year: number, current: number) {
  try {
    const value = storedYearFor(year, current)
    if (value === null) localStorage.removeItem(TASKS_YEAR_KEY)
    else localStorage.setItem(TASKS_YEAR_KEY, value)
  } catch {
    // Sem storage: a escolha vale enquanto a página estiver aberta.
  }
}

/** A escolha da pessoa (ou o ano do último mês aberto). Do módulo: sobrevive à troca de moldura. */
const picked = ref<number | null>(readStoredYear())

function useTasksYearImpl() {
  const route = useRoute()
  const store = useActiveCompanyId()
  const companyId = ref<string | null>(store.companyId ?? localStorage.getItem('activeCompany'))
  watch(
    () => store.companyId,
    (id) => {
      if (id) companyId.value = id
    },
  )

  const data = useTaskQuarters(companyId, {
    also: computed(() => (picked.value === null ? [] : [picked.value])),
  })

  // Lista de anos: a da API; sem a rota (API de antes do ano), só o corrente;
  // carregando, `null` (vale o intervalo da API).
  const viewYear = computed(() =>
    viewYearFor({
      picked: picked.value,
      current: data.currentYear.value,
      years: data.yearsKnown.value || data.yearsFailed.value ? data.years.value : null,
    }),
  )

  function setYear(year: number) {
    picked.value = year
    writeStoredYear(year, data.currentYear.value)
  }

  // ── Segue o mês aberto ───────────────────────────────────────────────────
  // A chave é primitiva (`mês:ano`): o watch só roda quando o que está aberto
  // (ou o ano dele) muda, não a cada refetch da lista.
  const openKey = computed(() => {
    const open = openTargetOf(route.path)
    if (!open) return ''
    const year = openYearOf(data.quarters.value, open)
    return `${open.kind}:${open.id}|${year ?? ''}`
  })

  let lastFollowed: string | null = null
  watch(
    openKey,
    (key) => {
      // Saiu de Tarefas: voltar ao mesmo mês depois segue de novo.
      if (!key) {
        lastFollowed = null
        return
      }
      const [target, rawYear] = key.split('|')
      const next = followOpenMonth(lastFollowed, {
        key: target!,
        year: rawYear ? Number(rawYear) : null,
      })
      if (!next) return
      lastFollowed = next.followed
      setYear(next.year)
    },
    { immediate: true },
  )

  /** Trimestres do ano em vista (vazio enquanto o ano carrega). */
  const viewQuarters = computed<TaskQuarter[]>(() => data.byYear.value.get(viewYear.value) ?? [])

  return {
    companyId,
    years: data.years,
    currentYear: data.currentYear,
    yearsKnown: data.yearsKnown,
    byYear: data.byYear,
    allQuarters: data.quarters,
    isLoading: data.isLoading,
    viewYear,
    viewQuarters,
    setYear,
  }
}

export const useTasksYear = createSharedComposable(useTasksYearImpl)
