import type { Directive } from 'vue'
import type { QueryClient, FetchQueryOptions, QueryKey } from '@tanstack/vue-query'
import type { RouteLocationRaw, RouteLocationResolved, RouteRecordNormalized, Router } from 'vue-router'

/**
 * Pré-carregamento de rota (spec central/09, X4): "a próxima tela já está
 * carregada quando a pessoa clica".
 *
 * `prefetchRoute('/board')` espera 80 ms de intenção (hover ou foco que fica) e
 * então, em paralelo:
 *   1. baixa o pedaço de código da rota (o mesmo `import()` que o roteador faria);
 *   2. dispara a consulta principal da rota, registrada em `meta.prefetch` da
 *      rota (ou exportada pela própria view, ver abaixo).
 * Repetir a chamada não repete o trabalho: o código fica no cache do navegador e
 * a consulta só sai se o dado estiver velho (`staleTime`) e no máximo uma vez a
 * cada 10 s por endereço. Rede lenta só baixa código; economia de dados ou 2G
 * não baixa nada.
 *
 * Quem usa:
 * - TODO link `<a href>` interno do app já pré-carrega sozinho no hover (80 ms),
 *   no foco e no toque (`installPrefetch`, ligado no main.ts). RouterLink é `<a>`.
 * - Botão que navega por `router.push`: `v-prefetch="'/time'"` (ou um objeto de
 *   rota), ou chamar `prefetchRoute(to)` no `@pointerenter`/`@focusin`.
 * - `data-no-prefetch` num link tira ele da regra.
 *
 * Registrar a consulta principal de uma rota (uma das duas formas):
 *
 *   // a) no registro da rota (roda junto com o download do código):
 *   { path: '/x', component: () => import('./XView.vue'),
 *     meta: { prefetch: ({ route, queryClient }) => queryClient.prefetchQuery(xQuery(route.params.id)) } }
 *
 *   // b) na própria view, num <script> normal ao lado do <script setup>
 *   //    (roda quando o código da rota chegou):
 *   <script lang="ts">
 *   import type { RoutePrefetch } from '@/composables/ux/prefetch'
 *   export const prefetch: RoutePrefetch = ({ queryClient }) => queryClient.prefetchQuery(xQuery())
 *   </script>
 *
 * A consulta pré-carregada precisa ter a MESMA chave e a mesma função da que a
 * view usa: exporte uma fábrica de opções (`xQuery(...)`) do composable e use
 * nos dois lugares.
 */

export interface RoutePrefetchContext {
  route: RouteLocationResolved
  queryClient: QueryClient
}

export type RoutePrefetch = (context: RoutePrefetchContext) => unknown

declare module 'vue-router' {
  interface RouteMeta {
    /** Consulta principal da rota, disparada no pré-carregamento (X4). */
    prefetch?: RoutePrefetch
  }
}

export const PREFETCH_INTENT_MS = 80
const DATA_TTL_MS = 10_000

interface InstallOptions {
  /** Pode buscar dado agora? (padrão: sempre; o main.ts passa a sessão) */
  canFetch?: () => boolean
  /** Liga os ouvintes globais de link (padrão: true). */
  links?: boolean
}

let router: Router | null = null
let queryClient: QueryClient | null = null
let canFetch: () => boolean = () => true
const loaders = new Map<RouteRecordNormalized, () => Promise<unknown>>()
const codeLoaded = new Set<RouteRecordNormalized>()
const dataAt = new Map<string, number>()
let intentTimer: ReturnType<typeof setTimeout> | null = null
let intentKey: string | null = null

type Level = 'full' | 'code' | 'none'

