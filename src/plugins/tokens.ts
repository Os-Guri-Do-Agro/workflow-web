import { ref } from 'vue'
import { motionCssVars } from './motion'

export type ThemeName = 'dark' | 'light'
export type AccentName = 'teal' | 'neutral' | 'blue' | 'violet' | 'green' | 'orange' | 'pink'
export type Density = 'compact' | 'comfortable'
export type ShellVariant = 'command' | 'focus' | 'canvas'
/** Escala de fonte do app ("Aumento de fonte" — acessibilidade 50+). */
export type FontScale = 1 | 1.1 | 1.2 | 1.3

type TokenMap = Record<string, string>

const sharedRadiusAndShadow = {
  '--radius-sm': '6px',
  '--radius': '10px',
  '--radius-lg': '14px',
  '--radius-xl': '20px',
  // Raios de trabalho do board de tarefas (spec board-tarefas-redesign): 4px
  // para tag, badge e checkbox; 8px para coluna, menu e popover. O card usa
  // `--radius-sm` (6px). Ficam fora da escala acima porque ela é a das telas de
  // vitrine, e ferramenta densa com raio grande em tudo é o que lê como "IA".
  '--radius-xs': '4px',
  '--radius-md': '8px',
  // `--shadow-sm` é redefinida por tema logo abaixo: a mesma sombra suave que
  // funciona no claro desaparece sobre fundo escuro.
  '--shadow-sm': '0 1px 2px rgba(0,0,0,0.20)',
  // Movimento (spec central/09, X6): 120/200/320 ms, curva padrão e a de folha.
  // Fonte única em `plugins/motion.ts`, que o código (arrastar, Web Animations)
  // também lê. Os nomes antigos continuam: só os valores entraram na régua.
  ...motionCssVars,
  // Figtree (self-host via @fontsource-variable/figtree, importada no main.ts)
  // é a fonte do produto desde set/2026: o time achou a Geist pouco confortável
  // no board e escolheu a Figtree comparando as duas nos mesmos cards. É
  // variável 300–900, então os pesos intermediários (550/650…) renderizam
  // exatos. Inter fica de fallback enquanto a woff2 não chega.
  // `--font-family-user` é a escolha da pessoa em Configurações > Aparência
  // (applyFontFamily); sem escolha, vale a Figtree.
  '--font-family':
    'var(--font-family-user, "Figtree Variable", "Figtree", "Inter Variable", "Inter", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif)',
  '--font-mono':
    'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  // Cores fixas de identidade da marca (o mascote xícara). Não variam por tema:
  // são as mesmas do selo em `/brand/marca.svg`. Use quando um componente precisa
  // pintar algo "na cor da marca" (glow do launcher, realces de brand) sem hex solto.
  '--brand-body': '#FFDCB6',
  '--brand-ink': '#4B1B03',
  '--brand-accent': '#ED732A',
  // Tipografia ampliada (modo 50+ / leitura confortável). Escala junto via calc()
  // com --font-scale, aplicada em runtime por applyFontScale().
  '--text-body-large': 'calc(15px * var(--font-scale, 1))',
  '--text-title-large': 'calc(24px * var(--font-scale, 1))',
  // Scrim dos overlays (AppDialog/ConfirmDialog). Preto nos dois temas de
  // propósito: escurecer é o sinal universal de "modal na frente"; véu claro
  // sobre tema claro lê como tela desabilitada.
  '--scrim': 'rgba(0, 0, 0, 0.62)',
  // Metais do pódio (troféu e medalhas do ranking). Não variam por tema: ouro
  // é ouro no claro e no escuro. Cada metal tem três paradas (luz, corpo,
  // sombra) porque o volume vem do gradiente, não de brilho ao redor.
  '--metal-gold-hi': '#FFE9A8',
  '--metal-gold': '#E8B33C',
  '--metal-gold-lo': '#9C6A12',
  '--metal-silver-hi': '#F4F7FA',
  '--metal-silver': '#C2CBD6',
  '--metal-silver-lo': '#7E8894',
  '--metal-bronze-hi': '#F0C39A',
  // Um passo mais claro que o bronze "de catálogo" (#C58045): o número da
  // medalha em --brand-ink ficava em 4,49:1; aqui dá 4,76:1 (AA).
  '--metal-bronze': '#C9854A',
  '--metal-bronze-lo': '#7E4A1F',
}

