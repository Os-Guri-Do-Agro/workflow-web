import { ref } from 'vue'
import { jwtDecode } from 'jwt-decode'
import {
  hasRealChoice,
  isModeId,
  lastOrDefaultMode,
  MODE_IDS,
  MODES,
  modesAvailable,
  ownerModeOf,
  type ModeId,
  type NavFinanceAccess,
} from '@/config/nav-catalog'
import type { MarketingRole } from '@/service/marketing/marketing-core'
import { onSessionReset } from '@/service/session-hooks'
import { safeSessionStorage, safeStorage } from '@/utils/safe-storage'

/**
 * Estado do modo que precisa existir FORA de componente (o guard do router lê
 * e escreve aqui antes de qualquer tela montar). Spec central/01, M3 e M4.
 *
 * - O modo é da ABA (`sessionStorage`, `ui.mode`), épico D2: duas abas, dois
 *   modos.
 * - A cópia local das preferências da conta (`localStorage`, `ui.modePrefs`)
 *   deixa o guard decidir sem esperar a rede e o primeiro desenho do menu não
 *   piscar. Ela é por pessoa: outra conta no mesmo navegador não herda.
 */

const TAB_KEY = 'ui.mode'
export const PREFS_CACHE_KEY = 'ui.modePrefs'

export interface CachedModePrefs {
  default: ModeId | null
  remember: boolean
  last: ModeId | null
  pins: Record<ModeId, string[]>
  /** Modos em que as boas-vindas já foram vistas (v1.1, M17). */
  seen: ModeId[]
}

export interface ModePrefsCache {
  userId: string
  prefs: CachedModePrefs
  /** Último resultado conhecido de disponibilidade (o Board vem do token). */
  avail: { marketing: boolean; finance: boolean }
  /**
   * A ala E o financeiro já responderam alguma vez. Sem isto a cópia não diz
   * "só tem o Board" (uma aba aberta antes da resposta não pode pular a escolha).
   */
  availKnown: boolean
  /** Papel no grupo ativo da ala da última vez (o menu da ala desenha sem esperar o `/marketing/me`). */
  mkt: { role: MarketingRole } | null
  /** Acesso ao financeiro da última vez (idem, sem esperar o `/finance/me`). */
  fin: NavFinanceAccess | null
}

export function defaultCachedPrefs(): CachedModePrefs {
  return {
    default: null,
    remember: false,
    last: null,
    pins: { board: ['drive'], marketing: [], finance: [], all: [] },
    seen: [],
  }
}

/** Modos conhecidos, sem repetir, na ordem dos modos (lista do navegador ou da API). */
export function cleanSeen(raw: unknown): ModeId[] {
  if (!Array.isArray(raw)) return []
  return MODE_IDS.filter((m) => raw.includes(m))
}

// ─── Sessão (token) ──────────────────────────────────────────────────────────

interface TokenInfo {
  sub: string
  name: string
  companies: { companyId: string; role: string }[]
}

export function tokenInfo(): TokenInfo | null {
  const token = safeStorage.getItem('token')
  if (!token) return null
  try {
    const decoded = jwtDecode<Partial<TokenInfo> & { exp?: number }>(token)
    if (!decoded.sub || !decoded.exp || decoded.exp * 1000 <= Date.now()) return null
    return { sub: decoded.sub, name: decoded.name ?? '', companies: decoded.companies ?? [] }
  } catch {
    return null
  }
}

// ─── Modo da aba ─────────────────────────────────────────────────────────────

function readStoredTabMode(): ModeId | null {
  const raw = safeSessionStorage.getItem(TAB_KEY)
  return isModeId(raw) ? raw : null
}

/** Modo desta aba (`null` = a aba ainda não escolheu). Reativo para o menu. */
export const tabMode = ref<ModeId | null>(readStoredTabMode())

export function readTabMode(): ModeId | null {
  return tabMode.value
}

/** Quem troca o modo (o `useAppMode` grava o `last` na conta com debounce). */
const listeners = new Set<(mode: ModeId) => void>()

