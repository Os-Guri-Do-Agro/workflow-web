# Tarefas com ano (virada 2026 para 2027)

| Campo | Valor |
|---|---|
| Status | Concluído e em produção (15/12/2026, ~10h35) |
| Versão | 1.1 |
| Criada | 15/12/2026 |
| Pedido | Nicolas, 15/12: "tem que adicionar para ver o ano das atividades, só consigo ver de um ano; já vamos virar, então tem que ter como clicar no ano novo" |

## Problema

O calendário das tarefas não tem ano. `Quarter` é um rótulo Q1..Q4 único por empresa (`@@unique([companyId, label])`) e `Month` é um número 1 a 12 dentro dele. "Janeiro" é o mesmo registro para sempre. O próprio código documenta isso: `month-resolver.service.ts` diz "não existe janeiro de 2027 separado de janeiro de 2026", e `dueDateInMonth` mantém o ano do prazo de propósito.

Consequências em produção (leitura de 15/12):

- O "Janeiro" da PetJourney já tem 100 tarefas de planejamento de 2027 ("Propostas · F01 a F11", "API › Modo Emergência", "App › Busca"...).
- 89 delas ficaram com prazo 31/01/2026, no passado: mover para Janeiro manteve o ano de 2026. Só 11 ficaram com 31/01/2027.
- O Nevo entrou em uso em março de 2026 (a primeira tarefa é de 13/03/2026). Nada real pode estar em janeiro ou fevereiro de 2026.
- Na virada, janeiro de 2027 vai cair no mesmo quadro, junto com o que sobrar. Os relatórios do Q1 vão misturar os dois anos.

## Decisões

- **D1. O trimestre ganha ano.**
  - `Quarter.year Int` (obrigatório).
  - O único passa a ser `@@unique([companyId, year, label])`, com índice `(companyId, year)`.
  - `Month` não muda: o ano vem do trimestre.
  - Cada mês de cada ano tem o seu id, então `/tasks/:monthId` e todo link que já existe continuam valendo.
- **D2. O ano nasce sob demanda.**
  - `ensureYear(companyId, year)` cria Q1 a Q4 e os 12 meses daquele ano, de forma idempotente e segura contra corrida (P2002 relê o vencedor, como o resolver de hoje).
  - Quem chama: a listagem de um ano, o resolver de mês e a criação da empresa (ano corrente).
  - Teto: anos de 2026 até o ano corrente mais 1. Nada de criar 2099 por URL.
- **D3. Data vira mês do ano certo.**
  - `MonthResolverService.resolveForDate(companyId, date)` usa o ANO e o mês da data (mesma convenção UTC de hoje).
  - `resolveForMonthNumber` vira `resolveFor(companyId, year, month)`.
  - Recorrência, prazo e assistente passam a cair no ano certo sozinhos.
- **D4. Prazo acompanha o mês COM o ano.**
  - `dueDateInMonth(current, monthNumber)` vira `dueDateInMonth(current, year, monthNumber)`, que leva o prazo para o dia equivalente no mês E no ano do destino.
  - Mover de Dezembro de 2026 para Janeiro de 2027 leva 31/12/2026 para 31/01/2027, nunca para 31/01/2026.
  - Subtarefas seguem a mesma regra.
- **D5. API.**
  - `GET /company/:id/quarters?year=AAAA`:
    - sem `year`, vale o ano corrente de São Paulo;
    - devolve os trimestres daquele ano, cada um com `year`, e cada mês com `year` e `number`.
  - `GET /company/:id/quarters/years` devolve `{ years: number[], current: number }`:
    - `years` = anos que já têm trimestre, mais o corrente e o seguinte, em ordem.
  - Tudo que devolve mês para a tela inclui `year`: detalhe da atividade, listas do board, Hoje, busca do Ctrl K e assistente.
  - Os pontos que procuram mês ou trimestre por número ou rótulo passam a levar o ano:
    - `bug-report.service.ts` (mês corrente);
    - `import.service.ts`;
    - `company.service.ts` (cria o ano corrente);
    - `dashboard`;
    - `report` (relatório por trimestre);
    - `today`, `modes-summary` e `copilot` (`list_months` com ano, e mês resolvido pelo prazo com ano);
    - `intelligence` e `roadmap` (milestone por trimestre).
  - Inventário completo no relatório do agente da API.
- **D6. Migration e dados.**
  - **Migration `20261215120000_tarefas_com_ano`:**
    - adiciona `year` com padrão 2026 (o produto só existe desde 2026) e preenche tudo;
    - troca o único;
    - tira o padrão.
    - É aditiva: o código antigo continua funcionando com ela (o `upsert` por `companyId_label` vira busca com `LIMIT 1`) e só para de servir quando houver um segundo ano. Por isso vai ANTES do deploy.
  - **Script `scripts/tasks-next-year.mjs --dry-run | --apply`:**
    - move as tarefas dos meses 1 e 2 do ano de 2026 (anteriores ao início do uso, em 03/2026) para Janeiro e Fevereiro de 2027, criando o Q1 2027;
    - leva o prazo dessas tarefas e das subtarefas que estiver em 2026 para o mesmo dia de 2027.
    - Lista no dry-run empresa, título, prazo antes e prazo depois.
    - Roda depois do deploy da API. Em produção: 100 tarefas da PetJourney, com 89 prazos corrigidos.
