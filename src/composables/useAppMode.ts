import { computed, onScopeDispose, ref, watch } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { useRoute, useRouter } from 'vue-router'
import { createSharedComposable } from '@vueuse/core'
import axios from 'axios'
import {
  buildModeMenu,
  hasRealChoice,
  isDefaultInMode,
  MODE_ORDER,
  MODES,
  modesAvailable,
  openNowFor,
  ownerModeOf,
  toolById,
  type ModeId,
  type NavAccess,
  type NavFinanceAccess,
} from '@/config/nav-catalog'
import { hasSession } from '@/composables/useSession'
import { queryClient } from '@/service/query-client'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { useIsAdminAnywhere } from '@/composables/useIsAdminAnywhere'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { useMarketing } from '@/features/marketing/composables/useMarketing'
import { navFinanceAccessOf, useFinanceMe } from '@/features/finance/composables/useFinanceMe'
import { currentMonthId } from '@/core/components/shells/shared/current-month'
import {
  cleanSeen,
  defaultCachedPrefs,
  onTabModeChange,
  readPrefsCache,
  tabMode,
  tokenInfo,
  writePrefsCache,
  writeTabMode,
  type CachedModePrefs,
  type ModePrefsCache,
} from '@/features/modes/tab-mode'
import {
  getUserPreferences,
  patchUserPreferences,
  type ModesPreferences,
  type ModesPreferencesPatch,
} from '@/service/user/user-preferences'
import type { MarketingRole } from '@/service/marketing/marketing-core'

/**
 * Modo da aba, modos disponíveis, fixados e o menu do modo (spec
 * docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md, M3 a M8 e M14).
 *
 * - O modo é da ABA (`sessionStorage` `ui.mode`, em `features/modes/tab-mode.ts`,
 *   que o guard do router também usa). A rota dona e o `?modo=` são aplicados
 *   lá, no `beforeEach`.
 * - Disponível: Board e Tudo = alguma empresa (v1.1, M15); Marketing = algum
 *   grupo da ala; Financeiro = `/finance/me.available`.
 * - Preferências da conta (`/user/preferences`) com cópia local em
 *   `ui.modePrefs`: o primeiro desenho do menu não espera a rede, e sem a
 *   tabela no servidor (503) a escolha vale neste navegador.
 * - Cada troca de modo grava o `last` na conta com 2 s de espera, sem esperar
 *   a resposta (M14).
 */

// ─── Estado de módulo (da pessoa logada) ─────────────────────────────────────

const prefsUser = ref<string | null>(null)
const prefsState = ref<CachedModePrefs>(defaultCachedPrefs())
const cacheExtra = ref<Pick<ModePrefsCache, 'avail' | 'availKnown' | 'mkt' | 'fin'>>({
  avail: { marketing: false, finance: false },
  availKnown: false,
  mkt: null,
  fin: null,
})
/** Gravações em voo: enquanto houver, a leitura do servidor não passa por cima do otimista. */
let pendingWrites = 0
/**
 * O servidor respondeu 503 (tabela ainda não existe): ele devolve só os
 * padrões, então a leitura dele não pode apagar o que ficou neste navegador.
 */
let localOnly = false
/** A leitura da conta já foi aplicada ao estado (ou falhou e vale a cópia local). */
const prefsSynced = ref(false)

/** Recarrega o estado quando a pessoa da sessão muda (login, troca de conta). */
function syncUser(): string | null {
  const userId = tokenInfo()?.sub ?? null
  if (userId === prefsUser.value) return userId
  prefsUser.value = userId
  localOnly = false
  prefsSynced.value = false
  const cache = userId ? readPrefsCache(userId) : null
  prefsState.value = cache?.prefs ?? defaultCachedPrefs()
  cacheExtra.value = {
    avail: cache?.avail ?? { marketing: false, finance: false },
    availKnown: cache?.availKnown ?? false,
    mkt: cache?.mkt ?? null,
    fin: cache?.fin ?? null,
  }
  return userId
}

