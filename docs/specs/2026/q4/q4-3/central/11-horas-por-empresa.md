# Spec: Horas por empresa no Financeiro

**Status:** Aprovado
**Autor:** Claude (Opus 5.5), agente HORAS, a pedido do orquestrador
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` · depende de `02-financeiro-e-notas.md` (papéis, `expectedAmountCents`, lançamentos) e segue `09-experiencia.md`

---

## Visão Geral

Uma tela no modo Financeiro (`/financeiro/horas`, rota `finance-hours`) que responde "quanto cada empresa consome do time": horas do cronômetro por mês, empresa e pessoa, comparação com o mês anterior, as tarefas que mais tomaram tempo e, para quem é Responsável, o custo estimado de pessoas por empresa (valor combinado de cada pessoa rateado pelas horas dela), com o que ficou de fora da conta, planilha do mês e um "Lançar no financeiro" opcional e idempotente.

## Motivação

O cronômetro é usado todo dia (cerca de 818 h em 60 dias, divididas entre PetJourney, Marketing, design, Sentia e EMMI), mas hoje o dono não tem como ver quanto cada empresa consome do time nem quanto isso custa. O Meu tempo mostra as horas de cada pessoa; a Equipe do financeiro guarda o valor combinado de quem envia nota. Juntar os dois responde a pergunta sem planilha à parte.

---

## Research Findings

- **Horas:** `TimeEntry` (`userId`, `companyId?`, `activityId?`, `startedAt`, `endedAt?`, `durationSec?`), índices `(userId, startedAt)` e `(companyId, startedAt)`. Aberta = `endedAt` nulo; o corte de esquecido usa `AUTO_STOP_SEC` de 12 h (`time-tracking.service.ts`). O `/time/summary` do Meu tempo conta a entrada inteira no dia em que começou e ignora as abertas.
- **Acesso e valor combinado:** `FinanceAccessService.links()` (único export do `FinanceModule`) dá o papel por empresa com vínculo vivo. `FinanceMember.expectedAmountCents` é por empresa e pessoa, só para MANAGER; a tela da Equipe só mostra o valor com "envia nota" ligado.
- **Planilha:** `buildXlsx` (`marketing/finance/export/xlsx.ts`), função pura, reaproveitada sem dependência nova.
- **Lançamento:** `FinanceEntry` sem chave de origem; idempotência possível por `documentNumber` + `pg_advisory_xact_lock` (padrão do `booking`). "Vencido" = `PLANNED` com `dueDate` (ou `date`) antes de hoje, o que entra no resumo diário dos Responsáveis.
- **Tela:** peças do módulo (`FinancePage`, `PeriodNav`, `LoadError`, `useMonthParam`, `fm-*`, `mk-*`), `MonthBars` como modelo do gráfico em SVG próprio, cartões abaixo de 900 px (`useCompactViewport`).

---

## Decisões

| # | Decisão |
|---|---|
| H1 | **Quem vê horas:** as horas de uma empresa aparecem para quem tem papel (Responsável ou Leitura) no financeiro DELA. As próprias horas aparecem sempre, em toda empresa (marcada "Só as suas horas") e sem empresa. Sem papel em empresa nenhuma: a API responde 404 e a tela mostra quem tem acesso (como as outras do módulo). |
| H2 | **Mês de São Paulo, entrada dividida na virada.** A janela é `[dia 1 00:00, dia 1 do mês seguinte 00:00)` no fuso de São Paulo (calculado pelo `Intl`, à prova de horário de verão). Entrada que atravessa a meia-noite do último dia fica com a parte de cada mês. Diferença conhecida do Meu tempo (que conta a entrada inteira no dia em que começou): só aparece nessas entradas de virada. |
| H3 | **Cronômetro aberto conta até agora**, com o teto de 12 h do corte automático (esquecido não infla o mês), e a tela diz quanto entrou assim. |
| H4 | **Custo estimado = valor combinado rateado por horas.** Para cada pessoa: o valor combinado (soma das empresas em que o viewer é Responsável, com "envia nota" ligado, valor maior que zero e a pessoa ainda na empresa) é dividido por maior resto entre TODAS as empresas em que ela registrou horas no mês (e "sem empresa"). Cada empresa recebe a sua parte; a soma das partes fecha o valor ao centavo. Ex.: Ana combinou R$ 6.000 e fez 70% das horas na PetJourney: R$ 4.200 ficam na PetJourney. |
| H5 | **O que falta aparece com o motivo:** pessoa com horas e sem valor ("envia nota sem valor combinado", com link para a Equipe; ou "não envia nota"); horas sem empresa (o valor correspondente fica em "Sem empresa", não vai para nenhuma); valor de quem não registrou horas no mês ("Sem horas no mês"); parte em empresas em que o viewer não tem papel ("Outras empresas", somadas e SEM o nome). |
| H6 | **A Leitura não vê custo nenhum, nem o total por empresa.** Com 1 a 3 pessoas por empresa, o total da empresa revela o valor de cada pessoa, e como o valor combinado não tem histórico, totais de meses diferentes formam um sistema que se resolve. O valor combinado é só do Responsável (spec 02, F2). A resposta da API para a Leitura vem com `cost: null` e a planilha sem a aba de custo. |
| H7 | **O valor combinado é o de hoje** (o Nevo não guarda histórico): mudar o combinado muda a conta dos meses anteriores. A tela diz isso na explicação da conta. |
| H8 | **Cor da empresa:** 6 vagas das tags (`--tag-blue`, `orange`, `purple`, `green`, `indigo`, `pink`, nessa ordem), validadas com o validador de paleta (claridade, croma, contraste e separação para daltonismo entre vizinhos, adjacente ΔE 8,8 no pior par) nos dois temas; no escuro com 15% da superfície por cima, como o `MonthBars`. Vermelho e âmbar ficam de fora (são sinal de erro e atraso). A cor segue a empresa (`colorIndex` = ordem alfabética das empresas do gráfico), nunca a posição no mês; da 7ª em diante, "Outras" em cinza. "Sem empresa" é hachurado. |
| H9 | **A tela mostra todas as empresas que a pessoa pode ver**, sem os chips de empresa das outras telas: a pergunta é como as horas se dividem entre elas, e filtrar quebraria a leitura do rateio. |
| H10 | **"Lançar no financeiro" (Responsável):** um lançamento de saída `PLANNED` por empresa e mês, na categoria do pagamento de nota da empresa (`noteCategory`, padrão "Pessoas e prestadores"), `date` = último dia do mês, `dueDate` = último dia do mês seguinte e nunca antes de 30 dias a partir de hoje (lançar mês antigo não nasce vencido nem entra no resumo diário como atrasado), contraparte "Rateio de horas do time", `documentNumber` `HORAS-AAAA-MM` (a marca), descrição e observação sem nome nem valor de pessoa (a Leitura vê o lançamento). Confirmação lista as empresas (marcáveis), com aviso de que a Leitura vê o valor de cada lançamento e de que o pagamento das notas já entra no caixa de quem recebe a nota. |
| H11 | **Idempotente:** decisão sob `pg_advisory_xact_lock('finance-hours:<empresa>:<mês>')`, todas as empresas numa transação, travas em ordem fixa. Sem lançamento: cria. A pagar com outro valor: atualiza o valor. Na lixeira: volta da lixeira com o valor de agora (restaurar o antigo depois duplicaria). Pago: não mexe. Igual: nada muda. |
| H12 | **Desfazer** (aviso de 6 s): o criado sai de vez (nasceu agora), o atualizado volta ao valor de antes, o que voltou da lixeira volta para a lixeira. Só mexe em lançamento com a marca do mês, a pagar, sem anexo novo, de empresa em que a pessoa é Responsável; o resto vai em `skipped` com a frase. Leitura: 403; sem papel: 404. |
| H13 | **Sem schema novo.** Módulo próprio `FinanceHoursModule` que importa o `FinanceModule` (só o `FinanceAccessService`); o histórico do lançamento é gravado em `FinanceLog` direto (mesmo formato do `FinanceLogService`, que não é exportado). |

---

## Contrato da API (`workflow-api/src/finance-hours/**`)

JWT; sem `CompanyRoleGuard` (acesso pelo papel no financeiro, conferido no banco). `FinanceSchemaInterceptor` do módulo: 503 em PT-BR sem as tabelas.

- `GET /finance/hours?month=AAAA-MM` (padrão: o mês de São Paulo) então `HoursReport`:
  `{ month, previousMonth, timeZone, generatedAt, totals: { seconds, previousSeconds, openSeconds, people }, companies: { companyId, name, role: 'MANAGER'|'VIEWER'|null, scope: 'all'|'own', colorIndex, seconds, previousSeconds, openSeconds, people, topTasks: { activityId|null, title, seconds }[] (até 5), otherTasksSeconds, tasksCount }[], noCompany: { seconds, previousSeconds } | null (só as suas), people: { userId, name, isMe, seconds, previousSeconds, byCompany: { companyId, seconds }[], noCompanySeconds (só na sua linha) }[], series: { month, total, byCompany, noCompanySeconds }[] (6 meses), cost: HoursCost | null }`.
  `HoursCost` (só com papel de Responsável em alguma empresa) = `{ amountCents, allocatedCents, otherCompaniesCents, noCompanyCents, noHoursCents, companies: { companyId, cents, seconds, people, launch: { entryId, status: 'NONE'|'PLANNED'|'PAID'|'TRASHED', amountCents, upToDate } | null }[], people: { userId, name, isMe, amountCents, sources: { companyId, companyName, cents }[], totalSeconds, byCompany: { companyId, seconds, cents }[], otherCompanies: { seconds, cents }, noCompany: { seconds, cents }, unallocatedCents }[], withoutAmount: { userId, name, isMe, seconds, reason: 'NO_AMOUNT'|'NOT_INVOICING' }[] }`. Invariante: `allocatedCents + otherCompaniesCents + noCompanyCents + noHoursCents = amountCents`.
  Erros: mês inválido 400; sem papel 404.
- `GET /finance/hours/export.xlsx?month=` então planilha (abas Empresas, Pessoas, Tarefas e, só para o Responsável, Custo estimado). Horas em número decimal.
- `POST /finance/hours/launch` `{ month, companyIds[] (1 a 50) }` então `{ month, items: { companyId, companyName, entryId, action: 'created'|'updated'|'restored'|'unchanged'|'paid'|'empty', amountCents, previous: { amountCents, trashed } | null }[] }`. Leitura 403; empresa sem papel 404.
- `POST /finance/hours/launch/undo` `{ month, items: { entryId, previous }[] }` então `{ done, skipped: { entryId, reason }[] }`.

## Tela (`work-flow`)

`views/FinanceHoursView.vue` (rota `finance-hours`, guarda `ledger`), `components/hours/` (`HoursStackedBars`, `HoursCompanyTable`, `HoursCostPanel`, `HoursPeopleMatrix`, `HoursTopTasks`, `HoursLaunchDialog`, `useFinanceHours.ts`, `hours-format.ts`, `hours.css`) e `service/finance/finance-hours.ts`. Chave do Vue Query `['finance', 'hours', mês]` (entra no `invalidateFinance`); lançar e desfazer invalidam `['finance']`. O mês anterior e o seguinte (até o atual) são pré-carregados (X4); esqueleto só depois de 200 ms (X5); retorno de toque nos botões (X1); Desfazer em vez de pergunta para o que volta (X3), com confirmação só para lançar (mexe no caixa que a Leitura vê).

Ordem: números do mês (Horas, Pessoas, Empresas, e Custo de pessoas para o Responsável ou Média por pessoa para a Leitura), 6 meses empilhados por empresa (legenda, dica, "Ver em tabela", clique abre o mês), Empresas (horas, parte do mês, diferença sobre o mês anterior, pessoas, custo e "No financeiro"), Custo estimado por pessoa (como a conta é feita, de onde vem cada valor, o que falta), Pessoas x empresas (com barra empilhada), Tarefas que mais tomaram tempo. Cartões abaixo de 900 px.

Menu: item `fin-hours` ("Horas por empresa", grupo Financeiro, modo `finance`, `can` = papel em alguma empresa) no `config/nav-catalog.ts`.

---

## Riscos e Mitigações

| Nível | Risco | Mitigação |
|---|---|---|
| Alto | Vazar o valor combinado (salário) a quem não deve. | `cost: null` para quem não é Responsável (inclusive na planilha); valor só das empresas em que o viewer é Responsável; empresa sem papel aparece só somada em "Outras empresas", sem nome; texto do lançamento sem pessoa; testes unitários e roteiro conferem que nenhum valor aparece para a Leitura. |
| Médio | Arredondamento que não fecha a soma. | Maior resto por pessoa; totais da empresa somam inteiros; invariante testada (unitário e roteiro). |
| Médio | Mês errado por fuso (UTC x São Paulo). | Janela pelo `Intl` em São Paulo; testes da virada (23:00 do dia 30, 21:30 que já é dezembro em UTC, ano com horário de verão). |
| Médio | Lançamento duplicado ou nascendo vencido. | Marca + trava por empresa e mês na transação; vencimento no futuro; testes de dois cliques juntos. |
| Baixo | Dois Responsáveis com conjuntos diferentes de empresas veem custos diferentes. | Cada um vê o custo pelos valores que enxerga; o lançamento guarda o valor de quem lançou por último (histórico diz quem). |

## Acceptance Criteria

- [x] **Given** Ana com R$ 6.000 combinados na PetJourney e 70% das horas lá **When** o Responsável abre o mês **Then** R$ 4.200 ficam na PetJourney e o resto nas outras empresas, fechando o valor. _(unitário + `horas-e2e.cjs`, conta conferida por fora)_
- [x] **Given** a Leitura da PetJourney **When** abre a tela ou baixa a planilha **Then** vê as horas da PetJourney e as próprias, e nenhum R$ nem a aba de custo. _(API e tela)_
- [x] **Given** quem não tem papel no financeiro **When** chama a API ou abre a tela **Then** 404 e o aviso de quem tem acesso, sem item no menu.
- [x] **Given** entrada de 23:00 do último dia até 01:00 **When** se olha cada mês **Then** 1 h em cada um.
- [x] **Given** cronômetro aberto **When** se olha o mês corrente **Then** entra até agora (teto 12 h) e a tela avisa.
- [x] **Given** o Responsável **When** lança, lança de novo, ou dois cliques juntos **Then** um lançamento a pagar por empresa e mês, sem duplicar; Desfazer devolve o estado anterior.
- [x] **Given** a API fora **When** abre a tela **Then** "Tentar de novo" que volta a funcionar.
- [x] 375 px sem rolagem lateral, cartões e alvos de 44 px.

## Estratégia de Testes

- **Unitários** (`workflow-api/src/finance-hours/*.spec.ts`, 36): fuso e virada do mês, entrada aberta e teto, rateio por maior resto (soma fecha, empate), relatório (visibilidade, só as suas, sem empresa, aberto), custo (exemplo da Ana, soma fecha com outras/sem empresa/sem horas, sem valor com motivo, Leitura sem custo), permissões pelo `FinanceAccessService` real sobre um banco em memória (sem papel 404, ex-membro, Leitura, valor só das empresas do Responsável, "envia nota" desligado), planilha sem aba de custo para a Leitura, lançar (cria, de novo, dois juntos, atualiza, pago, lixeira, Leitura 403, empresa sem papel 404) e desfazer.
- **E2E:** `work-flow/scripts/harness/horas-e2e.cjs` (semeia 6 meses de cronômetro em 4 empresas e 5 pessoas, papéis pelo fluxo da API; partes api, tela, leitura, papel, erro, celular, prints) com prints em `scripts/harness/prints/horas/`.

## Arquivos

| Território | Arquivos |
|---|---|
| API (novos) | `workflow-api/src/finance-hours/` (`finance-hours.module.ts`, `.controller.ts`, `.service.ts`, `-launch.service.ts`, `-rules.ts`, `-export.ts`, `.dto.ts`, specs e `testing/fake-db.helper-spec.ts`) |
| Tela (novos) | `work-flow/src/features/finance/views/FinanceHoursView.vue`, `src/features/finance/components/hours/**`, `src/service/finance/finance-hours.ts`, `scripts/harness/horas-e2e.cjs` |
| Linhas em arquivos de outros | `workflow-api/src/app.module.ts` (import e registro do `FinanceHoursModule`); `src/features/finance/routes.ts` (rota `finance-hours`); `src/config/nav-catalog.ts` (item `fin-hours`) |

## Follow-ups

- `scripts/harness/nav-catalog.test.mjs` (dono: Modos) lista os itens do modo Financeiro: acrescentar "Horas por empresa" depois de "Ano" nas linhas da Responsável e da Leitura.
- Histórico do valor combinado (valor por mês) deixaria a conta de meses passados fiel ao combinado da época.

## Change Log

| Data | Quem | O quê |
|---|---|---|
| 2026-12-10 | Agente HORAS | Spec aprovada pelo orquestrador e implementada (API, tela, roteiro). |