/**
 * Paleta escura redesenhada por cálculo de contraste, não a olho.
 *
 * O que estava errado antes, medido: os degraus de superfície davam 1,05 de
 * razão entre vizinhos (o olho não vê abaixo de ~1,12), a borda ficava em
 * 1,23 contra a superfície (invisível) e `--text-2` para `--text-3` tinha 4%
 * de diferença. Sem degrau, sem borda e sem hierarquia de texto, a tela vira
 * uma massa preta chapada, que é exatamente a sensação de "feio".
 *
 * Critérios que a paleta nova cumpre (validados um a um):
 * - texto principal >= 12:1 sobre `--surface-2`, secundário >= 6:1,
 *   terciário >= 4,5:1 (piso AA) e meta >= 3:1;
 * - passos de texto perceptíveis (~1,6) e regulares entre si;
 * - borda >= 1,45 e borda forte >= 1,9 contra a superfície que separam.
 *
 * O leve viés azul é proposital: cinza neutro puro no escuro lê como "morto",
 * e alguns graus de temperatura dão profundidade sem virar tema colorido.
 */
const darkTokens: TokenMap = {
  ...sharedRadiusAndShadow,
  '--bg': '#111317',
  '--surface': '#181B21',
  '--surface-2': '#20242C',
  '--surface-3': '#2A2F39',
  '--border': 'rgba(230,238,250,0.14)',
  '--border-strong': 'rgba(230,238,250,0.24)',
  '--text': '#F0F3F7',
  '--text-2': 'rgba(240,243,247,0.78)',
  '--text-3': 'rgba(240,243,247,0.58)',
  '--text-4': 'rgba(240,243,247,0.42)',
  // Elevação: no escuro o que "levanta" um card é luz vindo de cima, não sombra
  // (sombra preta sobre fundo preto não aparece). O gradiente e o fio de luz na
  // borda superior fazem o papel que a sombra faz no tema claro.
  '--elev-1': 'linear-gradient(180deg, rgba(255,255,255,0.055) 0%, rgba(255,255,255,0.014) 42%, rgba(255,255,255,0) 100%)',
  '--elev-hi': 'rgba(255,255,255,0.10)',
  '--status-todo': '#2E90FA',
  '--status-prog': '#F79009',
  '--status-test': '#9E77ED',
  '--status-done': '#12B76A',
  '--status-block': '#F04438',
  '--success': '#12B76A',
  '--warn': '#F79009',
  '--err': '#F04438',
  '--info': '#2E90FA',
  // No escuro a sombra precisa ser mais profunda e mais espalhada que no claro:
  // sobre fundo já escuro, sombra fraca simplesmente não aparece, e sem ela
  // nada parece estar acima de nada.
  '--shadow-sm': '0 1px 2px rgba(0,0,0,0.40)',
  '--shadow': '0 10px 30px rgba(0,0,0,0.50)',
  '--shadow-overlay': '0 24px 64px rgba(0,0,0,0.60)',
  // Tons de identidade de PESSOA (avatares por iniciais). Dessaturados de
  // propósito: são tinta de fundo + cor de texto via color-mix, nunca cor de
  // status — saturação de status aqui viraria ruído semântico no card.
  '--avatar-1': '#8FA8E8',
  '--avatar-2': '#63C1B4',
  '--avatar-3': '#B39DE8',
  '--avatar-4': '#E0A1B8',
  '--avatar-5': '#D4B476',
  '--avatar-6': '#93C79C',
  // Board de tarefas (spec board-tarefas-redesign, D5 e D6). A coluna é um
  // poço um passo acima do fundo e abaixo do card; o card não tem sombra no
  // escuro (sombra preta sobre fundo preto não aparece), só um fio de 1px.
  '--surface-sunken': '#15171C',
  '--shadow-raised': '0 0 0 1px rgba(230,238,250,0.10)',
  // Status só no ícone de 14px. Família própria, e não `--status-*`, porque
  // aqui "A fazer" é NEUTRO e "Em andamento" é azul; os gráficos do Dashboard
  // continuam na paleta de `--status-*`. Todos passam 3:1 como objeto gráfico.
  '--task-status-todo': 'rgba(240,243,247,0.50)',
  '--task-status-prog': '#5B9BF8',
  '--task-status-test': '#A98BF0',
  // Revisados (aprovada, esperando subir): verde-azulado, entre o violeta do
  // teste e o verde do concluído (spec board-revisados-sinal-e-dialog, D6).
  '--task-status-review': '#2ED3B7',
  '--task-status-done': '#3CCB7F',
  // Sinal do teste: a bolinha do card em "Em teste" (D5). Cor chapada, nunca
  // brilho. Objeto gráfico de 10px: passa 3:1 sobre o card.
  '--test-signal-testing': '#53B1FD',
  '--test-signal-adjust': '#FDB022',
  '--test-signal-rejected': '#F97066',
  // No escuro o disco já contrasta sozinho; o anel só existe no claro.
  '--test-signal-ring': 'transparent',
  // Teste por plataforma (spec teste-por-plataforma, D9): o check marcado é
  // verde (o mesmo do Concluído), com fundo suave. Cor chapada, sem brilho.
  '--test-check-on': '#3CCB7F',
  '--test-check-on-bg': 'rgba(60,203,127,0.14)',
  '--test-check-on-border': 'rgba(60,203,127,0.42)',
  // Cor só onde muda decisão: prioridade Urgente/Alta e prazo vencido/perto.
  // São TEXTO de 12px, então passam AA (>= 4,5:1) sobre --surface e --surface-2.
  '--prio-urgent': '#F97066',
  '--prio-high': '#F79009',
  '--due-late': '#F97066',
  '--due-soon': '#F7B04B',
  // Sequência diária do Nevo (spec sequencia-diaria-nevo). Cor como sinal
  // chapado (número, anel, tinta de fundo), nunca brilho em volta. Os tons que
  // viram TEXTO (chama, níveis) passam AA sobre --surface: chama 8,2:1,
  // perfeito 10,6:1, níveis entre 7,4:1 e 10,6:1. `--streak-off` é a chama
  // apagada (ícone, não texto; 4,5:1) e `--streak-missed` é discreto de
  // propósito: dia perdido é informação, não alarme (o vermelho de --err
  // já significa "gravando" no timer).
  '--streak-flame': '#FF9A3D',
  '--streak-flame-soft': 'rgba(255,154,61,0.14)',
  '--streak-off': '#7C838F',
  '--streak-rest': '#8FA6C7',
  '--streak-perfect': '#F5C542',
  '--streak-missed': '#A98387',
  // Verde de "feito" da sequência: "Concluído!" em TEXTO e preenchimento
  // sólido com glifo na cor da superfície (check do dia garantido, selos das
  // trilhas, check das missões). No escuro é o próprio --success (5,9:1);
  // existe porque no claro o verde de --success dá só 2,4:1 como texto e 2,6:1
  // como objeto gráfico.
  '--streak-done': '#12B76A',
  // Níveis do mascote, na mesma família das chamas-cristal de cada nível
  // (seq-basico laranja, seq-disciplina laranja-dourado, seq-constancia azul,
  // seq-avancado roxo, seq-lendario dourado).
  '--tier-basico': '#FB923C',
  '--tier-progresso': '#F9A83B',
  '--tier-determinado': '#8EAEE0',
  '--tier-especialista': '#B89AF7',
  '--tier-lendario': '#F5C542',
  // Sombra de chão do mascote: neutra, mais densa no escuro pelo mesmo motivo
  // de --shadow (sombra fraca some sobre fundo escuro).
  '--nevo-floor': 'rgba(0,0,0,0.42)',
}

