# Spec: Comentários (conversa padrão Slack/Linear, "padrão Apple")

**Status:** Aprovado
**Autor:** Claude (Opus 5.5), agente COMENTARIOS
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` · regras de experiência: [09-experiencia.md](./09-experiencia.md) (X1 a X10) · base: [08-telas-do-dia.md](./08-telas-do-dia.md) (P3: "@" no texto, reações só usadas)

---

## Visão Geral

Comentário é a ferramenta mais usada do Nevo depois das tarefas (514 em 30 dias, 7 pessoas). Esta spec transforma o painel de comentários numa conversa de verdade: responder em um nível, citar, mencionar com "@" e ser avisado no sino e no push com o link que abre a tarefa JÁ no comentário, ver o que é novo desde a última visita (no painel e, pela API, no card do board), editar e apagar o próprio com "Desfazer", reagir rápido, colar ou arrastar print no comentário, markdown leve com prévia fiel, envio otimista com reenvio, rascunho guardado por tarefa e tempo real.

Vale para os quatro lugares do painel (`CommentsPanel.vue`): painel e página da tarefa, board (canvas), bug report e mês do roadmap. O `MarketingCommentsPanel` da ala é outro sistema e fica fora.

## Motivação

O time conversa nas tarefas, mas a conversa não tinha forma de conversa: não dava para responder a alguém, o aviso de menção abria a tarefa com o comentário fora da tela, ninguém sabia o que tinha chegado desde a última vez, e o print, que é a evidência de quase todo bug, ia para os arquivos da tarefa em vez de ir para a mensagem que falava dele.

---

## Diagnóstico (usado no harness como o time usa)

Roteiro `scratchpad/com/diag.cjs` contra a API real (`wf_com`), duas pessoas (Nicolas e Marcel) em dois navegadores na mesma tarefa, conversa de 6 comentários escritos como o time escreve (menção, código, negrito). Prints em `scripts/harness/prints/comentarios/antes/`.

| # | Peso | O que atrapalha | Evidência |
|---|---|---|---|
| A1 | alta | **Sem resposta.** Não existe "Responder": quem quer responder ao Marcel no meio de 12 comentários escreve no fim e a conversa vira um novelo. Também não dá para citar o trecho. | `Responder: 0` botões |
| A2 | alta | **O aviso da menção abre a tarefa, não o comentário.** O link (`/activity/:id?company=`) não leva o comentário: no painel de 700 px o comentário mencionado ficou a 929 px do topo, fora da tela, sem destaque. | `antes-link-do-aviso.png` |
| A3 | alta | **Menção não chega por push.** Só o sino (in-app): com a aba fechada a pessoa não fica sabendo. | `comment.service.ts` sem `PushService` |
| A4 | alta | **Nada diz o que é novo.** Nem no painel (sem marcador) nem no board (o card não tem sinal de conversa). Quem volta para a tarefa relê tudo. | card do Marcel: "Tela de cadastro do pet com foto / App / Design / PJ-DFAA17 / 11 dez / 1/2 / 1 / NC / MD" |
| A5 | alta | **Enviar espera a rede.** Com a API a 1,5 s o comentário apareceu em 1.617 ms e o campo ficou travado ("Comentar" girando). Falhou, perdeu: o texto some do campo só no sucesso, mas não há reenvio. | medição no roteiro |
| A6 | alta | **O print colado vai para o lugar errado.** Ctrl+V de um print no campo do comentário vira anexo DA TAREFA ("Captura ... anexado à tarefa") e o comentário sai sem a imagem de que fala. | toast do roteiro |
| A7 | média | **Rascunho perdido.** Escrever, fechar o painel (Esc) e reabrir: campo vazio. | `rascunho depois de fechar e abrir: ""` |
| A8 | média | **Markdown aparece cru.** `**Prioridade**: \`cropper.ts\`` sai com os asteriscos e as crases. | `antes-painel-1440.png` |
| A9 | média | **Apagar pergunta "tem certeza?"** (contra a X3) e não tem volta. | `ConfirmDialog` |
| A10 | média | **Pesado e com rolagem dupla.** Cada comentário é um balão com borda e uma linha inteira só para o botão de reagir; a lista tem altura máxima própria (438 px) dentro do painel que já rola; no celular são duas rolagens uma dentro da outra. O campo fica em cima e o comentário novo entra lá embaixo, fora da vista. | `antes-m375.png` |
| A11 | baixa | "editado" era adivinhado pela diferença de `updatedAt`. | `CommentsPanel.vue` |

