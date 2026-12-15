// Notas v2, Parte B (spec docs/specs/2026/q4/q4-3/notas-v2-deliciosa.md, itens 12 a 18).
//
// Prova, sem navegador:
// - busca: termos sem acento, destaque no título e no trecho, busca local por título;
// - "Ir para nota": recentes (abertas primeiro, depois editadas), sem repetir, com teto;
// - modelos: os 6, sem travessão, e cada um abre no editor de verdade (lista única de
//   extensões, `buildNoteExtensions`) sem perder título, checklist nem lista;
// - importar: tipo, tamanho e título; markdown pelo MESMO caminho do editor (sem tela,
//   `element: null`); `.docx` pelo mammoth de verdade quando ele está no rascunho;
// - exportar PDF: a página de impressão monta, sanitiza e some no `afterprint`;
// - nenhum travessão nos arquivos novos da Parte B.
//
// O mammoth NÃO é dependência do repositório até o orquestrador instalar: o teste usa
// a cópia do rascunho (MAMMOTH_DIR ou o caminho padrão abaixo, `npm install --no-save
// mammoth` numa pasta à parte) e, sem ela, o caso do .docx sai PULADO.
//
// DOM: happy-dom (dependência do harness, `scripts/harness/package.json`).
// Uso: node --experimental-strip-types scripts/harness/notas-organizar.test.mjs
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { Window } from 'happy-dom'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const DEPS =
  process.env.MAMMOTH_DIR ||
  'C:/Users/nickc/AppData/Local/Temp/claude/97226c27e8908808/f06fb149-11fa-43d0-8a17-1710e4a51176/scratchpad/notasb-deps/node_modules'
const MAMMOTH = path.join(DEPS, 'mammoth', 'mammoth.browser.js')
const hasMammoth = fs.existsSync(MAMMOTH)

// ── DOM no Node ───────────────────────────────────────────────────────────────
const win = new Window({ url: 'https://nevo.test/notes', width: 1280, height: 900 })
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

// ── Módulos de verdade, num pacote só ────────────────────────────────────────
const require = createRequire(path.join(ROOT, 'package.json'))
const esbuild = require('esbuild')
const entry = `
export * from './src/features/notes/note-search.ts'
export * from './src/features/notes/templates.ts'
export * from './src/features/notes/note-import.ts'
export { printNote, printFileName, printMetaLine } from './src/features/notes/note-print.ts'
export { buildNoteExtensions } from './src/features/notes/extensions/note-extensions.ts'
export * as heavy from './src/features/notes/extensions/heavy.ts'
export { Editor } from '@tiptap/core'
`
const built = await esbuild.build({
  stdin: { contents: entry, resolveDir: ROOT, loader: 'ts', sourcefile: 'notas-organizar-entry.ts' },
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  target: 'node20',
  alias: { '@': path.join(ROOT, 'src'), ...(hasMammoth ? { mammoth: MAMMOTH } : {}) },
  external: hasMammoth ? [] : ['mammoth'],
  loader: { '.css': 'empty' },
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'silent',
})
const mod = await import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'))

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
const hits = (segs) => segs.filter((s) => s.hit).map((s) => s.text)

// ── Busca ────────────────────────────────────────────────────────────────────
await test('busca: termos sem acento, sem caixa e sem repetir (igual à API)', () => {
  assert.deepEqual(mod.searchTerms('  Reunião, REUNIAO  sexta! '), ['reuniao', 'sexta'])
  assert.deepEqual(mod.searchTerms(''), [])
  assert.equal(mod.searchTerms('a b c d e f g h i j').length, 8)
})

await test('destaque: "reuniao" marca "Reunião" no texto original, todas as vezes', () => {
  const segs = mod.highlightSegments('Reunião de sexta; outra reunião depois', mod.searchTerms('reuniao'))
  assert.deepEqual(hits(segs), ['Reunião', 'reunião'])
  assert.equal(segs.map((s) => s.text).join(''), 'Reunião de sexta; outra reunião depois')
})

await test('destaque: termos que se sobrepõem viram um pedaço só; sem termo, nada marcado', () => {
  assert.deepEqual(hits(mod.highlightSegments('planejamento', ['plan', 'lanej'])), ['planej'])
  assert.deepEqual(mod.highlightSegments('texto', []), [{ text: 'texto', hit: false }])
  assert.deepEqual(mod.highlightSegments('', ['x']), [])
})

await test('busca local por título: todos os termos; começo do título na frente', () => {
  const notes = [
    { id: '1', title: 'Ata do plano' },
    { id: '2', title: 'Plano de lançamento' },
    { id: '3', title: 'Outra coisa' },
    { id: '4', title: '' },
  ]
  assert.deepEqual(mod.matchTitles(notes, 'plano').map((n) => n.id), ['2', '1'])
  assert.deepEqual(mod.matchTitles(notes, 'plano lancamento').map((n) => n.id), ['2'])
  assert.deepEqual(mod.matchTitles(notes, 'sem titulo').map((n) => n.id), ['4'])
  assert.deepEqual(mod.matchTitles(notes, '   '), [])
})

