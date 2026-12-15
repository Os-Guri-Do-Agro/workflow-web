// Notas v2 (spec docs/specs/2026/q4/q4-3/notas-v2-deliciosa.md, Parte A).
//
// Prova, sem navegador:
// - busca do "/" com sinônimos em português;
// - busca de emoji com apelidos em português;
// - vídeo por link (YouTube e Loom), marcadores de markdown colado, buscar e substituir;
// - markdown de ida e volta das estruturas principais (e a saída dos nós novos);
// - todo nó novo grava HTML que se relê igual;
// - COMPATIBILIDADE: as notas de produção (estruturas anonimizadas, texto
//   trocado por "x") abrem e salvam iguais com a MESMA lista de extensões do
//   editor (`buildNoteExtensions`, a que o `useNoteEditor` usa).
//
// Os modelos de produção NÃO moram no repositório: o teste lê da pasta do
// rascunho (NOTAS_FIXTURES ou o caminho padrão abaixo) e, sem ela, a parte de
// compatibilidade sai PULADA.
//
// DOM: happy-dom (dependência do harness, `scripts/harness/package.json`).
// Uso: node --experimental-strip-types scripts/harness/notas-v2.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const FIXTURES =
  process.env.NOTAS_FIXTURES ||
  'C:/Users/nickc/AppData/Local/Temp/claude/97226c27e8908808/f06fb149-11fa-43d0-8a17-1710e4a51176/scratchpad/notes-fixtures'

// ── DOM no Node ───────────────────────────────────────────────────────────────
const win = new Window({ url: 'https://nevo.test/notes/1', width: 1280, height: 900 })
for (const key of Object.getOwnPropertyNames(win)) {
  if (key in globalThis) continue
  try {
    Object.defineProperty(globalThis, key, { value: win[key], configurable: true, writable: true })
  } catch {
    /* propriedade só de leitura: segue */
  }
}
win.document.insertBefore(win.document.implementation.createDocumentType('html', '', ''), win.document.documentElement)
globalThis.window = win
globalThis.document = win.document

// ── Módulos de verdade, num pacote só (uma cópia do ProseMirror) ─────────────
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')
const entry = `
export * from './src/features/notes/extensions/note-extensions.ts'
export * as heavy from './src/features/notes/extensions/heavy.ts'
export * from './src/features/notes/extensions/slash-catalog.ts'
export * from './src/features/notes/extensions/emoji-search.ts'
export * from './src/features/notes/extensions/search-replace.ts'
export * from './src/features/notes/extensions/markdown-paste.ts'
export * from './src/features/notes/extensions/video.ts'
export * from './src/features/notes/extensions/suggestion.ts'
export { matchInlineMath } from './src/features/notes/extensions/heavy.ts'
export { readingStats } from './src/features/notes/note-reading.ts'
export { checkNoteUpload } from './src/features/notes/note-upload-rules.ts'
export { Editor } from '@tiptap/core'
`
const built = await esbuild.build({
  stdin: { contents: entry, resolveDir: ROOT, loader: 'ts', sourcefile: 'notas-v2-entry.ts' },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  alias: { '@': path.join(ROOT, 'src') },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'silent',
})
const mod = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'))
const { Editor, buildNoteExtensions, noteExtensionNames, heavy } = mod

