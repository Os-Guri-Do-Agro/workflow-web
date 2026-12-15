import type { Router } from 'vue-router'
import { toast as sonner } from 'vue-sonner'
import {
  RELOADED_AT_KEY,
  isCheckableBuild,
  isNewVersion,
  needsNewCode,
  parseReloadedAt,
  preloadReloadTarget,
  shouldCheck,
  shouldHardNavigate,
  shouldReloadOnPreloadError,
  type CheckReason,
} from '@/lib/app-update'

/**
 * Atualização do app (spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md,
 * Parte A, A1 a A5). As regras são puras e testadas em `lib/app-update.ts`;
 * aqui só o que mexe no navegador:
 *
 * 1. Confere `/version.json` (sem cache) ao voltar à aba, no foco e a cada
 *    10 min com a aba visível; no máximo 1 vez por minuto. Erro fica em silêncio.
 * 2. Id diferente: a próxima TROCA DE TELA vira carregamento completo do
 *    destino (`router.beforeEach` registrado por último) e aparece UMA vez o
 *    aviso "Saiu uma versão nova do Nevo." com "Atualizar agora". Nunca
 *    recarrega sozinho com a pessoa parada na tela.
 * 3. `vite:preloadError` (pedaço antigo que sumiu no deploy) durante uma troca
 *    de tela: recarrega no destino, no máximo 1 vez a cada 30 s.
 *
 * Em `vite dev` (`__NEVO_BUILD__ === 'dev'`) nada disso liga, nem a ida à rede.
 */

/** Id deste build (`vite.config.ts`). Fora do Vite vale `dev`, e nada liga. */
const BUILD_ID: string = typeof __NEVO_BUILD__ === 'string' ? __NEVO_BUILD__ : 'dev'

const VERSION_URL = `${import.meta.env.BASE_URL}version.json`

/** O relógio só consulta a regra; a ida à rede sai a cada 10 min (`CHECK_EVERY_MS`). */
const TICK_MS = 60_000

/** Conferência que não responde não prende as próximas. */
const CHECK_TIMEOUT_MS = 10_000

/** Quanto o aviso fica na tela (pausa com o ponteiro em cima; tem o X). */
const ANNOUNCE_MS = 15_000

let started = false
let router: Router | null = null
let lastCheckAt: number | null = null
let inFlight = false
let updateReady = false
let hardNavigationInstalled = false
let announced = false
/** Destino (`fullPath`) da troca de tela em curso. */
let pendingPath: string | null = null
/** A última troca de tela que terminou. */
let lastNavigation: { path: string; at: number } | null = null

export function startAppUpdates(r: Router): void {
  if (started || typeof window === 'undefined' || !isCheckableBuild(BUILD_ID)) return
  started = true
  router = r
  // A página acabou de baixar o código deste build: a primeira conferência
  // espera o minuto (ou os 10 min do relógio).
  lastCheckAt = Date.now()

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void maybeCheck('visible')
  })
  window.addEventListener('focus', () => void maybeCheck('focus'))
  // Aba que volta do cache de voltar/avançar do navegador: o código pode ser de dias atrás.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void maybeCheck('visible')
  })
  window.setInterval(() => void maybeCheck('tick'), TICK_MS)

  trackNavigation(r)
  window.addEventListener('vite:preloadError', onPreloadError)
}

// ── Conferir o version.json ──────────────────────────────────────────────────

async function maybeCheck(reason: CheckReason): Promise<void> {
  const now = Date.now()
  const visible = document.visibilityState === 'visible'
  if (!shouldCheck(reason, { now, lastCheckAt, visible, localId: BUILD_ID, inFlight, updateReady })) return
  inFlight = true
  lastCheckAt = now
  const controller = typeof AbortController === 'undefined' ? null : new AbortController()
  const timer = controller ? window.setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS) : 0
  try {
    const response = await fetch(`${VERSION_URL}?t=${now}`, {
      cache: 'no-store',
      headers: { accept: 'application/json' },
      signal: controller?.signal,
    })
    if (!response.ok) return
    // Sem o arquivo, o catch-all do SPA devolve o index.html: o JSON falha e cai no catch.
    const body: unknown = await response.json()
    if (isNewVersion(BUILD_ID, body)) markUpdateReady()
  } catch {
    // Sem rede, tempo esgotado ou resposta que não é JSON: fica como está.
  } finally {
    if (timer) window.clearTimeout(timer)
    inFlight = false
  }
}

function markUpdateReady(): void {
  if (updateReady) return
  updateReady = true
  installHardNavigation()
  announce()
}

function announce(): void {
  if (announced) return
  announced = true
  sonner('Saiu uma versão nova do Nevo.', {
    id: 'app-update',
    description: 'Ela entra na próxima tela que você abrir.',
    duration: ANNOUNCE_MS,
    testId: 'app-update-toast',
    action: {
      label: 'Atualizar agora',
      onClick: () => window.location.reload(),
    },
  })
}

