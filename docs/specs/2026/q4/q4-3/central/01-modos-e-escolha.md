# Spec: Modos (Board, Marketing, Financeiro, Tudo), escolha na entrada e menu que a pessoa monta

**Status:** Implementado. v1.0 pelo agente Modos; v1.1 (acabamento, épico "Segunda leva", parte 7) pelo agente Modos-acabamento, 10/12/2026, aguardando integração do orquestrador
**Autor:** Claude (Opus 5.5), orquestrador
**Criado em:** 2026-12-10
**Versão:** 1.1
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
| M5 | **Modos disponíveis** (revisto na v1.1, ver M15): Board e **Tudo** = tem alguma empresa. Marketing = `/marketing/me` com algum grupo. Financeiro = `/finance/me.available` (spec 02). ~~Tudo = sempre que houver 2 ou mais dos anteriores.~~ | Ninguém vê cartão de lugar onde não entra; e quem só tem empresa não perde o menu completo. |
| M6 | **Cartões da escolha** (estilo perfil: quadrados grandes com o ícone do modo numa placa de cor sólida, nome embaixo e uma linha de contexto ao vivo):<br>• Board: "3 tarefas para hoje" ou "Nada atrasado";<br>• Marketing: "2 posts esperando sua aprovação";<br>• Financeiro: "1 nota para conferir", "2 contas vencem hoje" ou, para quem só envia nota, "Sua nota de novembro ainda não foi enviada";<br>• Tudo: "Todas as ferramentas".<br>Saudação com o primeiro nome. Caixa "Sempre entrar em [modo]" (marca o `remember` e o `default`). Navegação por teclado (setas, Enter); o último modo usado vem focado. Contador que falha some em silêncio (o cartão continua). Cores dos modos vêm da paleta de tags (`tag-palette.ts`), nunca hex. | É o "seria muito massa" do pedido: a escolha já diz o que espera em cada lugar, o que puxa a pessoa para a ferramenta certa. |
| M7 | **Topo (CommandShell e celular):** à esquerda da marca, o **seletor de modo** (ícone e nome do modo na cor dele, com seta). Abre um menu com os modos disponíveis (o atual marcado), cada linha com um botão "Abrir em nova aba" (abre `casa?modo=<id>` em `target=_blank`), e no fim "Escolher modo…" (vai a `/modos?trocar=1`, que mostra a escolha mesmo com "lembrar"). Perto do Ctrl K, o **lançador** (ícone de grade): popover com (1) os modos em linha, (2) as ferramentas que a pessoa pode abrir, agrupadas, cada uma com um alfinete "Fixar no menu" / "Tirar do menu" (só no modo atual), (3) "Arquivos recentes" do Drive (5, abre no Drive). Busca no topo do popover filtra as ferramentas. | Épico D6 e D7. |
| M8 | **Fixados** aparecem numa seção "Fixados" no fim do menu do modo, na ordem em que foram fixados, com o mesmo botão de alfinete no hover para tirar. Fixar uma ferramenta que já é do modo não duplica. Fixados vivem em `UserPreference` (conta) com cópia em `localStorage` (`ui.modePrefs`) para o primeiro desenho não esperar a rede. | Épico D6. |
| M9 | **Marketing no modo Marketing (desktop):** o menu lateral vira o menu da ala, e o `MarketingLayout` esconde a fita de abas e os atalhos do cabeçalho (seguem o seletor de grupo e o de marcas). O nome ao lado da marca vira "Nevo Marketing". Fora do modo Marketing (celular, MarketingOnlyShell), a fita continua como é. | "Parecer que ela está no site só de marketing", e acaba o aperto das 13 abas em 1440 px. |
| M10 | **Celular:** a barra de baixo segue o modo (Board: Início, Tarefas, Meu tempo, Notas; Marketing: Painel, Aprovações, Calendário, Acervo; Financeiro: Visão geral, Lançamentos, Notas fiscais da equipe ou Minhas notas; Tudo: a de hoje), sempre com "Mais". A folha "Mais" mostra no topo o seletor de modo e embaixo o menu do modo (NavList). | A barra de baixo é o menu do celular. |
| M11 | **FocusShell** passa a ler o catálogo (o rail mostra o menu do modo). **CanvasShell** (desligado por flag), **menu e área do Modo XP** passam a ler o catálogo no modo "Tudo", sem mudança visual. **Ctrl K** lista todas as ferramentas que a pessoa pode abrir (não só as do modo) e ganha os comandos "Ir para o modo Board/Marketing/Financeiro/Tudo". | Ctrl K é a busca de tudo; esconder ferramenta nele seria punir quem sabe o nome. |
| M12 | **Breadcrumb** do CommandShell usa o catálogo para os rótulos (fim da cópia), mantendo os casos especiais de Tarefas e Marketing, e ganha as rotas do Financeiro. | Mesmo rótulo do menu. |
| M13 | **API:** tabela `UserPreference` (`userId` PK, `data Json`). `GET /user/preferences` devolve `{ modes: { default, remember, last, pins: { board: string[], marketing: string[], finance: string[], all: string[] } } }` com padrões preenchidos. `PATCH /user/preferences` recebe `{ modes: {...parcial} }`, valida ids de modo e de ferramenta (texto `^[a-z0-9-]{1,40}$`, até 30 fixados por modo) e faz merge raso por chave. `GET /user/modes-summary` devolve `{ board: { dueToday, overdue }, marketing: { awaitingMyApproval } | null }` com consultas baratas (contagem). | Fixados e "lembrar" valem em qualquer aparelho. |
| M14 | **Último modo:** cada troca grava `last` (debounce de 2 s, sem esperar resposta). A escolha foca o `last`. | Facilita o caminho de todo dia. |

