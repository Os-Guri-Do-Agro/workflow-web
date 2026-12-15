// Regras puras da spec docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md (Parte B):
// - onde o menu de blocos abre sem tecla ("+ Inserir", "+" da alça, atalhos do rodapé);
// - quando a nota conta como vazia (é quando ela oferece os modelos);
// - lista ao lado do editor aberta por padrão, recolher fica guardado.
//
// Os módulos só têm `import type`: rodam direto.
// Uso: node --experimental-strip-types scripts/harness/notas-a-vista.test.mjs
import assert from 'node:assert/strict'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const load = (rel) => import(pathToFileURL(path.join(root, rel)).href)

let passed = 0
const test = async (name, fn) => {
  await fn()
  passed++
  console.log(`ok  ${name}`)
}

const om = await load('src/features/notes/extensions/open-menu.ts')
const av = await load('src/features/notes/note-a-vista.ts')

const base = { parentIsEmptyParagraph: false, parentIsCode: false, depth: 1, afterTopBlock: 40, docEnd: 90 }

await test('"+" da alça: linha nova logo depois do bloco', () => {
  assert.deepEqual(om.menuTarget({ ...base, kind: 'slash', after: 12 }), { newLineAt: 12 })
})

await test('"/" em linha vazia: no cursor', () => {
  assert.deepEqual(om.menuTarget({ ...base, kind: 'slash', parentIsEmptyParagraph: true }), { newLineAt: null })
})

await test('"/" num parágrafo com texto: linha nova depois do bloco de cima', () => {
  assert.deepEqual(om.menuTarget({ ...base, kind: 'slash' }), { newLineAt: 40 })
})

await test('"/" dentro de item de lista: depois da lista inteira (bloco de cima)', () => {
  assert.deepEqual(om.menuTarget({ ...base, kind: 'slash', depth: 3, afterTopBlock: 77 }), { newLineAt: 77 })
})

await test('@, # e [[ ficam no cursor, mesmo com texto na linha', () => {
  for (const kind of ['mention', 'task', 'note']) {
    assert.deepEqual(om.menuTarget({ ...base, kind }), { newLineAt: null }, kind)
  }
})

await test('dentro de bloco de código nenhum menu abre: linha nova depois dele', () => {
  for (const kind of ['slash', 'mention', 'task', 'note']) {
    assert.deepEqual(om.menuTarget({ ...base, kind, parentIsCode: true }), { newLineAt: 40 }, kind)
  }
})

await test('seleção no nível do documento (imagem selecionada): vai para o fim', () => {
  assert.deepEqual(om.menuTarget({ ...base, kind: 'slash', depth: 0 }), { newLineAt: 90 })
})

await test('espaço antes do gatilho só quando ele grudaria numa palavra', () => {
  assert.equal(om.needsSpaceBefore(''), false)
  assert.equal(om.needsSpaceBefore(' '), false)
  assert.equal(om.needsSpaceBefore('\n'), false)
  assert.equal(om.needsSpaceBefore('a'), true)
  assert.equal(om.needsSpaceBefore('.'), true)
})

await test('nota vazia: nada, parágrafo vazio, quebras e espaços', () => {
  for (const html of [null, undefined, '', '<p></p>', '<p></p><p></p>', ' <p> </p> ', '<p><br></p>', '<p>&nbsp;</p>', '<p class="x"></p>']) {
    assert.equal(av.isEmptyNoteHtml(html), true, String(html))
  }
})

await test('nota com conteúdo: texto, lista, título, imagem, tabela, divisória', () => {
  for (const html of ['<p>a</p>', '<ul><li><p></p></li></ul>', '<h2></h2>', '<p><img src="x"></p>', '<table></table>', '<hr>', '<pre><code></code></pre>']) {
    assert.equal(av.isEmptyNoteHtml(html), false, html)
  }
})

await test('lista ao lado: aberta por padrão, só "0" recolhe', () => {
  assert.equal(av.sideListOpenFrom(null), true)
  assert.equal(av.sideListOpenFrom('1'), true)
  assert.equal(av.sideListOpenFrom('lixo'), true)
  assert.equal(av.sideListOpenFrom('0'), false)
  assert.equal(av.SIDE_LIST_KEY, 'notes.sideList')
  assert.equal(av.SIDE_LIST_MIN_WIDTH, 1280)
})

console.log(`\n${passed} testes passaram`)
