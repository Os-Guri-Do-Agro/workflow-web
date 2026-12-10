# Spec: O Nevo no celular com cara de app nativo

**Status:** Aprovado (parte 1 e parte 2 implementadas; ver "Como ficou (parte 2)" e o que sobra)
**Autor:** Claude (Opus 5.5), agente CELULAR; parte 2, agente LEVEZA-E-CELULAR
**Criado em:** 2026-12-10
**Versão:** 1.1
**Épico:** `docs/specs/epicos/central-de-ferramentas.md`. Regras: `09-experiencia.md` (X1 a X10, em especial X7). Molduras e modos: `01-modos-e-escolha.md` (v1.1).

> Nicolas, 10/12: "padrão experiência da Apple quando se usa as coisas".

## Atritos achados (375, 390 e 412 px)

| # | Atrito | Onde |
|---|---|---|
| A1 | O topo do celular punha lado a lado marca, seletor de modo (placa + seta, 44 px), seletor de empresa (avatar, nome, seta, borda), busca, sequência, sino e avatar: sobravam ~41 px para o nome e a empresa virava "PetJ…". Modo e empresa eram dois botões diferentes para a mesma pergunta ("onde estou?"). | `MobileShell.vue` |
| A2 | Quem só tem a ala via a tela em branco enquanto o `/marketing/me` respondia (`marketingPending` desenhava um `div` vazio). | `AppShell.vue` |
| A3 | O pré-carregamento e o Desfazer das molduras usavam adaptadores provisórios (`features/modes/prefetch-intent.ts`, `features/modes/undo-toast.ts`) que repetiam o que o EXPERIENCIA-BASE já entregou em `composables/ux`. | NavList, LauncherPanel, FocusShell |
| A4 | A barra de baixo ocupava sempre a mesma faixa (não saía ao rolar), tocar na aba aberta não fazia nada e a aba acesa só mudava a cor. | `MobileShell.vue` |
| A5 | Folha "Mais" feita à mão (sem arrastar para fechar); sino é popover de 360 px no celular; seletor de empresa é diálogo no centro. | `MobileMoreSheet.vue`, `InboxBell.vue`, `CompanySwitcher.vue` |
| A6 | Ctrl K no celular: caixa no meio da tela com altura fixa (520 px) e rodapé de atalhos de teclado; com o teclado virtual aberto os resultados ficam atrás dele. Fundo com `#000` e desfoque (glass). | `CommandPalette.vue` |

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| C1 | **Topo do celular = um botão de contexto** (`data-testid="mobile-context"`): placa do modo (28 px), nome da empresa (15 px, 700) e "Modo X" embaixo (12 px), com seta. Abre a folha "Onde você está" (`shared/MobileContextSheet.vue`, sobre o `BottomSheet` comum): os modos (com "Escolher modo…" para quem tem escolha de verdade) e as empresas (com CNPJ e o visto na ativa). No modo Marketing o título é "Nevo Marketing" e a lista de empresas não aparece (a ala é do grupo). À direita ficam busca, sequência, sino e avatar. A marca só aparece a partir de 600 px (tablet). | O nome cabe inteiro em 375, 390 e 412 (medido: 0 px cortado; o botão tem 178 px em 390). Modo e empresa respondem a mesma pergunta e cabem num toque só, como o seletor de conta dos apps do iOS. |
| C2 | **Barra de baixo:** fica sobre o conteúdo (`position: absolute`) e o `main` reserva a altura dela embaixo (`padding-bottom` de 58 px + área segura), então sair ao rolar é só `transform` (sem mudar a altura de nada, sem pulo). Sai ao rolar para baixo (mais de 6 px, depois dos primeiros 56 px), volta ao rolar para cima, no topo e no fim. Tocar na aba aberta rola o `main` e quem rola dentro dele de volta ao topo. Aba acesa com rótulo em 700 e ícone com traço mais grosso, além da cor e do fundo. O pedido de tela cheia (`useShellChrome`, editor de nota) continua tirando a barra e o espaço dela. | X7 e o pedido. `--shell-bottom-inset` não muda ao rolar (toasts e recados não pulam). |
| C3 | **Adaptadores trocados pelas peças comuns:** `prefetchRoute`/`cancelPrefetchRoute` de `composables/ux/prefetch.ts` (NavList, LauncherPanel e FocusShell) e o `undoToast` de `composables/ux/undo-toast.ts` (Desfazer com pausa no foco e Ctrl+Z), usado pelo `unpinWithUndo`, que mudou para `features/modes/unpin-with-undo.ts`. Os dois adaptadores foram apagados. | Uma peça só para o app inteiro (spec 09). |
| C4 | **Esqueleto na espera da ala:** o `AppShell` mostra o `ModeFrameSkeleton` enquanto a conta sem empresa espera o `/marketing/me`. | Mesmo critério do `/modos` (M16): nada de tela em branco. |

