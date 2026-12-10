// Comentários v2 (spec docs/specs/2026/q4/q4-3/central/10-comentarios.md): o
// markdown leve (sem caminho para HTML), as conversas com respostas, o "novo",
// a junção do otimista com o servidor e o rascunho. Compila os MÓDULOS DE
// VERDADE com o esbuild do projeto, como o comment-mentions.test.mjs.
// Uso: node scripts/harness/comment-v2.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')

async function load(rel) {
  const out = await esbuild.build({
    entryPoints: [path.join(ROOT, rel)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    alias: { '@': path.join(ROOT, 'src') },
  })
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'comment-v2-')), 'm.mjs')
  fs.writeFileSync(tmp, out.outputFiles[0].text)
  return import(pathToFileURL(tmp).href)
}

const md = await load('src/components/collaboration/comment-markdown.ts')
const th = await load('src/components/collaboration/comment-thread.ts')

// localStorage de mentira para o rascunho.
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  key: (i) => [...store.keys()][i] ?? null,
  get length() {
    return store.size
  },
}
const dr = await load('src/components/collaboration/comment-drafts.ts')

/** Junta a árvore inline em texto com marcas, para comparar fácil. */
function show(nodes) {
  return nodes
    .map((n) => {
      switch (n.t) {
        case 'text':
          return n.v
        case 'mention':
          return `{@${n.v.slice(1)}}`
        case 'strong':
          return `<b>${show(n.c)}</b>`
        case 'em':
          return `<i>${show(n.c)}</i>`
        case 'code':
          return `<c>${n.v}</c>`
        case 'br':
          return '|'
        case 'link':
          return `<a ${n.href}>${show(n.c)}</a>`
      }
    })
    .join('')
}

test('markdown leve: negrito, itálico, código e link', () => {
  assert.equal(show(md.parseInline('**Prioridade**: `cropper.ts` linha 88?')), '<b>Prioridade</b>: <c>cropper.ts</c> linha 88?')
  assert.equal(show(md.parseInline('isso é _importante_ e *também*')), 'isso é <i>importante</i> e <i>também</i>')
  // snake_case e 2*3*4 não viram itálico.
  assert.equal(show(md.parseInline('use user_id_novo e 2*3*4')), 'use user_id_novo e 2*3*4')
  assert.equal(show(md.parseInline('veja [o print](https://nevo.app/x?a=1) ou https://exemplo.com/a.')), 'veja <a https://nevo.app/x?a=1>o print</a> ou <a https://exemplo.com/a>https://exemplo.com/a</a>.')
  // Dentro do código nada é marcação.
  assert.equal(show(md.parseInline('`**não**`')), '<c>**não**</c>')
})

test('markdown leve: link perigoso vira texto (XSS)', () => {
  for (const evil of [
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x](data:text/html;base64,PHNjcmlwdD4=)',
    '[x](vbscript:msgbox)',
    '[x](//evil.com)',
  ]) {
    const nodes = md.parseInline(evil)
    assert.ok(!nodes.some((n) => n.t === 'link'), `virou link: ${evil}`)
  }
  assert.equal(md.safeHref('javascript:alert(1)'), null)
  assert.equal(md.safeHref('https://ok.com/a b'), 'https://ok.com/a%20b')
  assert.equal(md.safeHref('mailto:ana@nevo.test'), 'mailto:ana@nevo.test')
  // HTML cru continua texto: o componente desenha com h(), nunca v-html.
  const blocks = md.parseComment('<img src=x onerror=alert(1)> <script>alert(1)</script>')
  assert.equal(blocks[0].t, 'p')
  assert.equal(show(blocks[0].c), '<img src=x onerror=alert(1)> <script>alert(1)</script>')
})

test('markdown leve: blocos (lista, numerada, citação, código, quebra de linha)', () => {
  const blocks = md.parseComment('Passos:\n- abrir\n- recortar\n\n1. um\n2. dois\n\n> **Ana:** olha\n> isso\n\n```\nconst a = 1\n```\nfim\nlinha 2')
  assert.deepEqual(
    blocks.map((b) => b.t),
    ['p', 'ul', 'ol', 'quote', 'pre', 'p'],
  )
  assert.deepEqual(blocks[1].items.map(show), ['abrir', 'recortar'])
  assert.equal(blocks[2].start, 1)
  assert.equal(show(blocks[3].c[0].c), '<b>Ana:</b> olha|isso')
  assert.equal(blocks[4].v, 'const a = 1')
  assert.equal(show(blocks[5].c), 'fim|linha 2')
})

