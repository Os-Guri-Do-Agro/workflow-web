import { defineStore } from 'pinia'
export type CompanyRole = 'ADMIN' | 'WORKER'
import dashboardService from '@/service/dashboard/dashboard-service'
import companiesServices from '@/service/companies/companies-services'
import { useActiveCompanyId } from '@/stores/authStores'
import { isOverdue } from '@/utils/date'
import { queryClient } from '@/service/query-client'
import { onSessionReset } from '@/service/session-hooks'
import type { TestCheckView, TestSignalView } from '@/features/tasks/activity-types'

export interface CompanySummary {
  id: string
  name: string
  cnpj: string
  myRole: CompanyRole
  createdAt: string
  color?: string
}

export interface CompanyMetrics {
  total: number
  completed: number
  inProgress: number
  inTesting: number
  /** Revisados (aprovada, esperando subir). Opcional: API antiga não manda. */
  reviewed?: number
  todo: number
  overdue: number
  progress: number
  myAssignments: number
}

export interface ActivityItem {
  id: string
  title: string
  status: string
  priority: number
  dueDate: string | null
  isMine: boolean
  responsibles: Array<{
    id: string
    name: string
    isMe: boolean
  }>
  quarter: string
  month: string
  /** Ano do mês de planejamento (spec tarefas-com-ano, D5). API antiga não manda. */
  monthYear?: number | null
  monthId: string
  companyId: string
  companyName: string
  myRole: CompanyRole
  /** Chips no card do /board. Opcional: resposta antiga da API não traz. */
  tags?: Array<{ id: string; name: string; slug: string; color: string | null }>
  docCount?: number
  attachmentCount?: number
  /** Capa do card: a primeira imagem anexada. API antiga não manda. */
  coverUrl?: string | null
  /** Sinal do teste (só em "Em teste"; `null` = azul). API antiga não manda. */
  testSignal?: TestSignalView | null
  /** Teste por plataforma (só em "Em teste"; `null` = API sem o recurso). */
  testChecks?: TestCheckView[] | null
}

export interface WorkspaceCompany {
  company: CompanySummary
  metrics: CompanyMetrics
  upcomingEvents: Array<{
    id: string
    title: string
    startDate: string
    type: string
  }>
}

/** Item bruto retornado por `companiesServices.getCompany()` (lista de vínculos empresa↔usuário). */
interface RawCompanyMembership {
  company: {
    id: string
    name: string
    cnpj: string
    createdAt: string
  }
  role: CompanyRole
}

/** Extrai uma mensagem de erro legível de um valor desconhecido lançado num catch. */
function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof Error && e.message) return e.message
  if (typeof e === 'string' && e) return e
  return fallback
}

/**
 * A mesma chave do `useWorkspaceDashboard` (Ctrl K, painel): o `/board` lê da
 * store, mas o pré-carregamento do link (`composables/ux/route-prefetchers.ts`,
 * spec central/09, X4) aquece o Vue Query. A store grava a resposta lá e, sem
 * dado próprio, começa pelo que está lá (voltar ao `/board` sem esqueleto).
 */
export const WORKSPACE_QUERY_KEY = ['dashboard', 'workspace'] as const

/** Cópia profunda: a store muta os cards no lugar e o cache não pode receber isso. */
function cloneWorkspace<T>(data: T): T | null {
  try {
    return JSON.parse(JSON.stringify(data)) as T
  } catch {
    return null
  }
}

export interface WorkspaceData {
  summary: {
    totalCompanies: number
    totalPending: number
    totalInProgress: number
    totalCompleted: number
    totalOverdue: number
    totalMyAssignments: number
  }
  companies: WorkspaceCompany[]
  activities: ActivityItem[]
  notes?: Array<{
    id: string
    title: string
    content?: string
    preview?: string
    isPinned?: boolean
    emoji?: string
    coverImage?: string
    noteColor?: string
    folder?: { name: string }
  }>
  events?: Array<{
    id: string
    title: string
    startDate: string
    type: string
  }>
}

