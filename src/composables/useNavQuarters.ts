import { computed } from 'vue'
import { useTasksYear } from '@/composables/useTasksYear'
import { monthsShortLabel, type TaskQuarter } from '@/features/tasks/task-years'

/**
 * Trimestre como o menu desenha. Desde a spec tarefas-com-ano (D7) ele tem
 * ano, e cada mês tem `number` e `year`.
 */
export type NavQuarter = {
  id: string
  label: string
  year: number
  monthsLabel: string
  months: { id: string; name: string; number: number; year: number }[]
}

function toNav(quarter: TaskQuarter): NavQuarter {
  return {
    id: quarter.id,
    label: quarter.label,
    year: quarter.year,
    monthsLabel: monthsShortLabel(quarter.months),
    months: quarter.months.map((m) => ({ id: m.id, name: m.name, number: m.number, year: m.year })),
  }
}

/**
 * O que o menu e as telas sabem dos trimestres:
 * - `quarters`: os do ANO EM VISTA (a árvore de Tarefas de cada moldura);
 * - `allQuarters`: os de todos os anos carregados (procurar um mês por id,
 *   achar o mês corrente, montar escolhas de mês);
 * - `years`, `currentYear`, `viewYear` e `setYear`: o seletor de ano.
 *
 * O estado do ano é um só para o app inteiro (`useTasksYear`).
 */
export function useNavQuarters() {
  const tasksYear = useTasksYear()

  const quarters = computed<NavQuarter[]>(() => tasksYear.viewQuarters.value.map(toNav))
  const allQuarters = computed<NavQuarter[]>(() => tasksYear.allQuarters.value.map(toNav))

  /** Reserva do "mês corrente": o 1º mês do ano corrente (ou do primeiro ano carregado). */
  const firstMonth = computed(() => {
    const ofCurrent = tasksYear.byYear.value.get(tasksYear.currentYear.value)
    const list = ofCurrent?.length ? ofCurrent : tasksYear.allQuarters.value
    const month = list[0]?.months[0]
    return month ? { id: month.id, name: month.name } : null
  })

  return {
    quarters,
    allQuarters,
    firstMonth,
    loading: tasksYear.isLoading,
    years: tasksYear.years,
    currentYear: tasksYear.currentYear,
    viewYear: tasksYear.viewYear,
    setYear: tasksYear.setYear,
  }
}
