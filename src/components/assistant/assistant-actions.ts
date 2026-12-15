/**
 * Regras PURAS do assistente da plataforma (spec
 * docs/specs/2026/q4/q4-3/central/16-assistente-da-plataforma.md).
 *
 * Aqui mora tudo o que dá para testar sem navegador:
 * - proposta do agente -> corpo da rota que a tela JÁ usa (D5, D6);
 * - texto simples -> HTML que o editor grava (descrição da tarefa, nota);
 * - contexto da tela (D7), histórico do próximo envio e sugestões (D11);
 * - conversa no `localStorage` (D8): o que grava e como volta do reload;
 * - links da resposta: interno (router) ou externo (aba nova).
 *
 * Sem import de runtime (só `import type`, apagado na compilação): roda direto
 * com `node --experimental-strip-types` em scripts/harness/assistant-actions.test.mjs.
 * Texto visível sem travessão.
 */
import type {
  AgentHistoryTurn,
  AssistantPerson,
  AssistantProposal,
  AssistantProposalKind,
  AssistantScreenContext,
  SearchHit,
} from '@/service/ai/ai-service'

// ─── Tipos da conversa ───────────────────────────────────────────────────────

export type ProposalStatus = 'pending' | 'sending' | 'done' | 'error' | 'discarded'

/**
 * Campos editáveis do cartão. Um formato só para todas as ações (cada uma usa
 * os seus): o `v-model` do cartão não precisa estreitar tipo, e a conversa
 * gravada volta do reload sem depender da versão do cartão.
 */
export interface ProposalDraft {
  title: string
  /** Texto simples (parágrafos por `\n`); vira HTML só na hora de gravar. */
  description: string
  /** `YYYY-MM-DD`; vazio = sem prazo. */
  dueDate: string
  status: string
  monthId: string
  responsibleIds: string[]
  /** Comentário. */
  body: string
  /** Conteúdo da nota (texto simples). */
  content: string
  targetUrl: string
  label: string
  scope: 'company' | 'personal'
  utmSource: string
  utmMedium: string
  utmCampaign: string
  utmTerm: string
  utmContent: string
}

/** O que o cartão mostra depois de "Feito". */
export interface ProposalResult {
  /** Nome do item (título da tarefa, da nota, o link curto). */
  label: string
  /** Rota interna do item (abre pelo router). */
  to?: string
  /** Link curto criado (copiável). */
  shortUrl?: string
  /** Mês onde a tarefa ficou. */
  monthLabel?: string
  /** Campos gravados na atualização (rótulos). */
  fields?: string[]
}

export interface ProposalEntry {
  proposal: AssistantProposal
  status: ProposalStatus
  draft: ProposalDraft
  /** Mensagem do servidor (ou da conferência local) no estado `error`. */
  error?: string
  result?: ProposalResult
}

export interface AssistantMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  sources?: SearchHit[]
  /** true enquanto a resposta da IA não chegou */
  pending?: boolean
  /** preenchido quando a chamada falhou; guarda o texto digitado p/ retry */
  error?: string
  retryOf?: string
  /** id do stream do agente (correlaciona os eventos de socket a esta bolha) */
  runId?: string
  /** rótulo da ferramenta em execução ("Buscando tarefas…") */
  toolLabel?: string
  /** Ações propostas neste turno, com o estado de cada cartão. */
  proposals?: ProposalEntry[]
  /** Turno escrito pelo front ("Ação confirmada: ..."), para o histórico do agente. */
  synthetic?: boolean
}

// ─── Rótulos ─────────────────────────────────────────────────────────────────

export const STATUS_LABELS: Record<string, string> = {
  TODO: 'A fazer',
  IN_PROGRESS: 'Em andamento',
  IN_TESTING: 'Em teste',
  REVIEWED: 'Revisados',
  DONE: 'Concluído',
}

export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_TESTING', 'REVIEWED', 'DONE'] as const

export function statusLabel(status: string | null | undefined): string {
  if (!status) return ''
  return STATUS_LABELS[status === 'TESTING' ? 'IN_TESTING' : status] ?? status
}

const KIND_TITLE: Record<AssistantProposalKind, string> = {
  create_task: 'Nova tarefa',
  update_task: 'Atualizar tarefa',
  add_comment: 'Comentário',
  create_note: 'Nova nota',
  create_short_link: 'Link curto',
  start_timer: 'Cronômetro',
}

