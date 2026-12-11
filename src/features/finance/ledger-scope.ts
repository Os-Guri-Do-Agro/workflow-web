import type { FinanceMe, FinanceRole } from '@/service/finance/finance-types'

/**
 * Empresas das telas do livro único (spec central/14, U10 e T2.8): Visão geral,
 * Lançamentos (e Recorrentes) e Orçamento (Mês e Ano).
 *
 * São as empresas em que a pessoa tem papel no financeiro MAIS as marcas que ela
 * vê na ala Marketing (`/finance/me`, `marketing[].brands`). Na marca em que ela
 * só tem a ala, a API devolve só os lançamentos de marketing daquela marca: a
 * mesma tela serve aos dois públicos, sem um segundo financeiro.
 *
 * Funções PURAS (testadas em `scripts/harness/financeiro-lancamentos.test.mjs`);
 * a tela e o pré-carregamento da rota (`finance-prefetch.ts`) leem daqui, então
 * a lista de empresas (e a chave da consulta) sai igual nos dois.
 */

export interface LedgerGroup {
  groupId: string
  name: string
  /** Editor da ala em diante: lança e edita lançamento de marketing desta marca. */
  canEdit: boolean
}

export interface LedgerCompany {
  companyId: string
  name: string
  /** Papel no financeiro da empresa (`null`: só a ala). */
  role: FinanceRole | null
  /** Grupos da ala em que a empresa é marca que a pessoa vê. */
  groups: LedgerGroup[]
}

/**
 * Empresas com papel primeiro (na ordem do `/finance/me`), depois as marcas só
 * da ala, por nome. Uma empresa aparece uma vez só, com todos os grupos dela.
 */
export function ledgerCompanies(me: Pick<FinanceMe, 'companies' | 'marketing'> | null | undefined): LedgerCompany[] {
  if (!me) return []
  const out: LedgerCompany[] = me.companies.map((c) => ({ companyId: c.companyId, name: c.name, role: c.role, groups: [] }))
  const byId = new Map(out.map((c) => [c.companyId, c]))
  const brandOnly: LedgerCompany[] = []
  for (const g of me.marketing) {
    for (const b of g.brands ?? []) {
      let row = byId.get(b.companyId)
      if (!row) {
        row = { companyId: b.companyId, name: b.name, role: null, groups: [] }
        byId.set(b.companyId, row)
        brandOnly.push(row)
      }
      if (!row.groups.some((x) => x.groupId === g.groupId)) {
        row.groups.push({ groupId: g.groupId, name: g.name, canEdit: g.canEdit })
      }
    }
  }
  brandOnly.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return [...out, ...brandOnly]
}

/** A pessoa lança nesta empresa: Responsável dela ou Editor da ala numa marca dela. */
export function canCreateIn(c: LedgerCompany): boolean {
  return c.role === 'MANAGER' || c.groups.some((g) => g.canEdit)
}

/** Lançamento NOVO nesta empresa é sempre de marketing: quem lança só tem a ala (U8). */
export function forcedMarketing(c: LedgerCompany | null | undefined): boolean {
  return !!c && c.role !== 'MANAGER' && c.groups.some((g) => g.canEdit)
}

/** Nenhuma empresa da escolha tem papel da pessoa: a tela é só o Marketing das marcas. */
export function onlyMarketing(list: readonly LedgerCompany[], ids: readonly string[]): boolean {
  const chosen = list.filter((c) => ids.includes(c.companyId))
  return chosen.length > 0 && chosen.every((c) => c.role === null)
}

/** Empresas cuja lixeira a pessoa abre (Responsável, ou Editor da ala na marca). */
export function trashCompanyIds(list: readonly LedgerCompany[], ids: readonly string[]): string[] {
  return list.filter((c) => ids.includes(c.companyId) && canCreateIn(c)).map((c) => c.companyId)
}
