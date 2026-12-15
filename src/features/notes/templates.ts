/**
 * Modelos de nota (spec notas-v2-deliciosa, item 17): "Nova nota" ganha
 * "A partir de modelo". Constantes do front em HTML simples, no formato que o
 * editor grava (título `h2`, lista, lista numerada e checklist do TipTap),
 * para abrir igual ao que a pessoa escreveria. Puro, para o teste
 * (`scripts/harness/notas-organizar.test.mjs` abre cada um no editor sem tela).
 *
 * Texto de apoio é curto e fácil de apagar; nada de "Lorem". Sem travessão.
 */

export type NoteTemplateId = 'meeting' | 'one-on-one' | 'spec' | 'retro' | 'deploy' | 'journal'

export interface NoteTemplate {
  id: NoteTemplateId
  label: string
  /** Uma linha no menu: para que serve. */
  description: string
  build: (now: Date) => { title: string; content: string }
}

const dayMonth = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const fullDate = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
const weekday = (d: Date) => d.toLocaleDateString('pt-BR', { weekday: 'long' })

const h2 = (text: string) => `<h2>${text}</h2>`
const p = (html = '') => `<p>${html}</p>`
const ul = (...items: string[]) => `<ul>${items.map((i) => `<li><p>${i}</p></li>`).join('')}</ul>`
const ol = (...items: string[]) => `<ol>${items.map((i) => `<li><p>${i}</p></li>`).join('')}</ol>`
const tasks = (...items: string[]) =>
  `<ul data-type="taskList">${items
    .map((i) => `<li data-type="taskItem" data-checked="false"><p>${i}</p></li>`)
    .join('')}</ul>`
const field = (label: string, value = '') => `<strong>${label}:</strong> ${value}`

export const NOTE_TEMPLATES: readonly NoteTemplate[] = [
  {
    id: 'meeting',
    label: 'Reunião',
    description: 'Pauta, decisões e próximos passos com responsável',
    build: (now) => ({
      title: `Reunião ${dayMonth(now)}`,
      content: [
        p(`${field('Data', fullDate(now))} · ${field('Participantes')}`),
        h2('Objetivo'),
        p('O que precisa sair decidido desta reunião.'),
        h2('Pauta'),
        ol('', ''),
        h2('Anotações'),
        p(),
        h2('Decisões'),
        ul(''),
        h2('Próximos passos'),
        tasks('O quê, quem e até quando'),
      ].join(''),
    }),
  },
  {
    id: 'one-on-one',
    label: '1:1',
    description: 'Conversa individual: pauta dos dois lados e combinados',
    build: (now) => ({
      title: `1:1 ${dayMonth(now)}`,
      content: [
        p(`${field('Com')} · ${field('Data', fullDate(now))}`),
        h2('Como você está?'),
        p(),
        h2('O que a pessoa trouxe'),
        ul(''),
        h2('O que o gestor trouxe'),
        ul(''),
        h2('Feedback'),
        p('O que continuar, o que ajustar.'),
        h2('Carreira e desenvolvimento'),
        p(),
        h2('Combinados'),
        tasks('', ''),
        h2('Para a próxima'),
        ul(''),
      ].join(''),
    }),
  },
  {
    id: 'spec',
    label: 'Spec',
    description: 'Problema, solução, critérios de aceite e riscos',
    build: () => ({
      title: 'Nova spec',
      content: [
        p(`${field('Status', 'Rascunho')} · ${field('Responsável')}`),
        h2('Contexto'),
        p('Qual problema, para quem e por que agora. Um número de uso ajuda.'),
        h2('Objetivo'),
        p(),
        h2('Fora do escopo'),
        ul(''),
        h2('Solução proposta'),
        p(),
        h2('Critérios de aceite'),
        tasks('AC1. ', 'AC2. '),
        h2('Riscos e dúvidas'),
        ul(''),
        h2('Plano de entrega'),
        ol('', ''),
      ].join(''),
    }),
  },
  {
    id: 'retro',
    label: 'Retrospectiva',
    description: 'O que foi bem, o que melhorar e as ações do time',
    build: (now) => ({
      title: `Retrospectiva ${dayMonth(now)}`,
      content: [
        p(`${field('Período')} · ${field('Time')}`),
        h2('Ações da última retro'),
        tasks(''),
        h2('O que foi bem'),
        ul(''),
        h2('O que pode melhorar'),
        ul(''),
        h2('O que aprendemos'),
        ul(''),
        h2('Ações'),
        tasks('O quê, quem e até quando'),
      ].join(''),
    }),
  },
  {
    id: 'deploy',
    label: 'Checklist de deploy',
    description: 'Antes, durante e depois de publicar, com plano de volta',
    build: (now) => ({
      title: `Deploy ${dayMonth(now)}`,
      content: [
        p(`${field('Versão')} · ${field('Responsável')} · ${field('Janela')}`),
        h2('Antes'),
        tasks(
          'Testes e checagem de tipos verdes',
          'Migration revisada (só acréscimos) e aplicada antes do deploy da API',
          'Variáveis de ambiente conferidas',
          'Plano de volta anotado (versão anterior e como voltar)',
          'Entrada em "O que há de novo" escrita',
          'Time avisado da janela',
        ),
        h2('Durante'),
        tasks('Deploy da API', 'Deploy do front', 'Logs sem erro nos primeiros 10 minutos'),
        h2('Depois'),
        tasks(
          'Fluxo principal testado em produção',
          'Web, iOS e Android conferidos',
          'Alertas e métricas olhados',
          'Time avisado de que terminou',
        ),
        h2('Se der errado'),
        p(field('Como voltar')),
      ].join(''),
    }),
  },
  {
    id: 'journal',
    label: 'Diário',
    description: 'Foco do dia, anotações e o que fica para amanhã',
    build: (now) => ({
      title: `Diário ${fullDate(now)}`,
      content: [
        p(`<em>${weekday(now)}</em>`),
        h2('Foco de hoje'),
        tasks('', '', ''),
        h2('Anotações'),
        p(),
        h2('Bloqueios'),
        ul(''),
        h2('Para amanhã'),
        ul(''),
      ].join(''),
    }),
  },
]

export function templateById(id: string): NoteTemplate | undefined {
  return NOTE_TEMPLATES.find((t) => t.id === id)
}
