<script setup lang="ts">
/**
 * Linha de tarefa do "Hoje" (spec central/05). Mesma gramática do antigo Meu
 * dia (`row-wrap`): ícone de status, título, empresa, prioridade só quando muda
 * decisão e o prazo relativo ("venceu ontem"). Ações a um clique: cronômetro,
 * o próximo passo (Começar ou Mandar pra teste), Concluir (com "Desfazer") e
 * Adiar. No celular o Concluir mora no menu de "mais", para a fileira caber.
 *
 * A linha abre a tarefa no painel sobre o `/board` (`?task=&company=`), que
 * funciona para tarefa de qualquer empresa sem trocar a empresa ativa.
 */
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuSeparator, DropdownMenuTrigger } from 'reka-ui'
import { Check, MoreHorizontal, Pause, Play } from 'lucide-vue-next'
import type { TodayTask } from '@/service/today/today-service'
import { formatTimer } from '@/utils/duration'
import { prioritySpec, statusSpec } from '@/features/tasks/task-meta'
import { myDayTaskLink, nextStepOf } from '../my-day'
import { dueLabel, postponeFrom } from './today-model'
import type { TodayActions } from './useTodayActions'

const props = withDefaults(
  defineProps<{
    task: TodayTask
    actions: TodayActions
    /** 'YYYY-MM-DD' de hoje em São Paulo (da API): base do "Adiar". */
    today: string
    showCompany?: boolean
  }>(),
  { showCompany: true },
)

const router = useRouter()
const link = computed(() => myDayTaskLink(props.task))
const status = computed(() => statusSpec(props.task.status))
const prio = computed(() => prioritySpec(props.task.priority))
const step = computed(() => nextStepOf(props.task.status))
const live = computed(() => props.actions.timer.isRunningFor(props.task.id))
const busy = computed(() => props.actions.pending.value.has(props.task.id))
const due = computed(() => dueLabel(props.task.dueInDays, props.task.dueDay))
const dueTone = computed(() => {
  const d = props.task.dueInDays
  if (d === null) return ''
  if (d <= 0) return 'm-late'
  return d <= 2 ? 'm-soon' : ''
})
// Do dia da API, e refeito quando ele muda (a aba aberta na virada do dia não adia para "hoje").
const postpone = computed(() => postponeFrom(props.today))
</script>

<template>
  <li
    class="row-wrap"
    data-kind="task"
    :class="{ 'row-wrap--live': live, 'row-wrap--busy': busy }"
  >
    <RouterLink :to="link" class="row">
      <component :is="status.icon" class="row-status" :aria-label="status.label" />
      <span class="row-title">{{ task.title }}</span>
    </RouterLink>
    <!-- A meta fica fora do link para dividir a linha com as ações no celular
         (botão dentro de <a> é HTML inválido). O clique nela abre a tarefa como
         o resto da linha; no teclado o alvo é o link. -->
    <span class="row-meta" @click="router.push(link)">
      <span v-if="showCompany && task.companyName" class="m-company">{{ task.companyName }}</span>
      <component
        :is="prio.icon"
        v-if="prio.signal"
        class="row-prio"
        :aria-label="`Prioridade ${prio.label}`"
      />
      <span v-if="due" :class="dueTone">{{ due }}</span>
    </span>
    <div class="row-actions" role="group" :aria-label="`Ações de ${task.title}`">
      <button
        type="button"
        class="act act--timer"
        :class="{ 'act--on': live }"
        :disabled="actions.timer.busy.value"
        :aria-label="live ? `Parar o timer de ${task.title}` : `Ligar o timer em ${task.title}`"
        :title="live ? 'Parar o timer' : 'Ligar o timer nesta tarefa'"
        @click="actions.toggleTimer({ id: task.id, title: task.title, companyId: task.companyId })"
      >
        <Pause v-if="live" :size="14" aria-hidden="true" />
        <Play v-else :size="14" aria-hidden="true" />
        <span v-if="live" class="act-clock">{{ formatTimer(actions.timer.elapsedSec.value) }}</span>
      </button>
      <button
        v-if="step"
        type="button"
        class="act act--step"
        :disabled="busy"
        :aria-label="step.label"
        @click="actions.advance(task)"
      >
        <span class="act-label">{{ step.label }}</span>
        <span class="act-label-short" aria-hidden="true">{{ step.short }}</span>
      </button>
      <button
        type="button"
        class="act act--icon act--done"
        :disabled="busy"
        :aria-label="`Concluir ${task.title}`"
        title="Concluir"
        @click="actions.complete(task)"
      >
        <Check :size="14" aria-hidden="true" />
      </button>
      <DropdownMenuRoot>
        <DropdownMenuTrigger as-child>
          <button
            type="button"
            class="act act--icon"
            :disabled="busy"
            :aria-label="`Adiar ou concluir ${task.title}`"
            title="Adiar ou concluir"
          >
            <MoreHorizontal :size="14" aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="dd-menu" :side-offset="4" align="end">
            <DropdownMenuItem class="dd-item" @select="actions.complete(task)">Concluir</DropdownMenuItem>
            <DropdownMenuSeparator class="dd-sep" />
            <DropdownMenuItem
              v-for="opt in postpone"
              :key="opt.key"
              class="dd-item"
              @select="actions.postpone(task, opt, today)"
            >
              Adiar: {{ opt.label }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
    </div>
  </li>
</template>