test('markdown leve: menção destacada dentro e fora da marcação', () => {
  const names = ['Marcel Duarte', 'Letícia Moraes']
  assert.equal(show(md.parseInline('@Marcel Duarte olha **@leticia**', names)), '{@Marcel Duarte} olha <b>{@leticia}</b>')
  assert.equal(show(md.parseInline('mande para nicolas@nevo.test', names)), 'mande para nicolas@nevo.test')
})

test('citar e formatar', () => {
  assert.equal(md.quoteFor('Letícia Moraes', 'Vou   reduzir\npara 2048'), '> **Letícia Moraes:** Vou reduzir para 2048\n\n')
  assert.ok(md.quoteFor('A', 'x'.repeat(400)).length < 300)
  assert.equal(md.plainText('**Olá** _time_, veja `x` e [link](https://a.b)'), 'Olá time, veja x e link')
  assert.deepEqual(md.wrapSelection('abc', 0, 3, 'bold'), { value: '**abc**', start: 2, end: 5 })
  assert.deepEqual(md.wrapSelection('abc', 3, 3, 'code'), { value: 'abc``', start: 4, end: 4 })
  assert.equal(md.wrapSelection('um\ndois', 0, 7, 'list').value, '- um\n- dois')
  assert.equal(md.wrapSelection('- um\n- dois', 0, 11, 'list').value, 'um\ndois')
  const link = md.wrapSelection('veja aqui', 5, 9, 'link')
  assert.equal(link.value, 'veja [aqui](https://)')
  assert.equal(link.value.slice(link.start, link.end), 'https://')
})

const at = (min) => new Date(Date.UTC(2026, 11, 10, 12, min)).toISOString()
const c = (id, min, extra = {}) => ({
  id,
  companyId: 'co',
  entityType: 'ACTIVITY',
  entityId: 'a',
  authorId: 'outro',
  author: { id: 'outro', name: 'Outro', email: '' },
  body: id,
  mentions: [],
  createdAt: at(min),
  updatedAt: at(min),
  reactions: [],
  parentId: null,
  ...extra,
})

test('conversas: respostas embaixo do pai, órfã vira solta', () => {
  const threads = th.buildThreads([c('r2', 5, { parentId: 'p' }), c('p', 1), c('q', 3), c('r1', 4, { parentId: 'p' }), c('orfa', 2, { parentId: 'sumiu' })])
  assert.deepEqual(
    threads.map((t) => [t.root.id, t.replies.map((r) => r.id)]),
    [
      ['p', ['r1', 'r2']],
      ['orfa', []],
      ['q', []],
    ],
  )
})

test('novo: dos outros, depois da leitura; linha "Novos" no primeiro solto novo', () => {
  const list = [c('p', 1), c('r', 9, { parentId: 'p' }), c('meu', 8, { authorId: 'eu' }), c('q', 10), c('z', 11)]
  const threads = th.buildThreads(list)
  const since = at(5)
  assert.equal(th.unreadCount(list, 'eu', since), 3)
  assert.equal(th.dividerBefore(threads, 'eu', since), 'q')
  // O primeiro novo na ordem da tela é a resposta na conversa antiga.
  assert.equal(th.firstUnread(threads, 'eu', since), 'r')
  assert.equal(th.unreadCount(list, 'eu', null), 0)
  // Otimista e apagado nunca são "novos".
  assert.equal(th.isUnread(c('x', 20, { status: 'sending' }), 'eu', since), false)
  assert.equal(th.isUnread(c('y', 20, { deletedAt: at(21) }), 'eu', since), false)
})