### Decisões da v1.1 (acabamento, épico "Segunda leva", parte 7; decididas pelo orquestrador)

| # | Decisão | Motivo |
|---|---|---|
| M15 | **"Tudo" para todo mundo que tem empresa.** O seletor sempre oferece Board e Tudo a quem tem empresa (mais Marketing e Financeiro com acesso). **Escolha de verdade** = 2 ou mais modos além do Tudo (`hasRealChoice`): só ela faz a escolha na entrada aparecer e o "Escolher modo…" existir no seletor e na folha Mais. Quem só tem Board e Tudo entra direto no **último modo usado** (`last`), Board como padrão; vale para a aba nova em `/` (guard, pela cópia local; ou `/modos`, pela conta) e para o link profundo numa aba sem modo. Substitui a I6. | Quem só tinha empresa ficava preso no Board e perdia Variáveis, QR, Encurtador, OCR e Biblioteca do menu (os devs abrem Variáveis todo dia). Board e Tudo são o mesmo trabalho com menus de tamanhos diferentes: perguntar todo dia seria atrito sem escolha. |
| M16 | **Sem tela em branco no `/modos`.** Enquanto a escolha decide (primeira entrada, sem a cópia local), a tela mostra o **esqueleto da moldura** (`ModeFrameSkeleton.vue`: topo, menu e conteúdo em blocos neutros, sem brilho nem animação; no celular, topo e barra de baixo). O AppShell mostra o mesmo esqueleto desde a montagem do app, antes de o router resolver a ida para `/modos`. Com a cópia local, o guard nem passa por `/modos` (I8). | O que a maioria vê a seguir é a moldura: o esqueleto vira a moldura de verdade sem salto. Quem tem escolha vê os cartões no lugar dele, uma vez por navegador. |
| M17 | **Boas-vindas na primeira vez em cada modo**, por conta: `UserPreference.data.modes.seen: ModeId[]` (o PATCH **soma**, nunca tira; validado no DTO pelo pipe e no service pela mesma `parsePatch`). Faixa discreta no topo do conteúdo (`ModeWelcome.vue`, dentro do `main` de CommandShell, FocusShell e MobileShell), com a placa do modo, título, duas linhas do que o modo tem e dois botões: "Fixar ferramentas no menu" (abre o lançador; no celular, a folha Mais em "Todas as ferramentas") e "Entendi". Só aparece depois de a conta responder; os dois botões marcam como visto. Texto por modo em `mode-welcome.ts` (Financeiro conforme o papel). Não aparece na moldura só da ala. | Explica o modo uma vez, onde a pessoa já está, sem modal, tour, confete nem mascote. Faixa (e não caixa solta) porque cada tela tem a sua margem (Dashboard 28 px, ala 20 px) e uma caixa ficaria torta em alguma. |
| M18 | **Atalhos de teclado:** Alt+1 Board, Alt+2 Marketing, Alt+3 Financeiro, Alt+0 Tudo (Option no Mac, `⌥1`), só os modos disponíveis, pela tecla física (`KeyboardEvent.code`, teclado numérico incluso). Não agem com o foco num campo de texto, com Ctrl (AltGr), Shift ou Cmd, nem com diálogo modal aberto. Ligados só na moldura logada (`ModeHotkeys.ts` no AppShell). Mostrados no seletor (ao lado de cada modo), no Ctrl K (comandos "Ir para o modo…") e no `title` dos modos do lançador; texto das boas-vindas cita o atalho do outro modo. | Troca de modo sem mouse para quem alterna o dia todo. |
| M19 | **`activeCompany` que não é da pessoa é esquecido na origem** (`features/auth/active-company.ts`): no login, a empresa que não está no token recém-emitido; ao montar a moldura, a de quem tem token SEM empresa; a lista do `GET /company` é a palavra final (a que não está nela sai e a primeira da lista vira a ativa). O `GET /company` que leva 403 com empresa ativa no navegador esquece a empresa e tenta de novo, uma vez (AppShell e seletor de empresa). Token COM empresas não decide sozinho (quem entrou numa empresa depois do login ainda não a tem no token). | Era o 403 do `x-company-id` velho que impedia o AppShell de confirmar "zero empresas" e montava a moldura completa para quem só tem a ala. |
| M20 | **Aviso `FINANCE_*` no sino não troca a empresa ativa** (a mesma exceção dos `MARKETING_*`): só navega para o `link`. | Os avisos do Financeiro atravessam empresas (D12); as telas do Financeiro escolhem a empresa delas. |
| M21 | **Padrão de experiência (spec `09-experiencia.md`) na escolha, no seletor, no lançador e nas molduras:** retorno ao apertar (`:active`, escala .92 a .98, 120 ms; X1); fixar e desfixar otimistas, a API recusando volta e avisa (X2); desfixar sem pergunta, com "Desfazer" por 6 s que devolve a lista na mesma ordem (X3); pré-carregamento do pedaço de código da tela depois de 80 ms de mouse ou foco nos links do menu (NavList e Focus) e do lançador (X4); seletor e lançador abrem com a curva de folha do iOS e fecham rápido, a folha Mais sobe com a mesma curva e o fundo escurece pela opacidade, tudo só com `opacity` e `transform` e desligado em movimento reduzido (X6); Esc na escolha aberta pelo "Escolher modo…" volta, e o "Entendi" das boas-vindas devolve o foco ao conteúdo (X8). Variáveis de movimento `--motion-fast`, `--motion`, `--motion-slow`, `--motion-ease` e `--motion-ease-sheet` sempre com o valor da spec como reserva. Pré-carregamento e Desfazer por adaptadores (`prefetch-intent.ts`, `undo-toast.ts`) até a infraestrutura comum do agente EXPERIENCIA-BASE (`src/composables/ux/prefetch.ts`) existir. | Pedido do Nicolas (10/12): o Nevo com a sensação de produto da Apple, sem animação de enfeite. |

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
- [x] **Given** alguém só com empresa (sem ala e sem financeiro) **When** loga **Then** entra direto no último modo que usou (Board na primeira vez), sem ver a escolha; o seletor oferece Board e Tudo, sem "Escolher modo…"; **And** depois de usar o Tudo, a aba nova (e outro navegador) abre no Tudo. *(v1.1, M15; `ac2`, Luis; na primeira vez passa por `/modos` com o esqueleto da moldura, `blank`; com a cópia local nem passa por ela)*
- [x] **Given** "Sempre entrar em Marketing" marcado **When** abre uma aba nova em `/` **Then** cai em `/marketing` no modo Marketing, sem ver a escolha; **And** "Escolher modo…" no seletor mostra a escolha de novo. *(`ac3`, também em outro navegador, sem a cópia local)*
- [x] **Given** a aba no modo Board **When** a pessoa abre um link do sino para `/marketing/cards/<id>` **Then** a aba passa ao modo Marketing e o menu vira o da ala. *(`ac4`, pelo router da SPA, com Aprovações acesa)*
- [x] **Given** o modo Marketing **When** clica "Abrir em nova aba" no Board **Then** abre outra aba em `/` no modo Board, e a primeira aba continua em Marketing depois de navegar. *(`ac5`)*
- [x] **Given** o lançador aberto no modo Board **When** fixa "QR Codes" **Then** "QR Codes" aparece em "Fixados" no menu do Board, continua lá depois de recarregar a página e de entrar por outro navegador; **And** não aparece nos fixados do Marketing. *(`ac6`, mais o alfinete do próprio menu tirando)*
- [x] **Given** o modo Marketing no desktop **When** abre `/marketing/aprovacoes` **Then** o menu lateral mostra as seções da ala com Aprovações acesa, a fita de abas não aparece e o seletor de grupo e marcas continua no cabeçalho. *(`ac7`, claro e escuro; no celular a fita continua; `focus` prova o mesmo no FocusShell)*
- [x] **Given** o celular (375 px) no modo Financeiro **When** abre o app **Then** a barra de baixo mostra Visão geral, Lançamentos, Notas fiscais e Mais. *(`ac8`, com o `/finance/me` de quem cuida do financeiro)*
- [x] **Given** o modo "Tudo" **When** compara com o menu de hoje **Then** todos os itens de hoje estão lá, na mesma ordem de seções, mais Marketing e Financeiro quando a pessoa tem acesso. *(`ac9` na tela, Nicolas e Letícia; `nav-catalog.test.mjs` na função)*
- [x] **Given** o Ctrl K em qualquer modo **When** digita "drive" **Then** acha o Drive; **And** digitando "modo" lista os comandos de troca. *(`ac10`)*
- [x] **Given** a API fora do ar **When** a escolha abre **Then** mostra os cartões que dá para saber (Board e Tudo pelo token, v1.1) sem contadores e não trava. *(`ac11`, em ~3,5 s: espera de 2,5 s pela rede)*

