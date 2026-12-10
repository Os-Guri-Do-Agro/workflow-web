# Épico: Central de ferramentas (modos, financeiro, notas fiscais e agendamento)

**Status:** Em Implementação
**Autor:** Claude (Opus 5.5), orquestrando, a pedido do Nicolas
**Criado em:** 2026-12-10
**Versão:** 1.0

> Pedido (10/12/2026, resumido): o Nevo vai virar a central de ferramentas da empresa, mas quem só quer as atividades do dia não pode ficar no meio da poluição. Ao entrar, uma escolha "como perfil da Netflix": Board, Marketing ou Financeiro. Quem quer mais clica no topo e vai adicionando ao menu, ou troca de modo. Marketing pode abrir em outra aba e parecer um site só de marketing. O faturamento sai de Marketing e vira um módulo Financeiro. Cada pessoa anexa a sua nota fiscal, que chega para quem cuida do financeiro, em vez de ir por e-mail. O agendamento tem que funcionar como o Calendly. "Tudo que você pensar está aprovado", "você decide", subir na main ao terminar, até 4 ou 5 agentes.

## Partes

Cada parte tem spec própria em `docs/specs/2026/q4/q4-3/central/` e sobe sozinha sem quebrar as outras.

| Parte | Spec | Agente |
|---|---|---|
| 1. Modos, escolha na entrada, catálogo único do menu, fixar no menu | `01-modos-e-escolha.md` | Modos (front + API pequena) |
| 2. Módulo Financeiro e notas fiscais por pessoa | `02-financeiro-e-notas.md` | Financeiro API e Financeiro tela |
| 3. Agendamento no nível do Calendly | `03-agendamento-calendly.md` | Agendamento (API + tela) |

O orquestrador escreve o épico e as specs 01 e 02, congela o schema do financeiro e das preferências, integra, revisa, roda a regressão, aplica as migrations e sobe.

## Decisões (valem para todas as partes)

