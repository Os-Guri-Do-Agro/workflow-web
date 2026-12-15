/**
 * Desenha a descrição da agenda (`parseBrandText`): negrito, quebras de linha
 * e links. Com `h()`, nunca `v-html`: o texto vem de quem configurou a página
 * e aparece para gente de fora.
 *
 * Quem usa põe `white-space: pre-line` no elemento (as quebras são `\n`).
 */
import { defineComponent, h, type PropType } from 'vue'
import { parseBrandText } from '../brand-text'

export default defineComponent({
  name: 'BrandText',
  props: {
    text: { type: String as PropType<string | null>, default: null },
    tag: { type: String, default: 'p' },
  },
  setup(props) {
    return () =>
      h(
        props.tag,
        parseBrandText(props.text).map((seg) => {
          if (seg.kind === 'bold') return h('strong', seg.value)
          if (seg.kind === 'link') return h('a', { href: seg.href, target: '_blank', rel: 'noopener noreferrer nofollow' }, seg.value)
          return seg.value
        }),
      )
  },
})