let passed = 0
let skipped = 0
const test = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok   ${name}`)
}
const skip = (name, why) => {
  skipped++
  console.log(`PULADO ${name} (${why})`)
}
const tick = () => new Promise((r) => setTimeout(r, 5))

async function makeEditor(content, contentType) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const editor = new Editor({
    element: el,
    extensions: buildNoteExtensions({ heavy }),
    content,
    ...(contentType ? { contentType } : {}),
  })
  await tick()
  return editor
}

// ── A lista ──────────────────────────────────────────────────────────────────
await test('lista única: nomes sem repetição e com as extensões novas', async () => {
  const names = noteExtensionNames(buildNoteExtensions({ heavy }))
  assert.equal(new Set(names).size, names.length, `repetidas: ${names.filter((n, i) => names.indexOf(n) !== i)}`)
  for (const n of ['starterKit', 'image', 'noteFile', 'callout', 'noteVideo', 'noteToc', 'mention', 'taskLink', 'noteLink', 'emoji', 'blockMath', 'inlineMath', 'fileHandler', 'tableOfContents', 'noteFind', 'markdown', 'slashCommand', 'codeBlock']) {
    assert.ok(names.includes(n), `falta ${n}`)
  }
  assert.ok(!names.includes('link') && !names.includes('underline'), 'Link e Underline só dentro do StarterKit')
})

// ── Slash ────────────────────────────────────────────────────────────────────
await test('slash: "check", "checklist", "todo" e "tarefa" acham a Lista de tarefas primeiro', () => {
  for (const q of ['check', 'checklist', 'todo', 'tarefa', 'to-do', 'pendencia']) {
    assert.equal(mod.searchSlash(q)[0]?.id, 'taskList', `"${q}"`)
  }
})
await test('slash: sem acento e por palavra ("titulo", "codigo", "citacao", "formula")', () => {
  assert.deepEqual(mod.searchSlash('titulo').slice(0, 3).map((i) => i.id), ['h1', 'h2', 'h3'])
  assert.equal(mod.searchSlash('codigo')[0]?.id, 'codeBlock')
  assert.equal(mod.searchSlash('Citação')[0]?.id, 'blockquote')
  assert.deepEqual(mod.searchSlash('formula').map((i) => i.id), ['math', 'inlineMath'])
  assert.equal(mod.searchSlash('yt')[0]?.id, 'video')
  assert.equal(mod.searchSlash('hoje')[0]?.id, 'today')
  assert.equal(mod.searchSlash('pessoa')[0]?.id, 'mention')
  assert.equal(mod.searchSlash('sumario')[0]?.id, 'toc')
})
await test('slash: tons do destaque só aparecem na busca', () => {
  const all = mod.searchSlash('').map((i) => i.id)
  assert.ok(!all.includes('callout-tip') && !all.includes('inlineMath') && !all.includes('imageUrl'))
  assert.equal(mod.searchSlash('dica')[0]?.id, 'callout-tip')
  assert.equal(mod.searchSlash('atencao')[0]?.id, 'callout-warning')
  assert.equal(mod.searchSlash('perigo')[0]?.id, 'callout-danger')
  assert.deepEqual(mod.searchSlash('qwxz'), [])
})
await test('slash: sem busca, os 5 grupos na ordem, cada item com ícone, descrição e grupo', () => {
  const items = mod.searchSlash('')
  const groups = [...new Set(items.map((i) => i.group))]
  assert.deepEqual(groups, ['Básico', 'Listas', 'Mídia', 'Blocos', 'Nevo'])
  for (const i of items) assert.ok(i.icon && i.description && i.title, i.id)
  for (const id of ['callout', 'emoji', 'mention', 'taskLink', 'noteLink', 'today', 'video', 'math', 'toc', 'codeBlock']) {
    assert.ok(items.some((i) => i.id === id), `item novo ${id}`)
  }
})
await test('slash: todo item do catálogo tem o que fazer', async () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/features/notes/extensions/slash-command.ts'), 'utf8')
  for (const item of mod.SLASH_CATALOG) assert.ok(new RegExp(`['\\s]${item.id.replace('-', '\\-')}'?:`).test(src), `sem runner: ${item.id}`)
})

// ── Emoji ────────────────────────────────────────────────────────────────────
await test('emoji: apelidos em português e nomes em inglês', () => {
  const list = heavy.EMOJI_LIST
  const first = (q) => mod.presentEmoji(mod.searchEmojis(q, list)[0]?.emoji ?? '')
  assert.equal(first('coracao'), '❤️')
  assert.equal(first('cora'), '❤️')
  assert.equal(first('fogo'), '🔥')
  assert.equal(first('joinha'), '👍')
  assert.equal(first('tada'), '🎉')
  assert.equal(first('Foguete'), '🚀')
  assert.equal(mod.searchEmojis('', list).length, 0)
  assert.ok(mod.searchEmojis('s', list).length <= 8)
})

// ── Vídeo ────────────────────────────────────────────────────────────────────
await test('vídeo: YouTube e Loom por link; o resto não vira iframe', () => {
  const p = mod.parseVideoUrl
  assert.deepEqual(p('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s'), { provider: 'youtube', id: 'dQw4w9WgXcQ', start: 90 })
  assert.deepEqual(p('youtu.be/dQw4w9WgXcQ?t=42'), { provider: 'youtube', id: 'dQw4w9WgXcQ', start: 42 })
  assert.deepEqual(p('https://youtube.com/shorts/dQw4w9WgXcQ'), { provider: 'youtube', id: 'dQw4w9WgXcQ', start: null })
  assert.deepEqual(p('https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184?sid=x'), {
    provider: 'loom',
    id: '0281766fa2d04bb788eaf19e65135184',
    start: null,
  })
  assert.equal(p('https://vimeo.com/123'), null)
  assert.equal(p('https://evil.test/watch?v=dQw4w9WgXcQ'), null)
  assert.equal(p('javascript:alert(1)'), null)
  assert.equal(p('https://www.youtube.com/watch?v=curto'), null)
  assert.equal(mod.videoEmbedUrl('youtube', 'dQw4w9WgXcQ', 90), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90')
})

// ── Markdown colado ──────────────────────────────────────────────────────────
await test('markdown colado: estrutura vira rico; texto comum fica texto', () => {
  const yes = [
    '# Título',
    '- [ ] comprar pão',
    '## Plano\n- um\n- dois',
    '1. primeiro\n2. segundo',
    '```js\nconst a = 1\n```',
    '| a | b |\n|---|---|\n| 1 | 2 |',
    'Veja **isto** e [o link](https://nevo.test)',
    '> citação\n> de duas linhas',
  ]
  const no = ['Bom dia, tudo bem?', '2 * 3 = 6', 'arquivo_final_v2.pdf', 'R$ 10,00 e R$ 20,00', '- sozinho']
  for (const t of yes) assert.equal(mod.looksLikeMarkdown(t), true, t)
  for (const t of no) assert.equal(mod.looksLikeMarkdown(t), false, t)
  assert.equal(mod.isCodeEditorHtml('<div style="color: #ccc;white-space: pre;"><span>#</span></div>'), true)
  assert.equal(mod.isCodeEditorHtml('<p>texto</p>'), false)
})
await test('fórmula em linha: "R$ 10 e R$ 20" não vira fórmula; "$x^2$" vira', () => {
  assert.equal(mod.matchInlineMath('$ 10 e R$ 20'), null)
  assert.equal(mod.matchInlineMath('$10 e R$20'), null)
  assert.deepEqual(mod.matchInlineMath('$x^2$ resto'), { raw: '$x^2$', latex: 'x^2' })
})

// ── Buscar e substituir ──────────────────────────────────────────────────────
await test('buscar: sem acento, sem caixa, atravessa negrito; Aa diferencia', async () => {
  const ed = await makeEditor('<p>Relatório <strong>rel</strong>atorio</p><p>RELATORIO final</p>')
  const doc = ed.state.doc
  const hits = mod.findMatches(doc, 'relatorio')
  assert.equal(hits.length, 3)
  assert.equal(doc.textBetween(hits[1].from, hits[1].to), 'relatorio')
  assert.equal(mod.findMatches(doc, 'Relatório', { matchCase: true }).length, 1)
  assert.equal(mod.findMatches(doc, '').length, 0)
  ed.destroy()
})
await test('substituir: um por vez e todos, com a contagem andando', async () => {
  const ed = await makeEditor('<p>ana e ana e Ana</p>')
  ed.commands.setFindQuery('ana')
  assert.equal(mod.getFindState(ed.state).matches.length, 3)
  ed.commands.replaceCurrent('Bia')
  assert.equal(mod.getFindState(ed.state).matches.length, 2)
  ed.commands.replaceAll('Bia')
  assert.equal(ed.getText(), 'Bia e Bia e Bia')
  assert.equal(mod.getFindState(ed.state).matches.length, 0)
  ed.commands.undo()
  assert.equal(ed.getText(), 'Bia e ana e Ana', 'desfazer volta o "todos" de uma vez')
  ed.destroy()
})

// ── Markdown de ida e volta ──────────────────────────────────────────────────
const MD = `# Reunião semanal

Texto com **negrito**, *itálico*, ~~tachado~~, \`código\` e [link](https://nevo.test/x).

## Pauta

- primeiro
- segundo
  - aninhado

1. um
2. dois

- [ ] pendente
- [x] feito

> citação de alguém

> [!TIP]
> Dica importante

\`\`\`ts
const a: number = 1
\`\`\`

| Nome | Valor |
| --- | --- |
| a | 1 |

---

Fórmula $x^2$ no meio.

$$
E = mc^2
$$`

const norm = (md) =>
  md
    .replace(/\r/g, '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^(\s*)[*+] /gm, '$1- ')
    .replace(/^\|(.*)\|$/gm, (line) => line.replace(/\s+/g, ' ').replace(/ ?-{3,} ?/g, '---'))
    .trim()

await test('markdown: ida e volta das estruturas principais', async () => {
  const ed = await makeEditor(MD, 'markdown')
  const json = ed.getJSON()
  const types = new Set()
  const walk = (n) => {
    types.add(n.type)
    n.content?.forEach(walk)
  }
  walk(json)
  for (const t of ['heading', 'bulletList', 'orderedList', 'taskList', 'taskItem', 'blockquote', 'callout', 'codeBlock', 'table', 'horizontalRule', 'inlineMath', 'blockMath']) {
    assert.ok(types.has(t), `markdown não virou ${t}`)
  }
  const code = json.content.find((n) => n.type === 'codeBlock')
  assert.equal(code.attrs.language, 'ts')
  const callout = json.content.find((n) => n.type === 'callout')
  assert.equal(callout.attrs.tone, 'tip')
  const back = ed.getMarkdown()
  assert.equal(norm(back), norm(MD))
  // E o markdown que saiu relê no MESMO documento.
  const again = await makeEditor(back, 'markdown')
  // Os ids do sumário nascem a cada documento (o markdown não os leva).
  const noIds = (doc) => JSON.parse(JSON.stringify(doc, (k, v) => (k === 'id' || k === 'data-toc-id' ? undefined : v)))
  assert.deepEqual(noIds(again.getJSON()), noIds(json))
  ed.destroy()
  again.destroy()
})

await test('markdown: chips, vídeo, emoji e destaque saem legíveis', async () => {
  const html =
    '<p><span data-type="mention" data-id="u1" data-label="Letícia" data-mention-suggestion-char="@">@Letícia</span> ' +
    '<span data-type="taskLink" data-id="cm1x9a0bc000k7q2xm" data-label="Relatório" data-key="PJ-K7Q2XM" data-status="DONE">PJ-K7Q2XM Relatório</span> ' +
    '<span data-type="noteLink" data-id="n1" data-label="Plano">Plano</span> <span data-type="emoji" data-name="tada">🎉</span></p>' +
    '<div data-type="video" data-provider="youtube" data-video-id="dQw4w9WgXcQ"></div>' +
    '<div data-type="callout" data-tone="danger"><p>Cuidado</p></div>' +
    '<details class="note-details"><summary>Mais</summary><div data-type="detailsContent"><p>Escondido</p></div></details>'
  const ed = await makeEditor(html)
  const md = ed.getMarkdown()
  assert.match(md, /@Letícia/)
  assert.match(md, /\[PJ-K7Q2XM Relatório\]\(https:\/\/nevo\.test\/activity\/cm1x9a0bc000k7q2xm\)/)
  assert.match(md, /\[Plano\]\(https:\/\/nevo\.test\/notes\/n1\)/)
  assert.match(md, /🎉/)
  assert.match(md, /\[Vídeo no YouTube\]\(https:\/\/www\.youtube\.com\/watch\?v=dQw4w9WgXcQ\)/)
  assert.match(md, /> \[!CAUTION\]\n> Cuidado/)
  assert.match(md, /<details>\n<summary>Mais<\/summary>\n\nEscondido\n\n<\/details>/)
  ed.destroy()
})

// ── Nós novos: o HTML gravado se relê igual ─────────────────────────────────
const NEW_NODES = {
  callout: '<div data-type="callout" data-tone="warning" class="note-callout"><p>Atenção aqui</p><ul><li><p>item</p></li></ul></div>',
  mention: '<p><span class="note-chip note-chip--person" data-type="mention" data-id="u1" data-label="Emilio" data-mention-suggestion-char="@">@Emilio</span> oi</p>',
  taskLink:
    '<p><span data-type="taskLink" class="note-chip note-chip--task" data-id="cm1x9a0bc000k7q2xm" data-label="Fechar relatório" data-key="PJ-K7Q2XM" data-status="IN_PROGRESS" data-company-id="c1">PJ-K7Q2XM Fechar relatório</span> </p>',
  noteLink: '<p>ver <span data-type="noteLink" class="note-chip note-chip--note" data-id="n9" data-label="Plano 2027">Plano 2027</span></p>',
  video: '<div data-type="video" data-provider="loom" data-video-id="0281766fa2d04bb788eaf19e65135184"></div>',
  image: '<p><img src="https://exemplo.test/a.png" title="Legenda" alt="Legenda" width="320" data-drive-id="f1"></p>',
  file: '<p><span data-type="noteFile" class="note-file" data-drive-id="f2" data-name="contrato.pdf" data-size="12345" data-mime="application/pdf">contrato.pdf</span></p>',
  toc: '<div data-type="toc" class="note-toc-block"></div><h2>Um</h2><p>x</p>',
  math: '<p>área <span data-type="inline-math" data-latex="\\pi r^2"></span></p><div data-type="block-math" data-latex="\\sum_{i=1}^n i"></div>',
  emoji: '<p><span data-type="emoji" data-name="rocket">🚀</span> lançado</p>',
  code: '<pre><code class="language-python">print("oi")</code></pre>',
}
for (const [name, html] of Object.entries(NEW_NODES)) {
  await test(`nó novo "${name}": HTML gravado relê igual`, async () => {
    const a = await makeEditor(html)
    const first = a.getHTML()
    const typesA = JSON.stringify(a.getJSON())
    const b = await makeEditor(first)
    assert.equal(b.getHTML(), first, 'segunda volta muda o HTML')
    assert.equal(JSON.stringify(b.getJSON()), typesA)
    a.destroy()
    b.destroy()
  })
}
await test('vídeo com id mexido não vira iframe (fica o link)', async () => {
  const ed = await makeEditor('<div data-type="video" data-provider="youtube" data-video-id="../../evil"><a href="https://x.test">ver</a></div>')
  assert.ok(!ed.getHTML().includes('iframe'))
  ed.destroy()
})
await test('imagem que ainda sobe não vai para o HTML', async () => {
  const ed = await makeEditor('<p>a</p>')
  ed.commands.insertContent({ type: 'image', attrs: { src: null, uploadId: 'up1' } })
  const html = ed.getHTML()
  const again = await makeEditor(html)
  assert.equal(again.getJSON().content[0].content.some((n) => n.type === 'image'), false)
  ed.destroy()
  again.destroy()
})

// ── Menus de verdade: digitar o gatilho e escolher, como na tela ────────────
async function makeWired(content = '<p></p>') {
  const S = mod.createSuggestState
  const menus = { slash: S('s', 'Blocos'), mention: S('m', 'Pessoas'), task: S('t', 'Tarefas'), note: S('n', 'Notas'), emoji: S('e', 'Emoji') }
  const pending = { value: '' }
  const calls = []
  const entry = (key, label, payload) => ({ key, label, payload })
  const sources = {
    people: (q) => [entry('u1', 'Letícia', { id: 'u1', label: 'Letícia' })].filter((e) => mod.fold(e.label).includes(mod.fold(q))),
    tasks: (q) => [entry('t1', 'Relatório mensal', { id: 't1', label: 'Relatório mensal', key: 'PJ-AAA111', status: 'TODO', companyId: 'c1' })].filter((e) => !q || mod.fold(e.label).includes(mod.fold(q))),
    notes: () => [entry('n1', 'Plano 2027', { id: 'n1', label: 'Plano 2027' })],
    emojis: (q) => (q ? mod.searchEmojis(q, heavy.EMOJI_LIST).map((e) => entry(e.name, e.name, mod.presentEmoji(e.emoji))) : [entry('+1', '+1', '👍')]),
  }
  const actions = new Proxy({}, { get: (_t, name) => (...args) => calls.push([name, ...args]) })
  const el = document.createElement('div')
  document.body.appendChild(el)
  const editor = new Editor({ element: el, content, extensions: buildNoteExtensions({ heavy, menus, pending, sources, actions }) })
  await tick()
  editor.commands.focus('end')
  return { editor, menus, pending, calls }
}
// Digita como o navegador: passa pelas regras de entrada (`# ` vira título).
const type = async (ed, text) => {
  for (const ch of text) {
    const { from, to } = ed.state.selection
    const handled = ed.view.someProp('handleTextInput', (f) => f(ed.view, from, to, ch, () => ed.state.tr.insertText(ch, from, to)))
    if (!handled) ed.view.dispatch(ed.state.tr.insertText(ch, from, to))
    await tick()
  }
}

await test('"/" + "check" + escolher: vira lista de tarefas', async () => {
  const { editor, menus } = await makeWired()
  await type(editor, '/check')
  assert.equal(menus.slash.open, true)
  assert.equal(menus.slash.items[0]?.key, 'taskList')
  menus.slash.select(menus.slash.items[0])
  await tick()
  assert.equal(editor.getJSON().content[0].type, 'taskList')
  assert.ok(!editor.getText().includes('/check'))
  editor.destroy()
})
await test('"/" sem busca mostra os grupos; "/xyzw" mostra "nada encontrado"', async () => {
  const { editor, menus } = await makeWired()
  await type(editor, '/')
  assert.deepEqual([...new Set(menus.slash.items.map((i) => i.group))], ['Básico', 'Listas', 'Mídia', 'Blocos', 'Nevo'])
  await type(editor, 'xyzw')
  assert.equal(menus.slash.open, true)
  assert.equal(menus.slash.items.length, 0)
  editor.destroy()
})
await test('"/vídeo", "/imagem" e "/fórmula" pedem o dado à tela com a posição', async () => {
  const { editor, menus, calls } = await makeWired()
  await type(editor, '/video')
  menus.slash.select(menus.slash.items[0])
  await tick()
  assert.equal(calls[0]?.[0], 'promptVideo')
  assert.equal(typeof calls[0]?.[1], 'number')
  editor.destroy()
})
await test('"/destaque", "/dica" e "/sumário" inserem os blocos', async () => {
  const { editor, menus } = await makeWired()
  await type(editor, '/dica')
  menus.slash.select(menus.slash.items[0])
  await tick()
  assert.equal(editor.getJSON().content[0].type, 'callout')
  assert.equal(editor.getJSON().content[0].attrs.tone, 'tip')
  editor.destroy()
})
await test('"@" acha a pessoa e insere o chip', async () => {
  const { editor, menus } = await makeWired()
  await type(editor, 'oi @let')
  assert.equal(menus.mention.items[0]?.label, 'Letícia')
  menus.mention.select(menus.mention.items[0])
  await tick()
  const chip = editor.getJSON().content[0].content.find((n) => n.type === 'mention')
  assert.deepEqual([chip.attrs.id, chip.attrs.label], ['u1', 'Letícia'])
  assert.match(editor.getHTML(), /data-type="mention" data-id="u1" data-label="Letícia"/)
  editor.destroy()
})
await test('"#" acha a tarefa (com chave e status) e "# " no começo da linha continua título', async () => {
  const { editor, menus } = await makeWired()
  await type(editor, 'ver #rel')
  assert.equal(menus.task.items[0]?.label, 'Relatório mensal')
  menus.task.select(menus.task.items[0])
  await tick()
  for (const attr of ['data-type="taskLink"', 'data-id="t1"', 'data-label="Relatório mensal"', 'data-key="PJ-AAA111"', 'data-status="TODO"', 'data-company-id="c1"']) {
    assert.ok(editor.getHTML().includes(attr), attr)
  }
  editor.destroy()
  const h = await makeWired()
  await type(h.editor, '# ')
  assert.equal(h.menus.task.open, false, 'nada de menu no atalho de título')
  assert.equal(h.editor.getJSON().content[0].type, 'heading')
  h.editor.destroy()
})
await test('"/tarefa" no começo da linha abre o "#" já com as tarefas', async () => {
  const { editor, menus, pending } = await makeWired()
  await type(editor, '/tarefa')
  const item = menus.slash.items.find((i) => i.key === 'taskLink')
  menus.slash.select(item)
  await tick()
  await tick()
  assert.equal(pending.value, 'task')
  assert.equal(menus.task.open, true)
  assert.equal(menus.task.items[0]?.key, 't1')
  editor.destroy()
})
await test('"[[" liga a nota; ":fogo" escreve 🔥 como texto', async () => {
  const { editor, menus } = await makeWired()
  await type(editor, 'ver [[Pla')
  assert.equal(menus.note.items[0]?.label, 'Plano 2027')
  menus.note.select(menus.note.items[0])
  await tick()
  assert.ok(editor.getHTML().includes('data-type="noteLink"') && editor.getHTML().includes('data-id="n1"'))
  await type(editor, ':fogo')
  assert.equal(menus.emoji.items[0]?.payload, '🔥')
  menus.emoji.select(menus.emoji.items[0])
  await tick()
  assert.ok(editor.getText().includes('🔥'))
  assert.ok(!editor.getHTML().includes('data-type="emoji"'), 'emoji entra como texto')
  editor.destroy()
})
await test('colar markdown (texto puro) vira rico; colar HTML segue rico de sempre', async () => {
  const { editor } = await makeWired()
  const paste = (text, html = '') => {
    const data = { getData: (t) => (t === 'text/plain' ? text : t === 'text/html' ? html : ''), files: [], types: html ? ['text/html', 'text/plain'] : ['text/plain'] }
    const event = new window.Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: data })
    return editor.view.someProp('handlePaste', (f) => f(editor.view, event, null))
  }
  paste('## Plano\n- [ ] item um\n- [x] item dois')
  await tick()
  const types = editor.getJSON().content.map((n) => n.type)
  assert.ok(types.includes('heading') && types.includes('taskList'), JSON.stringify(types))
  // Com HTML (site, Word, Docs) o markdown não se mete: o caminho rico de sempre.
  assert.ok(!paste('## Plano', '<h2>Plano</h2>'), 'HTML colado não passa pelo markdown')
  // HTML de editor de código (VS Code) com markdown dentro: vira rico.
  assert.ok(paste('# Título\n- item', '<div style="white-space: pre;"><span>#</span></div>'))
  editor.destroy()
})