// ── Recentes do Ctrl+P ───────────────────────────────────────────────────────
await test('recentes: aberta vai para a frente, sem repetir, teto de 12', () => {
  let list = []
  for (let i = 0; i < 15; i++) list = mod.pushRecent(list, `n${i}`)
  assert.equal(list.length, 12)
  assert.equal(list[0], 'n14')
  list = mod.pushRecent(list, 'n10')
  assert.equal(list[0], 'n10')
  assert.equal(list.filter((x) => x === 'n10').length, 1)
  assert.deepEqual(mod.parseRecents('lixo{'), [])
  assert.deepEqual(mod.parseRecents('[1,"a",null,"b"]'), ['a', 'b'])
})

await test('recentes: as abertas na ordem de abertura, depois as editadas por último; id apagado some', () => {
  const items = [
    { id: 'a', updatedAt: '2026-12-10T10:00:00Z' },
    { id: 'b', updatedAt: '2026-12-14T10:00:00Z' },
    { id: 'c', updatedAt: '2026-12-12T10:00:00Z' },
    { id: 'd', updatedAt: '2026-12-15T10:00:00Z' },
  ]
  assert.deepEqual(mod.recentNotes(items, ['c', 'sumiu', 'a'], 3).map((n) => n.id), ['c', 'a', 'd'])
  assert.deepEqual(mod.recentNotes(items, [], 10).map((n) => n.id), ['d', 'b', 'c', 'a'])
})

// ── Modelos ──────────────────────────────────────────────────────────────────
async function openInEditor(content) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const editor = new mod.Editor({ element: el, extensions: mod.buildNoteExtensions({ heavy: mod.heavy }), content })
  await tick()
  return editor
}
const count = (html, re) => (html.match(re) ?? []).length

await test('modelos: os 6 do pedido, com rótulo e descrição, sem travessão', () => {
  assert.deepEqual(
    mod.NOTE_TEMPLATES.map((t) => t.label),
    ['Reunião', '1:1', 'Spec', 'Retrospectiva', 'Checklist de deploy', 'Diário'],
  )
  const now = new Date('2026-12-15T12:00:00')
  for (const t of mod.NOTE_TEMPLATES) {
    const { title, content } = t.build(now)
    assert.ok(title.trim(), `${t.id}: título`)
    assert.ok(t.description.length > 10, `${t.id}: descrição`)
    for (const text of [t.label, t.description, title, content]) assert.ok(!text.includes('—'), `${t.id}: travessão`)
  }
  assert.equal(mod.templateById('meeting').build(now).title, 'Reunião 15/12')
  assert.equal(mod.templateById('journal').build(now).title, 'Diário 15/12/2026')
  assert.equal(mod.templateById('nada'), undefined)
})

await test('modelos: cada um abre no editor de verdade sem perder título, checklist nem lista', async () => {
  for (const t of mod.NOTE_TEMPLATES) {
    const { content } = t.build(new Date('2026-12-15T12:00:00'))
    const editor = await openInEditor(content)
    const html = editor.getHTML()
    assert.equal(count(html, /<h2[\s>]/g), count(content, /<h2[\s>]/g), `${t.id}: títulos`)
    assert.equal(count(html, /data-type="taskItem"/g), count(content, /data-type="taskItem"/g), `${t.id}: checklist`)
    assert.equal(count(html, /<ol[\s>]/g), count(content, /<ol[\s>]/g), `${t.id}: lista numerada`)
    const json = editor.getJSON()
    assert.ok(json.content.some((n) => n.type === 'heading' && n.attrs.level === 2), `${t.id}: heading 2`)
    // Reabrir o que o editor gravou dá o mesmo HTML (o que vai para o banco é estável).
    const again = await openInEditor(html)
    assert.equal(again.getHTML(), html, `${t.id}: ida e volta`)
    editor.destroy()
    again.destroy()
  }
  const deploy = mod.templateById('deploy').build(new Date())
  assert.ok(count(deploy.content, /data-type="taskItem"/g) >= 12, 'deploy tem o checklist inteiro')
})

