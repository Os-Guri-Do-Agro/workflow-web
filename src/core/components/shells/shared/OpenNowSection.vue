<script setup lang="ts">
import { computed, useId } from 'vue'
import { useRoute } from 'vue-router'
import { Pin } from 'lucide-vue-next'
import { useAppMode } from '@/composables/useAppMode'
import { MODES } from '@/config/nav-catalog'
import { pinWithUndo } from '@/features/modes/unpin-with-undo'

/**
 * "Aberto agora" (spec docs/specs/2026/q4/q4-3/central/15-acabamento-geral.md,
 * D1): a tela aberta não está no menu do modo da aba (Agendamentos no
 * Marketing, Configurações em qualquer modo). O modo NÃO muda: o topo do menu
 * mostra a tela acesa, para a pessoa saber onde está, e "Fixar neste modo"
 * põe a ferramenta em Fixados (com Desfazer). Some quando a pessoa sai da tela
 * ou quando a tela passa a estar no menu.
 *
 * A regra é do catálogo (`openNowFor`, lida pelo `useAppMode().openNow`).
 * Desenhado no topo do `NavList` (CommandShell), da coluna do Focus e da folha
 * "Mais" do celular (`touch`: alvos de 44 px).
 *
 * Os roteiros contam com `[data-open-now]` (a seção, com o id da tela) e
 * `[data-action="pin-open-now"]`. Não usa `.nav-section` nem `.nav-item`:
 * quem lê o menu do modo nos roteiros não deve contar esta seção.
 */
withDefaults(defineProps<{ touch?: boolean }>(), { touch: false })

const route = useRoute()
const app = useAppMode()
const labelId = useId()

const item = computed(() => app.openNow.value)
const modeTitle = computed(() => MODES[app.mode.value].title)

function pin() {
  const current = item.value
  if (!current?.pinId) return
  pinWithUndo(app, current.pinId, current.title)
}
</script>

<template>
  <section
    v-if="item"
    class="open-now"
    :class="{ 'open-now--touch': touch }"
    :aria-labelledby="labelId"
    :data-open-now="item.id"
  >
    <div class="open-now__head">
      <span :id="labelId" class="open-now__label">Aberto agora</span>
      <button
        v-if="item.pinId"
        type="button"
        class="open-now__pin"
        data-action="pin-open-now"
        :title="`Pôr ${item.title} no menu do modo ${modeTitle}`"
        @click="pin"
      >
        <Pin :size="12" aria-hidden="true" />
        Fixar neste modo
      </button>
    </div>
    <RouterLink :to="route.fullPath" class="open-now__item" aria-current="page" data-no-prefetch>
      <component :is="item.icon" :size="15" class="open-now__icon" aria-hidden="true" />
      <span class="open-now__title">{{ item.title }}</span>
    </RouterLink>
  </section>
</template>

<style scoped>
/* Separada do menu do modo por um fio: não é item do modo, é a tela aberta. */
.open-now {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
}

.open-now__head {
  display: flex;
  align-items: center;
  gap: 6px;
  min-height: 28px;
  padding: 0 0 0 8px;
}

/* O mesmo rótulo das seções do menu (sem caixa alta, 12 px, 700). */
.open-now__label {
  flex: 1;
  min-width: 0;
  color: var(--text-4);
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
}

.open-now__pin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  min-height: 24px;
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent-ink);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}

.open-now__pin:hover {
  background: var(--surface-2);
}

.open-now__pin:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

/* A tela aberta, acesa como o item ativo do menu (fundo e tinta do acento). */
.open-now__item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 32px;
  padding: 0 8px;
  border-radius: var(--radius-md);
  background: var(--accent-soft);
  color: var(--accent-ink);
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
}

.open-now__item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.open-now__icon {
  flex: none;
  color: var(--accent-ink);
}

.open-now__title {
  min-width: 0;
  overflow-wrap: anywhere;
}

/* Folha "Mais" do celular: alvo de toque de 44 px. */
.open-now--touch .open-now__head {
  min-height: 44px;
}

.open-now--touch .open-now__pin {
  min-height: 44px;
  padding: 0 10px;
  font-size: 13px;
}

.open-now--touch .open-now__item {
  min-height: 44px;
  font-size: 14px;
}
</style>
