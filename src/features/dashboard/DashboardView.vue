<script lang="ts">
import { prefetchQuerySafely, type RoutePrefetch } from '@/composables/ux'
import { safeStorage as prefetchStorage } from '@/utils/safe-storage'
import { HOME_TAB_KEY } from './home-tabs'
import { todayQuery } from './today/useToday'

/**
 * Pré-carregamento da casa (spec central/09, X4): no hover do link para `/`
 * ou `/dashboard`, junto com o código da rota, sai o `GET /user/today` com a
 * MESMA chave e busca do `useToday` (`todayQuery`). Só quando a aba que vai
 * abrir é o Hoje: Jornada e Painel não usam essa consulta.
 */
export const prefetch: RoutePrefetch = ({ route, queryClient }) => {
  if (route.hash === '#sequencia') return
  const saved = prefetchStorage.getItem(HOME_TAB_KEY)
  if (saved && saved !== 'today') return
  return prefetchQuerySafely(queryClient, todayQuery())
}
</script>

<script setup lang="ts">
/**
 * Casa dos modos Board e Tudo (`/` e `/dashboard`). Três abas, cada uma com um
 * trabalho, e só a aberta monta:
 *
 * - **Hoje** (padrão, spec central/05-hoje): o que precisa da pessoa agora, em
 *   ordem de urgência, com a ação a um clique (tarefas, aprovações da ala,
 *   financeiro, agenda do dia, cronômetro), de um pedido só (`GET /user/today`).
 *   Ao lado, o resumo da sequência.
 * - **Jornada**: o palco completo do Nevo (sequência, níveis, marcos, vitrine
 *   3D, time). `#sequencia` (link do chip do topo) abre aqui.
 * - **Painel**: os números da empresa (`PanelTab`), com as consultas dele só
 *   quando a aba está aberta.
 *
 * A aba fica lembrada entre visitas (`dashboard.tab`; a chave do Hoje
 * continua `today`, a do antigo "Meu dia").
 */
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStreak, useStreakTeam } from '@/composables/useStreak'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useNavQuarters } from '@/composables/useNavQuarters'
import { currentMonthId } from '@/core/components/shells/shared/current-month'
import { getUserToken } from '@/utils/authContent'
import { safeStorage } from '@/utils/safe-storage'
import DashboardHeader from './components/DashboardHeader.vue'
import type { HomeTab } from './home-tabs'
import StreakSummaryCard from './components/StreakSummaryCard.vue'
import StreakHero from './components/StreakHero.vue'
import ShowcaseSection from './components/ShowcaseSection.vue'
import TeamStreakPanel from './components/TeamStreakPanel.vue'
import PanelTab from './components/PanelTab.vue'
import TodayPanel from './today/TodayPanel.vue'

const route = useRoute()
const router = useRouter()

// ─── Abas ────────────────────────────────────────────────────────────────────
const TAB_KEY = HOME_TAB_KEY
const VALID: HomeTab[] = ['today', 'journey', 'panel']
function initialTab(): HomeTab {
  if (route.hash === '#sequencia') return 'journey'
  const saved = safeStorage.getItem(TAB_KEY) as HomeTab | null
  return saved && VALID.includes(saved) ? saved : 'today'
}
const tab = ref<HomeTab>(initialTab())
function setTab(next: HomeTab) {
  tab.value = next
  safeStorage.setItem(TAB_KEY, next)
}
// O chip da sequência leva a `/#sequencia` também com a casa já aberta.
watch(
  () => route.hash,
  (hash) => {
    if (hash === '#sequencia') setTab('journey')
  },
)
function openJourney() {
  setTab('journey')
  void router.replace({ hash: '#sequencia' })
}

// CLS no celular (spec central/09, X5): com uma coluna só (até 1100 px), o
// resumo da sequência fica EMBAIXO do Hoje. Se ele aparecesse antes da lista,
// a resposta do `/user/today` (mais alta que o esqueleto) o empurraria para
// baixo na frente da pessoa (o 0,11 medido a 375 px). Ele espera a primeira
// resposta do Hoje (dado ou erro) e entra já no lugar final. No computador ele
// mora na coluna do lado e aparece na hora.
const todayReady = ref(false)

// Sem a rota da sequência na API, a aba Jornada não existe (só a vitrine
// sobraria, e ela sozinha não justifica uma aba).
const { available: streakAvailable } = useStreak()
watch(streakAvailable, (ok) => {
  if (!ok && tab.value === 'journey') setTab('today')
})

// ─── Cabeçalho ───────────────────────────────────────────────────────────────
const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 5) return 'Boa madrugada'
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
})

