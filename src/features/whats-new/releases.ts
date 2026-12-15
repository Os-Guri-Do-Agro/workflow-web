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
    id: '2026-12-15-agenda-visual',
    date: '2026-12-15',
    title: 'Agenda com visual novo',
    summary: 'A página que o seu cliente abre para marcar com você ficou mais limpa e mais fácil de ler.',
    items: [
      {
        kind: 'melhoria',
        title: 'Página de agendamento redesenhada',
        text: 'Fundo branco, coluna cinza clara com a sua foto e a reunião, calendário com os dias livres em destaque e horários maiores. Sem cor de marca, a página usa azul; com a cor da marca, ela vale no botão, no dia escolhido e nos horários.',
        to: '/agendamentos?tab=pagina',
        cta: 'Ver minha página',
      },
      {
        kind: 'melhoria',
        title: 'Passos e confirmação mais claros',
        text: 'Quem agenda vê em que passo está ("Passo 1 de 3"), os tipos de reunião numa lista só e, no fim, a confirmação com o resumo da reunião e os botões para pôr na agenda.',
      },
    ],
  },
  {
    id: '2026-12-15-agenda',
    date: '2026-12-15',
    title: 'Sua agenda com a sua cara',
    summary: 'A página de agendamento agora ocupa a tela inteira, leva a sua marca e o link certo.',
    items: [
      {
        kind: 'correcao',
        title: 'Link no endereço certo',
        text: 'O link da sua agenda, o QR, a assinatura, o código para o site e o "remarcar ou cancelar" do convite agora saem com nevo.fluviotec.com. Quem tinha um link antigo continua chegando na sua agenda.',
        to: '/agendamentos?tab=divulgar',
        cta: 'Ver meu link',
      },
      {
        kind: 'melhoria',
        title: 'Página em tela cheia',
        text: 'Quem marca com você vê a sua foto, o seu nome e a reunião numa coluna à esquerda, e o calendário e os horários grandes no resto da tela. No celular, tudo em uma coluna.',
      },
      {
        kind: 'novo',
        title: 'Foto, logo e cor da marca',
        text: 'Em Agendamentos, aba Página, o card "Aparência" deixa usar outra foto só para a agenda (ou nenhuma), enviar a logo da empresa e escolher a cor da marca. A prévia ao lado mostra como fica antes de salvar.',
        to: '/agendamentos?tab=pagina',
        cta: 'Personalizar',
      },
      {
        kind: 'novo',
        title: 'Nome e descrição da agenda',
        text: 'No mesmo card, dê um nome para a agenda (como "Agenda Comercial") e escreva a descrição de até 1000 caracteres. Use **assim** para negrito, e links com https:// viram clicáveis.',
        to: '/agendamentos?tab=pagina',
        cta: 'Escrever',
      },
      {
        kind: 'melhoria',
        title: 'Direto na agenda de quem marca',
        text: 'Depois de marcar, a pessoa vê para qual e-mail o convite foi e um botão para a agenda que ela usa: Google Agenda, Outlook ou Calendário da Apple, conforme o e-mail dela.',
      },
    ],
  },
  {
    id: '2026-12-15-notas',
    date: '2026-12-15',
    title: 'Notas com tudo à mão',
    summary: 'O que as notas já faziam agora aparece na tela, sem precisar saber atalho.',
    items: [
      {
        kind: 'melhoria',
        title: 'Barra nova com "+ Inserir"',
        text: 'No topo da nota, "+ Inserir" abre a lista de tudo que dá para pôr na nota: tabela, lista de tarefas, destaque, código, imagem e mais. "Texto" troca o bloco para título, citação ou código, e o "..." da barra tem imagem, tabela, divisória e alinhamento.',
        to: '/notes',
        cta: 'Abrir notas',
      },
      {
        kind: 'melhoria',
        title: '"+" ao lado de cada bloco',
        text: 'Passe o mouse num parágrafo: ao lado da alça de arrastar aparece um "+", que cria uma linha embaixo e abre a mesma lista.',
      },
      {
        kind: 'novo',
        title: 'Suas notas ao lado do editor',
        text: 'Em telas largas, a lista das suas notas fica à esquerda do texto, com busca, as fixadas primeiro e a nota aberta acesa. Trocar de nota não perde o que você digitou, e o botão no topo da lista esconde e mostra.',
      },
      {
        kind: 'melhoria',
        title: 'Nota em branco começa por um modelo',
        text: 'Uma nota vazia mostra os modelos (Reunião, 1:1, Spec, Retrospectiva, Deploy e Diário) e "Importar arquivo" para .md e .docx. Um clique preenche a nota.',
      },
      {
        kind: 'melhoria',
        title: 'Atalhos no rodapé e histórico no topo',
        text: 'O rodapé da nota mostra os atalhos "/" blocos, "@" pessoa, "#" tarefa e "[[" outra nota, e cada um funciona com clique. O relógio ao lado de Compartilhar abre o histórico de versões.',
      },
      {
        kind: 'melhoria',
        title: 'O Nevo se atualiza sozinho',
        text: 'Quando sai uma versão nova, aparece um aviso e a próxima tela que você abrir já vem atualizada. Não precisa mais recarregar a página para ver as novidades, e quem quiser na hora clica em "Atualizar agora".',
      },
    ],
  },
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
