// Testes da montagem do menu por modo e papel (src/config/nav-catalog.ts,
// spec docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md, M1, M2 e M8).
//
// O front não tem vitest. Este roteiro compila o MÓDULO DE VERDADE com o
// esbuild do próprio projeto (alias `@` -> src) e roda com o `node:test`.
// O cliente HTTP (`service/api.ts`, puxado pela lista da ala) entra como um
// stub: aqui só a regra do menu interessa.
//
// O principal: o modo Tudo reproduz o menu de antes do catálogo item a item
// (a lista `MENU_DE_HOJE` abaixo é a do NavList de 10/12/2026), mais
// Marketing e Financeiro quando a pessoa tem acesso.
//
// v1.1 (acabamento): quem tem os modos (Tudo para todo mundo com empresa),
// escolha de verdade, último modo da aba nova (`tab-mode.ts`, com um
// navegador de mentira em memória), atalhos Alt+número e o texto das
// boas-vindas de cada modo.
//
// 10/12 (direção B na entrada): as linhas de cada cartão da escolha
// (`mode-context.ts`), só com números que existem e zero virando frase.
//
// Uso (de qualquer pasta):
//   node scripts/harness/nav-catalog.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

const stubApi = {
  name: 'stub-api',
  setup(build) {
    build.onResolve({ filter: /(^|\/)api$/ }, (args) =>
      args.importer.includes(`${path.sep}service${path.sep}`) || args.path === '@/service/api'
        ? { path: 'stub-api', namespace: 'stub' }
        : undefined,
    )
    build.onResolve({ filter: /session-hooks$/ }, () => ({ path: 'stub-hooks', namespace: 'stub' }))
    build.onLoad({ filter: /^stub-api$/, namespace: 'stub' }, () => ({
      contents: 'export default {}; export const apiBaseUrl = () => ""',
      loader: 'js',
    }))
    build.onLoad({ filter: /^stub-hooks$/, namespace: 'stub' }, () => ({
      contents: 'export const onSessionReset = () => () => {}',
      loader: 'js',
    }))
  },
}

async function loadModule(entry) {
  const out = await esbuild.build({
    entryPoints: [path.join(ROOT, entry)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    alias: { '@': path.join(ROOT, 'src') },
    plugins: [stubApi],
    loader: { '.css': 'empty' },
    define: {
      'import.meta.env': JSON.stringify({ VITE_CANVAS_ENABLED: 'false', VITE_SHOW_ALL_NAV: 'false' }),
      'process.env.NODE_ENV': '"production"',
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
    },
    logLevel: 'silent',
  })
  const code = out.outputFiles[0].text
  return import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))
}

// O `tab-mode.ts` lê o `sessionStorage` ao carregar e o token do `localStorage`:
// um navegador de mentira, em memória, antes de importar.
function memoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
  }
}
globalThis.window = { localStorage: memoryStorage(), sessionStorage: memoryStorage() }

const cat = await loadModule('src/config/nav-catalog.ts')
const { buildModeMenu, availableTools, searchableTools, toolForPath, isDefaultInMode, ownerModeOf, openNowFor, NAV_TOOLS, MODES } = cat
const hotkeys = await loadModule('src/features/modes/mode-hotkeys.ts')
const welcome = await loadModule('src/features/modes/mode-welcome.ts')
const tabMode = await loadModule('src/features/modes/tab-mode.ts')
const context = await loadModule('src/features/modes/mode-context.ts')

// ── Dados ───────────────────────────────────────────────────────────────────
const QUARTERS = [
  {
    id: 'q4',
    label: 'Q4',
    monthsLabel: 'Out-Nov-Dez',
    months: [
      { id: 'm10', name: 'Outubro' },
      { id: 'm11', name: 'Novembro' },
      { id: 'm12', name: 'Dezembro' },
    ],
  },
]
const group = (role, seeFinance = false) => ({
  id: 'g1',
  name: 'Grupo',
  role,
  title: null,
  marketingEnabled: true,
  brands: [],
  settings: {},
  permissions: { seeFinance, revealSecrets: false, approve: false, edit: false, manageMembers: false, ownerSettings: false },
})
const finance = (over = {}) => ({ available: true, hasRole: true, manager: true, marketing: true, bootstrap: false, ...over })

/** Nicolas: ADMIN de tudo, Dono da ala, gerente do financeiro. */
const ADMIN_TUDO = {
  activeRole: 'ADMIN',
  hasCompany: true,
  adminAnywhere: true,
  marketing: { role: 'OWNER', group: group('OWNER', true) },
  finance: finance(),
}
/** Luis: WORKER só de empresa (sem ala, sem financeiro). */
const WORKER = { activeRole: 'WORKER', hasCompany: true, adminAnywhere: false, marketing: null, finance: null }
/** Marcel: WORKER nas empresas e Editor na ala. */
const EDITOR = { ...WORKER, marketing: { role: 'EDITOR', group: group('EDITOR') } }

const opts = { quarters: QUARTERS, tasksTo: '/tasks/m12' }
const shape = (sections) => sections.map((s) => [s.name, s.items.map((i) => i.title)])

/**
 * O menu de 10/12/2026 (NavList antes do catálogo), para o ADMIN de tudo:
 * Calendário e Bug reports fora (nav-visibility), Canvas desligado.
 */