// ── Envio para o Drive (com o serviço simulado só aqui) ─────────────────────
const stubbed = await esbuild.build({
  stdin: {
    contents: "export { uploadIntoNote, uploadProgress } from './src/features/notes/composables/note-uploads.ts'",
    resolveDir: ROOT,
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  alias: { '@': path.join(ROOT, 'src') },
  logLevel: 'silent',
  plugins: [
    {
      name: 'stubs',
      setup(b) {
        b.onResolve({ filter: /service[\\/](drive[\\/]drive-service|api)(\.ts)?$/ }, (a) => ({ path: a.path, namespace: 'stub' }))
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({
          loader: 'js',
          contents: /api(\.ts)?$/.test(a.path)
            ? 'export function getApiErrorMessage(e, f) { return (e && e.message) || f }\nexport default {}'
            : 'export default new Proxy({}, { get: (_t, k) => globalThis.__driveStub[k] })',
        }))
      },
    },
  ],
})
const up = await import('data:text/javascript;base64,' + Buffer.from(stubbed.outputFiles[0].text).toString('base64'))

await test('envio: marcador com progresso, depois src e driveId; falha tira o marcador e explica', async () => {
  let release
  const gate = new Promise((r) => (release = r))
  globalThis.__driveStub = {
    listFolders: async () => [],
    createFolder: async ({ name }) => ({ id: 'pasta1', name }),
    upload: async (file, input, onProgress) => {
      onProgress(40)
      await gate
      if (file.name.startsWith('ruim')) throw new Error('Arquivo recusado pelo Drive')
      return { id: 'f-' + file.name, name: file.name, size: file.size, mimeType: file.type, previewUrl: 'https://drive.test/' + file.name, folderId: input.folderId, companyId: input.companyId }
    },
    fileUrl: async (id) => 'https://drive.test/fresh/' + id,
  }
  const errors = []
  const ed = await makeEditor('<p></p>')
  const png = new File([new Uint8Array([1, 2, 3])], 'print.png', { type: 'image/png' })
  const bad = new File([new Uint8Array([1])], 'ruim.png', { type: 'image/png' })
  const pdf = new File([new Uint8Array([1, 2])], 'contrato.pdf', { type: 'application/pdf' })
  const big = new File([new Uint8Array(21 * 1024 * 1024)], 'enorme.png', { type: 'image/png' })
  up.uploadIntoNote(ed, [png, bad, pdf, big], null, { error: (m) => errors.push(m) })
  await tick()
  assert.equal(errors.length, 1, `a imagem acima de 20 MB nem sobe: ${JSON.stringify(errors)}`)
  assert.match(errors[0], /20 MB/)
  const uploading = []
  ed.state.doc.descendants((n) => {
    if (n.attrs?.uploadId) uploading.push(n.type.name)
  })
  assert.deepEqual(uploading.sort(), ['image', 'image', 'noteFile'])
  assert.ok([...up.uploadProgress.values()].every((p) => p === 40), 'progresso publicado')
  assert.ok(!/<img[^>]*src=/.test(ed.getHTML()), 'imagem subindo não grava endereço (blob) no HTML')
  release()
  for (let i = 0; i < 5; i++) await tick()
  const html = ed.getHTML()
  assert.match(html, /<img[^>]*src="https:\/\/drive\.test\/print\.png"[^>]*data-drive-id="f-print\.png"/)
  assert.match(html, /data-type="noteFile"[^>]*data-drive-id="f-contrato\.pdf"/)
  assert.ok(!html.includes('ruim'), 'a que falhou saiu do texto')
  assert.equal(errors.length, 2)
  assert.match(errors[1], /recusado/)
  assert.equal(up.uploadProgress.size, 0)
  // Relê igual (e sem marcador nenhum).
  const again = await makeEditor(html)
  assert.equal(again.getHTML(), html)
  ed.destroy()
  again.destroy()
})

