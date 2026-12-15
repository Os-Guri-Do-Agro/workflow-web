# Notas à vista e Nevo que se atualiza sozinho

- **Status:** Concluída e em produção (15/12/2026, front 372ff58)
- **Criada em:** 15/12/2026
- **Versão:** 1.0
- **Origem:** depois da publicação das notas v2 (spec [notas-v2-deliciosa.md](notas-v2-deliciosa.md)), o Nicolas disse: "eu não notei diferença nas notas".

## Problema

Duas causas, as duas conferidas:

1. **Aba aberta fica no código antigo.** O Nevo não confere se saiu versão nova. Quem deixa a aba aberta o dia todo segue no código de antes até recarregar, sem ver as notas novas nem o botão de novidades. Pior: depois do deploy, os pedaços de código antigos (`/assets/*-hash.js`) dão 404 (`vercel.json`), então abrir uma tela ainda não visitada pode quebrar.
2. **As notas v2 estão escondidas.** Quase tudo só aparece com uma tecla ou um menu: `/`, `@`, `#`, `[[`, `Ctrl+F`, `Ctrl+P` e o "…". A nota que já existe abre igual, a lista é a mesma e a barra é a mesma de 25 ícones. Prints de 15/12 em `scratchpad/notes-look/shots/antes-*`.

## Decisões

### Parte A: atualização (o app inteiro)

- **A1.** O build grava `dist/version.json` (`{ "id": "<id do build>" }`) e embute o mesmo id no código (`__NEVO_BUILD__`, `define` do Vite). Em `vite dev` o id é `dev`, e nada confere.
- **A2.** `src/lib/app-update.ts`, com a regra pura testada: conferir só com a aba visível, no máximo 1 vez por minuto e a cada 10 min. Erro de rede ou 404 não muda nada. A troca só conta se o id remoto existe e é diferente.
- **A3.** Com versão nova pronta, a **próxima navegação** vira carregamento completo do destino (`router.beforeEach` registrado por último: `window.location.assign(to.fullPath)`). As guardas de saída das telas (relatório não salvo) rodam antes, então nada se perde sem perguntar. A nota grava o rascunho local no `pagehide`.
- **A4.** Junto, um aviso discreto e único: "Saiu uma versão nova do Nevo", com "Atualizar agora". Nunca recarrega sozinho com a pessoa parada na tela.
- **A5.** `vite:preloadError` (pedaço antigo que sumiu no deploy): recarrega a página no destino, no máximo uma vez a cada 30 s (`sessionStorage`), para não entrar em laço.
- **A6.** `vercel.json`: `/version.json` com `Cache-Control: no-store`.

### Parte B: notas à vista

- **B1. Barra nova do editor** (`NoteToolbar.vue`, só das notas; o `TipTapToolbar` continua no relatório):
  - "Texto ▾" com Texto, Título 1 a 3, Citação e Bloco de código;
  - negrito, itálico, sublinhado, tachado, destaque, código e link;
  - lista, numerada e tarefas;
  - um botão **"+ Inserir"** com rótulo, que abre o MESMO menu "/" na posição do cursor;
  - "Mais ▾" com o alinhamento (usado em 1 das 32 notas de produção) e a divisória.
- **B2. "+" na alça do bloco**, ao lado da alça de arrastar, como no Notion: cria uma linha abaixo do bloco e abre o menu "/".
- **B3. Nota vazia oferece os modelos.** Embaixo do texto de exemplo aparece "Comece com" e os 6 modelos (Reunião, 1:1, Spec, Retrospectiva, Deploy, Diário), mais "Importar .md ou .docx". Escolher um preenche a própria nota (o título só se estiver vazio). Some quando a nota tem texto. Não aparece para quem só lê.
- **B4. Atalhos à vista no rodapé** (só no computador): `/` blocos, `@` pessoa, `#` tarefa, `[[` nota, `Ctrl P` ir para nota e `Ctrl /` atalhos. Cada um funciona com clique: escreve o gatilho no cursor (o menu abre), abre o "Ir para nota" ou abre os atalhos. Saem pela largura do próprio rodapé, nunca cortados embaixo do mascote (com a lista ao lado, a 1440, ficam os quatro primeiros).
- **B5. Histórico no topo:** um botão de relógio ao lado de Compartilhar, só com nota salva. Continua também no "…".
- **B6. Lista ao lado do editor** (`NoteSideList.vue`, a partir de 1280 px e fora do modo imersivo; a 1180 o texto ficava espremido):
  - tem busca, "Nova nota", as fixadas primeiro e depois as mais recentes;
  - cada linha mostra o título, uma linha do texto e a data, com a nota aberta acesa;
  - trocar de nota usa a rota (o editor já grava antes de trocar);
  - recolhe e abre por um botão, e a escolha fica em `localStorage` `notes.sideList`;
  - no celular não existe.