/**
 * Tema claro. O fundo é um cinza suave DE PROPÓSITO (não branco): com o app
 * inteiro branco, cards brancos somem no fundo e a tela vira uma folha chapada.
 * Medido (WCAG): card sobre fundo passou de 1,10 para 1,14 com o --bg atual —
 * separação visível sem escurecer a página. Os degraus de texto seguem os
 * mesmos pisos do tema escuro (texto principal 18:1, secundário 7,2:1,
 * meta 4,7:1 sobre --surface-2 — todos acima do AA).
 */
const lightTokens: TokenMap = {
  ...sharedRadiusAndShadow,
  '--bg': '#F0F0F2',
  '--surface': '#FFFFFF',
  '--surface-2': '#F6F6F8',
  '--surface-3': '#ECECEF',
  '--border': 'rgba(11,11,12,0.08)',
  '--border-strong': 'rgba(11,11,12,0.16)',
  '--text': '#0B0B0C',
  '--text-2': 'rgba(11,11,12,0.70)',
  '--text-3': 'rgba(11,11,12,0.70)',
  '--text-4': 'rgba(11,11,12,0.58)',
  '--status-todo': '#2E90FA',
  '--status-prog': '#F79009',
  '--status-test': '#9E77ED',
  '--status-done': '#12B76A',
  '--status-block': '#F04438',
  '--success': '#12B76A',
  '--warn': '#F79009',
  '--err': '#F04438',
  '--info': '#2E90FA',
  // No claro a superfície já é branca: a elevação vem da sombra, então o
  // gradiente é quase imperceptível e serve só para tirar o aspecto chapado.
  '--elev-1': 'linear-gradient(180deg, rgba(255,255,255,0.9) 0%, rgba(11,11,12,0.012) 100%)',
  '--elev-hi': 'rgba(255,255,255,0.9)',
  '--shadow': '0 6px 18px rgba(0,0,0,0.08)',
  '--shadow-overlay': '0 12px 32px rgba(0,0,0,0.14)',
  // Tons de identidade de pessoa — versão escura dos mesmos 6 matizes do tema
  // dark (texto legível sobre a tinta clara; ver comentário lá).
  '--avatar-1': '#3E63B8',
  '--avatar-2': '#0F8177',
  '--avatar-3': '#6D4FC1',
  '--avatar-4': '#B34A6E',
  '--avatar-5': '#96690F',
  '--avatar-6': '#35793F',
  // Board de tarefas: ver o comentário no tema escuro. No claro o card é
  // branco com a sombra `raised` do Atlassian (sem borda) sobre o poço cinza.
  '--surface-sunken': '#E9E9EC',
  '--shadow-raised': '0 1px 1px rgba(30,31,33,0.20), 0 0 1px rgba(30,31,33,0.30)',
  '--task-status-todo': 'rgba(11,11,12,0.45)',
  '--task-status-prog': '#2563EB',
  '--task-status-test': '#7C3AED',
  '--task-status-review': '#0E9384',
  '--task-status-done': '#15803D',
  // Amarelo sobre branco não passa 3:1 nem como objeto: o anel escuro fino dá
  // o contorno, e o miolo continua amarelo (é a cor que o time pediu).
  '--test-signal-testing': '#1570EF',
  '--test-signal-adjust': '#FDB022',
  '--test-signal-rejected': '#D92D20',
  '--test-signal-ring': 'rgba(16,24,40,0.32)',
  // Check marcado: o verde do Concluído passa 5:1 sobre branco como ícone.
  '--test-check-on': '#15803D',
  '--test-check-on-bg': 'rgba(21,128,61,0.09)',
  '--test-check-on-border': 'rgba(21,128,61,0.38)',
  // O laranja e o vermelho de --warn/--err dão 2,2:1 e 3,6:1 sobre branco:
  // não servem como texto. Estes passam AA (4,8:1 a 5,6:1).
  '--prio-urgent': '#D92D20',
  '--prio-high': '#B54708',
  '--due-late': '#D92D20',
  '--due-soon': '#B54708',
  // Sequência diária: versão escura dos mesmos matizes do tema dark, porque o
  // laranja da marca (--brand-accent) dá só 3:1 sobre branco. Os tons que viram
  // texto também precisam passar sobre a TINTA do próprio tom (cartão do nível
  // atual, selo, "Dia perfeito!", "Faltam N dias" no cartão do próximo marco,
  // topo aceso do popover), não só sobre --surface: com a chama em #C2410C e o
  // dourado em #9A5B06 esses casos davam 4,2 a 4,5:1. Um passo mais escuros,
  // o pior caso medido (tinta de até 16% e --surface-3, também no Modo XP) fica
  // em 4,6:1. Sobre --surface: chama 6,1:1, dourado 6,3:1, níveis de 6,1 a 7,1:1.
  '--streak-flame': '#AF3A0A',
  '--streak-flame-soft': 'rgba(234,88,12,0.10)',
  '--streak-off': '#878D97',
  '--streak-rest': '#4F6485',
  '--streak-perfect': '#8C5205',
  '--streak-missed': '#A86A70',
  '--streak-done': '#067647',
  '--tier-basico': '#AF3A0A',
  '--tier-progresso': '#9F4807',
  '--tier-determinado': '#3B5B9A',
  '--tier-especialista': '#6D28D9',
  '--tier-lendario': '#8C5205',
  '--nevo-floor': 'rgba(11,11,12,0.16)',
}

