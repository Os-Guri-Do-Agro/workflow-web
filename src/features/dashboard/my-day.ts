/**
 * Pedaços do antigo "Meu dia" que seguem em uso (o agrupamento das tarefas
 * passou para a API do "Hoje", `GET /user/today`, spec central/05):
 * - `nextStepOf`: o próximo passo que a própria pessoa dá na tarefa;
 * - `myDayTaskLink`: abre a tarefa no painel sobre o board (Hoje e Ctrl K).
 */

export interface WorkspaceActivityLite {
  id: string
  title: string
  status: string
  priority?: number | null
  dueDate?: string | null
  isMine?: boolean
  companyId?: string
  companyName?: string
  monthId?: string
}

export interface NextStep {
  status: 'IN_PROGRESS' | 'IN_TESTING'
  label: string
  /** Rótulo do botão no celular, para caber na fileira da empresa e do prazo. */
  short: string
  /** O que o toast diz depois ("foi para Em teste"). */
  done: string
}

/**
 * O próximo passo que a própria pessoa dá na tarefa. Para em "Em teste" de
 * propósito: dali em diante quem decide é quem testa (Revisados exige as três
 * plataformas marcadas, regra da API).
 */
export function nextStepOf(status: string): NextStep | null {
  const s = status === 'TESTING' ? 'IN_TESTING' : status
  if (s === 'TODO') return { status: 'IN_PROGRESS', label: 'Começar', short: 'Começar', done: 'foi para Em andamento' }
  if (s === 'IN_PROGRESS') return { status: 'IN_TESTING', label: 'Mandar pra teste', short: 'Pra teste', done: 'foi para Em teste' }
  return null
}

/** Link que abre a tarefa no painel sobre o board, valendo para qualquer empresa. */
export function myDayTaskLink(activity: WorkspaceActivityLite): string {
  const params = new URLSearchParams({ task: activity.id })
  if (activity.companyId) params.set('company', activity.companyId)
  return `/board?${params.toString()}`
}