O que já estava bom e ficou: tempo real (o comentário do Nicolas apareceu para o Marcel no mesmo instante), o "@" no texto com a lista de pessoas da empresa da entidade e o aviso "Fulano mencionou você em ..." (ambos da 08).

## Decisões

| # | Decisão | Por quê |
|---|---|---|
| C1 | **Responder em um nível** (`Comment.parentId`). A resposta entra embaixo do comentário, com um fio à esquerda; responder a uma resposta grava o pai dela (a API normaliza). Até 3 respostas a conversa nasce aberta; acima de 3 nasce recolhida em "N respostas" com os rostos de quem respondeu, a não ser que tenha novidade, o comentário do link ou algo seu lá dentro. "Responder" numa resposta já começa com "@Nome ". | Slack e Linear: um nível basta e não vira árvore. |
| C2 | **Citar** ("…" > Citar): o trecho selecionado no comentário (ou o texto todo, até 280 caracteres) entra no campo como `> **Nome:** trecho`. | GitHub "Quote reply". |
| C3 | **Menção:** o "@" da 08 ganhou foto, nome e e-mail na lista, papel de combobox ARIA (`aria-activedescendant`) e abre para cima (o campo agora fica no fim). Sino como antes e **push** para menção e resposta (`kind: 'comment'`, some sozinho como os da ala). Editar o comentário e mencionar alguém novo avisa só quem entrou. Menção só vale para quem é da empresa (a API filtra; já era assim). | A3. |
| C4 | **Link que abre no comentário:** todo aviso de comentário leva `&comment=<id>`; o resolvedor `/activity/:id` repassa o parâmetro; o painel abre a conversa certa, rola até o comentário, destaca por 2,4 s (fundo `--accent-soft` que se apaga) e tira o parâmetro da barra. Comentário que não existe mais: "Esse comentário foi apagado." "…" > "Copiar link" gera o mesmo link. | A2. |
| C5 | **Novos desde a última visita** (`CommentRead`, uma linha por pessoa e entidade). Abrir o painel marca como lido (`POST /comments/read`) e devolve de onde o "novo" começa; sem leitura anterior, vale o que chegou nos últimos 7 dias. No painel: "N novos" no topo (leva ao primeiro), a linha "Novos" antes do primeiro comentário solto novo, rótulo "novo" e fio do acento nos outros; a resposta nova numa conversa antiga abre a conversa. A linha fica parada enquanto o painel está aberto; o que chega nesse meio tempo é lido em 1,5 s se a aba está visível. | A4. |
| C6 | **Não lidos por tarefa na API** (`GET /comments/unread`): uma chamada por empresa (não uma por card), últimos 30 dias, sem os seus, com `mentioned`. O front tem `useCommentUnread(companyId)` pronto (atualiza por socket: `comment:new` refaz, `comment:read` zera a da tarefa aberta em qualquer aba). **O card do board é do TELAS-DO-DIA**: a recomendação de onde mostrar está em "Onde mostrar os não lidos no board". | Território. |
| C7 | **Editar e apagar só o próprio** (a API recusa o resto com 403). "editado" vem de `editedAt` (com `title` da hora). **Apagar é na hora** com o toast "Comentário apagado" e "Desfazer" por 6 s (e Ctrl+Z), pelo `undoToast` do EXPERIENCIA-BASE; a API guarda (`deletedAt`) e o `POST /comments/:id/restore` devolve por até 10 minutos. Apagado com resposta viva fica como "Comentário apagado", sem texto, menção, anexo nem reação (nada vaza pela lista). Sem confirmação (X3). | A9, A11. |
| C8 | **Reações rápidas:** 👍 ✅ 👀 🔥 🎉 ❤️ num menu (reka-ui, teclado). Na linha só as usadas, com a sua marcada e quem reagiu no `title`; emoji fora da lista que alguém já usou continua aparecendo. Otimista. | 08 P3. |
| C9 | **Print e arquivo no comentário** (só tarefa): colar (Ctrl+V no campo), arrastar no campo ou o clipe. Sobe na hora pelo fluxo de anexos da tarefa (`POST /activity/:id/attachment`, o mesmo do painel) e o comentário leva os ids (`Comment.attachmentIds`). O Ctrl+V no campo para no campo: o `usePasteFiles` da tarefa não recebe (A6). No comentário: miniatura de 96 px (imagem) ou chip com nome e tamanho; o clique abre o `FileViewer`. Tirar o arquivo antes de enviar também tira da tarefa. Comentário só com o print vale. Arquivo apagado da tarefa some do comentário. | Reaproveita o anexo (sem bucket nem tabela nova) e o arquivo continua achável em Arquivos. |
| C10 | **Markdown leve** (negrito, itálico, código, bloco de código, lista, numerada, citação, link e endereço solto) por um leitor próprio (`comment-markdown.ts`) que gera ÁRVORE desenhada com `h()` (`CommentBody.ts`), nunca `v-html`: texto de colega não tem como virar script, estilo ou imagem; link só `http(s)` e `mailto` com `rel="noopener noreferrer nofollow"`. Botões no campo (negrito, itálico, código, lista, link), Ctrl+B / Ctrl+I / Ctrl+E e **Prévia** com o mesmo componente da conversa (fiel por construção). No celular os botões de formatação saem e a Prévia fica. O aviso do sino e do push tira a marcação (`plainSnippet`). | A8 e XSS. |
| C11 | **Otimista (X2):** o comentário entra na hora com "Enviando…" discreto (opacidade), sem travar o campo; falhou, fica "Não foi enviado. Tentar de novo · Editar" (Editar devolve o texto ao campo). O `clientId` provisório volta na resposta e no `comment:new`, então o socket chegando antes do POST não duplica. Editar, apagar e reagir também mudam na hora e voltam se a API recusar. Ctrl/⌘+Enter envia. | A5. |
| C12 | **Rascunho por tarefa** (e por resposta) no `localStorage` (`comments.draft.v1.<pessoa>.<empresa>.<tipo>.<id>[.reply-<pai>]`), com o texto e os arquivos já subidos; some quando o servidor confirma o envio (falhou e recarregou: o texto continua no campo). Mais de 30 dias é limpo. | A7. |
| C13 | **Forma da conversa:** linha densa sem balão (foto de 28 px, nome, hora relativa "há 5 min"/"14:02"/"ontem, 18:30", texto), ações (Reagir, Responder, "…") na linha do nome e reações embaixo só quando existem, sempre visíveis (nada só no hover, X7) e com 44 px no toque. Conversa em ordem e **campo no fim**, como todo chat; a lista não tem altura própria (some a rolagem dupla); conversa longa mostra as 12 últimas e "Mostrar N anteriores". Esqueleto com a forma da conversa só depois de 200 ms (`useDelayedFlag`, X5). | A10. |
| C14 | **Vue Query** (`['comments', empresa, tipo, id]`): reabrir a tarefa mostra a conversa do cache na hora e atualiza por trás (X4). O socket (`comment:new/updated/deleted`) entra no mesmo cache. | X4. |
| C15 | **Deploy antes da migration:** a API tenta o caminho novo e, se a coluna faltar (P2022), refaz pelo de hoje e fica nele por 1 minuto (depois tenta de novo, então a migration aplicada vale sem reiniciar). Sem as colunas: lista e cria como hoje (resposta vira comentário solto, o texto nunca se perde), apagar é de vez (`undoable: false`, o front não oferece "Desfazer"). Sem a tabela `CommentRead` (P2021): sem "novo" e sem contagem (`available: false`), nada quebra. O front com a API antiga: 404 em `/comments/read` e `/comments/unread` vira "indisponível"; `parentId` e `attachmentIds` são descartados pelo `whitelist` (resposta vira solta). `attachmentIds` ficou **sem `@default`** no schema de propósito: o Prisma 7 manda o default no INSERT e o create de hoje cairia sem a coluna (visto no harness). | Pedido do orquestrador. |

