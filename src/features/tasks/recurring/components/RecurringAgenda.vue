<script setup lang="ts">
/**
 * Agenda do mês: o calendário onde as ocorrências aparecem sozinhas nos dias.
 *
 * Duas faixas, e a separação é o ponto da tela:
 *
 * - **Fixas do mês** ficam numa faixa no topo, fora da grade. Elas valem para o
 *   mês inteiro, não para um dia; empurrá-las para uma célula do calendário
 *   diria que são de terça, o que é falso, e esconderia justamente o que a
 *   pessoa quer ver de relance ao abrir o mês.
 * - **O resto** cai na grade, no dia em que a regra manda.
 *
 * A grade começa no domingo e completa as semanas com os dias vizinhos em tom
 * apagado: mês que começa numa quinta sem preenchimento vira uma primeira linha
 * torta que ninguém consegue ler como calendário.
 *
 * **Prazos do mês** (spec central/08-telas-do-dia, D2): toda tarefa com prazo
 * no mês entra no dia dela, ao lado das rotinas. A Agenda era só das rotinas e
 * aparecia vazia num mês com trinta entregas; quem abre "Agenda" quer o mês por
 * dia. Clicar abre o painel da tarefa. No celular (640 px) a grade de sete
 * colunas não tem largura para texto: vira uma lista com os dias que têm algo.
 */
import { computed } from 'vue'
import { CalendarOff, Pin, RotateCcw, Undo2 } from 'lucide-vue-next'
import TagChip from '@/components/ui/TagChip.vue'
import { statusSpec } from '../../task-meta'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { currentDay } from '../current-day'
import type { RecurringOccurrence } from '../recurrence-types'
import {
  WEEKDAYS,
  addDays,
  daysInMonth,
  monthKeyOf,
  weekdayOf,
} from '../recurrence-engine'

/** Tarefa com prazo no mês, como a Agenda desenha. */
export interface AgendaDeadline {
  id: string
  title: string
  status: string
  /** 'YYYY-MM-DD': o dia do prazo pela mesma leitura do card (dia UTC do ISO). */
  date: string
  /** Venceu e não está concluída. */
  late: boolean
}

const props = defineProps<{
  monthKey: string
  /** Ocorrências que caem num dia (as fixas do mês vêm por `fixed`). */
  scheduled: RecurringOccurrence[]
  /** Fixas do mês, exibidas na faixa própria. */
  fixed: RecurringOccurrence[]
  /** Tarefas com prazo no mês (as entregas). */
  deadlines?: AgendaDeadline[]
}>()

const emit = defineEmits<{
  open: [occurrence: RecurringOccurrence]
  skip: [occurrence: RecurringOccurrence]
  restore: [occurrence: RecurringOccurrence]
  reset: [occurrence: RecurringOccurrence]
  'open-task': [id: string]
}>()

const phone = usePhoneViewport()

interface Cell {
  date: string
  day: number
  inMonth: boolean
  isToday: boolean
  isWeekend: boolean
  occurrences: RecurringOccurrence[]
  deadlines: AgendaDeadline[]
}

const byDate = computed(() => {
  const map: Record<string, RecurringOccurrence[]> = {}
  for (const occurrence of props.scheduled) (map[occurrence.date] ??= []).push(occurrence)
  return map
})

const deadlinesByDate = computed(() => {
  const map: Record<string, AgendaDeadline[]> = {}
  for (const task of props.deadlines ?? []) (map[task.date] ??= []).push(task)
  return map
})

const cells = computed<Cell[]>(() => {
  const first = `${props.monthKey}-01`
  const total = daysInMonth(props.monthKey)
  const lead = weekdayOf(first) // quantos dias do mês anterior completam a 1ª semana
  const start = addDays(first, -lead)
  const now = currentDay.value

  return Array.from({ length: 42 }, (_, i) => {
    const date = addDays(start, i)
    return {
      date,
      day: Number(date.slice(8, 10)),
      inMonth: monthKeyOf(date) === props.monthKey,
      isToday: date === now,
      isWeekend: weekdayOf(date) === 0 || weekdayOf(date) === 6,
      occurrences: byDate.value[date] ?? [],
      // Só nos dias do mês: o vizinho apagado é moldura, não agenda.
      deadlines: monthKeyOf(date) === props.monthKey ? (deadlinesByDate.value[date] ?? []) : [],
    }
  }).slice(0, total + lead > 35 ? 42 : 35)
})


const MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

/** Celular: só os dias do mês que têm alguma coisa, com o dia escrito. */
const listDays = computed(() =>
  cells.value
    .filter((cell) => cell.inMonth && (cell.deadlines.length || cell.occurrences.length))
    .map((cell) => ({
      ...cell,
      label: `${WEEKDAYS[weekdayOf(cell.date)]!.abbr}, ${cell.day} de ${MONTH_SHORT[Number(cell.date.slice(5, 7)) - 1]}`,
    })),
)
</script>

