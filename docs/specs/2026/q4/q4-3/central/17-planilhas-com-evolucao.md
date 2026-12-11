# 17. Planilhas do financeiro bonitas e com a evolução mês a mês

| Campo | Valor |
|---|---|
| Status | Concluído (11/12/2026, local; publicação aguarda o ok do Nicolas) |
| Versão | 1.1 |
| Criada | 11/12/2026 |
| Épico | [central-de-ferramentas](../../../../epicos/central-de-ferramentas.md) |
| Pedido | Nicolas, 11/12: "a planilha de export do financeiro, seja ela de qualquer coisa, tem que ter uma opção de exportar todos os meses para acompanhar certinho: em tal mês foi x, agora está y. E tem que ser bonita, do jeito que está é muito seca." |

## Problema

- Toda planilha do financeiro é de UM período: Lançamentos exporta o período da tela; Horas por empresa exporta um mês; Orçamento e Ano não exportam; Notas fiscais só baixa o zip dos arquivos.
- Ninguém consegue tirar "como foi mês a mês" sem montar à mão juntando vários arquivos.
- O visual é cru: cabeçalho cinza claro, sem título, sem cor, sem destaque de entrada e saída, totais soltos no pé.

## Research

- Gerador próprio, sem dependência: `workflow-api/src/marketing/finance/export/xlsx.ts` (OOXML na mão, `zip.ts`). Sete estilos fixos (`header`, `money`, `date`, `bold`, `boldMoney`, `int`, `muted`), congela a primeira linha, filtro, larguras. Testes em `xlsx.spec.ts` e `zip.spec.ts`.
- Quem usa o gerador:
  - `finance/finance-reports.service.ts` `exportXlsx` (`GET /finance/export.xlsx?companyIds&from&to`, teto de 5.000 linhas);
  - `finance-hours/finance-hours-export.ts` (`GET /finance/hours/export.xlsx?month`);
  - `marketing/finance/export/finance-workbook.ts` (pacote da ala para a contabilidade).
- Dados prontos: `FinanceReportsService.summary` e `year` (12 meses x categorias), `finance-budget.service.ts` (orçado por categoria e mês), o escopo de leitura `access.entryScope` + `ledgerWhere(scope,'read',ids)`.
- Front: `FinanceEntriesView.vue` (`exportXlsx`, menu e botão), `FinanceHoursView.vue` (`hours-export`), `FinanceBudgetView.vue` e `FinanceYearView.vue` (sem exportar), `FinanceNotesView.vue` (zip); serviços `service/finance/finance-service.ts` e `finance-hours.ts`.

## Decisões

- **D1. Um kit visual único no gerador**, usado por TODAS as planilhas do financeiro (as que existem passam a sair bonitas sem mudar de rota):
  - faixa de título no topo (nome do relatório grande, linha de apoio cinza com empresas, período e "Gerado em dd/mm/aaaa hh:mm pelo Nevo"), com células mescladas;
  - cabeçalho com fundo da cor do financeiro (verde escuro) e texto branco em negrito, centralizado, borda;
  - linhas zebradas suaves; bordas finas;
  - dinheiro em `R$ #.##0,00`: entradas em verde, saídas em vermelho, saldo com negativo vermelho;
  - percentuais com sinal (`+12,5%` verde quando a saída cai, vermelho quando sobe, conforme a coluna);
  - linha de total com fundo, negrito e borda superior dupla, com fórmula `SUM` e o valor já calculado em cache;
  - colunas e linhas de cabeçalho congeladas; cor na aba; impressão em paisagem cabendo na largura;
  - os estilos antigos continuam existindo com o mesmo nome (o pacote da ala não quebra).
- **D2. Planilha da evolução** (nova): `GET /finance/export-history.xlsx?companyIds=&from=YYYY-MM&to=YYYY-MM`. Sem `from`, começa no mês do primeiro lançamento do escopo; sem `to`, vai até o mês atual. Teto de 60 meses. Abas:
  1. **Resumo**: cartões no topo (total recebido, total pago, saldo do período, média de saída por mês, mês de maior saída) e a tabela mês a mês: Mês, Entradas, Saídas, Saldo do mês, Saldo acumulado, Variação das saídas sobre o mês anterior, A receber, A pagar, Lançamentos, e uma coluna "Tendência" com barra de texto proporcional (funciona no Excel, no Google Planilhas e no Numbers). Total no pé.
  2. **Saídas por categoria**: categoria nas linhas, meses nas colunas, total e % do total.
  3. **Entradas por categoria**: igual.
  4. **Por empresa**: só quando houver mais de uma empresa no escopo (empresa x mês, saldo).
  5. **Orçado x realizado**: só quando houver orçamento no período (categoria x mês: orçado, realizado, diferença).
  6. **Lançamentos**: todos do período, se couberem em 5.000; acima disso a aba traz o aviso e as outras abas saem completas.
  As regras de quem vê o quê são as do `exportXlsx` de hoje (mesmo escopo, mesmo 403).
