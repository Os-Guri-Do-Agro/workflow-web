<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CommandShell from './CommandShell.vue'
import FocusShell from './FocusShell.vue'
import CanvasShell from './CanvasShell.vue'
import MobileShell from './MobileShell.vue'
import { useCompactViewport } from '@/composables/useCompactViewport'
/**
 * Assíncrono porque o painel renderiza markdown da IA, e o markdown puxa o
 * `highlight.js` (314 KB). Sendo import estático aqui, o destaque de sintaxe
 * entrava no chunk de ENTRADA e era baixado por quem só abriu a tela de login.
 * O painel só monta quando alguém abre o assistente, então nada se perde.
 */
const AssistantPanel = defineAsyncComponent(
  () => import('@/components/assistant/AssistantPanel.vue'),
)
import AssistantLauncher from '@/components/assistant/AssistantLauncher.vue'
import XpTaskbar from './shared/XpTaskbar.vue'
import XpWindowChrome from './shared/XpWindowChrome.vue'
import XpDesktop from './shared/XpDesktop.vue'
import CompanyCreateOverlay from '@/features/companies/components/CompanyCreateOverlay.vue'
import NoCompanyState from '@/features/companies/components/NoCompanyState.vue'
import MarketingOnlyShell from './MarketingOnlyShell.vue'
import { useMarketingMe } from '@/features/marketing/composables/useMarketing'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { useUiPreferences } from '@/composables/useUiPreferences'
import { useXpSounds } from '@/composables/useXpSounds'
import { useAssistant } from '@/composables/useAssistant'
import { useOnboarding } from '@/composables/useOnboarding'
import { useToast } from '@/composables/useToast'
import { useTimerDocumentTitle } from '@/composables/useTimerDocumentTitle'
import { useFaviconBadge } from '@/composables/useFaviconBadge'
import { useTimerIdleGuard } from '@/composables/useTimerIdleGuard'
import { useServerCutAlert } from '@/composables/useServerCutAlert'
import { usePushSubscription } from '@/composables/usePushSubscription'
import { notificationPermission } from '@/composables/useSystemNotification'
import { useTimerHeartbeat } from '@/composables/useTimerHeartbeat'
import { CANVAS_ENABLED } from '@/config/feature-flags'
import { hasSession } from '@/composables/useSession'
import { willChooseMode } from '@/features/modes/tab-mode'
import ModeHotkeys from '@/features/modes/ModeHotkeys'
import ModeFrameSkeleton from '@/features/modes/ModeFrameSkeleton.vue'
import {
  reconcileActiveCompanyWithList,
  reconcileActiveCompanyWithToken,
  withStaleCompanyRetry,
} from '@/features/auth/active-company'

/**
 * Comemoração da sequência ("Dia garantido!", marcos). Assíncrona para o
 * overlay (confete, Nevo pulando, CSS da festa) não pesar no chunk de ENTRADA:
 * ele só aparece uma vez por dia. O chunk é pedido assim que a área logada
 * monta, então o observador já está de pé muito antes da primeira festa; o gsap
 * do confete continua vindo por import dinâmico lá dentro.
 *
 * Ele mesmo liga o observador da sequência (`useStreakCelebration`), por isso é
 * montado só dentro de `.app-shell-root`: nas rotas bare (login, links
 * públicos) nenhuma chamada a /streak sai.
 */
const StreakCelebration = defineAsyncComponent(
  () => import('@/components/nevo/StreakCelebration.vue'),
)

/**
 * Recados e diálogos da moldura logada (spec central/09, X10): todos começam
 * fechados e só aparecem por estado (guia de boas-vindas, ociosidade,
 * cronômetro largado). Fora do pacote de ENTRADA, cada um vira um pedaço que
 * desce logo depois da moldura montar, em paralelo com o código da rota; o
 * diálogo do cronômetro largado faz a verificação dele assim que chega, como
 * antes. Quem só abriu o login não baixa nenhum deles.
 */
const WelcomeGuide = defineAsyncComponent(() => import('@/components/onboarding/WelcomeGuide.vue'))
const IdlePermissionPrompt = defineAsyncComponent(
  () => import('@/components/onboarding/IdlePermissionPrompt.vue'),
)
const IdleAlert = defineAsyncComponent(() => import('@/components/onboarding/IdleAlert.vue'))
const IdleProtectionDialog = defineAsyncComponent(
  () => import('@/components/onboarding/IdleProtectionDialog.vue'),
)
const AbandonedTimerDialog = defineAsyncComponent(
  () => import('@/components/onboarding/AbandonedTimerDialog.vue'),
)