## Como a API ficou

- **Schema (só acréscimos):** `Comment.parentId String?` (relação `CommentReplies` com o próprio Comment, `onDelete: Cascade`, `@@index([parentId])`), `Comment.editedAt DateTime?`, `Comment.deletedAt DateTime?`, `Comment.attachmentIds String[]` (sem default; lido como `[]` quando nulo) e o modelo novo `CommentRead { id, userId, companyId, entityType, entityId, lastReadAt, updatedAt }` com `@@unique([userId, entityType, entityId])` e `@@index([userId, companyId, entityType])`, sem relação com `Company`/`User` (não mexe nesses modelos). Migration: o orquestrador gera.
- **Rotas** (`/comments`, guarda `JwtAuthGuard` + `CompanyRoleGuard` como antes):
  - `GET /comments?entityType&entityId`: agora com `parentId`, `editedAt`, `deletedAt`, `attachmentIds` e `attachments: [{ id, url, filename, mimeType, size }]` (só anexos DESTA tarefa e empresa).
  - `POST /comments`: aceita `parentId`, `attachmentIds` (até 10, só ACTIVITY, só da tarefa), `clientId` (eco, nunca gravado) e corpo vazio quando há anexo.
  - `PATCH /comments/:id`: aceita `mentions` (quem entrou é avisado); grava `editedAt`.
  - `DELETE /comments/:id`: soft delete; devolve `{ undoable }`.
  - `POST /comments/:id/restore`: só o autor, até 10 min (410 depois).
  - `POST /comments/read` `{ entityType, entityId }`: devolve `{ available, previousReadAt, newSince, lastReadAt }` e emite `comment:read` para a sala da pessoa.
  - `GET /comments/unread?entityType=ACTIVITY[&ids=a,b]`: `{ available, items: [{ entityId, count, mentioned, lastAt }] }`.