## Próximo passo (não feito nesta rodada; prazo de publicação)

- Folha "Mais" sobre o `BottomSheet` comum (manter a classe `.more-sheet`, `data-sheet-mode`, `data-action="all-tools"` que o `modos-e2e` usa); sino como folha de baixo no celular; seletor de empresa com `sheet-on-phone`.
- Ctrl K no celular em tela cheia acompanhando o `visualViewport` (teclado), sem o rodapé de teclas, alvo de 44 px, sem `#000` e sem desfoque.
- PWA em tela cheia: conferir área segura no topo e embaixo com `Emulation.setSafeAreaInsetsOverride`, cor da barra de status por tema (o `syncThemeColor` já existe) e nada atrás do entalhe.
- Teclado virtual nos campos do fim da tela (comentário, busca) e gesto de voltar pela borda.
- `ModeFrameSkeleton` no celular imitando o topo novo (hoje ainda desenha a marca e uma pílula).
- Roteiro `scripts/harness/celular-apple-e2e.cjs`: as partes `topo` e `folha` passaram (1 rodada, Vite de desenvolvimento); a parte `barra` precisa de uma tela que role no `main` (Configurações não rolou no harness: `scrollHeight` igual à altura) e a rodada caiu com `ECONNRESET` do Postgres do harness (máquina sem memória). `ala` e `tablet` não chegaram a rodar. Faltam as 3 rodadas, os prints de antes e a regressão (`modos-e2e`, `celular-e2e`).

## Como ficou (parte 2, agente LEVEZA-E-CELULAR, 10/12)

Só código; a verificação de ponta a ponta fica para a rodada de testes (nada foi aberto em navegador nesta parte).

| # | Decisão | Onde |
|---|---|---|
| C5 | **Folha "Mais" sobre o `BottomSheet` comum** (puxador, arrastar para fechar pelo puxador, cabeçalho e corpo rolado até o topo, Esc, foco preso e devolvido ao "Mais"). Altura máxima `min(86dvh, 720px)`; entre 640 e 899 px a folha fica centrada com até 560 px. Seletores mantidos: `.more-sheet` (agora envolve o corpo), `[data-sheet-mode]`, `[data-action="all-tools"]`, `aria-label` "Fechar menu" e "Voltar ao menu". Saíram `#more-sheet-title`, `.more-scrim`, `.more-grip` e `.more-body` (nenhum roteiro usa). | `shared/MobileMoreSheet.vue` |
| C6 | **Sino como folha no celular:** abaixo de 900 px (`useCompactViewport`, a mesma régua da moldura) o painel é um `BottomSheet` (`data-testid="inbox-sheet"`); no computador continua o popover `.inbox-panel`. Cabeçalho e lista escritos uma vez (`createReusableTemplate`). Na folha, linhas e botões com 44 px ou mais; clicar fora não fecha a folha por engano. | `shared/InboxBell.vue` |
| C7 | **Seletor de empresa** com `sheet-on-phone` (folha até 640 px), fechar e linhas com alvo de 44 a 52 px. A lista vem da store (ver spec 09, `GET /company` uma vez só). | `shared/CompanySwitcher.vue` |
| C8 | **Ctrl K no celular em tela cheia** (até 640 px): fundo `--surface` (sem preto puro e sem desfoque; no computador o fundo agora é o `--scrim` dos diálogos), altura = área visível do `visualViewport` (a lista termina logo acima do teclado), "Cancelar" de 44 px no lugar do `esc`, sem rodapé de teclas, sem atalhos `kbd` nas linhas, linhas de 48 px, campo de 16 px (o Safari não dá zoom), `enterkeyhint="go"`. O Ctrl K agora mora no `AppShell` (a paleta só monta no primeiro pedido). | `components/CommandPalette.vue`, `AppShell.vue` |
| C9 | **Teclado virtual nos campos do fim da tela:** a moldura do celular lê o `visualViewport` (`shared/keyboard-inset.ts`): publica `--keyboard-inset` e `html.kb-open`, o `main` reserva embaixo a altura coberta (no lugar da barra de baixo, que fica atrás do teclado) e o campo em foco rola o mínimo para aparecer (inclusive ao trocar de campo com o teclado aberto). Menos de 120 px coberto é a barra de endereço, não teclado. Painel ou folha com rolagem própria por cima da moldura soma `padding-bottom: var(--keyboard-inset, 0px)` no corpo. O `AppDialog sheet-on-phone` faz o mesmo sozinho (spec 09). | `MobileShell.vue`, `shared/keyboard-inset.ts` |
| C10 | **Área segura com o app instalado:** topo, barra de baixo e folhas já desviavam do entalhe e da barra de gestos; faltava o conteúdo deitado (entalhe na lateral): o `main` ganhou `env(safe-area-inset-left/right)` em paisagem. O `index.html` segue com `apple-mobile-web-app-status-bar-style: default` (barra do sistema opaca, nada atrás do entalhe; `black-translucent` deixaria o texto da barra branco sobre o topo claro). | `MobileShell.vue` |
| C11 | **`ModeFrameSkeleton` no celular imita o topo novo:** botão de contexto (placa de 28 px, duas barras de texto, seta), quatro alvos de 44 px à direita, marca só a partir de 600 px e a barra de baixo por cima do conteúdo com 5 abas; medidas e área segura copiadas do `MobileShell` (troca sem pulo). No computador nada muda. | `features/modes/ModeFrameSkeleton.vue` |

