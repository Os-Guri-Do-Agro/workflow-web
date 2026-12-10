import { createRouter, createWebHistory } from 'vue-router'
import { jwtDecode } from 'jwt-decode'
import NProgress from 'nprogress'
import 'nprogress/nprogress.css'
import { clearSession } from '@/service/api'
import { CANVAS_ENABLED } from '@/config/feature-flags'
import { syncSession } from '@/composables/useSession'
import { marketingRoutes } from '@/features/marketing/routes'
import { financeRoutes } from '@/features/finance/routes'
import { applyRouteMode, decideHome, ensureTabMode } from '@/features/modes/tab-mode'

NProgress.configure({ showSpinner: false, speed: 300 })

// ─── Restauração de scroll ──────────────────────────────────────────────────
// O conteúdo NÃO rola no body: cada shell tem seu próprio container com
// overflow-y (`.main` no Command/Canvas, `.main-scroll` no Focus). Por isso o
// `savedPosition` do vue-router sozinho não restaura nada — ele mexe na janela,
// que está sempre em zero. Guardamos a posição do container por rota e a
// devolvemos na volta.
const SCROLL_MEMORY_MS = 30 * 60 * 1000
const scrollMemory = new Map<string, { top: number; at: number }>()

function scrollContainer(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[data-scroll-container], .main-scroll, main.main')
}

/**
 * O container é do shell e sobrevive à troca de rota: a view nova entra com o
 * scroll da anterior. Como o conteúdo chega por fetch, tentamos restaurar por
 * alguns frames até a página ter altura suficiente.
 */
