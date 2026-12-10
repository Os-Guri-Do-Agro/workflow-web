<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { HoursCompany, HoursSeriesPoint } from '@/service/finance/finance-hours'
import { MONTH_SHORT, monthTitle } from '../../finance-labels'
import { axisHours, companyColor, fmtHours, slotOf } from './hours-format'

/**
 * Horas dos 6 meses empilhadas por empresa, em SVG próprio (como o
 * `MonthBars`). Uma barra fina por mês, ancorada na base, 4px de
 * arredondamento só no topo da pilha e 2px de superfície entre as partes.
 * A empresa fica sempre na mesma altura da pilha e com a mesma cor (ordem do
 * `colorIndex`); da 7ª em diante vira "Outras". Legenda, dica no mouse e a
 * mesma informação em tabela.
 */
const props = defineProps<{
  series: HoursSeriesPoint[]
  companies: HoursCompany[]
  current: string
}>()
const emit = defineEmits<{ select: [month: string] }>()

const box = ref<HTMLElement | null>(null)
const width = ref(640)
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([e]) => {
    if (e) width.value = Math.max(260, Math.floor(e.contentRect.width))
  })
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

const H = 200
const PAD = { top: 10, right: 6, bottom: 22, left: 44 }
const plotW = computed(() => width.value - PAD.left - PAD.right)
const plotH = H - PAD.top - PAD.bottom
const GAP = 2

/** Camadas da pilha, de baixo para cima: as 6 vagas, "Outras" e "Sem empresa". */
interface Layer {
  key: string
  name: string
  color: string
  none?: boolean
}
const byId = computed(() => new Map(props.companies.map((c) => [c.companyId, c])))
const layers = computed<Layer[]>(() => {
  const named = props.companies
    .filter((c) => slotOf(c.colorIndex) !== null)
    .sort((a, b) => a.colorIndex - b.colorIndex)
    .map((c) => ({ key: c.companyId, name: c.name, color: companyColor(c) }))
  const out: Layer[] = [...named]
  const folded = props.companies.filter((c) => slotOf(c.colorIndex) === null)
  if (folded.length) out.push({ key: '__other__', name: `Outras (${folded.length})`, color: 'var(--hc-other)' })
  if (props.series.some((s) => s.noCompanySeconds > 0)) {
    out.push({ key: '__none__', name: 'Sem empresa (só as suas)', color: 'url(#fh-hatch)', none: true })
  }
  return out
})

function valuesOf(s: HoursSeriesPoint): Map<string, number> {
  const out = new Map<string, number>()
  for (const b of s.byCompany) {
    const c = byId.value.get(b.companyId)
    const key = c && slotOf(c.colorIndex) !== null ? b.companyId : '__other__'
    out.set(key, (out.get(key) ?? 0) + b.seconds)
  }
  if (s.noCompanySeconds) out.set('__none__', s.noCompanySeconds)
  return out
}

/** Topo "redondo" do eixo em horas. */
const max = computed(() => {
  const raw = Math.max(0, ...props.series.map((s) => s.total)) / 3600
  if (raw <= 0) return 10 * 3600
  const pow = 10 ** Math.floor(Math.log10(raw))
  // Passos que dividem em 4 sem casa quebrada no eixo (150h, 200h, 75h...).
  const step = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].find((m) => m * pow >= raw) ?? 10
  return step * pow * 3600
})
const ticks = computed(() => [0, 0.25, 0.5, 0.75, 1].map((f) => ({ v: max.value * f, y: PAD.top + plotH - plotH * f })))

const band = computed(() => plotW.value / Math.max(1, props.series.length))
const barW = computed(() => Math.max(10, Math.min(36, band.value * 0.46)))

