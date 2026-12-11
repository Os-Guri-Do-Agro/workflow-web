// Testes das regras puras do assistente da plataforma
// (src/components/assistant/assistant-actions.ts, spec
// docs/specs/2026/q4/q4-3/central/16-assistente-da-plataforma.md):
// - proposta -> corpo de cada rota que a tela já usa (D5, D6);
// - texto simples -> HTML do editor (descrição da tarefa e nota);
// - conversa no localStorage: grava as últimas 40, volta do reload, pendente
//   vira "interrompida", confirmação no ar vira erro honesto (D8);
// - contexto da tela (D7), histórico do próximo envio, sugestões (D11) e
//   links internos/externos da resposta.
//
// O módulo só tem `import type`: roda direto, sem esbuild.
// Uso: node --experimental-strip-types scripts/harness/assistant-actions.test.mjs
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let passed = 0
const test = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok  ${name}`)
}

const a = await import(pathToFileURL(path.join(root, 'src/components/assistant/assistant-actions.ts')).href)

// ── Propostas de exemplo (o contrato fixo da spec) ───────────────────────────
const createTask = {
  id: 'p1',
  kind: 'create_task',
  summary: 'Revisar o contrato na sexta',
  data: {
    monthId: 'm-dez',
    monthLabel: 'Dezembro',
    title: 'Revisar o contrato',
    description: 'Ler as cláusulas de multa.\nConferir o prazo de <aviso> & rescisão.\n\n- Cláusula 4\n- Cláusula **9**',
    dueDate: '2026-12-11',
    status: 'TODO',
    responsibles: [{ id: 'u-leo', name: 'Leonardo' }],
  },
}

const updateTask = {
  id: 'p2',
  kind: 'update_task',
  summary: 'Descrição mais clara',
  data: {
    taskId: 't-1',
    monthId: 'm-dez',
    taskTitle: 'Landing nova',
    changes: { description: 'Objetivo: subir a landing.\nCritérios:\n- Mobile ok', status: 'IN_PROGRESS' },
    before: {
      title: 'Landing nova',
      description: '<p>Subir landing</p>',
      dueDate: '2026-12-20T12:00:00.000Z',
      status: 'TODO',
      responsibles: [{ id: 'u-ana', name: 'Ana' }],
    },
  },
}

const comment = {
  id: 'p3',
  kind: 'add_comment',
  summary: 'Comentar',
  data: { entityType: 'ACTIVITY', entityId: 't-1', monthId: 'm-dez', entityTitle: 'Landing nova', body: '  Feito o deploy, @Ana confere?  ' },
}

const note = { id: 'p4', kind: 'create_note', summary: 'Nota', data: { title: '  ', content: '# Reunião\nPontos:\n1. Preço\n2. Prazo' } }

const shortLink = {
  id: 'p5',
  kind: 'create_short_link',
  summary: 'Link do post',
  data: {
    targetUrl: ' https://nevo.app/precos?utm_source=instagram ',
    label: 'Post do feed',
    scope: 'company',
    utm: { source: 'instagram', medium: ' social ', campaign: 'black-friday' },
  },
}

const timer = { id: 'p6', kind: 'start_timer', summary: 'Ligar', data: { taskId: 't-1', monthId: 'm-dez', taskTitle: 'Landing nova' } }

// ── Texto simples -> HTML do editor ──────────────────────────────────────────
await test('cada linha vira parágrafo, como o Enter do editor', () => {
  assert.equal(a.textToEditorHtml('Primeira\nSegunda'), '<p>Primeira</p><p>Segunda</p>')
})
await test('linha em branco não vira parágrafo vazio; espaço sobrando sai', () => {
  assert.equal(a.textToEditorHtml('  Um  \n\n\n  Dois '), '<p>Um</p><p>Dois</p>')
  assert.equal(a.textToEditorHtml(''), '')
  assert.equal(a.textToEditorHtml('\r\n\r\n'), '')
})
await test('markup digitado é escapado antes de qualquer marca (nunca vira tag)', () => {
  assert.equal(a.textToEditorHtml('a < b & <img src=x onerror=alert(1)>'), '<p>a &lt; b &amp; &lt;img src=x onerror=alert(1)&gt;</p>')
})
await test('lista com "- " e numerada viram ul/ol com <li><p> (forma do StarterKit)', () => {
  assert.equal(a.textToEditorHtml('Itens:\n- um\n- dois\nfim'), '<p>Itens:</p><ul><li><p>um</p></li><li><p>dois</p></li></ul><p>fim</p>')
  assert.equal(a.textToEditorHtml('1. a\n2) b'), '<ol><li><p>a</p></li><li><p>b</p></li></ol>')
  assert.equal(a.textToEditorHtml('- a\n1. b'), '<ul><li><p>a</p></li></ul><ol><li><p>b</p></li></ol>')
})
await test('negrito e código inline viram marca; título só na nota', () => {
  assert.equal(a.textToEditorHtml('É **urgente** rodar `npm test`'), '<p>É <strong>urgente</strong> rodar <code>npm test</code></p>')
  assert.equal(a.textToEditorHtml('# Título'), '<p># Título</p>')
  assert.equal(a.textToEditorHtml('# Título\n## Sub', { headings: true }), '<h1>Título</h1><h2>Sub</h2>')
})
await test('HTML do editor volta a texto simples para o "antes"', () => {
  assert.equal(a.htmlToText('<p>Um</p><p>Dois &amp; três</p>'), 'Um\nDois & três')
  assert.equal(a.htmlToText('<ul><li><p>a</p></li><li><p>b</p></li></ul>'), '- a\n- b')
  assert.equal(a.htmlToText('linha legada\nsem tag'), 'linha legada\nsem tag')
  assert.equal(a.htmlToText('<p>com<br>quebra</p><p></p>'), 'com\nquebra')
  assert.equal(a.htmlToText(null), '')
})

// ── create_task -> POST /activity ────────────────────────────────────────────
await test('create_task: corpo do POST /activity com HTML, prazo ao meio-dia UTC e responsáveis', () => {
  const draft = a.initialDraft(createTask)
  assert.equal(draft.dueDate, '2026-12-11')
  assert.deepEqual(draft.responsibleIds, ['u-leo'])
  const body = a.toCreateTaskBody(draft)
  assert.deepEqual(body, {
    title: 'Revisar o contrato',
    description:
      '<p>Ler as cláusulas de multa.</p><p>Conferir o prazo de &lt;aviso&gt; &amp; rescisão.</p><ul><li><p>Cláusula 4</p></li><li><p>Cláusula <strong>9</strong></p></li></ul>',
    priorityNumber: 0,
    monthId: 'm-dez',
    status: 'TODO',
    responsibleUserIds: ['u-leo'],
    dueDate: '2026-12-11T12:00:00.000Z',
  })
})
await test('create_task: sem prazo não manda dueDate; status estranho cai em A fazer; ids repetidos saem', () => {
  const draft = { ...a.initialDraft(createTask), dueDate: '', status: 'XPTO', responsibleIds: ['u1', 'u1', 'u2'] }
  const body = a.toCreateTaskBody(draft)
  assert.equal('dueDate' in body, false)
  assert.equal(body.status, 'TODO')
  assert.deepEqual(body.responsibleUserIds, ['u1', 'u2'])
})
await test('create_task: edição no cartão vence a proposta (título, mês, status Revisados)', () => {
  const draft = { ...a.initialDraft(createTask), title: '  Outro título ', monthId: 'm-jan', status: 'REVIEWED' }
  const body = a.toCreateTaskBody(draft)
  assert.equal(body.title, 'Outro título')
  assert.equal(body.monthId, 'm-jan')
  assert.equal(body.status, 'REVIEWED')
})
await test('create_task: conferência local pede título e mês', () => {
  const entry = a.newEntry(createTask)
  assert.equal(a.draftProblem(entry), null)
  entry.draft.title = '   '
  assert.match(a.draftProblem(entry), /título/)
  entry.draft.title = 'ok'
  entry.draft.monthId = ''
  assert.match(a.draftProblem(entry), /mês/)
})

// ── update_task -> PATCH /activity/:id + PATCH /activity/:id/status ──────────
await test('update_task: só os campos da proposta, descrição em HTML, status pela rota própria', () => {
  assert.deepEqual(a.changedFields(updateTask), ['description', 'status'])
  const draft = a.initialDraft(updateTask)
  assert.equal(draft.description, 'Objetivo: subir a landing.\nCritérios:\n- Mobile ok')
  assert.equal(draft.dueDate, '2026-12-20')
  const req = a.toUpdateTaskRequests(updateTask, draft)
  assert.deepEqual(req, {
    taskId: 't-1',
    patch: { description: '<p>Objetivo: subir a landing.</p><p>Critérios:</p><ul><li><p>Mobile ok</p></li></ul>' },
    status: 'IN_PROGRESS',
    fields: ['descrição', 'status'],
  })
})
await test('update_task: campo devolvido ao valor de antes não grava; nada mudou é recusado no cartão', () => {
  const entry = a.newEntry(updateTask)
  entry.draft.description = 'Subir landing'
  entry.draft.status = 'TODO'
  const req = a.toUpdateTaskRequests(updateTask, entry.draft)
  assert.equal(req.patch, null)
  assert.equal(req.status, null)
  assert.match(a.draftProblem(entry), /Nada mudou/)
})
await test('update_task: prazo limpo vira null (apaga no banco), prazo novo ao meio-dia, responsáveis pelo conjunto', () => {
  const p = {
    ...updateTask,
    data: { ...updateTask.data, changes: { dueDate: null, responsibles: [{ id: 'u-leo', name: 'Leonardo' }], title: 'Landing v2' } },
  }
  const draft = a.initialDraft(p)
  assert.equal(draft.dueDate, '')
  assert.deepEqual(draft.responsibleIds, ['u-leo'])
  let req = a.toUpdateTaskRequests(p, draft)
  assert.deepEqual(req.patch, { title: 'Landing v2', dueDate: null, responsibleUserIds: ['u-leo'] })
  assert.equal(req.status, null)
  req = a.toUpdateTaskRequests(p, { ...draft, dueDate: '2027-01-05', responsibleIds: ['u-ana'] })
  assert.deepEqual(req.patch, { title: 'Landing v2', dueDate: '2027-01-05T12:00:00.000Z' })
  const empty = a.newEntry(p)
  empty.draft.title = '  '
  assert.match(a.draftProblem(empty), /título/)
})

// ── add_comment -> POST /comments ────────────────────────────────────────────
await test('add_comment: corpo do POST /comments com o texto aparado e as menções resolvidas', () => {
  const entry = a.newEntry(comment)
  assert.deepEqual(a.toCommentBody(comment, entry.draft, ['u-ana', 'u-ana']), {
    entityType: 'ACTIVITY',
    entityId: 't-1',
    body: 'Feito o deploy, @Ana confere?',
    mentions: ['u-ana'],
  })
  entry.draft.body = ' '
  assert.match(a.draftProblem(entry), /comentário/)
})

// ── create_note -> POST /notes ───────────────────────────────────────────────
await test('create_note: título vazio vira "Sem título" (como o editor) e o conteúdo vira HTML com título', () => {
  const draft = a.initialDraft(note)
  assert.deepEqual(a.toNoteBody(draft), {
    title: 'Sem título',
    content: '<h1>Reunião</h1><p>Pontos:</p><ol><li><p>Preço</p></li><li><p>Prazo</p></li></ol>',
  })
  const entry = a.newEntry({ ...note, data: { title: '', content: ' ' } })
  assert.match(a.draftProblem(entry), /vazia/)
})

// ── create_short_link -> POST /short-link ────────────────────────────────────
await test('create_short_link: empresa leva o companyId ativo; UTM aparado; vazio não vai', () => {
  const draft = a.initialDraft(shortLink)
  assert.deepEqual(a.toShortLinkBody(draft, 'c-1'), {
    targetUrl: 'https://nevo.app/precos?utm_source=instagram',
    label: 'Post do feed',
    companyId: 'c-1',
    utmSource: 'instagram',
    utmMedium: 'social',
    utmCampaign: 'black-friday',
  })
})
await test('create_short_link: pessoal vai sem companyId (como o Encurtador)', () => {
  const draft = { ...a.initialDraft(shortLink), scope: 'personal', label: '' }
  const body = a.toShortLinkBody(draft, 'c-1')
  assert.equal('companyId' in body, false)
  assert.equal('label' in body, false)
})
await test('create_short_link: URL conferida antes de sair', () => {
  assert.equal(a.looksLikeUrl('nevo.app/precos'), true)
  assert.equal(a.looksLikeUrl('https://nevo.app'), true)
  assert.equal(a.looksLikeUrl('javascript:alert(1)'), false)
  assert.equal(a.looksLikeUrl('não é url'), false)
  assert.equal(a.looksLikeUrl('localhost'), false)
  const entry = a.newEntry({ ...shortLink, data: { ...shortLink.data, targetUrl: 'ftp://x.y' } })
  assert.match(a.draftProblem(entry), /URL/)
})

// ── start_timer -> POST /time/start ──────────────────────────────────────────
await test('start_timer: corpo do POST /time/start com a tarefa, a empresa e o título como descrição', () => {
  assert.deepEqual(a.toTimerBody(timer, 'c-1'), { activityId: 't-1', companyId: 'c-1', description: 'Landing nova' })
  assert.equal(a.draftProblem(a.newEntry(timer)), null)
})

// ── Depois de confirmar ──────────────────────────────────────────────────────
await test('turno sintético de cada ação (vai no histórico do próximo envio)', () => {
  assert.equal(
    a.confirmationText(a.newEntry(createTask), { label: 'Revisar o contrato', monthLabel: 'Dezembro' }),
    'Ação confirmada: tarefa "Revisar o contrato" criada em Dezembro.',
  )
  assert.equal(
    a.confirmationText(a.newEntry(updateTask), { label: 'Landing nova', fields: ['descrição', 'status'] }),
    'Ação confirmada: tarefa "Landing nova" atualizada (descrição, status).',
  )
  assert.equal(a.confirmationText(a.newEntry(comment), { label: 'x' }), 'Ação confirmada: comentário publicado na tarefa "Landing nova".')
  assert.equal(a.confirmationText(a.newEntry(note), { label: 'Sem título' }), 'Ação confirmada: nota "Sem título" criada.')
  assert.equal(
    a.confirmationText(a.newEntry(shortLink), { label: 'x', shortUrl: 'https://api/l/abc' }),
    'Ação confirmada: link curto https://api/l/abc criado para https://nevo.app/precos?utm_source=instagram.',
  )
  assert.equal(a.confirmationText(a.newEntry(timer), { label: 'x' }), 'Ação confirmada: cronômetro ligado na tarefa "Landing nova".')
  for (const p of [createTask, updateTask, comment, note, shortLink, timer]) {
    assert.ok(!a.confirmationText(a.newEntry(p), { label: 'x' }).includes('—'))
  }
})
await test('invalidação: as chaves dos composables donos de cada tela', () => {
  assert.deepEqual(a.invalidationKeys('update_task', { taskId: 't-1' })[0], ['activity', 't-1'])
  assert.ok(a.invalidationKeys('create_task').some((k) => k[0] === 'boards'))
  assert.deepEqual(a.invalidationKeys('create_note'), [['notes', 'list'], ['notes', 'folders']])
  assert.deepEqual(a.invalidationKeys('create_short_link'), [['short-links']])
  assert.ok(a.invalidationKeys('start_timer').some((k) => k[0] === 'time'))
  assert.ok(a.invalidationKeys('add_comment').some((k) => k[0] === 'comments'))
})
await test('rota do item: painel da tarefa no board do mês', () => {
  assert.equal(a.taskRoute('m-dez', 't-1'), '/tasks/m-dez?task=t-1')
})
await test('verbos dos botões', () => {
  assert.deepEqual(
    ['create_task', 'update_task', 'add_comment', 'create_note', 'create_short_link', 'start_timer'].map(a.verbFor),
    ['Criar tarefa', 'Salvar mudanças', 'Comentar', 'Criar nota', 'Encurtar', 'Ligar cronômetro'],
  )
})

// ── Conversa no localStorage ─────────────────────────────────────────────────
await test('chave por pessoa e empresa', () => {
  assert.equal(a.conversationKey('u1', 'c1'), 'assistant.chat.v1.u1.c1')
  assert.notEqual(a.conversationKey('u1', 'c1'), a.conversationKey('u1', 'c2'))
})
await test('grava as últimas 40 mensagens e volta igual (com cartões e estado)', () => {
  const msgs = Array.from({ length: 45 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', content: `t${i}` }))
  const done = a.newEntry(createTask)
  done.status = 'done'
  done.result = { label: 'Revisar o contrato', to: '/tasks/m-dez?task=x', monthLabel: 'Dezembro' }
  const discarded = a.newEntry(note)
  discarded.status = 'discarded'
  const failed = a.newEntry(shortLink)
  failed.status = 'error'
  failed.error = 'URL inválida'
  failed.draft.label = 'editado'
  msgs[44] = { id: 'm44', role: 'assistant', content: 'pronto', proposals: [done, discarded, failed], toolLabel: 'Buscando', sources: [] }
  const back = a.restoreConversation(a.serializeConversation(msgs))
  assert.equal(back.length, 40)
  assert.equal(back[0].id, 'm5')
  const last = back[39]
  assert.equal(last.toolLabel, undefined)
  assert.equal(last.proposals.length, 3)
  assert.equal(last.proposals[0].status, 'done')
  assert.deepEqual(last.proposals[0].result, { label: 'Revisar o contrato', to: '/tasks/m-dez?task=x', monthLabel: 'Dezembro' })
  assert.equal(last.proposals[1].status, 'discarded')
  assert.equal(last.proposals[2].status, 'error')
  assert.equal(last.proposals[2].error, 'URL inválida')
  assert.equal(last.proposals[2].draft.label, 'editado')
})
await test('pendente no reload volta como "interrompida" (com o retry guardado)', () => {
  const raw = a.serializeConversation([
    { id: 'u', role: 'user', content: 'oi' },
    { id: 'p', role: 'assistant', content: 'meio texto', pending: true, runId: 'run_1', retryOf: 'oi' },
  ])
  const back = a.restoreConversation(raw)
  assert.equal(back[1].pending, undefined)
  assert.equal(back[1].error, 'A resposta foi interrompida. Tente de novo.')
  assert.equal(back[1].content, '')
  assert.equal(back[1].retryOf, 'oi')
})
await test('confirmação no ar no reload vira erro honesto, cartão editável', () => {
  const sending = a.newEntry(createTask)
  sending.status = 'sending'
  const back = a.restoreConversation(a.serializeConversation([{ id: 'x', role: 'assistant', content: 'c', proposals: [sending] }]))
  assert.equal(back[0].proposals[0].status, 'error')
  assert.match(back[0].proposals[0].error, /interrompida/)
})
await test('lixo no disco não quebra: JSON ruim, versão velha, item sem forma', () => {
  assert.deepEqual(a.restoreConversation(null), [])
  assert.deepEqual(a.restoreConversation('{nao json'), [])
  assert.deepEqual(a.restoreConversation(JSON.stringify({ v: 0, messages: [] })), [])
  const back = a.restoreConversation(
    JSON.stringify({
      v: 1,
      messages: [
        { id: 1, role: 'user', content: 'x' },
        { id: 'ok', role: 'robot', content: 'x' },
        { id: 'ok2', role: 'assistant', content: 'y', proposals: [{ proposal: { id: 'z', kind: 'delete_all', data: {} } }, { proposal: createTask, status: 'weird', draft: { title: 7, scope: 'x' } }] },
      ],
    }),
  )
  assert.equal(back.length, 1)
  assert.equal(back[0].proposals.length, 1)
  assert.equal(back[0].proposals[0].status, 'pending')
  assert.equal(back[0].proposals[0].draft.title, 'Revisar o contrato')
  assert.equal(back[0].proposals[0].draft.scope, 'company')
})
await test('"feito" sem resultado não volta como feito; link do resultado só interno', () => {
  const e = a.newEntry(note)
  e.status = 'done'
  const r1 = a.restoreConversation(a.serializeConversation([{ id: 'x', role: 'assistant', content: 'c', proposals: [e] }]))
  assert.equal(r1[0].proposals[0].status, 'pending')
  e.result = { label: 'n', to: 'javascript:alert(1)' }
  const r2 = a.restoreConversation(a.serializeConversation([{ id: 'x', role: 'assistant', content: 'c', proposals: [e] }]))
  assert.equal(r2[0].proposals[0].result.to, undefined)
})

// ── Histórico do próximo envio ───────────────────────────────────────────────
await test('histórico: sem pendente nem erro, sintético encosta na resposta, começa pela pessoa', () => {
  const h = a.buildHistory([
    { id: '0', role: 'assistant', content: 'sobra do começo' },
    { id: '1', role: 'user', content: 'cria a tarefa' },
    { id: '2', role: 'assistant', content: 'O cartão está pronto para conferir.' },
    { id: '3', role: 'assistant', content: 'Ação confirmada: tarefa "X" criada em Dezembro.', synthetic: true },
    { id: '4', role: 'user', content: 'falhou', error: 'erro' },
    { id: '5', role: 'assistant', content: '', pending: true },
  ])
  assert.deepEqual(h, [
    { role: 'user', content: 'cria a tarefa' },
    { role: 'assistant', content: 'O cartão está pronto para conferir.\n\nAção confirmada: tarefa "X" criada em Dezembro.' },
  ])
})
await test('histórico: no máximo 8 turnos e teto de tamanho por turno', () => {
  const msgs = Array.from({ length: 20 }, (_, i) => ({ id: `${i}`, role: i % 2 ? 'assistant' : 'user', content: `t${i}` }))
  const h = a.buildHistory(msgs)
  assert.equal(h.length, 8)
  assert.equal(h[0].role, 'user')
  const long = a.buildHistory([{ id: 'a', role: 'user', content: 'x'.repeat(5000) }])
  assert.equal(long[0].content.length, 4000)
})

// ── Contexto da tela ─────────────────────────────────────────────────────────
await test('contexto: painel da tarefa no board do mês (?task=) e página cheia', () => {
  assert.deepEqual(
    a.buildAgentContext({ path: '/tasks/m1', params: { month: 'm1' }, query: { task: 't9' }, mode: 'board', title: 'Tarefas / Q4 / Dezembro' }),
    { path: '/tasks/m1', title: 'Tarefas / Q4 / Dezembro', mode: 'board', monthId: 'm1', taskId: 't9' },
  )
  assert.deepEqual(a.buildAgentContext({ path: '/tasks/m1/t2', params: { month: 'm1', taskId: 't2' }, query: {} }), {
    path: '/tasks/m1/t2',
    monthId: 'm1',
    taskId: 't2',
  })
})
await test('contexto: /board só manda a tarefa da empresa ativa', () => {
  const base = { path: '/board', params: {}, activeCompanyId: 'c1' }
  assert.equal(a.buildAgentContext({ ...base, query: { task: 't1', company: 'c1' } }).taskId, 't1')
  assert.equal(a.buildAgentContext({ ...base, query: { task: 't1', company: 'c2' } }).taskId, undefined)
  assert.equal(a.buildAgentContext({ ...base, query: { task: 't1' } }).taskId, 't1')
})
await test('contexto: nota aberta; "new" não é nota; id estranho e modo estranho não vão', () => {
  assert.equal(a.buildAgentContext({ path: '/notes/n1', params: { id: 'n1' } }).noteId, 'n1')
  assert.equal(a.buildAgentContext({ path: '/notes/new', params: { id: 'new' } }).noteId, undefined)
  const bad = a.buildAgentContext({ path: '/tasks/x', params: { month: 'a b<script>' }, query: { task: 'y'.repeat(65) }, mode: 'hacker' })
  assert.deepEqual(bad, { path: '/tasks/x' })
})
await test('contexto: caminho até 300 e título até 120', () => {
  const ctx = a.buildAgentContext({ path: `/${'a'.repeat(400)}`, title: 'b'.repeat(200) })
  assert.equal(ctx.path.length, 300)
  assert.equal(ctx.title.length, 120)
})

// ── Sugestões ────────────────────────────────────────────────────────────────
await test('sugestões por modo e com tarefa aberta', () => {
  const labels = (input) => a.suggestionsFor(input).map((s) => s.label)
  assert.deepEqual(labels({ mode: 'board' }), ['O que tenho pra hoje?', 'Criar tarefa a partir de uma ideia', 'Tarefas atrasadas'])
  assert.deepEqual(labels({ mode: 'all' }), labels({ mode: 'board' }))
  assert.deepEqual(labels({ mode: 'marketing' }), ['O que falta aprovar?', 'Encurtar um link com UTM', 'Ideias de post'])
  assert.deepEqual(labels({ mode: 'finance' }), ['Como está o mês?', 'Como lanço uma nota fiscal?'])
  assert.deepEqual(labels({ mode: 'finance', hasTask: true }).slice(0, 2), ['Melhorar a descrição desta tarefa', 'Resumir esta tarefa'])
  assert.equal(a.suggestionsFor({ mode: 'marketing' })[1].fill, true)
})

// ── Links da resposta ────────────────────────────────────────────────────────
await test('links: interno pelo router, externo em aba nova, o resto segue o navegador', () => {
  const origin = 'https://app.nevo.test'
  assert.deepEqual(a.classifyHref('/tasks/m1?task=t1', origin), { type: 'internal', path: '/tasks/m1?task=t1' })
  assert.deepEqual(a.classifyHref(`${origin}/links#x`, origin), { type: 'internal', path: '/links#x' })
  assert.deepEqual(a.classifyHref('https://analytics.google.com/x', origin), { type: 'external', href: 'https://analytics.google.com/x' })
  assert.deepEqual(a.classifyHref('//evil.com/x', origin), { type: 'external', href: 'https://evil.com/x' })
  assert.deepEqual(a.classifyHref('mailto:a@b.c', origin), { type: 'other' })
  assert.deepEqual(a.classifyHref('javascript:alert(1)', origin), { type: 'other' })
  assert.deepEqual(a.classifyHref('#topo', origin), { type: 'other' })
  assert.deepEqual(a.classifyHref('', origin), { type: 'other' })
})

console.log(`\n${passed} testes passaram`)
