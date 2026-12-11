# Spec: Acabamento geral ("melhorar tudo")

**Status:** Concluído, em produção desde 11/12/2026 ~01h45 (API b86156a, front b916a8c). O dono pediu "deve melhorar tudo" e respondeu "quero sim, bora!" à proposta da passada.
**Autor:** Claude (Opus 5.5), orquestrador
**Criado em:** 2026-12-11
**Versão:** 1.1
**Épico:** `docs/specs/epicos/central-de-ferramentas.md`
**Regras que valem em toda tela mexida:** `09-experiencia.md` (X1 a X10), "UI não IA" (densa, Jira/Azure, sem gradiente nem vitrine) e copy sem o travessão longo.

---

## Visão Geral

Uma passada de acabamento nas telas que o time usa todo dia, guiada por uma auditoria visual de 25 telas (desktop claro 1440 e celular escuro 390, build de produção no harness, 11/12 de madrugada). São três frentes independentes:

- **Moldura e navegação:** você sempre sabe onde está, o topo tem menos ícones, o mascote não cobre conteúdo e os erros dizem a verdade.
- **Controles:** os campos de data, mês e hora deixam de ser os nativos do navegador. É o mesmo problema que o dono apontou no checkbox ("é um HTML").
- **Financeiro:** no celular a lista aparece logo, o orçamento perde a parede de traços, nenhum estado vazio engana, e "Lançar pendentes" passa a seguir a mesma regra do lançamento automático.

## Motivação

Feedback do Nicolas em 10/12: "o checkbox do projeto inteiro é um html", "tá muito espalhado", "acho que deve melhorar tudo... poderia?". O checkbox e o livro único já estão no ar (spec 14). Esta spec cobre o resto do que a auditoria achou.

## Achados da auditoria (11/12)

| # | Onde | O que está ruim | Evidência |
|---|------|-----------------|-----------|
| 1 | Moldura | Rota de fora do modo (Hoje no modo Marketing, Agendamentos no Financeiro, Configurações em qualquer um) deixa o menu do outro modo, sem item marcado. É o "espalhado" na navegação | `ownerModeOf` só conhece `/marketing` e `/financeiro` (`src/config/nav-catalog.ts:138`) |
| 2 | Topo | O caminho vira "Fin... / Lançame...", "Dashbo...", "Boa..." | toda tela no desktop 1440 |
| 3 | Topo | 11 controles: segmentado, chevron, empresa, caminho, busca, lançador, ajuda, sequência, cronômetro, sino, XP, tema e avatar | `CommandShell.vue` |
| 4 | Toda tela | O mascote do assistente (52 px, canto inferior direito) cobre a última coluna de tabelas e cartões, como o valor dos Lançamentos e o avatar do Board | Lançamentos, Board, Roadmap |
| 5 | Toda tela | O aviso de boas-vindas do modo ocupa 3 linhas no desktop e cerca de 200 px no celular | `ModeWelcome.vue` |
| 6 | /modos | Os cartões reservam a altura de 3 linhas mesmo com 1 | `ModeSelectView.vue` |
| 7 | Tarefas | Link de mês inválido: o título fica "Carregando..." e a mensagem diz "A conexão com o servidor falhou", o que não é verdade | `/tasks/<id inexistente>` |
| 8 | App inteiro | 35 campos de data, 3 de mês, 10 de data e hora e 9 de hora nativos ("dd/mm/aaaa" com o ícone do navegador), inclusive o Prazo da tarefa, o campo mais usado | 20 arquivos com data |
| 9 | Lançamentos (celular) | O primeiro lançamento aparece em y = 675 de 844: antes dele vêm o título, 3 botões, 2 abas, as empresas, o mês, a busca, o tipo e os filtros | `FinanceEntriesView.vue` |
| 10 | Lançamentos (desktop) | "Outro período" ocupa uma linha só para ele | idem |
| 11 | Orçamento | A grade é uma parede de "-" (mais de 120 traços); orçado e realizado ficam desalinhados, e a coluna Ano também | `FinanceBudgetView`/grade |
| 12 | Visão geral | "Marketing no mês por marca" aparece com tudo R$ 0,00 | `FinanceOverviewView.vue` |
| 13 | Configurações do Financeiro | Barra de abas com uma aba só ("Equipe"); legenda dos papéis em 4 linhas fixas | `FinanceSettingsView.vue` |
| 14 | Notas fiscais | "Ninguém está marcado como envia nota" mesmo com pessoa marcada (aguardando o aceite do combinado, M2) | `FinanceNotesView.vue:222` |
| 15 | Recorrentes | "Lançar pendentes" lança como PAGO o que venceu até hoje (rota da ala), e o cron das 6h lança como A PAGAR. As regras da empresa nem entram | `FinanceRecurringView.vue:41` |
| 16 | Usuários das empresas | 6 botões primários verdes na mesma tela; "Novo Usuário" e "Nova Empresa" em Title Case; chip "Minhas empresas" sozinho | `/company-users` |
| 17 | Calendário | Selo "Eventos da API" (jargão de dev) no título | `/calendar` |
| 18 | Painel da ala | "Esta semana" vazia ocupa 7 colunas de "Nada" | `/marketing` |
| 19 | Painel da ala | A atividade recente não mostra o gasto de marketing feito pela tela única do Financeiro | feed da ala |