// ── Importar: regras ─────────────────────────────────────────────────────────
await test('importar: tipo pelo nome ou pelo MIME, tamanho e frase certa para o que não serve', () => {
  const f = (name, size = 10, type = '') => mod.checkImport({ name, size, type })
  assert.deepEqual(f('ata.md'), { kind: 'markdown', error: null })
  assert.equal(f('ATA.MARKDOWN').kind, 'markdown')
  assert.equal(f('notas.txt').kind, 'markdown')
  assert.equal(f('relatorio.docx').kind, 'docx')
  assert.equal(f('sem-extensao', 10, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document').kind, 'docx')
  assert.equal(f('x', 10, 'text/markdown').kind, 'markdown')
  assert.match(f('antigo.doc').error, /Word antigo \(\.doc\).*\.docx/)
  assert.match(f('foto.png').error, /"foto\.png" não dá para importar\. Use \.md ou \.docx\./)
  assert.match(f('vazio.md', 0).error, /está vazio/)
  assert.match(f('grande.docx', 11 * 1024 * 1024).error, /passa de 10 MB/)
})

await test('importar: título do YAML, do primeiro "# Título" (sai do corpo) ou do nome do arquivo', () => {
  const yaml = mod.splitMarkdownTitle('---\ntitle: "Plano 2027"\ntags: [a]\n---\n# Outro\ntexto', 'x.md')
  assert.equal(yaml.title, 'Plano 2027')
  assert.equal(yaml.body, '# Outro\ntexto')
  const h1 = mod.splitMarkdownTitle('\uFEFF\n# Ata de sexta\n\n- item\r\n', 'x.md')
  assert.equal(h1.title, 'Ata de sexta')
  assert.equal(h1.body, '- item\n')
  const later = mod.splitMarkdownTitle('Intro\n# Seção', 'minhas_notas.md')
  assert.equal(later.title, 'minhas notas')
  assert.equal(later.body, 'Intro\n# Seção')
  assert.equal(mod.titleFromFileName('.md'), 'Nota importada')
  assert.deepEqual(mod.splitHtmlTitle('<h1>Ata <strong>A &amp; B</strong></h1><p>x</p>', 'f.docx'), {
    title: 'Ata A & B',
    body: '<p>x</p>',
  })
  assert.equal(mod.splitHtmlTitle('<p>x</p>', 'Relatório.docx').title, 'Relatório')
  assert.deepEqual(mod.dropImages('<p><img src="data:x"></p><p>a<img src="y" alt="z">b</p>'), {
    html: '<p>ab</p>',
    images: 2,
  })
})

await test('importar markdown: pelo editor SEM tela (element null), com título, checklist, código e tabela', async () => {
  const md = [
    '## Decisões',
    '',
    '- [x] Build no EAS',
    '- [ ] Screenshots da loja',
    '',
    '1. primeiro',
    '2. segundo',
    '',
    '```ts',
    'const a = 1',
    '```',
    '',
    '| Plataforma | Status |',
    '| --- | --- |',
    '| iOS | ok |',
    '',
    'Texto com **negrito** e [link](https://nevo.app).',
  ].join('\n')
  const html = await mod.markdownToNoteHtml(md)
  assert.match(html, /<h2[^>]*>Decisões<\/h2>/)
  assert.equal(count(html, /data-type="taskItem"/g), 2)
  assert.match(html, /data-checked="true"/)
  assert.match(html, /<ol[\s>]/)
  assert.match(html, /<pre[^>]*><code[^>]*language-ts/)
  assert.match(html, /<table/)
  assert.match(html, /<strong>negrito<\/strong>/)
  assert.match(html, /href="https:\/\/nevo\.app"/)
  // O que entrou abre igual no editor da nota. O editor MONTADO acrescenta os
  // ids do sumário nos títulos (`id` + `data-toc-id`, extensão da Parte A);
  // fora isso, nada muda.
  const editor = await openInEditor(html)
  const noToc = (s) => s.replace(/ id="[^"]*" data-toc-id="[^"]*"/g, '')
  assert.equal(noToc(editor.getHTML()), html)
  editor.destroy()
})

await test('importar markdown: o arquivo inteiro (File) vira título + conteúdo', async () => {
  const file = new File(['# Retro de novembro\n\nFoi bem: **deploy** sem susto.'], 'retro.md', { type: 'text/markdown' })
  const note = await mod.readImportFile(file, 'markdown')
  assert.equal(note.title, 'Retro de novembro')
  assert.match(note.content, /<p>Foi bem: <strong>deploy<\/strong> sem susto\.<\/p>/)
  assert.equal(note.droppedImages, 0)
})

if (hasMammoth) {
  await test('importar .docx: mammoth de verdade + editor; título do Word, h2, negrito e lista', async () => {
    const JSZip = require(path.join(DEPS, 'jszip'))
    const zip = new JSZip()
    zip.file(
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    )
    zip.file(
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    )
    zip.file(
      'word/_rels/document.xml.rels',
      '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    )
    const style = (id, name) =>
      `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`
    zip.file(
      'word/styles.xml',
      `<?xml version="1.0" encoding="UTF-8"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${style('Ttulo', 'Título')}${style('Heading2', 'heading 2')}${style('Ttulo3', 'Título 3')}</w:styles>`,
    )
    const p = (text, styleId, bold) =>
      `<w:p>${styleId ? `<w:pPr><w:pStyle w:val="${styleId}"/></w:pPr>` : ''}<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`
    zip.file(
      'word/document.xml',
      `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${p('Ata de outubro', 'Ttulo')}${p('Decisões', 'Heading2')}${p('Detalhe', 'Ttulo3')}${p('Seguir com o plano', null, true)}${p('Texto comum.', null)}</w:body></w:document>`,
    )
    const buffer = await zip.generateAsync({ type: 'arraybuffer' })
    const note = await mod.docxToNoteHtml(buffer, 'arquivo.docx')
    assert.equal(note.title, 'Ata de outubro')
    assert.match(note.html, /<h2[^>]*>Decisões<\/h2>/)
    assert.match(note.html, /<h3[^>]*>Detalhe<\/h3>/)
    assert.match(note.html, /<strong>Seguir com o plano<\/strong>/)
    assert.match(note.html, /<p>Texto comum\.<\/p>/)
    assert.ok(!note.html.includes('Ata de outubro'), 'o título não fica repetido no corpo')
    assert.equal(note.images, 0)
  })
} else {
  skip('importar .docx com o mammoth de verdade', `sem ${MAMMOTH}`)
}

// ── Exportar PDF ─────────────────────────────────────────────────────────────
await test('PDF: nome de arquivo limpo e linha de apoio sem travessão', () => {
  assert.equal(mod.printFileName('Plano: Q1/2027 <final>?'), 'Plano Q1 2027 final')
  assert.equal(mod.printFileName('   '), 'Nota')
  const line = mod.printMetaLine(
    { author: 'Letícia', updatedAt: '2026-12-14T15:00:00Z' },
    new Date('2026-12-15T12:00:00Z'),
  )
  assert.equal(line, 'Letícia · Atualizada em 14/12/2026 · Exportada do Nevo em 15/12/2026')
  assert.ok(!line.includes('—'))
})

await test('PDF: monta a página de impressão (corpo só pelo DOMPurify), imprime e limpa no afterprint', async () => {
  let printed = 0
  window.print = () => {
    printed++
  }
  document.title = 'Nevo'
  await mod.printNote({
    title: 'Ata de sexta',
    emoji: '📌',
    html: '<h2>Pauta</h2><p>ok</p><img src="x" onerror="alert(1)"><script>alert(2)</script>',
    author: 'Letícia',
  })
  const root = document.querySelector('[data-testid="note-print-root"]')
  assert.ok(root, 'raiz de impressão no body')
  assert.equal(root.parentElement, document.body)
  assert.ok(document.body.classList.contains('note-printing'))
  assert.equal(document.title, 'Ata de sexta')
  assert.equal(root.querySelector('.note-print-title').textContent, '📌Ata de sexta')
  assert.match(root.querySelector('.note-prose').textContent, /Pauta/)
  // O DOMPurify não funciona sob o happy-dom (devolve o HTML sem limpar, conferido à
  // parte): aqui a prova é que o corpo SÓ entra pelo sanitizador, o mesmo da nota pública.
  const src = fs.readFileSync(path.join(ROOT, 'src/features/notes/note-print.ts'), 'utf8')
  assert.match(src, /body\.innerHTML = DOMPurify\.sanitize\(note\.html/)
  assert.equal(count(src, /innerHTML\s*=/g), 1, 'nenhum outro innerHTML')
  assert.equal(printed, 1)
  window.dispatchEvent(new window.Event('afterprint'))
  assert.equal(document.querySelector('[data-testid="note-print-root"]'), null)
  assert.ok(!document.body.classList.contains('note-printing'))
  assert.equal(document.title, 'Nevo')
})

// ── Nenhum travessão nos arquivos novos ──────────────────────────────────────
await test('nenhum travessão nos arquivos da Parte B', () => {
  const files = [
    'src/features/notes/note-search.ts',
    'src/features/notes/templates.ts',
    'src/features/notes/note-import.ts',
    'src/features/notes/note-import-docx.ts',
    'src/features/notes/note-print.ts',
    'src/features/notes/organize-types.ts',
    'src/features/notes/styles/note-print.css',
    'src/features/notes/components/NoteHistoryDialog.vue',
    'src/features/notes/components/NoteBacklinks.vue',
    'src/features/notes/components/NoteQuickSwitcher.vue',
    'src/features/notes/components/NoteCard.vue',
    'src/features/notes/NotesView.vue',
  ]
  for (const file of files) {
    const text = fs.readFileSync(path.join(ROOT, file), 'utf8')
    assert.ok(!text.includes('—'), `travessão em ${file}`)
  }
})

console.log(`\n${passed} ok${skipped ? `, ${skipped} pulado(s)` : ''}`)