function networkLevel(): Level {
  const connection = (typeof navigator !== 'undefined'
    ? (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    : undefined)
  if (!connection) return 'full'
  if (connection.saveData) return 'none'
  const type = connection.effectiveType ?? ''
  if (type === 'slow-2g' || type === '2g') return 'none'
  if (type === '3g') return 'code'
  return 'full'
}

const keyOf = (to: RouteLocationRaw) => (typeof to === 'string' ? to : JSON.stringify(to))

/**
 * Liga o pré-carregamento (uma vez, no main.ts). Guarda as funções de import
 * das rotas antes da primeira navegação: depois dela o roteador troca a função
 * pelo componente pronto e a exportação `prefetch` da view se perderia.
 */
export function installPrefetch(r: Router, client: QueryClient, options: InstallOptions = {}): void {
  router = r
  queryClient = client
  canFetch = options.canFetch ?? (() => true)
  for (const record of r.getRoutes()) {
    const component = record.components?.default
    if (typeof component === 'function') loaders.set(record, component as () => Promise<unknown>)
  }
  if (options.links !== false) installLinkListeners()
}

/** Intenção de ir para `to`: depois de 80 ms sem cancelar, pré-carrega. */
export function prefetchRoute(to: RouteLocationRaw): void {
  if (!router) return
  const key = keyOf(to)
  if (intentKey === key) return
  // Um alvo por vez: o ponteiro passando por um menu só pré-carrega onde parou.
  if (intentTimer) clearTimeout(intentTimer)
  intentKey = key
  intentTimer = setTimeout(() => {
    intentTimer = null
    intentKey = null
    void prefetchRouteNow(to)
  }, PREFETCH_INTENT_MS)
}

/** Desiste da intenção pendente (ponteiro saiu antes dos 80 ms). Sem `to`, de qualquer uma. */
export function cancelPrefetchRoute(to?: RouteLocationRaw): void {
  if (!intentTimer) return
  if (to !== undefined && keyOf(to) !== intentKey) return
  clearTimeout(intentTimer)
  intentTimer = null
  intentKey = null
}

function safely(run: () => unknown): Promise<unknown> {
  try {
    return Promise.resolve(run()).catch(() => undefined)
  } catch {
    return Promise.resolve()
  }
}

async function loadCode(record: RouteRecordNormalized, context: RoutePrefetchContext | null): Promise<void> {
  const loader = loaders.get(record)
  if (!loader) return
  let mod: unknown
  try {
    // O módulo fica no cache do navegador: a segunda vez resolve na hora, e é
    // o mesmo `import()` que o roteador fará no clique.
    mod = await loader()
  } catch {
    return
  }
  codeLoaded.add(record)
  // Consulta exportada pela própria view (forma b).
  const viewPrefetch = (mod as { prefetch?: unknown } | null)?.prefetch
  if (context && typeof viewPrefetch === 'function') await safely(() => (viewPrefetch as RoutePrefetch)(context))
}

/** Pré-carrega já (código e consulta). Resolve quando os dois terminam. */
export async function prefetchRouteNow(to: RouteLocationRaw): Promise<void> {
  if (!router) return
  const level = networkLevel()
  if (level === 'none') return
  let route: RouteLocationResolved
  try {
    route = router.resolve(to)
  } catch {
    return
  }
  if (!route.matched.length || route.name === 'not-found') return
  if (route.fullPath === router.currentRoute.value.fullPath) return
  let context: RoutePrefetchContext | null = null
  if (level === 'full' && queryClient && canFetch()) {
    const last = dataAt.get(route.fullPath) ?? 0
    if (Date.now() - last > DATA_TTL_MS) {
      dataAt.set(route.fullPath, Date.now())
      context = { route, queryClient }
    }
  }
  const work: Promise<unknown>[] = []
  for (const record of route.matched) {
    // A consulta da rota sai junto com o download do código, não depois.
    const metaPrefetch = record.meta.prefetch
    if (context && metaPrefetch) work.push(safely(() => metaPrefetch(context!)))
    work.push(loadCode(record, context))
  }
  await Promise.all(work)
}

/**
 * Baixa só o código de algumas rotas quando o navegador está ocioso (as abas
 * principais no celular, onde não existe hover). Só em rede boa.
 */
export function warmRouteCode(names: string[], { delay = 2500 } = {}): void {
  if (!router || typeof window === 'undefined') return
  const run = async () => {
    if (networkLevel() !== 'full') return
    for (const name of names) {
      const record = router!.getRoutes().find((r) => r.name === name)
      if (!record || codeLoaded.has(record)) continue
      await loadCode(record, null)
    }
  }
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number })
    .requestIdleCallback
  setTimeout(() => (idle ? idle(() => void run(), { timeout: 4000 }) : void run()), delay)
}