export const themeTokens: Record<ThemeName, TokenMap> = {
  dark: darkTokens,
  light: lightTokens,
}

export const accents: Record<AccentName, { dark: string; light: string }> = {
  /*
   * Teal é o acento padrão por eliminação, não por gosto: as cinco cores de
   * status já ocupam azul (a fazer), laranja (em andamento), violeta (em teste),
   * verde (concluído) e vermelho (bloqueado). Qualquer acento nessas famílias
   * competiria com o significado de status dentro do mesmo card. Teal fica de
   * fora dessa lista e ainda é a cor da seta na marca Stack Roads.
   */
  teal: { dark: '#2DD4BF', light: '#0D9488' },
  // O neutro do escuro acompanha a temperatura da paleta: branco puro sobre
  // superfície levemente azulada lê como um remendo amarelado.
  neutral: { dark: '#E6ECF5', light: '#0B0B0C' },
  blue: { dark: '#60A5FA', light: '#2563EB' },
  violet: { dark: '#A78BFA', light: '#7C3AED' },
  green: { dark: '#34D399', light: '#059669' },
  orange: { dark: '#FB923C', light: '#EA580C' },
  pink: { dark: '#F472B6', light: '#DB2777' },
}

const accentForeground: Record<ThemeName, string> = {
  dark: '#0A0C11',
  light: '#FFFFFF',
}