| # | Decisão | Motivo |
|---|---|---|
| D1 | **Quatro modos:** `board`, `marketing`, `finance` e `all` ("Tudo", o menu completo de hoje). O modo só filtra o MENU. Rota nenhuma fica bloqueada por modo: link colado, aviso do sino e Ctrl K continuam abrindo qualquer tela que a pessoa já podia abrir. | O pedido é tirar poluição, não tirar acesso. "Tudo" garante que ninguém perde o menu que já conhece. |
| D2 | **O modo é da ABA**, não da conta. Fica em `sessionStorage`; a conta guarda só o padrão ("lembrar minha escolha") e os fixados. | Ele pediu "a pessoa usa 2 abas": Marketing numa e Board na outra. Modo global faria uma aba trocar a outra. |
| D3 | **Rota dona do modo:** `/marketing/**` acende Marketing, `/financeiro/**` acende Financeiro. As demais telas ficam no modo da aba. | Link profundo do sino para um card da ala precisa abrir "no site de marketing". |
| D4 | **Escolha na entrada:** aparece quando a aba nova cai na home (`/`), a pessoa tem 2 ou mais modos e não marcou "lembrar". Link profundo nunca passa por ela. Quem só tem um modo nunca vê a escolha. | Netflix pergunta ao abrir; ninguém quer a pergunta no meio de um link. |
| D5 | **Catálogo único do menu** (`src/config/nav-catalog.ts`). Hoje há 7 listas copiadas (NavList, Focus, Canvas, celular, Ctrl K, menu e área do Modo XP). Modo, fixados e lançador leem o catálogo. | Sem isso, cada modo teria de ser repetido em 7 lugares. |
| D6 | **Fixar no menu** vem do **lançador** (botão de grade no topo): todas as ferramentas que a pessoa pode abrir, agrupadas, cada uma com "Fixar no menu". Fixados são por modo e ficam na conta (`UserPreference`). | É o "clica no topo e vai adicionando ao menu" do pedido. Na conta para valer no celular e no computador. |
| D7 | **Drive no Board** entra como fixado padrão do modo Board, e o lançador mostra os arquivos recentes do Drive. Anexo de tarefa continua como é. | Responde ao "mostrar o drive e etc." sem refazer o board nem mexer em anexo, que o time já usa. |
| D8 | **Financeiro geral em tabelas novas**, por empresa (FK em `Company`), só acréscimo. O financeiro da ala (MarketingExpense e família) **não muda de tabela nem de API**. A TELA dele sai da ala e passa a morar dentro do modo Financeiro, em "Marketing". A Visão geral soma os dois. | Só 4 lançamentos da ala em produção, mas o ledger dela está amarrado a campanhas, ativações, orçamentos da gráfica, import da Meta, lixeira e 59 testes. Generalizar as tabelas arriscaria a ala, que a equipe usa todo dia, sem ganho para quem usa. |
| D9 | **Papel do financeiro por empresa** (`FinanceMember.role`: `MANAGER` ou `VIEWER`), separado do `CompanyRole`. Ser ADMIN da empresa **não** dá acesso ao financeiro. Empresa sem ninguém no financeiro: qualquer ADMIN dela define o primeiro responsável (pode ser ele mesmo); a mudança fica no histórico e avisa os outros ADMINs. Depois disso só quem cuida do financeiro mexe na equipe. | Nota fiscal mostra quanto cada pessoa ganha. Quase todo mundo é ADMIN em várias empresas, então ADMIN = financeiro vazaria salário. |
| D10 | **Nota fiscal vai para a EMPRESA** que a pessoa escolhe ao enviar (a única, se ela só tem uma). Quem vê: a própria pessoa e quem é `MANAGER` daquela empresa. `VIEWER` não abre notas. | "Grupo financeiro" = quem cuida do financeiro da empresa. |
| D11 | **Pagar a nota lança a despesa** no financeiro (categoria de pagamento de nota, ligada à nota). Desfazer o pagamento apaga esse lançamento. | Centraliza de verdade: a nota paga já aparece no caixa, sem digitar duas vezes. |
| D12 | **Avisos do financeiro atravessam empresas** como os da ala: prefixo `FINANCE_` entra no filtro do sino ao lado de `MARKETING_`. | Quem cuida do financeiro da PetJourney precisa ver a nota que chegou mesmo com a Sentia ativa. |
| D13 | **Migrations só aditivas e aplicadas ANTES do deploy da API** (tabelas e colunas novas com padrão). | Código antigo convive com o schema novo; o código novo não roda contra schema velho. Inverte a ordem usada no avatar porque lá era migration de DADOS. |
| D14 | **Ninguém cria worktree, pasta de cópia nem branch.** Cada agente compila a API para uma pasta própria no rascunho (`npx tsc -p tsconfig.build.json --outDir <rascunho>/dist-<agente>`) e sobe com `API_DIST=<pasta> bash api.sh ../../../workflow-api <porta>`. Banco próprio no mesmo Postgres do harness. Apaga o que criar. | Pedido do Nicolas (30/11): sem pastas acumulando, só `main` e `develop`. |

## Contratos entre as partes

### Ids e rotas

| Modo | Id | Casa | Rotas donas |
|---|---|---|---|
| Board | `board` | `/` | nenhuma (o padrão) |
| Marketing | `marketing` | `/marketing` | `/marketing/**` |
| Financeiro | `finance` | `/financeiro` | `/financeiro/**` |
| Tudo | `all` | `/` | nenhuma |

Rotas novas do Financeiro (front, `src/features/finance/routes.ts`, nomes fixos):

