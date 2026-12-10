<script setup lang="ts">
/**
 * Aba Painel da casa (spec central/05, H11): os números da empresa para quem
 * acompanha o andamento. Componente próprio para que as consultas do Painel
 * (métricas, tendência da semana, atividade recente) só saiam quando a aba
 * está aberta; antes elas rodavam no topo da casa, mesmo no "Meu dia".
 *
 * O seletor Empresa/Todas mora aqui: é o único bloco que ele muda.
 * Saíram (vitrine): "Assistentes de IA", a timeline com "Resumo IA" (repetia
 * a Atividade recente) e os cartões de Projetos (o clique levava a Variáveis).
 */
import { Building2, Globe2 } from 'lucide-vue-next'
import { useDashboardOrchestration } from '@/composables/useDashboardOrchestration'
import OverviewChart from '@/components/dashboard/OverviewChart.vue'
import HeroSection from './HeroSection.vue'
import MovementModule from './MovementModule.vue'
import StatsRow from './StatsRow.vue'
import ActivityPanel from './ActivityPanel.vue'

const dash = useDashboardOrchestration()
</script>

<template>
  <div id="home-panel-panel" class="panel" role="tabpanel" aria-labelledby="home-tab-panel">
    <div class="panel-bar">
      <p class="panel-hint">
        {{ dash.mode.value === 'company' ? 'Números da empresa ativa.' : 'Números de todas as suas empresas.' }}
      </p>
      <div class="mode-toggle" role="group" aria-label="Escopo do painel">
        <button
          class="mode-btn"
          :class="{ 'mode-btn--active': dash.mode.value === 'company' }"
          type="button"
          :aria-pressed="dash.mode.value === 'company'"
          @click="dash.setMode('company')"
        >
          <Building2 :size="13" aria-hidden="true" />
          <span>Empresa</span>
        </button>
        <button
          class="mode-btn"
          :class="{ 'mode-btn--active': dash.mode.value === 'workspace' }"
          type="button"
          :aria-pressed="dash.mode.value === 'workspace'"
          @click="dash.setMode('workspace')"
        >
          <Globe2 :size="13" aria-hidden="true" />
          <span>Todas</span>
        </button>
      </div>
    </div>

    <div class="bento">
      <HeroSection :hero="dash.hero.value" :weekly-completed="dash.weeklySeries.value.completed" :loading="dash.loading.value" />
      <MovementModule
        :created="dash.weeklySeries.value.created"
        :completed="dash.weeklySeries.value.completed"
        :loading="dash.loading.value"
      />
      <StatsRow :stats="dash.stats.value" :loading="dash.loading.value" />
      <section class="bento-cell dist" aria-labelledby="dist-title">
        <h2 id="dist-title" class="cell-title">Distribuição</h2>
        <OverviewChart :metrics="dash.metrics.value?.metrics ?? undefined" />
      </section>
      <ActivityPanel :company-id="dash.companyId" />
    </div>
  </div>
</template>

<style scoped>
@import './dashboard-shared.css';

.panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.panel-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.panel-hint {
  margin: 0;
  font-size: 13px;
  color: var(--text-3);
}

.mode-toggle {
  display: inline-flex;
  padding: 2px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  gap: 2px;
}

.mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 0 10px;
  min-height: 32px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-3);
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.mode-btn:hover {
  color: var(--text-2);
}

.mode-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Modo ativo na cor escolhida em Configurações, como as vistas do board. */
.mode-btn--active {
  background: var(--surface);
  color: var(--accent-ink);
  box-shadow: var(--shadow-sm), inset 0 0 0 999px var(--accent-soft);
}

/*
 * O mapa do bento. Linhas de ~126px; módulos ocupam múltiplos:
 * progresso 5x2, movimento 4x2, atividade 3x4 (a torre), distribuição 5x2,
 * tiles 2x1. Total 12 colunas.
 */
.bento {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-rows: minmax(126px, auto);
  grid-template-areas:
    'prog prog prog prog prog mov  mov  mov  act  act  act  act'
    'prog prog prog prog prog mov  mov  mov  act  act  act  act'
    'dist dist dist dist t1   t1   t2   t2   act  act  act  act'
    'dist dist dist dist t3   t3   t4   t4   act  act  act  act';
  gap: 12px;
}

.dist {
  grid-area: dist;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 16px 20px 12px;
  min-height: 0;
}

.cell-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
}

@media (max-width: 1100px) {
  .bento {
    grid-template-columns: repeat(8, minmax(0, 1fr));
    grid-template-areas:
      'prog prog prog prog mov  mov  mov  mov'
      'prog prog prog prog mov  mov  mov  mov'
      't1   t1   t2   t2   t3   t3   t4   t4'
      'dist dist dist dist act  act  act  act'
      'dist dist dist dist act  act  act  act';
  }
}

@media (max-width: 720px) {
  .bento {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-auto-rows: auto;
    grid-template-areas:
      'prog prog'
      'mov  mov'
      't1   t2'
      't3   t4'
      'dist dist'
      'act  act';
  }
}

@media (max-width: 640px) {
  .panel {
    padding: 0 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .mode-btn {
    transition: none;
  }
}
</style>