// ── Próxima troca de tela: carregamento completo ─────────────────────────────

/**
 * Registrado só quando a versão nova aparece, e por isso depois das guardas de
 * `router/index.ts` (sessão, papel, modo da aba): o destino aqui já é o final.
 * As guardas de saída das telas (`onBeforeRouteLeave`: relatório não salvo,
 * nota que grava antes de sair) rodam antes de qualquer `beforeEach`, então
 * nada se perde sem perguntar.
 *
 * Só troca de tela (registro de rota novo). Query, hash ou parâmetro da mesma
 * tela seguem normais: nota nova que ganha id no autosave, filtro na URL e o
 * `onBeforeRouteUpdate` do relatório não podem virar recarregamento.
 */
function installHardNavigation(): void {
  if (hardNavigationInstalled || !router) return
  hardNavigationInstalled = true
  router.beforeEach((to, from) => {
    if (!shouldHardNavigate({ updateReady, fromMatched: from.matched, toMatched: to.matched })) return
    if (loadFully(to.fullPath) === 'reload') {
      // Voltar/avançar do navegador: o endereço já é o destino. Com `false` o
      // roteador desfaria o passo no histórico (`history.go`) e brigaria com o
      // recarregamento; a navegação fica pendente até a página sair.
      return new Promise<false>(() => {})
    }
    return false
  })
}

/** Carregamento completo de `fullPath`: recarrega se o endereço já é ele, senão vai até ele. */
function loadFully(fullPath: string): 'reload' | 'assign' {
  const href = hrefOf(fullPath)
  if (isAlreadyAt(fullPath, href)) {
    window.location.reload()
    return 'reload'
  }
  window.location.assign(href)
  return 'assign'
}

function hrefOf(fullPath: string): string {
  try {
    return router ? router.resolve(fullPath).href : fullPath
  } catch {
    return fullPath
  }
}

/** O endereço da aba já é o destino? (voltar/avançar, ou a tela que acabou de abrir) */
function isAlreadyAt(fullPath: string, href: string): boolean {
  // O roteador guarda o caminho de cada entrada em `history.state.current`.
  const state = window.history.state as { current?: unknown } | null
  if (state?.current === fullPath) return true
  const { pathname, search, hash } = window.location
  return pathname + search + hash === href
}

// ── Pedaço que sumiu no deploy (vite:preloadError) ───────────────────────────

/** Anota a troca de tela em curso e a última que terminou, para saber o destino. */
function trackNavigation(r: Router): void {
  r.beforeEach((to, from) => {
    pendingPath = needsNewCode(from.matched, to.matched) ? to.fullPath : null
  })
  r.afterEach((to, _from, failure) => {
    if (pendingPath !== to.fullPath) return
    pendingPath = null
    if (!failure) lastNavigation = { path: to.fullPath, at: Date.now() }
  })
  r.onError((_error, to) => {
    if (to && pendingPath === to.fullPath) pendingPath = null
  })
}

function onPreloadError(event: VitePreloadErrorEvent): void {
  const now = Date.now()
  const target = preloadReloadTarget({ now, pendingPath, lastNavigation })
  if (target !== null && lockReload(now)) {
    event.preventDefault()
    loadFully(target)
    return
  }
  // Ninguém trocando de tela (pré-carregamento no hover, componente lazy aberto
  // depois) ou recarregou há menos de 30 s: não recarrega e o erro segue. O
  // pedaço sumido é sinal de deploy: confere, e se for, avisa e a próxima troca
  // de tela já vem com o código novo.
  void maybeCheck('chunk')
}

/** Pode recarregar agora? Se pode, grava o instante em `nevo.reloadedAt` (a trava de 30 s). */
function lockReload(now: number): boolean {
  const store = sessionStore()
  const allowed = shouldReloadOnPreloadError({
    now,
    lastReloadAt: store ? readReloadedAt(store) : null,
    online: navigator.onLine !== false,
    canRemember: store !== null,
  })
  return allowed && store !== null && writeReloadedAt(store, now)
}

/**
 * O `sessionStorage` de verdade, ou `null`. O substituto em memória do
 * `utils/storage-shim.ts` (armazenamento bloqueado) não é `Storage` e some no
 * recarregamento: com ele a trava de 30 s não valeria, então não recarrega.
 */
function sessionStore(): Storage | null {
  try {
    const store = window.sessionStorage
    return typeof Storage !== 'undefined' && store instanceof Storage ? store : null
  } catch {
    return null
  }
}

function readReloadedAt(store: Storage): number | null {
  try {
    return parseReloadedAt(store.getItem(RELOADED_AT_KEY))
  } catch {
    return null
  }
}

function writeReloadedAt(store: Storage, now: number): boolean {
  try {
    store.setItem(RELOADED_AT_KEY, String(now))
    return true
  } catch {
    return false
  }
}