const route = useRoute()
const router = useRouter()
const { shell, xp } = useUiPreferences()
const { playStartup, playClick } = useXpSounds()

// Som de inicialização ao LIGAR o modo XP (só na transição off→on por gesto do
// usuário — sem `immediate`, então nunca toca no boot/refresh com XP já ligado).
watch(xp, (on, was) => {
  if (on && !was) playStartup()
})

// Clique do mouse a cada clique NA TELA enquanto o XP está ligado — como no
// Windows clássico. Listener global em capture; ligado/desligado conforme o modo.
function onGlobalPointerDown(e: PointerEvent) {
  // Só botão principal; ignora scrollbar/arrasto secundário.
  if (e.button !== 0) return
  playClick()
}
watch(
  xp,
  (on) => {
    window.removeEventListener('pointerdown', onGlobalPointerDown, true)
    if (on) window.addEventListener('pointerdown', onGlobalPointerDown, true)
  },
  { immediate: true },
)
onUnmounted(() => window.removeEventListener('pointerdown', onGlobalPointerDown, true))

const assistant = useAssistant()
const onboarding = useOnboarding()
const { info } = useToast()

// Contador do timer no título da aba (persiste ao trocar de rota/shell — por isso
// mora aqui, no ponto sempre presente, e não no TimerWidget que é por-shell).
useTimerDocumentTitle()
// Badge vermelho de "gravando" no favicon enquanto o timer roda (mesmo ponto
// sempre-presente, mesmo singleton de estado).
useFaviconBadge()
// Aviso de ociosidade: sente a atividade, avisa aos 15 min e corta o tempo
// ocioso se ninguém responder. Mora aqui porque precisa valer com qualquer
// shell e em qualquer rota, não só onde o widget do timer está montado.
useTimerIdleGuard()
// Corte decidido pelo servidor (timer esquecido, teto de 24h): sem isto a
// entrada sumia da tela em silêncio.
useServerCutAlert()
// Web Push: o único canal que alcança quem fechou a aba, que é justamente o
// cenário do corte por esquecimento. Reassinar é barato e idempotente, então
// vale a cada boot com permissão concedida — é o que renova uma assinatura
// expirada e zera falhas de uma que voltou a viver.
const { ensureSubscribed } = usePushSubscription()
watch(
  [notificationPermission, hasSession],
  ([permissao, logado]) => {
    // Sem sessão (login, redefinir senha) a assinatura levava 401.
    if (permissao === 'granted' && logado) void ensureSubscribed()
  },
  { immediate: true },
)
// Sinal de vida da entrada aberta: é o que permite reconstruir o que houve
// quando este cliente some (reboot, sleep, navegador morto) e impede que um
// aparelho encerre tempo que outro ainda está usando.
useTimerHeartbeat()

// Redirects do guard chegam com ?reason=... — traduz em toast e limpa a query
// (router.replace) para o aviso não repetir em refresh/navegação.
const REASON_MESSAGES: Record<string, string> = {
  'no-access': 'Você não tem acesso a essa página nesta empresa',
  // Gate cross-empresa (Acessos Públicos): falar "nesta empresa" contradiria a
  // regra, que é ser ADMIN em qualquer uma.
  'admin-only': 'Essa página é para quem administra alguma empresa',
  'canvas-off': 'Este recurso está desativado no momento',
}

watch(
  () => route.query.reason,
  (reason) => {
    const message = typeof reason === 'string' ? REASON_MESSAGES[reason] : undefined
    if (!message) return
    info(message)
    const rest = { ...route.query }
    delete rest.reason
    void router.replace({ query: rest })
  },
  { immediate: true },
)

// Atalho global do Assistente (Ctrl/Cmd + I), estilo extensão do Claude.
// Ignora quando o foco está em input/textarea/contentEditable (ex.: editor TipTap,
// onde Cmd+I = itálico).
function isTyping(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false
  const tag = el.tagName.toLowerCase()
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable
}
function onAssistantHotkey(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'i') {
    if (isTyping(e.target)) return
    e.preventDefault()
    assistant.toggle()
  }
}
onMounted(() => window.addEventListener('keydown', onAssistantHotkey, true))
onUnmounted(() => window.removeEventListener('keydown', onAssistantHotkey, true))