const MENU_DE_HOJE_ADMIN = [
  ['Trabalho', ['Dashboard', 'Board', 'Tarefas', 'Roadmap', 'Marketing']],
  ['Pessoal', ['Meu tempo', 'Notas', 'Agendamentos']],
  ['Empresa', ['Drive', 'Variáveis', 'Usuários']],
  ['Ferramentas', ['QR Codes', 'Encurtador', 'OCR Digital', 'Biblioteca', 'Acessos Públicos']],
]
const MENU_DE_HOJE_WORKER = [
  ['Trabalho', ['Dashboard', 'Board', 'Tarefas', 'Roadmap']],
  ['Pessoal', ['Meu tempo', 'Notas', 'Agendamentos']],
  ['Empresa', ['Drive', 'Variáveis']],
  ['Ferramentas', ['QR Codes', 'Encurtador', 'OCR Digital', 'Biblioteca']],
]

/** O de hoje mais o que a central acrescenta (Financeiro em Trabalho, Minhas notas fiscais em Pessoal). */
function withCentral(menu, { financeEntry }) {
  return menu.map(([name, items]) => {
    if (name === 'Trabalho' && financeEntry) return [name, [...items, 'Financeiro']]
    if (name === 'Pessoal') return [name, [...items, 'Minhas notas fiscais']]
    return [name, items]
  })
}

// ── Tudo = o menu de hoje ───────────────────────────────────────────────────
test('Tudo (ADMIN de tudo) reproduz o menu de hoje item a item, mais Financeiro e Minhas notas fiscais', () => {
  assert.deepEqual(shape(buildModeMenu('all', ADMIN_TUDO, opts)), withCentral(MENU_DE_HOJE_ADMIN, { financeEntry: true }))
})

test('Tudo (WORKER só de empresa) reproduz o menu de hoje, sem Usuários, Acessos Públicos, Marketing e Financeiro', () => {
  assert.deepEqual(shape(buildModeMenu('all', WORKER, opts)), withCentral(MENU_DE_HOJE_WORKER, { financeEntry: false }))
})

test('Tudo sem trimestres carregados: Tarefas some (como antes)', () => {
  const trabalho = buildModeMenu('all', WORKER, { quarters: [] })[0]
  assert.deepEqual(trabalho.items.map((i) => i.title), ['Dashboard', 'Board', 'Roadmap'])
})

test('Tarefas traz os trimestres, o relatório e os meses, como o NavList', () => {
  const tasks = buildModeMenu('all', WORKER, opts)[0].items.find((i) => i.id === 'tasks')
  assert.equal(tasks.to, '/tasks/m12')
  assert.equal(tasks.children[0].title, 'Q4 • Out-Nov-Dez')
  assert.deepEqual(
    tasks.children[0].children.map((c) => [c.title, c.to]),
    [
      ['Relatório Q4', '/relatorio/q4'],
      ['Outubro', '/tasks/m10'],
      ['Novembro', '/tasks/m11'],
      ['Dezembro', '/tasks/m12'],
    ],
  )
})

// ── Tarefas com ano (spec docs/specs/2026/q4/q4-3/tarefas-com-ano.md, D7) ──
const Q1_2027 = {
  id: 'q1-27',
  label: 'Q1',
  year: 2027,
  monthsLabel: 'Jan-Fev-Mar',
  months: [
    { id: 'jan27', name: 'Janeiro', number: 1, year: 2027 },
    { id: 'fev27', name: 'Fevereiro', number: 2, year: 2027 },
    { id: 'mar27', name: 'Março', number: 3, year: 2027 },
  ],
}

test('Tarefas no ano em vista fora do corrente: "Q1 2027 • Jan-Fev-Mar" e "Relatório Q1 2027"', () => {
  const tasks = buildModeMenu('all', WORKER, { quarters: [Q1_2027], tasksTo: '/tasks/m12', currentYear: 2026, taskYears: [2026, 2027] })[0].items.find(
    (i) => i.id === 'tasks',
  )
  assert.equal(tasks.yearPicker, true, 'dois anos: o seletor aparece')
  assert.equal(tasks.children[0].title, 'Q1 2027 • Jan-Fev-Mar')
  assert.deepEqual(
    tasks.children[0].children.map((c) => [c.title, c.to]),
    [
      ['Relatório Q1 2027', '/relatorio/q1-27'],
      ['Janeiro', '/tasks/jan27'],
      ['Fevereiro', '/tasks/fev27'],
      ['Março', '/tasks/mar27'],
    ],
  )
})

test('Tarefas no ano corrente: rótulos sem o ano, mesmo com o seletor', () => {
  const q4 = { ...QUARTERS[0], year: 2026 }
  const tasks = buildModeMenu('all', WORKER, { quarters: [q4], currentYear: 2026, taskYears: [2026, 2027] })[0].items.find(
    (i) => i.id === 'tasks',
  )
  assert.equal(tasks.children[0].title, 'Q4 • Out-Nov-Dez')
  assert.equal(tasks.children[0].children[0].title, 'Relatório Q4')
})

test('Tarefas com um ano só: sem seletor; ano escolhido carregando: a Tarefas fica com o seletor', () => {
  const one = buildModeMenu('all', WORKER, { ...opts, currentYear: 2026, taskYears: [2026] })[0].items.find((i) => i.id === 'tasks')
  assert.equal(one.yearPicker, undefined)
  const loading = buildModeMenu('all', WORKER, { quarters: [], tasksTo: '/tasks/m12', currentYear: 2026, taskYears: [2026, 2027] })[0]
  const tasks = loading.items.find((i) => i.id === 'tasks')
  assert.ok(tasks, 'a Tarefas não some enquanto o ano carrega')
  assert.equal(tasks.yearPicker, true)
  assert.deepEqual(tasks.children, [])
})

