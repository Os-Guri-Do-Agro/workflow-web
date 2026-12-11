# Spec: Financeiro num lugar só (o dinheiro do Marketing entra no livro da empresa)

**Status:** Aprovado (o dono liberou as decisões: "você decide"). Parte 1 em implementação.
**Autor:** Claude (Opus 5.5), orquestrador
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md`
**Revoga:** a decisão F13 de `02-financeiro-e-notas.md` ("Marketing no Financeiro" como área separada com a API da ala).

---

## Visão Geral

O Financeiro passa a ter um livro só. O gasto da ala Marketing vira lançamento da empresa da marca, com campanha, ativação, parceiro e card ligados. A área "Marketing" sai do menu e vira o filtro "Origem: Marketing" das mesmas telas. O menu do Financeiro cai de 9 para 6 itens. Configurações > Equipe ganha a visão por pessoa em todas as empresas, para quem cuida de várias.

## Motivação

Na primeira semana de uso, o Nicolas resumiu assim (10/12): "a parte de lançamento do marketing ficou confusa com o módulo financeiro... não se fundiu e acho que complicou em vez de ajudar... tá muito espalhado, mas tá bem completo".

A causa é concreta: `/financeiro/marketing` é um segundo financeiro inteiro, com Lançamentos, Recorrentes, Orçamento e Ano próprios. Ele lê outras tabelas (`MarketingExpense` e família), usa outro diálogo e segue outras regras de acesso, mas fica dentro do mesmo módulo. Quem abre o Financeiro vê duas versões de cada coisa.

O dado prova que fundir é o modelo certo: todo `MarketingExpense` já tem `companyId` obrigatório (a marca é uma empresa). Todo gasto de marketing já é gasto de uma empresa, só está guardado em outro lugar. Em produção, em 10/12, eram 4 gastos da ala, 0 recorrentes, 0 orçamentos e 0 lançamentos da empresa. É o momento mais barato para fundir.

## Research Findings (10/12, agente de pesquisa + orquestrador)

- **Modelos.** `MarketingExpense` (schema 2268) e `FinanceEntry` (3129) têm o mesmo núcleo: data, descrição, valor em centavos, categoria, status PLANNED/PAID, forma de pagamento, notas, lixeira por `deletedAt`, `recurringId` + `@@unique([recurringId, date])`.
  - Só marketing: `groupId`, `campaignId`, `activationId`, `cardId`, `partnerId`, `noInvoiceNeeded`, `sourceKey` (idempotência da Meta, `@@unique([groupId, sourceKey])`).
  - Só empresa: `kind`, `dueDate`, `paidAt`, `costCenter`, `fiscalNoteId`.
  - Nomes diferentes para a mesma coisa: `supplier`/`counterparty`, `invoiceNumber`/`documentNumber`.
- **Anexos.** `MarketingAsset.expenseId` (FK com cascade, schema 2040) é a única tabela fora da família que aponta para `MarketingExpense`. O financeiro da empresa usa `FinanceFile.entryId`.
- **Quem mais usa as tabelas da ala:**
  - campanhas (`campaigns.service.ts:198, 655, 713-729`);
  - ativações (`activations.service.ts:162, 238, 287`);
  - orçamentos de fornecedor, que criam PLANNED (`quotes.service.ts:287-300`);
  - Meta Ads (`social-metrics.service.ts`, cron 06:20, categoria "Tráfego pago");
  - resumo diário (`notify-digest.service.ts:333`);
  - lixeira (`trash.service.ts`, várias leituras e expurgo às 03:00);
  - arquivos (`marketing-files.service.ts:462`);
  - Visão geral do Financeiro (`finance-reports.service.ts:322`, `marketingTotals`).
- **Acesso hoje:**
  - ala: `canSeeFinance` (Visualizador vê por padrão), EDITOR cria e edita, ADMIN mexe em orçamento, apagar segue `canDelete`;
  - empresa: `FinanceMember` MANAGER/VIEWER.
- **Testes:** cerca de 59 no `marketing/finance`, mais referências em campanhas, ativações, orçamentos de fornecedor, social e lixeira. No harness: `marketing-finance-e2e.cjs` (1162 linhas) e os do financeiro.
- **Orçamento.** `MarketingBudget` e `FinanceBudget` têm a mesma forma, mas o `category ""` (total do mês) significa coisas diferentes: teto de marketing da marca de um lado, teto da empresa do outro. Fundir na mesma chave única quebraria um dos dois.

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| U1 | **Um livro só: `FinanceEntry`.** Gasto da ala é `FinanceEntry` `EXPENSE` da empresa da marca, com `marketingGroupId` preenchido e os vínculos (`campaignId`, `activationId`, `cardId`, `partnerId`, `noInvoiceNeeded`, `sourceKey`). `supplier` vira `counterparty` e `invoiceNumber` vira `documentNumber`. | É o que o dado já é. Um diálogo, uma lista, uma lixeira, um relatório. |
| U2 | **Recorrente também funde:** `FinanceRecurring` ganha `marketingGroupId`. | A regra gera lançamento: precisa gerar no livro único. |
| U3 | **Orçamento NÃO funde no armazenamento.** `MarketingBudget` continua, e a tela de Orçamento mostra, nas empresas que são marca, o bloco "Marketing" (orçado da ala x realizado dos lançamentos de marketing). | O total do mês tem dois sentidos diferentes (ver Research). Mesma tela, chaves separadas. |
| U4 | **Ids preservados na cópia.** Cada `MarketingExpense`/`MarketingRecurringExpense` vira `FinanceEntry`/`FinanceRecurring` com o MESMO id. | `MarketingAsset.expenseId`, links e histórico continuam valendo sem remapear. |
| U5 | **Expandir e depois contrair.** Esta spec só ACRESCENTA. As tabelas da ala ficam congeladas (sem escrita do código novo) por 1 semana, para permitir voltar. A remoção (contrair) é uma spec separada. | Volta segura e migration aditiva antes do deploy (D13 do épico). |
| U6 | **Cópia por script idempotente, rodado duas vezes:** `workflow-api/scripts/finance-merge-marketing.mjs` (`--dry-run`), com upsert pelo id. Roda antes do deploy e de novo logo depois, para pegar o que o código antigo gravou no intervalo. Confere contagem e soma por mês e marca antes e depois. | Migration SQL roda uma vez só; a janela entre migration e deploy perderia gasto. |
| U7 | **FK de `MarketingAsset.expenseId` sai na expansão** (validação no código) e volta apontando para `FinanceEntry` na contração. | Assim, se o código voltar à versão anterior, ele ainda grava anexo de gasto da ala. |
| U8 | **Acesso ao lançamento de marketing (união):** lê quem tem papel no financeiro da empresa (MANAGER/VIEWER) OU quem vê o financeiro da ala daquele grupo e daquela marca (`canSeeFinance` + `brandIds`). Edita o MANAGER da empresa ou o EDITOR+ da ala (apagar segue o `canDelete` da ala). Lançamento sem `marketingGroupId` segue só a regra da empresa. Quem lança pela ala sempre cria lançamento de marketing. | Ninguém perde o que já via. O dono do dinheiro (MANAGER) vê e corrige tudo da empresa. |
| U9 | **API da ala vira fachada** (`/marketing/g/:groupId/finance/*` lê e grava `FinanceEntry` filtrado por grupo), com o mesmo contrato. Campanhas, ativações, orçamentos de fornecedor, Meta e lixeira passam a usar o livro único. | O resto da ala não muda de contrato. |
| U10 | **`/finance/entries` aceita o acesso da ala:** o escopo vira papéis da empresa ∪ pares (grupo, marca) da ala. Para o par só da ala, a lista vem só com lançamentos de marketing. Cada linha traz `marketing: { groupId, campaign, activation, partner, card, noInvoiceNeeded, fromMeta } \| null`. | Uma tela para os dois públicos. |
| U11 | **Menu enxuto (9 para 6 itens):**<br>• Visão geral;<br>• Lançamentos, com as abas Lançamentos e Recorrentes;<br>• Orçamento, com as abas Mês e Ano;<br>• Notas fiscais;<br>• Horas por empresa;<br>• Configurações.<br>Em Pessoal fica "Minhas notas fiscais". "Marketing" sai: `/financeiro/marketing` redireciona para `/financeiro/lancamentos?origem=marketing` (com `grupo`, `mes` e `marca` traduzidos), e as rotas `/financeiro/recorrentes` e `/financeiro/ano` viram as abas. | O "espalhado" era duplicação mais item demais. |
| U12 | **Equipe por pessoa:** Configurações > Equipe ganha "Todas as empresas", uma tabela de pessoas x empresas com o papel de cada uma, editável onde a pessoa pode mexer (MANAGER, ou ADMIN só nos papéis, D18 do épico). | O Nicolas definiu 7 empresas uma a uma em 10/12, e foi aí que se trancou fora da EMMI. |
| U13 | **Diálogo único de lançamento:** o `EntryDialog` ganha a seção "Marketing" (campanha, ativação, parceiro, card, "não precisa de nota") quando a empresa é marca de um grupo e a pessoa pode. Lançamento vindo da Meta mostra a origem e não muda valor nem data. | Um jeito de lançar, com o que a ala precisa. |
| U14 | **Categorias:** o lançamento de marketing usa as categorias da ala (configuração do grupo) e o da empresa usa as da empresa. A lista de filtros da tela junta as duas. "Tráfego pago" continua exigida pela importação da Meta. | Não força a empresa a ter as categorias da ala nem o contrário. |

## Partes (cada uma sai sozinha)

### Parte 1: menu enxuto e equipe por pessoa (só front e uma rota de leitura)

- **T1.1** Lançamentos com as abas Lançamentos e Recorrentes. `/financeiro/recorrentes` redireciona para `/financeiro/lancamentos?aba=recorrentes`.
- **T1.2** Orçamento com as abas Mês e Ano. `/financeiro/ano` redireciona para `/financeiro/orcamento?aba=ano`.
- **T1.3** O catálogo do menu tira Recorrentes e Ano. Os atalhos da paleta (Ctrl K) seguem achando "Recorrentes" e "Ano" pelas abas.
- **T1.4** API `GET /finance/team`: as empresas em que a pessoa mexe na equipe (MANAGER ou ADMIN), com os membros e o papel de cada um. Valor combinado só onde ela é MANAGER.
- **T1.5** Configurações > Equipe com o seletor "Uma empresa | Todas as empresas". "Todas" mostra a tabela pessoas x empresas: cada célula é o seletor de papel (mesmo `PUT /finance/c/:id/members/:userId`), otimista com volta no erro, e a regra do último Responsável aparece na célula.
- **T1.6** Checkbox e radio com o mesmo desenho no app inteiro (`styles/controls.css`). Já feito em 10/12.

### Parte 2: livro único

- **T2.1** Schema (expansão), migration `2026121X_financeiro_um_lugar_so`:
  - `FinanceEntry`: `marketingGroupId`, `campaignId`, `activationId`, `cardId`, `partnerId` (FKs com `onDelete: SetNull`), `noInvoiceNeeded Boolean @default(false)`, `sourceKey`, `@@unique([marketingGroupId, sourceKey])` e `@@index([marketingGroupId, date])`;
  - `FinanceRecurring`: `marketingGroupId`;
  - tira a FK de `MarketingAsset.expenseId` (U7).
  - Prova no harness: schema base + migration = schema novo.
- **T2.2** Script `scripts/finance-merge-marketing.mjs` (U6), com relatório por grupo, marca e mês: contagem e soma antes e depois. `--dry-run` por padrão.
- **T2.3** Serviço de acesso: `FinanceAccessService.entryScope(userId)` devolve as empresas da pessoa e os pares (grupo, marca) da ala. Cada leitura e escrita de lançamento e recorrente passa pela regra U8.
- **T2.4** `marketing/finance/*` vira fachada sobre `FinanceEntry`/`FinanceRecurring` (U9), mantendo contrato e testes. As exportações (xlsx, zip, pdf) leem do livro único.
- **T2.5** Campanhas, ativações, orçamentos de fornecedor, Meta (`sourceKey`), resumo diário, lixeira e arquivos da ala trocam `marketingExpense`/`marketingRecurringExpense` por `financeEntry`/`financeRecurring` com `marketingGroupId`.
- **T2.6** `finance-reports`: some o `marketingTotals` à parte. Marketing é `marketingGroupId != null` no mesmo livro, e a Visão geral mostra "Marketing no mês por marca" a partir dele.
- **T2.7** Front:
  - Lançamentos com filtro "Origem" (Todas, Marketing, Notas fiscais, Manual) e o selo da campanha na linha;
  - `EntryDialog` com a seção Marketing (U13);
  - anexos mostram `FinanceFile` e `MarketingAsset` juntos;
  - Orçamento com o bloco Marketing nas marcas (U3);
  - `/financeiro/marketing` redireciona (U11) e `FinanceMarketingView.vue` sai.
- **T2.8** Quem só tem a ala: o modo Financeiro mostra Visão geral, Lançamentos e Orçamento já filtrados no Marketing (mesmas telas, sem Notas nem Configurações).
- **Front de T2.7 e T2.8 feito em 10/12** (LIVRO-FRONT): `ledger-scope.ts` (empresas com papel + marcas da ala), filtro Origem e chips da ala em Lançamentos, selo na linha, ações pelo `canEdit`/`canDelete` da linha, `EntryMarketingFields.vue` no `EntryDialog` e o interruptor no `RecurringDialog`, notas da ala nos anexos, `BudgetMarketingBlock.vue` no Orçamento, "Marketing no mês por marca" na Visão geral, redirecionamento (`marketingAreaRedirect`) e "Abrir no Financeiro" na campanha e na ativação. Saíram `FinanceMarketingView.vue` e as abas da ala que só ela usava (`FinanceExpensesTab`, `FinanceExpenseDialog`, `FinanceRecurringTab`, `FinanceRecurringDialog`, `FinanceYearTab`); `FinanceBudgetTab` ficou (é o bloco Marketing).

### Parte 3 (spec separada, depois de 1 semana estável): contrair

Apagar `MarketingExpense`, `MarketingRecurringExpense` e o código morto. Pôr a FK de `MarketingAsset.expenseId` apontando para `FinanceEntry`.

## Riscos e Mitigações

| Risco | Nível | Mitigação |
|---|---|---|
| Gasto gravado pelo código antigo entre a migration e o deploy se perde | Alto | U6: o script roda antes E depois do deploy (upsert pelo id), e o relatório confere contagem e soma. |
| Lançamento de marketing duplicado nos totais (uma vez como empresa, outra como ala) | Alto | T2.6 tira o `marketingTotals` à parte. Teste de soma: Visão geral = soma do livro. |
| Visualizador da ala passa a ver lançamento da empresa que não é de marketing | Alto | U8: o par da ala só abre linha com `marketingGroupId` do grupo e marca da pessoa. Matriz HTTP com as personas da ala e da empresa. |
| Importação da Meta duplica gasto | Médio | `@@unique([marketingGroupId, sourceKey])` + teste que roda a importação 2 vezes. |
| Voltar o código depois da cópia | Médio | U5/U7: tabelas antigas intactas e FK do anexo fora. O que a versão nova gravou é copiado de volta por `--reverse` do mesmo script (só a janela). |
| Roteiro `marketing-finance-e2e` grande quebra inteiro | Médio | Reescrever para a tela única na Parte 2, com o mesmo roteiro de negócio (lançar, aprovar, Meta, lixeira, exportar). |

## Acceptance Criteria

### Parte 1
- [x] O menu do Financeiro tem 6 itens. Recorrentes e Ano abrem como abas, e os links antigos levam para as abas. _(menu: `nav-catalog.test.mjs`)_
- [ ] Em Configurações > Equipe > Todas as empresas, quem cuida de várias empresas muda o papel de qualquer pessoa em qualquer empresa sem trocar de tela. O último Responsável não sai, e a célula explica o porquê.
- [ ] Admin sem ser Responsável vê só os papéis (sem valores) nas empresas dele, inclusive na visão "Todas".

### Parte 2
- [ ] Depois da cópia, a contagem e a soma por grupo, marca e mês em `FinanceEntry` (marketing) batem com as de `MarketingExpense`. Conferido por SQL de leitura em produção.
- [ ] Um gasto lançado pela ala aparece em Lançamentos do Financeiro da empresa da marca, com o selo da campanha. Um lançamento com campanha feito no Financeiro aparece na campanha, na ala. _(tela feita; prova em `marketing-finance-e2e.cjs`, falta rodar)_
- [ ] O Visualizador da ala não vê lançamento da empresa sem `marketingGroupId` (404 na API, ausente na lista). _(API e tela em `marketing-finance-e2e.cjs`, falta rodar)_
- [ ] A importação da Meta rodada duas vezes não duplica.
- [ ] A Visão geral soma o mês uma vez só (sem o bloco da ala somado de novo). _(tela: o quadro é recorte de `summary.marketing`; prova em `finance-e2e.cjs` e `marketing-finance-e2e.cjs`, falta rodar)_
- [x] `/financeiro/marketing?mes=2026-11&grupo=X` abre Lançamentos de novembro filtrado em Marketing do grupo X. _(`financeiro-lancamentos.test.mjs`; tela em `marketing-finance-e2e.cjs`)_
- [ ] API: `npm test` e `tsc --noEmit` limpos. Front: `vue-tsc --build` e `vite build` limpos. Roteiros `finance-e2e`, `finance-api-e2e` e `marketing-finance-e2e` (reescrito) verdes.

## Estratégia de Testes

- **API:** a matriz HTTP do financeiro ganha as personas da ala (Dono, Editor e Visualizador de um grupo, com e sem a marca). Os testes da fachada da ala passam a rodar sobre `FinanceEntry`. Há teste do script de cópia em banco do harness (antes e depois, idempotente, `--reverse`).
- **Harness:** `finance-e2e` (menu de 6, abas, equipe "Todas") e `marketing-finance-e2e` reescrito na tela única. A prova da migration compara catálogos.

## Plano de Rollout / Rollback

1. **Parte 1:** deploy normal (front, mais a rota `GET /finance/team` na API). Volta: reverter os commits.
2. **Parte 2:**
   1. migration aditiva;
   2. script `--dry-run`, depois real;
   3. deploy da API;
   4. script de novo (janela);
   5. deploy do front;
   6. SQL de conferência.

   Volta: o deploy anterior da API e do front, e `--reverse` para a janela. As tabelas antigas não foram tocadas.
3. **Parte 3:** só depois de 1 semana sem volta.

## Change Log

- 2026-12-10, v1.0: criada a partir da conversa com o Nicolas (fusão, menu, equipe por pessoa, checkbox). Revoga a F13 da spec 02.
- 2026-12-10, v1.1: front da Parte 2 (T2.7 e T2.8): tela única com origem, selo, seção Marketing no diálogo, bloco Marketing no Orçamento, quem só tem a ala nas mesmas telas; `/financeiro/marketing` só redireciona e o menu ficou com 6. `marketing-finance-e2e.cjs` reescrito para a tela única.
- 2026-12-10, v1.2 (acabamento, só front): voltaram os confortos da aba antiga da ala. Lançamento rápido em Lançamentos (Enter grava, otimista, destino pela regra U8); nota solta na linha ou "Anexar nota" (nota da ala no marketing de quem edita na ala, anexo do financeiro no resto; o "sem nota" sai na hora); "Lançar pendentes do mês" nos Recorrentes só para as regras do Marketing (a API do Financeiro não tem rota de gerar; usa a da ala, que lança como pago o que vence até hoje); o `MarketingOnlyShell` ganhou o menu do Financeiro (Visão geral, Lançamentos e Orçamento) pelo catálogo. Checks novos em `marketing-finance-e2e.cjs` (falta rodar).