#### v1.1 (acabamento)
- [x] **Given** a primeira entrada (sem a cópia local) de quem só tem um modo de verdade **When** abre o Nevo (aba nova ou login, 1440 e 375) **Then** nenhum quadro fica em branco até a moldura: o esqueleto da moldura cobre a espera. *(M16; `blank`, quadro a quadro)*
- [x] **Given** a primeira vez num modo **When** a moldura abre **Then** uma faixa de boas-vindas no topo do conteúdo diz o que o modo tem; "Fixar ferramentas no menu" abre o lançador (no celular, a folha Mais em "Todas as ferramentas"); "Entendi" fecha; **And** não volta ao recarregar nem em outro navegador; **And** Marketing e Financeiro têm o texto deles (Financeiro conforme o papel). *(M17; `welcome`)*
- [x] **Given** a moldura logada **When** aperta Alt+1, Alt+2, Alt+3 ou Alt+0 **Then** troca para Board, Marketing, Financeiro ou Tudo, só entre os modos que a pessoa tem, e nada acontece com o foco num campo de texto; **And** o seletor e o Ctrl K mostram o atalho de cada modo. *(M18; `keys`, `ac10`)*
- [x] **Given** uma conta sem empresa com `activeCompany` velho no navegador **When** abre o Nevo (aba nova ou login) **Then** vê a moldura da ala, o `GET /company` não leva 403 e a empresa velha é esquecida; **And** com empresa e a ativa de outra conta, a lista se recupera e a ativa vira uma das dela. *(M19; `stale`)*
- [x] **Given** um aviso `FINANCE_*` de outra empresa no sino **When** a pessoa abre **Then** vai para o link sem trocar a empresa ativa do topo. *(M20; `bell`)*
- [x] `PATCH /user/preferences` com `seen` inválido (não lista, modo desconhecido, mais de 4) devolve 400 no pipe (DTO) e no service; `seen` soma e nunca tira. *(`user-preference.dto.spec.ts`, `user-preference.service.spec.ts`)*
- [x] `NavigationDrawer.vue` e `AppBar.vue` (cópias mortas do menu) removidos, sem export em `core/index.ts`; o logout de verdade (`clearSession`) não dependia deles. *(`src`)*
- [x] **Given** a API demorando 1,5 s **When** a pessoa desfixa uma ferramenta pelo alfinete do menu **Then** ela sai do menu na hora, o aviso diz "<Ferramenta> saiu do menu do modo <Modo>." com "Desfazer", e Desfazer devolve na mesma posição; **And** com a API recusando um fixar, o item aparece, volta sozinho e o aviso diz o que fazer; **And** parar o mouse num link do menu ou do lançador já baixa a tela; **And** Esc na escolha aberta pelo "Escolher modo…" volta. *(M21; `x`)*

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
| I6 | **Substituída pela M15 na v1.1.** ~~Quem só tem empresa fica no Board (M5: Tudo pede 2 modos).~~ Empresa e Ferramentas (Variáveis, QR, Encurtador, OCR, Biblioteca, Acessos Públicos) saem do menu lateral dessa pessoa; o Drive fica fixado e o resto está no lançador (com alfinete) e no Ctrl K. | É a regra da spec (AC2 proíbe seletor com outras opções para essa pessoa). **Consequência de produto a conferir com o Nicolas**: devs que usam Variáveis todo dia vão precisar fixar. |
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

