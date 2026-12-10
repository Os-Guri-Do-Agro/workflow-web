<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { formatCents, MONTH_SHORT, monthTitle } from '../finance-labels'

/**
 * Entradas x saídas dos 12 meses em SVG próprio (sem biblioteca de gráfico).
 * Duas séries com cor de identidade (azul = entradas, laranja = saídas; par
 * validado para daltonismo nos dois temas), barras finas ancoradas na base
 * com 4px de arredondamento em cima e 2px entre elas, grade discreta, legenda,
 * dica ao passar o mouse e a mesma informação em tabela.
 */
const props = defineProps<{
  series: { month: string; income: number; expense: number }[]
  current?: string
}>()
const emit = defineEmits<{ select: [month: string] }>()

const box = ref<HTMLElement | null>(null)
const width = ref(640)
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    if (e) width.value = Math.max(280, Math.floor(e.contentRect.width))
  })
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

const H = 180
const PAD = { top: 10, right: 6, bottom: 22, left: 52 }
const plotW = computed(() => width.value - PAD.left - PAD.right)
const plotH = H - PAD.top - PAD.bottom

const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 })
const axisMoney = (cents: number) => (cents === 0 ? '0' : `R$ ${compact.format(cents / 100)}`)

/** Topo "redondo" do eixo: 1, 2, 2,5 ou 5 vezes uma potência de 10. */
const max = computed(() => {
  const raw = Math.max(0, ...props.series.flatMap((s) => [s.income, s.expense]))
  if (raw <= 0) return 100_00
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].find((m) => m * pow >= raw) ?? 10
  return step * pow
})
const ticks = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => ({ v: max.value * f, y: PAD.top + plotH - plotH * f })))

const band = computed(() => plotW.value / Math.max(1, props.series.length))
const barW = computed(() => Math.max(3, Math.min(16, (band.value - 10) / 2)))
const GAP = 2