const BARE_ROUTES = new Set([
  'login',
  'reset-password',
  'download',
  'public-file',
  'bug-report',
  'report-status',
  'public-board',
  'public-roadmap',
  'public-note',
  'public-booking',
  'public-booking-event',
  'public-booking-manage',
  // Escolha do modo (spec central/01, M4): tela cheia, sem moldura. Pede sessão
  // (não é pública): o guard manda quem não tem para o login.
  'modes',
])

/**
 * Antes da 1ª navegação resolver, o `route` ainda é o START_LOCATION (sem
 * nome): o `bare` dava falso e a moldura logada montava por um instante no
 * /login e no /redefinir-senha. Era nesse instante que sino, sequência,
 * cronômetro largado e paleta disparavam as chamadas autenticadas que levavam
 * 401 (spec v2-celular-roadmap-notas, N1). Até o router ficar pronto, quem
 * decide é o endereço da barra; e sem sessão nunca há moldura logada, porque o
 * guard vai mandar para o login de qualquer jeito.
 */
const routerReady = ref(false)
void router.isReady().then(() => {
  routerReady.value = true
})

/**
 * Aba nova em `/` que o guard vai mandar para a escolha de modo: a moldura
 * logada não monta por baixo (nem as chamadas dela saem) por um instante, e
 * no lugar dela fica o esqueleto da moldura (spec central/01 v1.1, M16), o
 * mesmo que a escolha mostra enquanto decide: nada de tela em branco.
 */
const choosingBeforeReady = computed(
  () =>
    !routerReady.value &&
    hasSession.value &&
    willChooseMode(window.location.pathname, window.location.search, window.location.hash),
)

const bare = computed(() => {
  if (routerReady.value) return BARE_ROUTES.has(route.name as string)
  if (!hasSession.value) return true
  if (choosingBeforeReady.value) return true
  const initial = router.resolve(window.location.pathname + window.location.search)
  return BARE_ROUTES.has(initial.name as string)
})

// Tela pequena ganha a moldura de celular em qualquer variante: a variante é
// preferência de desktop e nenhuma das três cabe abaixo de 900px.
//
// A troca é decidida na carga e a cada navegação, NUNCA no meio de uma página:
// a página mora dentro do shell, e trocar de shell desmonta e remonta a página
// inteira. Girar um iPad (768 em retrato, 1024 em paisagem) ou encaixar a janela
// em meia tela perderia edição inline e formulário aberto (revisão cruzada de
// 2026-11-05). Até a próxima navegação, a moldura atual continua funcional.
const liveCompact = useCompactViewport()
const compact = ref(liveCompact.value)
router.afterEach(() => {
  compact.value = liveCompact.value
})

const ActiveShell = computed(() => {
  if (compact.value) return MobileShell
  if (shell.value === 'focus') return FocusShell
  // Canvas escondido (feature flag off): quem tinha ui.shell='canvas' no
  // localStorage cai no CommandShell em vez de uma tela quebrada.
  if (shell.value === 'canvas' && CANVAS_ENABLED) return CanvasShell
  return CommandShell
})

// ── Gate de empresa ─────────────────────────────────────────────────────────
// Usuário logado sem NENHUMA empresa fica preso (nada funciona sem empresa). Ao
// entrar numa rota logada a gente carrega as empresas dele; se a lista vier
// vazia (fetch OK), mostra o estado "crie sua empresa" no lugar do shell.
const workspace = useWorkspaceStore()
const companiesLoadOk = ref(false)

async function ensureCompaniesLoaded() {
  if (!localStorage.getItem('token')) return
  // Empresa ativa que não é da pessoa (sobra de outra conta no navegador, ou
  // de quem saiu da empresa) ia no `x-company-id` e o `GET /company` levava
  // 403: sem a lista, a moldura completa montava para quem só tem a ala
  // (spec central/01 v1.1, M19). Token sem empresa já decide aqui; o resto,
  // o 403 da própria lista e a lista que chega.
  reconcileActiveCompanyWithToken()
  try {
    await withStaleCompanyRetry(() => workspace.fetchCompanies())
    reconcileActiveCompanyWithList(workspace.companies.map((c) => c.id))
    companiesLoadOk.value = true
  } catch {
    // Falha de rede não deve bloquear com o estado sem-empresa (falso positivo).
    companiesLoadOk.value = false
  }
}