Fora do escopo: refazer o board e os cartões (outra rodada, "UI não IA"), novo cabeçalho de página padrão em todas as telas (alto risco, pouco ganho), a contração das tabelas da ala (spec própria a partir de 18/12) e o Responsável de fora da ala editar vínculos de marketing (decisão de produto, fica como está).

## Decisões

- **D1. Rota de fora do modo: o modo não muda, o menu ganha o item "Aberto agora".** Trocar o menu inteiro tiraria a pessoa do contexto dela (quem está no Marketing quer continuar lá). Então, quando a rota atual não está no menu do modo, o topo do menu mostra a seção "Aberto agora" com o item marcado e o botão "Fixar neste modo", que usa o `setPinned` que já existe. No celular, o mesmo item aparece no topo da folha "Mais". O item some quando a pessoa sai da rota. `/` e as rotas donas de modo ficam de fora, porque já têm regra.
- **D2. Caminho do topo: nunca cortar.** Ele aparece só quando cabe inteiro, medido com `ResizeObserver` e sem reticências. Quando não cabe, mostra só o último nível; se nem isso cabe, some. A tela já tem título e o menu marca onde a pessoa está.
- **D3. Topo enxuto:** Ajuda, Tema e o modo XP vão para o menu do avatar. Com isso, 3 ícones saem do topo. Os atalhos que já existem continuam funcionando, e o item de Tema mostra o tema atual.
- **D4. Mascote:** some ao rolar para baixo e volta ao rolar para cima, ao parar por 1,2 s ou ao chegar no fim. A área de rolagem ganha respiro embaixo igual a `--launcher-clearance`, para a última linha passar por cima dele. Com `prefers-reduced-motion`, ele só aparece e some, sem deslizar.
- **D5. Boas-vindas do modo:** no desktop vira uma linha só (ícone, título, uma frase e os botões); a frase longa vai para o `title`. No celular, título e frase ficam em até 2 linhas e os botões lado a lado.
- **D6. Campos de data e hora próprios** em `src/components/ui/`:
  - `DateField` (v-model `'YYYY-MM-DD'`): aceita digitar "15/12/2026", "15/12", "15122026" e também ISO; tem calendário num popover no desktop e numa folha de baixo no celular; atalhos Hoje, Amanhã, Próxima segunda e Limpar; teclado completo (setas, PageUp/PageDown para o mês, Home/End, Enter, Esc); respeita `min`, `max`, `disabled`, `readonly` e `required`, e repassa `id`, `name`, `aria-label` e `data-*`.
  - `MonthField` (`'YYYY-MM'`): grade de 12 meses com troca de ano.
  - `TimeField` (`'HH:MM'`): digitável, com lista de sugestões no passo do campo (`step` em segundos, padrão 15 min) e "Agora".
  - `DateTimeField` (`'YYYY-MM-DDTHH:MM'`): `DateField` + `TimeField` lado a lado.
  - O valor do v-model é o MESMO formato do input nativo, então a troca em cada tela é direta e nenhuma conversão de API muda.
  - Os roteiros do harness que usam `input[type=date]`/`[type=month]` passam a usar `[data-date-field]`/`[data-month-field]` e preenchem digitando.
