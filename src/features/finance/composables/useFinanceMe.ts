import { useQuery } from '@tanstack/vue-query'
import { computed } from 'vue'
import type { NavFinanceAccess } from '@/config/nav-catalog'
import { hasSession } from '@/composables/useSession'
import { EMPTY_FINANCE_ME, getFinanceMe, isStatus } from '@/service/finance/finance-service'
import type { FinanceMe } from '@/service/finance/finance-types'

/**
 * O que a pessoa pode no Financeiro (`GET /finance/me`, chave `['finance', 'me']`).
 *
 * Ponto estável de import: o menu do modo Financeiro, os contadores do lançador
 * e da escolha (agente Modos, spec central/01) e as guardas das telas leem daqui.
 *
 * - API sem o módulo (404) vira `available: false` dentro do `data` (não é erro);
 * - rede fora e 5xx ficam em `isError` para a tela mostrar "Tentar de novo",
 *   e `available`/`access` valem `false` enquanto isso (o menu não mostra o que
 *   não sabe se existe).
 */
export const financeMeKey = ['finance', 'me'] as const

export interface FinanceAccess {
  /** Tem o modo Financeiro. */
  available: boolean
  /** Papel no financeiro de alguma empresa (MANAGER ou VIEWER): Horas por empresa e o orçamento da empresa. */
  ledger: boolean
  /**
   * Lê o livro único (spec central/14, T2.8): Visão geral, Lançamentos e
   * Orçamento. Papel em alguma empresa OU o financeiro da ala (quem só tem a
   * ala vê as mesmas telas já filtradas no Marketing das marcas dele).
   */
  book: boolean
  /** MANAGER em alguma empresa (notas fiscais da equipe, configurações, editar). */
  manager: boolean
  /** Vê o financeiro da ala Marketing em algum grupo. */
  marketing: boolean
  /** Abre Configurações: MANAGER em alguma, ou ADMIN que define a equipe (só a aba Equipe). */
  settings: boolean
  /** Envia nota fiscal (membro de alguma empresa). */
  myNotes: boolean
}

/** Regras do menu e das guardas a partir do `/finance/me` (função pura). */
export function financeAccessOf(me: FinanceMe | null | undefined): FinanceAccess {
  const m = me ?? EMPTY_FINANCE_ME
  const manager = m.companies.some((c) => c.role === 'MANAGER')
  return {
    available: m.available,
    ledger: m.companies.length > 0,
    book: m.companies.length > 0 || m.marketing.length > 0,
    manager,
    marketing: m.marketing.length > 0,
    settings: manager || m.bootstrap.length > 0 || m.adminTeam.length > 0,
    myNotes: m.noteCompanies.length > 0,
  }
}

/**
 * O acesso do Financeiro no formato do catálogo do menu (`NavFinanceAccess`,
 * `config/nav-catalog.ts`): o `useAppMode` monta o menu de todas as molduras
 * com ele, e a moldura de quem só tem a ala (`MarketingOnlyShell`) monta o
 * menu do Financeiro dela com o mesmo (função pura).
 */
export function navFinanceAccessOf(me: FinanceMe): NavFinanceAccess {
  return {
    available: me.available,
    hasRole: me.companies.length > 0,
    manager: me.companies.some((c) => c.role === 'MANAGER'),
    marketing: me.marketing.length > 0,
    // Abre Configurações sem papel: primeiro responsável, ou Admin que define
    // a equipe de quem já usa o Financeiro (não acende o modo só por ser Admin).
    bootstrap: me.bootstrap.length > 0 || (me.available && me.adminTeam.length > 0),
  }
}

export function useFinanceMe() {
  const query = useQuery({
    queryKey: financeMeKey,
    queryFn: getFinanceMe,
    enabled: hasSession,
    staleTime: 60_000,
    // 4xx não melhora tentando de novo; rede e 5xx tentam uma vez.
    retry: (count, error) => count < 1 && !isStatus(error, 400, 401, 403, 404),
  })
  const me = computed<FinanceMe>(() => query.data.value ?? EMPTY_FINANCE_ME)
  const access = computed(() => financeAccessOf(query.data.value))
  const available = computed(() => access.value.available)
  return { ...query, me, access, available }
}
