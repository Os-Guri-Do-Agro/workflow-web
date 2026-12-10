import axios from 'axios'
import { jwtDecode } from 'jwt-decode'
import { safeStorage } from '@/utils/safe-storage'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { useActiveCompanyId } from '@/stores/authStores'

/**
 * Empresa ativa (`activeCompany` no navegador) que NÃO é mais da pessoa
 * (spec central/01 v1.1, M19).
 *
 * O interceptor do axios manda essa empresa no `x-company-id` de toda chamada,
 * e o `CompanyRoleGuard` da API confere a participação no banco: empresa que
 * não é da pessoa vira 403, inclusive no `GET /company` (a lista das empresas
 * DELA, que nem depende da empresa ativa). Com a lista falhando, o AppShell
 * não confirmava "zero empresas" e montava a moldura completa para quem só
 * tem a ala. Acontecia com a empresa que sobrou de outra conta no mesmo
 * navegador (sem logout, ou com o token trocado direto) ou da empresa da qual
 * a pessoa saiu.
 *
 * Quem diz o que é da pessoa:
 * - o token recém-emitido (login): o que não está nele é de outra conta;
 * - o token em uso SEM empresa nenhuma: nada a ativar (quem entrou numa
 *   empresa depois do login ainda não a tem no token, então token COM
 *   empresas não decide sozinho);
 * - a lista do `GET /company` (o banco), que é a palavra final.
 */

const KEY = 'activeCompany'

function companyIdsOf(token: string | null): string[] | null {
  if (!token) return null
  try {
    const decoded = jwtDecode<{ companies?: { companyId?: unknown }[] }>(token)
    return (decoded.companies ?? [])
      .map((c) => c.companyId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  } catch {
    return null
  }
}

export function readActiveCompany(): string | null {
  return safeStorage.getItem(KEY)
}

/** Esquece a empresa ativa no navegador e nos stores (as chamadas seguintes saem sem `x-company-id`). */
export function forgetActiveCompany(): void {
  safeStorage.removeItem(KEY)
  try {
    const workspace = useWorkspaceStore()
    workspace.activeCompanyId = null
    workspace.activeRole = null
  } catch {
    // Pinia ainda não instalada (boot): o storage já foi limpo.
  }
  try {
    useActiveCompanyId().companyId = null
  } catch {
    // Idem.
  }
}

/**
 * Login: o token acabou de sair do banco. A empresa ativa que não está nele é
 * de outra conta (ou de quem saiu dela) e é esquecida ANTES da primeira tela.
 */
export function reconcileActiveCompanyAfterLogin(token: string): void {
  const active = readActiveCompany()
  if (!active) return
  const ids = companyIdsOf(token)
  if (ids && !ids.includes(active)) forgetActiveCompany()
}

/**
 * Sessão em curso: token SEM empresa nenhuma e empresa ativa no navegador =
 * sobra de outra conta. Devolve se esqueceu.
 */
export function reconcileActiveCompanyWithToken(token: string | null = safeStorage.getItem('token')): boolean {
  const active = readActiveCompany()
  if (!active) return false
  const ids = companyIdsOf(token)
  if (ids && ids.length === 0) {
    forgetActiveCompany()
    return true
  }
  return false
}

/**
 * A lista das empresas da conta chegou: a ativa que não está nela é
 * esquecida e, havendo empresa, a primeira vira a ativa (o mesmo que o
 * seletor de empresa faz quando não há nenhuma escolhida).
 */
export function reconcileActiveCompanyWithList(ids: readonly string[]): void {
  const active = readActiveCompany()
  if (active && ids.includes(active)) return
  if (active) forgetActiveCompany()
  const first = ids[0]
  if (!first) return
  try {
    useWorkspaceStore().setActiveCompany(first)
  } catch {
    safeStorage.setItem(KEY, first)
  }
}

function isForbidden(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 403
}

/**
 * Chamada que lista as empresas DA PESSOA: 403 só pode vir do `x-company-id`
 * de uma empresa que não é dela. Esquece a empresa e tenta de novo, uma vez.
 */
export async function withStaleCompanyRetry<T>(request: () => Promise<T>): Promise<T> {
  try {
    return await request()
  } catch (error) {
    if (!isForbidden(error) || !readActiveCompany()) throw error
    forgetActiveCompany()
    return request()
  }
}
