/**
 * Atualização do app (spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md,
 * Parte A): as regras PURAS, sem DOM, testadas em
 * `scripts/harness/app-update.test.mjs`. Quem liga isso no navegador é
 * `composables/useAppUpdate.ts`.
 *
 * O problema: aba aberta antes de um deploy fica no código antigo para sempre,
 * e os pedaços lazy antigos (`/assets/*-hash.js`) dão 404 depois do deploy (o
 * `vercel.json` faz isso de propósito). Abrir uma tela ainda não visitada
 * quebrava.
 *
 * - O build grava `version.json` com o id dele e embute o mesmo id no código
 *   (`__NEVO_BUILD__`). Em `vite dev` o id é `dev` e nada confere.
 * - Conferir: só com a aba visível, no máximo 1 vez por minuto (voltar à aba,
 *   foco) e sozinho a cada 10 min.
 * - Versão nova só conta com id remoto de verdade (texto não vazio) e diferente
 *   do local. Erro, 404 ou JSON ruim não mudam nada.
 * - Com versão nova, a próxima TROCA DE TELA vira carregamento completo.
 * - Pedaço que sumiu (`vite:preloadError`) durante uma troca de tela recarrega
 *   no destino, no máximo 1 vez a cada 30 s (instante em `sessionStorage`).
 */

/** Id do build em `vite dev`: nunca confere nada. */
export const DEV_BUILD_ID = 'dev'

/** Menor intervalo entre duas conferências por voltar à aba ou pelo foco. */
export const CHECK_MIN_GAP_MS = 60_000

/** Conferência periódica, com a aba visível. */
export const CHECK_EVERY_MS = 10 * 60_000

/**
 * Pedaço de código que sumiu fora de uma troca de tela (passar o mouse num
 * link): é sinal forte de deploy, então confere antes do minuto, mas não em
 * rajada.
 */
export const CHUNK_CHECK_MIN_GAP_MS = 10_000

/** Trava do recarregamento por pedaço que sumiu (sem laço). */
export const RELOAD_LOCK_MS = 30_000

/** Chave do `sessionStorage` com o instante do último recarregamento por pedaço que sumiu. */
export const RELOADED_AT_KEY = 'nevo.reloadedAt'

/**
 * Até quanto tempo depois de uma troca de tela terminar um pedaço que sumiu
 * ainda conta como "da tela que acabou de abrir" (componente lazy dentro dela).
 */
export const NAV_SETTLE_MS = 3_000

/**
 * O que levou a conferir:
 * - `visible`: a aba voltou a ficar visível;
 * - `focus`: a janela ganhou o foco;
 * - `tick`: o relógio periódico;
 * - `chunk`: um pedaço de código sumiu fora de uma troca de tela.
 */
export type CheckReason = 'visible' | 'focus' | 'tick' | 'chunk'

export interface CheckState {
  now: number
  /** Quando saiu a última conferência (ou quando a aba abriu); `null` se nunca. */
  lastCheckAt: number | null
  /** A aba está visível (`document.visibilityState === 'visible'`). */
  visible: boolean
  /** Id deste build (`__NEVO_BUILD__`). */
  localId: string
  /** Já tem uma conferência no ar. */
  inFlight?: boolean
  /** Versão nova já detectada: não precisa conferir mais. */
  updateReady?: boolean
}

/** Build que confere: id de verdade e fora do `vite dev`. */
export function isCheckableBuild(localId: unknown): boolean {
  return typeof localId === 'string' && localId.trim() !== '' && localId !== DEV_BUILD_ID
}

/** Deve conferir o `version.json` agora? */
export function shouldCheck(reason: CheckReason, state: CheckState): boolean {
  if (!isCheckableBuild(state.localId)) return false
  if (state.updateReady || state.inFlight) return false
  if (!state.visible) return false
  if (state.lastCheckAt === null) return true
  const elapsed = state.now - state.lastCheckAt
  // Relógio que voltou para trás não prende a conferência.
  if (elapsed < 0) return true
  if (reason === 'tick') return elapsed >= CHECK_EVERY_MS
  if (reason === 'chunk') return elapsed >= CHUNK_CHECK_MIN_GAP_MS
  return elapsed >= CHECK_MIN_GAP_MS
}

