import type { FinanceMemberRow, FinanceRole, FinanceTeamCompany, FinanceTeamOverview, FinanceTeamPerson } from '@/service/finance/finance-types'

/**
 * Regras puras da visão "Todas as empresas" da Equipe (spec central/14, T1.5):
 * o estado de cada célula pessoa x empresa e as trocas de papel feitas na tela
 * antes da resposta da API (`SettingsTeamAll.vue`).
 */

/** Papel da célula: `''` é "Sem acesso" (o `AppSelect` não aceita `null`). */
export type CellRole = FinanceRole | ''

export type CellState =
  /** A pessoa não é da empresa: célula vazia e desabilitada. */
  | { kind: 'absent' }
  /** Único Responsável da empresa: não sai do papel (a API também recusa). */
  | { kind: 'locked'; role: 'MANAGER' }
  | { kind: 'editable'; role: CellRole }

/** Quantos Responsáveis a empresa tem entre as pessoas da visão. */
export function managerCount(overview: FinanceTeamOverview, companyId: string): number {
  return overview.people.filter((p) => p.roles[companyId]?.financeRole === 'MANAGER').length
}

/** Estado de uma célula. O único Responsável da empresa fica travado. */
export function cellState(overview: FinanceTeamOverview, person: FinanceTeamPerson, company: FinanceTeamCompany): CellState {
  const cell = person.roles[company.companyId]
  if (!cell) return { kind: 'absent' }
  if (cell.financeRole === 'MANAGER' && managerCount(overview, company.companyId) <= 1) return { kind: 'locked', role: 'MANAGER' }
  return { kind: 'editable', role: cell.financeRole ?? '' }
}

/** Dica da célula travada. */
export const lockedHint = (companyName: string) => `Último Responsável da ${companyName}`

/** O mesmo overview com o papel de UMA pessoa em UMA empresa trocado (sem mutar o velho). */
export function withRole(
  overview: FinanceTeamOverview,
  userId: string,
  companyId: string,
  role: FinanceRole | null,
): FinanceTeamOverview {
  return {
    ...overview,
    people: overview.people.map((p) => {
      const cell = p.roles[companyId]
      if (p.userId !== userId || !cell) return p
      return { ...p, roles: { ...p.roles, [companyId]: { ...cell, financeRole: role } } }
    }),
  }
}

/** A lista de membros de uma empresa (consulta `['finance','members',id]`) com o papel trocado. */
export function withMemberRole(rows: FinanceMemberRow[], userId: string, role: FinanceRole | null): FinanceMemberRow[] {
  return rows.map((r) => (r.userId === userId ? { ...r, financeRole: role } : r))
}
