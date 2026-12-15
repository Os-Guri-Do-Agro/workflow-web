<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useNavQuarters } from '@/composables/useNavQuarters'

/**
 * Seletor de ano da árvore de Tarefas (spec docs/specs/2026/q4/q4-3/tarefas-com-ano.md, D7).
 *
 * Uma linha compacta no topo da árvore: "2026 2027". O ano corrente tem um
 * ponto; o ano em vista fica aceso no tom do acento (o mesmo do item ativo do
 * menu). O estado é um só para o app (`useTasksYear`): trocar aqui troca a
 * árvore de toda moldura, e abrir um mês de outro ano acende o ano dele.
 *
 * Teclado: um ponto de Tab; setas, Home e End andam entre os anos e Enter (ou
 * espaço) escolhe, como o segmentado de modo.
 *
 * Ganchos: `[data-testid="tasks-year"]` no grupo, `data-year` e `aria-pressed`
 * em cada ano.
 */
withDefaults(defineProps<{ touch?: boolean }>(), { touch: false })

const { years, currentYear, viewYear, setYear } = useNavQuarters()

const roving = ref<number>(viewYear.value)
watch(viewYear, (year) => {
  roving.value = year
})
/** O ano que recebe o Tab: o último focado, ou o em vista. */
const tabStop = computed(() => (years.value.includes(roving.value) ? roving.value : viewYear.value))

const refs = new Map<number, HTMLButtonElement>()
function setRef(year: number, el: unknown) {
  if (el instanceof HTMLButtonElement) refs.set(year, el)
  else refs.delete(year)
}

function onKeydown(event: KeyboardEvent) {
  const list = years.value
  if (!list.length) return
  const at = Math.max(0, list.indexOf(tabStop.value))
  let to: number | null = null
  if (event.key === 'ArrowRight') to = Math.min(list.length - 1, at + 1)
  else if (event.key === 'ArrowLeft') to = Math.max(0, at - 1)
  else if (event.key === 'Home') to = 0
  else if (event.key === 'End') to = list.length - 1
  if (to === null) return
  // A lista do menu (v-list) também anda com o teclado: a seta é do seletor.
  event.preventDefault()
  event.stopPropagation()
  const year = list[to]!
  roving.value = year
  refs.get(year)?.focus()
}

function label(year: number): string {
  return year === currentYear.value ? `${year}, ano corrente` : String(year)
}
</script>

<template>
  <div
    v-if="years.length > 1"
    class="ty"
    :class="{ 'ty--touch': touch }"
    role="group"
    aria-label="Ano das tarefas"
    data-testid="tasks-year"
    :data-view-year="viewYear"
    @keydown="onKeydown"
  >
    <button
      v-for="year in years"
      :key="year"
      :ref="(el) => setRef(year, el)"
      type="button"
      class="ty__year"
      :class="{ 'is-on': year === viewYear, 'is-current': year === currentYear }"
      :data-year="year"
      :aria-pressed="year === viewYear"
      :aria-label="label(year)"
      :title="year === currentYear ? 'Ano corrente' : undefined"
      :tabindex="year === tabStop ? 0 : -1"
      @focus="roving = year"
      @click.stop="setYear(year)"
    >
      <span class="ty__num">{{ year }}</span>
      <span v-if="year === currentYear" class="ty__dot" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
/* Linha de anos do tamanho de um item de menu baixo: densa, sem moldura de
   botão, o aceso no fundo do item ativo do menu. */
.ty {
  display: flex;
  align-items: center;
  gap: 2px;
  min-width: 0;
}

.ty__year {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.ty__year:hover:not(.is-on) {
  background: var(--surface-2);
  color: var(--text);
}

.ty__year.is-on {
  background: var(--accent-soft);
  color: var(--accent-ink);
  cursor: default;
}

.ty__year:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* O ano corrente: um ponto, na cor do texto do ano (aceso, no tom do acento). */
.ty__dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.7;
}

/* Folha "Mais" do celular (densidade confortável): alvo de 44 px. */
.ty--touch .ty__year {
  min-height: 36px;
  padding: 0 12px;
  font-size: 13px;
}

/* Alvo de 44 px no toque sem mudar o desenho (a conta parte da caixa de padding). */
@media (pointer: coarse) {
  .ty__year::after {
    content: '';
    position: absolute;
    inset: -10px -2px;
  }

  .ty--touch .ty__year::after {
    inset: -4px -2px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ty__year {
    transition: none;
  }
}
</style>