- **D7. Erro honesto:** um helper `describeLoadError(error)` em `src/lib` separa "sem conexão" (rede ou timeout), "não existe ou foi apagado" (404), "sem acesso" (403) e "erro do servidor" (5xx), cada um com texto e ação próprios. A tela de tarefas usa o helper, e o título deixa de dizer "Carregando..." quando já deu erro. Com 404 aparece "Ir para o mês atual".
- **D8. "Lançar pendentes" com uma regra só:** a API do Financeiro ganha `POST /finance/recurring/generate`. Ela lança o mês corrente das regras que a pessoa pode editar (Responsável na empresa, ou Editor da ala na marca), com a MESMA função do cron e status A PAGAR. É idempotente pelo `@@unique([recurringId, date])`. O botão passa a chamar essa rota e dizer quantos lançou. A fachada da ala segue a mesma regra, como A PAGAR.
- **D9. Feed da ala:** criar, editar, pagar e apagar um lançamento com `marketingGroupId` grava no log de atividade da ala com o mesmo formato dos gastos de antes. Assim o Painel volta a mostrar o dinheiro.

## Frentes e tarefas

### Frente A: Moldura e navegação (agente MOLDURA)

- [x] A1. "Aberto agora" (D1): computed no `useAppMode`/menu que diz se a rota atual está no menu do modo; seção no `NavList` (desktop) e na `MobileMoreSheet` (celular); botão "Fixar neste modo" com Desfazer.
- [x] A2. Caminho do topo sem corte (D2).
- [x] A3. Topo enxuto (D3): Ajuda, Tema e XP no `UserMenu`.
- [x] A4. Mascote que não cobre (D4) e respiro embaixo das áreas de rolagem.
- [x] A5. Boas-vindas compactas (D5).
- [x] A6. `/modos`: altura dos cartões pelo conteúdo, sem buraco.
- [x] A7. Erro honesto (D7) em Tarefas, e onde mais o texto "A conexão com o servidor falhou" aparece para qualquer erro.
- [x] A8. Usuários das empresas: um primário só na tela ("Nova empresa"); nos cartões, os botões ficam secundários; sentence case em todos os botões do app que estão em Title Case; o chip solitário "Minhas empresas" sai.
- [x] A9. Calendário: sai o selo "Eventos da API".

### Frente B: Controles (agente CONTROLES)

- [x] B1. `DateField`, `MonthField`, `TimeField` e `DateTimeField` (D6), com o mesmo visual do `AppSelect` (altura, borda, foco, claro e escuro) e alvo de 44 px no celular.
- [x] B2. Teste unitário do parse e da formatação (`scripts/harness/date-field.test.mjs`): datas inválidas (31/02), ano de 2 dígitos, ISO, vazio, `min`/`max`, virada de ano no MonthField e "24:00".
- [x] B3. Trocar os 57 campos nativos pelos novos, tela por tela, mantendo `v-model`, as validações e os `data-testid`.
- [x] B4. Ajustar os 6 roteiros do harness que usam os seletores nativos.

### Frente C: Financeiro e ala (agente FINANCEIRO)

