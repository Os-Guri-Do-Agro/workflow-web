/**
 * Erro honesto ao carregar uma tela (spec
 * docs/specs/2026/q4/q4-3/central/15-acabamento-geral.md, D7).
 *
 * Antes a tela de Tarefas dizia "A conexão com o servidor falhou" para QUALQUER
 * falha, inclusive para o link de um mês que não existe (404): a pessoa ia
 * conferir a internet à toa. Aqui o erro vira um de quatro casos, cada um com
 * texto e ação próprios:
 *
 * - `offline`: sem resposta do servidor (rede caiu, tempo esgotado, navegador
 *   sem internet). Ação: tentar de novo.
 * - `not-found`: 404 (ou 410). Não existe ou foi apagado; tentar de novo não
 *   adianta. Ação: ir para outro lugar (quem chama diz para onde).
 * - `forbidden`: 401 ou 403. Sem acesso; tentar de novo também não adianta.
 * - `server`: 5xx e o resto (inclusive erro de código na tela). Ação: tentar
 *   de novo.
 *
 * Função PURA, sem import de axios (lê o formato do erro do axios pelo
 * próprio objeto): testada em `scripts/harness/load-error.test.mjs`. Texto
 * sem travessão (X9: diz o que aconteceu e o que fazer).
 */

export type LoadErrorKind = 'offline' | 'not-found' | 'forbidden' | 'server'

/** O que o botão da tela faz: tentar de novo ou ir para outro lugar. */
export type LoadErrorAction = 'retry' | 'leave'

export interface LoadErrorInfo {
  kind: LoadErrorKind
  title: string
  description: string
  action: LoadErrorAction
  actionLabel: string
  /** Status HTTP, quando houve resposta. */
  status: number | null
}

/** Textos de um caso, para a tela dizer o que é dela ("Esse mês não existe..."). */
export type LoadErrorCopy = Partial<Pick<LoadErrorInfo, 'title' | 'description' | 'actionLabel'>>

export type LoadErrorTexts = Partial<Record<LoadErrorKind, LoadErrorCopy>>

const DEFAULTS: Record<LoadErrorKind, Omit<LoadErrorInfo, 'kind' | 'status'>> = {
  offline: {
    title: 'Sem conexão',
    description: 'Não deu para falar com o servidor. Confira a internet e tente de novo.',
    action: 'retry',
    actionLabel: 'Tentar de novo',
  },
  'not-found': {
    title: 'Isso não existe ou foi apagado',
    description: 'O link pode estar errado, ou alguém apagou o que ele abria.',
    action: 'leave',
    actionLabel: 'Ir para o início',
  },
  forbidden: {
    title: 'Sem acesso',
    description: 'Sua conta não tem acesso a isso nesta empresa. Peça a quem administra a empresa.',
    action: 'leave',
    actionLabel: 'Ir para o início',
  },
  server: {
    title: 'O servidor não respondeu direito',
    description: 'Deu um erro do nosso lado. Tente de novo em instantes.',
    action: 'retry',
    actionLabel: 'Tentar de novo',
  },
}

interface HttpErrorLike {
  isAxiosError?: boolean
  code?: string
  response?: { status?: number } | null
  request?: unknown
}

const NETWORK_CODES = new Set(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ERR_CANCELED'])

/** Status HTTP do erro (axios ou parecido), ou `null` quando não houve resposta. */
export function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null
  const status = (error as HttpErrorLike).response?.status
  return typeof status === 'number' ? status : null
}

/** Qual dos quatro casos é este erro. */
export function loadErrorKind(error: unknown, online: boolean | null = currentOnline()): LoadErrorKind {
  const status = errorStatus(error)
  if (status === 404 || status === 410) return 'not-found'
  if (status === 401 || status === 403) return 'forbidden'
  if (status !== null) return 'server'
  // Sem resposta: falha de rede ou tempo esgotado (o axios marca com `code`).
  const like = (error && typeof error === 'object' ? error : {}) as HttpErrorLike
  if (like.isAxiosError || (like.code && NETWORK_CODES.has(like.code))) return 'offline'
  if (online === false) return 'offline'
  // `fetch` sem rede lança TypeError ("Failed to fetch").
  if (error instanceof TypeError && /fetch|network/i.test(error.message)) return 'offline'
  return 'server'
}

function currentOnline(): boolean | null {
  return typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : null
}

/**
 * O erro em linguagem de gente, com o texto da tela por cima do padrão.
 *
 *   const info = describeLoadError(error, { 'not-found': { title: 'Esse mês não existe ou o link está errado' } })
 */
export function describeLoadError(error: unknown, texts: LoadErrorTexts = {}, online?: boolean | null): LoadErrorInfo {
  const kind = loadErrorKind(error, online === undefined ? currentOnline() : online)
  return { kind, status: errorStatus(error), ...DEFAULTS[kind], ...texts[kind] }
}