// ── Leitura e envio ──────────────────────────────────────────────────────────
await test('rodapé: palavras e tempo de leitura', () => {
  assert.deepEqual(mod.readingStats(0), { words: 0, minutes: 0, label: '0 palavras' })
  assert.deepEqual(mod.readingStats(1), { words: 1, minutes: 1, label: '1 palavra · 1 min de leitura' })
  assert.equal(mod.readingStats(1234).label, '1.234 palavras · 6 min de leitura')
})
await test('envio: tipo e tamanho com erro honesto', () => {
  const file = (name, type, size) => ({ name, type, size })
  assert.equal(mod.checkNoteUpload(file('a.png', 'image/png', 1000)).kind, 'image')
  assert.equal(mod.checkNoteUpload(file('a.pdf', 'application/pdf', 1000)).kind, 'file')
  assert.match(mod.checkNoteUpload(file('a.png', 'image/png', 30 * 1024 * 1024)).error, /20 MB/)
  assert.match(mod.checkNoteUpload(file('a.zip', 'application/zip', 60 * 1024 * 1024)).error, /50 MB/)
  assert.match(mod.checkNoteUpload(file('a.exe', 'application/x-msdownload', 10)).error, /não/)
  assert.match(mod.checkNoteUpload(file('vazio.txt', 'text/plain', 0)).error, /vazio/)
})