const KIND_VERB: Record<AssistantProposalKind, string> = {
  create_task: 'Criar tarefa',
  update_task: 'Salvar mudanças',
  add_comment: 'Comentar',
  create_note: 'Criar nota',
  create_short_link: 'Encurtar',
  start_timer: 'Ligar cronômetro',
}

const KIND_SENDING: Record<AssistantProposalKind, string> = {
  create_task: 'Criando…',
  update_task: 'Salvando…',
  add_comment: 'Comentando…',
  create_note: 'Criando…',
  create_short_link: 'Encurtando…',
  start_timer: 'Ligando…',
}

const KIND_DONE: Record<AssistantProposalKind, string> = {
  create_task: 'Tarefa criada',
  update_task: 'Tarefa atualizada',
  add_comment: 'Comentário publicado',
  create_note: 'Nota criada',
  create_short_link: 'Link criado',
  start_timer: 'Cronômetro ligado',
}

export const kindTitle = (kind: AssistantProposalKind) => KIND_TITLE[kind]
export const verbFor = (kind: AssistantProposalKind) => KIND_VERB[kind]
export const sendingVerbFor = (kind: AssistantProposalKind) => KIND_SENDING[kind]
export const doneTitleFor = (kind: AssistantProposalKind) => KIND_DONE[kind]

export const UPDATE_FIELD_LABELS = {
  title: 'Título',
  description: 'Descrição',
  dueDate: 'Prazo',
  status: 'Status',
  responsibles: 'Responsáveis',
} as const

export type UpdateField = keyof typeof UPDATE_FIELD_LABELS

// ─── Texto simples <-> HTML do editor ────────────────────────────────────────

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Negrito (`**x**`) e código (`` `x` ``) sobre o texto JÁ escapado. */
function inline(escaped: string): string {
  return escaped
    .replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`\n]+?)`/g, '<code>$1</code>')
}

const BULLET = /^\s*[-*•]\s+(.+)$/
const ORDERED = /^\s*\d{1,3}[.)]\s+(.+)$/
const HEADING = /^(#{1,3})\s+(.+)$/

/**
 * Texto simples (parágrafos por `\n`, como a API manda) no HTML que o editor
 * grava: cada linha é um parágrafo (o Enter do TipTap), linhas com `- ` ou
 * `1. ` viram lista (`<li><p>`, a forma do StarterKit), `**negrito**` e
 * `` `código` `` viram marca. `headings` (só na nota: a descrição da tarefa não
 * tem título) liga `#`, `##` e `###`.
 *
 * O escape vem ANTES de qualquer marca: `<b>` digitado vira texto, nunca tag.
 */
export function textToEditorHtml(text: string, opts: { headings?: boolean } = {}): string {
  const lines = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
  // Bloco pronto (string) ou lista em formação; linha em branco entra como ''
  // e separa duas listas seguidas.
  const blocks: (string | { tag: 'ul' | 'ol'; items: string[] })[] = []
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) {
      blocks.push('')
      continue
    }
    const bullet = BULLET.exec(line)
    const ordered = bullet ? null : ORDERED.exec(line)
    const itemText = bullet?.[1] ?? ordered?.[1]
    if (itemText !== undefined) {
      const tag = bullet ? 'ul' : 'ol'
      const item = inline(escapeHtml(itemText.trim()))
      const last = blocks[blocks.length - 1]
      if (last && typeof last !== 'string' && last.tag === tag) last.items.push(item)
      else blocks.push({ tag, items: [item] })
      continue
    }
    const heading = opts.headings ? HEADING.exec(line) : null
    if (heading) {
      const level = heading[1]!.length
      blocks.push(`<h${level}>${inline(escapeHtml(heading[2]!.trim()))}</h${level}>`)
      continue
    }
    blocks.push(`<p>${inline(escapeHtml(line))}</p>`)
  }
  return blocks
    .map((b) =>
      typeof b === 'string' ? b : `<${b.tag}>${b.items.map((item) => `<li><p>${item}</p></li>`).join('')}</${b.tag}>`,
    )
    .join('')
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' }

/**
 * HTML de descrição (ou texto legado) em texto simples, para o "antes" do
 * cartão e para editar num campo de texto. Lista vira `- item`, bloco vira
 * linha. Só leitura: nunca vai para `v-html`.
 */
export function htmlToText(html: string | null | undefined): string {
  const raw = String(html ?? '')
  if (!/<[a-z!/]/i.test(raw)) return raw.replace(/\r\n?/g, '\n').trim()
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<\/(p|li|h[1-6]|blockquote|div|ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_m, name: string) => ENTITIES[name] ?? '')
    .split('\n')
    .map((line) => line.replace(/[ \t ]+/g, ' ').trim())
    .filter((line) => line !== '' && line !== '-')
    .join('\n')
}

