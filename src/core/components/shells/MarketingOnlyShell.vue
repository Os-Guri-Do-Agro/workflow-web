<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Megaphone, Wallet } from 'lucide-vue-next'
import BrandMark from './shared/BrandMark.vue'
import InboxBell from './shared/InboxBell.vue'
import ThemeToggle from './shared/ThemeToggle.vue'
import UserMenu from './shared/UserMenu.vue'
import { toolById } from '@/config/nav-catalog'
import { useFinanceMe } from '@/features/finance/composables/useFinanceMe'

/**
 * Moldura de quem SÓ tem a ala Marketing (freelancer, diretoria convidada):
 * conta sem empresa nenhuma, com papel num grupo. Não tem board, tarefas,
 * empresa nem cronômetro, porque nada disso existe para essa pessoa; tem a
 * marca, o sino (os avisos da ala), o tema e a conta.
 *
 * Quem decide montar esta moldura é o AppShell (zero empresas + algum grupo).
 * Rota fora de `/marketing`, `/financeiro` e `/settings` volta para
 * `/marketing` lá.
 *
 * O financeiro da ala saiu da fita de abas e mora no módulo Financeiro (spec
 * central/02): quem vê o dinheiro da ala ganha aqui o caminho até ele (as
 * telas do financeiro da ala não pedem empresa). Sem esse acesso, o topo fica
 * como sempre foi.
 */
const route = useRoute()
const finance = useFinanceMe()
const seesFinance = computed(() => finance.access.value.marketing)
const financeTo = toolById('fin-marketing')?.to ?? '/financeiro/marketing'
const inFinance = computed(() => route.path === '/financeiro' || route.path.startsWith('/financeiro/'))
</script>

<template>
  <div class="mo-shell">
    <header class="mo-shell__top">
      <BrandMark :size="28" to="/marketing" label="Ir para o Painel do Marketing" />
      <span class="mo-shell__name" :class="{ 'mo-shell__name--with-nav': seesFinance }">Nevo Marketing</span>
      <nav v-if="seesFinance" class="mo-shell__nav" aria-label="Áreas" data-testid="mo-nav">
        <RouterLink
          to="/marketing"
          class="mo-shell__link"
          :class="{ 'is-active': !inFinance }"
          :aria-current="!inFinance ? 'page' : undefined"
          aria-label="Marketing"
        >
          <Megaphone :size="15" aria-hidden="true" />
          <span class="mo-shell__link-label">Marketing</span>
        </RouterLink>
        <RouterLink
          :to="financeTo"
          class="mo-shell__link"
          :class="{ 'is-active': inFinance }"
          :aria-current="inFinance ? 'page' : undefined"
          aria-label="Financeiro da ala"
          data-testid="mo-finance-link"
        >
          <Wallet :size="15" aria-hidden="true" />
          <span class="mo-shell__link-label">Financeiro</span>
        </RouterLink>
      </nav>
      <span class="mo-shell__spacer" />
      <InboxBell />
      <ThemeToggle />
      <UserMenu :show-name="false" />
    </header>
    <div class="mo-shell__content">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.mo-shell {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  background: var(--bg);
  color: var(--text);
}

.mo-shell__top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  min-height: 52px;
  padding: calc(6px + env(safe-area-inset-top)) 14px 6px;
  border-bottom: 1px solid var(--border);
  background: var(--accent-wash, var(--surface));
}

.mo-shell__name {
  font-size: 14px;
  font-weight: 700;
}

.mo-shell__spacer {
  flex: 1;
}

.mo-shell__nav {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: 6px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface);
}

.mo-shell__link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 10px;
  border-radius: calc(var(--radius-sm) - 2px);
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.mo-shell__link:hover {
  color: var(--text);
  background: var(--surface-2);
}

.mo-shell__link.is-active {
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.mo-shell__link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* Celular: com as duas áreas no topo, o nome sai e os links viram ícone com
   alvo de 44px (o nome acessível fica no aria-label). */
@media (max-width: 560px) {
  .mo-shell__name--with-nav {
    display: none;
  }

  .mo-shell__link {
    min-width: 44px;
    min-height: 44px;
    justify-content: center;
    padding: 0 8px;
  }

  .mo-shell__link-label {
    display: none;
  }
}

.mo-shell__content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: env(safe-area-inset-bottom);
}
</style>