/**
 * Paleta das tags da atividade, exposta como `--tag-<chave>`.
 *
 * Mora aqui, e não num `.vue`, pelo mesmo motivo do resto: hex em componente
 * quebra num dos temas. A tag guarda no banco só a CHAVE (`blue`, `amber`), e a
 * tradução para cor acontece por tema, exatamente como os acentos acima. Tom
 * mais claro no escuro, mais escuro no claro, para o texto do chip continuar
 * legível sobre a superfície nos dois lados.
 *
 * A lista de chaves precisa bater com `TAG_COLOR_KEYS` de
 * `workflow-api/src/tag/tag.constants.ts`: chave que existe só de um lado vira
 * tag sem cor.
 */
export const tagColors: Record<string, { dark: string; light: string }> = {
  slate: { dark: '#94A3B8', light: '#475569' },
  blue: { dark: '#60A5FA', light: '#2563EB' },
  cyan: { dark: '#22D3EE', light: '#0E7490' },
  teal: { dark: '#2DD4BF', light: '#0D9488' },
  green: { dark: '#34D399', light: '#047857' },
  lime: { dark: '#A3E635', light: '#4D7C0F' },
  amber: { dark: '#FBBF24', light: '#B45309' },
  orange: { dark: '#FB923C', light: '#C2410C' },
  red: { dark: '#F87171', light: '#DC2626' },
  pink: { dark: '#F472B6', light: '#DB2777' },
  purple: { dark: '#C084FC', light: '#7E22CE' },
  indigo: { dark: '#818CF8', light: '#4F46E5' },
}