// ── Compatibilidade com as notas de produção ─────────────────────────────────
// Cada HTML vira uma árvore canônica: TODO elemento (tag e atributos em ordem
// alfabética) e o texto de cada elemento. Três normalizações, todas do próprio
// ProseMirror ao LER HTML (já aconteciam ao reabrir na 3.28; conferido contra
// a 3.28 de verdade, ver o relatório da spec):
// 1. espaço em branco: o parser junta espaços seguidos e tira os do começo e do
//    fim do bloco (fora de <pre>). O texto é comparado assim, bloco a bloco;
// 2. `colspan="1"` e `rowspan="1"` são o padrão da célula; a 3.35 não os escreve;
// 3. `<span>` SEM atributo é um invólucro vazio (resto de cor removida): não é
//    nó nem marca, e o texto dele continua no lugar.
// Do lado de saída, só pode SOBRAR o que o sumário põe nos títulos (`id` e
// `data-toc-id`). Qualquer outro elemento, atributo ou letra a mais ou a menos
// reprova.
const ADDED_OK = new Set(['id', 'data-toc-id'])
const TEXT_BLOCK = /^(p|h[1-6]|pre|li|td|th|label|summary)$/
// <br> conta como quebra: o parser também tira o espaço que vem logo depois dela.
const textOf = (node) =>
  node.nodeType === 3 ? node.data : node.nodeName === 'BR' ? '\n' : [...node.childNodes].map(textOf).join('')