function roundTop(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h)
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`
}

const bars = computed(() =>
  props.series.map((s, i) => {
    const values = valuesOf(s)
    const center = PAD.left + band.value * i + band.value / 2
    const x = center - barW.value / 2
    let base = PAD.top + plotH
    const present = layers.value.filter((l) => (values.get(l.key) ?? 0) > 0)
    const segs = present.map((l, idx) => {
      const sec = values.get(l.key) ?? 0
      const full = (sec / max.value) * plotH
      // 2px de superfície entre as partes (a de baixo encosta na base).
      const h = Math.max(1, full - (idx > 0 ? GAP : 0))
      const y = base - full
      base -= full
      const top = idx === present.length - 1
      return { key: l.key, color: l.color, d: top ? roundTop(x, y, barW.value, h) : '', x, y, h }
    })
    const m = Number(s.month.slice(5, 7))
    return {
      ...s,
      i,
      cx: center,
      x0: PAD.left + band.value * i,
      segs,
      values,
      label: band.value < 34 ? (MONTH_SHORT[m - 1] ?? '').charAt(0) : (MONTH_SHORT[m - 1] ?? s.month),
      isCurrent: s.month === props.current,
    }
  }),
)

const hover = ref<number | null>(null)
const tip = computed(() => {
  if (hover.value === null) return null
  const b = bars.value[hover.value]
  if (!b) return null
  const rows = layers.value
    .map((l) => ({ ...l, sec: b.values.get(l.key) ?? 0 }))
    .filter((r) => r.sec > 0)
    .reverse()
  const left = Math.min(Math.max(b.cx, 100), width.value - 100)
  return { b, rows, left }
})

const showTable = ref(false)
const summary = computed(() => {
  const cur = props.series.find((s) => s.month === props.current)
  return `Horas por empresa nos últimos ${props.series.length} meses; em ${monthTitle(props.current)}, ${fmtHours(cur?.total ?? 0)} no total.`
})
const legendColor = (l: Layer) => (l.none ? '' : l.color)
</script>

<template>
  <div class="hb">
    <div class="hb-head">
      <ul class="hb-legend" aria-label="Legenda">
        <li v-for="l in layers" :key="l.key">
          <span class="fh-swatch" :class="{ 'is-none': l.none }" :style="l.none ? undefined : { '--fh-c': legendColor(l) }" aria-hidden="true" />{{ l.name }}
        </li>
      </ul>
      <button type="button" class="fm-link hb-toggle" :aria-expanded="showTable" @click="showTable = !showTable">
        {{ showTable ? 'Ver gráfico' : 'Ver em tabela' }}
      </button>
    </div>

    <div v-show="!showTable" ref="box" class="hb-plot" @mouseleave="hover = null">
      <svg :width="width" :height="H" role="img" :aria-label="summary" data-testid="hours-bars">
        <defs>
          <pattern id="fh-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="4" height="4" style="fill: var(--surface)" />
            <rect width="2" height="4" style="fill: var(--hc-none)" />
          </pattern>
        </defs>
        <g class="hb-grid" aria-hidden="true">
          <template v-for="t in ticks" :key="t.v">
            <line :x1="PAD.left" :x2="width - PAD.right" :y1="t.y" :y2="t.y" :class="{ 'is-base': t.v === 0 }" />
            <text :x="PAD.left - 6" :y="t.y + 4" text-anchor="end">{{ axisHours(t.v) }}</text>
          </template>
        </g>
        <g
          v-for="b in bars"
          :key="b.month"
          class="hb-month"
          :class="{ 'is-hover': hover === b.i, 'is-current': b.isCurrent }"
          :data-month="b.month"
        >
          <rect
            class="hb-hit"
            :x="b.x0"
            :y="PAD.top"
            :width="band"
            :height="plotH + PAD.bottom"
            @mouseenter="hover = b.i"
            @click="emit('select', b.month)"
          />
          <template v-for="s in b.segs" :key="s.key">
            <path v-if="s.d" class="hb-seg" :d="s.d" :style="{ fill: s.color }" :data-seg="s.key" />
            <rect v-else class="hb-seg" :x="s.x" :y="s.y" :width="barW" :height="s.h" :style="{ fill: s.color }" :data-seg="s.key" />
          </template>
          <text class="hb-x" :x="b.cx" :y="H - 6" text-anchor="middle">{{ b.label }}</text>
        </g>
      </svg>
      <div v-if="tip" class="hb-tip" :style="{ left: `${tip.left}px` }" role="presentation">
        <strong>{{ monthTitle(tip.b.month) }}</strong>
        <span v-for="r in tip.rows" :key="r.key">
          <span class="fh-swatch" :class="{ 'is-none': r.none }" :style="r.none ? undefined : { '--fh-c': r.color }" aria-hidden="true" />
          <span class="hb-tip__name">{{ r.name }}</span>
          <b class="mk-num">{{ fmtHours(r.sec) }}</b>
        </span>
        <span class="hb-tip__total">Total <b class="mk-num">{{ fmtHours(tip.b.total) }}</b></span>
      </div>
    </div>

    <div v-if="showTable" class="fm-table-wrap">
      <table class="mk-table fin-table hb-table" data-testid="hours-bars-table">
        <caption class="hb-sr">{{ summary }}</caption>
        <thead>
          <tr>
            <th>Mês</th>
            <th v-for="l in layers" :key="l.key" class="mk-num">{{ l.name }}</th>
            <th class="mk-num">Total</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="b in bars" :key="b.month" class="is-static">
            <td>
              <button type="button" class="fm-link" @click="emit('select', b.month)">{{ monthTitle(b.month) }}</button>
            </td>
            <td v-for="l in layers" :key="l.key" class="mk-num">{{ fmtHours(b.values.get(l.key) ?? 0) }}</td>
            <td class="mk-num hb-total">{{ fmtHours(b.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.hb {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.hb-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.hb-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--text-2);
  font-size: 12px;
  font-weight: 600;
}

.hb-legend li {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.hb-toggle {
  flex-shrink: 0;
  font-size: 12px;
}

.hb-plot {
  position: relative;
  min-width: 0;
}

.hb-plot svg {
  display: block;
  overflow: visible;
}

.hb-grid line {
  stroke: var(--border);
  stroke-width: 1;
  stroke-dasharray: 2 3;
}

.hb-grid line.is-base {
  stroke: var(--border-strong);
  stroke-dasharray: none;
}

.hb-grid text,
.hb-x {
  fill: var(--text-3);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.hb-month.is-current .hb-x {
  fill: var(--text);
  font-weight: 700;
}

.hb-hit {
  fill: transparent;
  cursor: pointer;
}

.hb-month.is-hover .hb-hit,
.hb-month.is-current .hb-hit {
  fill: var(--surface-2);
}

.hb-seg {
  pointer-events: none;
}

.hb-tip {
  position: absolute;
  top: 0;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 190px;
  max-width: 260px;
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

.hb-tip > span {
  display: flex;
  align-items: center;
  gap: 6px;
}

.hb-tip__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hb-tip b {
  margin-left: auto;
}

.hb-tip__total {
  padding-top: 3px;
  border-top: 1px solid var(--border);
  color: var(--text-2);
}

.hb-table th,
.hb-table td {
  white-space: nowrap;
}

.hb-total {
  font-weight: 700;
}

.hb-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

@media (max-width: 640px) {
  .hb-toggle {
    min-height: 44px;
  }
}
</style>