/** Texto comparável (sem espaço sobrando nem linha vazia). */
function comparable(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
}

// ─── Rascunho inicial de cada cartão ─────────────────────────────────────────

export function emptyDraft(): ProposalDraft {
  return {
    title: '',
    description: '',
    dueDate: '',
    status: 'TODO',
    monthId: '',
    responsibleIds: [],
    body: '',
    content: '',
    targetUrl: '',
    label: '',
    scope: 'company',
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    utmTerm: '',
    utmContent: '',
  }
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/

function dateOnly(value: string | null | undefined): string {
  const day = (value ?? '').slice(0, 10)
  return DATE_ONLY.test(day) ? day : ''
}

type ProposalOf<K extends AssistantProposalKind> = Extract<AssistantProposal, { kind: K }>

/** Campos que a atualização mexe, na ordem da tela. */
export function changedFields(proposal: ProposalOf<'update_task'>): UpdateField[] {
  const changes = proposal.data.changes ?? {}
  return (Object.keys(UPDATE_FIELD_LABELS) as UpdateField[]).filter(
    (k) => k in changes && (changes as Record<string, unknown>)[k] !== undefined,
  )
}

/** O cartão nasce com o que o agente resolveu (nomes já trocados por ids). */
export function initialDraft(proposal: AssistantProposal): ProposalDraft {
  const draft = emptyDraft()
  switch (proposal.kind) {
    case 'create_task': {
      const d = proposal.data
      return {
        ...draft,
        title: d.title ?? '',
        description: d.description ?? '',
        dueDate: dateOnly(d.dueDate),
        status: d.status ?? 'TODO',
        monthId: d.monthId ?? '',
        responsibleIds: (d.responsibles ?? []).map((r) => r.id),
      }
    }
    case 'update_task': {
      const { changes, before, monthId } = proposal.data
      const c = changes ?? {}
      return {
        ...draft,
        title: c.title ?? before.title ?? '',
        description: c.description ?? htmlToText(before.description),
        dueDate: dateOnly('dueDate' in c ? c.dueDate : before.dueDate),
        status: c.status ?? before.status ?? 'TODO',
        monthId: monthId ?? '',
        responsibleIds: (c.responsibles ?? before.responsibles ?? []).map((r) => r.id),
      }
    }
    case 'add_comment':
      return { ...draft, body: proposal.data.body ?? '' }
    case 'create_note':
      return { ...draft, title: proposal.data.title ?? '', content: proposal.data.content ?? '' }
    case 'create_short_link': {
      const d = proposal.data
      const utm = d.utm ?? {}
      return {
        ...draft,
        targetUrl: d.targetUrl ?? '',
        label: d.label ?? '',
        scope: d.scope === 'personal' ? 'personal' : 'company',
        utmSource: utm.source ?? '',
        utmMedium: utm.medium ?? '',
        utmCampaign: utm.campaign ?? '',
        utmTerm: utm.term ?? '',
        utmContent: utm.content ?? '',
      }
    }
    case 'start_timer':
      return draft
  }
}

export function newEntry(proposal: AssistantProposal): ProposalEntry {
  return { proposal, status: 'pending', draft: initialDraft(proposal) }
}

// ─── Proposta -> corpo da rota que a tela já usa ─────────────────────────────

/** Prazo date-only ao meio-dia UTC, a convenção do app (`utils/date.ts`). */
export function dueDateIso(day: string): string | null {
  return DATE_ONLY.test(day) ? `${day}T12:00:00.000Z` : null
}

/** `POST /activity` (o mesmo corpo do "Nova tarefa" do board do mês). */
export interface CreateTaskBody {
  title: string
  description: string
  priorityNumber: number
  monthId: string
  status: string
  responsibleUserIds: string[]
  dueDate?: string
}

export function toCreateTaskBody(draft: ProposalDraft): CreateTaskBody {
  const body: CreateTaskBody = {
    title: draft.title.trim(),
    description: textToEditorHtml(draft.description),
    priorityNumber: 0,
    monthId: draft.monthId,
    status: (TASK_STATUSES as readonly string[]).includes(draft.status) ? draft.status : 'TODO',
    responsibleUserIds: [...new Set(draft.responsibleIds)],
  }
  const due = dueDateIso(draft.dueDate)
  if (due) body.dueDate = due
  return body
}

/** `PATCH /activity/:id` (campos) e `PATCH /activity/:id/status` (status, a rota própria). */
export interface UpdateTaskRequests {
  taskId: string
  patch: {
    title?: string
    description?: string
    dueDate?: string | null
    responsibleUserIds?: string[]
  } | null
  status: string | null
  /** Rótulos do que vai mudar (turno sintético e "Feito"). */
  fields: string[]
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(a)
  return b.every((x) => set.has(x))
}

/**
 * Só o que a proposta mexe E que ainda difere do "antes": a pessoa que voltou
 * um campo ao valor de antes não grava nada nele.
 */
export function toUpdateTaskRequests(proposal: ProposalOf<'update_task'>, draft: ProposalDraft): UpdateTaskRequests {
  const fields = changedFields(proposal)
  const before = proposal.data.before
  const patch: NonNullable<UpdateTaskRequests['patch']> = {}
  const labels: string[] = []
  if (fields.includes('title')) {
    const title = draft.title.trim()
    if (title && title !== (before.title ?? '').trim()) {
      patch.title = title
      labels.push('título')
    }
  }
  if (fields.includes('description')) {
    if (comparable(draft.description) !== comparable(htmlToText(before.description))) {
      patch.description = textToEditorHtml(draft.description)
      labels.push('descrição')
    }
  }
  if (fields.includes('dueDate')) {
    const next = dateOnly(draft.dueDate)
    if (next !== dateOnly(before.dueDate)) {
      patch.dueDate = next ? dueDateIso(next) : null
      labels.push('prazo')
    }
  }
  if (fields.includes('responsibles')) {
    const ids = [...new Set(draft.responsibleIds)]
    if (!sameSet(ids, (before.responsibles ?? []).map((r) => r.id))) {
      patch.responsibleUserIds = ids
      labels.push('responsáveis')
    }
  }
  let status: string | null = null
  if (fields.includes('status') && draft.status && draft.status !== before.status) {
    status = draft.status
    labels.push('status')
  }
  return {
    taskId: proposal.data.taskId,
    patch: Object.keys(patch).length ? patch : null,
    status,
    fields: labels,
  }
}

/** `POST /comments` (o mesmo do campo de comentário da tarefa, spec central/10). */
export function toCommentBody(proposal: ProposalOf<'add_comment'>, draft: ProposalDraft, mentions: readonly string[] = []) {
  return {
    entityType: 'ACTIVITY' as const,
    entityId: proposal.data.entityId,
    body: draft.body.trim(),
    mentions: [...new Set(mentions)],
  }
}

/** `POST /notes` (o mesmo do editor de nota: título vazio vira "Sem título"). */
export function toNoteBody(draft: ProposalDraft) {
  return {
    title: draft.title.trim() || 'Sem título',
    content: textToEditorHtml(draft.content, { headings: true }),
  }
}

/** `POST /short-link` (o mesmo do Encurtador: sem `companyId` = pessoal). */
export interface ShortLinkBody {
  targetUrl: string
  label?: string
  companyId?: string
  utmSource?: string
  utmMedium?: string
  utmCampaign?: string
  utmTerm?: string
  utmContent?: string
}

export function toShortLinkBody(draft: ProposalDraft, activeCompanyId: string | null): ShortLinkBody {
  const body: ShortLinkBody = { targetUrl: draft.targetUrl.trim() }
  const label = draft.label.trim()
  if (label) body.label = label
  if (draft.scope === 'company' && activeCompanyId) body.companyId = activeCompanyId
  const utm: [keyof ShortLinkBody, string][] = [
    ['utmSource', draft.utmSource],
    ['utmMedium', draft.utmMedium],
    ['utmCampaign', draft.utmCampaign],
    ['utmTerm', draft.utmTerm],
    ['utmContent', draft.utmContent],
  ]
  for (const [key, value] of utm) {
    const v = value.trim()
    if (v) (body as unknown as Record<string, string>)[key] = v
  }
  return body
}

/** `POST /time/start` (o mesmo do play da tarefa; a API para o cronômetro que estiver ligado). */
export function toTimerBody(proposal: ProposalOf<'start_timer'>, companyId: string | null) {
  return {
    activityId: proposal.data.taskId,
    companyId: companyId ?? null,
    description: proposal.data.taskTitle ?? '',
  }
}

/** URL que o Encurtador aceita (com ou sem esquema; o servidor confere de novo). */
export function looksLikeUrl(value: string): boolean {
  const raw = value.trim()
  if (!raw || /\s/.test(raw)) return false
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const url = new URL(withScheme)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.includes('.')
  } catch {
    return false
  }
}