export const vuetifyThemeColors = {
  dark: {
    // primary = cor de AÇÃO (azul). Antes apontava para --surface, o que deixava
    // todo componente Vuetify com color="primary" invisível (superfície sobre superfície).
    primary: accents.blue.dark,
    secondary: darkTokens['--text'],
    background: darkTokens['--bg'],
    surface: darkTokens['--surface-2'],
    error: darkTokens['--err'],
    info: darkTokens['--info'],
    success: darkTokens['--success'],
    warning: darkTokens['--warn'],
    'primary-lighten': '#B0B0B0',
    'secondary-lighten': '#424242',
  },
  light: {
    // primary = cor de AÇÃO (azul). Ver comentário no tema dark.
    primary: accents.blue.light,
    secondary: lightTokens['--text'],
    background: lightTokens['--bg'],
    surface: lightTokens['--surface-2'],
    error: lightTokens['--err'],
    info: lightTokens['--info'],
    success: lightTokens['--success'],
    warning: lightTokens['--warn'],
    'primary-lighten': '#616161',
    'secondary-lighten': '#D0D0D0',
  },
} as const

function hexToRgbTriple(hex: string): string {
  const h = hex.replace('#', '')
  const r = parseInt(h.slice(0, 2), 16)
  const g = parseInt(h.slice(2, 4), 16)
  const b = parseInt(h.slice(4, 6), 16)
  return `${r},${g},${b}`
}

/**
 * Aplica a escala de fonte global ("Aumento de fonte" — acessibilidade 50+).
 *
 * Expõe `--font-scale` no `:root` (consumido por `--text-body-large` e
 * `--text-title-large` via `calc()`) e ajusta o `font-size` raiz, de modo que
 * qualquer dimensão em `rem` e os tokens tipográficos cresçam juntos em runtime,
 * sem reload. `1` = tamanho padrão; `1.3` = 30% maior.
 */
export function applyFontScale(scale: FontScale = 1): void {
  const root = document.documentElement
  root.style.setProperty('--font-scale', String(scale))
  // 16px é o tamanho raiz padrão dos browsers; escalamos a partir dele.
  root.style.fontSize = `${16 * scale}px`
  root.setAttribute('data-font-scale', String(scale))
}

// ── Fonte do app (spec v2-mobile-e-home, T2) ─────────────────────────────────

export type FontFamilyName = 'figtree' | 'plex' | 'source' | 'atkinson' | 'system'

export interface FontFamilyOption {
  value: FontFamilyName
  label: string
  /** Por que escolher esta, em uma linha. */
  desc: string
  /** Pilha CSS. `null` = a padrão do token (Figtree). */
  stack: string | null
  /** Carrega a woff2 sob demanda: só quem escolhe a fonte baixa a fonte. */
  load?: () => Promise<unknown>
}

const SYSTEM_STACK = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif'

/**
 * A Figtree segue padrão (escolhida pelo time em set/2026 comparando nos
 * mesmos cards). As outras existem para o time comparar no uso real antes de
 * trocar o padrão, como a memória do projeto pede para mudança de fonte.
 */
