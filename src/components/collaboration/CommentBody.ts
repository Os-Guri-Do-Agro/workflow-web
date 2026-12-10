import { defineComponent, h, type PropType, type VNodeChild } from 'vue'
import { parseComment, type Block, type Inline } from './comment-markdown'
import './comment-md.css'

/**
 * Texto do comentário com o markdown leve (`comment-markdown.ts`). Desenha a
 * árvore com `h()`: nada do texto vira HTML, então o comentário de um colega
 * não tem como injetar script, estilo ou imagem. É o mesmo componente da
 * prévia do campo.
 */
export default defineComponent({
  name: 'CommentBody',
  props: {
    body: { type: String, required: true },
    /** Nomes mencionados (destaque do "@Nome"). */
    names: { type: Array as PropType<readonly string[]>, default: () => [] },
  },
  setup(props) {
    const inline = (nodes: Inline[]): VNodeChild[] =>
      nodes.map((n) => {
        switch (n.t) {
          case 'text':
            return n.v
          case 'mention':
            return h('span', { class: 'cb-mention' }, n.v)
          case 'strong':
            return h('strong', inline(n.c))
          case 'em':
            return h('em', inline(n.c))
          case 'code':
            return h('code', { class: 'cb-code' }, n.v)
          case 'br':
            return h('br')
          case 'link':
            return h(
              'a',
              { class: 'cb-link', href: n.href, target: '_blank', rel: 'noopener noreferrer nofollow' },
              inline(n.c),
            )
        }
      })

    const blocks = (list: Block[]): VNodeChild[] =>
      list.map((b) => {
        switch (b.t) {
          case 'p':
            return h('p', inline(b.c))
          case 'pre':
            return h('pre', { class: 'cb-pre' }, h('code', b.v))
          case 'quote':
            return h('blockquote', { class: 'cb-quote' }, blocks(b.c))
          case 'ul':
            return h('ul', b.items.map((item) => h('li', inline(item))))
          case 'ol':
            return h('ol', { start: b.start }, b.items.map((item) => h('li', inline(item))))
        }
      })

    return () => h('div', { class: 'comment-md' }, blocks(parseComment(props.body, props.names)))
  },
})