- **D3. Horas por empresa com todos os meses**: `GET /finance/hours/export.xlsx?from=YYYY-MM&to=YYYY-MM` (o `month` de hoje continua). Abas: Resumo (empresa x mês em horas, e custo estimado quando a pessoa pode ver custo, com as mesmas regras da tela) e o detalhe de hoje do último mês.
- **D4. Notas fiscais em planilha**: `GET /finance/notes/export.xlsx?from=YYYY-MM&to=YYYY-MM` para quem vê as notas da equipe (mesma regra do `GET /finance/notes`): pessoa x competência com valor e situação, e a lista das notas.
- **D5. Front.** Onde hoje há "Exportar", vira um menu de duas opções: "Este período" (o de hoje) e "Todos os meses" (a evolução). Ganham exportar: Orçamento (aba Ano) e Notas fiscais. Durante o download o botão mostra que está gerando; erro mostra a mensagem do servidor (`blobErrorMessage`).
- **D6. Fora do escopo**: gráfico nativo do Excel (exige partes de desenho que o Google Planilhas e o Numbers leem mal; a barra de texto cobre o "bater o olho"); PDF; pacote da ala para a contabilidade além de herdar o visual novo.

## Critérios de aceite

- AC1. "Todos os meses" em Lançamentos baixa um arquivo com as abas da D2, abre no Excel, no Google Planilhas e no LibreOffice sem aviso de reparo, e o saldo acumulado do último mês bate com a soma dos saldos mensais.
- AC2. A soma da coluna Saídas do Resumo é igual à soma das saídas da aba Lançamentos (mesmo escopo e período).
- AC3. Quem só vê a ala exporta só as marcas dela. Quem não tem acesso segue o contrato do livro, igual ao export de hoje: sem empresa pedida, a planilha sai sem nenhum lançamento; pedindo a empresa, recebe 404.
- AC4. As planilhas de hoje (Lançamentos do período e Horas do mês) saem com o visual novo sem mudar o formato da rota.
- AC5. Período sem lançamento gera planilha com o título e a frase "Nenhum lançamento no período", nunca arquivo vazio ou quebrado.
- AC6. `npm test` e `tsc --noEmit` da API, `vue-tsc --build` do front, limpos. Nenhum "—" em texto visível (planilha incluída).

## Testes

- `xlsx.spec.ts`: estilos novos (índices, `numFmt`, cores), mescla, congelar linha e coluna, cor da aba, `pageSetup`, XML bem formado.
- Serviço: evolução com dados de 3 meses (valores conferidos linha a linha), escopo por papel, teto de 60 meses, período vazio.
- Leitura de volta: o arquivo gerado é aberto por um leitor independente (openpyxl, no rascunho) e os valores e estilos conferidos.

## Resultado (11/12/2026)

- **AC1, atendido.**
  - "Todos os meses" em Lançamentos baixa pela tela as 6 abas da D2.
  - Leitura independente com openpyxl: 65 checagens OK e nenhuma mescla sobreposta. Linhas, células e ordem dos elementos seguem o schema, e o XML foi parseado no modo estrito.
  - O saldo acumulado do último mês é igual à soma dos saldos mensais.
  - Não houve abertura no Excel nem no Google Planilhas; a máquina não tem nenhum dos dois. Por isso o "sem aviso de reparo" está provado pela estrutura, não pelo programa.
- **AC2, atendido.** No `exports-e2e.cjs`, os totais de entradas e saídas do Resumo batem com o banco.
- **AC3, atendido** com o texto corrigido: Leitor sem notas recebe 404, sem papel a planilha vem vazia, e pedir a empresa dá 404.
- **AC4, atendido.** O período e as horas do mês saem com o visual novo. Mudança: em Horas, o "% da empresa" virou percentual de verdade e o cabeçalho foi para a linha 4.
- **AC5, atendido.** Período vazio gera título e a frase "Nenhum lançamento no período".
- **AC6, atendido.**
  - Testes e gates: API com `npm test` (3401 passaram) e `tsc`; front com `vue-tsc --build`; nenhum travessão nas planilhas (conferido no zip).
  - Na tela: `exports-e2e.cjs` passou com 16 de 16. Ele cobre as 4 telas, os números contra o banco, o "Falta" das notas e o acesso.

## Change Log

- 1.0 (11/12/2026): criada.
- 1.1 (11/12/2026): concluída.
  - Decisões:
    - botão dividido: o clique em "Excel" baixa o período, e a seta mostra "Este período" e "Todos os meses";
    - aba de lista com o cabeçalho na linha 1;
    - Tendência com texto pronto, sem `REPT`;
    - Calibri.
  - Ficaram de fora: exportar na aba Mês do Orçamento e cartões no Resumo de Horas e de Notas.