### Gaps conhecidos da v1.0 (todos fechados na v1.1, abaixo)
- ~~`src/CLAUDE.md` ainda manda pôr item no NavList, no Focus, no Canvas e no mapa do CommandShell.~~ "Como adicionar uma feature nova" já foi atualizado pelo orquestrador; o texto para o resto (NavList, variante de shell) foi no relatório da v1.1.
- ~~`NavigationDrawer.vue` é uma cópia antiga do menu, morta.~~ Removido na v1.1 (com o `AppBar.vue`, também morto).
- ~~Conta SEM empresa com `activeCompany` velho leva 403 em `GET /company` e monta a moldura completa.~~ Corrigido na origem na v1.1 (M19).
- ~~Primeira entrada de quem só tem o Board: `/modos` em branco.~~ Esqueleto da moldura na v1.1 (M16).

## Implementação da v1.1 (agente Modos-acabamento, 10/12/2026)

### Tasks
- [x] **Tudo para quem tem empresa (M15):** `modesAvailable`, `hasRealChoice` e `lastOrDefaultMode` (puras, no catálogo) usadas pelo `useAppMode` (`availableModes`, `realChoice`), pelo guard (`tab-mode.ts`: `decideHome`, `willChooseMode` e `fallbackTabMode` mandam quem não tem escolha de verdade para o `last`) e pela escolha (`ModeSelectView.vue` sai para o `last`). "Escolher modo…" só com escolha de verdade (seletor e folha Mais).
- [x] **Sem branco (M16):** `ModeFrameSkeleton.vue` na escolha enquanto decide e no `AppShell` antes de o router resolver a ida para `/modos`.
- [x] **Boas-vindas (M17):** API `modes.seen` (regras, DTO com `@IsModesPatch` usando a mesma `parsePatch` do service, testes); front `seen` na cópia local e na conta (soma também no front: `fromServer` une o da conta com o deste navegador), `markSeen`; `ModeWelcome.vue` + `mode-welcome.ts` nos `main` de CommandShell, FocusShell e MobileShell; `launcher-state.ts` (o lançador aberto é compartilhado: popover no desktop, folha Mais em "Todas as ferramentas" no celular).
- [x] **Atalhos (M18):** `mode-hotkeys.ts` (puras) + `ModeHotkeys.ts` (ouvinte, no AppShell, só na moldura logada); `kbd` no seletor, no Ctrl K (`Command.kbd`) e `title`/`aria-keyshortcuts` no lançador.
- [x] **`activeCompany` velho (M19):** `features/auth/active-company.ts` no login (`LoginView`), no AppShell (token sem empresa, 403 da lista com nova tentativa, lista como palavra final) e no seletor de empresa.
- [x] **Sino (M20):** `InboxBell.vue`, `FINANCE_*` com a exceção dos `MARKETING_*` (publicado com a primeira leva).
- [x] **Cópia morta:** `core/components/NavigationDrawer.vue` e `AppBar.vue` removidos; `core/index.ts` só exporta os tipos. O logout de verdade é o `requestLogout` → `clearSession` (`service/api.ts`), que tira token e `activeCompany` e preserva as preferências de UI; nenhum dos dois arquivos mortos era chamado (o `localStorage.clear()` deles nunca rodava).
- [x] **Padrão de experiência (M21, spec 09):** `prefetch-intent.ts` (adaptador do pré-carregamento, chamado nos links do NavList, do rail e da coluna do Focus e do lançador), `undo-toast.ts` (`undoToast` e `unpinWithUndo`, usados pelo alfinete do NavList, do Focus e do lançador), `revertLocal` e `restorePins` no `useAppMode`, `:active` e as animações de abrir e fechar no seletor, no lançador, na folha Mais, nos cartões da escolha e na faixa de boas-vindas, Esc na escolha e foco depois do "Entendi".
- [x] Roteiros: `modos-e2e.cjs` (partes novas `blank`, `welcome`, `keys`, `stale`, `bell` e `x`; `ac2`, `ac9`, `ac10`, `ac11` e `src` revistos), `nav-catalog.test.mjs` (11 casos novos, com o `tab-mode.ts` num navegador de mentira em memória), `modes-seen.cjs` (marca as boas-vindas como vistas nos roteiros de regressão que medem a tela).

