<script setup lang="ts">
import { computed, type Component } from 'vue'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'reka-ui'
import { ChevronDown, FileSpreadsheet } from 'lucide-vue-next'

/**
 * "Excel" das telas do financeiro (spec central/17, D5): botão dividido. A
 * parte principal baixa a primeira opção num clique (o período da tela, como
 * sempre foi, e os roteiros seguem achando o botão "Excel"); a seta abre o
 * menu com todas, a primeira e "Todos os meses". Durante o download o botão
 * diz "Gerando..." e nada mais dispara. O nome acessível da seta NÃO contém
 * "Excel" (o `getByRole('button', { name: 'Excel' })` dos roteiros acha um só).
 */
export interface XlsxExportOption {
  key: string
  label: string
  /** Linha de apoio no menu (o período, o que vem na planilha) */
  hint?: string
  icon?: Component
  disabled?: boolean
  testid?: string
}

const props = withDefaults(
  defineProps<{
    options: XlsxExportOption[]
    /** A opção sendo gerada (ou qualquer valor: o botão fica ocupado e diz "Gerando...") */
    busy?: string | null
    /** Trava as duas metades sem mudar o texto (outra exportação da tela em andamento) */
    disabled?: boolean
    label?: string
    /** Dica da parte principal */
    title?: string
    mainTestid?: string
    menuTestid?: string
    menuLabel?: string
  }>(),
  { busy: null, disabled: false, label: 'Excel', title: undefined, mainTestid: undefined, menuTestid: undefined, menuLabel: 'Escolher a planilha' },
)

const emit = defineEmits<{ pick: [key: string] }>()

const main = computed(() => props.options[0] ?? null)
const isBusy = computed(() => !!props.busy)
const locked = computed(() => isBusy.value || props.disabled)

function pick(key: string) {
  if (locked.value) return
  emit('pick', key)
}
</script>

<template>
  <div class="xeb" role="group" aria-label="Exportar planilha" :aria-busy="isBusy || undefined">
    <button
      type="button"
      class="mk-btn xeb__main"
      :disabled="locked || !main || main.disabled"
      :title="title"
      :data-testid="mainTestid"
      @click="main && pick(main.key)"
    >
      <FileSpreadsheet :size="15" aria-hidden="true" />
      {{ isBusy ? 'Gerando...' : label }}
    </button>
    <DropdownMenuRoot>
      <DropdownMenuTrigger as-child>
        <button type="button" class="mk-btn xeb__more" :disabled="locked" :aria-label="menuLabel" :title="menuLabel" :data-testid="menuTestid">
          <ChevronDown :size="15" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent class="dd-menu xeb-menu" align="end" :side-offset="4" :collision-padding="8">
          <DropdownMenuItem
            v-for="o in options"
            :key="o.key"
            class="dd-item xeb-item"
            :disabled="o.disabled || locked"
            :data-testid="o.testid"
            @select="pick(o.key)"
          >
            <component :is="o.icon ?? FileSpreadsheet" :size="15" class="xeb-item__icon" aria-hidden="true" />
            <span class="xeb-item__text">
              <span class="xeb-item__label">{{ o.label }}</span>
              <span v-if="o.hint" class="xeb-item__hint">{{ o.hint }}</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </DropdownMenuRoot>
  </div>
</template>

<style scoped>
.xeb {
  display: inline-flex;
  align-items: stretch;
}

.xeb__main {
  border-top-right-radius: 0;
  border-bottom-right-radius: 0;
}

.xeb__more {
  min-width: 30px;
  margin-left: -1px;
  padding-inline: 7px;
  border-top-left-radius: 0;
  border-bottom-left-radius: 0;
}

/* O foco de cada metade fica por cima da borda da vizinha. */
.xeb__main:focus-visible,
.xeb__more:focus-visible {
  position: relative;
  z-index: 1;
}

@media (max-width: 640px) {
  .xeb__main,
  .xeb__more {
    min-height: 44px;
  }

  .xeb__more {
    min-width: 40px;
  }
}
</style>

<style>
/* O menu vai para o body (portal): o desenho mora aqui, global, sobre o `.dd-menu`. */
.xeb-menu {
  min-width: 250px;
  max-width: min(340px, calc(100vw - 24px));
}

.xeb-item {
  align-items: flex-start;
}

.xeb-item__icon {
  flex-shrink: 0;
  margin-top: 2px;
}

.xeb-item__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.xeb-item__label {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.xeb-item__hint {
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.35;
}

.xeb-item[data-disabled] {
  cursor: not-allowed;
  opacity: 0.55;
}

@media (max-width: 640px) {
  .xeb-item {
    min-height: 44px;
  }
}
</style>