test('otimista: a confirmação troca o provisório (socket antes do POST não duplica)', () => {
  let list = [c('p', 1)]
  const temp = c('tmp-1', 2, { clientId: 'tmp-1', status: 'sending' })
  list = th.upsertComment(list, temp)
  // O socket chega primeiro, com o id real e o clientId.
  list = th.upsertComment(list, c('real', 2, { clientId: 'tmp-1' }))
  assert.deepEqual(list.map((x) => x.id), ['p', 'real'])
  // Depois a resposta do POST: mesmo id, nada duplica.
  list = th.upsertComment(list, c('real', 2, { clientId: 'tmp-1', body: 'final' }))
  assert.deepEqual(list.map((x) => [x.id, x.body]), [['p', 'p'], ['real', 'final']])
  // Comentário de outra pessoa com o mesmo clientId (impossível, mas) não apaga o meu confirmado.
  list = th.upsertComment(list, c('outro', 3, { clientId: 'tmp-1' }))
  assert.equal(list.length, 3)
})

test('apagar: some; com resposta viva vira "apagado"; o último filho leva o pai apagado junto', () => {
  let list = [c('p', 1), c('r', 2, { parentId: 'p' }), c('s', 3)]
  list = th.removeComment(list, 's')
  assert.deepEqual(list.map((x) => x.id), ['p', 'r'])
  list = th.removeComment(list, 'p')
  assert.equal(list.find((x) => x.id === 'p').body, '')
  assert.ok(list.find((x) => x.id === 'p').deletedAt)
  list = th.removeComment(list, 'r')
  assert.deepEqual(list, [])
})

test('editado e hora', () => {
  assert.equal(th.wasEdited(c('a', 1, { editedAt: null })), false)
  assert.equal(th.wasEdited(c('a', 1, { editedAt: at(3) })), true)
  // API antiga (sem editedAt): diferença de updatedAt.
  const old = c('a', 1)
  delete old.editedAt
  old.updatedAt = at(4)
  assert.equal(th.wasEdited(old), true)
  const now = new Date(2026, 11, 10, 15, 0)
  assert.equal(th.formatCommentTime(new Date(2026, 11, 10, 14, 59, 40).toISOString(), now).short, 'agora')
  assert.equal(th.formatCommentTime(new Date(2026, 11, 10, 14, 55).toISOString(), now).short, 'há 5 min')
  assert.equal(th.formatCommentTime(new Date(2026, 11, 10, 9, 5).toISOString(), now).short, '09:05')
  assert.equal(th.formatCommentTime(new Date(2026, 11, 9, 18, 30).toISOString(), now).short, 'ontem, 18:30')
  assert.equal(th.formatCommentTime(new Date(2026, 10, 3, 8, 0).toISOString(), now).short, '3 nov, 08:00')
  assert.equal(th.formatCommentTime(new Date(2025, 10, 3, 8, 0).toISOString(), now).short, '3 nov 2025')
})

test('rascunho por tarefa e por resposta; vazio apaga; velho é limpo', () => {
  const key = dr.draftKey({ userId: 'u', companyId: 'co', entityType: 'ACTIVITY', entityId: 'a' })
  const reply = dr.draftKey({ userId: 'u', companyId: 'co', entityType: 'ACTIVITY', entityId: 'a', parentId: 'p' })
  assert.notEqual(key, reply)
  dr.saveDraft(key, 'meio escrito', [{ id: 'f', filename: 'Captura.png', mimeType: 'image/png', size: 1, url: 'https://s/f' }])
  assert.equal(dr.loadDraft(key).text, 'meio escrito')
  assert.equal(dr.loadDraft(key).files[0].id, 'f')
  dr.saveDraft(key, '   ', [])
  assert.equal(dr.loadDraft(key), null)
  dr.saveDraft(reply, 'resposta', [])
  store.set('comments.draft.v1.velho', JSON.stringify({ text: 'x', files: [], at: Date.now() - 40 * 864e5 }))
  dr.purgeOldDrafts()
  assert.equal(store.has('comments.draft.v1.velho'), false)
  assert.equal(dr.loadDraft(reply).text, 'resposta')
  // Armazenamento quebrado não derruba nada.
  store.set(key, '{quebrado')
  assert.equal(dr.loadDraft(key), null)
})