export const FONT_FAMILIES: readonly FontFamilyOption[] = [
  { value: 'figtree', label: 'Figtree', desc: 'A atual: redonda e leve.', stack: null },
  {
    value: 'plex',
    label: 'IBM Plex Sans',
    desc: 'Cara de ferramenta séria, desenho próprio.',
    stack: `"IBM Plex Sans Variable", "IBM Plex Sans", ${SYSTEM_STACK}`,
    load: () => import('@fontsource-variable/ibm-plex-sans'),
  },
  {
    value: 'source',
    label: 'Source Sans 3',
    desc: 'Neutra e confortável em texto pequeno.',
    stack: `"Source Sans 3 Variable", "Source Sans 3", ${SYSTEM_STACK}`,
    load: () => import('@fontsource-variable/source-sans-3'),
  },
  {
    value: 'atkinson',
    label: 'Atkinson Hyperlegible',
    desc: 'Feita para legibilidade máxima: 1, l e I não se confundem.',
    stack: `"Atkinson Hyperlegible Next Variable", "Atkinson Hyperlegible Next", ${SYSTEM_STACK}`,
    load: () => import('@fontsource-variable/atkinson-hyperlegible-next'),
  },
  {
    value: 'system',
    label: 'Do sistema',
    desc: 'A fonte do seu aparelho. Nada para baixar, a mais rápida no celular.',
    stack: SYSTEM_STACK,
  },
] as const

export function fontFamilyOption(name: FontFamilyName): FontFamilyOption {
  return FONT_FAMILIES.find((f) => f.value === name) ?? FONT_FAMILIES[0]!
}

/**
 * Aplica a fonte escolhida. A woff2 chega antes da troca (sem piscar para a
 * fonte do sistema no meio); se o download falhar, a pilha cai na do sistema.
 */
let fontRequest = 0

export async function applyFontFamily(name: FontFamilyName): Promise<void> {
  const option = fontFamilyOption(name)
  const root = document.documentElement
  // Trocas rápidas: só a última escolha vale, mesmo que um download antigo
  // termine depois dela.
  const request = ++fontRequest
  if (!option.stack) {
    root.style.removeProperty('--font-family-user')
    return
  }
  try {
    await option.load?.()
  } catch {
    // Sem a woff2, a própria pilha já termina na fonte do sistema.
  }
  if (request !== fontRequest) return
  root.style.setProperty('--font-family-user', option.stack)
}

/**
 * Modo Windows XP (easter egg). Liga/desliga o atributo `data-xp` no <html>;
 * as sobrescritas visuais vivem em `styles/xp.css` (tema Luna + wallpaper
 * Bliss). Convive com o tema normal: desligar volta exatamente ao que era.
 */
export function applyXpMode(on: boolean): void {
  const root = document.documentElement
  if (on) root.setAttribute('data-xp', 'true')
  else root.removeAttribute('data-xp')
}

/**
 * Lê uma CSS custom property, com cache.
 *
 * `getComputedStyle(document.documentElement)` FORÇA recálculo de estilo do
 * documento inteiro. Quem precisa da cor em runtime (canvas do echarts, favicon)
 * chamava isso a cada render — o dashboard fazia quinze dessas por passada.
 * O valor só muda em `applyThemeTokens`, que limpa o cache.
 */
const cacheDeTokens = new Map<string, string>()

/**
 * Versão reativa do tema/acento: incrementa a cada `applyThemeTokens`.
 *
 * Existe para quem resolve token→cor em runtime (canvas do ECharts) dentro de
 * `computed`: ler esta ref torna a repintura na troca de tema automática, em
 * vez de cada componente ter que lembrar do ritual `void theme.value`.
 * Consumida via `chartThemeDep()` de `plugins/echarts-theme.ts`.
 */
export const themeVersion = ref(0)

export function readToken(name: string, fallback = ''): string {
  if (typeof document === 'undefined') return fallback
  const hit = cacheDeTokens.get(name)
  if (hit !== undefined) return hit
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
  cacheDeTokens.set(name, v)
  return v
}

