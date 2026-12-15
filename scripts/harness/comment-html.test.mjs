// Comentário gravado em HTML vira o markdown leve dos comentários
// (src/components/collaboration/comment-html.ts). Em 15/12/2026, 868 dos 971
// comentários de produção estavam em HTML e apareciam com as tags na tela.
// Compila o módulo de verdade com o esbuild do projeto, como o comment-v2.test.mjs.
//
// Uso: node scripts/harness/comment-html.test.mjs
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
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'comment-html-')), 'm.mjs')
  fs.writeFileSync(tmp, out.outputFiles[0].text)
  return import(pathToFileURL(tmp).href)
}

const h = await load('src/components/collaboration/comment-html.ts')
const md = await load('src/components/collaboration/comment-markdown.ts')

test('reconhece HTML de comentário e deixa markdown em paz', () => {
  assert.equal(h.isHtmlComment('<p><strong>Começou (14/12):</strong> a API</p>'), true)
  assert.equal(h.isHtmlComment('texto com <b>negrito</b> no meio'), false)
  assert.equal(h.isHtmlComment('linha 1</p>'), true)
  assert.equal(h.isHtmlComment('**negrito** e 3 < 5'), false)
  assert.equal(h.isHtmlComment('Use <Componente> no código'), false)
})

test('o comentário típico de produção vira parágrafos com negrito', () => {
  const html =
    '<p><strong>Começou (14/12):</strong> a API do questionário está sendo feita agora.</p><p>Luís, esta é uma entrega de front.</p>'
  assert.equal(
    h.htmlToCommentMarkdown(html),
    '**Começou (14/12):** a API do questionário está sendo feita agora.\n\nLuís, esta é uma entrega de front.',
  )
  const blocks = md.parseComment(html)
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0].t, 'p')
  assert.equal(blocks[0].c[0].t, 'strong')
  assert.equal(md.plainText(html), 'Começou (14/12): a API do questionário está sendo feita agora. Luís, esta é uma entrega de front.')
})

test('listas, numeração, citação, código, link, quebra e entidades', () => {
  const html =
    '<ul><li><p>um</p></li><li>dois &amp; três</li></ul><ol start="3"><li>c</li><li>d</li></ol>' +
    '<blockquote><p>citado</p></blockquote><pre><code>const a = 1 &lt; 2\nfim</code></pre>' +
    '<p>veja <a href="https://nevo.app/x?a=1&amp;b=2" target="_blank">o link</a> e <code>npm test</code><br>linha 2&nbsp;ok</p>'
  const out = h.htmlToCommentMarkdown(html)
  assert.equal(
    out,
    '- um\n- dois & três\n\n3. c\n4. d\n\n> citado\n\n```\nconst a = 1 < 2\nfim\n```\n\nveja [o link](https://nevo.app/x?a=1&b=2) e `npm test`\nlinha 2 ok',
  )
  const kinds = md.parseComment(html).map((b) => b.t)
  assert.deepEqual(kinds, ['ul', 'ol', 'quote', 'pre', 'p'])
})

test('nada de script, estilo, atributo ou javascript: passa', () => {
  const html = '<p onclick="x()">oi <script>alert(1)</script><a href="javascript:alert(1)">clique</a><img src=x onerror=y></p><style>p{}</style>'
  const out = h.htmlToCommentMarkdown(html)
  assert.ok(!/<|onclick|onerror|style/i.test(out), out)
  // O texto do script vira texto inofensivo; o link perigoso não vira link (safeHref recusa).
  const blocks = md.parseComment(html)
  const links = JSON.stringify(blocks).match(/"t":"link"/g) ?? []
  assert.equal(links.length, 0)
})

test('títulos viram negrito e lista de tarefas mostra a caixinha', () => {
  const out = h.htmlToCommentMarkdown('<h2>Situação</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true">feito</li><li data-type="taskItem" data-checked="false">falta</li></ul>')
  assert.equal(out, '**Situação**\n\n- [x] feito\n- [ ] falta')
})