- **D7. Tela.**
  - **Menu (Tarefas):** a árvore mostra os trimestres do ANO EM VISTA, com um seletor de ano em linha no topo da árvore ("2026 | 2027", o corrente marcado). O ano em vista:
    - segue o mês aberto (abrir um mês de 2027 põe o menu em 2027);
    - fica guardado em `localStorage` `tasks.year`;
    - vale o corrente quando nada foi escolhido.
  - **Rótulos:** "Q1 • Jan-Fev-Mar" ganha o ano só quando o ano em vista não é o corrente ("Q1 2027 • Jan-Fev-Mar"). "Relatório Q1" vira "Relatório Q1 2027" fora do ano corrente.
  - **Quadro do mês (`TasksView`):**
    - título "Janeiro de 2027";
    - as setas de mês anterior e próximo atravessam o ano (Dezembro de 2026 → Janeiro de 2027), criando o ano seguinte sob demanda.
  - **Escolhas de mês** (detalhe da tarefa, formulário, mover tarefa, criação rápida, cartão do assistente): meses agrupados por ano, com o ano no rótulo.
  - **Mês corrente** (`current-month.ts`, `tasksTo`, barra do celular): o mês do ano corrente.
  - **Modo LOCAL das recorrentes** (`features/tasks/recurring/month-key.ts`): a chave leva o ano.
- **D8. Fora do escopo:** ano fiscal diferente do civil; arquivar ano; copiar planejamento de um ano para o outro; Roadmap (já tem ano).

## Contrato

```ts
// GET /company/:id/quarters?year=2027
type QuarterDto = { id: string; label: 'Q1'|'Q2'|'Q3'|'Q4'; year: number; months: { id: string; name: string; number: number; year: number }[] }
// GET /company/:id/quarters/years
type QuarterYearsDto = { years: number[]; current: number }
```

`year` fora de 2026..corrente+1 responde 400 "Ano fora do intervalo".

## Critérios de aceite

- AC1. **Seletor do menu.** Ele mostra 2026 e 2027. Clicar em 2027 mostra Q1 a Q4 de 2027. Abrir Janeiro de 2027 mostra o título "Janeiro de 2027" e um quadro diferente do de Janeiro de 2026.
- AC2. **Setas do quadro.** No quadro de Dezembro de 2026, a seta "próximo" leva a Janeiro de 2027.
- AC3. **Prazo ao mover.** Mover uma tarefa (e as subtarefas) de Dezembro de 2026 para Janeiro de 2027 leva o prazo de 31/12/2026 para 31/01/2027.
- AC4. **Recorrência e prazo.** Uma recorrência que gera ocorrência em janeiro de 2027 cai em Janeiro de 2027. Criar uma tarefa com prazo em 2027 a partir do Hoje, do assistente ou da criação rápida também cai no ano certo.
- AC5. **Migration.**
  - Prova no harness: o schema da main mais a migration dá o schema novo.
  - Contagem de tarefas por empresa igual antes e depois.
  - O código antigo continua respondendo com a migration aplicada.
- AC6. **Script de dados.**
  - O dry-run em produção lista as 100 tarefas.
  - Depois do apply, o "Janeiro de 2026" da PetJourney fica vazio, o "Janeiro de 2027" fica com 100, e nenhum prazo fica em janeiro de 2026.
- AC7. **Gates.** `npm test` e `tsc --noEmit` da API, `vue-tsc --build`, e os roteiros de tarefas, modos, Hoje, board, roadmap e assistente verdes. Nenhum travessão na cópia.

## Resultado (15/12/2026)

- **AC1 e AC2, atendidos.** O `tarefas-ano-e2e.cjs` passou com 24 de 24, cobrindo:
  - seletor com 2026 e 2027;
  - título com o ano;
  - Janeiro de 2027 é um quadro diferente de Janeiro de 2026;
  - as setas atravessam o ano;
  - a escolha do ano fica guardada.
- **AC3, atendido.** Mover uma tarefa de Dezembro de 2026 para Janeiro de 2027 levou o prazo de 31/12/2026 para 31/01/2027, e a subtarefa foi junto. Conferido no roteiro e no jest.
- **AC4, atendido.** A recorrência e a busca de mês já usam o ano (jest). O assistente, rodando com o Claude de verdade, criou a tarefa em Janeiro de 2027 com prazo 15/01/2027.
- **AC5, atendido.**
  - Prova em Postgres de verdade: schema anterior, dados no formato antigo, passo 1, passo 2, e o schema final ficou igual ao novo.
  - Em produção: 40 trimestres em 2026 e 1474 tarefas antes e depois.
- **AC6, atendido.** Em produção:
  - 100 tarefas da PetJourney (11 de Propostas e 89 subtarefas) foram para Janeiro de 2027;
  - 89 prazos foram corrigidos de 31/01/2026 para 31/01/2027;
  - Janeiro de 2026 ficou vazio, e a segunda rodada do script não moveu nada.
- **AC7, atendido.** Jest da API com 3530 testes, tsc e vue-tsc limpos, onda de testes verde.

## Change Log

- 1.0 (15/12/2026): criada.
- 1.1 (15/12/2026): concluída.
  - A migration ficou em dois passos: o padrão 2026 só saiu depois do deploy, para o código antigo continuar criando trimestre durante a troca.
  - O título do quadro ficou "Dezembro 2026", com o ano menor. Com "de 2026", o cabeçalho quebrava em 1280 px.
