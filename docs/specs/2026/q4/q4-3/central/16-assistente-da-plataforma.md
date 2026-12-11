# 16. Assistente da plataforma (agente que entende o Nevo)

| Campo | Valor |
|---|---|
| Status | Concluído (11/12/2026, local; publicação aguarda o ok do Nicolas) |
| Versão | 1.1 |
| Criada | 11/12/2026 |
| Épico | [central-de-ferramentas](../../../../epicos/central-de-ferramentas.md) |
| Pedido | Nicolas, 11/12: "nosso agente de ia poderia ser um agente mesmo, que tira dúvida das coisas, ajuda a criar tarefas, conversa, dá ideias, melhora texto, um agente da plataforma que entende tudo dela" |

## Problema

O assistente de hoje (mascote no canto, `AssistantPanel.vue` + `POST /copilot/agent`) é um buscador com conversa:

- só **lê** 7 coisas (tarefas, uma tarefa, notas próprias, eventos, comentários, feed, busca semântica);
- **não conhece a plataforma**: não sabe responder "como lanço uma nota fiscal", "onde encurto um link", "o que é Revisados";
- **não faz nada**: "cria uma tarefa pra revisar o contrato na sexta" não vira tarefa;
- **não sabe onde a pessoa está**: com a tarefa aberta, "melhora essa descrição" não funciona;
- perde a conversa no reload;
- usa `claude-sonnet-5` com o dia de hoje e o nome da pessoa dentro do bloco cacheado (o cache vira por pessoa e por dia).

## Research (o que existe e vale reaproveitar)

- API `src/copilot/agent.service.ts`: laço manual de tool use com `client.messages.stream`, eventos por socket `assistant:delta|tool|done|error` para a sala `user:<id>`, ferramentas escopadas no handler (o modelo nunca recebe `companyId`). Controller com `JwtAuthGuard + CompanyRoleGuard`, `x-company-id` obrigatório, throttle 10/min.
- `ANTHROPIC_API_KEY` está definida na Railway; `ANTHROPIC_MODEL` não (o padrão do código vale). SDK `@anthropic-ai/sdk` 0.91.1 (aceita qualquer string de modelo; `strict` existe no tipo da ferramenta; não tem `fallbacks` tipado).
- Serviços prontos para ler com as regras de acesso de cada um: `today` (o "Hoje"), `time-tracking`, `booking`, `short-link`, `marketing/*`, `finance` (`FinanceAccessService` + `FinanceReportsService`), `feed`, `intelligence`.
- Front: `src/composables/useAssistant.ts` (estado de módulo), `AssistantPanel.vue`, `AssistantLauncher.vue`, `service/ai/ai-service.ts`, `service/realtime/realtime-service.ts` (fanout dos eventos `assistant:*`). O catálogo de telas é `src/config/nav-catalog.ts`.

## Decisões

- **D1. Modelo.** Variável própria `ASSISTANT_MODEL`, padrão `claude-opus-5-5`, `output_config.effort: 'medium'`, sem `thinking` (no Opus 5.5 ele é adaptativo e não desliga; mandar `disabled` dá 400), sem `temperature`. `max_tokens` 16000 por volta (streaming). Teto de 8 voltas. Os outros usos do Claude (bug report, OCR) seguem no `ANTHROPIC_MODEL` deles, sem mudança.
- **D2. Conhecimento da plataforma.** `workflow-api/src/copilot/platform-guide.ts` exporta `PLATFORM_GUIDE` (markdown pt-BR): os modos, cada ferramenta com a rota e para que serve, como fazer as tarefas comuns passo a passo, os nomes da tela (status "A fazer, Em andamento, Em teste, Revisados, Concluído"), quem vê o quê (papéis), e o que o assistente consegue e não consegue fazer. É escrito lendo o front de verdade (rotas, rótulos e botões), nunca de memória.
- **D3. Cache.** `system` em dois blocos: (1) regras do agente + `PLATFORM_GUIDE`, com `cache_control: {type:'ephemeral'}`, IGUAL para todo mundo; (2) contexto volátil depois do ponto de cache: data e hora em São Paulo, nome e papel da pessoa, empresa ativa, modo e tela atual. Lista de ferramentas em ordem fixa. Conferir `usage.cache_read_input_tokens > 0` na segunda pergunta (log de debug).
- **D4. Ler mais da plataforma**, sempre pelo serviço dono e com a regra de acesso dele (nunca Prisma cru que pule a regra):
  - `my_day`: o "Hoje" da pessoa (o que precisa dela agora);
  - `list_months`: trimestres e meses da empresa (para saber onde criar tarefa);
  - `list_people`: membros da empresa ativa (id e nome) para responsável e menção;
  - `my_time`: cronômetro ligado, horas de hoje e da semana;
  - `my_bookings`: próximas reuniões agendadas pela página dela;
  - `search_short_links`: links curtos da pessoa e da empresa;
  - `marketing_overview`: só para quem está na ala (aprovações pendentes, próximos posts, eventos);
  - `finance_overview`: só para quem tem acesso ao financeiro (resumo do mês no escopo dela).
  - As 7 de hoje continuam.