/** Conferência antes de chamar a rota: a mensagem aparece no cartão, nada sai. */
export function draftProblem(entry: ProposalEntry): string | null {
  const { proposal, draft } = entry
  switch (proposal.kind) {
    case 'create_task':
      if (!draft.title.trim()) return 'Dê um título para a tarefa.'
      if (!draft.monthId) return 'Escolha o mês da tarefa.'
      return null
    case 'update_task': {
      const fields = changedFields(proposal)
      if (fields.includes('title') && !draft.title.trim()) return 'O título não pode ficar vazio.'
      const req = toUpdateTaskRequests(proposal, draft)
      if (!req.patch && !req.status) return 'Nada mudou em relação ao que já está na tarefa.'
      return null
    }
    case 'add_comment':
      return draft.body.trim() ? null : 'Escreva o comentário.'
    case 'create_note':
      return draft.title.trim() || draft.content.trim() ? null : 'A nota está vazia.'
    case 'create_short_link':
      return looksLikeUrl(draft.targetUrl) ? null : 'Confira a URL: ela precisa ser um endereço completo, como https://site.com/pagina.'
    case 'start_timer':
      return null
  }
}

// ─── Depois de confirmar ─────────────────────────────────────────────────────

function quoted(text: string): string {
  return `"${text.trim()}"`
}