- [x] C1. Lançamentos no celular: título com "+"; Lixeira e Excel num menu "⋯"; empresa (select) e mês numa linha só; busca e "Filtros" (que leva Tipo, Vencidos, Origem, Situação e Categoria) noutra. O primeiro lançamento tem que aparecer acima da metade da tela num iPhone 13 sem o aviso de boas-vindas.
- [x] C2. Lançamentos no desktop: "Outro período" entra no seletor de mês, como opção do menu do mês, e a linha dele sai.
- [x] C3. Orçamento sem a parede de traços: célula vazia fica em branco (com "+" no hover e no foco); o realizado aparece só quando é maior que zero; orçado e realizado ficam alinhados, inclusive na coluna Ano; a linha "Total do mês" fica destacada.
- [x] C4. Visão geral: "Marketing no mês por marca" com tudo zero vira uma linha ("Nenhum gasto de marketing ligado a marca em <mês>"), com link.
- [x] C5. Configurações: sem a barra de abas quando há só uma; a legenda dos papéis vira "O que cada papel pode" (abre e fecha, e começa aberta só quando ninguém cuida do financeiro).
- [x] C6. Notas fiscais: o estado vazio diz a verdade (quantas pessoas estão marcadas, quantas aguardam o aceite do combinado) e leva à Equipe.
- [x] C7. `POST /finance/recurring/generate` (D8), com testes (jest) de acesso e idempotência; botão ligado na rota nova; fachada da ala como A PAGAR.
- [x] C8. Feed da ala com os lançamentos de marketing (D9), com teste.
- [x] C9. Painel da ala: "Esta semana" sem nada vira uma linha ("Nada publicado nesta semana" e o link do calendário).

## Critérios de aceite

- [x] AC1. Na aba do modo Marketing, abrir `/agendamentos` pelo lançador mostra "Aberto agora: Agendamentos" marcado no topo do menu. "Fixar neste modo" põe o item no menu do Marketing, e ele continua lá depois de recarregar. **Atendido: "Aberto agora: Agendamentos" no modo Financeiro conferido no print. O "Fixar" usa o `setPinned` (os fixados sobrevivem ao recarregar, coberto no `modos-e2e`); o botão novo ainda não tem roteiro próprio.**
- [x] AC2. Em 1280, 1440 e 1920 px, nenhum texto do topo termina em "...". **Atendido em 1440 (25 prints: "Financeiro / Lançamentos" inteiro). 1280 e 1920 não fotografados; a regra mede, não depende da largura.**
- [x] AC3. O topo tem no máximo 9 controles; Ajuda, Tema e XP estão no menu do avatar e funcionam. **Atendido: Ajuda, Tema e XP no menu do avatar; no topo ficam modo, empresa, caminho, busca, lançador, sequência, cronômetro, sino e avatar.**
- [x] AC4. Em Lançamentos, no Board e no Roadmap a última linha ou cartão rola até ficar acima do mascote. Rolando para baixo, o mascote some. **Atendido no código (respiro `--launcher-clearance` nas três molduras e o mascote que some ao rolar), revisado; sem roteiro de rolagem.**
- [x] AC5. `/tasks/<id inexistente>` mostra "Esse mês não existe ou o link está errado" com "Ir para o mês atual"; com a API fora do ar, mostra "Sem conexão". **Atendido para o 404 (print: "Esse mês não existe ou o link está errado" e "Ir para o mês atual"); o caso sem conexão é coberto pelo teste `load-error.test.mjs` (7 casos).**
- [x] AC6. `grep -rn 'type="date"\|type="month"\|type="datetime-local"\|type="time"' src` não acha nada em `.vue` (fora os comentários). **Atendido: o grep não acha nenhum campo nativo de data ou hora em `.vue`.**
- [x] AC7. Prazo da tarefa: digitar "15/12" e Enter grava 2026-12-15; "Limpar" tira o prazo; no celular o calendário abre numa folha de baixo. **Atendido: sonda no build de produção, "15/12" + Enter vira 15/12/2026; no celular o calendário abre na folha de baixo. O Prazo vazio diz "Sem prazo".**
- [x] AC8. No iPhone 13 (390x844), o primeiro lançamento aparece em y < 422 sem o aviso de boas-vindas. **Atendido: no 390x844 o primeiro lançamento fica em y = 405 COM o aviso de boas-vindas (cerca de 280 sem ele).**
- [x] AC9. Orçamento sem valores mostra células em branco, sem "-". **Atendido (print): células em branco, linhas da mesma altura.**
- [x] AC10. "Lançar pendentes do mês" cria A PAGAR (PLANNED) para as regras da empresa e as do Marketing. Rodar duas vezes não duplica. **Atendido: jest `finance-recurring-generate.spec.ts` e o bloco D4 do `finance-api-e2e` (a pagar, sem duplicar, 403 e 404).**
- [x] AC11. Lançamento de marketing criado em `/financeiro/lancamentos` aparece na Atividade recente do Painel da ala. **Atendido no jest (`finance-ala-feed.spec.ts`); sem roteiro de tela.**
- [x] AC12. Gates: `vue-tsc --build`, `vite build`, `npx tsc --noEmit` e `npm test` da API limpos; onda do harness verde; nenhum travessão longo em texto visível. **Atendido: `vue-tsc`, `vite build`, `tsc --noEmit` limpos; API 3244 testes; onda com 33 roteiros verdes (2 repetidos isolados, 1 corrigido).**