export function applyThemeTokens(theme: ThemeName, accent: AccentName = 'neutral'): void {
  // Quem resolve `var(--x)` para hex em runtime (canvas do echarts, favicon)
  // cacheia o valor, porque ler custom property força recálculo de estilo do
  // documento. Este é o único momento em que esses valores mudam.
  cacheDeTokens.clear()
  themeVersion.value++
  const root = document.documentElement
  const tokens = themeTokens[theme]
  for (const [key, value] of Object.entries(tokens)) {
    root.style.setProperty(key, value)
  }
  root.style.setProperty('--accent', accents[accent][theme])
  root.style.setProperty('--accent-fg', accentForeground[theme])
  // Tons derivados da cor escolhida em Configurações (spec
  // menu-enxuto-e-cor): o "tcham" da cor sem virar neon. O acento puro como
  // destaque de conteúdo berra no tema claro (teal e laranja sobre branco),
  // então: misturado ao texto para ícone e texto (`ink`, passa AA sobre o
  // `soft`), e em transparência baixa para fundo (`soft`, `wash`). Por
  // referência a `--accent`, acompanham o Modo XP e qualquer troca sem recalcular.
  root.style.setProperty('--accent-ink', 'color-mix(in srgb, var(--accent) 72%, var(--text))')
  root.style.setProperty('--accent-soft', 'color-mix(in srgb, var(--accent) 13%, transparent)')
  root.style.setProperty('--accent-wash', 'color-mix(in srgb, var(--accent) 6%, var(--surface))')
  for (const [key, pair] of Object.entries(tagColors)) {
    root.style.setProperty(`--tag-${key}`, pair[theme])
  }
  root.setAttribute('data-theme', theme)
  root.setAttribute('data-accent', accent)
  root.style.colorScheme = theme
  // Fundo do <html> antes do JS (index.html + public/theme-boot.js): acompanha a
  // troca de tema, senão a borda elástica da rolagem mostraria o tema da abertura.
  root.setAttribute('data-boot-theme', theme)
  // Barra do sistema e do app instalado no computador na cor do fundo do tema.
  // No celular o MobileShell troca em seguida pela cor do topo (rAF depois desta).
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', tokens['--bg'] ?? '')

  // Safety net: also write Vuetify's theme CSS vars on :root. Vuetify normally
  // scopes them under .v-application.v-theme--X, but if the theme swap on the
  // v-app class doesn't fire (e.g., initial mount, HMR edge case), these root-
  // level values ensure rgb(var(--v-theme-X)) references still track the theme.
  const vt = vuetifyThemeColors[theme] as Record<string, string | undefined>
  const vMap: Record<string, string | undefined> = {
    '--v-theme-primary': vt.primary,
    '--v-theme-secondary': vt.secondary,
    '--v-theme-background': vt.background,
    '--v-theme-surface': vt.surface,
    '--v-theme-error': vt.error,
    '--v-theme-info': vt.info,
    '--v-theme-success': vt.success,
    '--v-theme-warning': vt.warning,
    '--v-theme-on-background': vt.secondary,
    '--v-theme-on-surface': vt.secondary,
    // Texto sobre a nova primary azul: branco garante legibilidade dos botões primary.
    '--v-theme-on-primary': '#FFFFFF',
    '--v-theme-on-secondary': vt.primary,
  }
  for (const [key, value] of Object.entries(vMap)) {
    if (value) root.style.setProperty(key, hexToRgbTriple(value))
  }

  // Also force the Vuetify theme class on every .v-application wrapper.
  // Vuetify's reactive setter (theme.global.name.value) normally handles this,
  // but if it fails to propagate (timing / HMR / multiple instances), this
  // guarantees .v-theme--X matches the active theme so Vuetify components
  // repaint immediately...
  const apps = document.querySelectorAll('.v-application')
  apps.forEach((el) => {
    el.classList.remove('v-theme--dark', 'v-theme--light')
    el.classList.add(`v-theme--${theme}`)
  })
}
