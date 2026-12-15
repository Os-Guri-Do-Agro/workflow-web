<script setup lang="ts">
/**
 * Onde o convidado está no fluxo (Horário → Seus dados → Confirmação). Diz,
 * antes do primeiro clique, que são só três passos e que nada é marcado até o
 * último. Na linha do iOS: "Passo 1 de 3" e uma barra de três segmentos, os
 * feitos e o atual na cor de ação.
 */
const props = defineProps<{ current: 1 | 2 | 3 }>()

const STEPS = ['Horário', 'Seus dados', 'Confirmação']

const state = (index: number) =>
  index + 1 < props.current ? 'done' : index + 1 === props.current ? 'current' : 'todo'
</script>

<template>
  <div class="bst">
    <p class="bst__caption" aria-hidden="true">
      Passo {{ current }} de {{ STEPS.length }}
      <span class="bst__now">{{ STEPS[current - 1] }}</span>
    </p>
    <ol class="bst__bar" aria-label="Etapas do agendamento">
      <li
        v-for="(label, i) in STEPS"
        :key="label"
        class="bst__step"
        :class="`is-${state(i)}`"
        :aria-current="state(i) === 'current' ? 'step' : undefined"
      >
        <span class="bk-sr">{{ label }}<template v-if="state(i) === 'done'"> (concluída)</template></span>
      </li>
    </ol>
  </div>
</template>

<style scoped>
.bst {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 168px;
  max-width: 100%;
}

.bst__caption {
  display: flex;
  align-items: baseline;
  gap: 6px;
  margin: 0;
  color: var(--text-3);
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.bst__now {
  color: var(--text-2);
  font-weight: 600;
}

.bst__now::before {
  content: '·';
  margin-right: 6px;
  color: var(--text-4);
  font-weight: 500;
}

.bst__bar {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.bst__step {
  height: 4px;
  border-radius: 2px;
  background: var(--pb-fill-strong, var(--surface-3));
  transition: background var(--motion) var(--motion-ease);
}

.bst__step.is-done,
.bst__step.is-current {
  background: var(--accent);
}
</style>