### Decisões de implementação (v1.1)
| # | O quê | Por quê |
|---|---|---|
| I15 | `seen` SOMA (união) no PATCH e na leitura do front, em vez do merge raso das outras chaves. | É um conjunto que só cresce: duas abas marcando modos diferentes não se apagam, e o "Entendi" com o servidor fora não volta a mostrar a faixa quando a leitura chega. |
| I16 | As boas-vindas são uma faixa na largura do conteúdo (borda embaixo), não uma caixa com margem. Botões na ponta direita; no celular, alvo de 44 px, sem a placa (o seletor já mostra) e sem citar atalho de teclado. | Cada tela tem a sua margem (Dashboard 28 px, ala 20 px): uma caixa ficaria torta em alguma. |
| I17 | "Fixar ferramentas no menu" também marca como visto. | A pessoa agiu sobre o aviso; a faixa continuar lá depois de abrir o lançador seria ruído. |
| I18 | Atalho não age com diálogo modal aberto (`[role=dialog][aria-modal=true]`, como o Ctrl K e a folha Mais) nem com Alt repetido (tecla presa). | A troca aconteceria escondida atrás do diálogo. |
| I19 | O token só decide o `activeCompany` quando NÃO tem empresa (ou no login, quando acabou de sair do banco). Com empresas no token, decide o 403 da lista e a lista. | Quem entrou numa empresa depois do login ainda não a tem no token: apagar pela falta dela no token derrubaria uma empresa válida. |
| I20 | Os roteiros de regressão que medem a tela (`celular`, `uteis`, `board-fit`, `record-done`) marcam as boas-vindas como vistas antes de abrir o app (`modes-seen.cjs`); o `roadmap-e2e.cjs` não foi tocado (está com outro agente). | A faixa empurra o conteúdo (o `board-fit` mede "a coluna vai até o pé da tela sem a página rolar"); quem prova a faixa é o `modos-e2e`. |