function persistCache() {
  const userId = prefsUser.value
  if (!userId) return
  writePrefsCache({ userId, prefs: prefsState.value, ...cacheExtra.value })
}

function applyLocal(prefs: CachedModePrefs, patch: ModesPreferencesPatch): CachedModePrefs {
  const next: CachedModePrefs = { ...prefs, pins: { ...prefs.pins } }
  if (patch.default !== undefined) next.default = patch.default
  if (patch.remember !== undefined) next.remember = patch.remember
  if (patch.last !== undefined) next.last = patch.last
  for (const mode of MODE_ORDER) {
    const list = patch.pins?.[mode]
    if (list) next.pins[mode] = [...list]
  }
  // As boas-vindas vistas só crescem (a API soma igual).
  if (patch.seen) next.seen = cleanSeen([...prefs.seen, ...patch.seen])
  if (next.remember && !next.default) next.remember = false
  return next
}

/**
 * O que veio da conta, com os padrões no que falta. As boas-vindas vistas
 * SOMAM às deste navegador: o "Entendi" dado com o servidor fora (ou antes da
 * API com o campo) não volta a mostrar a faixa quando a leitura chega.
 */
function fromServer(modes: ModesPreferences): CachedModePrefs {
  return {
    ...defaultCachedPrefs(),
    ...modes,
    seen: cleanSeen([...cleanSeen(modes.seen), ...prefsState.value.seen]),
  }
}

/** Sem a tabela no servidor (deploy antes da migration): fica só no navegador, sem erro na tela. */
function isPendingTable(error: unknown): boolean {
  return axios.isAxiosError(error) && error.response?.status === 503
}

type WriteResult = 'saved' | 'local' | 'failed'

/**
 * O cache do Vue Query acompanha o estado: quando a moldura troca (a escolha
 * é tela sem moldura) o composable monta de novo e relê a query; com o dado
 * velho lá, ele desfaria o "lembrar" que acabou de ser gravado.
 */
function syncQueryCache() {
  const userId = prefsUser.value
  if (userId) queryClient.setQueryData(preferencesKey(userId), { modes: prefsState.value })
}

/**
 * A API recusou: volta o que a pessoa escolheu nesta gravação (padrão,
 * "lembrar" e os fixados dos modos enviados) ao que era antes (spec central/09,
 * X2). O último modo e as boas-vindas vistas ficam: voltar com eles faria a
 * faixa de boas-vindas reaparecer por causa da rede.
 */
function revertLocal(current: CachedModePrefs, before: CachedModePrefs, patch: ModesPreferencesPatch): CachedModePrefs {
  const next: CachedModePrefs = { ...current, pins: { ...current.pins } }
  if (patch.default !== undefined) next.default = before.default
  if (patch.remember !== undefined) next.remember = before.remember
  for (const mode of MODE_ORDER) {
    if (patch.pins?.[mode]) next.pins[mode] = [...(before.pins[mode] ?? [])]
  }
  return next
}

/** Grava na conta (otimista na cópia local; recusa desfaz o que mudou). */
async function savePrefs(patch: ModesPreferencesPatch): Promise<WriteResult> {
  if (!syncUser()) return 'failed'
  const before = prefsState.value
  prefsState.value = applyLocal(prefsState.value, patch)
  persistCache()
  syncQueryCache()
  pendingWrites++
  try {
    const res = await patchUserPreferences(patch)
    pendingWrites--
    if (pendingWrites === 0 && res?.modes) {
      prefsState.value = fromServer(res.modes)
      persistCache()
      syncQueryCache()
    }
    return 'saved'
  } catch (error) {
    pendingWrites--
    if (!isPendingTable(error)) {
      prefsState.value = revertLocal(prefsState.value, before, patch)
      persistCache()
      syncQueryCache()
      return 'failed'
    }
    localOnly = true
    return 'local'
  }
}