function barPath(x: number, h: number, w: number): string {
  const base = PAD.top + plotH
  if (h <= 0) return ''
  const r = Math.min(4, w / 2, h)
  const top = base - h
  return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + w - r} Q${x + w},${top} ${x + w},${top + r} V${base} Z`
}

const bars = computed(() =>
  props.series.map((s, i) => {
    const center = PAD.left + band.value * i + band.value / 2
    const hIn = (s.income / max.value) * plotH
    const hOut = (s.expense / max.value) * plotH
    const m = Number(s.month.slice(5, 7))
    return {
      ...s,
      i,
      // Faixa estreita (celular): só a inicial do mês ("J F M..."), o nome inteiro fica na dica e na tabela.
      label: band.value < 30 ? (MONTH_SHORT[m - 1] ?? '').charAt(0) : (MONTH_SHORT[m - 1] ?? s.month),
      cx: center,
      x0: PAD.left + band.value * i,
      inPath: barPath(center - GAP / 2 - barW.value, hIn, barW.value),
      outPath: barPath(center + GAP / 2, hOut, barW.value),
      isCurrent: s.month === props.current,
    }
  }),
)

// ── Dica ──
const hover = ref<number | null>(null)
const tip = computed(() => {
  if (hover.value === null) return null
  const b = bars.value[hover.value]
  if (!b) return null
  const left = Math.min(Math.max(b.cx, 90), width.value - 90)
  return { b, left }
})

const showTable = ref(false)
const summary = computed(() => {
  const total = props.series.reduce((a, s) => ({ i: a.i + s.income, e: a.e + s.expense }), { i: 0, e: 0 })
  return `Entradas e saídas dos últimos ${props.series.length} meses: entradas ${formatCents(total.i)}, saídas ${formatCents(total.e)}.`
})
</script>

<template>
  <div class="mb">
    <div class="mb-head">
      <ul class="mb-legend" aria-label="Legenda">
        <li><span class="mb-swatch is-in" aria-hidden="true" />Entradas</li>
        <li><span class="mb-swatch is-out" aria-hidden="true" />Saídas</li>
      </ul>
      <button type="button" class="fm-link mb-toggle" :aria-expanded="showTable" @click="showTable = !showTable">
        {{ showTable ? 'Ver gráfico' : 'Ver em tabela' }}
      </button>
    </div>

    <div v-show="!showTable" ref="box" class="mb-plot" @mouseleave="hover = null">
      <svg :width="width" :height="H" role="img" :aria-label="summary" data-testid="month-bars">
        <g class="mb-grid" aria-hidden="true">
          <template v-for="t in ticks" :key="t.v">
            <line :x1="PAD.left" :x2="width - PAD.right" :y1="t.y" :y2="t.y" :class="{ 'is-base': t.v === 0 }" />
            <text :x="PAD.left - 6" :y="t.y + 4" text-anchor="end">{{ axisMoney(t.v) }}</text>
          </template>
        </g>
        <g v-for="b in bars" :key="b.month" class="mb-month" :class="{ 'is-hover': hover === b.i, 'is-current': b.isCurrent }">
          <rect
            class="mb-hit"
            :x="b.x0"
            :y="PAD.top"
            :width="band"
            :height="plotH + PAD.bottom"
            @mouseenter="hover = b.i"
            @click="emit('select', b.month)"
          />
          <path v-if="b.inPath" class="mb-bar is-in" :d="b.inPath" />
          <path v-if="b.outPath" class="mb-bar is-out" :d="b.outPath" />
          <text class="mb-x" :x="b.cx" :y="H - 6" text-anchor="middle">{{ b.label }}</text>
        </g>
      </svg>
      <div v-if="tip" class="mb-tip" :style="{ left: `${tip.left}px` }" role="presentation">
        <strong>{{ monthTitle(tip.b.month) }}</strong>
        <span><span class="mb-swatch is-in" aria-hidden="true" />Entradas <b class="mk-num">{{ formatCents(tip.b.income) }}</b></span>
        <span><span class="mb-swatch is-out" aria-hidden="true" />Saídas <b class="mk-num">{{ formatCents(tip.b.expense) }}</b></span>
        <span class="mb-tip__bal">Saldo <b class="mk-num">{{ formatCents(tip.b.income - tip.b.expense) }}</b></span>
      </div>
    </div>

    <div v-if="showTable" class="fin-scroll">
      <table class="mk-table fin-table mb-table">
        <caption class="mb-sr">{{ summary }}</caption>
        <thead>
          <tr>
            <th>Mês</th>
            <th class="mk-num">Entradas</th>
            <th class="mk-num">Saídas</th>
            <th class="mk-num">Saldo</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="s in series" :key="s.month">
            <td>
              <button type="button" class="fm-link" @click="emit('select', s.month)">{{ monthTitle(s.month) }}</button>
            </td>
            <td class="mk-num">{{ formatCents(s.income) }}</td>
            <td class="mk-num">{{ formatCents(s.expense) }}</td>
            <td class="mk-num" :class="{ 'fin-neg': s.income - s.expense < 0 }">{{ formatCents(s.income - s.expense) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.mb {
  --series-in: var(--tag-blue);
  --series-out: var(--tag-orange);
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

/* No escuro as cores da tag passam da faixa de claridade do gráfico: um pouco da superfície por cima. */
:global(html[data-theme='dark']) .mb {
  --series-in: color-mix(in srgb, var(--tag-blue) 85%, var(--surface));
  --series-out: color-mix(in srgb, var(--tag-orange) 85%, var(--surface));
}

.mb-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.mb-legend {
  display: flex;
  gap: 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.mb-legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.mb-swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: var(--series-in);
}

.mb-swatch.is-out {
  background: var(--series-out);
}

.mb-toggle {
  font-size: 12px;
}

.mb-plot {
  position: relative;
  min-width: 0;
}

.mb-plot svg {
  display: block;
  overflow: visible;
}

.mb-grid line {
  stroke: var(--border);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}

.mb-grid line.is-base {
  stroke: var(--border-strong);
  stroke-dasharray: none;
}

.mb-grid text,
.mb-x {
  fill: var(--text-3);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.mb-month.is-current .mb-x {
  fill: var(--text);
  font-weight: 700;
}

.mb-hit {
  fill: transparent;
  cursor: pointer;
}

.mb-month.is-hover .mb-hit {
  fill: var(--surface-2);
}

.mb-bar.is-in {
  fill: var(--series-in);
}

.mb-bar.is-out {
  fill: var(--series-out);
}

.mb-bar {
  pointer-events: none;
}

.mb-tip {
  position: absolute;
  top: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 170px;
  padding: 8px 10px;
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface);
  box-shadow: var(--shadow);
  color: var(--text);
  font-size: 12px;
  pointer-events: none;
  transform: translateX(-50%);
}

.mb-tip > span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mb-tip b {
  margin-left: auto;
}

.mb-tip__bal {
  padding-top: 3px;
  border-top: 1px solid var(--border);
  color: var(--text-2);
}

.mb-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (max-width: 640px) {
  .mb-toggle {
    min-height: 44px;
  }
}
</style>