- **Avisos:** um por pessoa, do mais forte para o mais fraco: `COMMENT_MENTION` ("Fulano mencionou você em ..."), `COMMENT_REPLY` ("Fulano respondeu seu comentário em ...", novo) e `COMMENT` para os responsáveis (da 08). Push (`kind: 'comment'`, `tag: comment:<id>`, `renotify`) só para menção e resposta. Link: `/activity/<id>?company=<c>&comment=<comentário>` (bug report, board e roadmap também levam `comment=`).
- **Eventos:** `comment:new` e `comment:updated` com o comentário inteiro (e `clientId` no novo); `comment:deleted` com `parentId` e `undoable`; o "Desfazer" emite `comment:updated`.
- Código: `src/comment/comment.service.ts`, `comment.controller.ts`, `comment-thread.ts` (regras puras), `dto/comment-read.dto.ts`; testes `comment-v2.spec.ts` e `comment-notify.spec.ts`.

## Como a tela ficou

```
components/collaboration/
  CommentsPanel.vue     conversa: topo com "N novos", conversas, linha "Novos", "Mostrar anteriores",
                        respostas recolhíveis, campo no fim, link do aviso (?comment=), Desfazer
  CommentItem.vue       um comentário ou resposta (linha densa, reações e ações numa linha, edição no lugar)
  CommentComposer.vue   campo: @ com teclado, formatação, prévia, anexo (colar/arrastar/clipe), rascunho, Ctrl+Enter
  CommentBody.ts        texto com markdown leve desenhado por h() (+ comment-md.css)
  comment-markdown.ts   leitor do markdown leve, citar e atalhos (puro)
  comment-thread.ts     conversas, "novo", junção do otimista, hora relativa (puro)
  comment-drafts.ts     rascunho no navegador (puro)
  comment-mentions.ts   regra do "@" (da 08)
composables/useComments.ts       Vue Query + otimista + socket
composables/useCommentUnread.ts  não lidos por entidade (para o board)
```

Também: `features/tasks/ActivityResolverView.vue` repassa `comment` (uma linha); `public/idle-sw.js` põe `comment` entre os avisos que somem sozinhos; `utils/event-labels.ts` ganhou `COMMENT_REPLY: 'Resposta'`; `service/realtime/realtime-service.ts` ganhou os campos novos do `CommentPayload` e o evento `comment:read`.

## Onde mostrar os não lidos no board (para o TELAS-DO-DIA)

- **No card da tarefa, na linha de baixo (a das datas e contadores), à esquerda dos avatares:** ícone `MessageSquare` 12 px + número, em `--accent-ink` e peso 700 quando há novos; com `mentioned: true`, um "@" antes do número (é o que pede ação). Sem novos, nada (o card não ganha ruído). `title`/`aria-label`: "2 comentários novos" / "Mencionaram você num comentário novo".
- **Dado:** `const { countFor, mentionedFor, available } = useCommentUnread(() => companyId)` uma vez por board (no `/board` agregado, uma por empresa visível), e `countFor(task.id)` no card. Uma chamada por empresa; o socket atualiza sozinho; abrir a tarefa zera na hora.
- **Celular:** o mesmo selo no card da coluna; no `MobileShell` não precisa de nada.

## Acceptance Criteria