// ── Board, Marketing, Financeiro ────────────────────────────────────────────
test('Board: Trabalho e Pessoal do dia a dia, e o Drive em Fixados (padrão)', () => {
  const menu = buildModeMenu('board', WORKER, { ...opts, pins: ['drive'] })
  assert.deepEqual(shape(menu), [
    ['Trabalho', ['Dashboard', 'Board', 'Tarefas', 'Roadmap']],
    ['Pessoal', ['Meu tempo', 'Notas', 'Agendamentos', 'Minhas notas fiscais']],
    ['Fixados', ['Drive']],
  ])
  assert.equal(menu.at(-1).pins, true)
  assert.equal(menu.at(-1).items[0].pinned, true)
})

test('Fixados: na ordem em que foram fixados; repetido, inexistente, sem acesso e o que já é do modo ficam de fora', () => {
  const menu = buildModeMenu('board', WORKER, {
    ...opts,
    pins: ['qr', 'drive', 'qr', 'nada-disso', 'users', 'public-access', 'notes', 'mkt-approvals', 'fin-entries', 'marketing-area'],
  })
  assert.deepEqual(menu.at(-1).items.map((i) => i.id), ['qr', 'drive'])
})

test('Fixar Tarefas fora do Board vira um atalho para o mês (sem a árvore)', () => {
  const menu = buildModeMenu('marketing', EDITOR, { ...opts, pins: ['tasks'] })
  const pinned = menu.at(-1)
  assert.equal(pinned.name, 'Fixados')
  assert.deepEqual(pinned.items.map((i) => [i.title, i.to, !!i.children]), [['Tarefas', '/tasks/m12', false]])
})

test('Marketing (Dono): seções da ala agrupadas, sem o Financeiro (saiu da ala), e os atalhos embaixo', () => {
  assert.deepEqual(shape(buildModeMenu('marketing', ADMIN_TUDO, opts)), [
    ['Produção', ['Painel', 'Aprovações', 'Calendário', 'Ideias', 'Acervo']],
    ['Divulgação', ['Campanhas', 'UTMs e QR', 'Gráfica', 'Dados', 'Encurtador']],
    ['Eventos e dinheiro', ['Ativações', 'Parceiros']],
    ['Base', ['Links']],
    ['Atalhos', ['Meus avisos', 'Lixeira', 'Configurações']],
  ])
})

test('Encurtador (11/12): no Marketing em Divulgação e no Tudo em Ferramentas; fora do Board; sem "Aberto agora" no Marketing', () => {
  const div = buildModeMenu('marketing', EDITOR, opts).find((s) => s.name === 'Divulgação')
  assert.equal(div.items.at(-1).id, 'short-links')
  assert.equal(div.items.at(-1).to, '/links')
  const ferramentas = buildModeMenu('all', ADMIN_TUDO, opts).find((s) => s.name === 'Ferramentas')
  assert.ok(ferramentas.items.some((i) => i.id === 'short-links'))
  assert.ok(!cat.flatMenuItems(buildModeMenu('board', ADMIN_TUDO, opts)).some((i) => i.id === 'short-links'))
  assert.equal(cat.openNowFor('/links', 'marketing', EDITOR, []), null)
  assert.equal(cat.openNowFor('/links', 'board', EDITOR, [])?.pinId, 'short-links')
})

test('Marketing (Visualizador): sem a Lixeira (Editor em diante)', () => {
  const viewer = { ...WORKER, marketing: { role: 'VIEWER', group: group('VIEWER') } }
  const atalhos = buildModeMenu('marketing', viewer, opts).find((s) => s.name === 'Atalhos')
  assert.deepEqual(atalhos.items.map((i) => i.title), ['Meus avisos', 'Configurações'])
})

test('Marketing sem ala: menu vazio (o modo nem fica disponível)', () => {
  assert.deepEqual(buildModeMenu('marketing', WORKER, opts), [])
})

test('Financeiro: cada item com a regra de quem vê do épico (menu de 6, livro único)', () => {
  // Recorrentes e Ano viraram abas de Lançamentos e Orçamento (spec central/14, U11): fora do menu.
  // "Marketing" saiu (Parte 2): o gasto da ala é lançamento da empresa da marca (origem Marketing).
  const fin = shape(buildModeMenu('finance', ADMIN_TUDO, opts))
  assert.deepEqual(fin, [
    ['Financeiro', ['Visão geral', 'Lançamentos', 'Orçamento', 'Horas por empresa', 'Notas fiscais', 'Configurações']],
    ['Pessoal', ['Minhas notas fiscais']],
  ])
  assert.equal(fin[0][1].length, 6)
  const viewer = { ...WORKER, finance: finance({ manager: false, marketing: false }) }
  assert.deepEqual(shape(buildModeMenu('finance', viewer, opts))[0][1], ['Visão geral', 'Lançamentos', 'Orçamento', 'Horas por empresa'])
  // Só o financeiro da ala (T2.8): Visão geral, Lançamentos e Orçamento (já no Marketing das
  // marcas dele), sem Horas, Notas fiscais e Configurações.
  const alaOnly = { ...WORKER, finance: finance({ hasRole: false, manager: false, marketing: true }) }
  assert.deepEqual(shape(buildModeMenu('finance', alaOnly, opts))[0][1], ['Visão geral', 'Lançamentos', 'Orçamento'])
  // ADMIN que pode definir o primeiro responsável vê Configurações.
  const boot = { ...WORKER, finance: finance({ available: false, hasRole: false, manager: false, marketing: false, bootstrap: true }) }
  assert.deepEqual(availableTools(boot).filter((t) => t.group === 'Financeiro').map((t) => t.id), ['fin-settings'])
})