// Último modo usado (M14): cada troca grava `last` depois de 2 s, sem esperar.
let lastTimer: ReturnType<typeof setTimeout> | null = null
onTabModeChange((mode) => {
  if (!syncUser()) return
  prefsState.value = { ...prefsState.value, last: mode }
  persistCache()
  if (lastTimer) clearTimeout(lastTimer)
  lastTimer = setTimeout(() => {
    lastTimer = null
    if (prefsUser.value !== tokenInfo()?.sub) return
    void savePrefs({ last: mode })
  }, 2000)
})

// ─── Composable compartilhado ────────────────────────────────────────────────

export const preferencesKey = (userId: string | null) => ['user', 'preferences', userId ?? '-'] as const

function useAppModeImpl() {
  const route = useRoute()
  const router = useRouter()
  const workspace = useWorkspaceStore()
  const adminAnywhere = useIsAdminAnywhere()
  const marketing = useMarketing()
  const finance = useFinanceMe()
  // Menu: os trimestres do ano em vista; o mês corrente sai de todos os anos.
  const { quarters, allQuarters, currentYear, years: taskYears } = useNavQuarters()

  // A pessoa da sessão: relida quando a sessão muda e a cada navegação (o
  // login grava o token e navega; outra conta no mesmo navegador troca tudo).
  const userId = ref<string | null>(syncUser())
  const refreshUser = () => {
    userId.value = syncUser()
  }
  watch(hasSession, refreshUser)
  onScopeDispose(router.afterEach(refreshUser))

  const prefsQuery = useQuery({
    queryKey: computed(() => preferencesKey(userId.value)),
    queryFn: getUserPreferences,
    enabled: computed(() => hasSession.value && !!userId.value),
    staleTime: 5 * 60_000,
    retry: (count, error) => count < 1 && !(axios.isAxiosError(error) && (error.response?.status ?? 0) < 500),
  })
  watch(
    [() => prefsQuery.data.value, () => prefsQuery.isError.value],
    ([data, failed]) => {
      if (prefsUser.value !== userId.value) return
      if (data?.modes && pendingWrites === 0 && !localOnly) {
        prefsState.value = fromServer(data.modes)
        // `last` local mais novo que o do servidor (gravação na espera de 2 s) fica.
        if (lastTimer && tabMode.value) prefsState.value.last = tabMode.value
        persistCache()
      }
      // Só depois de o estado estar aplicado: quem decide pelo "lembrar" (a
      // escolha) não pode ler o valor de antes da resposta.
      if (data?.modes || failed) prefsSynced.value = true
    },
    { immediate: true },
  )

  // ── Disponibilidade e acesso ────────────────────────────────────────────
  const hasCompany = computed(() => workspace.companies.length > 0 || (tokenInfo()?.companies.length ?? 0) > 0)

  const marketingKnown = computed(() => marketing.me.isSuccess.value)
  const financeKnown = computed(() => finance.isSuccess.value || finance.isError.value)

  const liveMkt = computed<{ role: MarketingRole } | null>(() =>
    marketing.hasAccess.value && marketing.role.value ? { role: marketing.role.value } : null,
  )
  // A mesma regra da moldura de quem só tem a ala (`navFinanceAccessOf`).
  const liveFin = computed<NavFinanceAccess | null>(() => (finance.isSuccess.value ? navFinanceAccessOf(finance.me.value) : null))

  // Resultado vivo vence a cópia; enquanto carrega, vale a cópia (menu sem piscar).
  const mktAccess = computed(() => (marketingKnown.value ? liveMkt.value : cacheExtra.value.mkt))
  const finAccess = computed(() => (financeKnown.value ? liveFin.value : cacheExtra.value.fin))

  watch(
    [marketingKnown, financeKnown, liveMkt, liveFin],
    () => {
      if (!userId.value) return
      // Só grava o que já respondeu: a cópia de uma resposta que ainda não
      // chegou faria a próxima aba achar que a pessoa só tem o Board.
      if (!marketingKnown.value && !finance.isSuccess.value) return
      const extra = { ...cacheExtra.value }
      if (marketingKnown.value) {
        extra.mkt = liveMkt.value
        extra.avail = { ...extra.avail, marketing: !!liveMkt.value }
      }
      if (finance.isSuccess.value) {
        extra.fin = liveFin.value
        extra.avail = { ...extra.avail, finance: !!liveFin.value?.available }
      }
      if (marketingKnown.value && finance.isSuccess.value) extra.availKnown = true
      cacheExtra.value = extra
      persistCache()
    },
    { immediate: true },
  )

  const access = computed<NavAccess>(() => ({
    activeRole: workspace.activeRole === 'ADMIN' || workspace.activeRole === 'WORKER' ? workspace.activeRole : null,
    hasCompany: hasCompany.value,
    adminAnywhere: adminAnywhere.value,
    marketing: mktAccess.value
      ? { role: mktAccess.value.role, group: marketingKnown.value ? marketing.group.value : null }
      : null,
    finance: finAccess.value,
  }))

  /**
   * Modos que a pessoa tem (M5 revisto na v1.1, M15), na ordem da escolha:
   * quem tem empresa tem Board e Tudo (o menu completo); Marketing e
   * Financeiro por acesso. Sem empresa (freelancer da ala): só Marketing e,
   * com o dinheiro da ala, Financeiro.
   */
  const availableModes = computed<ModeId[]>(() =>
    modesAvailable({ company: hasCompany.value, marketing: !!mktAccess.value, finance: !!finAccess.value?.available }),
  )

  /** Escolha de verdade (2 ou mais modos além do Tudo): a escolha na entrada e o "Escolher modo…" (M15). */
  const realChoice = computed(() => hasRealChoice(availableModes.value))

  /** Tudo o que decide os modos já chegou do servidor (ou falhou e vale o que se sabia). */
  const availabilityKnown = computed(() => marketingKnown.value && financeKnown.value)

  function isAvailable(mode: ModeId): boolean {
    return availableModes.value.includes(mode)
  }

  /**
   * Modo do MENU: o da aba quando a pessoa tem; senão o "Sempre entrar em",
   * senão o Board (o padrão), senão o primeiro que ela tem. Rota dona vence
   * (o guard já gravou, mas o menu não pode esperar o próximo tique).
   */
  const mode = computed<ModeId>(() => {
    const owner = ownerModeOf(route.path)
    if (owner && isAvailable(owner)) return owner
    const tab = tabMode.value
    if (tab && isAvailable(tab)) return tab
    const prefs = prefsState.value
    if (prefs.remember && prefs.default && isAvailable(prefs.default)) return prefs.default
    if (isAvailable('board')) return 'board'
    return availableModes.value[0] ?? 'board'
  })

  const modeDef = computed(() => MODES[mode.value])

  /** Mais de um modo: o seletor aparece (com empresa, sempre: Board e Tudo). */
  const canSwitch = computed(() => availableModes.value.length >= 2)

  // ── Menu do modo ────────────────────────────────────────────────────────
  // O mês do ANO corrente (spec tarefas-com-ano, D7): com dois anos no cache,
  // "Janeiro" existe duas vezes e quem decide é o ano.
  const tasksTo = computed(() => {
    const ofCurrentYear = allQuarters.value.filter((q) => q.year === currentYear.value)
    const id =
      currentMonthId(allQuarters.value) ??
      ofCurrentYear[0]?.months[0]?.id ??
      allQuarters.value[0]?.months[0]?.id ??
      null
    return id ? `/tasks/${id}` : null
  })

  function pinsOf(m: ModeId): string[] {
    return prefsState.value.pins[m] ?? []
  }

  /** O que a árvore de Tarefas precisa: os trimestres do ano em vista, o destino e os anos. */
  const tasksOptions = computed(() => ({
    quarters: quarters.value,
    tasksTo: tasksTo.value,
    currentYear: currentYear.value,
    taskYears: taskYears.value,
  }))

  const menu = computed(() =>
    buildModeMenu(mode.value, access.value, { pins: pinsOf(mode.value), ...tasksOptions.value }),
  )

  /** Menu do modo Tudo (Canvas e Modo XP leem este, sem mudança visual, M11). */
  const allMenu = computed(() => buildModeMenu('all', access.value, { pins: [], ...tasksOptions.value }))

  /**
   * A tela aberta quando ela não está no menu do modo (spec central/15, D1):
   * o menu ganha "Aberto agora" no topo, com o "Fixar neste modo". Só lê; o
   * modo da aba não muda.
   */
  const openNow = computed(() => openNowFor(route.path, mode.value, access.value, pinsOf(mode.value)))

  // ── Fixados (M8) ────────────────────────────────────────────────────────
  const pins = computed(() => pinsOf(mode.value))

  function isPinned(id: string, m: ModeId = mode.value): boolean {
    return pinsOf(m).includes(id)
  }

  /** Já está no menu do modo sem precisar fixar (item padrão do modo). */
  function isInModeByDefault(id: string, m: ModeId = mode.value): boolean {
    return isDefaultInMode(id, m, access.value)
  }

  async function setPinned(id: string, on: boolean, m: ModeId = mode.value): Promise<WriteResult> {
    if (!toolById(id)) return 'failed'
    const current = pinsOf(m)
    if (on === current.includes(id)) return 'saved'
    const next = on ? [...current, id] : current.filter((x) => x !== id)
    return savePrefs({ pins: { [m]: next } })
  }

  /** "Desfazer" de um desfixar: a lista do modo volta exatamente como era (mesma ordem). */
  function restorePins(m: ModeId, list: readonly string[]): Promise<WriteResult> {
    return savePrefs({ pins: { [m]: [...list] } })
  }

  // ── Boas-vindas (v1.1, M17) ─────────────────────────────────────────────
  /** As boas-vindas do modo já foram vistas (nesta conta). */
  function hasSeen(m: ModeId): boolean {
    return prefsState.value.seen.includes(m)
  }

  /** "Entendi": some na hora (otimista) e não volta em nenhum aparelho. */
  async function markSeen(m: ModeId): Promise<WriteResult> {
    if (hasSeen(m)) return 'saved'
    return savePrefs({ seen: [m] })
  }

  // ── Troca de modo ───────────────────────────────────────────────────────
  /**
   * Troca o modo desta aba. Marketing e Financeiro vão para a casa deles
   * (a rota dona puxaria o modo de volta); Board e Tudo ficam na tela
   * aberta, a não ser que ela seja de outro modo.
   */
  function switchMode(next: ModeId) {
    writeTabMode(next)
    const owner = ownerModeOf(route.path)
    const home = MODES[next].home
    if (next === 'marketing' || next === 'finance') {
      if (owner !== next) void router.push(home)
    } else if (owner) {
      void router.push(home)
    }
  }

  /** Endereço que abre o modo numa aba nova (`?modo=` some da barra depois de lido). */
  function newTabHref(m: ModeId): string {
    return `${MODES[m].home}?modo=${m}`
  }

  /** A marca do topo leva à casa do modo da aba (no Marketing, o Painel da ala). */
  const brand = computed(() => {
    const m = mode.value
    if (m === 'marketing') return { to: MODES.marketing.home, label: 'Ir para o Painel do Marketing' }
    if (m === 'finance') return { to: MODES.finance.home, label: 'Ir para a Visão geral do Financeiro' }
    return { to: '/', label: 'Ir para o Dashboard' }
  })

  return {
    mode,
    modeDef,
    tabMode,
    availableModes,
    availabilityKnown,
    isAvailable,
    canSwitch,
    realChoice,
    hasSeen,
    markSeen,
    access,
    hasCompany,
    prefs: prefsState,
    prefsLoaded: computed(() => prefsSynced.value),
    menu,
    allMenu,
    openNow,
    tasksTo,
    pins,
    isPinned,
    isInModeByDefault,
    setPinned,
    restorePins,
    switchMode,
    newTabHref,
    brand,
    savePrefs,
  }
}

export const useAppMode = createSharedComposable(useAppModeImpl)
export type AppMode = ReturnType<typeof useAppModeImpl>