### Revisão de olho de usuário (prints em `scripts/harness/prints/modos/`)
- **Lançador:** saiu o título "Ferramentas" por cima dos grupos (na busca virava "Ferramentas / Ferramentas"); no lugar, uma linha com o alfinete explicando o que ele faz. O "✓ No menu" escrito em toda linha do Board (8 vezes) virou um visto discreto do tamanho do alfinete, com o texto para leitor de tela; a coluna da direita ficou alinhada. O alfinete apagado (`--text-4`) ficou visível (`--text-3`, `--text` no hover). Nome dos grupos um tom mais forte.
- **Seletor:** atalho de cada modo ao lado (`Alt+1`, mono, discreto); "Escolher modo…" só para quem tem escolha de verdade.
- **Escolha no celular:** com três cartões (Board, Marketing e Tudo), o terceiro fica centrado na linha de baixo, não encostado à esquerda com um buraco ao lado.
- **Folha Mais (celular):** "Todas as ferramentas" e "Escolher modo…" dividem a linha por igual quando cabem e ocupam a linha inteira no celular (antes cada um tinha a largura do texto e o segundo encostava na borda).
- **Esqueleto:** barras um tom acima do fundo (o `--surface-2` sumia sobre a moldura tingida do acento).
- **Boas-vindas:** texto encurtado (cabe em duas linhas em 1440), botões na ponta direita.

