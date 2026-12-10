// Sanitizador do relatório do trimestre com o `sanitize-html` DE VERDADE (spec
// central/08-telas-do-dia, D1). O Jest da API não carrega o pacote (os specs o
// simulam), e foi assim que o relatório perdeu título, tabela e imagem ao salvar
// sem nenhum teste reclamar.
//
// Uso: API_DIST=<pasta do tsc da API> node --test scripts/harness/report-sanitize.test.mjs
//   (padrão: ../../../workflow-api/dist). Roda o módulo compilado com os
//   node_modules da API.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import Module, { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const apiDir = path.resolve(here, '../../../workflow-api')
const dist = process.env.API_DIST ?? path.join(apiDir, 'dist')
// O build pode morar fora da API (o rascunho de cada agente): o `require` de
// pacote de dentro dele precisa achar os node_modules da API.
process.env.NODE_PATH = [path.join(apiDir, 'node_modules'), process.env.NODE_PATH].filter(Boolean).join(path.delimiter)
Module._initPaths()
const require = createRequire(path.join(apiDir, 'package.json'))
const { sanitizeReportHtml } = require(path.join(dist, 'src/quarter/report-sanitize.js'))

test('mantém o que o editor do relatório gera', () => {
  const html = [
    '<h2 style="text-align: center">Resumo do trimestre</h2>',
    '<p style="text-align: right">Entregamos a <mark data-color="#fef08a" style="background-color: #fef08a; color: inherit">1.4</mark> e o x<sup>2</sup> H<sub>2</sub>O.</p>',
    '<p><span style="color: #2563eb">azul</span> <a class="editor-link" href="https://nevo.app">link</a></p>',
    '<table style="min-width: 75px"><colgroup><col style="min-width: 25px"></colgroup><tbody><tr><th colspan="1" rowspan="1"><p>Meta</p></th><td colspan="1" rowspan="1"><p>OK</p></td></tr></tbody></table>',
    '<pre><code class="language-js">const a = 1</code></pre>',
    '<p><img src="https://cdn.exemplo.com/grafico.png" alt="gráfico"></p>',
    '<hr><h1>Um</h1><h3>Três</h3>',
  ].join('')
  const out = sanitizeReportHtml(html)
  for (const piece of [
    '<h2 style="text-align:center">Resumo do trimestre</h2>',
    'style="text-align:right"',
    '<mark',
    'background-color:#fef08a',
    '<sup>2</sup>',
    '<sub>2</sub>',
    '<span style="color:#2563eb">azul</span>',
    '<table',
    '<th colspan="1" rowspan="1">',
    '<td colspan="1" rowspan="1">',
    '<col style="min-width:25px" />',
    '<pre><code class="language-js">const a = 1</code></pre>',
    '<img src="https://cdn.exemplo.com/grafico.png" alt="gráfico" />',
    '<hr />',
    '<h1>Um</h1>',
    '<h3>Três</h3>',
    'href="https://nevo.app"',
  ]) {
    assert.ok(out.includes(piece), `faltou ${piece}\n${out}`)
  }
})

test('tira o perigoso', () => {
  const out = sanitizeReportHtml(
    '<p onclick="x()">a<script>alert(1)</script></p><img src="javascript:alert(1)"><img src="data:image/png;base64,AAAA"><a href="javascript:alert(1)">b</a><p style="position: fixed; color: #ff0000; background: url(x)">c</p><iframe src="https://x"></iframe><span class="hack" id="i">d</span><style>p{}</style>',
  )
  assert.ok(!/script|onclick|javascript:|data:image|iframe|position|url\(|class="hack"|id="i"|<style/i.test(out), out)
  assert.ok(out.includes('<p>a</p>'), out)
  // Cor em hex fica (é o que o editor grava); o resto do estilo sai.
  assert.ok(out.includes('<p style="color:#ff0000">c</p>'), out)
})

test('texto sem tag volta como veio e vazio vira vazio', () => {
  assert.equal(sanitizeReportHtml('if (a < b) ok'), 'if (a < b) ok')
  assert.equal(sanitizeReportHtml('   '), '')
  assert.equal(sanitizeReportHtml(null), null)
})
