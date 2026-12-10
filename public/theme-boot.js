// Tema certo ANTES do JavaScript do app (spec central/09, X7 e X10).
//
// O fundo do app vem de `--bg`, que só existe depois que o pacote de entrada
// baixa e roda o `applyThemeTokens`. Até lá a página era branca: quem usa o tema
// escuro via um clarão em toda abertura, e a barra do sistema (celular e app
// instalado) ficava clara. Este arquivo roda síncrono no <head>, lê a mesma
// preferência que o app lê (`ui.theme`, padrão escuro) e marca o <html>; o
// <style> do index.html pinta o fundo e a barra na hora.
//
// Arquivo externo de propósito: a CSP de produção (`script-src 'self'`) não
// deixa rodar <script> embutido. As cores precisam bater com `--bg` de
// src/plugins/tokens.ts (o roteiro experiencia-e2e confere).
;(function () {
  var theme = 'dark'
  try {
    var saved = localStorage.getItem('ui.theme') || localStorage.getItem('theme')
    if (saved === 'light') theme = 'light'
  } catch (e) {
    // Armazenamento bloqueado: fica o padrão do app.
  }
  var root = document.documentElement
  root.setAttribute('data-boot-theme', theme)
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'light' ? '#F0F0F2' : '#111317')
})()
