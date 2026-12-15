/**
 * "O que há de novo" (botão ao lado do sino, no topo).
 *
 * REGRA: toda publicação que muda algo que a pessoa VÊ ganha uma entrada aqui,
 * no TOPO da lista, antes do push. O texto é para quem usa o Nevo, não para
 * dev: o que mudou, onde achar e como usar, em 1 a 3 frases por item. Sem
 * jargão e sem travessão. Correção invisível pode ir sem entrada.
 *
 * `id` é a chave do "já vi" (`localStorage` `whatsNew.seen`): nunca reaproveite
 * nem troque o id de uma entrada publicada. Formato: `AAAA-MM-DD` mais um
 * sufixo quando houver duas no mesmo dia.
 *
 * Funções puras no fim (testadas em `scripts/harness/whats-new.test.mjs`).
 */

export type ReleaseKind = 'novo' | 'melhoria' | 'correcao'

export interface ReleaseItem {
  title: string
  text: string
  kind: ReleaseKind
  /** Rota do Nevo para "Abrir" (sem domínio). */
  to?: string
  /** Rótulo do link; padrão "Abrir". */
  cta?: string
}

export interface Release {
  id: string
  /** AAAA-MM-DD */
  date: string
  title: string
  summary?: string
  items: ReleaseItem[]
}

export const KIND_LABEL: Record<ReleaseKind, string> = {
  novo: 'Novo',
  melhoria: 'Melhoria',
  correcao: 'Correção',
}

