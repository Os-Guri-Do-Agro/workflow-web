# Spec: O Nevo no celular com cara de app nativo

**Status:** Aprovado (parte 1 implementada; o resto é a próxima rodada, ver "Próximo passo")
**Autor:** Claude (Opus 5.5), agente CELULAR
**Criado em:** 2026-12-10
**Versão:** 1.0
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

## Arquivos

| Arquivo | Ação |
|---|---|
| `src/core/components/shells/MobileShell.vue` | Topo com o botão de contexto; barra que sai ao rolar, toque na aba aberta, aba acesa mais clara |
| `src/core/components/shells/shared/MobileContextSheet.vue` | Criado (folha "Onde você está") |
| `src/core/components/shells/AppShell.vue` | Esqueleto na espera da ala |
| `src/core/components/shells/shared/NavList.vue`, `LauncherPanel.vue`, `FocusShell.vue` | Peças comuns no lugar dos adaptadores |
| `src/features/modes/unpin-with-undo.ts` | Criado; `prefetch-intent.ts` e `undo-toast.ts` apagados |
| `scripts/harness/celular-apple-e2e.cjs` | Criado (parcial, ver acima) |

## Change Log

| Data | Versão | Quem | O quê |
|---|---|---|---|
| 2026-12-10 | 1.0 | agente CELULAR | Atritos A1 a A6, decisões C1 a C4 implementadas; o resto vira a próxima rodada (prazo de publicação e memória da máquina). |