function restoreScroll(top: number) {
  const deadline = Date.now() + 800
  const tick = () => {
    const el = scrollContainer()
    if (!el) return
    el.scrollTop = top
    // Alvo ainda inalcançável (conteúdo menor do que era): espera renderizar.
    if (el.scrollTop < top && Date.now() < deadline) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

/** Folga acima do alvo da âncora quando ele não declara `scroll-margin-top`. */
const ANCHOR_GAP_PX = 16

/**
 * Distância do alvo até o topo do CONTEÚDO do container, em coordenadas de
 * `scrollTop`. Desconta o `translateY` do próprio alvo: o `v-reveal` entra
 * deslocado para baixo e, lido no meio da animação, o destino sairia errado
 * por esse tanto.
 */
function offsetInside(container: HTMLElement, target: HTMLElement): number {
  const transform = getComputedStyle(target).transform
  let shift = 0
  if (transform && transform !== 'none') {
    try {
      shift = new DOMMatrixReadOnly(transform).m42
    } catch {
      // Transform que o DOMMatrix não entende: fica o erro de poucos pixels.
    }
  }
  const containerTop = container.getBoundingClientRect().top + container.clientTop
  return target.getBoundingClientRect().top - shift - containerTop + container.scrollTop
}

/**
 * Âncora na URL (`/#sequencia`, o "Ver minha jornada" do chip da topbar). O
 * vue-router resolveria o hash rolando a JANELA, que aqui nunca rola: quem
 * rola é o container do shell. E o alvo costuma nascer depois da navegação
 * (chunk da view + fetch), então tentamos por alguns frames, como no
 * `restoreScroll`, até o elemento existir e o container ter altura para
 * chegar nele.
 *
 * O `padding-top` do container entra na conta porque no Modo XP ele reserva a
 * barra de título, que fica POR CIMA do conteúdo. Movimento reduzido: pulo
 * direto, sem animação (`instant` ignora qualquer `scroll-behavior` de CSS).
 *
 * `fromOtherPage`: o container é do shell e guarda o scroll da tela anterior.
 * Se o alvo ainda não existe (ou nunca vai existir, como o módulo da sequência
 * sem a rota na API), a tela nova começa do topo, igual a qualquer navegação.
 * Na mesma página o scroll atual fica, para a animação partir de onde está.
 */
function scrollToAnchor(hash: string, fromOtherPage: boolean) {
  let id = hash.slice(1)
  try {
    id = decodeURIComponent(id)
  } catch {
    // Hash malformado: tenta com o texto cru.
  }
  if (!id) return
  let resetPending = fromOtherPage
  const deadline = Date.now() + 3000
  const tick = () => {
    const container = scrollContainer()
    const target = document.getElementById(id)
    if (!container || !target || !container.contains(target)) {
      if (container && resetPending) container.scrollTop = 0
      resetPending = false
      if (Date.now() < deadline) requestAnimationFrame(tick)
      return
    }
    resetPending = false
    const styles = getComputedStyle(container)
    const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || ANCHOR_GAP_PX
    const top = Math.max(
      0,
      Math.round(offsetInside(container, target) - (parseFloat(styles.paddingTop) || 0) - margin),
    )
    // Página ainda curta demais para o alvo chegar ao topo: espera renderizar.
    if (container.scrollHeight - container.clientHeight < top && Date.now() < deadline) {
      requestAnimationFrame(tick)
      return
    }
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    container.scrollTo({ top, behavior: reduced ? 'instant' : 'smooth' })
    // O foco vai junto com a rolagem: sem isto ele ficava no botão que levou até
    // aqui (o chip da topbar) e o próximo Tab voltava para a topbar, longe do
    // que a pessoa pediu para ver. Só em alvo preparado para receber foco
    // (`tabindex`), e sem rolar de novo.
    if (target.hasAttribute('tabindex')) target.focus({ preventScroll: true })
  }
  requestAnimationFrame(tick)
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior(to, from, savedPosition) {
    // Link novo com âncora vai até ela. No voltar/avançar (`savedPosition`
    // presente) vale a posição guardada, como o navegador faria.
    if (to.hash && !savedPosition) {
      scrollToAnchor(to.hash, to.path !== from.path)
      return false
    }
    const remembered = scrollMemory.get(to.fullPath)
    const isFresh = !!remembered && Date.now() - remembered.at < SCROLL_MEMORY_MS
    // A posição guardada do CONTAINER vem antes do `savedPosition`: ele é o da
    // janela, que aqui está sempre em zero, e ganhava do valor guardado. Era por
    // isso que o voltar do navegador caía sempre no topo da tela anterior.
    const top = isFresh ? remembered!.top : (savedPosition?.top ?? 0)
    restoreScroll(top)
    // Devolvido pro vue-router só por completude: a janela em si não rola.
    return { top: savedPosition?.top ?? 0, left: 0 }
  },
  routes: [
    { path: '/login', name: 'login', component: () => import('@/features/auth/LoginView.vue') },
    // Link de senha (primeiro acesso e esqueci a senha). Pública: quem abre
    // ainda não tem senha. Está também no `bare` do AppShell.
    {
      path: '/redefinir-senha',
      name: 'reset-password',
      component: () => import('@/features/auth/ResetPasswordView.vue'),
    },
    { path: '/download', name: 'download', component: () => import('@/features/download/DownloadView.vue') },
    // Link público de arquivo do Drive. Curto de propósito: é endereço colado
    // em conversa, e cada caractere a mais é chance de quebrar na cópia.
    {
      path: '/f/:token',
      name: 'public-file',
      component: () => import('@/features/drive/PublicFileView.vue'),
    },
    {
      path: '/report/:companyId',
      alias: '/reports/:companyId',
      name: 'bug-report',
      component: () => import('@/features/bug-report/ReportBugView.vue'),
    },
    { path: '/r/:id', name: 'report-status', component: () => import('@/features/bug-report/ReportStatusView.vue') },
    { path: '/public/board/:token', name: 'public-board', component: () => import('@/features/public/PublicBoardView.vue') },
    { path: '/public/roadmap/:token', name: 'public-roadmap', component: () => import('@/features/public/PublicRoadmapView.vue') },
    { path: '/public/note/:token', name: 'public-note', component: () => import('@/features/public/PublicNoteView.vue') },
    // Agendamento público estilo Calendly (spec: docs/specs/2026/q4/agendamento-publico.md).
    // Sem login: é a página que clientes e parceiros recebem. `/reuniao/:token`
    // é o link que vai DENTRO do convite do Google (remarcar/cancelar).
    {
      path: '/agendar/:slug',
      name: 'public-booking',
      component: () => import('@/features/booking/public/PublicBookingPageView.vue'),
    },
    {
      path: '/agendar/:slug/:eventSlug',
      name: 'public-booking-event',
      component: () => import('@/features/booking/public/PublicBookingEventView.vue'),
    },
    {
      path: '/reuniao/:token',
      name: 'public-booking-manage',
      component: () => import('@/features/booking/public/PublicBookingManageView.vue'),
    },
    { path: '/', name: 'home', component: () => import('@/features/dashboard/DashboardView.vue') },
    // Escolha do modo na entrada, "como perfil da Netflix" (spec central/01, M4).
    // Tela cheia sem moldura: está no `BARE_ROUTES` do AppShell. Pede sessão.
    { path: '/modos', name: 'modes', component: () => import('@/features/modes/ModeSelectView.vue') },
    { path: '/board', name: 'board', component: () => import('@/features/board/BoardView.vue') },
    { path: '/boards', name: 'boards', component: () => import('@/features/boards/BoardsListView.vue') },
    { path: '/boards/:id', name: 'board-canvas', component: () => import('@/features/boards/BoardCanvasView.vue') },
    { path: '/dashboard', name: 'dashboard', component: () => import('@/features/dashboard/DashboardView.vue') },
    { path: '/notes', name: 'notes', component: () => import('@/features/notes/NotesView.vue') },
    { path: '/notes/:id', name: 'note-editor', component: () => import('@/features/notes/NoteEditorView.vue') },
    { path: '/calendar', name: 'calendar', component: () => import('@/features/calendar/CalendarView.vue') },
    // Configuração da página pública de agendamento (pessoal, não depende da empresa).
    { path: '/agendamentos', name: 'booking', component: () => import('@/features/booking/BookingView.vue') },
    { path: '/time', name: 'time', component: () => import('@/features/time/TimeTrackingView.vue') },
    // Drive de arquivos (spec: docs/specs/2026/q3/q3-2/drive-p1-nativo.md).
    // Acesso por login; escopo pessoal/empresa é resolvido dentro da view.
    { path: '/drive', name: 'drive', component: () => import('@/features/drive/DriveView.vue') },
    // Acesso por membership (login basta). Escopo por empresa é via x-company-id.
    { path: '/qr', name: 'qr', component: () => import('@/features/qr/QrCodesView.vue') },
    // Encurtador de campanha (spec: workflow-api/docs/specs/2026/q3/q3-2/encurtador-utm.md).
    // Acesso por login; o escopo pessoal/empresa é escolhido na criação do link.
    {
      path: '/links',
      name: 'short-links',
      component: () => import('@/features/short-link/ShortLinkView.vue'),
    },
    // Ferramenta em desenvolvimento: a página apresenta o produto (spec: docs/specs/ocr-digital.md).
    { path: '/ocr', name: 'ocr', component: () => import('@/features/ocr/OcrDigitalView.vue') },
    // Catálogo curado de onde tirar vídeo, foto e trilha, com a licença à vista.
    // Só leitura e sem escopo de empresa: vale para o time inteiro.
    {
      path: '/recursos',
      name: 'resource-library',
      component: () => import('@/features/library/ResourceLibraryView.vue'),
    },
    // Tokens de API das ferramentas (spec: docs/specs/acessos-publicos.md).
    // `anyCompanyAdmin`: quem não é ADMIN em NENHUMA empresa não tem o que ver.
    {
      path: '/public-access',
      name: 'public-access',
      component: () => import('@/features/public-access/PublicAccessView.vue'),
      meta: { anyCompanyAdmin: true },
    },
    { path: '/roadmap', name: 'roadmap', component: () => import('@/features/roadmap/RoadmapView.vue') },
    { path: '/tasks/:month', name: 'tasks', component: () => import('@/features/tasks/TasksView.vue') },
    { path: '/tasks/:month/:taskId', name: 'task-details', component: () => import('@/features/tasks/TaskDetailsView.vue') },
    { path: '/relatorio/:quarterId', name: 'report', component: () => import('@/features/reports/ReportView.vue') },
    { path: '/settings', name: 'settings', component: () => import('@/features/settings/SettingsView.vue') },
    { path: '/protecao', name: 'protection', component: () => import('@/features/settings/ProtectionView.vue') },
    { path: '/variables', name: 'variables', component: () => import('@/features/companies/CompanyVariablesView.vue') },
    { path: '/company-users', name: 'company-users', component: () => import('@/features/companies/CompanyUsersView.vue'), meta: { requiredRole: 'ADMIN' } },
    { path: '/bug-reports', name: 'bug-reports-list', component: () => import('@/features/bug-report/BugReportsListView.vue'), meta: { requiredRole: 'WORKER' } },
    { path: '/bug-reports/:id', name: 'bug-report-detail', component: () => import('@/features/bug-report/BugReportDetailView.vue'), meta: { requiredRole: 'WORKER' } },
    { path: '/repos', name: 'repos-list', component: () => import('@/features/repos/ReposListView.vue') },
    { path: '/repos/:id', name: 'repo-browser', component: () => import('@/features/repos/RepoBrowserView.vue') },
    // Links antigos de notificações: `/activity/:id` resolve empresa+mês+task
    // via backend e redireciona; `/bugs/:id` era o path antigo de bug reports.
    { path: '/activity/:id', name: 'activity-resolver', component: () => import('@/features/tasks/ActivityResolverView.vue') },
    { path: '/bugs/:id', redirect: (to) => `/bug-reports/${to.params.id}` },
    // Rota inexistente (ex.: /tickets removido) → 404 amigável.
    // Ala Marketing (o acesso é pelo papel no GRUPO; o MarketingLayout mostra
    // "sem acesso" para quem não é da ala).
    ...marketingRoutes,
    // Módulo Financeiro e "Minhas notas fiscais" (spec central/02).
    ...financeRoutes,
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/features/errors/NotFoundView.vue') },
  ],
})

const PUBLIC_ROUTES = new Set([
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
])


const ROLE_RANK: Record<string, number> = {
  WORKER: 0,
  ADMIN: 1,
}

/**
 * Rotas dos boards de desenho (Canvas). Escondidas via feature flag
 * `CANVAS_ENABLED` (ver `src/config/feature-flags.ts`). Quando a flag está off,
 * o guard redireciona essas rotas para a home — sem deletar nada. Repare que
 * `/board` (Kanban) NÃO está aqui: é outra feature e fica sempre acessível.
 */
const CANVAS_ROUTE_NAMES = new Set(['boards', 'board-canvas', 'public-board'])

/** JWT expirado (ou malformado) conta como "sem token". */
function isTokenExpired(token: string): boolean {
  try {
    const { exp } = jwtDecode<{ exp?: number }>(token)
    return !exp || exp * 1000 <= Date.now()
  } catch {
    return true
  }
}

/**
 * Existe ALGUMA empresa no JWT onde o usuário é ADMIN? É o gate dos Acessos
 * Públicos: a página é agregada, então não depende da empresa ativa — quem
 * administra qualquer empresa entra e vê só as dela.
 */
function isAdminAnywhere(token: string): boolean {
  try {
    const decoded = jwtDecode<{ companies?: { role: string }[] }>(token)
    return (decoded.companies ?? []).some((c) => c.role === 'ADMIN')
  } catch {
    return false
  }
}

function activeCompanyRole(token: string): string | null {
  try {
    const decoded = jwtDecode<{ companies?: { companyId: string; role: string }[] }>(token)
    const companies = decoded.companies ?? []
    let companyId = localStorage.getItem('activeCompany')
    if (!companyId && companies.length > 0) {
      companyId = companies[0]!.companyId
      localStorage.setItem('activeCompany', companyId)
    }
    return companies.find((c) => c.companyId === companyId)?.role ?? null
  } catch {
    return null
  }
}

router.beforeEach((to, from) => {
  if (to.path !== from.path) NProgress.start()

  // Guarda onde a rota que está saindo parou, para a volta cair no mesmo ponto.
  if (from.fullPath && to.fullPath !== from.fullPath) {
    const el = scrollContainer()
    if (el) scrollMemory.set(from.fullPath, { top: el.scrollTop, at: Date.now() })
  }

  // Canvas escondido (feature flag off): qualquer rota de board de desenho
  // volta pra home. Reativar = VITE_CANVAS_ENABLED=true.
  if (!CANVAS_ENABLED && CANVAS_ROUTE_NAMES.has(to.name as string)) {
    // `reason` vira toast no AppShell — redirect silencioso confundia o usuário.
    return { name: 'home', query: { reason: 'canvas-off' } }
  }

  let token = localStorage.getItem('token')
  // Token presente mas expirado: limpa proativamente (o guard antigo só via
  // "existe ou não", deixando token vencido passar e nunca deslogar).
  if (token && isTokenExpired(token)) {
    clearSession()
    token = null
  }

  if (!token && !PUBLIC_ROUTES.has(to.name as string)) {
    // Preserva o destino: quem abre um link compartilhado deslogado cai no
    // login e, depois de autenticar, segue para onde queria ir (não pra home).
    if (to.fullPath && to.fullPath !== '/') {
      return { name: 'login', query: { redirect: to.fullPath } }
    }
    return { name: 'login' }
  }

  // Aplica meta.requiredRole (antes não era lido por guard nenhum) — esconde
  // bug-reports/empresa de quem não tem papel suficiente na empresa ativa.
  // Gate cross-empresa: não é sobre a empresa ativa, e sim sobre administrar
  // alguma. Por isso `reason` próprio (o texto de 'no-access' fala em empresa).
  if (to.meta.anyCompanyAdmin && token && !isAdminAnywhere(token)) {
    return { name: 'home', query: { reason: 'admin-only' } }
  }

  const required = to.meta.requiredRole as string | undefined
  if (required && token) {
    const role = activeCompanyRole(token)
    if (!role || (ROLE_RANK[role] ?? -1) < (ROLE_RANK[required] ?? 99)) {
      // `reason` vira toast no AppShell — redirect silencioso confundia o usuário.
      return { name: 'home', query: { reason: 'no-access' } }
    }
  }

  // ── Modo da aba (spec central/01, M3 e M4) ──────────────────────────────
  // Só com sessão (as rotas públicas não têm modo). O modo só filtra o MENU:
  // nada aqui bloqueia tela (épico, D1).
  if (!token || PUBLIC_ROUTES.has(to.name as string)) return
  // `?modo=board` (o "Abrir em nova aba") vale para esta aba e some da barra;
  // a rota dona (`/marketing/**`, `/financeiro/**`) acende o modo dela.
  const { strippedQuery } = applyRouteMode({ path: to.path, query: to.query, hash: to.hash })
  if (strippedQuery) return { path: to.path, query: strippedQuery as typeof to.query, hash: to.hash, replace: true }
  if (to.name === 'modes') return
  // Aba nova em `/`: escolha, ou a casa do modo de "Sempre entrar em". Grava o
  // modo da aba ANTES de mandar para a casa, então não há laço com `/modos`.
  const home = decideHome({ path: to.path, query: to.query, hash: to.hash })
  if (home.kind === 'choose') return { name: 'modes', replace: true }
  if (home.kind === 'home') return { path: home.to, replace: true }
  // Link profundo numa aba sem modo: ganha o padrão e nunca passa pela escolha.
  ensureTabMode()
})

router.afterEach(() => {
  NProgress.done()
  // Login grava o token e navega; logout e o guard (token vencido) apagam e
  // navegam: a sessão reativa (`hasSession`) acompanha aqui.
  syncSession()
})

export default router
