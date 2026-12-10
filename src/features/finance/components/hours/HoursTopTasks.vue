<script setup lang="ts">
import { computed } from 'vue'
import type { HoursReport } from '@/service/finance/finance-hours'
import { companyColor, fmtHours, share } from './hours-format'

/**
 * As tarefas que mais tomaram tempo em cada empresa no mês (até 5, mais o
 * resto somado). Barra fina na cor da empresa, proporcional às horas dela.
 */
const props = defineProps<{ report: HoursReport }>()

const groups = computed(() =>
  props.report.companies
    .filter((c) => c.seconds > 0)
    .map((c) => ({
      ...c,
      color: companyColor(c),
      rest: c.tasksCount - c.topTasks.length,
    })),
)
</script>

<template>
  <div class="fh-tasks" data-testid="hours-tasks">
    <section v-for="c in groups" :key="c.companyId" class="mk-panel fh-tasks__card" :data-company="c.companyId" :style="{ '--fh-c': c.color }">
      <header class="mk-panel__head">
        <span class="fh-swatch" aria-hidden="true" />
        <h3 class="fm-section-title fh-tasks__title">{{ c.name }}</h3>
        <span class="fh-panel-head-meta">{{ fmtHours(c.seconds) }}</span>
      </header>
      <ol class="fh-tasks__list">
        <li v-for="t in c.topTasks" :key="t.activityId ?? 'none'" :data-task="t.activityId ?? 'none'">
          <span class="fh-tasks__line">
            <span class="fh-tasks__name" :class="{ 'is-none': !t.activityId }" :title="t.title">{{ t.title }}</span>
            <span class="mk-num fh-tasks__hours">{{ fmtHours(t.seconds) }}</span>
          </span>
          <span class="fh-bar" aria-hidden="true"><span :style="{ width: `${(t.seconds / c.seconds) * 100}%` }" /></span>
          <span class="fm-sub">{{ share(t.seconds, c.seconds) }} da empresa</span>
        </li>
        <li v-if="c.rest > 0" class="fh-tasks__rest">
          <span class="fh-tasks__line">
            <span class="fh-tasks__name is-none">{{ c.rest === 1 ? 'Mais 1 tarefa' : `Mais ${c.rest} tarefas` }}</span>
            <span class="mk-num fh-tasks__hours">{{ fmtHours(c.otherTasksSeconds) }}</span>
          </span>
        </li>
      </ol>
      <p v-if="c.scope === 'own'" class="fm-sub fh-tasks__own">Só as suas horas nesta empresa.</p>
    </section>
  </div>
</template>

<style scoped>
.fh-tasks {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  align-items: start;
  gap: 14px;
}

.fh-tasks__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fh-tasks__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 12px 14px;
  list-style: none;
}

.fh-tasks__list li {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.fh-tasks__line {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
}

.fh-tasks__name {
  overflow: hidden;
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fh-tasks__name.is-none {
  color: var(--text-3);
  font-weight: 500;
}

.fh-tasks__hours {
  flex-shrink: 0;
  font-size: 13px;
  font-weight: 600;
}

.fh-tasks__rest {
  padding-top: 6px;
  border-top: 1px solid var(--border);
}

.fh-tasks__own {
  margin: 0;
  padding: 0 14px 12px;
}

@media (max-width: 640px) {
  .fh-tasks {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
