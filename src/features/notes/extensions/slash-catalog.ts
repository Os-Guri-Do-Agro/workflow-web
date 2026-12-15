/**
 * Catálogo do menu "/" (spec notas-v2, item 1): grupos, sinônimos em
 * português, descrição curta e atalho. Puro (sem ícone de componente e sem
 * editor) para a busca ser testada fora do Vue; o que cada item FAZ mora em
 * `slash-command.ts`, pelo mesmo `id`.
 */

export type SlashGroup = 'Básico' | 'Listas' | 'Mídia' | 'Blocos' | 'Nevo'

export const SLASH_GROUPS: readonly SlashGroup[] = ['Básico', 'Listas', 'Mídia', 'Blocos', 'Nevo']

export interface SlashCatalogItem {
  id: string
  title: string
  description: string
  group: SlashGroup
  /** Nome do ícone lucide (resolvido no componente). */
  icon: string
  /** Sinônimos de busca, sem acento. */
  keywords: string[]
  /** Atalho de digitação ou de teclado, mostrado à direita. */
  shortcut?: string
  /** Só aparece quando a busca acha (variações: tons do destaque, fórmula em linha). */
  searchOnly?: boolean
}

export const SLASH_CATALOG: readonly SlashCatalogItem[] = [
  // Básico
  { id: 'paragraph', title: 'Texto', description: 'Parágrafo simples', group: 'Básico', icon: 'Pilcrow', keywords: ['texto', 'paragrafo', 'normal', 'p'], shortcut: 'Ctrl+Alt+0' },
  { id: 'h1', title: 'Título 1', description: 'Seção grande', group: 'Básico', icon: 'Heading1', keywords: ['titulo', 'cabecalho', 'heading', 'h1', 'secao'], shortcut: '#' },
  { id: 'h2', title: 'Título 2', description: 'Seção média', group: 'Básico', icon: 'Heading2', keywords: ['titulo', 'cabecalho', 'heading', 'h2', 'subtitulo'], shortcut: '##' },
  { id: 'h3', title: 'Título 3', description: 'Subseção', group: 'Básico', icon: 'Heading3', keywords: ['titulo', 'cabecalho', 'heading', 'h3'], shortcut: '###' },
  { id: 'blockquote', title: 'Citação', description: 'Trecho de outra pessoa', group: 'Básico', icon: 'Quote', keywords: ['citacao', 'quote', 'aspas', 'trecho'], shortcut: '>' },
  { id: 'horizontalRule', title: 'Divisória', description: 'Linha entre seções', group: 'Básico', icon: 'Minus', keywords: ['divisoria', 'linha', 'separador', 'hr', 'divisor'], shortcut: '---' },
  { id: 'today', title: 'Data de hoje', description: 'Escreve a data de hoje', group: 'Básico', icon: 'CalendarDays', keywords: ['data', 'hoje', 'dia', 'agora', 'date', 'today'] },
  { id: 'emoji', title: 'Emoji', description: 'Procure pelo nome', group: 'Básico', icon: 'Smile', keywords: ['emoji', 'emoticon', 'carinha', 'icone'], shortcut: ':' },

  // Listas
  { id: 'bulletList', title: 'Lista', description: 'Lista com marcadores', group: 'Listas', icon: 'List', keywords: ['lista', 'bullet', 'topicos', 'marcadores', 'ul'], shortcut: '-' },
  { id: 'orderedList', title: 'Lista numerada', description: 'Itens em ordem', group: 'Listas', icon: 'ListOrdered', keywords: ['lista', 'numerada', 'ordenada', 'numeros', 'ol', 'passos'], shortcut: '1.' },
  { id: 'taskList', title: 'Lista de tarefas', description: 'Caixas para marcar', group: 'Listas', icon: 'ListChecks', keywords: ['tarefa', 'todo', 'to-do', 'checklist', 'check', 'pendencia', 'caixa', 'afazeres'], shortcut: '[]' },

  // Mídia
  { id: 'image', title: 'Imagem', description: 'Do computador, vai para o Drive', group: 'Mídia', icon: 'Image', keywords: ['imagem', 'foto', 'print', 'figura', 'upload', 'captura'] },
  { id: 'imageUrl', title: 'Imagem por link', description: 'Endereço de uma imagem na web', group: 'Mídia', icon: 'ImageUp', keywords: ['imagem', 'url', 'link', 'endereco'], searchOnly: true },
  { id: 'file', title: 'Arquivo', description: 'PDF, planilha ou outro arquivo', group: 'Mídia', icon: 'Paperclip', keywords: ['arquivo', 'anexo', 'anexar', 'pdf', 'documento', 'planilha', 'upload'] },
  { id: 'video', title: 'Vídeo', description: 'YouTube ou Loom por link', group: 'Mídia', icon: 'Video', keywords: ['video', 'youtube', 'yt', 'loom', 'filme', 'embed', 'incorporar'] },

  // Blocos
  { id: 'callout', title: 'Destaque', description: 'Caixa para chamar atenção', group: 'Blocos', icon: 'Info', keywords: ['destaque', 'callout', 'caixa', 'nota', 'observacao', 'importante'] },
  { id: 'callout-tip', title: 'Destaque: dica', description: 'Caixa verde', group: 'Blocos', icon: 'Lightbulb', keywords: ['dica', 'tip', 'sugestao'], searchOnly: true },
  { id: 'callout-warning', title: 'Destaque: atenção', description: 'Caixa âmbar', group: 'Blocos', icon: 'TriangleAlert', keywords: ['atencao', 'cuidado', 'aviso', 'warning', 'alerta'], searchOnly: true },
  { id: 'callout-danger', title: 'Destaque: perigo', description: 'Caixa vermelha', group: 'Blocos', icon: 'OctagonAlert', keywords: ['perigo', 'erro', 'danger', 'critico', 'risco'], searchOnly: true },
  { id: 'codeBlock', title: 'Bloco de código', description: 'Com linguagem e realce', group: 'Blocos', icon: 'Code2', keywords: ['codigo', 'code', 'snippet', 'programacao', 'script'], shortcut: '```' },
  { id: 'table', title: 'Tabela', description: '3 x 3 com cabeçalho', group: 'Blocos', icon: 'Table', keywords: ['tabela', 'grade', 'planilha', 'table', 'colunas'] },
  { id: 'details', title: 'Bloco recolhível', description: 'Conteúdo que abre e fecha', group: 'Blocos', icon: 'ChevronRight', keywords: ['recolhivel', 'toggle', 'details', 'sanfona', 'acordeao', 'esconder'] },
  { id: 'math', title: 'Fórmula', description: 'Equação em bloco (LaTeX)', group: 'Blocos', icon: 'Sigma', keywords: ['formula', 'equacao', 'matematica', 'latex', 'katex', 'math'], shortcut: '$$$' },
  { id: 'inlineMath', title: 'Fórmula em linha', description: 'Equação no meio do texto', group: 'Blocos', icon: 'Sigma', keywords: ['formula', 'equacao', 'latex', 'inline', 'linha'], shortcut: '$$', searchOnly: true },
  { id: 'toc', title: 'Sumário', description: 'Lista dos títulos da nota', group: 'Blocos', icon: 'ListTree', keywords: ['sumario', 'indice', 'toc', 'conteudo', 'topicos'] },

  // Nevo
  { id: 'mention', title: 'Mencionar pessoa', description: 'Alguém da empresa, sem aviso', group: 'Nevo', icon: 'AtSign', keywords: ['mencionar', 'mencao', 'pessoa', 'mention', 'arroba', 'alguem', 'colega'], shortcut: '@' },
  { id: 'taskLink', title: 'Link para tarefa', description: 'Tarefa do Nevo com o status', group: 'Nevo', icon: 'SquareCheck', keywords: ['tarefa', 'task', 'card', 'atividade', 'link'], shortcut: '#' },
  { id: 'noteLink', title: 'Link para nota', description: 'Outra nota sua', group: 'Nevo', icon: 'FileText', keywords: ['nota', 'link', 'pagina', 'wiki', 'referencia'], shortcut: '[[' },
]

