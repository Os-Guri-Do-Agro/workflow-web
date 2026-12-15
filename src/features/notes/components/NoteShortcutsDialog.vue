<script setup lang="ts">
/**
 * Ajuda da nota: os atalhos de digitação (markdown), os gatilhos ("/", "@",
 * "#", "[[", ":") e o teclado. Abre pelo menu "..." ou por Ctrl+/.
 * A lista é a do editor de verdade: mudou um atalho, muda aqui.
 */
import { computed } from 'vue'
import { Keyboard, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'

const open = defineModel<boolean>({ required: true })

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)
const mod = isMac ? '⌘' : 'Ctrl'
const alt = isMac ? '⌥' : 'Alt'

const sections = computed(() => [
  {
    title: 'Digitando (markdown)',
    rows: [
      ['#  ##  ###  e espaço', 'Título 1, 2 e 3'],
      ['-  ou  *  e espaço', 'Lista'],
      ['1.  e espaço', 'Lista numerada'],
      ['[]  e espaço', 'Lista de tarefas'],
      ['>  e espaço', 'Citação'],
      ['```  ou  ```js', 'Bloco de código (com a linguagem)'],
      ['---', 'Divisória'],
      ['**texto**', 'Negrito'],
      ['*texto*', 'Itálico'],
      ['`texto`', 'Código no texto'],
      ['~~texto~~', 'Tachado'],
      ['$$x^2$$', 'Fórmula em linha'],
      [':tada:', 'Emoji pelo nome'],
    ],
  },
  {
    title: 'Inserir',
    rows: [
      ['/', 'Menu de blocos (procure: "check", "tabela", "vídeo"...)'],
      ['@', 'Mencionar pessoa da empresa (sem aviso)'],
      ['#', 'Ligar a uma tarefa do Nevo'],
      ['[[', 'Ligar a outra nota'],
      [':', 'Emoji (":fogo", ":joinha")'],
      ['Colar ou arrastar', 'Imagem e arquivo vão para o seu Drive'],
      ['Colar markdown', 'Vira texto formatado'],
    ],
  },
  {
    title: 'Teclado',
    rows: [
      [`${mod}+B  ${mod}+I  ${mod}+U`, 'Negrito, itálico, sublinhado'],
      [`${mod}+K`, 'Link no texto selecionado'],
      [`${mod}+${alt}+1  2  3`, 'Título 1, 2 e 3'],
      [`${mod}+Shift+7  8  9`, 'Lista numerada, lista, tarefas'],
      ['Tab  Shift+Tab', 'Entrar e sair de um nível da lista'],
      [`${mod}+F`, 'Buscar na nota'],
      [isMac ? `${mod}+${alt}+F` : `${mod}+H`, 'Buscar e substituir'],
      [`${mod}+Z  ${mod}+Shift+Z`, 'Desfazer e refazer'],
      [`${mod}+S`, 'Salvar agora (já salva sozinho)'],
      [`${alt}+F10`, 'Ir para o menu de formatação da seleção'],
      [`${mod}+/`, 'Esta ajuda'],
    ],
  },
])
</script>

<template>
  <AppDialog v-model="open" label="Atalhos da nota" size="md" sheet-on-phone>
    <div class="nsd" data-testid="note-shortcuts">
      <header class="nsd-head">
        <span class="nsd-icon"><Keyboard :size="17" aria-hidden="true" /></span>
        <h2 class="nsd-title">Atalhos da nota</h2>
        <button type="button" class="nsd-close" aria-label="Fechar" @click="open = false">
          <X :size="16" />
        </button>
      </header>
      <div class="nsd-body">
        <section v-for="section in sections" :key="section.title" class="nsd-section">
          <h3>{{ section.title }}</h3>
          <dl>
            <template v-for="[keys, what] in section.rows" :key="keys">
              <dt><kbd>{{ keys }}</kbd></dt>
              <dd>{{ what }}</dd>
            </template>
          </dl>
        </section>
      </div>
    </div>
  </AppDialog>
</template>

<style scoped>
.nsd {
  display: flex;
  flex-direction: column;
  max-height: min(80vh, 720px);
}

.nsd-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px 10px;
  border-bottom: 1px solid var(--border);
}

.nsd-icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
}

.nsd-title {
  flex: 1;
  margin: 0;
  font-size: 15px;
  font-weight: 650;
}

.nsd-close {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
}

.nsd-close:hover {
  background: var(--surface-2);
  color: var(--text);
}

.nsd-close:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.nsd-body {
  overflow-y: auto;
  padding: 6px 16px 16px;
}

.nsd-section h3 {
  margin: 14px 0 6px;
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 700;
}

.nsd-section dl {
  display: grid;
  grid-template-columns: minmax(150px, max-content) 1fr;
  gap: 6px 14px;
  margin: 0;
}

.nsd-section dt {
  margin: 0;
}

.nsd-section dd {
  margin: 0;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.5;
}

.nsd-section kbd {
  display: inline-block;
  padding: 1px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-xs, 4px);
  background: var(--surface-2);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 12px;
  white-space: pre;
}

@media (max-width: 640px) {
  .nsd-section dl {
    grid-template-columns: 1fr;
    gap: 2px;
  }
  .nsd-section dd {
    margin-bottom: 8px;
  }
  .nsd-close {
    width: 44px;
    height: 44px;
  }
}
</style>