export function onTabModeChange(fn: (mode: ModeId) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function writeTabMode(mode: ModeId): void {
  safeSessionStorage.setItem(TAB_KEY, mode)
  if (tabMode.value === mode) return
  tabMode.value = mode
  for (const fn of listeners) fn(mode)
}

/**
 * Sair da conta zera o modo da aba: quem entra depois (outra pessoa, ou a
 * mesma com outro acesso) passa pela escolha de novo. A cópia local das
 * preferências é por pessoa e fica.
 */
onSessionReset(() => {
  try {
    window.sessionStorage.removeItem(TAB_KEY)
  } catch {
    // Sem storage: vale o estado em memória.
  }
  tabMode.value = null
})

// ─── Cópia local das preferências ────────────────────────────────────────────

function isCache(value: unknown): value is ModePrefsCache {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Partial<ModePrefsCache>
  return typeof v.userId === 'string' && typeof v.prefs === 'object' && v.prefs !== null
}

const MARKETING_ROLES: readonly MarketingRole[] = ['OWNER', 'ADMIN', 'EDITOR', 'VIEWER']

function parseMkt(raw: unknown): ModePrefsCache['mkt'] {
  const role = (raw as { role?: unknown } | null)?.role
  return MARKETING_ROLES.includes(role as MarketingRole) ? { role: role as MarketingRole } : null
}

function parseFin(raw: unknown): NavFinanceAccess | null {
  if (typeof raw !== 'object' || raw === null) return null
  const f = raw as Record<string, unknown>
  return {
    available: f.available === true,
    hasRole: f.hasRole === true,
    manager: f.manager === true,
    marketing: f.marketing === true,
    bootstrap: f.bootstrap === true,
  }
}

/** Cópia local DESTA pessoa (a de outra conta é ignorada). */
export function readPrefsCache(userId = tokenInfo()?.sub): ModePrefsCache | null {
  if (!userId) return null
  try {
    const parsed: unknown = JSON.parse(safeStorage.getItem(PREFS_CACHE_KEY) ?? 'null')
    if (!isCache(parsed) || parsed.userId !== userId) return null
    const base = defaultCachedPrefs()
    const p = parsed.prefs
    return {
      userId,
      prefs: {
        default: isModeId(p.default) ? p.default : null,
        remember: p.remember === true,
        last: isModeId(p.last) ? p.last : null,
        pins: { ...base.pins, ...(typeof p.pins === 'object' && p.pins ? p.pins : {}) },
        seen: cleanSeen(p.seen),
      },
      avail: {
        marketing: parsed.avail?.marketing === true,
        finance: parsed.avail?.finance === true,
      },
      availKnown: parsed.availKnown === true,
      mkt: parseMkt(parsed.mkt),
      fin: parseFin(parsed.fin),
    }
  } catch {
    return null
  }
}

export function writePrefsCache(cache: ModePrefsCache): void {
  safeStorage.setItem(PREFS_CACHE_KEY, JSON.stringify(cache))
}

/** Modos que a pessoa tinha da última vez (Board e Tudo pelo token; ala e financeiro pela cópia). */
function cachedModes(cache: ModePrefsCache | null, hasCompany: boolean): ModeId[] {
  return modesAvailable({ company: hasCompany, marketing: !!cache?.avail.marketing, finance: !!cache?.avail.finance })
}

/** O modo está disponível segundo o que se sabia da última vez (Board e Tudo pelo token). */
export function cachedAvailable(mode: ModeId, cache: ModePrefsCache | null, hasCompany: boolean): boolean {
  return cachedModes(cache, hasCompany).includes(mode)
}

/**
 * A cópia local SABE que a pessoa não tem escolha de verdade (só Board e
 * Tudo): a ala e o financeiro já responderam alguma vez, e nenhum dos dois.
 */
function noRealChoiceCached(cache: ModePrefsCache | null, hasCompany: boolean): cache is ModePrefsCache {
  return !!cache && hasCompany && cache.availKnown && !hasRealChoice(cachedModes(cache, hasCompany))
}

/** Aba nova de quem só tem Board e Tudo: o último que usou, Board como padrão (v1.1, M15). */
function lastModeOf(cache: ModePrefsCache, hasCompany: boolean): ModeId {
  return lastOrDefaultMode(cachedModes(cache, hasCompany), cache.prefs.last)
}

/**
 * Modo de uma aba que chega SEM modo numa tela que não é dona de modo (link
 * colado, aviso, favorito): o "Sempre entrar em" da pessoa; quem só tem Board
 * e Tudo, o último que usou (v1.1, M15); senão o Board (o padrão, épico:
 * Board não tem rota dona).
 */
export function fallbackTabMode(cache: ModePrefsCache | null, hasCompany: boolean): ModeId {
  const prefs = cache?.prefs
  if (prefs?.remember && prefs.default && cachedAvailable(prefs.default, cache, hasCompany)) return prefs.default
  if (noRealChoiceCached(cache, hasCompany)) return lastModeOf(cache, hasCompany)
  // Sem empresa não há Board nem Tudo: quem chega aqui é da ala (freelancer).
  return hasCompany ? 'board' : 'marketing'
}

// ─── Decisão do guard ────────────────────────────────────────────────────────

export interface GuardTarget {
  path: string
  query: Record<string, unknown>
  hash: string
}

export type ModeGuardDecision =
  | { kind: 'pass' }
  /** Vai para a escolha (`/modos`). */
  | { kind: 'choose' }
  /** "Sempre entrar em": a aba já ganhou o modo; segue para a casa dele. */
  | { kind: 'home'; to: string }

/**
 * A aba nova que cai EXATAMENTE em `/` (sem query nem âncora: link com estado
 * é link profundo) sem modo, com sessão e sem "lembrar" na cópia local vai
 * para a escolha (M4). Com "lembrar", ganha o modo padrão e segue para a casa
 * dele. Grava o modo antes de devolver `home`, então nunca há laço: a
 * próxima passada em `/` já tem modo.
 */
export function decideHome(target: GuardTarget): ModeGuardDecision {
  if (target.path !== '/' || target.hash || Object.keys(target.query).length > 0) return { kind: 'pass' }
  if (readTabMode()) return { kind: 'pass' }
  const session = tokenInfo()
  if (!session) return { kind: 'pass' }
  const cache = readPrefsCache(session.sub)
  const prefs = cache?.prefs
  const hasCompany = session.companies.length > 0
  // Sem empresa a escolha não se aplica: quem decide é o AppShell (moldura só
  // da ala, que leva a /marketing, ou "crie sua empresa"). Nunca Board nem Tudo.
  if (!hasCompany) {
    writeTabMode('marketing')
    return { kind: 'pass' }
  }
  if (prefs?.remember && prefs.default && cachedAvailable(prefs.default, cache, hasCompany)) {
    writeTabMode(prefs.default)
    const home = MODES[prefs.default].home
    return home === '/' ? { kind: 'pass' } : { kind: 'home', to: home }
  }
  // Da última vez a pessoa só tinha Board e Tudo (sem escolha de verdade):
  // entra direto no último que usou, sem nem passar pela tela da escolha (o
  // seletor mostra o Marketing ou o Financeiro sozinho se ela ganhou um deles).
  if (noRealChoiceCached(cache, hasCompany)) {
    writeTabMode(lastModeOf(cache, hasCompany))
    return { kind: 'pass' }
  }
  return { kind: 'choose' }
}

/**
 * Antes de qualquer navegação resolver (o AppShell decide a moldura pelo
 * endereço da barra): a aba nova em `/` vai virar a escolha? Sem efeito
 * colateral (não grava modo), para a moldura logada não piscar por baixo.
 */
export function willChooseMode(path: string, search: string, hash: string): boolean {
  if (path !== '/' || hash || (search && search !== '?')) return false
  if (readTabMode()) return false
  const session = tokenInfo()
  if (!session) return false
  const cache = readPrefsCache(session.sub)
  const prefs = cache?.prefs
  const hasCompany = session.companies.length > 0
  if (!hasCompany) return false
  const remembered = !!prefs?.remember && !!prefs.default && cachedAvailable(prefs.default, cache, hasCompany)
  if (remembered) return false
  return !noRealChoiceCached(cache, hasCompany)
}

/**
 * Passo do `beforeEach` para o modo da aba (M3): `?modo=` (some da barra
 * depois de lido; inválido é ignorado), rota dona e o padrão da aba sem
 * modo. Devolve a query sem o `modo` quando ele estava lá (o guard redireciona
 * com `replace`).
 */
export function applyRouteMode(target: GuardTarget): { strippedQuery: Record<string, unknown> | null } {
  let strippedQuery: Record<string, unknown> | null = null
  if ('modo' in target.query) {
    const raw = target.query.modo
    if (isModeId(raw)) writeTabMode(raw)
    strippedQuery = { ...target.query }
    delete strippedQuery.modo
  }
  const owner = ownerModeOf(target.path)
  if (owner) writeTabMode(owner)
  return { strippedQuery }
}

/** A aba sem modo que segue para uma tela qualquer ganha o padrão (não fica sem modo). */
export function ensureTabMode(): void {
  if (readTabMode()) return
  const session = tokenInfo()
  if (!session) return
  writeTabMode(fallbackTabMode(readPrefsCache(session.sub), session.companies.length > 0))
}
