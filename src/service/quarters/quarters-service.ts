import api from '../api'

/**
 * Contrato do trimestre com ano (spec docs/specs/2026/q4/q4-3/tarefas-com-ano.md,
 * "Contrato"). A tela lê pelo `useTaskQuarters`, que normaliza a resposta
 * (`normalizeYearQuarters`) e aguenta a API de antes do ano.
 */
export interface QuarterMonthDto {
  id: string
  name: string
  number: number
  year: number
}

export interface QuarterDto {
  id: string
  label: 'Q1' | 'Q2' | 'Q3' | 'Q4'
  year: number
  months: QuarterMonthDto[]
}

export interface QuarterYearsDto {
  years: number[]
  current: number
}

class quarterService {
  private async handleRequest<T>(request: Promise<{ data: T }>, errorMessage: string): Promise<T> {
    try {
      const { data } = await request
      return data
    } catch (error: any) {
      console.error(`${errorMessage}: ${error.message}`, error)
      throw error
    }
  }

  /**
   * Trimestres de UM ano (`?year=`). Sem ano, a API vale o corrente de São
   * Paulo; a tela sempre manda o ano, para a chave e o pedido serem o mesmo.
   */
  getCompanyQuarters(companyId: string, year?: number): Promise<QuarterDto[]> {
    const token = localStorage.getItem('token')
    return this.handleRequest(
      api.get(`/company/${companyId}/quarters`, {
        params: year ? { year } : undefined,
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
      'Erro ao buscar trimestres',
    )
  }

  /** Anos que a empresa tem (mais o corrente e o seguinte), e o corrente. */
  getQuarterYears(companyId: string): Promise<QuarterYearsDto> {
    const token = localStorage.getItem('token')
    return this.handleRequest(
      api.get(`/company/${companyId}/quarters/years`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
      'Erro ao buscar os anos das tarefas',
    )
  }

  getCompanyBoards(monthId: string): Promise<any> {
    const token = localStorage.getItem('token')
    return this.handleRequest(
      api.get(`/month/${monthId}/board`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
      'Erro ao buscar atividades',
    )
  }

  patchActivityStatus(id: string, status: string): Promise<any> {
    const token = localStorage.getItem('token')
    const companyId = localStorage.getItem('activeCompany')
    return this.handleRequest(
      api.patch(
        `/activity/${id}/status`,
        { status },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'x-company-id': companyId,
          },
        },
      ),
      'Erro ao atualizar atividade',
    )
  }

  getCompanyRoadMap(companyId: string): Promise<any> {
    const token = localStorage.getItem('token')
    return this.handleRequest(
      api.get(`/company/${companyId}/roadmap`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
      'Erro ao buscar roadmap',
    )
  }

  postReport(id: string, data: any): Promise<any> {
    const token = localStorage.getItem('token')
    return this.handleRequest(
      api.post(`/quarter/${id}/report`, data, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
      'Erro ao gerar relatório',
    )
  }

  postImproveReport(id: string, data: any): Promise<any> {
    const token = localStorage.getItem('token')
    return this.handleRequest(
      api.post(`/quarter/${id}/report/improve`, data, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
      'Erro ao sugerir relatório',
    )
  }

  getReport(id: string): Promise<any> {
    const token = localStorage.getItem('token')
    return this.handleRequest(
      api.get(`/quarter/${id}/report`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }),
      'Erro ao buscar relatório',
    )
  }
}

export default new quarterService()