<template>
  <div class="agenda">
    <!-- Faixa das fixas do mês -->
    <section class="fixed-rail">
      <header class="rail-head">
        <span class="rail-title">
          <Pin :size="13" />
          Fixas do mês
        </span>
        <span class="rail-sub">
          Valem o mês inteiro. Reaparecem sozinhas no mês seguinte, sem recopiar nada.
        </span>
      </header>

      <div v-if="fixed.length" class="rail-cards">
        <article
          v-for="item in fixed"
          :key="item.id"
          class="fixed-card"
          :class="{ 'fixed-card--skipped': item.skipped }"
          tabindex="0"
          role="button"
          @click="emit('open', item)"
          @keydown.enter="emit('open', item)"
        >
          <div class="fixed-top">
            <component :is="statusSpec(item.status).icon" :size="14" />
            <span class="fixed-status">{{ statusSpec(item.status).label }}</span>
            <span class="fixed-day">dia {{ Number(item.date.slice(8, 10)) }}</span>
          </div>
          <p class="fixed-title">{{ item.title }}</p>
          <div v-if="item.tags.length" class="fixed-tags">
            <TagChip v-for="tag in item.tags" :key="tag.id" :tag="tag" size="sm" />
          </div>
        </article>
      </div>
      <p v-else class="rail-empty">
        Nenhuma tarefa fixa neste mês. Crie uma com repetição <strong>Fixa do mês</strong>.
      </p>
    </section>

    <!-- Celular: lista por dia (a grade de sete colunas não tem largura para texto) -->
    <section v-if="phone" class="day-list" aria-label="Agenda do mês">
      <p v-if="!listDays.length" class="rail-empty">Nada com data neste mês.</p>
      <div
        v-for="day in listDays"
        :key="day.date"
        class="day"
        :class="{ 'day--today': day.isToday }"
        :data-date="day.date"
      >
        <h3 class="day-head">
          {{ day.label }}<span v-if="day.isToday" class="day-today"> · hoje</span>
        </h3>
        <button
          v-for="task in day.deadlines"
          :key="task.id"
          type="button"
          class="agenda-task agenda-task--row"
          :class="{ 'agenda-task--late': task.late, 'agenda-task--done': task.status === 'DONE' }"
          @click="emit('open-task', task.id)"
        >
          <component :is="statusSpec(task.status).icon" :size="14" class="occ-status" aria-hidden="true" />
          <span class="occ-title">{{ task.title }}</span>
          <span class="sr-only">{{ statusSpec(task.status).label }}{{ task.late ? ', atrasada' : '' }}</span>
        </button>
        <button
          v-for="item in day.occurrences"
          :key="item.id"
          type="button"
          class="agenda-task agenda-task--row agenda-task--routine"
          :class="{ 'occ--skipped': item.skipped }"
          @click="emit('open', item)"
        >
          <component :is="statusSpec(item.status).icon" :size="14" class="occ-status" aria-hidden="true" />
          <span class="occ-title">{{ item.title }}</span>
          <span class="agenda-routine-tag">rotina</span>
        </button>
      </div>
    </section>

    <!-- Grade do mês -->
    <section v-else class="grid-wrap">
      <div class="grid-head">
        <span v-for="day in WEEKDAYS" :key="day.value" class="grid-head-cell">
          {{ day.abbr }}
        </span>
      </div>

      <div class="grid">
        <div
          v-for="cell in cells"
          :key="cell.date"
          class="cell"
          :data-date="cell.date"
          :class="{
            'cell--out': !cell.inMonth,
            'cell--today': cell.isToday,
            'cell--weekend': cell.isWeekend,
          }"
        >
          <div class="cell-head">
            <span class="cell-day">{{ cell.day }}</span>
            <span v-if="cell.isToday" class="cell-today">hoje</span>
          </div>

          <div class="cell-body">
            <button
              v-for="task in cell.deadlines"
              :key="task.id"
              type="button"
              class="agenda-task"
              :class="{ 'agenda-task--late': task.late, 'agenda-task--done': task.status === 'DONE' }"
              :title="task.title"
              @click="emit('open-task', task.id)"
            >
              <component :is="statusSpec(task.status).icon" :size="12" class="occ-status" aria-hidden="true" />
              <span class="occ-title">{{ task.title }}</span>
              <span class="sr-only">{{ statusSpec(task.status).label }}{{ task.late ? ', atrasada' : '' }}</span>
            </button>
            <article
              v-for="item in cell.occurrences"
              :key="item.id"
              class="occ"
              :class="{ 'occ--skipped': item.skipped, 'occ--touched': item.touched }"
              tabindex="0"
              role="button"
              :title="item.title"
              @click="emit('open', item)"
              @keydown.enter="emit('open', item)"
            >
              <component :is="statusSpec(item.status).icon" :size="12" class="occ-status" />
              <span class="occ-title">{{ item.title }}</span>
              <button
                v-if="!item.skipped"
                type="button"
                class="occ-action press"
                title="Dispensar só neste dia (a regra continua valendo)"
                :aria-label="`Dispensar ${item.title} em ${cell.date}`"
                @click.stop="emit('skip', item)"
              >
                <CalendarOff :size="11" />
              </button>
              <button
                v-else
                type="button"
                class="occ-action press"
                title="Trazer de volta"
                :aria-label="`Restaurar ${item.title} em ${cell.date}`"
                @click.stop="emit('restore', item)"
              >
                <Undo2 :size="11" />
              </button>
              <button
                v-if="item.touched && !item.skipped"
                type="button"
                class="occ-action press"
                title="Voltar ao que o modelo diz"
                :aria-label="`Restaurar padrão de ${item.title}`"
                @click.stop="emit('reset', item)"
              >
                <RotateCcw :size="11" />
              </button>
            </article>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.agenda {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
}