watch(
  bare,
  (isBare) => {
    if (!isBare) {
      companiesLoadOk.value = false
      void ensureCompaniesLoaded()
    }
  },
  { immediate: true },
)

// Só bloqueia quando o fetch confirmou zero empresas (nunca durante o load).
const hasNoCompany = computed(
  () => !bare.value && companiesLoadOk.value && workspace.companies.length === 0,
)

// Ala Marketing (spec ala-marketing/00-fundacao.md): conta SEM empresa mas com
// papel num grupo (freelancer, diretoria) entra só na ala, com moldura própria.
// Enquanto o /marketing/me carrega, não desenha nem o "crie sua empresa" (seria
// um piscar errado para o freelancer).
const marketingMe = useMarketingMe()
const marketingPending = computed(() => hasNoCompany.value && marketingMe.isLoading.value)
const marketingOnly = computed(
  () =>
    hasNoCompany.value &&
    !!marketingMe.data.value?.available &&
    (marketingMe.data.value?.groups.length ?? 0) > 0,
)
// `/financeiro`: o financeiro da ala saiu da ala para o módulo Financeiro (spec
// central/02) e as telas dele não pedem empresa. `/notas-fiscais` não entra:
// nota fiscal é sempre para uma empresa da qual a pessoa é membro.
const MARKETING_ONLY_PATHS = ['/marketing', '/settings', '/financeiro']
// `route.matched` vazio = ainda é o START_LOCATION (path '/'), antes da 1ª
// navegação resolver. Redirecionar nesse instante jogava fora o link profundo
// (/marketing/cards/<id> aberto por aviso ou colado) de quem só tem a ala.
watch(
  [marketingOnly, () => route.path, () => route.matched.length],
  ([only, path, matched]) => {
    if (only && matched > 0 && !MARKETING_ONLY_PATHS.some((p) => path === p || path.startsWith(`${p}/`))) {
      void router.replace('/marketing')
    }
  },
  { immediate: true },
)

// Onboarding abre sozinho UMA vez, quando o usuário entra numa rota logada
// (sai do login/bare). maybeAutoOpen é idempotente (guarda em localStorage).
watch(
  bare,
  (isBare) => {
    if (!isBare) window.setTimeout(() => onboarding.maybeAutoOpen(), 600)
  },
  { immediate: true },
)

// ── Ctrl K sob demanda (spec central/09, X10) ──────────────────────────────
// A paleta (catálogo, busca, ícones) saiu do pacote de ENTRADA: só monta no
// primeiro pedido (Ctrl K ou o botão da moldura) e o código dela desce sozinho
// quando o navegador fica ocioso, então o primeiro Ctrl K não espera a rede.
// O atalho mora aqui (e não na paleta) para valer antes de ela existir.
const loadPalette = () => import('@/components/CommandPalette.vue')
const CommandPalette = defineAsyncComponent(loadPalette)
type PaletteApi = { open: () => void; toggle: () => void }
const paletteMounted = ref(false)
const paletteRef = ref<PaletteApi | null>(null)
let paletteWanted = false

/** Primeiro pedido monta e abre; depois disso, fala direto com a paleta. */
function requestPalette(action: 'open' | 'toggle') {
  const palette = paletteRef.value
  if (palette) {
    palette[action]()
    return
  }
  paletteWanted = true
  paletteMounted.value = true
}
watch(paletteRef, (palette) => {
  if (palette && paletteWanted) {
    paletteWanted = false
    palette.open()
  }
})
const openPalette = () => requestPalette('open')

/** Moldura logada de verdade: é só nela que a paleta existe (como antes). */
const inLoggedShell = computed(
  () => !bare.value && !marketingPending.value && !marketingOnly.value && !hasNoCompany.value,
)
function onPaletteHotkey(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.key !== 'k' || !inLoggedShell.value) return
  e.preventDefault()
  requestPalette('toggle')
}
onMounted(() => window.addEventListener('keydown', onPaletteHotkey))
onUnmounted(() => window.removeEventListener('keydown', onPaletteHotkey))