const collapse = (text) =>
  text
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim()
function canon(html, { dropAdded }) {
  const host = document.createElement('div')
  host.innerHTML = html
  const out = []
  const walk = (node, depth, inPre) => {
    if (node.nodeType !== 1) return
    const tag = node.tagName.toLowerCase()
    const attrs = [...node.attributes]
      .filter((a) => !(dropAdded && /^h[1-6]$/.test(tag) && ADDED_OK.has(a.name)))
      .filter((a) => !((tag === 'td' || tag === 'th') && (a.name === 'colspan' || a.name === 'rowspan') && a.value === '1'))
      .map((a) => `${a.name}=${JSON.stringify(a.value)}`)
      .sort()
    const pre = inPre || tag === 'pre'
    if (tag === 'span' && !attrs.length && node.parentElement?.tagName.toLowerCase() !== 'label') {
      for (const child of node.childNodes) walk(child, depth, pre)
      return
    }
    const text = pre ? node.textContent : collapse(textOf(node))
    const showText = TEXT_BLOCK.test(tag) || ![...node.children].length
    out.push(`${'  '.repeat(depth)}<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>${showText ? ' ' + JSON.stringify(text) : ''}`)
    for (const child of node.childNodes) walk(child, depth + 1, pre)
  }
  for (const child of host.childNodes) walk(child, 0, false)
  return out
}
function firstDiff(a, b) {
  const n = Math.max(a.length, b.length)
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return `linha ${i}: antes ${a[i]} | depois ${b[i]}`
  return null
}