/**
 * Turno sintético do assistente (D6): vai para o histórico do próximo envio,
 * para o agente saber que a ação foi feita ("tarefa X criada em Dezembro").
 */
export function confirmationText(entry: ProposalEntry, result: ProposalResult): string {
  const p = entry.proposal
  switch (p.kind) {
    case 'create_task':
      return `Ação confirmada: tarefa ${quoted(result.label)} criada em ${result.monthLabel || p.data.monthLabel}.`
    case 'update_task': {
      const what = result.fields?.length ? ` (${result.fields.join(', ')})` : ''
      return `Ação confirmada: tarefa ${quoted(result.label)} atualizada${what}.`
    }
    case 'add_comment':
      return `Ação confirmada: comentário publicado na tarefa ${quoted(p.data.entityTitle)}.`
    case 'create_note':
      return `Ação confirmada: nota ${quoted(result.label)} criada.`
    case 'create_short_link':
      return `Ação confirmada: link curto ${result.shortUrl ?? result.label} criado para ${entry.draft.targetUrl.trim()}.`
    case 'start_timer':
      return `Ação confirmada: cronômetro ligado na tarefa ${quoted(p.data.taskTitle)}.`
  }
}

// ─── Mês da tarefa com ano (spec tarefas-com-ano, D7) ────────────────────────

/** O mínimo de trimestre que o cartão lê (o `allQuarters` do `useNavQuarters`). */
export interface ProposalQuarter {
  label: string
  year?: number | null
  months: readonly { id: string; name: string; year?: number | null }[]
}

/** "Dezembro" no ano corrente, "Janeiro de 2027" fora dele. */
function monthWithYear(month: { name: string; year?: number | null }, currentYear: number): string {
  return month.year && month.year !== currentYear ? `${month.name} de ${month.year}` : month.name
}

/**
 * Rótulo do mês no cartão e no "criada em": com o ano quando não é o
 * corrente. Mês fora da lista (lista carregando, outra empresa): o rótulo que
 * veio da API.
 */
export function proposalMonthLabel(
  quarters: readonly ProposalQuarter[],
  monthId: string,
  fallback: string,
  currentYear: number,
): string {
  for (const quarter of quarters) {
    const month = quarter.months.find((m) => m.id === monthId)
    if (month) return monthWithYear({ name: month.name, year: month.year ?? quarter.year }, currentYear)
  }
  return fallback
}

/**
 * Opções do select de mês do cartão: na ordem do calendário, com o ano no
 * rótulo fora do ano corrente ("Janeiro de 2027 (Q1)") e agrupadas por ano
 * quando há mais de um. O mês da proposta que não está na lista entra no topo
 * com o rótulo da API.
 */
export function proposalMonthItems(
  quarters: readonly ProposalQuarter[],
  currentYear: number,
  proposed?: { monthId: string; monthLabel: string } | null,
): { label: string; value: string; group?: string }[] {
  const ordered = [...quarters].sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || a.label.localeCompare(b.label))
  const years = new Set(ordered.map((q) => q.year ?? null))
  const grouped = years.size > 1
  const items: { label: string; value: string; group?: string }[] = ordered.flatMap((q) =>
    q.months.map((m) => {
      const year = m.year ?? q.year ?? null
      return {
        label: `${monthWithYear({ name: m.name, year }, currentYear)} (${q.label})`,
        value: m.id,
        ...(grouped && year ? { group: String(year) } : {}),
      }
    }),
  )
  if (proposed?.monthId && !items.some((i) => i.value === proposed.monthId)) {
    items.unshift({ label: proposed.monthLabel, value: proposed.monthId })
  }
  return items
}

