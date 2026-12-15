<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Megaphone, Wallet } from 'lucide-vue-next'
import BrandMark from './shared/BrandMark.vue'
import InboxBell from './shared/InboxBell.vue'
import WhatsNewButton from './shared/WhatsNewButton.vue'
import UserMenu from './shared/UserMenu.vue'
import { marketingOnlyFinanceMenu, toolById } from '@/config/nav-catalog'
import { navFinanceAccessOf, useFinanceMe } from '@/features/finance/composables/useFinanceMe'

/**
 * Moldura de quem SÓ tem a ala Marketing (freelancer, diretoria convidada):
 * conta sem empresa nenhuma, com papel num grupo. Não tem board, tarefas,
 * empresa nem cronômetro, porque nada disso existe para essa pessoa; tem a
 * marca, o sino (os avisos da ala) e a conta (com o tema dentro do menu dela).
 *
 * Quem decide montar esta moldura é o AppShell (zero empresas + algum grupo).
 * Rota fora de `/marketing`, `/financeiro` e `/settings` volta para
 * `/marketing` lá.
 *
 * O financeiro da ala saiu da fita de abas e mora no módulo Financeiro (spec
 * central/02): quem vê o dinheiro da ala ganha aqui o caminho até ele (as
 * telas do financeiro da ala não pedem empresa). Sem esse acesso, o topo fica
 * como sempre foi.
 *
 * Livro único (spec central/14, T2.8): dentro do Financeiro, a faixa de baixo
 * é o menu do modo Financeiro desta pessoa (Visão geral, Lançamentos e
 * Orçamento), montado pelo catálogo (`marketingOnlyFinanceMenu`) como em toda
 * moldura. As rotas são as mesmas de quem tem empresa: elas já abrem no
 * Marketing das marcas dela (`onlyMarketing` das telas).
 */
const route = useRoute()
const finance = useFinanceMe()
const seesFinance = computed(() => finance.access.value.marketing)
const financeTo = toolById('fin-marketing')?.to ?? '/financeiro/marketing'
const inFinance = computed(() => route.path === '/financeiro' || route.path.startsWith('/financeiro/'))
const financeMenu = computed(() => marketingOnlyFinanceMenu(navFinanceAccessOf(finance.me.value)))
/** A Visão geral (`/financeiro`) só acende nela mesma; as outras, nas abas delas (`?aba=`). */
function isActiveItem(to: string | undefined): boolean {
  if (!to) return false
  if (to === '/financeiro') return route.path === '/financeiro'
  return route.path === to || route.path.startsWith(`${to}/`)
}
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
      <WhatsNewButton />
      <InboxBell />
      <!-- O tema mora no menu da conta, como nas outras molduras (spec
           central/15, D3). Aqui não há guia de primeiros passos nem Modo XP. -->
      <UserMenu :show-name="false" :help="false" :xp="false" />
    </header>
    <!-- Menu do Financeiro (o mesmo catálogo das outras molduras) -->
    <nav
      v-if="seesFinance && inFinance && financeMenu.length"
      class="mo-shell__sub"
      aria-label="Financeiro"
      data-testid="mo-finance-menu"
    >
      <RouterLink
        v-for="item in financeMenu"
        :key="item.id"
        :to="item.to ?? '/financeiro'"
        class="mo-shell__tab"
        :class="{ 'is-active': isActiveItem(item.to) }"
        :aria-current="isActiveItem(item.to) ? 'page' : undefined"
        :data-nav="item.id"
      >
        <component :is="item.icon" :size="14" aria-hidden="true" />
        <span>{{ item.title }}</span>
      </RouterLink>
    </nav>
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

/* Menu do Financeiro: faixa fina de abas sob o topo (a mesma linguagem da fita da ala). */
.mo-shell__sub {
  display: flex;
  align-items: stretch;
  gap: 2px;
  flex-shrink: 0;
  min-width: 0;
  padding: 0 14px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  overflow-x: auto;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}

.mo-shell__sub::-webkit-scrollbar {
  display: none;
}

.mo-shell__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  min-height: 38px;
  padding: 0 10px;
  border-bottom: 2px solid transparent;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}

.mo-shell__tab:hover {
  color: var(--text);
}

.mo-shell__tab.is-active {
  border-bottom-color: var(--accent);
  color: var(--accent-ink);
}

.mo-shell__tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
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

  .mo-shell__sub {
    padding: 0 6px;
  }

  .mo-shell__tab {
    min-height: 44px;
    padding: 0 8px;
  }
}

.mo-shell__content {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-bottom: env(safe-area-inset-bottom);
}
</style>