// Primeiro nome para "Boa tarde, Nicolas": `/user/me` é a fonte de verdade e
// o token entra de reserva para a saudação já nascer com nome.
const { me } = useCurrentUser()
const firstName = computed(() => {
  const full = me.value?.name || getUserToken()?.name || ''
  const first = full.trim().split(/\s+/)[0] ?? ''
  if (!first) return ''
  return first.charAt(0).toLocaleUpperCase('pt-BR') + first.slice(1)
})

const todayLabel = computed(() =>
  new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }),
)

// "Nova tarefa" abre no mês CORRENTE da empresa ativa (nunca em janeiro).
const { firstMonth, allQuarters: quarters } = useNavQuarters()
const canCreateTask = computed(() => !!firstMonth.value)
function handleNewTask() {
  const monthId = currentMonthId(quarters.value) ?? firstMonth.value?.id
  if (monthId) void router.push(`/tasks/${monthId}?new=1`)
}

// ─── Jornada: vitrine + time ─────────────────────────────────────────────────
// A grade depende de duas coisas que os módulos decidem sozinhos: o painel do
// time some sem rota na API ou sem empresa, e a vitrine pode ser ocultada pela
// pessoa. Sem um dos dois, a linha vira uma coluna só.
const streakTeam = useStreakTeam()
const teamShown = computed(() => streakTeam.available.value && !!streakTeam.companyId.value)

const SHOWCASE_HIDDEN_KEY = 'dashboard.showcase.hidden'
const showcaseHidden = ref(safeStorage.getItem(SHOWCASE_HIDDEN_KEY) === '1')
watch(showcaseHidden, (hidden) => {
  if (hidden) safeStorage.setItem(SHOWCASE_HIDDEN_KEY, '1')
  else safeStorage.removeItem(SHOWCASE_HIDDEN_KEY)
})
const duoSingle = computed(() => showcaseHidden.value || !teamShown.value)
</script>

<template>
  <div class="dash-page">
    <DashboardHeader
      :greeting="greeting"
      :first-name="firstName"
      :today-label="todayLabel"
      :tab="tab"
      :journey-available="streakAvailable"
      :can-create-task="canCreateTask"
      @set-tab="setTab"
      @new-task="handleNewTask"
    />

    <!-- Hoje -->
    <div
      v-if="tab === 'today'"
      id="home-panel-today"
      class="today"
      :class="{ 'today--waiting': !todayReady }"
      role="tabpanel"
      aria-labelledby="home-tab-today"
    >
      <TodayPanel class="today-main" @ready="todayReady = true" />
      <div class="today-side">
        <StreakSummaryCard @open-journey="openJourney" />
      </div>
    </div>

    <!-- Jornada (Nevo) -->
    <div
      v-else-if="tab === 'journey'"
      id="home-panel-journey"
      class="journey"
      role="tabpanel"
      aria-labelledby="home-tab-journey"
    >
      <StreakHero />
      <div class="dash-duo" :class="{ 'dash-duo--single': duoSingle }">
        <ShowcaseSection v-model:hidden="showcaseHidden" />
        <TeamStreakPanel />
      </div>
    </div>

    <!-- Painel da empresa -->
    <PanelTab v-else />
  </div>
</template>

<style scoped>
.dash-page {
  /*
   * Ancorado à esquerda e com o MESMO gabarito das outras telas densas (o
   * `.time-view` do Meu tempo usa estes números): trocar de aba não move a
   * página.
   */
  padding: 22px 28px 40px;
  max-width: 1480px;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* ── Hoje ── */
.today {
  display: grid;
  grid-template-columns: minmax(0, 8fr) minmax(300px, 4fr);
  gap: 16px;
  align-items: start;
}

.today-side {
  display: grid;
  gap: 16px;
  min-width: 0;
}

/* ── Jornada ── */
.journey {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.dash-duo {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: 12px;
  align-items: start;
}

.dash-duo--single {
  grid-template-columns: minmax(0, 1fr);
}

/* A vitrine acompanha a rolagem enquanto a lista do time passa. `.ss` é a raiz do ShowcaseSection. */
.dash-duo:not(.dash-duo--single) > .ss {
  position: sticky;
  top: 8px;
}

@media (max-width: 1100px) {
  .today {
    grid-template-columns: minmax(0, 1fr);
  }

  /* Uma coluna: o que fica embaixo do Hoje espera a primeira resposta dele (CLS). */
  .today--waiting > .today-side {
    display: none;
  }

  .dash-duo {
    grid-template-columns: minmax(0, 1fr);
  }

  .dash-duo:not(.dash-duo--single) > .ss {
    position: static;
  }
}

/* Celular: os blocos encostam nas bordas, como lista de app, sem moldura dupla. */
@media (max-width: 640px) {
  .dash-page {
    padding: 14px 0 28px;
    gap: 12px;
  }

  .dash-page > :deep(.dh) {
    padding: 0 16px;
  }

  .today,
  .today-side {
    gap: 12px;
  }

  .journey {
    padding: 0 12px;
  }
}
</style>
