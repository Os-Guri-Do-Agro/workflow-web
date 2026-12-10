# Spec: Modos (Board, Marketing, Financeiro, Tudo), escolha na entrada e menu que a pessoa monta

**Status:** Implementado (agente Modos, 10/12/2026; aguardando integração do orquestrador)
**Autor:** Claude (Opus 5.5), orquestrador
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` (decisões D1 a D7 e D14 valem aqui)

---

## Visão Geral

Quem entra escolhe onde vai trabalhar, como a escolha de perfil da Netflix: Board, Marketing ou Financeiro (e "Tudo", o menu completo de hoje). O menu lateral mostra só o que é daquele modo. O resto continua a um clique: troca de modo no topo, lançador com todas as ferramentas e "Fixar no menu".

## Motivação

O Nevo junta board, tempo, notas, drive, agendamento, ferramentas, a ala Marketing e agora o financeiro. O menu único cresce a cada rodada e quem só quer as tarefas do dia atravessa tudo. Ao mesmo tempo, esconder demais apaga as ferramentas que fazem o Nevo valer (crescimento depende de a pessoa descobrir a próxima ferramenta). Os modos resolvem os dois: foco por padrão e descoberta sem poluição.

---

## Research Findings

- **Menu copiado em 7 lugares** (levantamento de 10/12): `shells/shared/NavList.vue` (fonte do CommandShell e da folha "Mais" do celular), `FocusShell.vue` (`railItems`), `CanvasShell.vue` (`tabGroups`, `dockGroups`, atrás de `CANVAS_ENABLED`), `MobileShell.vue` (4 itens fixos), `shared/XpStartMenu.vue`, `shared/XpDesktop.vue` e `components/CommandPalette.vue` (`staticCommands`). A regra de papel `userMeetsRole` está repetida em três deles. O breadcrumb do `CommandShell.vue` copia os rótulos.
- **Esconder entrada sem esconder tela** já é o padrão (`config/nav-visibility.ts`, spec `menu-enxuto-e-cor`). Seções recolhíveis guardadas em `nav.collapsed`.
- **Ala Marketing:** `features/marketing/marketing-nav.ts` (`MARKETING_SECTIONS`, com `placement: 'tabs' | 'header'`, `minRole`, `visible`) alimenta abas, atalhos do cabeçalho, breadcrumb e Ctrl K. `MarketingLayout.vue` desenha cabeçalho (grupo, marcas, atalhos) e uma fita de 13 abas que mal cabe em 1440 px. `MarketingOnlyShell.vue` é a moldura de quem só tem a ala (sem empresa).
- **Sessão e entrada:** `LoginView.vue` grava o token e faz `router.push(safeRedirect())`. O guard em `router/index.ts` manda para o login com `?redirect=`. `AppShell.vue` decide moldura (`bare`, `marketingOnly`, `hasNoCompany`, `ActiveShell`), e `useMarketingMe` diz se a pessoa está em algum grupo.
- **Preferências** só existem no navegador (`stores/uiStores.ts`, chaves `ui.*`, lidas por `useUiPreferences`). Não há preferência no servidor.
- **Cor:** `--accent-ink`, `--accent-soft`, `--accent-wash` (tokens derivados do acento). Proibido hex em componente, rótulo em caixa alta e `<v-icon>mdi-*` novo (`src/CLAUDE.md`).

**Breaking changes:** nenhuma rota muda. O item "Marketing" e o futuro "Financeiro" do menu passam a ser modos. Quem tinha `nav.collapsed` mantém a escolha no modo "Tudo".

---

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| M1 | **Catálogo** `src/config/nav-catalog.ts`: cada ferramenta tem `id` estável, `title`, `icon`, `to`, `group` (Trabalho, Pessoal, Empresa, Ferramentas, Marketing, Financeiro), `modes` onde aparece por padrão, e `can(ctx)` (papel na empresa ativa, ADMIN em alguma, ala, papel no financeiro). Tarefas (trimestres e meses) é um item especial com filhos montados de `useNavQuarters`. `isNavHidden` continua valendo para os itens escondidos de hoje. | Uma fonte só para menu, celular, Focus, Ctrl K e lançador. |
| M2 | **Menu de cada modo** (padrão; "Fixados" acrescenta):<br>• **Board**: Trabalho (Dashboard, Board, Tarefas, Roadmap); Pessoal (Meu tempo, Notas, Agendamentos, Minhas notas fiscais); Fixados (padrão: Drive).<br>• **Marketing**: as seções da ala agrupadas como em `MARKETING_SECTIONS` (Produção, Divulgação, Eventos e dinheiro, Base), sem o Financeiro (saiu da ala, spec 02); embaixo, os atalhos de cabeçalho (Meus avisos, Lixeira, Configurações); Fixados (padrão: vazio).<br>• **Financeiro**: Visão geral, Lançamentos, Recorrentes, Orçamento, Ano, Notas fiscais, Marketing, Configurações (cada um com a regra de quem vê do épico); Pessoal (Minhas notas fiscais); Fixados (padrão: vazio).<br>• **Tudo**: o menu de hoje, mais Marketing e Financeiro como itens de Trabalho quando a pessoa tem acesso, e Minhas notas fiscais em Pessoal. | Board é o "só quero as atividades do dia" do pedido; Tudo protege quem gosta do menu atual. |
| M3 | **Modo da aba** em `sessionStorage` (`ui.mode`), com `?modo=<id>` na URL para abrir uma aba já num modo (o parâmetro some da barra depois de lido). Rota dona acende o modo dela (épico D3) no `beforeEach`. | Épico D2 e D3. |
| M4 | **Escolha** em `/modos` (tela cheia, sem moldura). O guard manda para lá quando: destino é `/`, a aba ainda não tem modo, a preferência em cache não tem "lembrar", e a pessoa tem sessão. A tela decide o resto: carrega os modos disponíveis; com 1 só, segue direto para a casa dele sem piscar a escolha; com "lembrar" marcado na conta, idem. `?next=` preserva o destino. | O guard é síncrono e não sabe quantos modos a pessoa tem; a tela sabe. |
| M5 | **Modos disponíveis:** Board = tem alguma empresa. Marketing = `/marketing/me` com algum grupo. Financeiro = `/finance/me.available` (spec 02). Tudo = sempre que houver 2 ou mais dos anteriores. | Ninguém vê cartão de lugar onde não entra. |
| M6 | **Cartões da escolha** (estilo perfil: quadrados grandes com o ícone do modo numa placa de cor sólida, nome embaixo e uma linha de contexto ao vivo):<br>• Board: "3 tarefas para hoje" ou "Nada atrasado";<br>• Marketing: "2 posts esperando sua aprovação";<br>• Financeiro: "1 nota para conferir", "2 contas vencem hoje" ou, para quem só envia nota, "Sua nota de novembro ainda não foi enviada";<br>• Tudo: "Todas as ferramentas".<br>Saudação com o primeiro nome. Caixa "Sempre entrar em [modo]" (marca o `remember` e o `default`). Navegação por teclado (setas, Enter); o último modo usado vem focado. Contador que falha some em silêncio (o cartão continua). Cores dos modos vêm da paleta de tags (`tag-palette.ts`), nunca hex. | É o "seria muito massa" do pedido: a escolha já diz o que espera em cada lugar, o que puxa a pessoa para a ferramenta certa. |
| M7 | **Topo (CommandShell e celular):** à esquerda da marca, o **seletor de modo** (ícone e nome do modo na cor dele, com seta). Abre um menu com os modos disponíveis (o atual marcado), cada linha com um botão "Abrir em nova aba" (abre `casa?modo=<id>` em `target=_blank`), e no fim "Escolher modo…" (vai a `/modos?trocar=1`, que mostra a escolha mesmo com "lembrar"). Perto do Ctrl K, o **lançador** (ícone de grade): popover com (1) os modos em linha, (2) as ferramentas que a pessoa pode abrir, agrupadas, cada uma com um alfinete "Fixar no menu" / "Tirar do menu" (só no modo atual), (3) "Arquivos recentes" do Drive (5, abre no Drive). Busca no topo do popover filtra as ferramentas. | Épico D6 e D7. |
| M8 | **Fixados** aparecem numa seção "Fixados" no fim do menu do modo, na ordem em que foram fixados, com o mesmo botão de alfinete no hover para tirar. Fixar uma ferramenta que já é do modo não duplica. Fixados vivem em `UserPreference` (conta) com cópia em `localStorage` (`ui.modePrefs`) para o primeiro desenho não esperar a rede. | Épico D6. |
| M9 | **Marketing no modo Marketing (desktop):** o menu lateral vira o menu da ala, e o `MarketingLayout` esconde a fita de abas e os atalhos do cabeçalho (seguem o seletor de grupo e o de marcas). O nome ao lado da marca vira "Nevo Marketing". Fora do modo Marketing (celular, MarketingOnlyShell), a fita continua como é. | "Parecer que ela está no site só de marketing", e acaba o aperto das 13 abas em 1440 px. |
| M10 | **Celular:** a barra de baixo segue o modo (Board: Início, Tarefas, Meu tempo, Notas; Marketing: Painel, Aprovações, Calendário, Acervo; Financeiro: Visão geral, Lançamentos, Notas fiscais da equipe ou Minhas notas; Tudo: a de hoje), sempre com "Mais". A folha "Mais" mostra no topo o seletor de modo e embaixo o menu do modo (NavList). | A barra de baixo é o menu do celular. |
| M11 | **FocusShell** passa a ler o catálogo (o rail mostra o menu do modo). **CanvasShell** (desligado por flag), **menu e área do Modo XP** passam a ler o catálogo no modo "Tudo", sem mudança visual. **Ctrl K** lista todas as ferramentas que a pessoa pode abrir (não só as do modo) e ganha os comandos "Ir para o modo Board/Marketing/Financeiro/Tudo". | Ctrl K é a busca de tudo; esconder ferramenta nele seria punir quem sabe o nome. |
| M12 | **Breadcrumb** do CommandShell usa o catálogo para os rótulos (fim da cópia), mantendo os casos especiais de Tarefas e Marketing, e ganha as rotas do Financeiro. | Mesmo rótulo do menu. |
| M13 | **API:** tabela `UserPreference` (`userId` PK, `data Json`). `GET /user/preferences` devolve `{ modes: { default, remember, last, pins: { board: string[], marketing: string[], finance: string[], all: string[] } } }` com padrões preenchidos. `PATCH /user/preferences` recebe `{ modes: {...parcial} }`, valida ids de modo e de ferramenta (texto `^[a-z0-9-]{1,40}$`, até 30 fixados por modo) e faz merge raso por chave. `GET /user/modes-summary` devolve `{ board: { dueToday, overdue }, marketing: { awaitingMyApproval } | null }` com consultas baratas (contagem). | Fixados e "lembrar" valem em qualquer aparelho. |
| M14 | **Último modo:** cada troca grava `last` (debounce de 2 s, sem esperar resposta). A escolha foca o `last`. | Facilita o caminho de todo dia. |

---

## Riscos e Mitigações

| Nível | Risco | Mitigação |
|---|---|---|
| Alto | Quebrar a navegação de todos (menu é a moldura de tudo). | Catálogo com teste unitário (Vitest ou spec puro) da montagem por modo e papel; roteiro de harness cobrindo os 4 modos, celular e Focus; o modo "Tudo" reproduz o menu de hoje item a item (checado no roteiro contra a lista atual). |
| Alto | Laço de redirecionamento entre o guard e `/modos`. | `/modos` nunca redireciona de volta para `/` sem gravar o modo da aba antes; o guard só vai a `/modos` quando o destino é exatamente `/` e a aba não tem modo. Teste no roteiro: login, F5 em `/`, F5 em `/modos`. |
| Médio | Primeiro desenho do menu piscando (espera `/finance/me` e `/marketing/me`). | Cache em `localStorage` do último resultado de disponibilidade; skeleton só na primeira vez. |
| Médio | Ala com a fita escondida no modo Marketing e alguém num lugar sem menu (celular, MarketingOnlyShell). | A fita só some quando a moldura desenha o menu da ala (desktop e modo Marketing). |
| Baixo | `?modo=` inválido. | Ignora e segue no modo da aba. |

## Requisitos Não-Funcionais

- **Acessibilidade:** seletor e lançador com `aria-haspopup`, foco preso enquanto abertos, Esc fecha e devolve o foco; cartões da escolha navegáveis por setas; alvo mínimo 44 px no celular e no modo confortável.
- **Performance:** a escolha desenha em menos de 300 ms com cache; `modes-summary` com no máximo 3 contagens indexadas.
- **Visual:** "não IA" (`ui-nao-ia`): sem gradiente, sem glass, sem caixa alta, cor como sinal; Figtree; tokens do tema; claro e escuro.

---

## Acceptance Criteria

### Comportamentais
- [x] **Given** Leonardo (WORKER, só Board e Marketing na ala) logando sem "lembrar" **When** cai em `/` **Then** vê a escolha com 3 cartões (Board, Marketing, Tudo), cada um com sua linha de contexto, e o último modo usado focado. *(modos-e2e `ac1`, com o Marcel, Editor da ala, e o `/finance/me` sem o modo Financeiro)*
- [x] **Given** alguém só com empresa (sem ala e sem financeiro) **When** loga **Then** entra direto no Board, sem ver a escolha nem o seletor de modo com outras opções. *(`ac2`, Luis; na primeira vez a rota `/modos` aparece em branco por um instante enquanto a ala e o financeiro respondem; com a cópia local nem passa por ela)*
- [x] **Given** "Sempre entrar em Marketing" marcado **When** abre uma aba nova em `/` **Then** cai em `/marketing` no modo Marketing, sem ver a escolha; **And** "Escolher modo…" no seletor mostra a escolha de novo. *(`ac3`, também em outro navegador, sem a cópia local)*
- [x] **Given** a aba no modo Board **When** a pessoa abre um link do sino para `/marketing/cards/<id>` **Then** a aba passa ao modo Marketing e o menu vira o da ala. *(`ac4`, pelo router da SPA, com Aprovações acesa)*
- [x] **Given** o modo Marketing **When** clica "Abrir em nova aba" no Board **Then** abre outra aba em `/` no modo Board, e a primeira aba continua em Marketing depois de navegar. *(`ac5`)*
- [x] **Given** o lançador aberto no modo Board **When** fixa "QR Codes" **Then** "QR Codes" aparece em "Fixados" no menu do Board, continua lá depois de recarregar a página e de entrar por outro navegador; **And** não aparece nos fixados do Marketing. *(`ac6`, mais o alfinete do próprio menu tirando)*
- [x] **Given** o modo Marketing no desktop **When** abre `/marketing/aprovacoes` **Then** o menu lateral mostra as seções da ala com Aprovações acesa, a fita de abas não aparece e o seletor de grupo e marcas continua no cabeçalho. *(`ac7`, claro e escuro; no celular a fita continua; `focus` prova o mesmo no FocusShell)*
- [x] **Given** o celular (375 px) no modo Financeiro **When** abre o app **Then** a barra de baixo mostra Visão geral, Lançamentos, Notas fiscais e Mais. *(`ac8`, com o `/finance/me` de quem cuida do financeiro)*
- [x] **Given** o modo "Tudo" **When** compara com o menu de hoje **Then** todos os itens de hoje estão lá, na mesma ordem de seções, mais Marketing e Financeiro quando a pessoa tem acesso. *(`ac9` na tela, Nicolas e Letícia; `nav-catalog.test.mjs` na função)*
- [x] **Given** o Ctrl K em qualquer modo **When** digita "drive" **Then** acha o Drive; **And** digitando "modo" lista os comandos de troca. *(`ac10`)*
- [x] **Given** a API fora do ar **When** a escolha abre **Then** mostra os cartões que dá para saber (Board pelo token) sem contadores e não trava. *(`ac11`, em ~3,5 s: espera de 2,5 s pela rede)*

### Observáveis
- [x] Nenhuma lista de ferramentas duplicada sobra em NavList, FocusShell, MobileShell, CommandPalette, CommandShell (rótulos), XpStartMenu e XpDesktop: todos importam `nav-catalog.ts`. *(`src` lê os arquivos; CanvasShell também)*
- [x] `PATCH /user/preferences` com id de ferramenta inválido devolve 400; com 31 fixados num modo devolve 400. *(`api` e `user-preference.service.spec.ts`)*
- [x] `vue-tsc --build`, `vite build`, `npm test` e `tsc --noEmit` limpos; nenhum `—` em texto visível. *(`npm test` inteiro da API é da integração; aqui `jest src/user-preference`)*

## Estratégia de Testes

- **Unitários (API):** `user-preference.service.spec.ts` (padrões, merge, validação, limite); `modes-summary` (contagens com Prisma mockado).
- **Unitários (front, função pura):** montagem do menu por modo e papel a partir do catálogo (pode ser teste em Node sobre a função pura, como os `*.test` do harness, se o projeto não tiver Vitest).
- **E2E:** `scripts/harness/modos-e2e.cjs`: os AC acima com Nicolas (tudo), Letícia (ala ADMIN), Marcel e um WORKER só de empresa; 375, 768 e 1440 px; claro e escuro; prints em `prints/modos/`.
- **Regressão:** `celular-e2e.cjs`, `uteis-e2e.cjs`, `marketing-board-fit-e2e.cjs`, `marketing-record-done-e2e.cjs` (origem do card), `roadmap-e2e.cjs`.

## Arquivos Impactados (território do agente Modos)

| Arquivo | Ação |
|---|---|
| `src/config/nav-catalog.ts` (+ teste) | Criar |
| `src/composables/useAppMode.ts` | Criar (modo da aba, disponibilidade, fixados, troca) |
| `src/service/user/user-preferences.ts` | Criar |
| `src/features/modes/ModeSelectView.vue` (+ componentes) | Criar |
| `src/core/components/shells/shared/ModeSwitcher.vue`, `AppLauncher.vue` | Criar |
| `shared/NavList.vue`, `CommandShell.vue`, `MobileShell.vue`, `shared/MobileMoreSheet.vue`, `FocusShell.vue`, `CanvasShell.vue`, `shared/XpStartMenu.vue`, `shared/XpDesktop.vue`, `components/CommandPalette.vue`, `AppShell.vue`, `router/index.ts` | Modificar |
| `src/features/marketing/MarketingLayout.vue` | Modificar só para esconder a fita e os atalhos no modo Marketing desktop (`marketing-nav.ts` e `routes.ts` são do agente Financeiro tela) |
| API `src/user-preference/**` (módulo, controller, service, DTO, spec) e registro no `app.module.ts` | Criar |

O schema (`UserPreference`) é congelado pelo orquestrador; o agente não edita `schema.prisma`.

## Plano de Rollout / Rollback

- Migration aditiva (épico D13) antes do deploy. Sem a tabela, `GET /user/preferences` deve responder os padrões (try/catch de tabela ausente, como a ala) e o front usa o cache local.
- Rollback: redeploy do front anterior (o menu volta a ser o de hoje); a tabela fica, sem efeito.

---

## Implementação (agente Modos, 10/12/2026)

### Tasks
- [x] Catálogo único `src/config/nav-catalog.ts` (ids estáveis, grupos, modos padrão, `can`, entradas de modo, Tarefas especial, Financeiro do épico, "Minhas notas fiscais"), `buildModeMenu` pura e o teste `scripts/harness/nav-catalog.test.mjs` (16 casos, `node:test` + esbuild).
- [x] `src/features/modes/tab-mode.ts` (modo da aba em `sessionStorage` `ui.mode`, cópia local `ui.modePrefs` por pessoa, decisão do guard) e `src/composables/useAppMode.ts` (disponibilidade, acesso, menu do modo, fixados, troca, `last` com 2 s).
- [x] `src/service/user/user-preferences.ts`; API `workflow-api/src/user-preference/**` com `GET/PATCH /user/preferences` e `GET /user/modes-summary`, registrada no `app.module.ts`; 21 testes.
- [x] `/modos` (`ModeSelectView.vue`, `mode-context.ts`), rota `modes` no router e no `BARE_ROUTES`; guard M3/M4 sem laço.
- [x] `ModeSwitcher.vue`, `AppLauncher.vue` + `LauncherPanel.vue`, `ModePlate.vue` em `shells/shared`; "Fixados" no NavList e no Focus.
- [x] Menu da ala na lateral (M9) por `provide`/`inject` (`features/modes/shell-menu.ts`): CommandShell e FocusShell fornecem; MarketingLayout esconde fita e atalhos só aí.
- [x] Celular (M10): barra por modo, seletor compacto no topo e na folha Mais, "Todas as ferramentas" na folha.
- [x] FocusShell, CanvasShell, XpStartMenu, XpDesktop, CommandPalette e o breadcrumb do CommandShell lendo o catálogo.
- [x] Pedido do orquestrador (FINANCEIRO-TELA): `MARKETING_ONLY_PATHS` com `/financeiro`; link "Financeiro" no `MarketingOnlyShell` para quem vê o dinheiro da ala; sem empresa nunca há escolha, Board nem Tudo.
- [x] Roteiro `scripts/harness/modos-e2e.cjs` e prints em `scripts/harness/prints/modos/`.

### Decisões de implementação e desvios
| # | O quê | Por quê |
|---|---|---|
| I1 | O seletor fica à DIREITA da marca (M7 diz "à esquerda"), com o nome do modo; no Marketing ele diz "Nevo Marketing" (M9). | À esquerda da marca o logo deixava de ser o canto do app; e o "nome ao lado da marca" do M9 é exatamente o seletor. |
| I2 | A marca do topo leva à casa do modo (Painel da ala no Marketing, Visão geral no Financeiro). | Clicar na marca no Marketing e cair no Dashboard com o menu da ala era sair do "site de marketing". |
| I3 | "Minhas notas fiscais" fica nos menus Board, Financeiro e Tudo, não no Marketing (o épico diz "em todos os modos"; o M2 não lista no Marketing). | O M2 é o mais específico, e o modo Marketing precisa parecer só da ala. Continua no lançador e no Ctrl K. |
| I4 | Linha do Marketing: "N peças esperando sua aprovação" (não "posts"); quem não aprova (Editor, Visualizador) vê "Aprovações, calendário e acervo". A API devolve `canApprove` a mais no `modes-summary`. | A contagem inclui peça impressa; e "nada esperando sua aprovação" seria falso para quem nunca aprova. |
| I5 | Tudo só existe com empresa. Sem empresa (freelancer da ala): Marketing e, com o dinheiro da ala, Financeiro; o guard nunca manda para `/modos` (a moldura só da ala decide). | Pedido do orquestrador; Tudo e Board sem empresa seriam modos sem itens. |
| I6 | Quem só tem empresa fica no Board (M5: Tudo pede 2 modos). Empresa e Ferramentas (Variáveis, QR, Encurtador, OCR, Biblioteca, Acessos Públicos) saem do menu lateral dessa pessoa; o Drive fica fixado e o resto está no lançador (com alfinete) e no Ctrl K. | É a regra da spec (AC2 proíbe seletor com outras opções para essa pessoa). **Consequência de produto a conferir com o Nicolas**: devs que usam Variáveis todo dia vão precisar fixar. |
| I7 | `/` com query ou âncora (`/?reason=`, `/#sequencia`) é link profundo: não passa pela escolha. A aba sem modo que abre uma tela comum ganha "Sempre entrar em" ou o Board. | O guard só vai à escolha no `/` "limpo" (risco de laço da spec). |
| I8 | A cópia local guarda também a disponibilidade (`avail`, `availKnown`) e o papel na ala e no financeiro da última vez. Com `availKnown` dizendo "só Board", a aba nova nem passa por `/modos`; o menu da ala desenha sem esperar o `/marketing/me`. | Risco "primeiro desenho piscando" e o AC2 sem a tela em branco a partir da segunda entrada. |
| I9 | PATCH com a linha travada (`INSERT ... ON CONFLICT DO NOTHING` + `SELECT ... FOR UPDATE` numa transação, `maxWait`/`timeout` de 10 s como o resto da API). Merge por modo nos fixados. | Duas abas gravando juntas (o `last` de uma, um fixado da outra) não se apagam. O padrão de 2 s do Prisma deu 500 no harness com o pool ocupado. |
| I10 | 503 do PATCH (tabela ausente) deixa o front em "só local" até trocar de conta: a leitura do servidor (que devolve os padrões) não apaga o que ficou no navegador. | Plano de rollout ("o front usa o cache local"). |
| I11 | Ctrl K: a paleta vazia mostra as ferramentas de sempre (agora com QR, Encurtador, OCR, Biblioteca, Acessos Públicos e Minhas notas fiscais) e os comandos de modo; as telas da ala e do financeiro entram na busca. Ids antigos (`nav-dash`...) mantidos para os recentes. | M11 sem inflar a paleta vazia com 25 itens da ala e do financeiro. |
| I12 | Canvas: a faixa lê o menu Tudo sem as entradas de modo (Marketing e Financeiro, que não estavam lá); Menu Iniciar e área do Modo XP leem os destinos do catálogo por id, com a regra de acesso (WORKER deixa de ver "Usuários", que a rota barrava). | "Sem mudança visual" (M11). |
| I13 | Celular: além da folha Mais (seletor no topo, M10), o seletor compacto vai no topo da barra (só placa e seta, 44 px) e o lançador mora na folha ("Todas as ferramentas"). | M7 pede o seletor no topo do celular; um botão de lançador a mais não cabia em 375 px sem cortar o nome da empresa. |
| I14 | `useFinanceMe` veio pronto do agente FINANCEIRO-TELA (não foi criado aqui). | Contrato do pedido. |

### Verificação (10/12/2026, harness `wf_modes`, API 3691 e Vite 5291)
- `modos-e2e.cjs`: **120/120 em 3 rodadas seguidas** (as 4ª, 5ª e 6ª; na 3ª o `ac6` lia o banco antes da gravação otimista chegar, e o roteiro passou a esperar por ela).
- `nav-catalog.test.mjs` 16/16; API `jest src/user-preference` 21/21, `tsc --noEmit` limpo, `eslint src/user-preference` limpo; front `vue-tsc --build` limpo, `eslint` nos arquivos tocados limpo, `vite build` ok.
- Regressão: `uteis-e2e` 19/19, `roadmap-e2e` 31/31, `celular-e2e` 112/112, `marketing-board-fit-e2e` 60/60, `marketing-record-done-e2e` 44/44. Ajustes nos roteiros:
  - `uteis`, `roadmap` e `celular` abrem a aba já no modo Tudo (`sessionStorage` `ui.mode`), senão a home vira a escolha; o login do `celular` escolhe o Tudo quando a escolha aparece. `uteis`, `roadmap` e `seed-roadmap` aceitam `HARNESS_DB` (e o `seed-roadmap`, `SEED_OUT`).
  - `celular`: procurava o mês por nome fixo ("Novembro") e quebrou na virada de mês (pré-existente: o seed preenche o mês corrente); agora pelo número do mês corrente.
  - `record-done`: a "aba acesa" no modo Marketing do desktop é o item do menu lateral (a fita saiu, M9).
  - `board-fit`: "Abrir na Gráfica" esperava a URL por 8 s; a navegação chega (provado com o roteiro instrumentado), mas a tela Gráfica é carregada sob demanda e o Vite de desenvolvimento, com o harness cheio, passou disso: 20 s. E a contagem de "Impresso e entregue" no banco passou a ignorar o que está na lixeira (o próprio roteiro manda os cards dele para a lixeira no fim, e a segunda rodada no mesmo banco contava os dele).

### Gaps conhecidos (fora do território ou fora do escopo)
- `src/CLAUDE.md` ("Como adicionar uma feature nova", seção App Shell) ainda manda pôr item no NavList, no Focus, no Canvas e no mapa do CommandShell: agora é só `config/nav-catalog.ts`. Arquivo fora do território do agente.
- `src/core/components/NavigationDrawer.vue` é uma cópia antiga do menu, morta (só exportada por `core/index.ts`, que ninguém importa).
- Pré-existente, achado no roteiro: conta SEM empresa com `activeCompany` velho no navegador leva 403 em `GET /company` (o `x-company-id` de empresa que não é dela), o `AppShell` não confirma "zero empresas" e monta a moldura completa em vez da moldura só da ala. Não acontece depois de um logout normal (ele limpa o `activeCompany`).
- Primeira entrada de quem só tem o Board (sem cópia local): a rota `/modos` aparece em branco até a ala e o financeiro responderem, depois segue para `/`.

## Change Log
| Data | Versão | Quem | O quê |
|---|---|---|---|
| 2026-12-10 | 1.0 | orquestrador | Spec aprovada. |
| 2026-12-10 | 1.1 | agente Modos | Implementação completa (front e API), AC conferidos no `modos-e2e.cjs`, decisões I1 a I14, pedido do orquestrador sobre o freelancer da ala e o `/financeiro`. |