- **D5. Agir sem escrever: proposta e confirmação.** O agente NUNCA grava. Ferramentas `propose_*` validam e resolvem os dados no servidor e emitem `assistant:proposal`; a pessoa confirma num cartão e o FRONT chama o endpoint que já existe, com a autenticação dela (as regras de permissão de hoje valem sem nada novo). Ações:
  - `propose_create_task` (mês, título, descrição, prazo, status, responsáveis);
  - `propose_update_task` (status, prazo, título, descrição, responsáveis);
  - `propose_comment` (comentário numa tarefa);
  - `propose_note` (nota nova);
  - `propose_short_link` (URL, aceita a URL com UTM colada; escopo empresa ou pessoal);
  - `propose_start_timer` (cronômetro numa tarefa).
  Resultado para o modelo: `{ ok: true, proposalId }` ou `{ error }` com o motivo, para ele corrigir. Regra do prompt: depois de propor, dizer em uma frase que o cartão está pronto para conferir; nunca dizer que já criou.
- **D6. Cartão de proposta.** Mostra os campos já resolvidos (nomes, não ids), editáveis (título, prazo, mês, responsáveis, descrição, URL). Botões "Criar" (ou o verbo da ação) e "Descartar". Confirmado: o cartão vira "Feito" com link para o item; a conversa ganha um turno sintético do assistente ("Ação confirmada: tarefa X criada em Dezembro") para o agente saber no próximo pedido. Erro do endpoint: mensagem do servidor no cartão, cartão continua editável.
- **D7. Contexto da tela.** O front manda `context` em cada pergunta: `{ path, title?, mode?, taskId?, monthId?, noteId? }`. A API valida formato e tamanho e põe no bloco volátil; o agente usa as ferramentas para buscar o conteúdo (id inválido só faz a ferramenta responder "não encontrado").
- **D8. Conversa que sobrevive ao reload.** `localStorage` por pessoa e empresa, últimas 40 mensagens, com os cartões e o estado deles. "Nova conversa" limpa.
- **D9. Erros honestos.** `stop_reason: 'refusal'` vira "Não posso ajudar com esse pedido." (sem fallback de servidor: o SDK 0.91 não tipa `fallbacks`; trocar o SDK de versão mexe no bug report e no OCR e fica fora); `max_tokens` termina a resposta com o aviso de que foi cortada; erro de API vira a mensagem de hoje. Nunca vazar nome de variável.
- **D10. Teto de uso.** Além do throttle de 10/min, no máximo 200 perguntas por pessoa por dia (contador em memória por processo; a Railway roda uma instância). Passou: "Você chegou ao limite de hoje do assistente."
- **D11. Sugestões pela tela.** Os botões de sugestão do painel mudam com o modo e a tela: Board ("O que tenho pra hoje?", "Criar tarefa a partir de uma ideia", "Tarefas atrasadas"), Marketing ("O que falta aprovar?", "Encurtar um link com UTM", "Ideias de post"), Financeiro ("Como está o mês?", "Como lanço uma nota fiscal?"). Com tarefa aberta: "Melhorar a descrição desta tarefa", "Resumir esta tarefa". Links internos da resposta (`/tasks/...`) abrem pelo router, sem recarregar.
- **D12. Fora do escopo.** Gravar direto sem confirmação; financeiro com escrita (lançamento pelo assistente); quem não tem empresa (o copiloto exige `x-company-id`; o painel diz isso com honestidade); voz; anexos e imagens; trocar o SDK de versão.

## Contrato API e front

`POST /copilot/agent` (body):

```ts
{
  question: string;            // obrigatório, até 4000 caracteres
  runId: string;               // obrigatório
  history?: { role: 'user' | 'assistant'; content: string }[];
  context?: {
    path: string;              // até 300
    title?: string;            // até 120
    mode?: 'board' | 'marketing' | 'finance' | 'all';
    taskId?: string; monthId?: string; noteId?: string;   // até 64 cada
  };
}
```

Eventos de socket (sala `user:<id>`), os 4 de hoje mais um:

```ts
'assistant:proposal' -> { runId: string; proposal: AssistantProposal }

type AssistantProposal =
  | { id: string; kind: 'create_task'; summary: string;
      data: { monthId: string; monthLabel: string; title: string; description: string /* texto simples, parágrafos por \n */;
              dueDate: string | null /* YYYY-MM-DD */; status: 'TODO'|'IN_PROGRESS'|'IN_TESTING'|'REVIEWED'|'DONE';
              responsibles: { id: string; name: string }[] } }
  | { id: string; kind: 'update_task'; summary: string;
      data: { taskId: string; monthId: string; taskTitle: string;
              changes: { title?: string; description?: string; dueDate?: string | null; status?: string;
                         responsibles?: { id: string; name: string }[] };
              before: { title: string; description: string; dueDate: string | null; status: string;
                        responsibles: { id: string; name: string }[] } } }
  | { id: string; kind: 'add_comment'; summary: string;
      data: { entityType: 'ACTIVITY'; entityId: string; monthId: string; entityTitle: string; body: string } }
  | { id: string; kind: 'create_note'; summary: string; data: { title: string; content: string } }
  | { id: string; kind: 'create_short_link'; summary: string;
      data: { targetUrl: string; label: string | null; scope: 'company' | 'personal';
              utm: { source?: string; medium?: string; campaign?: string; term?: string; content?: string } } }
  | { id: string; kind: 'start_timer'; summary: string; data: { taskId: string; monthId: string; taskTitle: string } };
```

