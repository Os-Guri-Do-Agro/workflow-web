<script setup lang="ts">
import { computed } from 'vue'
import { Lock } from 'lucide-vue-next'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useFinanceMe, type FinanceAccess } from '../composables/useFinanceMe'
import LoadError from './LoadError.vue'
import '../../marketing/marketing.css'
import '../../marketing/finance/finance.css'
import '../finance-module.css'

/**
 * Moldura de cada tela do Financeiro: título, ações e filtros (empresas,
 * período) e a guarda de acesso. Sem menu próprio: o menu do modo Financeiro
 * é do shell (spec central/01). Quem não tem o papel vê quem tem acesso,
 * nunca é redirecionado (link colado e aviso do sino continuam abrindo).
 */
export type FinanceNeed = keyof Omit<FinanceAccess, 'available'> | 'module' | 'none'

const props = withDefaults(defineProps<{ title: string; need?: FinanceNeed }>(), { need: 'module' })

const fin = useFinanceMe()

const allowed = computed(() => {
  const a = fin.access.value
  if (props.need === 'none') return true
  if (props.need === 'module') return a.available
  return a[props.need]
})

const DENIED: Record<FinanceNeed, { title: string; description: string }> = {
  none: { title: '', description: '' },
  module: {
    title: 'O Financeiro não está liberado para você',
    description:
      'Quem cuida do financeiro de cada empresa decide quem vê. Se a empresa ainda não tem ninguém no financeiro, um Admin dela define o primeiro responsável.',
  },
  ledger: {
    title: 'Esta área é de quem tem papel no financeiro',
    description:
      'Abre para quem cuida do financeiro de uma empresa ou tem acesso só de leitura. Peça a quem cuida do financeiro.',
  },
  book: {
    title: 'Esta área é de quem tem papel no financeiro',
    description:
      'Lançamentos e orçamento abrem para quem cuida do financeiro de uma empresa, para quem tem acesso só de leitura e para quem vê o financeiro da ala Marketing. Peça a quem cuida do financeiro.',
  },
  manager: {
    title: 'Só quem cuida do financeiro abre as notas da equipe',
    description:
      'As notas fiscais mostram quanto cada pessoa recebe. Abrem para quem cuida do financeiro da empresa, não para quem só lê nem para todo Admin.',
  },
  settings: {
    title: 'Configurações são de quem cuida do financeiro',
    description:
      'Equipe, categorias e regras das notas ficam com quem cuida do financeiro da empresa. Se a empresa ainda não tem ninguém, um Admin dela define o primeiro responsável.',
  },
  marketing: {
    title: 'O financeiro da ala Marketing não está liberado para você',
    description:
      'Abre para quem vê o financeiro do grupo na ala: Dono, Admin e Editor, e o Visualizador quando o Dono libera.',
  },
  myNotes: {
    title: 'Você ainda não é membro de nenhuma empresa',
    description: 'A nota fiscal vai para uma empresa da qual você faz parte. Peça a um Admin para incluir você.',
  },
}

const denied = computed(() => DENIED[props.need])
const showMyNotesLink = computed(() => props.need !== 'myNotes' && fin.access.value.myNotes)
</script>

<template>
  <div class="fm-page">
    <header class="fm-head">
      <div class="fm-head__row">
        <h1>{{ title }}</h1>
        <slot v-if="allowed" name="meta" />
        <span class="fm-spacer" />
        <div v-if="allowed && $slots.actions" class="fm-head__actions">
          <slot name="actions" />
        </div>
      </div>
      <!-- Abas da tela (Lançamentos | Recorrentes, Mês | Ano): `FinanceTabs`, logo abaixo do título. -->
      <div v-if="allowed && $slots.tabs" class="fm-head__tabs">
        <slot name="tabs" />
      </div>
      <div v-if="allowed && $slots.filters" class="fm-head__row">
        <slot name="filters" />
      </div>
    </header>

    <!-- need="none": a tela se guarda sozinha. -->
    <slot v-if="need === 'none'" />

    <div v-else-if="fin.isLoading.value" class="fm-loading" aria-busy="true" aria-label="Carregando">
      <Skeleton type="row" />
      <Skeleton type="block" height="120px" />
      <Skeleton type="row" />
    </div>

    <LoadError
      v-else-if="fin.isError.value && !fin.data.value"
      :error="fin.error.value"
      fallback="Não foi possível abrir o Financeiro."
      :busy="fin.isFetching.value"
      @retry="fin.refetch()"
    />

    <EmptyState v-else-if="!allowed" :icon="Lock" :title="denied.title" :description="denied.description">
      <template v-if="showMyNotesLink" #action>
        <RouterLink class="mk-btn" :to="{ name: 'my-fiscal-notes' }">Minhas notas fiscais</RouterLink>
      </template>
    </EmptyState>

    <slot v-else />
  </div>
</template>

<style scoped>
.fm-loading {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.fm-head__tabs {
  min-width: 0;
}

:deep(.mk-btn) {
  text-decoration: none;
}
</style>