/** Rota do painel da tarefa no board do mês (o mesmo link do roadmap e do Hoje). */
export function taskRoute(monthId: string, taskId: string): string {
  return `/tasks/${encodeURIComponent(monthId)}?task=${encodeURIComponent(taskId)}`
}

/**
 * Queries do Vue Query que a tela atrás precisa refazer (as MESMAS chaves dos
 * composables donos). O socket de cada ação também invalida, mas sem esperar
 * por ele a tela muda assim que a resposta chega.
 */
export function invalidationKeys(kind: AssistantProposalKind, ids: { taskId?: string } = {}): unknown[][] {
  const taskScoped: unknown[][] = [['boards'], ['dashboard', 'workspace'], ['backlog'], ['today'], ['metrics']]
  switch (kind) {
    case 'create_task':
      return [...taskScoped, ['activity', 'picker']]
    case 'update_task':
      return [...(ids.taskId ? [['activity', ids.taskId]] : []), ...taskScoped, ['activity', 'picker']]
    case 'add_comment':
      return [['comments'], ['today']]
    case 'create_note':
      return [['notes', 'list'], ['notes', 'folders']]
    case 'create_short_link':
      return [['short-links']]
    case 'start_timer':
      return [['time'], ['streak'], ['today']]
  }
}

// ─── Histórico do próximo envio ──────────────────────────────────────────────

export const HISTORY_TURNS = 8
/** Teto por turno: o mesmo da pergunta (o histórico não pode ser maior que ela). */
export const HISTORY_TURN_CHARS = 4000

/**
 * Turnos terminados (sem pendente nem erro), com os sintéticos. Turnos
 * seguidos do mesmo papel viram um (o "Ação confirmada" encosta na resposta
 * anterior), o primeiro é sempre da pessoa e cada um tem teto de tamanho.
 */
export function buildHistory(
  messages: readonly AssistantMessage[],
  maxTurns = HISTORY_TURNS,
  maxChars = HISTORY_TURN_CHARS,
): AgentHistoryTurn[] {
  const merged: AgentHistoryTurn[] = []
  for (const m of messages) {
    if (m.pending || m.error) continue
    const content = (m.content ?? '').trim()
    if (!content) continue
    const last = merged[merged.length - 1]
    if (last && last.role === m.role) last.content = `${last.content}\n\n${content}`
    else merged.push({ role: m.role, content })
  }
  let turns = merged.slice(-maxTurns)
  while (turns.length && turns[0]!.role !== 'user') turns = turns.slice(1)
  return turns.map((t) => ({
    role: t.role,
    content: t.content.length > maxChars ? `${t.content.slice(0, maxChars - 1)}…` : t.content,
  }))
}

// ─── Contexto da tela (D7) ───────────────────────────────────────────────────

const ID = /^[A-Za-z0-9_-]{1,64}$/
const MODES = ['board', 'marketing', 'finance', 'all'] as const

function idOf(value: unknown): string | null {
  const v = Array.isArray(value) ? value[0] : value
  return typeof v === 'string' && ID.test(v) ? v : null
}

export interface ContextInput {
  path: string
  params?: Record<string, unknown>
  query?: Record<string, unknown>
  mode?: string | null
  title?: string | null
  /** Empresa ativa: tarefa aberta no `/board` de OUTRA empresa não vai (o agente só vê a ativa). */
  activeCompanyId?: string | null
}

/**
 * O `context` de cada pergunta, saído da rota:
 * - `/tasks/:month` (+ `?task=` do painel) e `/tasks/:month/:taskId` (página cheia);
 * - `/board?task=&company=` (painel do board de todas as empresas);
 * - `/notes/:id` (o editor; `new` não é nota ainda).
 */