test('Recorrentes e Ano: fora do menu e do lançador, mas o Ctrl K acha e leva à aba', () => {
  const menu = shape(buildModeMenu('finance', ADMIN_TUDO, opts)).flatMap(([, items]) => items)
  assert.ok(!menu.includes('Recorrentes') && !menu.includes('Ano'))
  assert.ok(!availableTools(ADMIN_TUDO).some((t) => t.id === 'fin-recurring' || t.id === 'fin-year'))
  const found = new Map(searchableTools(ADMIN_TUDO).map((t) => [t.id, t.to]))
  assert.equal(found.get('fin-recurring'), '/financeiro/lancamentos?aba=recorrentes')
  assert.equal(found.get('fin-year'), '/financeiro/orcamento?aba=ano')
  // Quem não tem papel no financeiro não acha as abas.
  assert.ok(!searchableTools(WORKER).some((t) => t.id === 'fin-recurring' || t.id === 'fin-year'))
  // O breadcrumb segue o item de menu da tela, nunca o atalho da aba.
  assert.equal(toolForPath('/financeiro/lancamentos')?.title, 'Lançamentos')
  assert.equal(toolForPath('/financeiro/orcamento')?.title, 'Orçamento')
  // Quem só tem a ala acha as abas também (o livro único abre para ele).
  const alaOnly = { ...WORKER, finance: finance({ hasRole: false, manager: false, marketing: true }) }
  const ala = new Map(searchableTools(alaOnly).map((t) => [t.id, t.to]))
  assert.equal(ala.get('fin-recurring'), '/financeiro/lancamentos?aba=recorrentes')
  assert.equal(ala.get('fin-year'), '/financeiro/orcamento?aba=ano')
})

test('Gastos de marketing: atalho só da busca (o id antigo fica, o fixado de antes e a moldura da ala seguem)', () => {
  const menu = shape(buildModeMenu('finance', ADMIN_TUDO, opts)).flatMap(([, items]) => items)
  assert.ok(!menu.includes('Marketing') && !menu.includes('Gastos de marketing'))
  assert.ok(!availableTools(ADMIN_TUDO).some((t) => t.id === 'fin-marketing'))
  const tool = searchableTools(ADMIN_TUDO).find((t) => t.id === 'fin-marketing')
  assert.equal(tool?.to, '/financeiro/lancamentos?origem=marketing')
  assert.equal(tool?.searchOnly, true)
  // Sem a ala, a busca não acha (a origem Marketing segue no filtro da tela).
  const semAla = { ...WORKER, finance: finance({ marketing: false }) }
  assert.ok(!searchableTools(semAla).some((t) => t.id === 'fin-marketing'))
  // Fixado de antes (`fin-marketing` no modo Board) abre a tela única.
  const pinned = buildModeMenu('board', ADMIN_TUDO, { ...opts, pins: ['fin-marketing'] }).at(-1)
  assert.deepEqual(pinned.items.map((i) => [i.id, i.to]), [['fin-marketing', '/financeiro/lancamentos?origem=marketing']])
})

test('Moldura de quem só tem a ala: o Financeiro tem Visão geral, Lançamentos e Orçamento (as mesmas rotas)', () => {
  const { marketingOnlyFinanceMenu } = cat
  const ala = finance({ hasRole: false, manager: false, marketing: true })
  assert.deepEqual(
    marketingOnlyFinanceMenu(ala).map((i) => [i.id, i.title, i.to]),
    [
      ['fin-overview', 'Visão geral', '/financeiro'],
      ['fin-entries', 'Lançamentos', '/financeiro/lancamentos'],
      ['fin-budget', 'Orçamento', '/financeiro/orcamento'],
    ],
  )
  // Sem o módulo (ou sem resposta do /finance/me), nada; e nunca Horas, Notas, Configurações ou Minhas notas.
  assert.deepEqual(marketingOnlyFinanceMenu(null), [])
  assert.deepEqual(marketingOnlyFinanceMenu(finance({ available: false })), [])
  const ids = marketingOnlyFinanceMenu(finance({ bootstrap: true })).map((i) => i.id)
  assert.ok(!ids.includes('my-fiscal-notes'), 'Minhas notas fiscais pede empresa')
  assert.ok(ids.every((id) => (cat.toolById(id)?.to ?? '').startsWith('/financeiro')))
})

// ── Lançador, Ctrl K, breadcrumb, rota dona ─────────────────────────────────
test('Lançador e Ctrl K: todas as ferramentas que a pessoa pode abrir, sem as entradas de modo e sem as escondidas', () => {
  const ids = availableTools(ADMIN_TUDO).map((t) => t.id)
  for (const id of ['drive', 'qr', 'mkt-approvals', 'fin-notes', 'my-fiscal-notes', 'public-access', 'users']) {
    assert.ok(ids.includes(id), id)
  }
  for (const id of ['marketing-area', 'finance-area', 'calendar', 'bug-reports', 'canvas', 'mkt-finance']) {
    assert.ok(!ids.includes(id), id)
  }
  const worker = availableTools(WORKER).map((t) => t.id)
  assert.ok(!worker.includes('users') && !worker.includes('public-access') && !worker.some((id) => id.startsWith('mkt-')))
})