/**
 * `prefetchQuery` que não envenena o cache: se a busca antecipada falhar (rota
 * de outra empresa, sem permissão), a consulta sai do cache para a view montar
 * do zero, sem piscar erro.
 */
export async function prefetchQuerySafely<T>(client: QueryClient, options: FetchQueryOptions<T, Error, T, QueryKey>): Promise<void> {
  await client.prefetchQuery({ retry: false, ...options })
  const query = client.getQueryCache().find({ queryKey: options.queryKey, exact: true })
  if (query && query.state.status === 'error' && query.getObserversCount() === 0) {
    client.removeQueries({ queryKey: options.queryKey, exact: true })
  }
}

// ── Links: hover (80 ms), foco e toque ───────────────────────────────────────

let listening = false

function targetOf(el: Element | null): string | null {
  const host = el?.closest?.('a[href], [data-prefetch]') as HTMLElement | null
  if (!host || host.closest('[data-no-prefetch]')) return null
  const explicit = host.getAttribute('data-prefetch')
  if (explicit) return explicit
  const a = host as HTMLAnchorElement
  if (a.tagName !== 'A' || a.hasAttribute('download')) return null
  if (a.target && a.target !== '_self') return null
  if (a.origin !== window.location.origin) return null
  return a.pathname + a.search
}

function installLinkListeners() {
  if (listening || typeof document === 'undefined') return
  listening = true
  document.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType === 'touch') return
      const to = targetOf(event.target as Element)
      if (to) prefetchRoute(to)
    },
    { passive: true },
  )
  document.addEventListener(
    'pointerout',
    (event) => {
      const from = targetOf(event.target as Element)
      if (!from) return
      const next = event.relatedTarget as Element | null
      if (next && targetOf(next) === from) return
      cancelPrefetchRoute(from)
    },
    { passive: true },
  )
  document.addEventListener('focusin', (event) => {
    const to = targetOf(event.target as Element)
    if (to) prefetchRoute(to)
  })
  // Toque: o clique vem ~100 ms depois; começa já, sem esperar intenção.
  document.addEventListener(
    'touchstart',
    (event) => {
      const to = targetOf(event.target as Element)
      if (to) void prefetchRouteNow(to)
    },
    { passive: true, capture: true },
  )
}

/**
 * `v-prefetch`: marca um elemento que navega sem ser link.
 *   <button v-prefetch="'/time'" @click="router.push('/time')">
 *   <RouterLink v-prefetch="false" ...>   (desliga para este link)
 */
export const vPrefetch: Directive<HTMLElement, RouteLocationRaw | false | undefined> = {
  mounted(el, binding) {
    applyDirective(el, binding.value)
  },
  updated(el, binding) {
    if (binding.value !== binding.oldValue) applyDirective(el, binding.value)
  },
}

function applyDirective(el: HTMLElement, value: RouteLocationRaw | false | undefined) {
  if (value === false) {
    el.setAttribute('data-no-prefetch', '')
    el.removeAttribute('data-prefetch')
    return
  }
  el.removeAttribute('data-no-prefetch')
  if (value === undefined || value === null) return
  let path: string | null = typeof value === 'string' ? value : null
  if (!path && router) {
    try {
      path = router.resolve(value).fullPath
    } catch {
      path = null
    }
  }
  if (path) el.setAttribute('data-prefetch', path)
}