/** O id que o `version.json` trouxe, ou `null` se a resposta não serve. */
export function remoteBuildId(body: unknown): string | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null
  const id = (body as { id?: unknown }).id
  if (typeof id !== 'string') return null
  const trimmed = id.trim()
  return trimmed ? trimmed : null
}

/**
 * Saiu versão nova? Só quando este build confere (não é `dev`) e o id remoto
 * existe, não é vazio e é diferente do local.
 */
export function isNewVersion(localId: string, body: unknown): boolean {
  if (!isCheckableBuild(localId)) return false
  const remote = remoteBuildId(body)
  return remote !== null && remote !== localId
}

/**
 * A navegação precisa de código que a tela atual não tem? (algum registro de
 * rota do destino não está na origem). Trocar só a query, o hash ou um
 * parâmetro da mesma tela (nota nova que ganha id, filtro na URL, outro mês da
 * mesma tarefa) não precisa, e por isso nunca vira recarregamento.
 */
export function needsNewCode<T>(fromMatched: readonly T[], toMatched: readonly T[]): boolean {
  return toMatched.some((record) => !fromMatched.includes(record))
}

export interface HardNavigationState<T> {
  updateReady: boolean
  fromMatched: readonly T[]
  toMatched: readonly T[]
}

/**
 * Com versão nova pronta, esta navegação vira carregamento completo do
 * destino? Só se é troca de tela e não é a primeira navegação da página (essa
 * acabou de carregar o código novo).
 */
export function shouldHardNavigate<T>(state: HardNavigationState<T>): boolean {
  if (!state.updateReady) return false
  if (state.fromMatched.length === 0) return false
  return needsNewCode(state.fromMatched, state.toMatched)
}

/** O instante gravado em `nevo.reloadedAt`, ou `null` se não há ou não serve. */
export function parseReloadedAt(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  const value = Number(raw)
  return Number.isFinite(value) && value > 0 ? value : null
}

export interface PreloadReloadState {
  now: number
  /** Último recarregamento por pedaço que sumiu (`nevo.reloadedAt`). */
  lastReloadAt: number | null
  /** `navigator.onLine`. Sem rede o pedaço falha por outro motivo: recarregar daria a página de erro do navegador. */
  online?: boolean
  /**
   * O `sessionStorage` é o de verdade. Com o armazenamento bloqueado o
   * `utils/storage-shim.ts` põe um em memória, que some no recarregamento: a
   * trava de 30 s não sobreviveria e poderia virar laço.
   */
  canRemember?: boolean
}

/**
 * Pedaço que sumiu (`vite:preloadError`): pode recarregar? Só se o último
 * recarregamento por esse motivo foi há 30 s ou mais (relógio que voltou para
 * trás não prende), com rede e com onde guardar a trava.
 */
export function shouldReloadOnPreloadError(state: PreloadReloadState): boolean {
  if (state.canRemember === false) return false
  if (state.online === false) return false
  if (state.lastReloadAt === null) return true
  const elapsed = state.now - state.lastReloadAt
  return elapsed < 0 || elapsed >= RELOAD_LOCK_MS
}

export interface PreloadTargetState {
  now: number
  /** Destino (`fullPath`) da troca de tela em curso, se houver. */
  pendingPath: string | null
  /** A última troca de tela que terminou: onde e quando. */
  lastNavigation: { path: string; at: number } | null
}

/**
 * Para onde recarregar quando um pedaço some: o destino da troca de tela em
 * curso ou o da que acabou de terminar (até 3 s, componente lazy da própria
 * tela). `null` quando ninguém está trocando de tela (o pré-carregamento no
 * hover de um link, por exemplo): aí NÃO recarrega, porque a pessoa está
 * parada na tela.
 */
export function preloadReloadTarget(state: PreloadTargetState): string | null {
  if (state.pendingPath) return state.pendingPath
  const last = state.lastNavigation
  if (!last) return null
  const elapsed = state.now - last.at
  return elapsed >= 0 && elapsed <= NAV_SETTLE_MS ? last.path : null
}