export function buildAgentContext(input: ContextInput): AssistantScreenContext {
  const params = input.params ?? {}
  const query = input.query ?? {}
  const path = (input.path || '/').slice(0, 300)
  const ctx: AssistantScreenContext = { path }
  const title = (input.title ?? '').trim()
  if (title) ctx.title = title.slice(0, 120)
  if (input.mode && (MODES as readonly string[]).includes(input.mode)) ctx.mode = input.mode as AssistantScreenContext['mode']

  if (path.startsWith('/tasks/')) {
    const month = idOf(params.month)
    const task = idOf(params.taskId) ?? idOf(query.task)
    if (month) ctx.monthId = month
    if (task) ctx.taskId = task
  } else if (path === '/board') {
    const task = idOf(query.task)
    const company = idOf(query.company)
    if (task && (!company || !input.activeCompanyId || company === input.activeCompanyId)) ctx.taskId = task
  } else if (path.startsWith('/notes/')) {
    const note = idOf(params.id)
    if (note && note !== 'new') ctx.noteId = note
  }
  return ctx
}

// ─── Sugestões pela tela (D11) ───────────────────────────────────────────────

export interface AssistantSuggestion {
  label: string
  prompt: string
  /** Só preenche o campo (a pessoa completa); senão envia na hora. */
  fill?: boolean
}

export function suggestionsFor(input: { mode?: string | null; hasTask?: boolean }): AssistantSuggestion[] {
  const task: AssistantSuggestion[] = input.hasTask
    ? [
        { label: 'Melhorar a descrição desta tarefa', prompt: 'Melhore a descrição desta tarefa.' },
        { label: 'Resumir esta tarefa', prompt: 'Resuma esta tarefa: o que é, em que pé está e o que falta.' },
      ]
    : []
  let byMode: AssistantSuggestion[]
  if (input.mode === 'marketing') {
    byMode = [
      { label: 'O que falta aprovar?', prompt: 'O que falta aprovar no Marketing?' },
      { label: 'Encurtar um link com UTM', prompt: 'Encurte este link com UTM: ', fill: true },
      { label: 'Ideias de post', prompt: 'Me dê ideias de post para as próximas semanas, com base no que já está no calendário do Marketing.' },
    ]
  } else if (input.mode === 'finance') {
    byMode = [
      { label: 'Como está o mês?', prompt: 'Como está o financeiro deste mês?' },
      { label: 'Como lanço uma nota fiscal?', prompt: 'Como eu lanço uma nota fiscal?' },
    ]
  } else {
    byMode = [
      { label: 'O que tenho pra hoje?', prompt: 'O que tenho pra hoje?' },
      { label: 'Criar tarefa a partir de uma ideia', prompt: 'Crie uma tarefa a partir desta ideia: ', fill: true },
      { label: 'Tarefas atrasadas', prompt: 'Quais tarefas estão atrasadas? Comece pelas minhas.' },
    ]
  }
  return [...task, ...byMode]
}

// ─── Conversa no localStorage (D8) ───────────────────────────────────────────

export const CONVERSATION_LIMIT = 40
export const CONVERSATION_PREFIX = 'assistant.chat.v1'
export const INTERRUPTED_MESSAGE = 'A resposta foi interrompida. Tente de novo.'
export const INTERRUPTED_CONFIRM = 'A confirmação foi interrompida. Confira se o item já existe antes de tentar de novo.'

/** Uma conversa por pessoa e por empresa ativa. */
export function conversationKey(userId: string, companyId: string): string {
  return `${CONVERSATION_PREFIX}.${userId}.${companyId}`
}

const KINDS: readonly AssistantProposalKind[] = [
  'create_task',
  'update_task',
  'add_comment',
  'create_note',
  'create_short_link',
  'start_timer',
]
const STATUSES: readonly ProposalStatus[] = ['pending', 'sending', 'done', 'error', 'discarded']

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** O que vai para o disco: sem o rótulo de ferramenta (estado de um run vivo). */
function forDisk(m: AssistantMessage): AssistantMessage {
  const copy: AssistantMessage = { ...m }
  delete copy.toolLabel
  if (m.proposals) copy.proposals = m.proposals.map((p) => ({ ...p, draft: { ...p.draft } }))
  return copy
}

export function serializeConversation(messages: readonly AssistantMessage[]): string {
  return JSON.stringify({ v: 1, messages: messages.slice(-CONVERSATION_LIMIT).map(forDisk) })
}

function restoreDraft(value: unknown, proposal: AssistantProposal): ProposalDraft {
  const base = initialDraft(proposal)
  if (!isRecord(value)) return base
  const out = { ...base }
  for (const key of Object.keys(base) as (keyof ProposalDraft)[]) {
    const v = value[key]
    if (key === 'responsibleIds') {
      if (Array.isArray(v)) out.responsibleIds = v.filter((x): x is string => typeof x === 'string')
    } else if (key === 'scope') {
      if (v === 'company' || v === 'personal') out.scope = v
    } else if (typeof v === 'string') {
      out[key] = v
    }
  }
  return out
}