O front decide o endpoint de cada `kind` (os que a tela já usa para a mesma ação) e converte o texto simples da descrição no HTML que o editor grava.

## Critérios de aceite

- AC1. "Como eu encurto um link com UTM?" responde com o caminho certo da tela (Marketing, Divulgação, Encurtador) e um link que abre a tela pelo router.
- AC2. "Cria uma tarefa pra revisar o contrato da PetJourney na sexta, pro Leonardo" mostra um cartão com mês certo, prazo na sexta, responsável Leonardo; "Criar" cria pela rota de sempre e o cartão vira link para a tarefa. Nada é gravado antes do clique.
- AC3. Com uma tarefa aberta, "melhora a descrição dessa tarefa" propõe `update_task` com o texto novo e mostra antes e depois; confirmar grava.
- AC4. Responsável que não é da empresa, mês de outra empresa ou URL inválida: a ferramenta devolve erro, o modelo corrige ou pergunta, nenhum cartão inválido aparece.
- AC5. Pessoa sem acesso ao financeiro pergunta "como está o caixa": o agente diz que ela não tem acesso, sem número nenhum.
- AC6. Reload no meio: a conversa e os cartões voltam; "Nova conversa" limpa.
- AC7. Segunda pergunta na mesma hora tem `cache_read_input_tokens > 0` (log).
- AC8. Recusa, corte por tamanho, API fora e limite diário mostram mensagem honesta, nunca "carregando" eterno.
- AC9. `npm test` e `tsc --noEmit` da API, `vue-tsc --build` do front, limpos. Nenhum "—" em texto visível.

## Testes

- API: specs do agente com o cliente do Claude falso (roteiro de `tool_use` gravado): cada ferramenta nova com escopo (empresa errada não vaza), cada `propose_*` válido e inválido, o evento `assistant:proposal`, recusa e `max_tokens`, teto diário, `context` inválido recusado pelo DTO.
- Front: teste de unidade da conversão do cartão para o corpo de cada endpoint e da persistência; roteiro de tela no harness com o socket falso emitindo a proposta e o clique em "Criar" chamando a rota real da API local.

## Resultado (11/12/2026)

Testado com o Claude de verdade (Opus 5.5, a chave da Railway injetada no harness sem imprimir), pela API e pela tela (`scripts/harness/assistente-e2e.cjs`, 20/20).

- **AC1, atendido:**
  - a pergunta "Como eu encurto um link com UTM?" respondeu com o caminho (Marketing, Divulgação) e o link `[Encurtador](/links)`;
  - o clique abre `/links` pelo router, sem recarregar.
- **AC2, atendido:**
  - "Cria uma tarefa... na sexta, pro Marcel" mostra o cartão com o mês certo, o prazo e o Marcel;
  - nada é gravado antes do clique;
  - "Criar tarefa" grava com o prazo e o responsável, e o cartão vira link para a tarefa.
- **AC3, atendido:** com a tarefa aberta, "melhora a descrição" propõe o antes e o depois; salvar grava em HTML.
- **AC4, atendido:**
  - pedido com "Joaquim", que não é da empresa: o agente lista quem é da empresa e pergunta o que fazer, sem cartão;
  - os casos de mês de outra empresa e de URL inválida estão cobertos nos specs da API.
- **AC5, atendido:**
  - a Ana, sem financeiro, recebe "não tem acesso" e nenhum número;
  - quem só vê a ala recebe só o recorte dela, dito com todas as letras.
- **AC6, atendido:** depois do reload, a conversa e o cartão (feito) voltam; "Nova conversa" limpa.
- **AC7, atendido:**
  - da segunda pergunta em diante, `cache_read_input_tokens` fica em cerca de 21 mil, e só o volátil é escrito;
  - custo de cerca de 1 centavo de dólar por pergunta.
- **AC8, atendido:** recusa, corte por tamanho, API fora e teto diário estão nos specs da API; a mensagem pendente no reload volta como erro honesto.
- **AC9, atendido:** API com `npm test` (3401 passaram) e `tsc` limpos; front com `vue-tsc --build` limpo; o guia não tem travessão.

## Change Log

- 1.0 (11/12/2026): criada.
- 1.1 (11/12/2026): concluída.
  - Arquivos:
    - API: `copilot/assistant-*.ts`, 22 ferramentas;
    - front: `components/assistant/*`.
  - Fora do previsto:
    - `get_note`, para o `noteId` do contexto;
    - `my_day` lê as fontes do Hoje uma a uma, sem o `today()`, que sincroniza o Google e grava;
    - na 8ª volta vai `tool_choice: none`;
    - teto de 10 cartões por resposta.
  - Ficou de fora:
    - a conversa não é apagada no logout (fica no `localStorage` por pessoa);
    - quem não tem empresa não usa o assistente.