/* ─── Faixa das fixas ─── */
.fixed-rail {
  padding: 12px 13px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
}

.rail-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.rail-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-2);
}

.rail-sub {
  font-size: 11.5px;
  color: var(--text-3);
}

.rail-empty {
  margin: 0;
  font-size: 12px;
  color: var(--text-3);
}

.rail-empty strong {
  color: var(--text-2);
  font-weight: 600;
}

.rail-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(212px, 1fr));
  gap: 8px;
}

.fixed-card {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 9px 11px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    box-shadow var(--motion-fast) var(--motion-ease);
}

.fixed-card:hover,
.fixed-card:focus-visible {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
  outline: none;
}

.fixed-card--skipped {
  opacity: 0.45;
}

.fixed-top {
  display: flex;
  align-items: center;
  gap: 6px;
}

.fixed-top > svg {
  flex-shrink: 0;
}

.fixed-status {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-3);
}

.fixed-day {
  margin-left: auto;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--text-4);
}

.fixed-title {
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--text);
}

.fixed-tags {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

/* ─── Grade ─── */
.grid-wrap {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.grid-head {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 6px;
}

.grid-head-cell {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--text-4);
  padding-left: 2px;
}

.grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.cell {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-height: 104px;
  padding: 7px 7px 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.cell--weekend {
  background: var(--surface-2);
}

.cell--out {
  opacity: 0.4;
}

.cell--today {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 40%, transparent);
}

.cell-head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.cell-day {
  font-size: 11.5px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

.cell--today .cell-day {
  color: var(--accent-ink);
}

.cell-today {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--accent-ink);
}

.cell-body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 0;
}

/* ─── Card de ocorrência ─── */
.occ {
  position: relative;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 5px 4px 6px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  overflow: hidden;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    background var(--motion-fast) var(--motion-ease);
}

.occ:hover,
.occ:focus-visible {
  background: var(--surface-3);
  border-color: var(--border-strong);
  outline: none;
}

.occ-status {
  flex-shrink: 0;
}

.occ-title {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  font-weight: 550;
  line-height: 1.3;
  color: var(--text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.occ--skipped {
  opacity: 0.42;
}

.occ--skipped .occ-title {
  text-decoration: line-through;
}

/* Ponto discreto: esta data foge do modelo (status trocado ou remarcada). */
.occ--touched::after {
  content: '';
  position: absolute;
  top: 3px;
  right: 3px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent);
}

.occ-action {
  display: grid;
  place-items: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  color: var(--text-4);
  background: transparent;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--motion-fast), color var(--motion-fast);
}

.occ:hover .occ-action,
.occ:focus-within .occ-action {
  opacity: 1;
}

.occ-action:hover {
  color: var(--text);
  background: var(--surface);
}

@media (max-width: 900px) {
  .cell {
    min-height: 84px;
  }
}

/* ─── Prazo (tarefa do mês) ───
   Mesmo desenho da ocorrência, sem o fundo cinza: é a tarefa de verdade. Cor só
   no que é sinal (vencida em vermelho, como o prazo do card). */
.agenda-task {
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  min-width: 0;
  padding: 4px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    background var(--motion-fast) var(--motion-ease);
}

.agenda-task:hover,
.agenda-task:focus-visible {
  border-color: var(--border-strong);
  background: var(--surface-2);
  outline: none;
}

.agenda-task:focus-visible {
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent);
}

.agenda-task--late .occ-title {
  color: var(--due-late);
}

.agenda-task--done .occ-title {
  color: var(--text-3);
  text-decoration: line-through;
}

/* ─── Celular: lista por dia ─── */
.day-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.day {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.day-head {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
  color: var(--text-2);
}

.day--today .day-head {
  color: var(--accent-ink);
}

.day-today {
  font-weight: 600;
}

.agenda-task--row {
  min-height: 44px;
  padding: 8px 12px;
  border-radius: var(--radius);
  gap: 8px;
}

.agenda-task--row .occ-title {
  font-size: 14px;
  white-space: normal;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
}

.agenda-routine-tag {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-3);
}
</style>
