<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Toaster } from 'vue-sonner'
import { useUiPreferences } from '@/composables/useUiPreferences'

const { theme } = useUiPreferences()

// Cada toast é anunciado pelo leitor de tela (spec central/09, X3/X8): o
// vue-sonner só marca a região. Erro interrompe (`alert`); o resto espera a
// fala atual terminar (`status`). Observa só o próprio host, não a página.
const host = ref<HTMLElement | null>(null)
let observer: MutationObserver | null = null

function label(root: ParentNode) {
  for (const li of root.querySelectorAll<HTMLElement>('[data-sonner-toast]:not([role])')) {
    li.setAttribute('role', li.dataset.type === 'error' ? 'alert' : 'status')
    li.setAttribute('aria-atomic', 'true')
  }
}

onMounted(() => {
  if (!host.value) return
  label(host.value)
  observer = new MutationObserver(() => host.value && label(host.value))
  observer.observe(host.value, { childList: true, subtree: true })
})

onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="host" class="app-toast-host">
    <Toaster
      :theme="theme"
      position="bottom-right"
      :mobile-offset="{ bottom: 'calc(16px + var(--shell-bottom-inset, 0px))' }"
      :offset="{ bottom: 'calc(24px + var(--shell-bottom-inset, 0px))' }"
      rich-colors
      close-button
      :duration="3200"
      :toast-options="{
        style: {
          background: 'var(--surface)',
          color: 'var(--text)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-overlay)',
          borderRadius: 'var(--radius)',
          fontFamily: 'var(--font-family)',
          fontSize: '12.5px',
        },
      }"
      :class-names="{
        toast: 'sonner-toast',
        title: 'sonner-title',
        description: 'sonner-desc',
        actionButton: 'sonner-action',
        cancelButton: 'sonner-cancel',
        closeButton: 'sonner-close',
      }"
    />
  </div>
</template>

<style>
/* O host só existe para o observador de papel ARIA: não entra no layout. */
.app-toast-host {
  display: contents;
}

/* Botão de ação ("Desfazer", "Tentar de novo"): texto na cor de destaque,
   sem caixa cheia, alvo de 44 px no toque (spec central/09, X3 e X7). */
:where([data-sonner-toaster]) [data-sonner-toast] [data-button][data-action],
:where([data-sonner-toaster]) .sonner-action {
  height: 32px !important;
  padding: 0 12px !important;
  border-radius: var(--radius-sm) !important;
  background: var(--accent-soft) !important;
  color: var(--accent-ink) !important;
  font-family: var(--font-family) !important;
  font-size: 12.5px !important;
  font-weight: 650 !important;
  transition: transform var(--motion-fast) var(--motion-ease) !important;
}

:where([data-sonner-toaster]) [data-sonner-toast] [data-button][data-action]:active {
  transform: scale(0.98);
}

:where([data-sonner-toaster]) [data-sonner-toast] [data-button][data-action]:focus-visible {
  outline: 2px solid var(--accent) !important;
  outline-offset: 2px !important;
}

/* Toque OU a largura em que o vue-sonner já vira faixa de celular (600 px). */
@media (pointer: coarse), (max-width: 600px) {
  :where([data-sonner-toaster]) [data-sonner-toast] [data-button][data-action],
  :where([data-sonner-toaster]) .sonner-action {
    height: 44px !important;
    padding: 0 16px !important;
  }
}

/* vue-sonner global style tweaks to align with tokens */
:where([data-sonner-toaster]) [data-sonner-toast] {
  font-family: var(--font-family) !important;
}

:where([data-sonner-toaster]) .sonner-title {
  font-weight: 600;
  color: var(--text);
}

:where([data-sonner-toaster]) .sonner-desc {
  color: var(--text-3);
  font-size: 11.5px;
}

:where([data-sonner-toaster]) [data-sonner-toast][data-type='success'] [data-icon] {
  color: var(--success) !important;
}

:where([data-sonner-toaster]) [data-sonner-toast][data-type='error'] [data-icon] {
  color: var(--err) !important;
}

:where([data-sonner-toaster]) [data-sonner-toast][data-type='warning'] [data-icon] {
  color: var(--warn) !important;
}

:where([data-sonner-toaster]) [data-sonner-toast][data-type='info'] [data-icon] {
  color: var(--info) !important;
}

/* Botão dismiss (X) com hit-area >= 44x44 (acessibilidade 50+).
   O ícone segue pequeno; só a área clicável cresce, e ganha foco visível. */
:where([data-sonner-toaster]) [data-close-button],
:where([data-sonner-toaster]) .sonner-close {
  width: 44px !important;
  height: 44px !important;
  /* re-centra o alvo maior sobre o canto onde o vue-sonner ancora o X */
  margin: -8px !important;
  color: var(--text-3) !important;
  background: var(--surface-2) !important;
  border: 1px solid var(--border) !important;
  transition:
    color var(--motion-fast) var(--motion-ease),
    background var(--motion-fast) var(--motion-ease) !important;
}

:where([data-sonner-toaster]) [data-close-button]:hover,
:where([data-sonner-toaster]) .sonner-close:hover {
  color: var(--text) !important;
  background: var(--surface-3) !important;
}

:where([data-sonner-toaster]) [data-close-button]:focus-visible,
:where([data-sonner-toaster]) .sonner-close:focus-visible {
  outline: 2px solid var(--accent) !important;
  outline-offset: 2px !important;
  color: var(--text) !important;
}
</style>
