import { ref } from 'vue'

/**
 * Lançador aberto (spec central/01 v1.1, M17): o botão de grade do topo e as
 * boas-vindas ("Fixar ferramentas no menu") abrem o MESMO lançador. No
 * desktop é o popover do `AppLauncher`; no celular, a folha "Mais" já na vista
 * "Todas as ferramentas" (o `MobileShell` atende o pedido e baixa a flag).
 */
export const launcherOpen = ref(false)

export function openLauncher(): void {
  launcherOpen.value = true
}