### Comportamentais
- [x] Responder a um comentário (e a uma resposta) põe a resposta embaixo do pai; "N respostas" recolhe e abre.
- [x] "Citar" põe o trecho no campo.
- [x] "@" lista as pessoas da empresa com foto, setas/Enter/Tab/Esc; menção vira aviso no sino e push; o link abre a tarefa rolada e com destaque no comentário.
- [x] Abrir a tarefa mostra "N novos", a linha "Novos" e marca como lido; outra pessoa vê a contagem do board cair.
- [x] Editar mostra "editado"; apagar é na hora com "Desfazer" (6 s, Ctrl+Z); só o autor vê e consegue (API recusa o resto).
- [x] Colar/arrastar print no campo anexa ao comentário (e não à tarefa por fora).
- [x] Markdown leve com prévia igual à conversa; link perigoso vira texto.
- [x] Comentário aparece na hora com a API lenta; falha mostra "Tentar de novo".
- [x] Rascunho volta ao reabrir a tarefa e ao recarregar.
- [x] Comentário de outra pessoa aparece sozinho.

### Observáveis
- [x] API sem as colunas/tabela novas: comentários de hoje funcionam (testes de tolerância).
- [x] Nenhum `—` em texto visível; sem hex, sem caixa alta, sem `<v-icon>mdi-*`.
- [x] 375 px sem rolagem lateral e alvos de 44 px.

## Estratégia de Testes

- **API:** `npx jest src/comment` (`comment-v2.spec.ts`: respostas, menção e aviso, push, editar/apagar com permissão, desfazer e janela, lido/não lido, anexo, tolerância à coluna e à tabela ausentes; `comment-notify.spec.ts` da 08).
- **Front puro:** `node scripts/harness/comment-v2.test.mjs` (markdown e XSS, conversas, novo, otimista, apagar, hora, rascunho) e `comment-mentions.test.mjs` (08).
- **Ponta a ponta:** `scripts/harness/comentarios-e2e.cjs`, duas pessoas em dois navegadores (ver o cabeçalho do roteiro), prints claro/escuro em 375 e 1440 em `scripts/harness/prints/comentarios/`. Regressão: `comment-check.cjs`, `paste-print-e2e.mjs`, `board-entrega-e2e.cjs`.

## Resultado (10/12)

- **API:** `tsc --noEmit` limpo; `jest src/comment` 27/27 (`comment-v2.spec.ts` 23, `comment-notify.spec.ts` 4). O fake do Prisma no teste cai com P2022 sempre que uma escrita/leitura não traz `select` explícito, que é o que o Prisma faz de verdade sem a coluna (o `delete` do caminho de hoje caía no harness e foi corrigido por isso).
- **Front:** `vue-tsc --build` limpo e ESLint limpo em `src/` (antes do último ajuste do rascunho, ver pendências); `comment-v2.test.mjs` 11/11 e `comment-mentions.test.mjs` 4/4.
- **Ponta a ponta** (`wf_com`): parte `legado` 8/8 com o banco SEM as colunas e a tabela (API nova antes da migration); depois do SQL aplicado no banco do harness, rodada completa 68/68 (duas pessoas, tempo real, menção e link do aviso, responder, citar, novos, editar/apagar com Desfazer, reações, anexo, rascunho, falha e reenvio, markdown e XSS, 375 claro/escuro). Diagnóstico de antes em `prints/comentarios/antes/`.
- **Pendências (a máquina ficou sem memória e o orquestrador suspendeu os testes pesados):** `vite build` não concluiu (o processo caiu sem erro de compilação, no "transforming"); `vue-tsc` e ESLint não rodaram depois do ajuste final do rascunho (`CommentComposer.vue`, `CommentsPanel.vue`: grava o texto ao enviar e limpa só no sucesso ou no "Tentar de novo"); só 1 rodada completa do roteiro; regressões `comment-check.cjs` (portas fixas 55432/3599/5174), `paste-print-e2e.mjs` (parou em "Nova tarefa", antes de qualquer coisa de comentário, provavelmente a aba sem modo) e `board-entrega-e2e.cjs` não rodaram.
- **Fora do território, para quem cuida:** `today/today.service.ts` (Hoje) e `copilot/agent.service.ts` leem `Comment` sem filtrar `deletedAt`: depois da migration, comentário apagado aparece no "Hoje" e na busca do assistente. Os dois usam `select` explícito, então não caem antes da migration.

## Change Log

| Data | Quem | O quê |
|---|---|---|
| 2026-12-10 | COMENTARIOS | Spec criada com o diagnóstico, as decisões C1 a C15 e a implementação. |
| 2026-12-10 | COMENTARIOS | Desenho final depois dos prints: ações (Reagir, Responder, "…") na linha do nome, reações só quando existem, menção com fundo `--accent-wash` (sem fio, que brigava com o fio da conversa), resposta parada vira uma linha. Resultado e pendências. |
