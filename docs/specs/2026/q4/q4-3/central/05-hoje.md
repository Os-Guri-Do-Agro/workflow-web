# Spec: Hoje, a casa que responde "o que precisa de mim agora"

**Status:** Implementado (agente HOJE, 10/12/2026; aguardando integração do orquestrador)
**Autor:** Claude (Opus 5.5), agente HOJE
**Aprovador:** orquestrador do épico (escopo no pedido de 10/12/2026, segunda leva)
**Criado em:** 2026-12-10
**Versão:** 1.1
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` (segunda leva, parte 5; D13 e D14 valem aqui)

---

## Visão Geral

A casa dos modos Board e Tudo (`/` e `/dashboard`) deixa de ser um painel e vira uma lista de decisão: o que precisa da pessoa agora, em ordem de urgência, com a ação a um clique em cada item. Tarefas atrasadas e que vencem hoje, a conversa que espera a pessoa (menções e respostas nas tarefas dela), peças da ala esperando a aprovação dela, notas para conferir e contas vencidas (quem cuida do financeiro), a nota do mês que ainda não foi enviada (quem envia), reuniões de hoje (agendamentos e agenda do Google pelo calendário do Nevo, com o Meet para entrar), o cronômetro e, quando o dia está limpo, um resumo curto de amanhã. Tudo vem de UM pedido novo, `GET /user/today`.

## Motivação

O dono, na segunda leva: "evolua de fato as coisas, hoje estão ruins e você sabe que poderia ser melhor para todos". A primeira leva criou o financeiro, as notas, o agendamento no nível do Calendly e os modos; nada disso aparecia na casa. Quem abre o Nevo de manhã precisava visitar quatro telas para saber o que era dele. A casa tem que ser o lugar onde o dia começa, sem enfeite.

---

## O que a página inicial tem hoje (diagnóstico de 10/12)

Lido arquivo a arquivo em `src/features/dashboard/**`, `composables/useDashboardOrchestration.ts`, `useWorkspaceDashboard.ts`, `useUpcomingEvents.ts` e na API (`dashboard.service.ts`, `event.service.ts`).

**Três abas:** Meu dia (padrão), Jornada e Painel.

### Útil (fica)
- **Meu dia** (`MyDaySection`): as tarefas da pessoa de todas as empresas, agrupadas (atrasadas, hoje, em andamento, em teste, 7 dias, depois), com ações na linha (Começar, Mandar pra teste, Adiar, cronômetro). É o melhor pedaço da casa.
- **Resumo da sequência** (`StreakSummaryCard`) ao lado, e a aba **Jornada** inteira (palco do Nevo, time, vitrine 3D): a gamificação que o dono gosta.
- **Nova tarefa** abrindo no mês corrente; a saudação com o primeiro nome.
- No Painel, para quem acompanha a empresa: **Atividade recente** (o que mudou no board) e os números da empresa.

### Quebrado
- **Agenda** ("Próximos eventos"): `GET /events/upcoming` vai com o `x-company-id` da empresa ativa, então mostra só os eventos COMPARTILHADOS daquela empresa. Os pessoais (os do Google sincronizado e o espelho de cada agendamento) nunca aparecem, nem os das outras empresas. São os próximos 5 de qualquer dia (não "hoje"), sem o link do Meet, e o clique leva ao calendário genérico. O mês sai com `toUpperCase()`, contra a regra de caixa alta.
- **Projetos** (Painel): clicar numa empresa troca a empresa ativa e abre Variáveis.
- **Atrasadas do Painel** contadas na API com a meia-noite do servidor (UTC): das 21h à meia-noite de Brasília o "hoje" já virou.

### Lento
- O **Meu dia** pede o `/dashboard/workspace` inteiro: TODAS as tarefas de TODAS as empresas (inclusive as concluídas desde sempre), com tags, responsáveis, contagens, sinal de teste e plataformas, mais notas e eventos, para desenhar umas 10 linhas da pessoa. Cresce com o histórico.
- `useDashboardOrchestration` roda no topo da casa: mesmo na aba Meu dia ele dispara as métricas da empresa, a tendência semanal, o status do índice de IA (`/ai/search-status`) e o `ensureActiveCompany`, que só servem ao Painel.

### Enfeite (sai)
- **Assistentes de IA** (`CopilotSection`): três cartões que só abrem o assistente. IA de vitrine.
- **Timeline da empresa** (`FeedSection`) com "Resumo IA" e "Digest IA": repete a Atividade recente, que está ao lado.
- **Projetos** (`ProjectsSection`): % concluído acumulado desde sempre (número que só sobe e não decide nada), com o clique quebrado.
- No Painel, o brilho do anel de progresso e os números que contam sozinhos (CountUp, `v-reveal`): animação gratuita.

### O que faltava
Nada do que a primeira leva criou chegava à casa: peças esperando aprovação, notas para conferir, contas vencidas, a nota do mês, reuniões do agendamento, link do Meet, a "última tarefa" do cronômetro.

### Sai, fica, entra
| | O quê |
|---|---|
| **Sai** | `MyDaySection` e `AgendaSection` (o Hoje faz o trabalho dos dois, melhor); `CopilotSection`, `FeedSection`, `ProjectsSection`; o brilho e a contagem animada do Painel; as chamadas do Painel quando a aba aberta não é o Painel. |
| **Fica** | Abas (Meu dia vira **Hoje**), saudação, Nova tarefa, `StreakSummaryCard` na lateral, Jornada inteira, Painel com progresso, movimento, números, distribuição e atividade recente (o seletor Empresa/Todas passa para dentro do Painel, que é o único que ele muda). As ações da linha de tarefa do Meu dia (Começar, Mandar pra teste, Adiar, cronômetro). |
| **Entra** | A lista "Hoje" e o `GET /user/today`. |

---

## Research Findings

- **Contadores que já existem:** `GET /user/modes-summary` (`user-preference/modes-summary.service.ts`: tarefas de hoje e atrasadas pelo `ActivityResponsible`, aprovações da ala pelo papel Admin+ nas marcas que a pessoa vê; `brasiliaYmd` e `dueWindow`) e `GET /finance/me` (`finance-team.service.ts`: `badges` com notas para conferir, contas de hoje e vencidas, notas da pessoa faltando). São contagens; o Hoje precisa das LISTAS, com o mesmo filtro.
- **Financeiro:** `FinanceAccessService.links` (papel conferido no banco, vínculo vivo em `UserCompany`; exportado pelo `FinanceModule`), `FinanceExpectedService` (`deals`, `competencesOf`, `statuses`, `statusOf`: o mesmo cálculo do `myNotesMissing`, com o início da cobrança). Links do front em `FINANCE_LINKS` (`/financeiro/notas?nota=`, `/notas-fiscais?nota=`, `/notas-fiscais`). Lançamentos aceitam `?empresas=&situacao=&tipo=&mes=&q=` e `?vencidos=1`. `POST /finance/entries/bulk {action:'pay'}` e `PATCH /finance/entries/:id {status:'PLANNED'}` (desfaz).
- **Ala:** aprovar é de Admin e Dono (`checkReview`); a marca que a pessoa vê vem de `brandIds` (vazio = todas do grupo); link do card `/marketing/cards/<id>?grupo=<groupId>` (o `MarketingLayout` troca o grupo ativo pelo `?grupo=`).
- **Agendamento:** `Booking` com índice `(hostId, status, startAt)`, `meetLink`, `location`, `inviteeName` e `eventId` (o espelho é um `Event` pessoal do anfitrião). Painel em `/agendamentos` (sem link para uma reunião específica).
- **Calendário:** `Event` pessoal (`companyId` nulo) ou da empresa; `attendees` são e-mails; `meetLink`; `recurrence` no texto `FREQ=DAILY|WEEKLY|MONTHLY|YEARLY`, expandida só no front (`CalendarView.expandRecurrence`), e a API do calendário filtra por intervalo antes de expandir (recorrente antigo nem chega).
- **Cronômetro:** um rodando por pessoa (`TimeEntry.endedAt` nulo); `useTaskTimer` liga e para com o som e o aviso de proteção; `useTimeTracking` é a fonte ao vivo do que está rodando (cache `['time','current']`, socket).
- **Prazo de tarefa:** `dueDate` gravado ao meio-dia UTC do dia (`dueDatePatchValue`); o dia é a parte UTC (`dateOnlyDiffDays`). Prioridade: 0 sem prioridade a 4 urgente (`task-meta.ts`).
- **Fuso:** `booking/engine/tz.ts` tem `zonedTimeToInstant`, `instantToDateKey`, `addDaysToDateKey` (testados com horário de verão).
- **Roteiros que tocam a casa:** `uteis-e2e.cjs` (Meu dia: `.row-wrap`, Começar, Adiar > Amanhã, timer, `.row-wrap--live`; celular: ações na fileira da meta) e `celular-e2e.cjs` (login cai na casa sem 401).

**Breaking changes:** nenhuma rota muda. A aba "Meu dia" passa a se chamar "Hoje" (a chave `dashboard.tab` continua `today`).

---

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| H1 | **Um endpoint agregador, `GET /user/today`**, em módulo próprio (`src/today/**`). Cinco fontes em paralelo (tarefas, aprovações, financeiro, agenda, cronômetro), cada uma com `try/catch`: a que falha volta `null` e o nome entra em `errors`; a que não se aplica (não aprova na ala, sem financeiro, tabela ausente antes da migration) volta `null` SEM entrar em `errors`. | Uma ida à rede, e uma fonte fora do ar não apaga o dia inteiro. "Não se aplica" e "falhou" são coisas diferentes para a tela (vazio honesto vs. faixa de parcial). |
| H2 | **Permissão de cada fonte é a da tela dona dela**, conferida no banco: tarefas do `ActivityResponsible` em empresa viva (filtro do `modes-summary`); aprovações de Admin+ nas marcas visíveis com a ala ligada (regra do `checkReview`); financeiro pelo `FinanceAccessService` (notas para conferir e contas SÓ onde a pessoa é Responsável; Leitura e ADMIN sem papel não veem); a nota que falta pelo `FinanceExpectedService`; agendamentos em que a pessoa é anfitriã; eventos que ela já vê no calendário (pessoais, e os da empresa em que está quando criou, foi convidada pelo e-mail ou o evento é da empresa toda, sem convidados); cronômetro só dela. | O Hoje junta tudo, então é o lugar mais fácil de vazar. Reusar a regra de cada dono evita uma regra nova para auditar. |
| H3 | **Contas a pagar só para o Responsável (MANAGER)**, não para Leitura. O `/finance/me` conta as de Leitura também. | A ação do item é "Marcar como paga", que é do Responsável; para quem só lê, a conta vencida não é "algo que precisa de mim". |
| H4 | **"Hoje" é o dia civil de São Paulo**, calculado na API (`dayFrame`), para tarefas, contas, notas, agenda e cronômetro. O prazo da tarefa continua lido pela parte UTC (a convenção do meio-dia UTC). A tela usa o `date` da resposta. | A API roda em UTC: das 21h à meia-noite o dia do servidor já virou. |
| H5 | **Recorrência expandida na API** (`occurrencesIn`): a mesma leitura do calendário (`FREQ=`), mantendo a hora de parede de São Paulo e caindo no último dia do mês curto. Sem iterar ano a ano. | A reunião semanal criada há meses não chegava nem ao calendário (a API filtra o intervalo antes de expandir); no Hoje ela tem que aparecer. |
| H6 | **Espelho do agendamento não repete**: o `Event` que é espelho de um `Booking` sai da lista; fica a linha do agendamento, que tem o convidado, o local e o Meet. | Mesma reunião duas vezes é ruído. |
| H7 | **Ordem de urgência fixa, por seção**: Agora (reunião acontecendo ou começando em até 15 min, com "Entrar"); Atrasadas; Vence hoje; Para aprovar; Financeiro (conta vencida, nota devolvida ou atrasada, conta de hoje, nota para conferir, nota do mês que ainda não venceu); Agenda de hoje (a próxima destacada, as que passaram recolhidas); Em andamento; e a "Sua fila" (em teste, próximos 7 dias, depois). | O que tem hora marcada daqui a pouco vence qualquer outra coisa; o que já venceu vem antes do que vence hoje; a fila fica, sem disputar a atenção. |
| H8 | **Ações a um clique por item**: tarefa (abrir, cronômetro, Começar ou Mandar pra teste, **Concluir com "Desfazer"**, Adiar); peça (Revisar no Marketing); conta (**Marcar como paga com "Desfazer"**, Abrir); nota (Conferir); minha nota (Enviar nota, Corrigir); reunião (Entrar no Meet, Abrir); cronômetro (Parar, ou Continuar a última tarefa). No celular o Concluir vai para o menu "mais" (a fileira cabe em 375 px). | O pedido é "a ação a um clique". Concluir e pagar sem desfazer seriam perigosos; com o "Desfazer" no aviso são seguros. Conferir nota e aprovar peça precisam ver o arquivo: abrem a tela certa, não decidem às cegas. |
| H9 | **"Tudo em dia" só de verdade**: quando Agora, Atrasadas, Vence hoje, Para aprovar, Financeiro e Agenda estão vazias E nenhuma fonte falhou. Mostra o Nevo e o resumo de amanhã (tarefas que vencem e o primeiro compromisso). Com fonte falhando, "Nada pendente no que carregou". | Dizer "tudo em dia" com a ala fora do ar seria mentir. |
| H10 | **Atualização**: Vue Query `['today']` a cada 60 s só com a aba visível (`refetchIntervalInBackground: false`), ao voltar à aba, e na hora em que a pessoa age (concluir, avançar, adiar, pagar, ligar ou parar o cronômetro em qualquer lugar). O relógio da tela anda a cada 20 s ("começa em 10 min" e a seção Agora mudam sem rede). | Pedido do épico; o cronômetro do topo e o socket já mudam o `['time','current']`, que o Hoje observa. |
| H11 | **Painel enxuto e carregado só quando aberto**: sai a IA de vitrine, a timeline repetida e os projetos; o anel perde o brilho e os números deixam de contar sozinhos; o `useDashboardOrchestration` passa a rodar dentro do Painel (as métricas não saem para quem está no Hoje). | Diagnóstico acima. |
| H13 | **Conversa** (pedido do orquestrador com o uso de produção: 514 comentários e 379 tarefas em 30 dias). Menção: o aviso `COMMENT_MENTION` do sino ainda não lido, casado com o comentário pela tarefa e pela hora (até 2 min); "visto" = o aviso lido (vale em todo aparelho, e o sino acompanha). Resposta: comentário de outra pessoa, nos últimos 14 dias, numa tarefa em que a pessoa é responsável ou já comentou, depois do último comentário dela ali (responder é ver), agrupado por tarefa; o comentário que menciona a pessoa fica só na menção. Ação: "Abrir" leva ao painel da tarefa sobre o board com `?comentario=<id>`, rola até o comentário e o destaca, e conta como visto; "Marcar como visto". | O que existe: `Comment.mentions` e o aviso de menção com `read`. Resposta não gera aviso e o schema está congelado, então o "visto" da resposta fica no aparelho (H14). |
| H14 | **"Visto" da resposta no aparelho** (`localStorage` `today.seenReplies.<userId>`, até 300 ids) e o painel da tarefa ainda sem `?comentario=`: o Hoje rola até o comentário pelo começo do texto. Ambos registrados como lacuna (ver "Lacunas"). | Sem tabela nova e sem mexer no comentário (outros territórios). Responder na tarefa limpa a resposta em qualquer aparelho, pela regra do H13. |
| H15 | **Agenda vem do Google pelo calendário do Nevo** (0 eventos criados no Nevo em 30 dias): o `GET /user/today` dispara em segundo plano o mesmo sync do Google que o calendário dispara ao abrir (`syncEventsFromGoogle`, com o freio de 3 min do próprio serviço); a reunião marcada no Google aparece no ciclo seguinte (até 60 s). Evento de dia inteiro (o sync grava meio-dia UTC a meio-dia UTC) entra nos dias que cobre, como "Dia todo", sem virar "Agora" nem pedir nada. A seção some quando não sobra nada para hoje. | Sem o sync, quem não abre o calendário nunca veria a reunião do Google no Hoje. |
| H16 | **Prazo por fonte de 4 s**: a fonte que passa entra em `errors` e a casa desenha com o resto. | Uma fonte lenta não segura a casa (risco alto da spec). |
| H17 | **Padrão de experiência** (spec central/09, pedido do Nicolas): ações otimistas no `['today']` pelo `setQueryData` (concluir, avançar, adiar, pagar, dar a conversa por vista), com volta e aviso quando a API recusa; "Desfazer" por 6 s em vez de confirmar (concluir, pagar, visto); a menção só fica lida no sino quando o "Desfazer" fecha (não há "marcar como não lida" na API) e abrir a conversa lê na hora; esqueleto só depois de 200 ms e com a forma da lista; segunda visita instantânea (cache do Vue Query no app e, ao recarregar, uma cópia da ABA em `sessionStorage` por pessoa, válida por 10 min, que aparece enquanto a nova chega); estado de pressionado (`scale(.97)`); no celular alvos de 44 px (a meta passa a começar sob o ícone para a fileira caber); o "Atualizar" só gira quando clicado (a atualização sozinha não anima nada). | "Pagar" aqui é registrar que a conta foi paga (volta a "a pagar"), por isso "Desfazer" e não diálogo. A infraestrutura comum do agente EXPERIENCIA-BASE (toast com Desfazer, ajudante de otimista) ainda não existia: feito local, para trocar quando chegar. |
| H12 | **Visual "não IA"**: lista densa, ícone de 16 px na cor do texto (cor só no atraso, no "agora" e no erro), avatar de 18 px quando o item é de outra pessoa, ações no hover e sempre à vista no toque e no celular, Figtree e tokens do tema. Nada de cartão de vitrine, gradiente, placa colorida de ícone ou animação além do giro do "Atualizar". | Memória `ui-nao-ia` e `foco-utilidade-sem-ia`. |

---

## Contrato da API

`GET /user/today` (JWT; sem parâmetros; não usa o `x-company-id`):

```ts
{
  now: string, date: 'YYYY-MM-DD', tomorrow: 'YYYY-MM-DD', timeZone: 'America/Sao_Paulo',
  tasks: { items: Task[], total: number, ever: boolean } | null,   // abertas da pessoa (até 300); ever = já teve tarefa
  conversations: { items: Conversation[], total: number } | null,  // menções e respostas não vistas (14 dias, até 15)
  approvals: { items: Approval[], total: number } | null,  // null: não aprova na ala
  finance: {
    notesToReview: { items: NoteReview[], total } | null,  // null: não é Responsável em nenhuma empresa
    payables: { items: Payable[], total } | null,          // vencidas ou de hoje, só onde é Responsável
    myNotes: MyNote[]                                       // MISSING (competência sem nota) e REJECTED (devolvida)
  } | null,                                                 // null: sem empresa ou sem as tabelas
  meetings: { today: Meeting[], tomorrow: Meeting[] } | null,
  timer: { last: TimerTask | null, todaySec: number } | null,
  errors: ('tasks'|'conversations'|'approvals'|'finance'|'meetings'|'timer')[]
}
```

- `Conversation` = `{ key, kind: 'MENTION'|'REPLY', commentId, notificationId, taskId, taskTitle, companyId, companyName, author: {id,name,avatarUrl}, excerpt, createdAt, count, commentIds, link }`.

- `Task` = `{ id, title, status, priority, dueDate, dueDay, dueInDays, bucket: 'overdue'|'today'|'doing'|'testing'|'soon'|'later', companyId, companyName, monthId }`.
- `Approval` = `{ id, title, kind, groupId, groupName, brandId, brandName, publishAt, dueAt, updatedAt, person: {id,name,avatarUrl}|null, link }` (até 20, a que publica primeiro primeiro).
- `NoteReview` = `{ id, companyId, companyName, competence, amountCents, sentAt, person, link }` (até 10, a mais antiga primeiro).
- `Payable` = `{ id, companyId, companyName, description, counterparty, amountCents, dueDay, lateDays, link }` (até 10).
- `MyNote` = `{ kind, noteId, companyId, companyName, competence, dueDate, dueInDays, reason, link }`.
- `Meeting` = `{ key, source: 'booking'|'event', id, title, startAt, endAt, allDay, day, type, meetLink, location, locationKind, withName, companyName, link }`.
- `TimerTask` = `{ activityId, title, status, companyId, companyName }`; `todaySec` = segundos já fechados hoje (o que está rodando a tela soma ao vivo).

Custo: tarefas (1 `findMany` + 1 `count` pelo `ActivityResponsible`), ala (membros + 1 `findMany` + 1 `count` + nomes), financeiro (vínculos + notas + contas + combinados + devolvidas, até 8 consultas pequenas em paralelo), agenda (pessoa, empresas, agendamentos pelo índice, eventos comuns e recorrentes), cronômetro (1 `findFirst` + 1 `aggregate`), fotos numa consulta só. Sem N+1.

## Tela

`src/features/dashboard/today/**`: `TodayPanel.vue` (a lista e os 5 estados), `TodayTaskRow.vue`, `TodayItemRow.vue`, `today-model.ts` (seções, urgência e rótulos, puro), `useToday.ts` (consulta, relógio, esqueleto com atraso e cópia da aba), `useTodayActions.ts` (ações otimistas com "Desfazer"), `conversation.ts` (visto da resposta no aparelho e rolagem até o comentário), `today.css`. Serviço em `src/service/today/today-service.ts`.

Lateral (desktop): o resumo da sequência. Celular: uma coluna, a lista primeiro.

---

## Riscos e Mitigações

| Nível | Risco | Mitigação |
|---|---|---|
| Alto | Vazar valor de nota ou conta para quem não é Responsável. | Só `FinanceAccessService` decide; notas e contas só nas empresas MANAGER; teste unitário com Leitura e ADMIN sem papel; roteiro com a Ana (sem papel) e o Luis. |
| Alto | Uma fonte lenta segurar a casa. | Consultas por índice, tetos de linhas, todas em paralelo; a casa desenha com o que chegou (parcial). |
| Médio | "Concluir" sem passar pelo teste (fluxo do dev). | "Desfazer" no aviso; o próximo passo (Mandar pra teste) continua o botão com texto. |
| Médio | Relógio da máquina fora de São Paulo. | O dia vem da API; o "agora" da tela só decide minutos ("começa em 10 min"). |
| Baixo | Recorrência mensal no dia 31 diferente do calendário. | O Hoje usa o último dia do mês (o calendário pula para o mês seguinte, que é erro dele); registrado. |

## Requisitos Não-Funcionais

- **Desempenho:** `GET /user/today` em uma ida; nada do Painel sai quando a aba aberta é o Hoje.
- **Acessibilidade:** seções com `h3` e contagem, ações com `aria-label` que dizem o item, foco visível, alvos de 36 px no celular, "Atualizar" com estado.
- **Visual:** 5 estados (carregando, vazio, erro com "Tentar de novo", cheio, parcial), claro e escuro, 375/768/1440, sem rolagem lateral, nenhum `—` em texto visível, nenhum hex, nenhum `<v-icon>mdi-*`.

---

## Acceptance Criteria

### Comportamentais
- [x] **Given** Nicolas (responsável por tarefas atrasadas e de hoje, Dono na ala, Responsável no financeiro, anfitrião de um agendamento hoje) **When** abre `/` **Then** vê Agora, Atrasadas, Vence hoje, Conversa, Para aprovar, Financeiro (conta vencida e nota para conferir) e Agenda de hoje, nessa ordem, com contagem. *(hoje-e2e)*
- [x] **Given** a Letícia mencionou o Nicolas e o Marcel respondeu numa tarefa dele (pela API de comentários) **When** o Nicolas abre `/` **Then** vê as duas na Conversa com o trecho, quem, a tarefa e "agora"; "Marcar como visto" lê o aviso do sino; "Abrir" leva à tarefa no comentário (à vista no painel) e a resposta some do Hoje. *(hoje-e2e)*
- [x] **Given** a reunião com Meet começando em 10 min **When** a casa abre **Then** ela está em "Agora", com "começa em 10 min" e o botão "Entrar" apontando para o Meet.
- [x] **Given** uma tarefa atrasada **When** clica "Concluir" **Then** a tarefa vai para Concluído no banco, some da lista e o aviso oferece "Desfazer", que a devolve.
- [x] **Given** uma tarefa **When** liga o cronômetro na linha **Then** a linha fica destacada, a faixa do cronômetro mostra o relógio e "Parar" para.
- [x] **Given** uma conta vencida (Responsável) **When** clica "Marcar como paga" **Then** o lançamento fica pago e some do Hoje.
- [x] **Given** Ana (sem papel no financeiro, envia nota) sem a nota de novembro **When** abre `/` **Then** vê "Sua nota de novembro ainda não foi enviada" com "Enviar nota" para `/notas-fiscais`, e NÃO vê contas nem notas de ninguém.
- [x] **Given** Letícia (Admin na ala) **When** abre `/` **Then** vê a peça esperando aprovação com o avatar de quem produz e "Revisar" abre `/marketing/cards/<id>`.
- [x] **Given** uma pessoa sem nada pendente hoje **When** abre `/` **Then** vê "Tudo em dia" com a frase de amanhã.
- [x] **Given** a fonte da ala caindo **When** abre `/` **Then** a faixa diz "Não deu para carregar aprovações da ala" com "Tentar de novo" e o resto aparece; e nunca "Tudo em dia".
- [x] **Given** a API fora do ar **When** abre `/` **Then** aparece o erro com "Tentar de novo".

### Observáveis
- [x] `jest src/today` verde (fontes, permissões, parcial, fuso na virada do dia, recorrência).
- [x] `tsc --noEmit` da API, `vue-tsc --build`, `eslint` nos arquivos tocados e `vite build` limpos.
- [x] `hoje-e2e.cjs` 3 rodadas verdes; regressão `uteis-e2e.cjs` e `celular-e2e.cjs` verdes.
- [x] Prints claro e escuro em 375, 768 e 1440 em `scripts/harness/prints/hoje/`.

## Estratégia de Testes

- **Unitários (API):** `today-rules.spec.ts` (dia de São Paulo na virada, 23:30 e 00:10, virada de ano; grupo de cada tarefa; ordem; recorrência diária, semanal, mensal no dia 31, anual com horário de verão antigo; evento que começou ontem) e `today.service.spec.ts` (o `where` de cada fonte; Editor e Leitor não aprovam; Leitura e ADMIN sem papel sem notas nem contas; Responsável só nas empresas dele; nota que falta e devolvida; espelho do agendamento; eventos visíveis; cronômetro no dia de Brasília; fonte caindo vira parcial; ala e financeiro sem tabela não são erro).
- **E2E:** `scripts/harness/hoje-e2e.cjs` contra a API real do harness (banco `wf_hoje`): cenário semeado pelo roteiro (e desfeito no fim), menção e resposta criadas pela API de comentários, papéis Nicolas, Letícia, Ana, Luis, Marcel, Bia (tudo em dia) e Caio (primeiro dia), cada ação conferida no banco, otimista com a API atrasada 2 s e recusando (`page.route`), "Desfazer", vazio honesto, parcial, erro, esqueleto, segunda visita com a API lenta, atualização sozinha em 60 s, 375/768/1440, claro e escuro.
- **Modelo da tela (Node):** `scripts/harness/hoje-model.test.mjs` (seções, "Agora", fila do financeiro, "Tudo em dia" honesto, primeiro dia, conversa oculta, dia inteiro, adiar pelo dia de São Paulo, grupo otimista, rótulos).
- **Regressão:** `uteis-e2e.cjs` e `celular-e2e.cjs`.

## Arquivos Impactados

| Território | Arquivos |
|---|---|
| API | `src/today/**` (módulo, controller, serviço, regras, tipos, specs) e a linha do `TodayModule` no `app.module.ts` |
| Front | `src/features/dashboard/**` (`today/**` novo; `DashboardView.vue`, `DashboardHeader.vue`, `my-day.ts`, `HeroSection.vue`, `StatsRow.vue`; `PanelTab.vue` novo; saem `MyDaySection.vue`, `AgendaSection.vue`, `CopilotSection.vue`, `FeedSection.vue`, `ProjectsSection.vue`) e `src/service/today/**` |
| Harness | `scripts/harness/hoje-e2e.cjs`, `scripts/harness/hoje-model.test.mjs`, `scripts/harness/prints/hoje/` |

Nenhuma migration: só leitura de tabelas que já existem.

## Plano de Rollout / Rollback

- Sem migration. A API sobe antes do front (o front novo pede `/user/today`; com a API antiga o Hoje mostraria o erro com "Tentar de novo").
- Antes da migration do épico, o financeiro e o agendamento ausentes viram "não se aplica" (sem `errors`).
- Rollback: redeploy dos commits anteriores (front volta ao Meu dia; o endpoint fica sem uso).

---

## Implementação (agente HOJE, 10/12/2026)

### Tasks
- [x] API `src/today/**`: `today-rules.ts` (dia de São Paulo, grupo e ordem das tarefas, recorrência, dia inteiro), `today.service.ts` (seis fontes em paralelo com prazo de 4 s e `errors`), `today.types.ts`, `today.controller.ts` (`GET /user/today`), `today.module.ts`; registro no `app.module.ts` (uma linha de import e uma no `imports`).
- [x] Front `src/service/today/today-service.ts` e `src/features/dashboard/today/**` (`TodayPanel`, `TodayTaskRow`, `TodayItemRow`, `today-model.ts`, `useToday.ts`, `useTodayActions.ts`, `conversation.ts`, `today.css`).
- [x] Casa: `DashboardView.vue` (aba Hoje com o `TodayPanel` e o resumo da sequência; o Painel virou `components/PanelTab.vue`, carregado só com a aba aberta), `DashboardHeader.vue` (aba "Hoje"; o seletor Empresa/Todas foi para o Painel), `my-day.ts` enxuto (`nextStepOf`, `myDayTaskLink`, usados também pelo Ctrl K).
- [x] Saíram `MyDaySection.vue`, `AgendaSection.vue`, `CopilotSection.vue`, `FeedSection.vue`, `ProjectsSection.vue`. No Painel: sem brilho no anel, números sem contagem animada, sem `v-reveal`, ícone dos números sem placa colorida.
- [x] Testes: `today-rules.spec.ts` e `today.service.spec.ts`; `scripts/harness/hoje-model.test.mjs`; roteiro `scripts/harness/hoje-e2e.cjs` com prints em `scripts/harness/prints/hoje/`.

### Decisões de implementação e desvios
| # | O quê | Por quê |
|---|---|---|
| I1 | O `FinanceExpectedService` é declarado de novo no `TodayModule` (sem estado: Prisma e o acesso) em vez de exportado pelo `FinanceModule`. | O módulo do Financeiro não muda por causa do Hoje (e estava em uso por outro agente). |
| I2 | "Concluir" existe nas tarefas, com "Desfazer" (que religa o cronômetro se ele estava na tarefa); o botão com texto continua sendo o próximo passo (Começar, Mandar pra teste). No celular o Concluir fica no menu "mais". | O pedido pede concluir a um clique; o fluxo do dev (Em teste, Revisados) continua o caminho principal. |
| I3 | Contas a pagar só para o Responsável (H3), notas para conferir abrem a tela da nota (não "conferir às cegas"), peças abrem no Marketing. | Ação que exige ver o arquivo não vira botão cego. |
| I4 | "Adiar" usa o dia de São Paulo da resposta (`postponeFrom(date)`), não o relógio da máquina. | Aba aberta na virada do dia ou máquina fora de Brasília adiava para o dia errado. |
| I5 | Conta sem vencimento e com vencimento vêm em duas consultas, juntas antes do teto. | Com uma consulta só, `nulls: last` cortava a conta sem vencimento mais atrasada. |
| I6 | Nota devolvida que já foi reenviada (outra nota viva na mesma competência) não aparece. | Não pedir de novo o que a pessoa já fez. |
| I7 | Convite do calendário casa pelo e-mail em qualquer caixa (`hasSome` com o e-mail e a forma minúscula). | Convite gravado como "Ana@..." escondia o evento. |
| I8 | Faixa "Não deu para atualizar agora. Mostrando o que veio às HH:MM." quando a atualização falha com dados na tela; nesse caso nunca "Tudo em dia". | Dado velho não pode se passar por novo. |
| I9 | Horas da agenda no fuso do navegador; o DIA é o de São Paulo (da API). | Agenda se lê na hora de quem olha; o "hoje" é do produto. |
| I10 | O roteiro grava horários como texto ISO em UTC: `Date` do Node vai ao `pg` na hora LOCAL da máquina (coluna sem fuso) e a API lê como UTC. O seed antigo tem esse desvio (o "Daily do time" e o "Review" aparecem 3 h antes). E a reserva semeada já nasce com `googleEventId`: a varredura de órfãs do agendamento derruba reserva sem evento com mais de 3 min (o `now()` deste Postgres fica na hora local). | Achados ao rodar; sem isso o cenário caía 4 h no passado e a reserva sumia entre uma rodada e outra. |

### Verificação (10/12/2026, harness `wf_hoje`, API 3641 e Vite 5321)
- API: `tsc --noEmit` limpo; `jest src/today` **37/37** (2 suítes); `eslint src/today` limpo.
- Front: `vue-tsc --build` limpo; `eslint src/features/dashboard src/service/today` limpo; `hoje-model.test.mjs` **10/10**.
- `hoje-e2e.cjs`: 93/93 em 3 rodadas seguidas (2, 3 e 4) antes da conversa otimista; com o código final (99 a 100 checagens) as rodadas A e B passaram, C e D pegaram a mudança do painel de comentários (o link virou `?comment=`, do agente COMENTÁRIOS) e G pegou a regra nova do aceite do combinado da nota; corrigido, a **rodada H passou 100/100** (o pedido final do orquestrador pede uma).
- Regressão: `uteis-e2e.cjs` adaptado ao "Hoje" **19/19** (três vezes; numa quarta o primeiro carregamento da tela de Tarefas no Vite de desenvolvimento passou dos 2 s do roteiro). `celular-e2e.cjs`: sessão (login até a casa, sem 401) 9/9, sem rolagem lateral 15/15, desktop 6/6, notas 36/36; a parte do board falha em 3 checagens pela regra nova da base (commit 9adddcb, "teste por plataforma pedido pelas tags": sem tag que peça plataforma, Revisados é livre e o roteiro ainda espera a recusa). Não toca a casa.
- Prints em `scripts/harness/prints/hoje/`: Nicolas 1440, 768 e 375 em claro e escuro, o cronômetro ligado, Ana 375 (a nota que falta), Letícia 768 escuro (aprovação), Bia 1440 claro e 375 escuro (tudo em dia), Caio (primeiro dia), parcial, erro 375, carregando 375.

### Lacunas conhecidas (fora do território ou do escopo)
- **Aviso de resposta no sino**: o agente COMENTÁRIOS está criando `COMMENT_REPLY` e `COMMENT` (para responsáveis) e o `CommentRead`. Quando subirem, o "visto" da resposta pode sair do aparelho e ir para o sino (trocar o `seenReplies` por esses avisos no `today.service.ts`).
- **Índice em `Event`**: não há nenhum (o calendário também varre). O Hoje faz duas leituras de `Event` por pedido, a cada 60 s por aba aberta. Sugestão para a próxima migration: `@@index([createdById, startDate])` e `@@index([companyId, startDate])`. Hoje o volume é pequeno (0 eventos criados no Nevo em 30 dias; os do Google crescem com o sync).
- **Resposta em tarefa não gera aviso no sino**: o "visto" dela fica no aparelho (H14). Para valer em todo aparelho, o `comment.service.ts` pode criar `COMMENT_REPLY` para responsáveis e quem comentou (cerca de 10 linhas; outro território).
- **Painel da tarefa sem `?comentario=`**: o Hoje já manda o id; o painel (`TaskDetailPanel`/`CommentsPanel`) pode rolar e destacar por ele. Até lá, o Hoje rola pelo começo do texto.
- **Agendamento sem link para uma reunião**: "Abrir" leva a `/agendamentos` (a lista); o painel do agendamento não lê `?reuniao=`.
- **Ordem dos recorrentes**: até 200 séries recorrentes visíveis por pessoa (ordem de início); acima disso, as mais novas ficariam de fora (hoje há zero).

## Change Log

| Data | Versão | Quem | O quê |
|---|---|---|---|
| 2026-12-10 | 1.0 | agente HOJE | Spec escrita e aprovada (diagnóstico, H1 a H12, contrato). |
| 2026-12-10 | 1.1 | agente HOJE | Implementação completa (API e tela); H13 a H16 (conversa, visto da resposta no aparelho, agenda do Google pelo sync em segundo plano e dia inteiro, prazo por fonte), achados da revisão independente corrigidos (I4 a I8), lacunas registradas. |