// Código da paleta com o navegador ocioso (só o código; nada monta, nada pede
// dado). Economia de dados fica de fora: baixa no primeiro Ctrl K.
let paletteWarmed = false
watch(
  inLoggedShell,
  (inside) => {
    if (!inside || paletteWarmed) return
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    if (connection?.saveData) return
    paletteWarmed = true
    const warm = () => void loadPalette().catch(() => (paletteWarmed = false))
    // Safari antigo não tem `requestIdleCallback`.
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(warm, { timeout: 4000 })
    else setTimeout(warm, 2500)
  },
  { immediate: true },
)
</script>

<template>
  <div v-if="bare" class="app-shell-bare">
    <ModeFrameSkeleton v-if="choosingBeforeReady" />
    <slot />
  </div>
  <!-- Conta sem empresa esperando o /marketing/me: o esqueleto da moldura no
       lugar da tela em branco (spec central/13, C4; o mesmo do /modos). -->
  <div v-else-if="marketingPending" class="app-shell-bare" aria-busy="true">
    <ModeFrameSkeleton />
  </div>
  <MarketingOnlyShell v-else-if="marketingOnly">
    <slot />
  </MarketingOnlyShell>
  <template v-else-if="hasNoCompany">
    <NoCompanyState />
    <CompanyCreateOverlay />
  </template>
  <!-- `--launcher-clearance`: o canto inferior direito é do mascote do
       assistente (52 px a 22 px da borda). Barra de ações presa ao rodapé
       recua isso à direita para o botão dela não ficar embaixo dele. -->
  <div v-else class="app-shell-root" :style="compact ? undefined : { '--launcher-clearance': '86px' }">
    <component :is="ActiveShell" @open-command-palette="openPalette">
      <slot />
    </component>
    <CommandPalette v-if="paletteMounted" ref="paletteRef" />
    <!-- Alt+1 Board, Alt+2 Marketing, Alt+3 Financeiro, Alt+0 Tudo (só aqui,
         na moldura logada; spec central/01 v1.1, M18). -->
    <ModeHotkeys />
    <CompanyCreateOverlay />
    <!-- No celular o botão flutuante cobria conteúdo da lista; lá o assistente
         abre pela folha "Mais" da tab bar. -->
    <AssistantLauncher v-if="!compact" />
    <AssistantPanel />
    <WelcomeGuide />
    <!-- Recados do Nevo (canto inferior direito). O container empilha e fica
         ACIMA do botão do assistente, que ocupa o mesmo canto: sem isto o
         aviso cobria a logo flutuante da IA. `pointer-events: none` aqui e
         `auto` nos cards, para a área vazia não roubar cliques da tela. -->
    <div class="nevo-stack">
      <IdleAlert />
      <IdlePermissionPrompt />
    </div>
    <!-- Cobrança que interrompe quando a proteção do cronômetro está limitada. -->
    <IdleProtectionDialog />
    <!-- Cronômetro que ficou aberto sem cliente vivo (reboot, sleep, navegador
         morto): quem decide o que fazer com o tempo é a pessoa. -->
    <AbandonedTimerDialog />
    <!-- Festa da sequência (Nevo pulando + confete). Mora AQUI, e não no chip
         de cada shell, porque o shell remonta ao trocar de variante: a festa
         sumiria no meio e o observador recomeçaria do zero a cada troca.
         Montado uma vez, vale para a sessão logada inteira, em qualquer rota. -->
    <StreakCelebration />
    <!-- Easter egg Windows XP (só quando o modo XP está ligado): ícones de área
         de trabalho, title bar da "janela" de conteúdo e barra de tarefas. -->
    <template v-if="xp && !compact">
      <XpDesktop />
      <XpWindowChrome />
      <XpTaskbar />
    </template>
  </div>
</template>

<style scoped>
.app-shell-root,
.app-shell-bare {
  display: contents;
}

/*
 * Pilha de recados do Nevo. `bottom` deixa livre a faixa do AssistantLauncher
 * (56px + respiro); `column-reverse` faz o aviso mais novo nascer embaixo,
 * perto do avatar, como numa conversa.
 */
.nevo-stack {
  position: fixed;
  right: 22px;
  bottom: calc(90px + var(--shell-bottom-inset, 0px));
  z-index: 95;
  display: flex;
  flex-direction: column-reverse;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}

@media (max-width: 640px) {
  .nevo-stack {
    right: 16px;
    left: 16px;
    bottom: calc(84px + var(--shell-bottom-inset, 0px));
    align-items: stretch;
  }
}
</style>