function restoreProposal(value: unknown): ProposalEntry | null {
  if (!isRecord(value)) return null
  const proposal = value.proposal
  if (!isRecord(proposal) || typeof proposal.id !== 'string' || !isRecord(proposal.data)) return null
  if (!KINDS.includes(proposal.kind as AssistantProposalKind)) return null
  const typed = proposal as unknown as AssistantProposal
  let status: ProposalStatus = STATUSES.includes(value.status as ProposalStatus) ? (value.status as ProposalStatus) : 'pending'
  let error = typeof value.error === 'string' ? value.error : undefined
  // Confirmação no ar no reload: não dá para saber se o servidor gravou.
  if (status === 'sending') {
    status = 'error'
    error = INTERRUPTED_CONFIRM
  }
  const entry: ProposalEntry = { proposal: typed, status, draft: restoreDraft(value.draft, typed) }
  if (error && status === 'error') entry.error = error
  if (isRecord(value.result) && typeof value.result.label === 'string') {
    const r = value.result
    const result: ProposalResult = { label: r.label as string }
    if (typeof r.to === 'string' && r.to.startsWith('/')) result.to = r.to
    if (typeof r.shortUrl === 'string') result.shortUrl = r.shortUrl
    if (typeof r.monthLabel === 'string') result.monthLabel = r.monthLabel
    if (Array.isArray(r.fields)) result.fields = r.fields.filter((x): x is string => typeof x === 'string')
    entry.result = result
  }
  if (entry.status === 'done' && !entry.result) entry.status = 'pending'
  return entry
}

function restoreMessage(value: unknown): AssistantMessage | null {
  if (!isRecord(value)) return null
  if (typeof value.id !== 'string' || (value.role !== 'user' && value.role !== 'assistant')) return null
  const m: AssistantMessage = {
    id: value.id,
    role: value.role,
    content: typeof value.content === 'string' ? value.content : '',
  }
  if (typeof value.retryOf === 'string') m.retryOf = value.retryOf
  if (typeof value.runId === 'string') m.runId = value.runId
  if (typeof value.error === 'string') m.error = value.error
  if (value.synthetic === true) m.synthetic = true
  if (Array.isArray(value.sources)) m.sources = value.sources.filter(isRecord) as unknown as SearchHit[]
  if (Array.isArray(value.proposals)) {
    const list = value.proposals.map(restoreProposal).filter((p): p is ProposalEntry => !!p)
    if (list.length) m.proposals = list
  }
  // Pendente no reload: o run morreu com a aba (o socket da aba nova não é dele).
  if (value.pending === true) {
    m.error = INTERRUPTED_MESSAGE
    m.content = ''
  }
  return m
}

/** Volta do disco tolerando qualquer lixo (versão velha, JSON cortado): o pior caso é conversa vazia. */
export function restoreConversation(raw: string | null | undefined): AssistantMessage[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!isRecord(parsed) || parsed.v !== 1 || !Array.isArray(parsed.messages)) return []
  return parsed.messages
    .map(restoreMessage)
    .filter((m): m is AssistantMessage => !!m)
    .slice(-CONVERSATION_LIMIT)
}

// ─── Links da resposta ───────────────────────────────────────────────────────

export type HrefKind = { type: 'internal'; path: string } | { type: 'external'; href: string } | { type: 'other' }

/**
 * Link interno (`/tasks/...`, ou endereço completo do próprio app) abre pelo
 * router, sem recarregar; `http(s)` de fora abre em aba nova. O resto
 * (`mailto:`, âncora) segue o navegador.
 */
export function classifyHref(href: string | null | undefined, origin?: string | null): HrefKind {
  const raw = (href ?? '').trim()
  if (!raw) return { type: 'other' }
  if (raw.startsWith('/') && !raw.startsWith('//')) return { type: 'internal', path: raw }
  if (raw.startsWith('//')) return { type: 'external', href: `https:${raw}` }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { type: 'other' }
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { type: 'other' }
  if (origin && url.origin === origin) return { type: 'internal', path: `${url.pathname}${url.search}${url.hash}` || '/' }
  return { type: 'external', href: url.href }
}

/** Nomes das pessoas pelos ids (diretório da empresa, com a proposta de reserva). */
export function namesFor(ids: readonly string[], people: readonly AssistantPerson[]): string[] {
  const byId = new Map(people.map((p) => [p.id, p.name]))
  return ids.map((id) => byId.get(id) ?? id)
}