/** `GET /company` no ar (um por vez) e a hora da última lista que chegou. */
let companiesInFlight: Promise<CompanySummary[]> | null = null
let companiesLoadedAt = 0
// Logout sem recarregar: a lista da conta anterior não vale como "recente".
onSessionReset(() => {
  companiesLoadedAt = 0
})

export const useWorkspaceStore = defineStore('workspace', {
  state: () => ({
    // Dados do workspace
    workspaceData: null as WorkspaceData | null,
    companies: [] as CompanySummary[],
    activeCompanyId: localStorage.getItem('activeCompany') as string | null,
    activeRole: null as CompanyRole | null,
    
    // Estados
    loading: false,
    error: null as string | null,
    
    // Filtros
    filterCompanyId: null as string | null,
    filterMyActivities: false,
    filterOverdue: false,
  }),

  getters: {
    activeCompany: (state) => {
      if (!state.activeCompanyId) return null
      return state.companies.find(c => c.id === state.activeCompanyId) || null
    },
    
    // Todos os membros (ADMIN e WORKER) editam; só ADMIN gerencia usuários/empresa.
    canEdit: (state) => state.activeRole !== null,

    canManageUsers: (state) => state.activeRole === 'ADMIN',

    isAdmin: (state) => state.activeRole === 'ADMIN',
    
    filteredActivities: (state) => {
      if (!state.workspaceData) return []
      
      let activities = state.workspaceData.activities
      
      if (state.filterCompanyId) {
        activities = activities.filter(a => a.companyId === state.filterCompanyId)
      }
      
      if (state.filterMyActivities) {
        activities = activities.filter(a => a.isMine)
      }
      
      if (state.filterOverdue) {
        activities = activities.filter(a =>
          isOverdue(a.dueDate) && a.status !== 'DONE'
        )
      }
      
      return activities
    },
    
    myAssignmentsCount: (state) => {
      return state.workspaceData?.summary.totalMyAssignments || 0
    },
    
    overdueCount: (state) => {
      return state.workspaceData?.summary.totalOverdue || 0
    },
  },

  actions: {
    async fetchWorkspace() {
      this.loading = true
      this.error = null
      
      try {
        const response = await dashboardService.getWorkspace()
        this.workspaceData = response
        const copy = cloneWorkspace(response)
        if (copy) queryClient.setQueryData(WORKSPACE_QUERY_KEY, copy)
        
        // Extrair lista simplificada de empresas
        this.companies = response.companies.map((c: WorkspaceCompany) => c.company)

        // Se não tem empresa ativa, selecionar a primeira
        if (!this.activeCompanyId && this.companies.length > 0) {
          this.setActiveCompany(this.companies[0]!.id)
        } else {
          // Empresa ativa veio do localStorage (ex.: entrar direto em /time sem
          // passar pelo dashboard): `setActiveCompany` não roda e `activeRole`
          // ficava null — ADMIN perdia a aba Equipe e todo gate de `isAdmin`/
          // `canEdit`. Sincroniza a role a partir da resposta.
          this.syncActiveRole()
        }

        return response
      } catch (e: unknown) {
        this.error = errorMessage(e, 'Erro ao carregar workspace')
        throw e
      } finally {
        this.loading = false
      }
    },
    
    /**
     * Sem dado na store, começa pelo cache do Vue Query (pré-carregado no hover
     * do link ou de uma visita anterior). Devolve se pôde mostrar algo. Quem
     * chama continua buscando por trás (`fetchWorkspace`).
     */
    hydrateFromCache(): boolean {
      if (this.workspaceData?.activities?.length) return true
      const cached = queryClient.getQueryData<WorkspaceData>(WORKSPACE_QUERY_KEY)
      if (!cached?.activities || !Array.isArray(cached.companies)) return false
      // Cache de antes do monthId nos itens: melhor esperar a resposta nova.
      if (cached.activities.some((a) => !a.monthId)) return false
      const copy = cloneWorkspace(cached)
      if (!copy) return false
      this.workspaceData = copy
      if (!this.companies.length) this.companies = copy.companies.map((c) => c.company)
      return true
    },

    /**
     * `GET /company` com uma ida só por vez (spec central/09: saía duas vezes em
     * toda carga, do AppShell e do seletor de empresa). Quem chama enquanto uma
     * busca está no ar recebe a mesma promessa. `maxAgeMs` reaproveita a lista
     * que chegou há pouco (seletor de empresa, Ctrl K) sem nova ida; sem ele, a
     * busca sai (criar empresa, trocar de conta: quem precisa do dado novo).
     */
    fetchCompanies(options: { maxAgeMs?: number } = {}): Promise<CompanySummary[]> {
      if (companiesInFlight) return companiesInFlight
      const maxAge = options.maxAgeMs ?? 0
      if (maxAge > 0 && companiesLoadedAt && Date.now() - companiesLoadedAt <= maxAge) {
        return Promise.resolve(this.companies)
      }
      const request = (async () => {
        try {
          const response = (await companiesServices.getCompany()) as
            | RawCompanyMembership[]
            | { data?: RawCompanyMembership[] }
          const companiesList: RawCompanyMembership[] = Array.isArray(response)
            ? response
            : response?.data ?? []

          this.companies = companiesList.map((item) => ({
            id: item.company.id,
            name: item.company.name,
            cnpj: item.company.cnpj,
            myRole: item.role,
            createdAt: item.company.createdAt,
          }))
          companiesLoadedAt = Date.now()

          this.syncActiveRole()

          return this.companies
        } catch (e) {
          this.error = errorMessage(e, 'Erro ao buscar empresas')
          throw e
        } finally {
          companiesInFlight = null
        }
      })()
      companiesInFlight = request
      return request
    },
    
    /**
     * Realinha `activeRole` com a empresa ativa a partir de `companies`.
     * Necessário sempre que a lista de empresas chega DEPOIS da empresa ativa
     * (hidratação via localStorage) — sem isso a role fica null e os gates de
     * permissão (isAdmin, canEdit) negam acesso a quem tem.
     */
    syncActiveRole() {
      if (!this.activeCompanyId) return
      const active = this.companies.find((c) => c.id === this.activeCompanyId)
      if (active?.myRole) this.activeRole = active.myRole
    },

    setActiveCompany(companyId: string) {
      this.activeCompanyId = companyId
      localStorage.setItem('activeCompany', companyId)

      // Sincronizar authStore (fonte única para todos os watchers; é lá que o
      // cache do Vue Query da empresa anterior é descartado)
      const authStore = useActiveCompanyId()
      authStore.setCompanyId(companyId)

      // Limpar cache para forçar re-fetch com a empresa correta
      this.workspaceData = null

      // Atualizar role ativa
      const company = this.companies.find(c => c.id === companyId)
      if (company) {
        this.activeRole = company.myRole
      }
    },

    switchCompany(companyId: string) {
      this.setActiveCompany(companyId)
      window.location.href = '/'
    },
    
    setFilterCompanyId(companyId: string | null) {
      this.filterCompanyId = companyId
    },
    
    setFilterMyActivities(value: boolean) {
      this.filterMyActivities = value
    },
    
    setFilterOverdue(value: boolean) {
      this.filterOverdue = value
    },
    
    clearFilters() {
      this.filterCompanyId = null
      this.filterMyActivities = false
      this.filterOverdue = false
    },
    
    // Helpers de permissão
    hasPermission(requiredRole: CompanyRole): boolean {
      const hierarchy: Record<CompanyRole, number> = {
        'ADMIN': 1,
        'WORKER': 0,
      }
      
      const role = this.activeRole
      if (!role) return false
      return hierarchy[role] >= hierarchy[requiredRole]
    },
  },
})
