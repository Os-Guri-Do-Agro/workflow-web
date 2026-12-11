import api from '../api'

export type EntityType =
  | 'ACTIVITY'
  | 'ROADMAP_MONTH'
  | 'ROADMAP_ENTRY'
  | 'EVENT'
  | 'BOARD'
  | 'BUG_REPORT'

export interface SearchStatus {
  indexed: boolean
  lastIndexedAt: string | null
}

export interface SearchHit {
  entityType: EntityType
  entityId: string
  title: string
  snippet: string
  score: number
  link: string
}

export interface AskResponse {
  answer: string
  sources: SearchHit[]
}

export interface AgentHistoryTurn {
  role: 'user' | 'assistant'
  content: string
}

/**
 * Onde a pessoa está quando pergunta (spec central/16, D7). A API valida
 * formato e tamanho e põe no bloco volátil do prompt; o agente busca o
 * conteúdo pelas ferramentas (id inválido só vira "não encontrado").
 */
export interface AssistantScreenContext {
  /** Até 300 caracteres. */
  path: string
  /** Rótulo da tela (o mesmo do caminho do topo), até 120. */
  title?: string
  mode?: 'board' | 'marketing' | 'finance' | 'all'
  /** Até 64 cada. */
  taskId?: string
  monthId?: string
  noteId?: string
}

export type AssistantTaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_TESTING' | 'REVIEWED' | 'DONE'

export interface AssistantPerson {
  id: string
  name: string
}

/**
 * Proposta do agente (evento `assistant:proposal`, spec central/16, D5). O
 * agente NUNCA grava: a pessoa confere no cartão e o front chama a rota que a
 * tela já usa para a mesma ação. Contrato FIXO com a API.
 */
export type AssistantProposal =
  | {
      id: string
      kind: 'create_task'
      summary: string
      data: {
        monthId: string
        monthLabel: string
        title: string
        /** Texto simples, parágrafos por `\n`. */
        description: string
        /** `YYYY-MM-DD`. */
        dueDate: string | null
        status: AssistantTaskStatus
        responsibles: AssistantPerson[]
      }
    }
  | {
      id: string
      kind: 'update_task'
      summary: string
      data: {
        taskId: string
        monthId: string
        taskTitle: string
        changes: {
          title?: string
          description?: string
          dueDate?: string | null
          status?: string
          responsibles?: AssistantPerson[]
        }
        before: {
          title: string
          description: string
          dueDate: string | null
          status: string
          responsibles: AssistantPerson[]
        }
      }
    }
  | {
      id: string
      kind: 'add_comment'
      summary: string
      data: { entityType: 'ACTIVITY'; entityId: string; monthId: string; entityTitle: string; body: string }
    }
  | { id: string; kind: 'create_note'; summary: string; data: { title: string; content: string } }
  | {
      id: string
      kind: 'create_short_link'
      summary: string
      data: {
        targetUrl: string
        label: string | null
        scope: 'company' | 'personal'
        utm: { source?: string; medium?: string; campaign?: string; term?: string; content?: string }
      }
    }
  | { id: string; kind: 'start_timer'; summary: string; data: { taskId: string; monthId: string; taskTitle: string } }

export type AssistantProposalKind = AssistantProposal['kind']

export interface Diagram {
  title: string
  nodes: { id: string; label: string; kind?: string }[]
  edges: { from: string; to: string; label?: string }[]
}

const aiService = {
  async searchStatus() {
    const response = await api.get<SearchStatus>('/search/status')
    return response.data
  },

  async search(query: string, k = 8) {
    const response = await api.post<SearchHit[]>('/search', { query, k })
    return response.data
  },

  async reindex() {
    const response = await api.post<{ indexed: number }>('/search/reindex')
    return response.data
  },

  async ask(question: string) {
    const response = await api.post<AskResponse>('/copilot/ask', { question })
    return response.data
  },

  /**
   * Copiloto AGENTE: dispara o run e retorna { runId } na hora. A resposta real
   * (deltas, tools, propostas, done) chega via socket (eventos assistant:*).
   * `context` é a tela de onde a pessoa perguntou (spec central/16, D7).
   */
  async askAgent(
    question: string,
    runId: string,
    history: AgentHistoryTurn[] = [],
    context?: AssistantScreenContext,
  ) {
    const response = await api.post<{ runId: string }>('/copilot/agent', {
      question,
      runId,
      history,
      ...(context ? { context } : {}),
    })
    return response.data
  },

  async diagram(prompt: string) {
    const response = await api.post<Diagram>('/copilot/diagram', { prompt })
    return response.data
  },

  async improve(text: string, instruction?: string) {
    const response = await api.post<{ text: string }>('/copilot/improve', { text, instruction })
    return response.data
  },

  async roadmap(prompt: string, year?: number) {
    const response = await api.post('/copilot/roadmap', { prompt, year })
    return response.data
  },
}

export default aiService