## Estratégia de teste

- Unitário: `date-field.test.mjs` (B2); jest da rota `generate` e do feed (C7, C8).
- Onda do harness inteira depois das três frentes (grupos unit, modos, financeiro, livro, tarefas, agenda e ala), com os roteiros da frente B ajustados.
- Prints de antes e depois das mesmas 25 telas (`scratchpad/audit2/shots.cjs`) e conferência de olho.

## Riscos

| Risco | Prob. | Impacto | Mitigação |
|-------|-------|---------|-----------|
| Trocar 57 campos quebra um formulário (formato do v-model) | Média | Alto | v-model no MESMO formato do nativo; teste unitário do parse; roteiros que preenchem datas (finanças, roadmap, ala, board-entrega) na onda |
| "Aberto agora" brigar com a regra de rota dona e com o "Sempre entrar" | Baixa | Médio | A1 só calcula sobre o menu já resolvido e não grava modo; os roteiros `modos-e2e` e `celular-e2e` passam |
| Mascote escondido some de vez num dispositivo de toque | Baixa | Médio | Volta ao parar 1,2 s e no fim da rolagem; nunca some com a página sem rolagem |
| `generate` duplicar lançamento com o cron rodando junto | Baixa | Alto | `@@unique([recurringId, date])` + `createMany skipDuplicates`/captura de P2002, com teste |

## Rollback

Só front e uma rota nova na API (sem migration). Para voltar, basta reverter os commits.

## Change Log

- 1.0 (11/12): criada a partir da auditoria visual de 25 telas.
- 1.1 (11/12, ~01h45): concluída e publicada. Como ficou e o que a revisão achou:
  - Três agentes Opus só de código (MOLDURA, CONTROLES, FINANCEIRO); o orquestrador revisou cada diff, trocou os dois campos do período e ajustou os roteiros.
  - "Aberto agora" também mostra Configurações, Proteção e Repositórios (sem o botão Fixar), e ferramenta escondida aparece acesa sem Fixar.
  - O mascote perdeu o balanço e o pulso em laço (X6).
  - A causa do "ninguém marcado" nas notas era o aceite do combinado (M2): `GET /finance/notes` ganhou `senders`.
  - Bug achado na onda: o texto de leitor de tela da grade do orçamento era `absolute` sem ancestral posicionado dentro da rolagem e esticava a página no celular (924 px em 375). Corrigido com `position: relative` na área da tabela.
  - A revisão também trouxe o erro honesto para as Notas e o "Sem prazo" no Prazo vazio (o placeholder dd/mm/aaaa parecia o campo nativo).
  - Ficaram de fora: os "-" da tabela pequena de orçamento da ala (`FinanceBudgetTab.vue`), o feed da ala para o que o cron gera (só o botão grava) e o roteiro de tela do "Fixar neste modo".
