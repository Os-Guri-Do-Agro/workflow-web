/**
 * Busca de emoji do ":" (spec notas-v2, item 4).
 *
 * A lista do `@tiptap/extension-emoji` só tem nomes em inglês ("heart",
 * "tada"). Quem escreve em português digita ":cora" e espera o coração: os
 * apelidos abaixo cobrem os emojis de trabalho mais usados. Sem acento e sem
 * caixa. Função pura: a lista entra por parâmetro (ela mora no pedaço pesado,
 * que desce sob demanda).
 */

export interface EmojiLike {
  emoji?: string
  name: string
  shortcodes: string[]
  tags: string[]
}

/** Apelido em português -> nome do emoji na lista. */
export const EMOJI_ALIASES_PT: Record<string, string> = {
  coracao: 'heart',
  amor: 'heart',
  fogo: 'fire',
  joinha: '+1',
  positivo: '+1',
  curti: '+1',
  festa: 'tada',
  parabens: 'tada',
  comemorar: 'partying_face',
  foguete: 'rocket',
  lancamento: 'rocket',
  alerta: 'warning',
  aviso: 'warning',
  atencao: 'warning',
  ideia: 'bulb',
  lampada: 'bulb',
  estrela: 'star',
  brilho: 'sparkles',
  olhos: 'eyes',
  pensando: 'thinking',
  duvida: 'thinking',
  chorando: 'sob',
  triste: 'cry',
  risada: 'joy',
  rindo: 'laughing',
  sorriso: 'smile',
  feliz: 'grin',
  obrigado: 'pray',
  obrigada: 'pray',
  por_favor: 'pray',
  palmas: 'clap',
  cem: '100',
  ampulheta: 'hourglass',
  calendario: 'calendar',
  data: 'date',
  alfinete: 'pushpin',
  fixar: 'pushpin',
  livro: 'book',
  livros: 'books',
  anotacao: 'memo',
  nota: 'memo',
  lapis: 'pencil2',
  dinheiro: 'moneybag',
  grana: 'money_with_wings',
  grafico: 'chart_with_upwards_trend',
  crescimento: 'chart_with_upwards_trend',
  barras: 'bar_chart',
  inseto: 'bug',
  erro: 'bug',
  ferramenta: 'wrench',
  conserto: 'wrench',
  cadeado: 'lock',
  chave: 'key',
  email: 'email',
  telefone: 'telephone',
  celular: 'iphone',
  casa: 'house',
  cafe: 'coffee',
  pizza: 'pizza',
  bolo: 'cake',
  aniversario: 'cake',
  sol: 'sunny',
  raio: 'zap',
  rapido: 'zap',
  nao: 'x',
  errado: 'x',
  feito: 'white_check_mark',
  pronto: 'white_check_mark',
  certo: 'heavy_check_mark',
  ok: 'ok_hand',
  pergunta: 'question',
  exclamacao: 'exclamation',
  vermelho: 'red_circle',
  verde: 'green_circle',
  amarelo: 'yellow_circle',
  seta: 'arrow_right',
  apontar: 'point_right',
  forca: 'muscle',
  tchau: 'wave',
  oi: 'wave',
  aceno: 'wave',
  nervoso: 'sweat_smile',
  bravo: 'rage',
  raiva: 'angry',
  sono: 'sleeping',
  oculos: 'sunglasses',
  apaixonado: 'heart_eyes',
  vergonha: 'see_no_evil',
  cerebro: 'brain',
  presente: 'gift',
  trofeu: 'trophy',
  vitoria: 'trophy',
  obra: 'construction',
  construcao: 'construction',
  proibido: 'no_entry',
  bloqueado: 'no_entry',
  pare: 'stop_sign',
  link: 'link',
  clipe: 'paperclip',
  anexo: 'paperclip',
  prancheta: 'clipboard',
  pasta: 'file_folder',
  despertador: 'alarm_clock',
  relogio: 'alarm_clock',
  cronometro: 'stopwatch',
  meta: 'dart',
  alvo: 'dart',
  maleta: 'briefcase',
  trabalho: 'briefcase',
  computador: 'computer',
  camera: 'camera',
  arte: 'art',
  aviao: 'airplane',
  viagem: 'airplane',
  cachorro: 'dog',
  gato: 'cat',
  abraco: 'hugs',
  maos: 'raised_hands',
  coracao_partido: 'broken_heart',
  explosao: 'boom',
  chegada: 'checkered_flag',
  fim: 'checkered_flag',
  dolar: 'dollar',
  dedos_cruzados: 'crossed_fingers',
  sorte: 'crossed_fingers',
  acordo: 'handshake',
  aperto_de_mao: 'handshake',
  sirene: 'rotating_light',
  urgente: 'rotating_light',
  conversa: 'speech_balloon',
  balao: 'speech_balloon',
  anuncio: 'mega',
  megafone: 'mega',
  sino: 'bell',
  mais: 'heavy_plus_sign',
}

/**
 * Caractere pronto para o texto: símbolo antigo do Unicode (❤, ☀, ✔) sem o
 * seletor de variação aparece em preto e branco em várias fontes; com U+FE0F
 * vira o emoji colorido.
 */
export function presentEmoji(char: string): string {
  const points = [...char]
  if (points.length !== 1) return char
  const code = char.codePointAt(0) ?? 0
  return code < 0x1f000 ? `${char}\uFE0F` : char
}

const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\s+/g, '_')

/** Até `limit` emojis para a busca, melhores primeiro. Sem busca, nada. */
export function searchEmojis<T extends EmojiLike>(query: string, list: readonly T[], limit = 8): T[] {
  const q = fold(query.trim())
  if (!q) return []
  const byName = new Map<string, T>()
  for (const item of list) {
    if (!item.emoji) continue
    byName.set(item.name, item)
    for (const code of item.shortcodes) if (!byName.has(code)) byName.set(code, item)
  }

  const scored = new Map<T, number>()
  const bump = (item: T | undefined, score: number) => {
    if (!item?.emoji) return
    if ((scored.get(item) ?? -1) < score) scored.set(item, score)
  }

  for (const [alias, name] of Object.entries(EMOJI_ALIASES_PT)) {
    if (alias === q) bump(byName.get(name), 120)
    else if (alias.startsWith(q)) bump(byName.get(name), 100 - Math.min(alias.length - q.length, 20))
  }
  for (const item of list) {
    if (!item.emoji) continue
    const codes = [item.name, ...item.shortcodes]
    if (codes.some((c) => c === q)) bump(item, 110)
    else if (codes.some((c) => c.startsWith(q))) bump(item, 80)
    else if (codes.some((c) => c.split('_').some((part) => part.startsWith(q)))) bump(item, 60)
    else if (item.tags.some((t) => t.startsWith(q))) bump(item, 40)
  }

  return [...scored.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([item]) => item)
}
