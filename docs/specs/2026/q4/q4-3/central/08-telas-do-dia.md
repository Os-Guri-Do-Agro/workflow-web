# Spec: Telas do dia (auditoria de uso e correções)

**Status:** Aprovado
**Autor:** Claude (Opus 5.5), agente TELAS-DO-DIA
**Criado em:** 2026-12-10
**Versão:** 1.2
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` (moldura, modos e home são de outros agentes e ficam fora daqui)

---

## Visão Geral

O dono pediu para "evoluir de fato as coisas, hoje estão ruins". Esta spec é o resultado de usar as telas de todo dia como o time usa (Board, Tarefas do mês e o painel da tarefa, Relatório do trimestre, Roadmap, Meu tempo, Notas, Drive), no computador (1440 e 1280) e no celular (375), claro e escuro, com dados realistas, e de corrigir o que atrapalha: bug, perda de dado, erro de console, quebra no celular, acessibilidade e passo a mais. Não é redesenho: board, card, capa, fonte e layout geral ficam como estão. O que pede mudança grande de visual está em **Propostas** (descrito, não implementado).

## Motivação

Sete pessoas abrem essas telas todo dia. Os problemas achados não são cosméticos: o relatório do trimestre apagava título e tabela ao salvar, a nota recarregava por cima do que a pessoa digitava depois de fixar, o upload do Drive caía na pasta errada, o saldo do banco de horas não mexia ao parar o timer, a Agenda do mês aparecia vazia com 30 tarefas com prazo, e no celular o status da tarefa ficava a 1.100 px do topo do painel.

---

## Como a auditoria foi feita

- **Banco `wf_dia`** (`marketing-db.sh` + `seed-roadmap.mjs`) enriquecido pela API real (`scratchpad/dia/enrich.mjs`, reproduzido em parte pelo roteiro): 28 tarefas a mais na PetJourney no mês atual (todas as colunas, títulos com área `App › ...`, títulos longos, prazos vencidos, de hoje, próximos e sem prazo, prioridades de 0 a 4, 0 a 3 responsáveis, tags), 8 capas (retrato, paisagem e quadrada, PNG e JPG), PDF e CSV anexos, 6 subtarefas, 5 comentários com menção, Drive com 3 pastas, subpasta e 15 arquivos (imagem, PDF, `.md`, CSV, texto), 5 notas a mais e tempo de hoje.
- **Varredura** (`audit.cjs`) em 17 rotas x 3 larguras x 2 temas, contra o **build de produção** servido por `vite preview` (o Vite de desenvolvimento recarrega a página a cada edição dos outros agentes e falsificava o tempo): tempo até a API ficar quieta e sem esqueleto, chamadas de API (e repetidas, por empresa), erros de console e de rede, rolagem lateral, alvos de toque menores que 44 px (pelo `elementFromPoint`, então o `::after` de 44 px conta), botões sem nome e axe-core (WCAG A e AA).
- **Fluxos** (`flows.cjs`): criar inline, abrir o painel, trocar status, prazo, subtarefa, comentário, anexo, buscar pela chave, mover pelo menu, iniciar e parar o timer, nota nova, upload e visualizador do Drive, salvar o relatório com título.
- **Revisão de código** de Meu tempo, Drive, Notas, Roadmap e Relatório por três revisores só de leitura; cada achado usado aqui foi conferido no código ou na tela antes de entrar.

**Medidas (build de produção, API local):** toda tela fica pronta entre 200 e 900 ms em 1440 (a Equipe do Meu tempo, a mais pesada, 0,8 a 1,1 s, porque faz 5 chamadas por empresa no escopo Grupo). Nenhum erro de console na carga das 17 rotas. O que pesa em toda tela é o chunk de entrada de 1,24 MB (404 KB gzip), que é da moldura (Proposta P7). Payloads: board do mês 43 KB, `/dashboard/workspace` 42 KB (168 ms), roadmap 18 KB.

Prints de antes: `scripts/harness/prints/telas-do-dia/antes/` (o nome diz a largura, o tema e a tela). Prints de depois: `scripts/harness/prints/telas-do-dia/depois/`.

---

## Diagnóstico por tela

Severidade: **alta** (perde dado, mostra coisa errada, trava o fluxo), **média** (atrito diário, celular quebrado, erro escondido), **baixa** (texto, contraste, consistência).

### Relatório do trimestre (`/relatorio/:id`)

| # | Sev. | Achado | Evidência |
|---|---|---|---|
| R1 | alta | **Salvar apaga formatação e texto.** O editor oferece títulos, tabela, imagem, alinhamento, destaque, sub/sobrescrito e bloco de código, mas a API limpa o HTML com a lista da descrição de tarefa (`quarter.service.ts` → `sanitizeRichText`). Título vira texto solto fora de parágrafo, tabela vira parágrafos, imagem some. No fluxo, "Resumo do trimestre" em Título 2 sumiu do banco. A tela ignorava a resposta e só mostrava o estrago no F5. | `prints/.../antes/d1440-relatorio-depois.png`; teste direto do sanitizador |
| R2 | média | Nada protege texto não salvo: sair pelo menu perde tudo, sem aviso, sem Ctrl+S. | `ReportView.vue` sem `onBeforeRouteLeave` |
| R3 | média | No celular o cabeçalho estoura: título em 4 linhas e "Melhorar com IA" cortado fora da tela. | `antes/m375-light-relatorio.png` |
| R4 | baixa | O texto de reserva "Relatório do trimestre Q4" entra como conteúdo de verdade e esconde o placeholder. Trocar de trimestre deixava o texto do anterior na tela, e salvar durante a carga gravava no novo. | `ReportView.vue` |
| R5 | baixa | Botões preto e azul fora da paleta, ícones `mdi-*`, cor de link em hex no editor. | `antes/d1440-light-relatorio.png` |

### Tarefas do mês (`/tasks/:mes`) e painel da tarefa

| # | Sev. | Achado | Evidência |
|---|---|---|---|
| T1 | alta | **A Agenda aparece vazia** com 30 tarefas com prazo no mês: ela só desenha ocorrências de rotina. Quem abre "Agenda" espera ver o mês por dia. | `antes/d1440-light-tasks-agenda.png` |
| T2 | alta (celular) | **No celular o painel põe status, prazo e responsáveis depois de descrição, specs e comentários**: o botão de status fica a 1.131 px do topo numa tela de 812. Trocar o status de uma tarefa no telefone pede rolar o painel inteiro. | `antes/m375-painel-topo.png`, `antes/m375-dark-board-panel.png` |
| T3 | média | Escolher um arquivo que não é `.md` em "Subir .md" (ou arrastar para a área de documentos) dá **500** na API e o console mostra o erro cru. | fluxo `painel-anexo`: `500 POST /activity/:id/doc` |
| T4 | média (celular) | Alvos pequenos: "…" do card com 20x20, abas Board/Lista/Agenda/Histórico com 34 px, rostos do filtro com 28 px, setas do mês com 30 px. | `audit-base`, `m375` |
| T5 | baixa | axe: editor da descrição sem nome acessível, campo de tags sem rótulo. | axe `aria-input-field-name`, `label` |

### Board (`/board`)

| # | Sev. | Achado | Evidência |
|---|---|---|---|
| B1 | alta | **Sem capa nos cards** (o time pediu a capa de volta e o board do mês já tem): o `/dashboard/workspace` não manda imagem e o `toCard` não repassa. | `antes/d1440-light-board.png` x `antes/d1440-light-tasks-board.png` |
| B2 | média | **A busca não acha pela chave** (`PJ-XXXXXX`) que aparece no próprio card; o board do mês acha. | fluxo `board-busca-chave`: 0 cards |
| B3 | baixa | "69 atividades · 4 empresa(s)". | print |

### Meu tempo (`/time`)

| # | Sev. | Achado | Evidência |
|---|---|---|---|
| M1 | alta | **O saldo acumulado não mexe ao parar o timer** (nem ao editar, excluir ou lançar): `invalidateAll` não inclui `['time','statement']`, embora o comentário do `useBalance` diga que sim. O número grande do Banco de horas fica velho até a janela perder e voltar o foco. | `useTimeTracking.ts` |
| M2 | alta | **Fechamento: a linha de hoje mostra "-6h" em vermelho às 10h**, enquanto o total, o CSV e o extrato usam o cobrado (0). A soma das linhas não fecha com o total. | `BalanceReport.vue` (`workedSec - targetSec` x `chargedSec`) |
| M3 | média | Erro no extrato aparece como "Seu extrato começa no primeiro apontamento" e o card do saldo fica vazio sem aviso. | `BalanceStatement.vue`, `BalanceCard.vue` |
| M4 | média | Se a constância de 26 semanas falha, o ranking inteiro da Equipe some (`isError` inclui a query mais pesada). | `useTeamTime.ts` |
| M5 | média (celular) | Setas do período com 26 px, ações da entrada (Continuar, Editar, Excluir) com 34 px, abas com 34 px. | `audit-base m375 time` |
| M6 | média | Aba aberta de um dia para o outro: "Hoje" continua mostrando ontem (o `computed` não depende de relógio). | `TimeTrackingView.vue`, `useTimePeriod.ts` |
| M7 | baixa | Equipe e Fechamento buscam entradas e resumos do Meu tempo que não aparecem; reconexão do socket busca `company-live` duas vezes. | rede da aba Equipe |
| M8 | baixa | "Ter., 08 De Dez." (o `text-transform: capitalize` põe maiúscula em toda palavra); data vazia ao editar entrada vira "Invalid time value" em inglês; "Faturável" com contraste 2,3:1; `var(--danger, #dc2626)` com token que não existe; barra do saldo sem nome; aviso de 403 ainda fala em "deploy da API pendente". | prints, axe |

### Notas (`/notes`, `/notes/:id`)

| # | Sev. | Achado | Evidência |
|---|---|---|---|
| N1 | alta | **Fixar ou compartilhar dentro do editor faz a próxima gravação dar 409**, e o tratamento do 409 recarrega a versão do servidor **por cima do que a pessoa digitou** (o `baseUpdatedAt` não acompanha o `updatedAt` que o fixar muda). | `NoteEditorView.vue` |
| N2 | alta | No 409 (mesma nota aberta em dois aparelhos) o texto local é descartado e o indicador diz "Salvo". | `NoteEditorView.vue`, `useNoteAutosave.ts` |
| N3 | média | "Nova nota" com outra nota aberta (Ctrl+K) reaproveita a tela: o título e o texto da anterior continuam lá. | `RouterView` sem `key`, sem `onBeforeRouteUpdate` |
| N4 | média | "Fixar" aparece para quem não é dono e sempre falha. | `NoteCard.vue`, `NoteHeader.vue` |
| N5 | média (celular) | Pastas sem renomear/excluir no toque (ações só no hover). | `NoteFolderTree.vue` |

### Drive (`/drive`)

| # | Sev. | Achado | Evidência |
|---|---|---|---|
| D1 | alta | **Upload cai na pasta errada**: o destino é lido quando cada arquivo começa a subir (3 por vez); soltar 10 arquivos e trocar de pasta manda o resto para a pasta nova. | `DriveView.vue` (uploader) |
| D2 | alta | **Erro ao listar aparece como "pasta vazia"** ("Comece seu Drive"): falha de rede parece perda de arquivo. | `DriveView.vue` sem ramo de erro |
| D3 | alta | Excluir ou mover o último arquivo da última página deixa a pessoa numa página vazia sem paginador. | `DriveView.vue` (`page` fora do total) |
| D4 | média (celular) | O cartão "Espaço da empresa" estoura a largura em 375 px (rolagem lateral do conteúdo). | `antes/m375-light-drive-pet.png`, `overflowMain` |
| D5 | média | Miniaturas de imagem quebram depois de 1 h com a aba aberta (URL assinada de 1 h guardada por id) e o `<img>` não tem fallback. | `useFileCover.ts`, `FileCover.vue` |
| D6 | média | Link público: quem recebe baixa `<uuid>.ext` em vez do nome; link expirado aparece como ativo; revogar é um clique, sem confirmar. | `drive-share.service.ts`, `ShareFileDialog.vue` |
| D7 | média | Fila de upload sem altura máxima (30 arquivos passam do topo) e atrás da tab bar no celular; o arquivo concluído some da fila antes de aparecer na grade. | `UploadDropzone.vue` |

### Roadmap (`/roadmap`)

| # | Sev. | Achado | Evidência |
|---|---|---|---|
| RM1 | alta | **O resumo da visão Ano mistura a história inteira da empresa**: "N com prazo · M concluídas · K atrasadas" não muda ao trocar de ano e contradiz as colunas. | `RoadmapYearView.vue` |
| RM2 | média | Com o foco no filtro de pessoa ou de status, digitar "N" abre o diálogo de adicionar e "T" volta para hoje (o select da reka procura opção por letra sem `preventDefault`). | `RoadmapView.vue` |
| RM3 | média | O X da imagem do mês e o do foco apagam na hora, sem confirmação; o do foco é invisível no toque. | `RoadmapMonthView.vue` |
| RM4 | média | A partir de 18/12, "Próximos 14 dias" não mostra janeiro (só o ano aberto é carregado). | `RoadmapMonthView.vue`, `useRoadmap.ts` |

### Todas as telas

- **Assistente flutuante** cobre o último card da coluna e o fim do rail da direita (moldura; Proposta P1).
- **Contraste do botão primário**: branco sobre o `--accent` padrão dá 3,74:1 em texto de 13 px (token global; Proposta P2).
- **axe**: `nested-interactive` no card (botões dentro do `article role=button`) e na nota: é o padrão do card desde o redesenho do board; fica como está (o card tem nome e o teclado funciona).

---

## Decisões

Duas mudanças de rumo no meio da rodada, ambas do orquestrador: (1) **comentários** passaram ao agente COMENTARIOS depois da primeira entrega (o que foi feito aqui está registrado em "Implementação" e ele construiu em cima); (2) a spec [09-experiencia.md](./09-experiencia.md) (X1 a X10) virou regra: o que é reversível ganha Desfazer em vez de confirmação, e confirmação fica só para o que não tem volta. Por isso as confirmações planejadas para o roadmap (excluir foco) e para o link do Drive ficaram para quando a infraestrutura de Desfazer do EXPERIENCIA-BASE existir (ver "Ficou para depois").

| # | Decisão | Situação |
|---|---|---|
| D1 | **Relatório com lista própria** (`workflow-api/src/quarter/report-sanitize.ts`, `REPORT_SANITIZE_OPTIONS`): o que o editor do relatório gera (h1 a h4, tabela com `colgroup`, `pre` com `language-*`, `mark` com cor, `sup`/`sub`, `img` só `http(s)`, `text-align`, `color` e `background-color` por `allowedStyles`), sem `script`, `on*`, `style` livre, `iframe` nem `javascript:`/`data:`. A tela mostra "Alterações não salvas" / "Salvando…" / "Salvo às HH:MM", aceita Ctrl+S, desliga o Salvar sem mudança, pergunta antes de sair (rota e `beforeunload`; é perda de dado, então confirmação vale mesmo com a X3), abre vazio com placeholder e limpa o editor ao trocar de trimestre. Topo em tokens, `lucide`, sem `v-btn`/`mdi`; no celular quebra em duas linhas. | Feito |
| D2 | **Agenda do mês mostra os prazos** (`RecurringAgenda`, prop `deadlines`, evento `open-task`): toda tarefa de verdade com prazo no mês, no dia pela mesma leitura do card (dia UTC do ISO), com ícone do status, vencida em vermelho (`--due-late`), concluída riscada; clicar abre o painel e fechar volta para a Agenda. No celular (640 px) a grade vira lista por dia com linhas de 44 px. O "hoje" da grade passou a usar o `currentDay` reativo e o `--accent-ink`. | Feito |
| D3 | **Painel da tarefa no celular (até 760 px):** título, status, propriedades, descrição, subtarefas, documentos herdados, specs, arquivos, comentários, cards da ala e histórico, por `display: contents` + `order` (classes `block--*`). O desktop não muda. | Feito |
| D4 | **Capa no `/board`:** `/dashboard/workspace` manda `coverUrl` (primeira imagem anexada, no MESMO `findMany`, `take: 1`) e o `TaskCard` aceita `coverUrl` pronto. | Feito |
| D5 | **Busca do `/board` acha pela chave** (`PJ-XXXXXX`, sem caixa); aviso de mover diz para onde ("Movida para Em teste"); "N atividades · N empresas" no plural certo. | Feito |
| D6 | **"Subir .md" recusa o que não é markdown na tela** (frase dizendo para usar Arquivos) **e na API** (conteúdo com caractere nulo vira 400 em PT-BR em criar e editar documento, em vez de 500). | Feito |
| D7 | **Banco de horas:** `['time','statement']` no `invalidateAll`; linha de hoje do Fechamento pelo `chargedSec`; erro do saldo, do Fechamento e do extrato com "Tentar de novo"; constância que falha só esconde o mapa; "Hoje" e "mês corrente" acompanham a virada do dia (`useToday`); início e fim validados antes de gravar (adeus "Invalid time value"). | Feito |
| D8 | **Notas:** fixar adota o `updatedAt` devolvido; no 409, se o texto do servidor é o que vimos (só metadado mudou) a gravação é refeita sozinha, senão o texto daqui fica, o estado vai para erro e a faixa pergunta "Manter a minha" / "Usar a do servidor"; trocar de nota pela rota grava antes e começa limpo; "Fixar" só para o dono (cabeçalho e card); ações da pasta visíveis no toque. | Feito |
| D9 | **Drive:** destino do upload preso no item da fila (`target`) quando o arquivo entra; cada arquivo aparece na grade ao terminar (aviso por janela de 700 ms); erro ao listar com "Tentar de novo"; página volta para a última que existe; zero rolagem lateral no celular (a área principal esticava até a faixa de Recentes); "N resultados" no plural certo. | Feito |
| D10 | **Roadmap:** resumo do Ano calculado das entregas do ano à vista ("N com prazo em 2026"); atalhos ignoram combobox, listbox e opção. | Feito |
| D11 | **Celular, alvo de 44 px sem mudar o desenho:** "…" do card (`::after` em `pointer: coarse`), setas e pílulas do período, ações da entrada e abas do Meu tempo, ações da pasta nas Notas. | Feito |
| D12 | **Texto e acessibilidade:** data do grupo no Meu tempo com maiúscula só na primeira letra; "Faturável" com o verde legível como texto (`--streak-done`); `--danger` (inexistente) vira `--err`; nome acessível nos editores da descrição, do relatório e da nota, no campo de tags e na barra do saldo; aviso de 403 da Equipe sem "deploy pendente"; link do editor do relatório em `--accent-ink` (era hex). | Feito |
| D13 | **Comentários** (antes de passarem ao COMENTARIOS): menção pelo "@" no próprio texto com as pessoas da empresa DA TAREFA (no `/board`, era a empresa ativa), Ctrl+Enter, editar e excluir só o próprio, reações só as usadas, aviso de menção dizendo quem e onde, responsáveis avisados de comentário novo. | Entregue ao COMENTARIOS |
| D14 | **Pendências fechadas (TAREFAS-INSTANTANEAS):** Roadmap: "Próximos 14 dias" busca também o ano seguinte quando a janela entra em janeiro (de 19/12 em diante: hoje + 13 = 01/01; o registro antigo dizia 18/12, mas 18/12 + 13 = 31/12), por `roadmap-lookahead.ts` e `agendaMonths`, sem mexer na visão Ano; resposta de ano ou empresa que já saiu da tela é descartada. Excluir foco tira da tela na hora com "Desfazer" de 6 s (modo adiado: a API não tem restaurar; o `DELETE` sai quando o toast fecha ou a aba fecha) e o X fica à vista no toque com 44 px; remover a foto do mês pede confirmação (apaga o arquivo, sem volta, regra X3). Meu tempo: entradas, resumo, ritmo e constância só buscam com a aba Pessoal aberta (`enabled`); a Equipe não refaz o `company-live` no `reconnect` (o `startRealtimeQuerySync` já refaz o que está ativo); colega parar o timer refaz os relatórios ativos da equipe. Notas: rascunho local por nota (`note-draft.ts`), recuperado ao abrir com o aviso "Recuperamos o texto que não tinha sido salvo." e "Descartar", ou pela faixa de conflito quando o texto mudou em outro lugar; cobre sair sem rede e a nota de mais de 64 KB ao fechar a aba. | Feito |
| D15 | **Tarefas instantâneas (spec 09 no Board e nas Tarefas do mês):** (1) **X2:** o painel da tarefa (status, prazo, responsável, prioridade, tag, mês, título) grava pelo `optimisticHandlers` de `@/composables/ux` (rollback por inversa só nas chaves tocadas, escrita registrada como pendente em `['activity', id]`, toast com "Tentar de novo" que refaz o campo); mover no board do mês e no `/board` continua otimista no estado da tela (a cópia `tasks` do board do mês, regra 5 do `src/CLAUDE.md`, e a store do workspace no `/board`) e, no erro, volta e mostra a mesma frase do padrão com "Tentar de novo". O board do mês NÃO passou a escrever no cache `['boards', mês]` por `setQueryData`: a cópia local com `patchOrigin` e o `refreshTasks` é a fonte da tela e trocar por cache apagaria otimismo em voo no `syncFromQuery` (decisão registrada; reavaliar quando o board for reescrito). (2) **X3:** excluir tarefa (menu "…" do card e do painel) é na hora com "Desfazer" de 6 s, em modo adiado: o card sai, o painel fecha, o `DELETE` só sai quando o toast fecha (ou a aba fecha) e Desfazer devolve o card ao mesmo lugar sem tocar no servidor; um refetch no meio não traz o card de volta (`pendingDeletes`). Tarefa não tem lixeira nem arquivar na API (e o schema não muda nesta rodada), então "lixeira" aqui é essa janela; a exclusão em massa da Lista continua com confirmação. (3) **X7:** a folha "Mover para" do celular é o `BottomSheet` comum (puxador, arrastar para fechar, curva de folha, foco preso e devolvido ao card segurado); classes `.ms__opt`, `data-move-to` e os ids `move-sheet-*` ficaram. (4) **X4:** `companyBoardsQuery(mês)` exportada de `useCompanyBoards.ts` e usada pelo pré-carregamento de `/tasks/:mês`; `/board` pré-carrega `['dashboard','workspace']` e a store do workspace grava cada resposta nessa chave e começa por ela (`hydrateFromCache`); `/tasks/:mês/:id` pré-carrega `['activity', id]`, e a página cheia começa pelo cache dessa chave (esqueleto só sem dado, não a cada volta). (5) **Comentários novos no card:** `useCommentUnread` uma vez por board (no `/board`, uma por empresa, por `CompanyUnreadSource`), entregue ao `TaskCard` por injeção (`CARD_UNREAD_KEY`); na linha de baixo, à esquerda dos avatares, `MessageSquare` 12 px e o número em `--accent-ink` peso 700, "@" antes com menção, rótulo "2 comentários novos" ou "Mencionaram você num comentário novo"; sem novos, nada. | Feito |
| D14 | **Drive, o que ficou para depois** (rodada do agente DRIVE-FINANCEIRO-AGENDA, mesmo dia): (a) **miniatura não quebra depois de 1 h**: a capa de imagem saiu do cache por id (era ele que guardava a URL assinada vencida mesmo com a listagem trazendo outra); a URL da listagem fica presa por 50 min (nova busca da lista não troca o `src` nem baixa a imagem de novo) e, se o `<img>` ou a derivação de PDF, vídeo ou texto falha, pede UMA URL nova ao `GET /drive/files/:id/url` (pedidos do mesmo arquivo viram um), com o `<img>` escondido sobre o fundo da família até a nova carregar (sem ícone quebrado nem glifo piscando); se a URL renovada também falha, cai no ícone do tipo, sem laço. (b) **Link público baixa com o nome do arquivo**: o redirect assina com `download=<nome>` (`signedDownloadUrl`, o mesmo do financeiro e do marketing; o Storage devolve `Content-Disposition: attachment; filename*=UTF-8''...`), nome limpo por `publicDownloadName` (sem caractere de controle nem barra, "arquivo" quando vazio). (c) **Prazo à vista**: "Expira em 17/12 às 14:30" no compartilhamento e na página pública; link vencido sai dos ativos e aparece à parte como "Expirado" ("Expirou em ..."), sem copiar. (d) **Revogar com Desfazer** (X3, modo adiado): some da lista na hora e só vai ao servidor quando o toast fecha sem Desfazer (DELETE com `keepalive`, que sobrevive a fechar a aba); falha devolve o link à lista com aviso. Nos 6 s nada mudou no servidor, por isso a revogação passa a ser reversível e sai da lista de "confirmação" da X3. (e) **Fila de upload** com cabeçalho fixo e itens com rolagem própria (até 320 px ou 40% da altura; no celular 240 px ou 35%, de borda a borda), acima da tab bar (`--shell-bottom-inset`). | Feito |

## Implementação (como ficou)

- **API:** `quarter/report-sanitize.ts` (novo) e `quarter.service.ts` (usa a lista nova); `dashboard/dashboard.service.ts` (`coverUrl`) e o spec `dashboard-reviewed.spec.ts` (capa); `activity-doc/activity-doc.service.ts` (`assertTextContent`); `comment/comment.service.ts` e `comment/comment-notify.spec.ts` (D13).
- **Front:** `features/reports/ReportView.vue`, `components/reports/TiptapEditor.vue`; `features/board/BoardView.vue`, `components/tasks/TaskCard.vue`, `stores/workspaceStores.ts`; `features/tasks/TasksView.vue`, `recurring/components/RecurringAgenda.vue`, `components/TaskDetailPanel.vue`, `components/TaskDocs.vue`, `composables/useTaskDescriptionEditor.ts`; `composables/useTimeTracking.ts`, `features/time/**` (TimeTrackingView, BalanceCard, BalanceReport, BalanceStatement, TeamView, PeriodPicker, useTimePeriod, useTeamTime); `features/notes/**` (NoteEditorView, NoteHeader, NoteCard, NoteFolderTree, useNoteEditor); `features/drive/**` (DriveView, UploadDropzone, types); `features/roadmap/RoadmapView.vue`, `components/RoadmapYearView.vue`; `components/ui/TagInput.vue` (só o `aria-label`, avisado ao orquestrador); comentários em `components/collaboration/` e `composables/useComments.ts` (D13).
- **Pendências (D14):** `features/roadmap/roadmap-lookahead.ts` (novo), `composables/useRoadmap.ts`, `components/RoadmapMonthView.vue`; `features/time/TimeTrackingView.vue` (`export const prefetch`), `composables/useTimePeriod.ts` (`periodRange`, `readStoredKind`), `composables/useTeamTime.ts`, `composables/useTimeTracking.ts` (`enabled` em `useTimeEntries` e `useTimeSummary`); `features/notes/note-draft.ts` (novo), `NoteEditorView.vue`. Teste puro: `scripts/harness/dia-pendencias.test.mjs` (11 casos).
- **Tarefas instantâneas (D15):** `features/tasks/useActivityDetail.ts` (`optimisticHandlers`), `features/tasks/TasksView.vue` (excluir com Desfazer, `pendingDeletes`, erro de mover com "Tentar de novo", não lidos), `features/board/BoardView.vue` (erro de mover com "Tentar de novo", não lidos por empresa, `hydrateFromCache`), `features/tasks/TaskDetailsView.vue` (começa pelo cache), `components/tasks/TaskMoveSheet.vue` (sobre o `BottomSheet`), `components/tasks/TaskCard.vue` (indicador), `components/tasks/card-unread.ts` e `card-unread-label.ts` (novos), `composables/useCompanyBoards.ts` (`companyBoardsQuery`), `stores/workspaceStores.ts` (`WORKSPACE_QUERY_KEY`, `hydrateFromCache`), `composables/ux/route-prefetchers.ts` (registro de `board` e `task-details`, `tasks` pela fábrica). Teste puro: `scripts/harness/tarefas-instantaneas.test.mjs` (4 casos).
- **Harness:** `telas-do-dia-e2e.cjs` (novo), `report-sanitize.test.mjs` (novo, sanitizador real contra o build), `comment-mentions.test.mjs` (novo), `roadmap-e2e.cjs` (ajustado à regra do b910123: o checklist vem das tags; a tarefa ganha uma tag temporária com as três plataformas, e sem ela fica sem faixa).
- **D14 (Drive, segunda rodada):** API `drive/drive-share.service.ts` (`publicDownloadName` e o redirect com `signedDownloadUrl`) e `drive-share.service.spec.ts` (nome acentuado no `download=`, limpeza do nome). Front `features/drive/link-time.ts` (novo, puro: validade da URL renovada e rótulo do prazo), `composables/usePreviewUrl.ts` (novo: URL presa, renovação e desistência), `composables/useFileCover.ts` (imagem fora do cache, `renew` na falha), `components/FileCover.vue` (`@error`/`@load`, estado `renewing`), `share-revoke.ts` (novo: revogação adiada com `keepalive` e os links escondidos enquanto o toast está aberto), `components/ShareFileDialog.vue`, `PublicFileView.vue`, `components/UploadDropzone.vue`. Teste puro novo `scripts/harness/drive-link-time.test.mjs`.

## Ficou para depois (achado confirmado, não corrigido nesta rodada)

| Achado | Por quê |
|---|---|
| Drive: painel de detalhes entre 901 e 1100 px. (Miniatura, nome no download público, prazo do link, revogar e fila viraram D14.) | Prioridade do uso medido (Drive: 2 arquivos em 30 dias). |
| Meu tempo: o `staleTime` de 5 s do `company-live` refaz a chamada a cada volta à aba Equipe. | Custo baixo; resolvido o resto da linha em D14. |
| Notas: nota NOVA (ainda sem id) não tem rascunho local: sair sem rede antes da primeira gravação perde o texto. | O rascunho é por id da nota (D14); a nota nova pede chave provisória. |
| Tarefas: o board do mês grava a mudança na cópia local (`tasks`), não no cache `['boards', mês]` por `setQueryData`; a exclusão adiada manda o `DELETE` pelo axios no `pagehide` (melhor esforço, sem `keepalive`); tarefa não tem lixeira nem arquivar na API; a exclusão em massa da Lista segue com confirmação; a Lista não mostra os comentários novos. | D15: trocar a fonte do board do mês é reescrita (regra 5); lixeira e arquivar pedem migration (schema fora desta rodada). |

---

## Propostas (não implementadas)

| # | Proposta | Por que não agora |
|---|---|---|
| P1 | O botão flutuante do assistente cobre o último card do board e o fim do rail da direita em toda tela larga. Sugestão: no board e nas telas com rail, recolher para uma aba fina na borda ou subir para a topbar ao lado do "?". | É da moldura (outro agente). |
| P2 | Botão primário com branco sobre o `--accent` padrão dá 3,74:1 (abaixo de 4,5:1 para 13 px). Sugestão: `--accent-fg` passar a texto peso 600 em 14 px (vale como texto grande no AA de 3:1) ou um `--accent-strong` mais escuro só para o fundo do botão. | Token global do design system; mexe em todas as telas e no acento escolhido por cada um. |
| P3 | (Virou D13 e passou ao COMENTARIOS.) | |
| P4 | A página cheia da tarefa (`TaskDetailsView`) diverge do painel: status sem troca, prazo sem cor, "Sem descrição" sem editar no lugar. Sugestão: "Abrir página completa" abrir o painel em tela cheia (`?task=&cheia=1`) e aposentar a página antiga. | Mudança de fluxo e de 2.500 linhas; pede validação do time. |
| P5 | O relatório do trimestre não tem ano (`Quarter` é único por empresa e rótulo): em janeiro o Q1 abre o texto de 2026. | Schema (orquestrador). |
| P6 | No Drive as pastas só aparecem na árvore da esquerda, não na área principal; no celular a árvore vem antes dos arquivos. Sugestão: pastas como primeira linha da grade e a árvore recolhida no celular. | Mudança de layout da tela. |
| P7 | O chunk de entrada tem 1,24 MB (404 KB gzip) e pesa em toda tela. | Moldura e build (EXPERIENCIA-BASE, X10). |
| P8 | Notas: excluir é definitivo (sem lixeira) e a busca da API procura no HTML cru ("strong" casa com quase tudo). | Pede migration (lixeira) e índice de texto. |
| P9 | No tema escuro o `--text-3` (48%) dá 3,6 a 3,8:1 sobre o fundo: rótulos de seção do menu, totais do Meu tempo, data dos cards de nota, cabeçalho da grade da Agenda, horário do Histórico. Sugestão: subir o `--text-3` do escuro para ~56% (passa 4,5:1) e conferir o `--text-4`. | Token global: muda o cinza de todas as telas dos outros agentes também. |
| P10 | No celular o "Meu tempo" e o "Drive" abrem com 300 a 400 px de cabeçalho antes do conteúdo (título, abas, barra do timer; busca, ordenação, árvore de pastas). Sugestão: no celular, a árvore de pastas do Drive vira um seletor recolhido e o título do Meu tempo sai (a tab bar já diz onde a pessoa está). | Mudança de layout. |
| P11 | Card do board com o número de comentários (como já tem anexos e documentos): ajuda a ver onde há conversa. | Pede a contagem no payload do board (consulta agrupada) e é do COMENTARIOS. |

---

## Acceptance Criteria

### Comportamentais
- [x] **Given** o relatório do Q4 **When** a pessoa escreve um Título 2, uma tabela e um parágrafo centralizado e salva **Then** o banco guarda `<h2>`, `<table>` e `text-align:center`, e depois do F5 a tela mostra igual. *(telas-do-dia `relatorio`)*
- [x] **Given** texto não salvo no relatório **When** a pessoa clica em outra tela **Then** aparece "Sair sem salvar?" e "Continuar editando" mantém o texto; Ctrl+S salva. *(`relatorio`)*
- [x] **Given** HTML com `<script>`, `onclick`, `javascript:`, `data:` e estilo livre no relatório **Then** a API grava sem eles. *(`report-sanitize.test.mjs`, com o `sanitize-html` de verdade)*
- [x] **Given** o mês com tarefas com prazo **When** abre a Agenda **Then** cada tarefa aparece no dia do prazo (todas as do mês), e clicar abre o painel; no celular, lista por dia sem rolagem lateral. *(`agenda`)*
- [x] **Given** 375 px **When** abre o painel de uma tarefa **Then** o status fica na primeira tela (topo abaixo de 400 px), o prazo vem antes da descrição, a troca grava, claro e escuro; em 1440 continua em duas colunas. *(`painel`)*
- [x] **Given** uma tarefa com imagem anexada **When** abre o `/board` **Then** o card tem a capa e ela carrega; a mesma capa no board do mês. *(`board`; jest `dashboard-reviewed.spec.ts`)*
- [x] **Given** o `/board` **When** busca `pj-xxxxxx` **Then** o card aparece. *(`board`)*
- [x] **Given** uma imagem em "Subir .md" **Then** a tela explica e não envia; pela API, 400 em PT-BR e nada gravado. *(`board`)*
- [x] **Given** o Meu tempo aberto **When** para o timer **Then** o extrato (saldo acumulado) é buscado de novo sem recarregar. *(`tempo`)*
- [x] **Given** o Fechamento do mês **Then** a linha de hoje não aparece devendo antes de o dia fechar. *(`tempo`)*
- [x] **Given** a nota aberta **When** fixa e continua digitando **Then** o texto é gravado e nada recarrega por cima. *(`notas`)*
- [x] **Given** a nota alterada em outro aparelho **When** grava aqui **Then** o texto daqui fica na tela, o estado não diz "Salvo" e "Manter a minha" grava. *(`notas`)*
- [x] **Given** uma nota aberta **When** vai para "Nova nota" **Then** título e corpo começam vazios e a anterior não é sobrescrita; quem não é dono não vê "Fixar". *(`notas`)*
- [x] **Given** 5 arquivos na fila do Drive **When** troca de pasta no meio **Then** todos caem na pasta onde foram soltos. *(`drive`)*
- [x] **Given** a listagem do Drive falhando **Then** aparece o erro com "Tentar de novo", não "pasta vazia", e o botão volta a listar. *(`drive`)*
- [x] **Given** 375 px no Drive e no Relatório **Then** zero rolagem lateral, claro e escuro. *(`drive`, `relatorio`)*
- [x] **Given** a visão Ano **Then** o resumo conta as tarefas com prazo naquele ano e muda com o ano. *(`roadmap`)*
- [x] **Given** o foco no filtro de pessoa do roadmap **When** digita "N" **Then** o diálogo não abre; fora do filtro abre. *(`roadmap`)*
- [ ] **Given** a API atrasada 2 s **When** a pessoa muda status, prazo, responsável, prioridade ou tag no painel, ou move o card no board do mês e no `/board` **Then** a tela muda antes da resposta; com a API recusando, volta e o toast explica com "Tentar de novo". *(e2e pendente, D15)*
- [ ] **Given** uma tarefa **When** "Excluir" no "…" **Then** o card some na hora com "Tarefa excluída" e "Desfazer"; Desfazer devolve ao mesmo lugar e o banco não mudou; sem Desfazer, depois de 6 s a linha sai do banco. *(e2e pendente, D15)*
- [ ] **Given** um comentário novo de outra pessoa numa tarefa **Then** o card mostra o ícone e o número em `--accent-ink` (com "@" se mencionou quem vê), no board do mês e no `/board`; abrir a tarefa zera. *(e2e pendente, D15)*
- [ ] **Given** `/board`, `/tasks/:mês` e `/tasks/:mês/:id` já vistos **When** volta a eles **Then** nenhum esqueleto. *(e2e pendente, D15)*
- [x] Rótulo do indicador de comentários novos (singular, plural, menção, sem travessão). *(`tarefas-instantaneas.test.mjs`)*
- [x] "Próximos 14 dias" pede o ano seguinte de 19/12 em diante; decisão do rascunho da nota ao abrir. *(`dia-pendencias.test.mjs`)*

### Situação dos testes (10/12, 16:05)

A máquina ficou sem memória no fim da rodada (o Postgres compartilhado entrou em recuperação e o Vite caiu), e o orquestrador suspendeu navegador e roteiros. O que ficou provado antes disso, no código final de cada área:
- `telas-do-dia-e2e.cjs` no banco recém-criado: volta 1 com 79/80 (a falha era o alvo de 44 px das ações do Meu tempo, corrigido: o `inset` conta da caixa de padding); volta 2 com 79/80 (espera de 300 ms depois do Esc na Agenda, trocada por espera de até 4 s); partes isoladas depois das últimas mudanças: relatório, agenda, painel e board 44/44, notas 14/14, tempo/drive/roadmap/texto verdes. Uma volta inteira 100% verde no código final ainda não rodou.
- Regressão no banco limpo: `board-order` 18/18, `report-sanitize.test.mjs` 3/3, `comment-mentions.test.mjs` 4/4, `uteis-e2e` verde, `paste-print-e2e` 26/26, `tag-tests-e2e` verde. `board-entrega-e2e` 58/59 (falha anterior a esta rodada: em dezembro não existe "Próximo mês"; roteiro ajustado para ir e voltar pelo lado que existe). `celular-e2e` e `roadmap-e2e` caíam na regra nova das tags (b910123/9adddcb: sem tag que peça plataforma, Revisados é livre); os dois foram ajustados para criar uma tag temporária que pede Web, iOS e Android (e o roadmap confere também o caso "sem faixa"). `roadmap-e2e` acusou um 404 de recurso no console: o roteiro agora escreve a URL do 404 na falha. `timer-abandoned-e2e` parou esperando o diálogo "Cronômetro em aberto" (moldura, fora deste território) com a máquina carregada; precisa de nova rodada.
- **Para a onda de testes do orquestrador:** `telas-do-dia-e2e.cjs` (inteiro), `celular-e2e.cjs`, `roadmap-e2e.cjs`, `board-entrega-e2e.cjs` e `timer-abandoned-e2e.cjs`, num banco recém-criado (`marketing-db.sh` + `seed-roadmap.mjs`).

### Observáveis
- [x] Zero erro de console nos fluxos do roteiro (cada parte confere).
- [x] Gates: `vue-tsc --build` limpo, `eslint` limpo nos 33 arquivos do front tocados, `vite build` ok; API `tsc --noEmit` limpo e Jest de quarter, dashboard, activity-doc, comment e drive 74/74.

---

## Estratégia de Testes

- **Roteiro** `scripts/harness/telas-do-dia-e2e.cjs` (`ONLY=relatorio,agenda,painel,board,tempo,notas,drive,roadmap,texto`), contra API e Vite do harness, conferindo no banco. Prints de depois em `prints/telas-do-dia/depois/`. Devolve o banco no fim (apaga o que cria, volta status e posição).
- **Testes unitários:** `report-sanitize.test.mjs` (sanitizador real, `node:test`, porque o Jest da API simula o `sanitize-html`), `comment-mentions.test.mjs`, Jest `dashboard-reviewed.spec.ts` (capa) e `comment-notify.spec.ts`.
- **Regressão**: `board-entrega-e2e.cjs`, `celular-e2e.cjs`, `uteis-e2e.cjs`, `roadmap-e2e.cjs`, `timer-abandoned-e2e.cjs`, `board-order.test.mjs`.

---

## Change Log

| Data | Versão | Mudança |
|---|---|---|
| 2026-12-10 | 1.0 | Auditoria (varredura de 17 rotas x 3 larguras x 2 temas, fluxos e revisão de código) e decisões D1 a D12. |
| 2026-12-10 | 1.1 | Implementação de D1 a D13; comentários passam ao COMENTARIOS; spec 09 (Desfazer em vez de confirmar) adotada; "Ficou para depois" registrado; roadmap-e2e ajustado à regra das tags (b910123). |
| 2026-12-10 | 1.2 | TAREFAS-INSTANTANEAS: D14 (pendências de Roadmap, Meu tempo e Notas) e D15 (painel pelo `optimisticHandlers`, mover com "Tentar de novo", excluir tarefa com Desfazer, "Mover para" sobre o `BottomSheet`, pré-carregamento do board do mês, do `/board` e da página da tarefa, comentários novos no card). "Ficou para depois" atualizado. |
| 2026-12-10 | 1.2 | DRIVE-FINANCEIRO-AGENDA: D14 (Drive: miniatura que renova a URL, link público com o nome do arquivo e o prazo à vista, expirado fora dos ativos, revogar com Desfazer, fila com altura máxima e acima da tab bar); "Ficou para depois" do Drive reduzido ao painel de 901 a 1100 px. |