O que ainda sobra: gesto de voltar pela borda (no app instalado do iOS não há; decidir se vale um gesto próprio) e as 3 rodadas do `celular-apple-e2e` com os prints (ver abaixo). O esqueleto mostra 5 abas também no modo Financeiro (a moldura tem 4): não desloca nada, só a contagem difere.

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/core/components/shells/MobileShell.vue` | Topo com o botão de contexto; barra que sai ao rolar, toque na aba aberta, aba acesa mais clara |
| `src/core/components/shells/shared/MobileContextSheet.vue` | Criado (folha "Onde você está") |
| `src/core/components/shells/AppShell.vue` | Esqueleto na espera da ala |
| `src/core/components/shells/shared/NavList.vue`, `LauncherPanel.vue`, `FocusShell.vue` | Peças comuns no lugar dos adaptadores |
| `src/features/modes/unpin-with-undo.ts` | Criado; `prefetch-intent.ts` e `undo-toast.ts` apagados |
| `scripts/harness/celular-apple-e2e.cjs` | Criado (parcial, ver acima) |
| `src/core/components/shells/shared/MobileMoreSheet.vue` | Parte 2: sobre o `BottomSheet` (C5) |
| `src/core/components/shells/shared/InboxBell.vue` | Parte 2: folha no celular (C6) |
| `src/core/components/shells/shared/CompanySwitcher.vue` | Parte 2: `sheet-on-phone` e lista da store (C7) |
| `src/components/CommandPalette.vue` | Parte 2: tela cheia no celular, sem preto puro nem desfoque (C8) |
| `src/core/components/shells/shared/keyboard-inset.ts` | Parte 2: criado (C9) |
| `src/core/components/shells/MobileShell.vue` | Parte 2: teclado virtual e área segura deitado (C9, C10) |
| `src/features/modes/ModeFrameSkeleton.vue` | Parte 2: topo novo no celular (C11) |
| `scripts/harness/leveza-celular.test.mjs` | Parte 2: criado (conta do teclado e `vercel.json`) |

## A conferir em aparelho real

- **Primeiro toque depois de fechar uma folha arrastando** (achado na onda de testes de 10/12): no emulador do Chrome, com o arrastar feito por `Input.dispatchTouchEvent`, o primeiro toque no botão "Onde você está" depois de fechar a folha arrastando gera `pointerdown`, `touchstart`, `pointerup` e `touchend`, mas não gera `click`; o segundo toque abre normalmente. Atrasar o desmonte da folha até o fim da animação não mudou nada (testado e revertido). Conferir num iPhone e num Android: se repetir, o botão de contexto passa a abrir também no `pointerup` de toque (com proteção contra abrir duas vezes). O roteiro `celular-apple-e2e.cjs` registra quando precisou do segundo toque.

## Change Log

| Data | Versão | Quem | O quê |
|---|---|---|---|
| 2026-12-10 | 1.0 | agente CELULAR | Atritos A1 a A6, decisões C1 a C4 implementadas; o resto vira a próxima rodada (prazo de publicação e memória da máquina). |
| 2026-12-10 | 1.1 | agente LEVEZA-E-CELULAR | Parte 2 (só código): C5 a C11 (folha "Mais", sino e seletor de empresa como folha; Ctrl K em tela cheia rente ao teclado; teclado virtual nos campos do fim da tela; área segura deitado; esqueleto com o topo novo). Teste de ponta a ponta fica com o orquestrador. |