/** Da mais nova para a mais antiga. */
export const RELEASES: Release[] = [
  {
    id: '2026-12-15',
    date: '2026-12-15',
    title: 'Notas novas, tarefas com ano e comentários formatados',
    items: [
      {
        kind: 'novo',
        title: 'Notas: escrever ficou muito melhor',
        text: 'Digite "/" para inserir qualquer coisa (lista de tarefas, destaque, tabela, código, vídeo, fórmula, sumário). Use @ para citar uma pessoa, # para ligar uma tarefa do Nevo e [[ para ligar outra nota. Cole markdown e ele vira texto formatado; cole ou arraste uma imagem e ela sobe sozinha. Ctrl+F busca e troca dentro da nota.',
        to: '/notes',
      },
      {
        kind: 'novo',
        title: 'Notas: achar e organizar',
        text: 'Ctrl+P vai para qualquer nota buscando no título e no texto. Cada nota guarda o histórico de versões (menu ..., Histórico de versões) e mostra no fim quem a menciona. Apagar manda para a Lixeira, que guarda por 30 dias. "Nova nota" tem modelos (reunião, 1:1, spec, retrospectiva, deploy, diário), e dá para importar .md e .docx arrastando para a lista.',
        to: '/notes',
      },
      {
        kind: 'novo',
        title: 'Tarefas com ano: 2027 já está aqui',
        text: 'No menu, em Tarefas, escolha o ano (2026 ou 2027) e veja os trimestres daquele ano. O quadro mostra "Janeiro de 2027" no título e as setas passam de dezembro para janeiro do ano seguinte. Mover uma tarefa para outro ano leva o prazo junto, com o ano certo.',
      },
      {
        kind: 'correcao',
        title: 'Planejamento de janeiro no ano certo',
        text: 'As tarefas que estavam em Janeiro como planejamento do ano que vem foram para Janeiro de 2027, e os prazos que tinham ficado em 31/01/2026 passaram para 31/01/2027.',
      },
      {
        kind: 'correcao',
        title: 'Comentários aparecem formatados',
        text: 'Os comentários que apareciam com códigos como <p> e <strong> agora mostram o texto como foi escrito, com negrito, listas e links. Vale também para o sino e as notificações no celular.',
      },
      {
        kind: 'novo',
        title: 'O que há de novo',
        text: 'Este botão, ao lado do sino, conta tudo o que muda no Nevo, sempre que sai algo novo. O ponto verde avisa quando tem novidade que você ainda não viu.',
      },
    ],
  },
  {
    id: '2026-12-11',
    date: '2026-12-11',
    title: 'Assistente que faz, planilhas com todos os meses e o Encurtador de volta',
    items: [
      {
        kind: 'novo',
        title: 'O assistente agora age',
        text: 'Peça "cria uma tarefa pra revisar o contrato na sexta, pro Marcel", "melhora a descrição desta tarefa" ou "encurta este link". Ele monta um cartão para você conferir e só grava quando você confirma. Também tira dúvidas de como usar qualquer tela do Nevo.',
        cta: 'Abra pelo mascote no canto ou Ctrl I',
      },
      {
        kind: 'novo',
        title: 'Planilhas com todos os meses',
        text: 'No Financeiro, o botão Excel ganhou "Todos os meses": um resumo mês a mês com entradas, saídas, saldo acumulado e quanto subiu ou caiu, mais as abas por categoria, por empresa e orçado x realizado. Vale em Lançamentos, Horas, Orçamento (aba Ano) e Notas fiscais.',
        to: '/financeiro/lancamentos',
      },
      {
        kind: 'correcao',
        title: 'Encurtador de volta ao Marketing',
        text: 'Fica em Marketing, Divulgação. Cole o link gerado no Campaign URL Builder do Google e cada utm_ vai sozinho para o seu campo.',
        to: '/links',
      },
    ],
  },
  {
    id: '2026-12-11-acabamento',
    date: '2026-12-11',
    title: 'Acabamento geral',
    items: [
      {
        kind: 'melhoria',
        title: 'Campos de data novos',
        text: 'Dá para digitar "15/12" e o ano entra sozinho. O calendário tem atalhos (Hoje, Amanhã, Próxima segunda) e no celular abre numa folha de baixo.',
      },
      {
        kind: 'novo',
        title: 'Aberto agora e Fixar neste modo',
        text: 'Abriu uma tela que não está no menu do modo? Ela aparece no topo do menu, com o botão para fixar ali.',
      },
      {
        kind: 'melhoria',
        title: 'Financeiro no celular e erros que explicam',
        text: 'A lista de lançamentos aparece primeiro no celular, o orçamento ficou mais limpo e as telas dizem a causa real de um erro (não existe, sem acesso ou sem conexão).',
      },
    ],
  },
  {
    id: '2026-12-10',
    date: '2026-12-10',
    title: 'O Nevo virou uma central de ferramentas',
    items: [
      {
        kind: 'novo',
        title: 'Modos: Board, Marketing, Financeiro e Tudo',
        text: 'Cada modo mostra só o menu daquele trabalho. Troque pelo seletor no topo ou com Alt+1, Alt+2, Alt+3 e Alt+0, e fixe no menu as ferramentas que você usa.',
      },
      {
        kind: 'novo',
        title: 'Financeiro',
        text: 'Lançamentos, recorrentes, orçamento, horas por empresa e notas fiscais num lugar só, com cada empresa no seu papel de acesso.',
        to: '/financeiro',
      },
      {
        kind: 'novo',
        title: 'Minhas notas fiscais',
        text: 'Envie a sua nota para a empresa direto no Nevo. Ela lê o PDF ou o XML sozinha, confere com o combinado e avisa o financeiro.',
        to: '/notas-fiscais',
      },
      {
        kind: 'novo',
        title: 'Agendamento como o Calendly',
        text: 'Sua página pública de horários com Google Meet, vários tipos de reunião, limite por dia e lembretes. Também marca reunião com o time no horário livre de todos.',
        to: '/agendamentos',
      },
      {
        kind: 'novo',
        title: 'Hoje e comentários novos',
        text: 'A tela inicial mostra o que precisa de você agora. Nos comentários, dá para responder, mencionar com @, editar e reagir.',
        to: '/',
      },
    ],
  },
]

/** Id da entrada mais nova. */
export function latestReleaseId(list: readonly Release[] = RELEASES): string | null {
  return list[0]?.id ?? null
}

/**
 * Quantas entradas a pessoa ainda não viu: as que vêm antes da última vista.
 * Sem registro (primeira vez), tudo conta; id que sumiu da lista conta tudo.
 */
export function unseenCount(seenId: string | null | undefined, list: readonly Release[] = RELEASES): number {
  if (!seenId) return list.length
  const i = list.findIndex((r) => r.id === seenId)
  return i === -1 ? list.length : i
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** "15 de dez" (e o ano quando não é o corrente). */
export function releaseDateLabel(date: string, today = new Date()): string {
  const [y, m, d] = date.split('-').map(Number)
  if (!y || !m || !d) return date
  const base = `${d} de ${MONTHS[m - 1]}`
  return y === today.getFullYear() ? base : `${base} de ${y}`
}