| Caminho | Nome | Quem vê no menu |
|---|---|---|
| `/financeiro` | `finance` | qualquer acesso ao financeiro |
| `/financeiro/lancamentos` | `finance-entries` | papel em alguma empresa |
| `/financeiro/recorrentes` | `finance-recurring` | papel em alguma empresa |
| `/financeiro/orcamento` | `finance-budget` | papel em alguma empresa |
| `/financeiro/ano` | `finance-year` | papel em alguma empresa |
| `/financeiro/notas` | `finance-notes` | `MANAGER` em alguma empresa |
| `/financeiro/marketing` | `finance-marketing` | quem vê o financeiro da ala |
| `/financeiro/configuracoes` | `finance-settings` | `MANAGER` em alguma empresa, ou ADMIN que pode definir o primeiro responsável |
| `/notas-fiscais` | `my-fiscal-notes` | qualquer membro de empresa (item pessoal, em todos os modos) |
| `/marketing/financeiro` | `marketing-finance` | vira redirecionamento para `/financeiro/marketing` |
| `/modos` | `modes` | tela da escolha |

### API

- `GET /finance/me`: o que a pessoa pode no financeiro e os contadores do lançador e da escolha (spec 02, seção Contrato).
- `GET /user/preferences` e `PATCH /user/preferences`: modo padrão, "lembrar", último modo e fixados por modo (spec 01).
- `GET /user/modes-summary`: contadores do Board e do Marketing para os cartões da escolha (spec 01).

## Ordem de entrega e deploy

1. Specs 01, 02 e 03 escritas; schema do financeiro e das preferências congelado pelo orquestrador.
2. Agentes em paralelo, cada um no seu território de arquivos (ver cada spec).
3. Integração na árvore principal: `npm test`, `tsc`, `nest build`, `vue-tsc --build`, `vite build`, roteiros do harness de cada parte mais a regressão da ala e do board.
4. Revisão de código do diff inteiro; correções.
5. Migration única `20261210120000_central_de_ferramentas` (só acréscimos) aplicada em produção com `run-prod-migration.mjs`, depois push da API e do front na `main`, CI, Railway e Vercel. O `migrate resolve` é do Nicolas.

## Segunda leva (10/12, à tarde)

> Nicolas, com as 4 partes quase prontas: "tá fazendo muito pouco, só o que te pedi, não pensando fora da caixa; pense melhor e evolua de fato as coisas, hoje estão ruins e você sabe que poderia ser melhor para todos."

O critério da segunda leva é tirar atrito real do dia de quem usa (memória `foco-utilidade-sem-ia`: nada de IA de vitrine nem lista de 120 ideias), aproveitando o que a primeira leva acabou de criar.

| Parte | Spec | O que muda para o time |
|---|---|---|
| 4. Notas fiscais inteligentes e Pix | `04-notas-inteligentes-e-pix.md` | Soltar o XML ou o PDF da nota preenche valor, número, data e competência sozinho; o Nevo confere o CNPJ do tomador contra o da empresa, o valor contra o combinado e a nota repetida. A pessoa guarda os dados de recebimento uma vez (cifrados); quem paga vê um QR Pix e o "copia e cola" já com o valor, sem pedir chave por mensagem. |
| 5. Hoje | `05-hoje.md` | A casa do Board e do Tudo vira o "o que precisa de mim agora": tarefas que vencem ou atrasaram, peças esperando a minha aprovação, notas para conferir ou pagar, a minha nota do mês, reuniões do dia (agendamentos e agenda), o cronômetro, com a ação a um clique em cada item. |
| 6. Reunião com o time e divulgação do agendamento | `06-reuniao-com-o-time.md` | Escolher colegas e duração e o Nevo acha os horários livres em comum (agenda do Google de cada um e jornada), marca com Meet e convida todos. E o link de agendamento ganha o kit de divulgação: copiar, QR, assinatura de e-mail e WhatsApp (zero reservas hoje porque ninguém divulga). |
| 7. Acabamento dos modos | spec 01, v1.1 | "Tudo" para todo mundo com empresa (lembra o último modo), sem tela em branco no `/modos`, boas-vindas curtas na primeira vez em cada modo, conta sem empresa com `activeCompany` velho não monta a moldura errada, cópia morta do menu (`NavigationDrawer.vue`) removida. |