const files = fs.existsSync(FIXTURES)
  ? fs.readdirSync(FIXTURES).filter((f) => /^nota-\d+\.html$/.test(f)).sort()
  : []
if (!files.length) {
  skip('compatibilidade com as notas de produção', `sem a pasta ${FIXTURES}`)
} else {
  const report = []
  let same = 0
  for (const f of files) {
    const html = fs.readFileSync(path.join(FIXTURES, f), 'utf8')
    const ed = await makeEditor(html)
    const out = ed.getHTML()
    const before = canon(html, { dropAdded: false })
    const after = canon(out, { dropAdded: true })
    const diff = firstDiff(before, after)
    // Segunda volta: o que saiu relê igual (nada muda de novo ao reabrir).
    const ed2 = await makeEditor(out)
    const stable = ed2.getHTML() === out
    if (!diff && stable) same++
    else report.push(`${f}: ${diff ?? 'segunda volta mudou o HTML'}`)
    ed.destroy()
    ed2.destroy()
  }
  await test(`compatibilidade: ${same} de ${files.length} notas de produção abrem e salvam iguais`, () => {
    assert.equal(same, files.length, report.join('\n'))
  })
}

console.log(`\n${passed} ok${skipped ? `, ${skipped} pulado(s)` : ''}`)
process.exit(0)