const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')

const words = (text: string) => fold(text).split(/[^a-z0-9$#[\]-]+/).filter(Boolean)

/** Pontua um termo contra o item; 0 = não acha. */
function scoreTerm(item: SlashCatalogItem, term: string): number {
  const title = fold(item.title)
  if (title === term) return 120
  if (title.startsWith(term)) return 100
  if (words(item.title).some((w) => w.startsWith(term))) return 80
  if (item.keywords.some((k) => fold(k) === term)) return 70
  if (item.keywords.some((k) => fold(k).startsWith(term))) return 60
  if (title.includes(term)) return 40
  if (item.keywords.some((k) => fold(k).includes(term))) return 30
  if (fold(item.description).includes(term)) return 10
  return 0
}

/**
 * Itens do menu para a busca. Sem busca: o catálogo na ordem dos grupos, sem
 * as variações. Com busca: todos os termos precisam achar (E), ordenados pela
 * pontuação e, no empate, pela ordem do catálogo.
 */
export function searchSlash(query: string, catalog: readonly SlashCatalogItem[] = SLASH_CATALOG): SlashCatalogItem[] {
  const terms = fold(query.trim()).split(/\s+/).filter(Boolean)
  if (!terms.length) return catalog.filter((item) => !item.searchOnly)
  const scored: Array<{ item: SlashCatalogItem; score: number; order: number }> = []
  catalog.forEach((item, order) => {
    let score = 0
    for (const term of terms) {
      const s = scoreTerm(item, term)
      if (!s) return
      score += s
    }
    // Variação escondida só entra quando o nome ou um sinônimo bateu.
    if (item.searchOnly && score / terms.length < 30) return
    scored.push({ item, score, order })
  })
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.item)
}
