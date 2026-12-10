// O menu e a barra de cima antigos (NavigationDrawer.vue e AppBar.vue) saíram
// em 10/12/2026 (spec central/01 v1.1): eram cópias mortas, ninguém os
// importava. A moldura de verdade mora em `components/shells/`, e o menu sai do
// catálogo único (`config/nav-catalog.ts`).
export * from './types'