- **B7. Cabeçalho da página mais leve:** Pasta e tags numa linha discreta, sem cara de formulário (sem fio embaixo, sem caixa tracejada). O título ficou no tamanho de antes, que já era o maior da página, e "Editada às" não entrou: o "Salvo às HH:MM" do topo já diz isso, e repetir seria ruído.
- **B8. Entrada em "O que há de novo"** explicando onde está cada coisa.

## Fora do escopo

- Edição ao vivo com várias pessoas (P3).
- Mudar a página `/notes` (cartões). A lista lateral é do editor.
- Capa e ícone com seletor novo: continuam no "…".

## Critérios de aceite

- **AC1.** Uma aba aberta antes de um deploy, ao navegar depois dele, chega na versão nova. Prova: o id mudou no `version.json` e a navegação seguinte é carregamento completo; com o pedaço antigo em 404, a tela abre em vez de quebrar.
- **AC2.** Não entra em laço: `version.json` ausente, com erro ou igual não recarrega, e o `preloadError` recarrega no máximo 1 vez a cada 30 s.
- **AC3.** Uma nota com texto mostra, sem tecla nenhuma:
  - o "+ Inserir" na barra;
  - os atalhos no rodapé;
  - o histórico no topo;
  - a lista ao lado (a 1440 px).
- **AC4.** "+ Inserir", o "+" da alça e o `/` do rodapé abrem o menu de blocos, e escolher "Tabela" insere a tabela.
- **AC5.** A nota vazia mostra os modelos, e escolher "Reunião" preenche título e texto, que são gravados.
- **AC6.** Clicar em outra nota na lista lateral troca a nota sem perder o que foi digitado na anterior.
- **AC7.**
  - Nenhum travessão em texto visível;
  - `vue-tsc --build` limpo;
  - roteiros `notas-v2-e2e` e `celular-e2e` verdes;
  - o roteiro novo `notas-a-vista-e2e.cjs` verde;
  - prints a 1440 (claro e escuro), 1280 e 375.

## Resultado

15/12/2026, no harness (API real na 3661, banco `wf_wave`).

- **AC1 Atendido.** `app-update-e2e.cjs` com dois builds de produção de verdade: a aba no build A, depois do build B, mostra o aviso ao conferir e a troca de tela chega no B (script de entrada novo). A aba que abre uma tela ainda não baixada (o pedaço do A deu 404) recarrega já no destino, no B, sem tela de erro. 17 de 17.
- **AC2 Atendido.** No mesmo roteiro: `version.json` igual ou ausente não avisa nem recarrega, trocar só a query não recarrega, e o segundo pedaço sumido dentro de 30 s não recarrega. Regras em `app-update.test.mjs` (17) e `app-update-runtime.test.mjs` (3).
- **AC3 a AC6 Atendidos.** `notas-a-vista-e2e.cjs`, 38 de 38 (inclui rodapé sem corte a 1440, 1280 e 1180, e "Ctrl P" pelo rodapé com a lista recolhida).
- **AC7 Atendido.** Nenhum travessão em `features/notes`; `vue-tsc --build` limpo; `notas-v2-e2e` 22 de 22; `celular-e2e` partes `notas` (36) e `overflow` (15) verdes (a checagem "toolbar do topo" passou a procurar a `NoteToolbar`); unidade `notas-a-vista` (11), `notas-v2` (40), `notas-organizar` (16). Prints em 1440 claro, 1280, 375 escuro e o aviso de versão nova.

Decisões fora do que a spec previa:
- O aviso tem uma segunda linha ("Ela entra na próxima tela que você abrir.") e fica 15 s.
- Só TROCA DE TELA vira carregamento completo; query e parâmetro da mesma tela não (a nota nova ganha id pelo `router.replace` no meio da digitação).
- O `vite:preloadError` só recarrega dentro de uma troca de tela (até 3 s depois): o pré-carregamento no hover também dispara o evento, e recarregar por passar o mouse num link seria pior que o erro.
- Limite conhecido: trocar de nota pela lista lateral não pega a versão nova (é a mesma tela). A primeira publicação disto não ajuda as abas já abertas, que ainda não têm o código.

**Em produção (15/12/2026, ~19h50 UTC, front 372ff58 junto com 094dbea):** `https://nevo.fluviotec.com/version.json` responde `{"id":"mxp3j0x9-c8g9j1"}` com `Cache-Control: no-store, max-age=0`. A partir desta publicação, toda aba aberta passa a receber a versão nova sozinha nos próximos deploys.