test('Fixar não duplica: o que já é do modo não ganha alfinete', () => {
  assert.equal(isDefaultInMode('notes', 'board', WORKER), true)
  assert.equal(isDefaultInMode('drive', 'board', WORKER), false)
  assert.equal(isDefaultInMode('drive', 'all', WORKER), true)
  assert.equal(isDefaultInMode('mkt-approvals', 'marketing', EDITOR), true)
})

test('Ids estáveis e únicos, no formato que a API aceita (^[a-z0-9-]{1,40}$)', () => {
  const ids = NAV_TOOLS.map((t) => t.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.match(id, /^[a-z0-9-]{1,40}$/)
})

test('Breadcrumb pelo catálogo: o rótulo do menu, o mais longo que é prefixo e as rotas do financeiro', () => {
  const label = (p) => toolForPath(p)?.title ?? null
  assert.equal(label('/'), 'Dashboard')
  assert.equal(label('/time'), 'Meu tempo')
  assert.equal(label('/notes/abc'), 'Notas')
  assert.equal(label('/tasks/m12'), 'Tarefas')
  assert.equal(label('/relatorio/q4'), 'Tarefas')
  assert.equal(label('/recursos'), 'Biblioteca')
  assert.equal(label('/financeiro'), 'Visão geral')
  assert.equal(label('/financeiro/notas'), 'Notas fiscais')
  // `/financeiro/marketing` só redireciona (spec central/14): o breadcrumb fica na Visão geral, sem item próprio.
  assert.equal(label('/financeiro/marketing'), 'Visão geral')
  assert.equal(label('/notas-fiscais'), 'Minhas notas fiscais')
  assert.equal(label('/settings'), null)
})

// ── "Aberto agora" (spec central/15, D1) ────────────────────────────────────
test('Aberto agora: tela fora do menu do modo aparece com "Fixar"; dentro do menu (padrão ou fixada), não', () => {
  const ag = openNowFor('/agendamentos', 'marketing', EDITOR)
  assert.deepEqual([ag.id, ag.title, ag.pinId], ['booking', 'Agendamentos', 'booking'])
  assert.equal(openNowFor('/dashboard', 'finance', ADMIN_TUDO)?.id, 'dashboard')
  assert.equal(openNowFor('/dashboard', 'marketing', EDITOR)?.pinId, 'dashboard')
  // Já é do menu do modo.
  assert.equal(openNowFor('/agendamentos', 'board', WORKER), null)
  assert.equal(openNowFor('/drive/pasta', 'all', WORKER), null)
  assert.equal(openNowFor('/notas-fiscais', 'finance', ADMIN_TUDO), null)
  // Fixada neste modo: está no menu (Fixados).
  assert.equal(openNowFor('/agendamentos', 'marketing', EDITOR, ['booking']), null)
  // Fixada em OUTRO modo não conta.
  assert.equal(openNowFor('/qr', 'board', WORKER, [])?.pinId, 'qr')
  // Tarefas no Board não pisca enquanto os trimestres chegam (regra do catálogo, não da árvore).
  assert.equal(openNowFor('/tasks/m12', 'board', WORKER), null)
  assert.equal(openNowFor('/relatorio/q4', 'board', WORKER), null)
  assert.equal(openNowFor('/tasks/m12', 'marketing', EDITOR)?.pinId, 'tasks')
})

test('Aberto agora: casa, rotas donas e rota sem item ficam de fora; Configurações e escondidos acendem sem "Fixar"', () => {
  assert.equal(openNowFor('/', 'marketing', EDITOR), null)
  assert.equal(openNowFor('/marketing/aprovacoes', 'board', EDITOR), null)
  assert.equal(openNowFor('/financeiro/lancamentos', 'board', ADMIN_TUDO), null)
  assert.equal(openNowFor('/activity/abc', 'marketing', EDITOR), null)
  assert.equal(openNowFor('/nao-existe', 'board', WORKER), null)
  const cfg = openNowFor('/settings', 'board', WORKER)
  assert.deepEqual([cfg.id, cfg.title, cfg.pinId], ['off-settings', 'Configurações', null])
  assert.equal(openNowFor('/settings', 'all', ADMIN_TUDO)?.title, 'Configurações')
  // Calendário está fora de todo menu (nav-visibility): acende, mas fixar não teria efeito.
  const cal = openNowFor('/calendar', 'all', WORKER)
  assert.deepEqual([cal.id, cal.pinId], ['calendar', null])
  // Sem o papel (Usuários é só ADMIN): sem "Fixar".
  assert.equal(openNowFor('/company-users', 'board', WORKER)?.pinId, null)
  for (const p of ['/settings', '/protecao', '/repos/x', '/agendamentos', '/dashboard']) {
    const item = openNowFor(p, 'marketing', EDITOR)
    assert.ok(item && !item.title.includes('—') && typeof item.icon === 'function', p)
  }
})

test('Rota dona do modo (épico D3)', () => {
  assert.equal(ownerModeOf('/marketing'), 'marketing')
  assert.equal(ownerModeOf('/marketing/cards/x'), 'marketing')
  assert.equal(ownerModeOf('/financeiro/lancamentos'), 'finance')
  assert.equal(ownerModeOf('/notas-fiscais'), null)
  assert.equal(ownerModeOf('/marketingx'), null)
  assert.equal(ownerModeOf('/board'), null)
  assert.deepEqual(Object.keys(MODES), ['board', 'marketing', 'finance', 'all'])
})

// ── v1.1: Tudo para todo mundo com empresa, escolha de verdade ──────────────
test('Modos: quem tem empresa tem Board e Tudo; ala e financeiro por acesso; sem empresa, nunca Board nem Tudo', () => {
  const { modesAvailable } = cat
  const m = (company, marketing, finance) => modesAvailable({ company, marketing, finance })
  assert.deepEqual(m(true, false, false), ['board', 'all'])
  assert.deepEqual(m(true, true, false), ['board', 'marketing', 'all'])
  assert.deepEqual(m(true, true, true), ['board', 'marketing', 'finance', 'all'])
  assert.deepEqual(m(false, true, false), ['marketing'])
  assert.deepEqual(m(false, true, true), ['marketing', 'finance'])
  assert.deepEqual(m(false, false, false), [])
})

test('Escolha de verdade: 2 ou mais modos além do Tudo (Board e Tudo sozinhos não são escolha)', () => {
  const { hasRealChoice } = cat
  assert.equal(hasRealChoice(['board', 'all']), false)
  assert.equal(hasRealChoice(['marketing']), false)
  assert.equal(hasRealChoice(['board', 'marketing', 'all']), true)
  assert.equal(hasRealChoice(['marketing', 'finance']), true)
})

test('Aba nova sem escolha: o último modo usado, se ainda existe; senão o Board; sem empresa, o primeiro', () => {
  const { lastOrDefaultMode } = cat
  assert.equal(lastOrDefaultMode(['board', 'all'], 'all'), 'all')
  assert.equal(lastOrDefaultMode(['board', 'all'], 'marketing'), 'board')
  assert.equal(lastOrDefaultMode(['board', 'all'], null), 'board')
  assert.equal(lastOrDefaultMode(['marketing'], null), 'marketing')
})

// ── v1.1: o guard da aba nova (tab-mode.ts) ─────────────────────────────────
const b64url = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
const tokenFor = (companies) =>
  `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: 'u-luis', name: 'Luis Teste', exp: Math.floor(Date.now() / 1000) + 3600, companies })}.assinatura`
const LUIS = [{ companyId: 'c1', role: 'WORKER' }]

function freshTab({ companies = LUIS, cache = null } = {}) {
  window.localStorage.clear()
  window.sessionStorage.clear()
  window.localStorage.setItem('token', tokenFor(companies))
  if (cache) window.localStorage.setItem(tabMode.PREFS_CACHE_KEY, JSON.stringify(cache))
  // `writeTabMode` só avisa quando muda: zera o estado em memória da aba.
  tabMode.tabMode.value = null
}
const cacheOf = (prefs, avail = { marketing: false, finance: false }, availKnown = true) => ({
  userId: 'u-luis',
  prefs: { default: null, remember: false, last: null, pins: {}, seen: [], ...prefs },
  avail,
  availKnown,
  mkt: null,
  fin: null,
})
const home = { path: '/', query: {}, hash: '' }

test('Guard: só Board e Tudo (cópia sabe) entra direto no ÚLTIMO modo, sem a escolha; sem último, no Board', () => {
  freshTab({ cache: cacheOf({ last: 'all' }) })
  assert.deepEqual(tabMode.decideHome(home), { kind: 'pass' })
  assert.equal(tabMode.readTabMode(), 'all')
  freshTab({ cache: cacheOf({ last: null }) })
  assert.equal(tabMode.willChooseMode('/', '', ''), false)
  assert.deepEqual(tabMode.decideHome(home), { kind: 'pass' })
  assert.equal(tabMode.readTabMode(), 'board')
})

test('Guard: primeira entrada (sem cópia) vai para a escolha decidir; com escolha de verdade também', () => {
  freshTab()
  assert.equal(tabMode.willChooseMode('/', '', ''), true)
  assert.deepEqual(tabMode.decideHome(home), { kind: 'choose' })
  freshTab({ cache: cacheOf({ last: 'all' }, { marketing: true, finance: false }) })
  assert.deepEqual(tabMode.decideHome(home), { kind: 'choose' })
  // A cópia de antes da resposta (availKnown falso) não pula a escolha.
  freshTab({ cache: cacheOf({ last: 'all' }, { marketing: false, finance: false }, false) })
  assert.deepEqual(tabMode.decideHome(home), { kind: 'choose' })
})

test('Guard: link profundo numa aba sem modo de quem só tem Board e Tudo abre no último modo', () => {
  freshTab({ cache: cacheOf({ last: 'all' }) })
  tabMode.ensureTabMode()
  assert.equal(tabMode.readTabMode(), 'all')
  // Com escolha de verdade continua o Board (o padrão do épico).
  freshTab({ cache: cacheOf({ last: 'all' }, { marketing: true, finance: false }) })
  tabMode.ensureTabMode()
  assert.equal(tabMode.readTabMode(), 'board')
})

test('Cópia local: "seen" só com modos conhecidos e sem repetir', () => {
  freshTab({ cache: cacheOf({ seen: ['board', 'tudo', 'board', 'all'] }) })
  assert.deepEqual(tabMode.readPrefsCache('u-luis').prefs.seen, ['board', 'all'])
  assert.deepEqual(tabMode.cleanSeen('board'), [])
})

// ── v1.1: atalhos Alt+número ────────────────────────────────────────────────
test('Atalhos: Alt+1 Board, Alt+2 Marketing, Alt+3 Financeiro, Alt+0 Tudo (tecla física, teclado numérico também)', () => {
  const { modeForHotkeyCode } = cat
  assert.equal(modeForHotkeyCode('Digit1'), 'board')
  assert.equal(modeForHotkeyCode('Numpad2'), 'marketing')
  assert.equal(modeForHotkeyCode('Digit3'), 'finance')
  assert.equal(modeForHotkeyCode('Digit0'), 'all')
  assert.equal(modeForHotkeyCode('Digit4'), null)
  assert.equal(modeForHotkeyCode('KeyA'), null)
  assert.equal(hotkeys.hotkeyLabel('board', false), 'Alt+1')
  assert.equal(hotkeys.hotkeyLabel('all', true), '⌥0')
})

test('Atalhos: só os modos que a pessoa tem, nunca com Ctrl (AltGr), Shift ou Cmd, nem digitando', () => {
  const ev = (over = {}) => ({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, code: 'Digit2', target: { tagName: 'BODY' }, ...over })
  const { modeFromKeyEvent } = hotkeys
  const all = ['board', 'marketing', 'all']
  assert.equal(modeFromKeyEvent(ev(), all), 'marketing')
  assert.equal(modeFromKeyEvent(ev(), ['board', 'all']), null)
  assert.equal(modeFromKeyEvent(ev({ code: 'Digit0' }), ['board', 'all']), 'all')
  assert.equal(modeFromKeyEvent(ev({ ctrlKey: true }), all), null)
  assert.equal(modeFromKeyEvent(ev({ shiftKey: true }), all), null)
  assert.equal(modeFromKeyEvent(ev({ metaKey: true }), all), null)
  assert.equal(modeFromKeyEvent(ev({ altKey: false }), all), null)
  assert.equal(modeFromKeyEvent(ev({ repeat: true }), all), null)
  assert.equal(modeFromKeyEvent(ev({ target: { tagName: 'INPUT', type: 'text' } }), all), null)
  assert.equal(modeFromKeyEvent(ev({ target: { tagName: 'INPUT', type: 'search' } }), all), null)
  assert.equal(modeFromKeyEvent(ev({ target: { tagName: 'TEXTAREA' } }), all), null)
  assert.equal(modeFromKeyEvent(ev({ target: { tagName: 'DIV', isContentEditable: true } }), all), null)
  assert.equal(modeFromKeyEvent(ev({ target: { tagName: 'INPUT', type: 'checkbox' } }), all), 'marketing')
  assert.equal(modeFromKeyEvent(ev({ target: { tagName: 'BUTTON' } }), all), 'marketing')
})

// ── v1.1: boas-vindas ───────────────────────────────────────────────────────
test('Boas-vindas: título e duas linhas por modo, sem travessão, com o atalho do outro modo', () => {
  const hotkey = (m) => hotkeys.hotkeyLabel(m, false)
  for (const mode of ['board', 'marketing', 'finance', 'all']) {
    const copy = welcome.welcomeCopy(mode, { finance: null, hotkey })
    assert.equal(copy.lines.length, 2, mode)
    assert.ok(copy.title.length > 0, mode)
    for (const text of [copy.title, ...copy.lines]) assert.ok(!text.includes('—'), `${mode}: ${text}`)
  }
  assert.match(welcome.welcomeCopy('board', { finance: null, hotkey }).lines[1], /modo Tudo \(Alt\+0\)\.$/)
  assert.match(welcome.welcomeCopy('all', { finance: null, hotkey }).lines[1], /Board no topo \(Alt\+1\)/)
  // No celular (sem teclado) o texto não cita atalho.
  for (const mode of ['board', 'all']) {
    assert.ok(!/Alt|⌥/.test(welcome.welcomeCopy(mode, { finance: null, hotkey: null }).lines[1]), mode)
  }
  assert.equal(welcome.welcomeCopy('marketing', { finance: null, hotkey }).title, 'Você está no Nevo Marketing')
})

test('Boas-vindas compactas (spec central/15, D5): frase curta por modo e papel, sem atalho e sem travessão, numa linha de celular', () => {
  const hotkey = (m) => hotkeys.hotkeyLabel(m, false)
  const fins = [null, finance(), finance({ manager: false, marketing: false }), finance({ hasRole: false, manager: false, marketing: true })]
  for (const mode of ['board', 'marketing', 'finance', 'all']) {
    for (const fin of fins) {
      for (const hk of [hotkey, null]) {
        const { short } = welcome.welcomeCopy(mode, { finance: fin, hotkey: hk })
        assert.ok(short.length > 0 && short.length <= 44, `${mode}: "${short}" (${short.length})`)
        assert.ok(!/Alt|⌥|—/.test(short), `${mode}: ${short}`)
      }
    }
  }
  assert.equal(welcome.welcomeCopy('finance', { finance: finance(), hotkey }).short, 'Lançamentos, orçamento e notas da equipe.')
})

test('Boas-vindas do Financeiro conforme o papel: quem confere notas, quem lê, quem só vê o da ala', () => {
  const hotkey = (m) => hotkeys.hotkeyLabel(m, false)
  const line = (fin) => welcome.welcomeCopy('finance', { finance: fin, hotkey }).lines[0]
  assert.match(line(finance()), /notas da equipe para conferir e pagar/)
  assert.match(line(finance({ manager: false, marketing: false })), /resumo do ano/)
  assert.match(line(finance({ hasRole: false, manager: false, marketing: true })), /financeiro da ala Marketing/)
})

// ── Escolha na entrada (direção B, 10/12): o que espera em cada modo ────────
test('Linhas da escolha: Board pelo modes-summary, atrasado primeiro, zero vira frase', () => {
  const text = (lines) => (lines ?? []).map(context.lineText)
  assert.equal(context.boardLines(null), null)
  assert.deepEqual(text(context.boardLines({ dueToday: 4, overdue: 2 })), ['2 tarefas atrasadas', '4 para hoje'])
  assert.equal(context.boardLines({ dueToday: 4, overdue: 2 })[0].tone, 'alert')
  assert.deepEqual(text(context.boardLines({ dueToday: 1, overdue: 0 })), ['1 tarefa para hoje', 'Nada atrasado'])
  assert.deepEqual(text(context.boardLines({ dueToday: 0, overdue: 1 })), ['1 tarefa atrasada'])
  assert.deepEqual(text(context.boardLines({ dueToday: 0, overdue: 0 })), ['Tudo em dia'])
  // Nenhuma linha diz "0 alguma coisa".
  for (const [d, o] of [[0, 0], [3, 0], [0, 3]]) {
    for (const t of text(context.boardLines({ dueToday: d, overdue: o }))) assert.ok(!/^0 /.test(t), t)
  }
})

test('Linhas da escolha: Marketing (quem aprova, quem não aprova, ainda sem resposta)', () => {
  const text = (lines) => (lines ?? []).map(context.lineText)
  assert.equal(context.marketingLines(undefined, 'blurb'), null)
  assert.deepEqual(text(context.marketingLines(null, 'Aprovações, calendário e acervo')), ['Aprovações, calendário e acervo'])
  assert.deepEqual(text(context.marketingLines({ awaitingMyApproval: 5, canApprove: false }, 'X')), ['X'])
  assert.deepEqual(text(context.marketingLines({ awaitingMyApproval: 1, canApprove: true }, 'X')), ['1 peça esperando sua aprovação'])
  assert.deepEqual(text(context.marketingLines({ awaitingMyApproval: 3, canApprove: true }, 'X')), ['3 peças esperando sua aprovação'])
  assert.deepEqual(text(context.marketingLines({ awaitingMyApproval: 0, canApprove: true }, 'X')), ['Nada para aprovar'])
})

test('Linhas da escolha: Financeiro pelos badges do /finance/me, no máximo 3, por urgência', () => {
  const text = (lines) => (lines ?? []).map(context.lineText)
  const b = (o = {}) => ({ notesToReview: 0, payablesDueToday: 0, payablesOverdue: 0, myNotesMissing: 0, ...o })
  const dez = new Date(2026, 11, 10)
  assert.equal(context.financeLines(null), null)
  assert.deepEqual(text(context.financeLines(b(), true, dez)), ['Tudo em dia'])
  assert.deepEqual(text(context.financeLines(b({ notesToReview: 2 }), true, dez)), ['2 notas para conferir', 'Nenhuma conta atrasada'])
  // Quem só envia nota não tem contas a pagar: nada de "Nenhuma conta atrasada".
  assert.deepEqual(text(context.financeLines(b({ myNotesMissing: 1 }), false, dez)), ['Sua nota de novembro não foi enviada'])
  assert.deepEqual(text(context.financeLines(b({ myNotesMissing: 2 }), false, dez)), ['2 notas suas não enviadas'])
  const busy = context.financeLines(b({ payablesOverdue: 1, notesToReview: 3, payablesDueToday: 2, myNotesMissing: 1 }), true, dez)
  assert.deepEqual(text(busy), ['1 conta atrasada', '3 notas para conferir', '2 contas vencem hoje'])
  assert.equal(busy[0].tone, 'alert')
  assert.equal(busy.length, context.MAX_CONTEXT_LINES)
  assert.deepEqual(text(context.financeLines(b({ payablesDueToday: 1 }), true, dez)), ['1 conta vence hoje', 'Nenhuma conta atrasada'])
})

test('Linhas da escolha: modeLines junta as fontes; Tudo sempre tem a sua linha', () => {
  const text = (lines) => (lines ?? []).map(context.lineText)
  const data = { summary: null, finance: null, financeLedger: false, marketingFallback: 'Aprovações, calendário e acervo' }
  // API fora do ar: Board, Marketing e Financeiro sem linha (o cartão continua), Tudo com a dele.
  assert.equal(context.modeLines('board', data), null)
  assert.equal(context.modeLines('marketing', data), null)
  assert.equal(context.modeLines('finance', data), null)
  assert.deepEqual(text(context.modeLines('all', data)), ['Todas as ferramentas'])
  const full = { ...data, summary: { board: { dueToday: 0, overdue: 0 }, marketing: null } }
  assert.deepEqual(text(context.modeLines('board', full)), ['Tudo em dia'])
  assert.deepEqual(text(context.modeLines('marketing', full)), ['Aprovações, calendário e acervo'])
  for (const m of ['board', 'marketing', 'finance', 'all']) {
    for (const t of text(context.modeLines(m, { ...full, finance: { notesToReview: 1, payablesDueToday: 0, payablesOverdue: 0, myNotesMissing: 0 } }))) {
      assert.ok(!t.includes('—'), `${m}: ${t}`)
    }
  }
})