Terceira leva (10/12, "padrão experiência da Apple", até 9 agentes): `08-telas-do-dia.md` (auditoria de uso e correções de Board, Tarefas, Relatório, Meu tempo, Notas, Drive e Roadmap), `09-experiencia.md` (regras X1 a X10 e a infraestrutura comum: movimento, Desfazer, otimista, pré-carregamento, esqueleto, folha de baixo, PWA, pacote de entrada 30% menor), `10-comentarios.md` (respostas, menções, não lidos, editar e apagar com Desfazer, envio otimista), `11-horas-por-empresa.md` (horas e custo estimado por empresa no Financeiro), `12-rodizio-de-chave.md` (a chave de cifra de produção era a pública do código: rodízio sem perda), `13-celular.md` (topo e barra de baixo do celular). A auditoria de segurança da parte 1 está registrada nas specs 02, 03 e 04 (Change Log).

**Estado em 10/12, 16h:** partes 1 a 3 em produção (API 803dd4e, front 3da38fc; migration `20261210120000` aplicada e resolvida). Partes 4 a 13 prontas no código, na onda de testes única antes da publicação 2 (migration `20261210200000_central_parte_2`, só acréscimos).

**Estado em 10/12, 18h30: partes 1 a 13 em produção.**
- API 87681b6, front 183d616.
- Migration `20261210200000_central_parte_2` aplicada antes do deploy; falta o `migrate resolve` dela, que é do dono.
- Rodízio da chave feito (spec 12, kid `e468caae`).
- A onda final pegou dois bugs reais:
  - o mascote do assistente cobria o Salvar das Configurações do Financeiro (regra "Canto do mascote" no src/CLAUDE.md);
  - o 404 de asset da Vercel não funcionava (catch-all agora `/((?!assets/).*)`).
- A conferir em aparelho real: o primeiro toque depois de fechar a folha arrastando (spec 13).

Decisões novas:

| # | Decisão | Motivo |
|---|---|---|
| D15 | **Leitura da nota é determinística** (XML da NFS-e padrão nacional, ABRASF e NF-e modelo 55; PDF pelo texto com o leitor de PDF que o OCR já usa). Nada de modelo de IA: o que não foi lido fica para a pessoa digitar, e a tela mostra de onde cada valor veio. | Confiável, grátis e auditável; o dono pediu utilidade sem IA de vitrine. |
| D16 | **Pix estático (BR Code) gerado no servidor** a partir dos dados de recebimento cifrados; o Nevo não movimenta dinheiro nem fala com banco. | Tira a parte chata (pedir a chave, digitar o valor) sem risco financeiro nem contrato com banco. |
| D17 | **Dados de recebimento só em claro para a pessoa e para quem é MANAGER de uma empresa para a qual ela enviou nota.** | Chave Pix e conta são dados pessoais. |
| D18 | **O ADMIN da empresa sempre define a equipe do financeiro** (os papéis, inclusive o próprio), sem ver valor combinado até se pôr como Responsável. O histórico registra "como Admin da empresa" e os Responsáveis são avisados. Substitui a parte de F3 que trancava o ADMIN fora quando já havia MANAGER. | 10/12: o Nicolas definiu o Emilio como primeiro responsável da EMMI sem se incluir e perdeu o acesso. Quem administra a empresa não pode ficar trancado fora. |
| D19 | **Financeiro num lugar só** ([14-financeiro-um-lugar-so.md](../2026/q4/q4-3/central/14-financeiro-um-lugar-so.md)): o gasto da ala vira lançamento da empresa da marca (`FinanceEntry` com `marketingGroupId`), o menu cai para 6 itens e a área "Marketing" vira filtro. Revoga a F13 da spec 02. | "Não se fundiu, tá muito espalhado" (Nicolas, 10/12). |

## Fora do escopo do épico

- Emissão de NF-e, SEFAZ, leitura fiscal do XML, conciliação bancária, boleto, PIX, DRE contábil.
- Agendamento em grupo ou rodízio, cobrança no agendamento, Outlook ou iCloud como agenda do anfitrião.
- Refazer o board ou os cards (a rodada "não IA" é outra).
- Freelancer sem empresa enviando nota: a nota é sempre para uma empresa da qual a pessoa é membro (em produção ninguém está sem empresa hoje).
