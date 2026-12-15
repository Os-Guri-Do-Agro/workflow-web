import {
  BarChart3,
  BookOpen,
  Bug,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Columns3,
  FileCheck2,
  FileUp,
  FolderGit2,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  ListTodo,
  Megaphone,
  Milestone,
  Paintbrush,
  PieChart,
  PiggyBank,
  Plug,
  QrCode,
  ReceiptText,
  Repeat,
  ScanText,
  Settings,
  Settings2,
  ShieldCheck,
  SquareKanban,
  StickyNote,
  Timer,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-vue-next'
import { MARKETING_SECTIONS } from '@/features/marketing/marketing-nav'
import { quarterMenuTitle, reportTitle } from '@/features/tasks/task-years'
import { hasMarketingRole, type MarketingGroupSummary, type MarketingRole } from '@/service/marketing/marketing-core'
import { CANVAS_ENABLED } from './feature-flags'
import { isNavHidden } from './nav-visibility'

/**
 * CATÁLOGO ÚNICO do menu (spec docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md,
 * M1 e M2; épico central-de-ferramentas, D5).
 *
 * Antes o menu estava copiado em 7 lugares (NavList, Focus, Canvas, celular,
 * Ctrl K, menu e área do Modo XP). Agora todos leem daqui: o menu de cada modo
 * (`buildModeMenu`), o lançador, os fixados, o Ctrl K, o breadcrumb e a barra
 * de baixo do celular. Ferramenta nova entra AQUI, uma vez.
 *
 * Regras que valem para todo item:
 * - `id` é estável: é o que a conta grava nos fixados (`UserPreference`).
 *   Renomear o id apaga o fixado de quem tinha. Formato `^[a-z0-9-]{1,40}$`.
 * - `modes` é onde o item aparece POR PADRÃO no menu. Fora dele, a pessoa
 *   acha pelo lançador (e fixa), pelo Ctrl K ou pelo link. O modo só filtra o
 *   menu: nenhuma rota é bloqueada por modo (épico, D1).
 * - `can` é a regra de acesso (papel na empresa ativa, ADMIN em alguma, ala,
 *   financeiro). Sem acesso, o item não aparece em lugar nenhum.
 * - `isNavHidden` (nav-visibility.ts) continua tirando a ENTRADA dos itens
 *   escondidos de hoje (Calendário, Bug reports), em todo lugar.
 */

// ─── Modos ───────────────────────────────────────────────────────────────────

export const MODE_IDS = ['board', 'marketing', 'finance', 'all'] as const
export type ModeId = (typeof MODE_IDS)[number]

export function isModeId(value: unknown): value is ModeId {
  return typeof value === 'string' && (MODE_IDS as readonly string[]).includes(value)
}

export interface ModeDef {
  id: ModeId
  title: string
  icon: LucideIcon
  /** Casa do modo (épico, contrato de ids e rotas). */
  home: string
  /** Chave da paleta de tags (`var(--tag-<tone>)`): a cor do modo, nunca hex. */
  tone: string
  /** Frase curta do que tem lá (lançador, seletor, cartão sem contador). */
  blurb: string
  /** Tecla do atalho Alt+<tecla> (spec v1.1, M18): 1 Board, 2 Marketing, 3 Financeiro, 0 Tudo. */
  hotkey: '0' | '1' | '2' | '3'
}

export const MODES: Record<ModeId, ModeDef> = {
  board: { id: 'board', title: 'Board', icon: SquareKanban, home: '/', tone: 'blue', blurb: 'Tarefas, tempo e notas do dia', hotkey: '1' },
  marketing: { id: 'marketing', title: 'Marketing', icon: Megaphone, home: '/marketing', tone: 'orange', blurb: 'Aprovações, calendário e acervo', hotkey: '2' },
  finance: { id: 'finance', title: 'Financeiro', icon: Wallet, home: '/financeiro', tone: 'green', blurb: 'Lançamentos, contas e notas fiscais', hotkey: '3' },
  all: { id: 'all', title: 'Tudo', icon: LayoutGrid, home: '/', tone: 'slate', blurb: 'Todas as ferramentas', hotkey: '0' },
}

/** Ordem dos modos em toda lista (escolha, seletor, lançador, Ctrl K). */
export const MODE_ORDER: readonly ModeId[] = MODE_IDS

/** Modo do atalho Alt+<tecla>, pelo `KeyboardEvent.code` (Digit1, Numpad1...): vale em qualquer layout de teclado. */
export function modeForHotkeyCode(code: string): ModeId | null {
  const digit = /^(?:Digit|Numpad)([0-9])$/.exec(code)?.[1]
  if (!digit) return null
  return MODE_ORDER.find((m) => MODES[m].hotkey === digit) ?? null
}

/**
 * Modos que a pessoa tem (M5 revisto na v1.1, M15), na ordem das listas:
 * - Board e Tudo: quem tem empresa (Tudo é o menu completo; antes pedia 2
 *   modos e quem só tinha a empresa perdia Variáveis, QR e o resto do menu);
 * - Marketing: algum grupo da ala; Financeiro: `/finance/me.available`.
 * Sem empresa (freelancer da ala) não há Board nem Tudo.
 *
 * Função PURA (testada em `scripts/harness/nav-catalog.test.mjs`).
 */
export function modesAvailable(has: { company: boolean; marketing: boolean; finance: boolean }): ModeId[] {
  return MODE_ORDER.filter((m) => {
    if (m === 'board' || m === 'all') return has.company
    if (m === 'marketing') return has.marketing
    return has.finance
  })
}

/**
 * Há escolha de VERDADE (a tela da escolha aparece): dois ou mais modos além
 * do Tudo. Board e Tudo sozinhos são o mesmo trabalho com menus de tamanhos
 * diferentes; quem só tem os dois entra direto no último que usou (M15).
 */
export function hasRealChoice(modes: readonly ModeId[]): boolean {
  return modes.filter((m) => m !== 'all').length >= 2
}

/**
 * Modo da aba nova de quem NÃO tem escolha de verdade: o último que usou,
 * quando ainda o tem; senão o Board (o padrão); sem empresa, o primeiro modo.
 */
export function lastOrDefaultMode(modes: readonly ModeId[], last: ModeId | null | undefined): ModeId {
  if (last && modes.includes(last)) return last
  if (modes.includes('board')) return 'board'
  return modes[0] ?? 'board'
}

/** Rota DONA do modo (épico, D3): `/marketing/**` e `/financeiro/**`. As outras ficam no modo da aba. */
export function ownerModeOf(path: string): ModeId | null {
  if (path === '/marketing' || path.startsWith('/marketing/')) return 'marketing'
  if (path === '/financeiro' || path.startsWith('/financeiro/')) return 'finance'
  return null
}

// ─── Acesso ──────────────────────────────────────────────────────────────────

export type CompanyRoleLike = 'ADMIN' | 'WORKER'

/** O que a pessoa pode no financeiro (de `GET /finance/me`, spec 02). */
export interface NavFinanceAccess {
  available: boolean
  /** Papel no financeiro em alguma empresa (`MANAGER` ou `VIEWER`). */
  hasRole: boolean
  manager: boolean
  /** Vê o financeiro da ala (seeFinance em algum grupo). */
  marketing: boolean
  /**
   * Abre Configurações sem papel: ADMIN de empresa sem ninguém no financeiro
   * (define o primeiro), ou ADMIN que define a equipe de quem já usa o módulo.
   */
  bootstrap: boolean
}

export interface NavAccess {
  /** Papel na empresa ATIVA (regra que já valia no menu: Usuários só ADMIN). */
  activeRole: CompanyRoleLike | null
  /** Membro de alguma empresa. */
  hasCompany: boolean
  /** ADMIN de alguma empresa (Acessos Públicos, página agregada). */
  adminAnywhere: boolean
  /** Papel no grupo ATIVO da ala e o grupo (quando carregado); `null` = sem ala. */
  marketing: { role: MarketingRole; group: MarketingGroupSummary | null } | null
  finance: NavFinanceAccess | null
}

export const NO_ACCESS: NavAccess = {
  activeRole: null,
  hasCompany: false,
  adminAnywhere: false,
  marketing: null,
  finance: null,
}

const ROLE_RANK: Record<CompanyRoleLike, number> = { WORKER: 0, ADMIN: 1 }

/** A regra de papel que estava repetida em NavList, Focus e Canvas. */
export function meetsCompanyRole(active: CompanyRoleLike | null, required: CompanyRoleLike): boolean {
  if (!active) return false
  return ROLE_RANK[active] >= ROLE_RANK[required]
}

// ─── Ferramentas ─────────────────────────────────────────────────────────────

export type NavGroup = 'Trabalho' | 'Pessoal' | 'Empresa' | 'Ferramentas' | 'Marketing' | 'Financeiro'

/** Ordem dos grupos no lançador e no menu do modo Tudo. */
export const GROUP_ORDER: readonly NavGroup[] = ['Trabalho', 'Pessoal', 'Empresa', 'Ferramentas', 'Marketing', 'Financeiro']

export interface NavTool {
  id: string
  title: string
  icon: LucideIcon
  to: string
  group: NavGroup
  /**
   * Seção dentro do menu do modo Marketing, quando não é o grupo (ala: Produção,
   * Divulgação...). Ferramenta de fora da ala com `section` entra nessa seção do
   * Marketing, depois dos itens da ala (o Encurtador em Divulgação); nos outros
   * modos ela fica no grupo dela.
   */
  section?: string
  /** Modos em que aparece no menu por padrão. */
  modes: readonly ModeId[]
  can?: (access: NavAccess) => boolean
  /** Dica e palavras do Ctrl K. */
  hint?: string
  keywords?: string
  /** Entrada que leva a um modo (Marketing e Financeiro no menu Tudo): o lançador e o Ctrl K já têm os modos. */
  modeEntry?: ModeId
  /** Tarefas: os filhos (trimestres e meses) vêm de `useNavQuarters`. */
  special?: 'tasks'
  /** Rótulo do breadcrumb, quando difere do menu. */
  crumb?: string
  /**
   * Só a busca (Ctrl K) acha: fica fora do menu, do lançador e do breadcrumb.
   * É a aba de uma tela que já tem item de menu (Recorrentes e Ano, spec
   * central/14, U11): o atalho existe, o item de menu não.
   */
  searchOnly?: boolean
  /**
   * Acende só na própria tela. O Painel da ala é a rota filha vazia de
   * `/marketing`: sem isto o link dele acende em toda tela da ala.
   */
  exact?: boolean
}

const hasRole = (a: NavAccess) => !!a.finance?.hasRole
const isManager = (a: NavAccess) => !!a.finance?.manager
/**
 * Lê o livro único (spec central/14, T2.8): papel em alguma empresa OU o
 * financeiro da ala. Quem só tem a ala abre Lançamentos e Orçamento já no
 * Marketing das marcas dele (a API filtra).
 */
const readsBook = (a: NavAccess) => hasRole(a) || !!a.finance?.marketing

/** Ferramentas fora da ala, NA ORDEM DO MENU DE HOJE (o modo Tudo reproduz o NavList item a item). */
const CORE_TOOLS: NavTool[] = [
  // Trabalho
  { id: 'dashboard', title: 'Dashboard', icon: LayoutDashboard, to: '/dashboard', group: 'Trabalho', modes: ['board', 'all'], hint: 'Visão geral', keywords: 'home inicio painel meu dia' },
  { id: 'board', title: 'Board', icon: Columns3, to: '/board', group: 'Trabalho', modes: ['board', 'all'], hint: 'Todas as empresas', keywords: 'kanban quadro tarefas todas' },
  // Canvas: escondido por feature flag (CANVAS_ENABLED). Reativar = VITE_CANVAS_ENABLED=true.
  { id: 'canvas', title: 'Canvas', icon: Paintbrush, to: '/boards', group: 'Trabalho', modes: ['board', 'all'], can: () => CANVAS_ENABLED, hint: 'Boards de desenho', keywords: 'desenho lousa whiteboard yjs' },
  // Tarefas entra entre Board e Roadmap, só depois que os trimestres carregam.
  { id: 'tasks', title: 'Tarefas', icon: ListTodo, to: '/tasks', group: 'Trabalho', modes: ['board', 'all'], special: 'tasks', hint: 'Board do mês da empresa ativa', keywords: 'tarefas mes kanban lista agenda' },
  { id: 'roadmap', title: 'Roadmap', icon: Milestone, to: '/roadmap', group: 'Trabalho', modes: ['board', 'all'], hint: 'Eventos e atividades', keywords: 'planejamento timeline estrategia entregas' },
  { id: 'marketing-area', title: 'Marketing', icon: Megaphone, to: '/marketing', group: 'Trabalho', modes: ['all'], modeEntry: 'marketing', can: (a) => !!a.marketing },
  { id: 'finance-area', title: 'Financeiro', icon: Wallet, to: '/financeiro', group: 'Trabalho', modes: ['all'], modeEntry: 'finance', can: (a) => !!a.finance?.available },
  // Pessoal
  { id: 'time', title: 'Meu tempo', icon: Timer, to: '/time', group: 'Pessoal', modes: ['board', 'all'], hint: 'Timer e banco de horas', keywords: 'timer cronometro horas tempo banco' },
  { id: 'notes', title: 'Notas', icon: StickyNote, to: '/notes', group: 'Pessoal', modes: ['board', 'all'], hint: 'Documentação do time', keywords: 'notas anotacoes documentos' },
  { id: 'calendar', title: 'Calendário', icon: CalendarDays, to: '/calendar', group: 'Pessoal', modes: ['all'], hint: 'Agenda do Google', keywords: 'agenda google eventos' },
  { id: 'booking', title: 'Agendamentos', icon: CalendarClock, to: '/agendamentos', group: 'Pessoal', modes: ['board', 'all'], hint: 'Sua página de agendamento (Google Meet)', keywords: 'agenda agendar reuniao reunioes calendly meet link marcar horario disponibilidade' },
  { id: 'my-fiscal-notes', title: 'Minhas notas fiscais', icon: FileUp, to: '/notas-fiscais', group: 'Pessoal', modes: ['board', 'finance', 'all'], can: (a) => a.hasCompany, hint: 'Enviar a sua nota para a empresa', keywords: 'nota fiscal nf enviar pagamento recibo' },
  // Empresa
  { id: 'drive', title: 'Drive', icon: HardDrive, to: '/drive', group: 'Empresa', modes: ['all'], hint: 'Arquivos pessoais e da empresa', keywords: 'arquivos anexos upload pastas documentos storage' },
  { id: 'bug-reports', title: 'Bug reports', icon: Bug, to: '/bug-reports', group: 'Empresa', modes: ['all'], can: (a) => meetsCompanyRole(a.activeRole, 'WORKER'), hint: 'Relatos de erro do time', keywords: 'bugs erros relatos' },
  { id: 'variables', title: 'Variáveis', icon: KeyRound, to: '/variables', group: 'Empresa', modes: ['all'], hint: 'Credenciais e URLs', keywords: 'senhas secrets env aws' },
  { id: 'users', title: 'Usuários', icon: Users, to: '/company-users', group: 'Empresa', modes: ['all'], can: (a) => meetsCompanyRole(a.activeRole, 'ADMIN'), hint: 'Gestão de acesso', keywords: 'pessoas time membros empresas' },
  // Ferramentas
  { id: 'qr', title: 'QR Codes', icon: QrCode, to: '/qr', group: 'Ferramentas', modes: ['all'], hint: 'QR dinâmico', keywords: 'qr code codigo' },
  // Também no modo Marketing (Divulgação, depois de "UTMs e QR"): o time cola ali o
  // link que gerou no Campaign URL Builder do Google. Desde os modos (10/12) ele
  // só aparecia no Tudo, e para quem vive no Marketing "sumiu" (11/12).
  { id: 'short-links', title: 'Encurtador', icon: Link2, to: '/links', group: 'Ferramentas', section: 'Divulgação', modes: ['marketing', 'all'], hint: 'Links curtos de campanha', keywords: 'link curto utm encurtar google analytics campaign url builder bitly' },
  { id: 'ocr', title: 'OCR Digital', icon: ScanText, to: '/ocr', group: 'Ferramentas', modes: ['all'], hint: 'Leitura de documentos', keywords: 'ocr leitura documento texto' },
  { id: 'library', title: 'Biblioteca', icon: BookOpen, to: '/recursos', group: 'Ferramentas', modes: ['all'], hint: 'Bancos de vídeo, foto e trilha', keywords: 'recursos banco imagem video trilha licenca' },
  { id: 'public-access', title: 'Acessos Públicos', icon: Plug, to: '/public-access', group: 'Ferramentas', modes: ['all'], can: (a) => a.adminAnywhere, hint: 'Tokens de API das ferramentas', keywords: 'token api integracao' },
]

/**
 * Financeiro (épico, contrato de rotas; as telas são da spec 02). Cada item
 * com a regra de quem vê do épico. Seis itens (spec central/14, U11): o gasto
 * da ala é lançamento da empresa da marca, então "Marketing" não é mais área
 * do menu, é a origem dos lançamentos (atalho só da busca, abaixo).
 */
const FINANCE_TOOLS: NavTool[] = [
  { id: 'fin-overview', title: 'Visão geral', icon: PieChart, to: '/financeiro', group: 'Financeiro', modes: ['finance'], can: (a) => !!a.finance?.available, hint: 'Financeiro', keywords: 'financeiro caixa saldo entradas saidas' },
  { id: 'fin-entries', title: 'Lançamentos', icon: ReceiptText, to: '/financeiro/lancamentos', group: 'Financeiro', modes: ['finance'], can: readsBook, hint: 'Financeiro', keywords: 'financeiro despesas receitas contas pagar receber' },
  { id: 'fin-budget', title: 'Orçamento', icon: PiggyBank, to: '/financeiro/orcamento', group: 'Financeiro', modes: ['finance'], can: readsBook, hint: 'Financeiro', keywords: 'financeiro orcamento meta categoria' },
  { id: 'fin-hours', title: 'Horas por empresa', icon: Timer, to: '/financeiro/horas', group: 'Financeiro', modes: ['finance'], can: hasRole, hint: 'Quanto cada empresa consome do time', keywords: 'financeiro horas tempo cronometro rateio custo pessoas empresa time' },
  { id: 'fin-notes', title: 'Notas fiscais', icon: FileCheck2, to: '/financeiro/notas', group: 'Financeiro', modes: ['finance'], can: isManager, hint: 'Notas fiscais da equipe', keywords: 'financeiro nota fiscal nf conferir pagar equipe' },
  { id: 'fin-settings', title: 'Configurações', icon: Settings2, to: '/financeiro/configuracoes', group: 'Financeiro', modes: ['finance'], can: (a) => isManager(a) || !!a.finance?.bootstrap, hint: 'Equipe e categorias do financeiro', keywords: 'financeiro configuracoes equipe categorias centro custo responsavel' },
]

/**
 * Atalhos do Financeiro que a busca (Ctrl K) segue achando, sem item no menu
 * (spec central/14, U11): Recorrentes é aba de Lançamentos, Ano é aba de
 * Orçamento e os gastos de marketing são Lançamentos com `?origem=marketing`.
 * `modes: []` e `searchOnly` os tiram do menu e do lançador; os ids antigos
 * ficam, então um fixado de antes continua abrindo a tela certa (e a moldura de
 * quem só tem a ala lê o `fin-marketing` para o link "Financeiro" do topo; o
 * menu do Financeiro dela, por baixo, é o `marketingOnlyFinanceMenu`).
 */
const FINANCE_TAB_SHORTCUTS: NavTool[] = [
  { id: 'fin-recurring', title: 'Recorrentes', icon: Repeat, to: '/financeiro/lancamentos?aba=recorrentes', group: 'Financeiro', modes: [], searchOnly: true, can: readsBook, hint: 'Aba de Lançamentos', keywords: 'financeiro mensal fixo assinatura recorrente regra' },
  { id: 'fin-year', title: 'Ano', icon: CalendarRange, to: '/financeiro/orcamento?aba=ano', group: 'Financeiro', modes: [], searchOnly: true, can: readsBook, hint: 'Aba de Orçamento', keywords: 'financeiro anual matriz meses ano' },
  { id: 'fin-marketing', title: 'Gastos de marketing', icon: Megaphone, to: '/financeiro/lancamentos?origem=marketing', group: 'Financeiro', modes: [], searchOnly: true, can: (a) => !!a.finance?.marketing, hint: 'Lançamentos com origem Marketing', keywords: 'financeiro marketing despesas campanhas ala gastos meta anuncios' },
]

/** Seções da ala que viram o menu do modo Marketing (o Financeiro saiu da ala, spec 02). */
const MARKETING_GROUP_ORDER = ['Produção', 'Divulgação', 'Eventos e dinheiro', 'Base'] as const
/** Os atalhos do cabeçalho da ala (Meus avisos, Lixeira, Configurações) ficam embaixo, nesta seção. */
export const MARKETING_SHORTCUTS_SECTION = 'Atalhos'

/**
 * Seções da ala Marketing como ferramentas, da MESMA lista das abas e do
 * cabeçalho (`marketing-nav.ts`), com papel e regra extra de cada uma. O
 * `key === 'finance'` sai por segurança: a tela do financeiro da ala mora no
 * modo Financeiro (spec 02), mesmo que a linha ainda exista na lista.
 */
function marketingTools(): NavTool[] {
  return MARKETING_SECTIONS.filter((s) => s.key !== 'finance').map((s) => ({
    id: `mkt-${s.key}`,
    title: s.title,
    icon: s.icon,
    to: s.path,
    group: 'Marketing' as const,
    section: s.placement === 'header' ? MARKETING_SHORTCUTS_SECTION : s.group,
    modes: ['marketing'] as const,
    hint: 'Ala Marketing',
    keywords: `marketing ${s.group}`,
    ...(s.key === 'home' ? { exact: true } : {}),
    can: (a: NavAccess) => {
      if (!a.marketing) return false
      if (s.minRole && !hasMarketingRole(a.marketing.role, s.minRole)) return false
      if (s.visible) return !!a.marketing.group && s.visible(a.marketing.group)
      return true
    },
  }))
}

export const NAV_TOOLS: readonly NavTool[] = [...CORE_TOOLS, ...marketingTools(), ...FINANCE_TOOLS, ...FINANCE_TAB_SHORTCUTS]

const BY_ID = new Map(NAV_TOOLS.map((t) => [t.id, t]))

export function toolById(id: string): NavTool | undefined {
  return BY_ID.get(id)
}

/** A pessoa pode abrir a ferramenta (acesso, flag e itens escondidos de hoje). */
export function canUseTool(tool: NavTool, access: NavAccess): boolean {
  if (isNavHidden(tool.to)) return false
  return tool.can ? tool.can(access) : true
}

/** Todas as ferramentas que a pessoa pode abrir (lançador), sem as entradas de modo e sem os atalhos só da busca. */
export function availableTools(access: NavAccess): NavTool[] {
  return NAV_TOOLS.filter((t) => !t.modeEntry && !t.searchOnly && canUseTool(t, access))
}

/** O que o Ctrl K acha: as ferramentas do lançador mais as abas só da busca (Recorrentes, Ano). */
export function searchableTools(access: NavAccess): NavTool[] {
  return NAV_TOOLS.filter((t) => !t.modeEntry && canUseTool(t, access))
}

/** Ferramentas agrupadas para o lançador, na ordem dos grupos. */
export function toolsByGroup(tools: readonly NavTool[]): { group: NavGroup; tools: NavTool[] }[] {
  return GROUP_ORDER.map((group) => ({ group, tools: tools.filter((t) => t.group === group) })).filter(
    (g) => g.tools.length > 0,
  )
}

// ─── Menu de um modo ─────────────────────────────────────────────────────────

/** Trimestre como o `useNavQuarters` entrega (os do ano em vista do menu). */
export interface NavQuarterLike {
  id: string
  label: string
  /** Ano do trimestre (spec tarefas-com-ano). Sem ele, o rótulo fica sem ano. */
  year?: number
  monthsLabel: string
  months: { id: string; name: string; number?: number; year?: number }[]
}

export interface MenuItem {
  id: string
  title: string
  icon: LucideIcon
  to?: string
  children?: MenuItem[]
  /** Item da seção Fixados (tem o alfinete para tirar). */
  pinned?: boolean
  /** Acende só na própria tela (ver `NavTool.exact`). */
  exact?: boolean
  /**
   * Tarefas com mais de um ano: a moldura desenha o seletor de ano
   * (`TasksYearPicker`) no topo da árvore (spec tarefas-com-ano, D7).
   */
  yearPicker?: boolean
}

export interface MenuSection {
  name: string
  items: MenuItem[]
  /** A seção Fixados. */
  pins?: boolean
}

export const PINS_SECTION = 'Fixados'

export interface BuildMenuOptions {
  /** Fixados do modo, na ordem em que foram fixados. */
  pins?: readonly string[]
  quarters?: readonly NavQuarterLike[]
  /** Destino da Tarefas sem filhos (Focus, fixado, celular): o mês corrente ou o primeiro. */
  tasksTo?: string | null
  /**
   * Ano corrente: fora dele o trimestre e o relatório ganham o ano ("Q1 2027 •
   * Jan-Fev-Mar", "Relatório Q1 2027"). Sem ele, os rótulos ficam sem ano.
   */
  currentYear?: number
  /** Anos do seletor de Tarefas. Com dois ou mais, a árvore ganha o seletor. */
  taskYears?: readonly number[]
}

/** Ferramentas do menu padrão do modo, na ordem do catálogo (sem os fixados). */
export function defaultModeTools(mode: ModeId, access: NavAccess): NavTool[] {
  return NAV_TOOLS.filter(
    (t) =>
      t.modes.includes(mode) &&
      canUseTool(t, access) &&
      // O Marketing é o modo da ala: ferramenta geral só entra nele junto com a ala.
      (mode !== 'marketing' || t.group === 'Marketing' || !!access.marketing),
  )
}

/** A ferramenta já está no menu padrão do modo (fixar não duplica, M8). */
export function isDefaultInMode(id: string, mode: ModeId, access: NavAccess): boolean {
  return defaultModeTools(mode, access).some((t) => t.id === id)
}

function tasksItem(tool: NavTool, opts: BuildMenuOptions): MenuItem | null {
  const quarters = opts.quarters ?? []
  const yearPicker = (opts.taskYears?.length ?? 0) > 1
  // Sem trimestres e sem seletor, a Tarefas some (como antes). Com o seletor,
  // ela fica enquanto o ano escolhido carrega: o seletor não pisca.
  if (!quarters.length && !yearPicker) return null
  // Sem o ano corrente, o rótulo não ganha ano (o `year` do trimestre é igual a ele mesmo).
  const current = (q: NavQuarterLike) => opts.currentYear ?? q.year ?? 0
  return {
    id: tool.id,
    title: tool.title,
    icon: tool.icon,
    to: opts.tasksTo ?? undefined,
    ...(yearPicker ? { yearPicker } : {}),
    children: quarters.map((quarter) => ({
      id: `tasks-${quarter.id}`,
      title: quarterMenuTitle(quarter, quarter.monthsLabel, current(quarter)),
      icon: ListTodo,
      children: [
        { id: `report-${quarter.id}`, title: reportTitle(quarter, current(quarter)), icon: BarChart3, to: `/relatorio/${quarter.id}` },
        ...quarter.months.map((month) => ({
          id: `month-${month.id}`,
          title: month.name,
          icon: CalendarRange,
          to: `/tasks/${month.id}`,
        })),
      ],
    })),
  }
}

function toItem(tool: NavTool, opts: BuildMenuOptions, pinned = false): MenuItem | null {
  if (tool.special === 'tasks') {
    if (pinned) {
      // Fixado fora do Board: vira um atalho para o mês, sem a árvore.
      if (!opts.tasksTo) return null
      return { id: tool.id, title: tool.title, icon: tool.icon, to: opts.tasksTo, pinned }
    }
    return tasksItem(tool, opts)
  }
  return {
    id: tool.id,
    title: tool.title,
    icon: tool.icon,
    to: tool.to,
    ...(pinned ? { pinned } : {}),
    ...(tool.exact ? { exact: true } : {}),
  }
}

function sectionOf(tool: NavTool, mode: ModeId): string {
  if (mode === 'marketing' && (tool.group === 'Marketing' || tool.section)) return tool.section ?? tool.group
  return tool.group
}

function sectionOrder(mode: ModeId): readonly string[] {
  if (mode === 'marketing') return [...MARKETING_GROUP_ORDER, MARKETING_SHORTCUTS_SECTION]
  if (mode === 'finance') return ['Financeiro', 'Pessoal']
  return GROUP_ORDER
}

/**
 * Monta o menu de um modo (M2): as seções padrão do modo, na ordem do
 * catálogo, e no fim "Fixados" com o que a pessoa fixou (na ordem em que
 * fixou; o que já é do modo, o que não existe mais e o que ela não pode
 * abrir ficam de fora). Seção sem item não aparece.
 *
 * Função PURA (testada em `scripts/harness/nav-catalog.test.mjs`).
 */
export function buildModeMenu(mode: ModeId, access: NavAccess, opts: BuildMenuOptions = {}): MenuSection[] {
  const defaults = defaultModeTools(mode, access)
  // No Marketing, o que vem de fora da ala entra no fim da seção (o Encurtador
  // depois de "UTMs e QR"); o catálogo lista as ferramentas gerais antes da ala.
  const ordered =
    mode === 'marketing'
      ? [...defaults.filter((t) => t.group === 'Marketing'), ...defaults.filter((t) => t.group !== 'Marketing')]
      : defaults
  const buckets = new Map<string, MenuItem[]>()
  for (const tool of ordered) {
    const item = toItem(tool, opts)
    if (!item) continue
    const name = sectionOf(tool, mode)
    if (!buckets.has(name)) buckets.set(name, [])
    buckets.get(name)!.push(item)
  }
  const order = sectionOrder(mode)
  const sections: MenuSection[] = [...buckets.entries()]
    .sort(([a], [b]) => rank(order, a) - rank(order, b))
    .map(([name, items]) => ({ name, items }))

  const defaultIds = new Set(defaults.map((t) => t.id))
  const seen = new Set<string>()
  const pinned: MenuItem[] = []
  for (const id of opts.pins ?? []) {
    if (seen.has(id) || defaultIds.has(id)) continue
    seen.add(id)
    const tool = toolById(id)
    if (!tool || tool.modeEntry || !canUseTool(tool, access)) continue
    const item = toItem(tool, opts, true)
    if (item) pinned.push(item)
  }
  if (pinned.length) sections.push({ name: PINS_SECTION, items: pinned, pins: true })
  return sections
}

function rank(order: readonly string[], name: string): number {
  const i = order.indexOf(name)
  return i === -1 ? order.length : i
}

/** Itens do menu sem a árvore (rail do Focus, barra do Canvas, celular). */
export function flatMenuItems(sections: readonly MenuSection[]): MenuItem[] {
  return sections.flatMap((s) => s.items)
}

/**
 * Menu do Financeiro na moldura de quem só tem a ala (`MarketingOnlyShell`,
 * spec central/14, T2.8): o mesmo `buildModeMenu('finance')` das outras
 * molduras, com o acesso de quem não tem empresa. Sai Visão geral,
 * Lançamentos e Orçamento (as telas do livro, que já abrem no Marketing das
 * marcas dela); Horas, Notas fiscais, Configurações e "Minhas notas fiscais"
 * pedem papel ou empresa. Só rotas `/financeiro`: a moldura não abre outras.
 *
 * Função PURA (testada em `scripts/harness/nav-catalog.test.mjs`).
 */
export function marketingOnlyFinanceMenu(finance: NavFinanceAccess | null | undefined): MenuItem[] {
  if (!finance?.available) return []
  return flatMenuItems(buildModeMenu('finance', { ...NO_ACCESS, finance })).filter(
    (i) => !!i.to && (i.to === '/financeiro' || i.to.startsWith('/financeiro/')),
  )
}

// ─── Rótulos (breadcrumb do CommandShell e título da barra do Focus) ─────────

/**
 * Telas que existem e não estão no menu, com o mesmo rótulo de antes. O ícone
 * é o da seção "Aberto agora" (spec central/15, D1); `/modos` não tem moldura.
 */
const OFF_MENU_LABELS: { prefix: string; label: string; icon: LucideIcon | null }[] = [
  { prefix: '/settings', label: 'Configurações', icon: Settings },
  { prefix: '/protecao', label: 'Proteção do cronômetro', icon: ShieldCheck },
  { prefix: '/repos', label: 'Repositórios', icon: FolderGit2 },
  { prefix: '/modos', label: 'Escolher modo', icon: null },
]

/**
 * Ferramenta dona do caminho: igual, ou o mais longo que é prefixo dele
 * (`/financeiro/notas/abc` é de Notas fiscais, não da Visão geral). Tarefas e
 * relatório pertencem a Tarefas.
 */
export function toolForPath(path: string): NavTool | null {
  if (path === '/') return toolById('dashboard') ?? null
  if (path.startsWith('/tasks/') || path.startsWith('/relatorio/')) return toolById('tasks') ?? null
  let best: NavTool | null = null
  for (const tool of NAV_TOOLS) {
    if (tool.special || tool.modeEntry || tool.searchOnly || tool.group === 'Marketing') continue
    if (path === tool.to || path.startsWith(`${tool.to}/`)) {
      if (!best || tool.to.length > best.to.length) best = tool
    }
  }
  return best
}

function offMenuEntry(path: string) {
  return OFF_MENU_LABELS.find((i) => path === i.prefix || path.startsWith(`${i.prefix}/`)) ?? null
}

/** Rótulo de uma tela fora do catálogo (Configurações, Proteção, Repositórios). */
export function offMenuLabel(path: string): string | null {
  return offMenuEntry(path)?.label ?? null
}

// ─── "Aberto agora" (spec central/15, D1) ────────────────────────────────────

/** A tela aberta quando ela não está no menu do modo da aba. */
export interface OpenNowItem {
  /** Id estável (o da ferramenta, ou `off-<rota>` para tela fora do catálogo). */
  id: string
  title: string
  icon: LucideIcon
  /** Ferramenta do catálogo que dá para fixar neste modo; `null` = só mostra (Configurações). */
  pinId: string | null
}

/**
 * A tela aberta está fora do menu do modo (D1): quem está no Marketing e abre
 * Agendamentos pelo lançador continua no Marketing, e o topo do menu mostra
 * "Aberto agora" com a tela acesa e o "Fixar neste modo". O modo não muda.
 *
 * - `/` e as rotas donas de modo (`/marketing/**`, `/financeiro/**`) ficam de
 *   fora: elas já têm regra (a casa e o modo dono).
 * - Rota sem item no catálogo nem rótulo próprio (`/activity/:id`, 404) fica
 *   sem a seção.
 * - "Está no menu" é o menu padrão do modo mais os fixados válidos, a mesma
 *   regra do `buildModeMenu` (sem esperar os trimestres: Tarefas no Board não
 *   pisca como "Aberto agora" enquanto a lista chega).
 * - Fixar só vale para ferramenta que a pessoa pode abrir e que o menu aceita
 *   (sem entrada de modo, sem item escondido). Configurações e as outras telas
 *   fora do catálogo aparecem sem o botão.
 *
 * Função PURA (testada em `scripts/harness/nav-catalog.test.mjs`).
 */
export function openNowFor(path: string, mode: ModeId, access: NavAccess, pins: readonly string[] = []): OpenNowItem | null {
  if (path === '/' || ownerModeOf(path)) return null
  const tool = toolForPath(path)
  if (tool) {
    const usable = canUseTool(tool, access) && !tool.modeEntry && !tool.searchOnly
    if (usable && (isDefaultInMode(tool.id, mode, access) || pins.includes(tool.id))) return null
    // O que a pessoa não pode abrir pelo menu (item escondido, como o
    // Calendário) aparece aceso, mas sem "Fixar": fixar não teria efeito.
    return { id: tool.id, title: tool.crumb ?? tool.title, icon: tool.icon, pinId: usable ? tool.id : null }
  }
  const off = offMenuEntry(path)
  if (!off?.icon) return null
  return { id: `off${off.prefix.replace(/\//g, '-')}`, title: off.label, icon: off.icon, pinId: null }
}