### Verificação (v1.1, harness `wf_acab`, API 3711 e front 5341)
- `modos-e2e.cjs`: **181/181 em 3 rodadas seguidas**, contra um build congelado da árvore (`vite build` com `VITE_API_URL` do harness, servido por `vite preview`). No Vite de desenvolvimento, a edição de arquivos por outros agentes ao mesmo tempo (`plugins/tokens.ts`, `realtime-service.ts`) recarregava a página no meio do roteiro (uma rodada caiu assim no `ac2`, outra no `ac11`; a sonda isolada do `ac11` deu 5 de 5). No desenvolvimento ficaram 2 rodadas verdes (181/181).
- `nav-catalog.test.mjs` 27/27 (11 novos). API: `jest src/user-preference` 31/31 (10 novos: `seen` nas regras, no service e no DTO pelo pipe global), `tsc --noEmit` limpo, `eslint src/user-preference` limpo. Front: `vue-tsc --build` limpo, `eslint` nos arquivos tocados limpo (o único erro da pasta das molduras é do `TimerWidget.vue`, commitado antes e não tocado aqui), `vite build` ok.
- Regressão (um roteiro por vez, com `modes-seen.cjs`, depois do padrão da spec 09): `celular-e2e` 112/112, `marketing-board-fit-e2e` 60/60, `marketing-record-done-e2e` 44/44. Fora deste agente: o `roadmap-e2e` (30/32, teste por plataforma pelas tags, commits do Luis) ficou com o agente TELAS-DO-DIA, e o `uteis-e2e` para no passo 4 ("Meu dia" no Dashboard, que o agente do Hoje está reescrevendo; a lista `.row-wrap` mudou). O `roadmap` já falhava na linha de base, antes destas mudanças; o `uteis` passava na linha de base e começou a parar no passo 4 quando a reescrita do Dashboard chegou à árvore (o passo não toca em modo). O banco `wf_acab` ganhou a coluna `Tag.testPlatforms` (migration `20261201120000`), que o `celular-e2e` passou a usar.

## Change Log
| Data | Versão | Quem | O quê |
|---|---|---|---|
| 2026-12-10 | 1.0 | orquestrador | Spec aprovada. |
| 2026-12-10 | 1.0 | agente Modos | Implementação completa (front e API), AC conferidos no `modos-e2e.cjs`, decisões I1 a I14, pedido do orquestrador sobre o freelancer da ala e o `/financeiro`. (Esta linha dizia 1.1; a implementação não mudou a spec, e a 1.1 é a do acabamento abaixo.) |
| 2026-12-10 | 1.1 | agente Modos-acabamento | Épico "Segunda leva", parte 7: M5 revisto e M15 (Tudo para quem tem empresa, escolha só com escolha de verdade, aba nova no último modo), M16 (sem branco no `/modos`), M17 (boas-vindas por modo, `modes.seen`), M18 (Alt+1/2/3/0), M19 (`activeCompany` velho), M20 (`FINANCE_*` no sino), M21 (padrão de experiência da spec 09). AC2 e AC11 ajustados, AC da v1.1, I6 substituída, I15 a I20, cópia morta do menu removida, revisão de olho de usuário. |
| 2026-12-10 | 1.1 | agente Seletor | 10/12: direção B na entrada e segmentado no topo, escolhida pelo dono no protótipo. Cartões com até 3 linhas do que espera em cada modo (lista compacta no celular, 390 x 664 sem rolar), "Sempre entrar em" como interruptor (`role="switch"`), segmentado com 1 clique por modo e o menu (nova aba, atalhos, "Escolher modo…") no chevron; o "Nevo Marketing" do M9 vira o segmento aceso. Roteiro: partes `seg` e `fit` no `modos-e2e.cjs`. |
