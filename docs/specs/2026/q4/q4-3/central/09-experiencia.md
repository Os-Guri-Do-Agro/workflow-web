# Spec: Padrão de experiência do Nevo ("como usar um produto da Apple")

**Status:** Aprovado
**Autor:** Claude (Opus 5.5), orquestrador
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md`

> Nicolas, 10/12: "eu quero 100% de melhoria, e gostoso e otimizado também no uso; deve ser padrão experiência da Apple quando se usa as coisas, falta isso e acho que devemos entregar isso".

## O que "padrão Apple" quer dizer aqui

Não é visual de vitrine. O time já rejeitou gradiente, glass e animação gratuita (memória `ui-nao-ia`). É a sensação de usar:
- **responde na hora:** todo toque tem retorno em menos de 100 ms, e a tela já mostra o resultado antes da rede confirmar;
- **nada se perde:** o que dá para desfazer se desfaz, em vez de perguntar "tem certeza?";
- **o movimento explica:** só se anima o que muda de lugar ou de estado, sempre com a mesma física, e nunca para enfeitar;
- **sem espera visível:** a próxima tela já está carregada quando a pessoa clica, e voltar é instantâneo;
- **cada detalhe no lugar:** alvo do tamanho do dedo, foco visível, Esc fecha, texto que diz o que aconteceu.

## Regras (valem para TODO código novo ou mexido a partir de agora)

| # | Regra | Como verificar |
|---|---|---|
| X1 | **Retorno imediato.** Botão, linha clicável e card têm estado de pressionado (`:active` com `transform: scale(.98)` ou escurecimento de 4 a 6%, 80 a 120 ms). Ação que leva mais de 150 ms mostra progresso no próprio botão, sem bloquear a tela. | Roteiro: clicar e medir o primeiro quadro com mudança. |
| X2 | **Otimista nas ações do dia:** mover, concluir, mudar status, responsável, prazo, prioridade e tag; comentar; fixar; marcar como lido. A tela muda na hora pelo `setQueryData` do Vue Query; se a API recusar, volta ao estado anterior e explica num toast. | Roteiro com a API atrasada 2 s (`page.route`): a tela muda antes da resposta. |
| X3 | **Desfazer em vez de confirmar.** Ação reversível (lixeira, arquivar, concluir, remover da lista, desfixar) acontece na hora e mostra o toast "Desfazer" por 6 s. Diálogo de confirmação só para o que NÃO tem volta (apagar de vez, revogar acesso, pagar). | Nenhum `ConfirmDialog` novo para ação reversível. |
| X4 | **Sem espera visível.** Link do menu, do lançador e de lista pré-carrega no hover ou no foco (após 80 ms) o pedaço de código da rota e a consulta principal. Dados em cache aparecem na hora e se atualizam por trás (`staleTime` razoável, `placeholderData: keepPreviousData` em lista com filtro). Voltar para uma tela já vista não mostra esqueleto. | Roteiro: segunda visita sem esqueleto; trocar de filtro sem piscar a lista. |
| X5 | **Esqueleto com a forma final**, nunca spinner solto para conteúdo; o esqueleto aparece só depois de 200 ms (rede rápida não pisca) e ocupa o espaço exato, sem empurrar a tela quando o conteúdo chega (CLS ~0). | Roteiro mede deslocamento. |
| X6 | **Um só sistema de movimento** (`plugins/motion` ou tokens CSS): durações 120, 200 e 320 ms; curva padrão `cubic-bezier(.2, 0, 0, 1)`; folhas, popovers e painéis com a curva de folha do iOS `cubic-bezier(.32, .72, 0, 1)`; só `opacity` e `transform`; `prefers-reduced-motion` desliga tudo que se move. Nada em laço, nada que anima sem a pessoa ter feito algo. | Grep: nenhuma duração ou curva solta em componente novo. |
| X7 | **Celular de verdade:** folhas de baixo com puxador e arrastar para fechar; ações de linha por deslize onde é natural (concluir tarefa); alvo mínimo de 44 px; respeita a área segura; nenhuma ação que só existe no hover; PWA instalável (manifest, ícones, `theme-color`, `apple-touch-icon`, tela cheia). | Roteiro a 375 px e Lighthouse PWA. |
| X8 | **Teclado e foco:** toda ação principal alcançável pelo teclado; Esc fecha o que está por cima e devolve o foco a quem abriu; Enter envia; atalhos no Ctrl K. | Roteiro só com teclado. |
| X9 | **Texto que fala como gente:** sucesso diz o que aconteceu ("Tarefa movida para Em teste"), erro diz o que fazer ("Sem conexão. Tentamos de novo quando voltar."), estado vazio diz o próximo passo. Sem travessão. | Revisão do texto. |
| X10 | **Orçamento de desempenho** (medido no harness, desktop): pacote de entrada no máximo o de hoje menos 25%; nenhuma rota com mais de 1,5 s até o conteúdo com cache frio; ações do dia com resposta visual em menos de 100 ms. | `vite build` + roteiro de medição. |

## Quem faz o quê

- **Agente EXPERIENCIA-BASE:** a infraestrutura comum (tokens de movimento, componente de toast com "Desfazer", ajudantes de atualização otimista para o Vue Query, pré-carregamento de rota e consulta, padrões do Vue Query, esqueleto com atraso, folha de baixo com arrastar, PWA, dieta do pacote de entrada) e a medição antes e depois.
- **Cada agente no seu território** aplica as regras nas telas que mexe, usando a infraestrutura comum assim que ela existir (e as regras de imediato).

## Como ficou (infraestrutura comum, agente EXPERIENCIA-BASE)

As regras acima não mudaram. Esta seção diz onde mora cada peça e como usar. Índice único: `import { ... } from '@/composables/ux'` (`src/composables/ux/index.ts`).

### Movimento (X6) e pressionado (X1)

- **Tokens:** `--motion-fast` 120 ms, `--motion` 200 ms, `--motion-slow` 320 ms, `--motion-ease` `cubic-bezier(.2,0,0,1)`, `--motion-ease-sheet` `cubic-bezier(.32,.72,0,1)`. Fonte única em `src/plugins/motion.ts` (`MOTION`, `EASE`, `motionMs()`, `prefersReducedMotion()`), aplicada no `:root` pelo `applyThemeTokens`. Os nomes antigos continuam; só os valores entraram na régua (180 virou 200, 280 virou 320, a curva padrão mudou).
- **Transições prontas** (`src/styles/motion.css`): `<Transition name="ux-fade">`, `ux-pop` (popover e menu), `ux-sheet` (folha), `ux-panel` (painel lateral) e `<TransitionGroup name="ux-list">` (pai com `position: relative`).
- **Pressionado:** todo `<button>` e `[role=button]` já afunda 2% sozinho (regra com especificidade zero: componente que desenha o próprio pressionado ganha). Para o resto: `v-press` (card, chip: afunda) e `v-press="'row'"` (linha larga: escurece 5%). Fora da regra: `data-no-press`, `[draggable=true]`, desabilitado.

```vue
<article v-press class="card" @click="abrir">…</article>
<li v-press="'row'" @click="abrir">…</li>
<Transition name="ux-pop"><div v-if="aberto" class="menu">…</div></Transition>
```

### Desfazer (X3): `undoToast`

`src/composables/ux/undo-toast.ts` (também em `useToast().undo`). Mesmo toast do app (vue-sonner), 6 s, pausa com o ponteiro e com o foco do teclado, `role="status"`, botão "Desfazer" com 44 px no toque, acima da tab bar no celular, Ctrl+Z (Cmd+Z) desfaz o último fora de campo de texto. Devolve `{ id, undo(), dismiss(), settled }` (`settled` resolve `'undone'` ou `'committed'`).

```ts
// Já gravou; Desfazer chama a volta.
undoToast({ message: 'Lançamento na lixeira', undo: () => restaurar(id) })
// Modo adiado: some da tela na hora e só grava quando o toast fecha sem Desfazer.
undoToast({ message: 'Nota arquivada', undo: () => voltarNaTela(antes), commit: () => api.arquivar(id), onCommitError: () => voltarNaTela(antes) })
```

### Otimista (X2): `useOptimisticMutation`

`src/composables/ux/optimistic.ts`. Aplica `update` em todas as consultas cuja chave começa com `queryKey` (lista com cada filtro), cancela busca em andamento, desfaz em erro com toast (frase da API, ou "Sem conexão. A mudança foi desfeita; tente de novo quando a internet voltar.") e botão "Tentar de novo", e busca de novo só quando a ÚLTIMA escrita pendente sobre a mesma lista termina. `rollback` opcional por patch (inversa, para escritas concorrentes). `undo` opcional mostra o toast "Desfazer" na hora.

```ts
const mover = useOptimisticMutation({
  mutationFn: (v: { id: string; status: Status }) => activityService.move(v.id, v.status),
  optimistic: (v) => [
    { queryKey: ['boards', monthId.value], update: (b) => moverCard(b, v.id, v.status) },
    { queryKey: ['activity', v.id], update: (a) => ({ ...a, status: v.status }) },
  ],
  error: 'Não deu para mover a tarefa.',
})
```

Para montar o próprio `useMutation`: `optimisticHandlers(queryClient, opções, tentarDeNovo)`.

### Pré-carregamento (X4): `prefetchRoute`

`src/composables/ux/prefetch.ts`, ligado no `main.ts` (`installPrefetch`). `prefetchRoute(to)` espera 80 ms de intenção (um alvo por vez) e baixa o código da rota e a consulta principal; `prefetchRouteNow(to)` sem espera; `cancelPrefetchRoute(to?)`. Rede 3G só código; 2G e economia de dados, nada. Consulta no máximo uma vez a cada 10 s por endereço, e só se o dado estiver velho.

- **Todo `<a href>` interno (RouterLink) já pré-carrega sozinho** no hover de 80 ms, no foco e no toque. `data-no-prefetch` tira um link.
- Botão que navega por `router.push`: `v-prefetch="'/time'"` (ou `prefetchRoute('/time')` no `@pointerenter`/`@focusin`).
- **Registrar a consulta principal da rota:** `meta: { prefetch: ({ route, queryClient }) => queryClient.prefetchQuery(xQuery(route.params.id)) }` no registro da rota (sai junto com o código), ou `export const prefetch: RoutePrefetch` num `<script lang="ts">` ao lado do `<script setup>` da view (sai quando o código chega). Use `prefetchQuerySafely` para busca que pode falhar (não deixa erro no cache). Padrões já registrados em `src/composables/ux/route-prefetchers.ts`: Tarefas do mês (`['boards', mês]` e, com `?task=`, `['activity', id]`) e Agendamentos (`['booking','overview']`).
- Com o navegador ocioso e rede boa, o código de Início, Tarefas, Board e Meu tempo desce sozinho (`warmRouteCode`), porque celular não tem hover.

### Padrões do Vue Query (X4)

`src/service/query-client.ts`: `staleTime` 2 min, `gcTime` 30 min (voltar não mostra esqueleto), erro 4xx não se repete (antes eram 7 s de esqueleto antes de "sem acesso"), rede e 5xx tentam mais 2 vezes, escrita não se repete sozinha. Lista com filtro: `useQuery({ ...FILTERED_LIST, queryKey, queryFn })` (`placeholderData: keepPreviousData`) e `isRefreshingList(query)` para o fio discreto de "atualizando" (`src/composables/ux/query.ts`). Esqueleto pela `isLoading`, nunca pela `isFetching`.

### Esqueleto com atraso (X5) e progresso no botão (X1)

- `components/ui/Skeleton.vue` ganhou `delay` (padrão 200 ms): ocupa o espaço desde o primeiro quadro, invisível, e só aparece se a espera passar de 200 ms. `:delay="0"` mostra na hora.
- `useDelayedFlag(origem, { delay, minDuration })` (`src/composables/ux/useDelayedFlag.ts`): a mesma regra para qualquer indicador. Botão: `const ocupado = useDelayedFlag(mutation.isPending, { delay: 150 })`.

### Folha de baixo (X7): `BottomSheet` e `AppDialog sheet-on-phone`

- `components/ui/BottomSheet.vue`: `v-model:open`, `label`, `dismissible` (padrão `true`), `max-height`; slots `header`, padrão e `footer`; evento `closed`. Puxador, arrastar para fechar (pelo puxador, pelo cabeçalho e pelo corpo rolado até o topo; gesto rápido também fecha; com `dismissible=false` só estica), curva de folha, Esc, foco preso e devolvido a quem abriu, área segura.
- `AppDialog` com `sheet-on-phone`: até 640 px o diálogo vira folha com puxador e arrastar; `persistent`/`loading` seguem travando. Desligado por padrão nesta rodada (61 diálogos de outros territórios).
- Folha própria (fora desses dois): `useSheetDrag({ panel, onDismiss, canDismiss })` (`src/composables/ux/useSheetDrag.ts`), com `onHandlePointerDown` no puxador e `bindScroller(corpo)`.

```vue
<BottomSheet v-model:open="aberto" label="Mover para">
  <template #header><h2 class="text-title">Mover para</h2></template>
  <ul>…</ul>
</BottomSheet>
```

### PWA e primeira pintura (X7, X10)

- `public/manifest.webmanifest` com ícones novos em `public/icons/` (gerados de `public/brand/marca.png`: `icon-192/512`, `maskable-192/512` com o rosto na zona segura, `apple-touch-icon` opaco de 180, `favicon-32`), `display: standalone`, `display_override`, atalhos. Sem service worker de cache (o `idle-sw.js` continua só de notificação).
- `public/theme-boot.js` (síncrono no `<head>`, arquivo externo por causa da CSP) marca `data-boot-theme` e o `theme-color` antes do JS: quem usa o tema escuro não vê mais o clarão branco na abertura. As cores do `<style>` do `index.html` são o `--bg` de `tokens.ts`.
- Figtree com `<link rel="preload">` injetado no build (`vite.config.ts`, `preloadFonts`).

### Dieta do pacote de entrada (X10)

O que pesava: `plugins/vuetify.ts` registrava TODOS os componentes e diretivas do Vuetify (`import * as components`), o que anulava o `autoImport` e punha 1,1 MB (sem minificar) de Vuetify e o CSS de todos os componentes na entrada; e a fonte `@mdi/font` (346 KB de CSS) carregava para 3 ícones vivos. Agora o Vuetify entra só onde o template usa, os ícones internos dele são SVG (`mdi-svg`) e a tela `/download` (a última com `mdi-*` viva) usa lucide. A Inter saiu do `main.ts` (não servia de reserva de uma fonte que também carrega).

| Pacote (vite build, 10/12) | Antes | Depois |
|---|---|---|
| JS de entrada | 1.203 KB (390 KB gzip) | **847 KB (283 KB gzip), -29,6%** |
| CSS de entrada (bloqueia a pintura) | 1.086 KB | **380 KB, -65%** |
| Entrada + rota, Dashboard | 2.009 KB | 1.654 KB (-17,7%) |
| Entrada + rota, Board | 2.024 KB | 1.698 KB (-16,1%) |
| Entrada + rota, Tarefas do mês | 2.184 KB | 1.859 KB (-14,9%) |
| Entrada + rota, Meu tempo | 2.032 KB | 1.677 KB (-17,5%) |
| Entrada + rota, Financeiro | 1.249 KB | 894 KB (-28,4%) |
| Entrada + rota, Agendamentos | 1.440 KB | 1.085 KB (-24,6%) |

O que sobra de grande na entrada e é de outro território: Vuetify das molduras (VOverlay, VMenu, VList, VCard, VImg), reka-ui e floating-ui das molduras, `socket.io-client` (~116 KB sem minificar; o `service/realtime/realtime-service.ts` pode importar sob demanda no `connect`), `CommandPalette` e `components/onboarding` montados no `AppShell` (podem ser `defineAsyncComponent`).

### Medição (roteiro `scripts/harness/experiencia-e2e.cjs`)

Build de produção (`vite preview`), API do harness, mediana de 3 rodadas. "Frio" = contexto novo; "quente" = recarregar com o cache HTTP; "volta" = sair e voltar pelo roteador (Vue Query quente). Tempo até o conteúdo = última mudança estrutural do DOM com a view da rota montada, a API ociosa e nenhum esqueleto à vista.

ANTES (10/12, antes das peças):

| Tela | 1440 frio | 1440 quente | 1440 volta | 375 frio | 375 volta | Req. (dup., cascata) | CLS 1440 / 375 |
|---|---|---|---|---|---|---|---|
| Dashboard | 1.771 ms | 413 ms | 39 ms | 866 ms | 38 ms | 16 (1, 2) | 0,005 / **0,111** |
| Board | **2.252 ms** | 997 ms | 110 ms | 1.179 ms | 106 ms | 15 (2, 2) | 0,005 / 0 |
| Tarefas do mês | **1.894 ms** | 627 ms | 117 ms | 1.157 ms | 97 ms | 18 (2, 3) | 0,040 / 0,038 |
| Detalhe da tarefa | 1.109 ms | 458 ms | 92 ms (esqueleto 3/3) | 1.171 ms | 67 ms (esqueleto 3/3) | 20 (2, 3) | 0,006 / 0 |
| Meu tempo | 1.161 ms | 608 ms | 75 ms | 1.052 ms | 67 ms | 21 (1, 2) | 0,056 / 0,013 |
| Financeiro | 1.009 ms | 650 ms | 25 ms | 1.506 ms | 23 ms | 15 (1, 2) | 0,007 / 0 |
| Agendamentos | 1.301 ms | 760 ms | 391 ms | 1.781 ms | 398 ms | 16 (1, 3) | 0,005 / 0 |

Ações com a API atrasada 2 s: mudar status 130 ms e concluir 88 ms (o painel já era otimista); **comentar 2.078 ms** (espera a rede).

Achados para os donos das telas: `GET /company` sai duas vezes em toda carga (moldura); a página `/tasks/:mês/:id` mostra esqueleto toda vez que volta; Tarefas do mês só pede o board ~1,5 s depois da moldura (o pedaço da rota, ~1 MB, chega em série: o pré-carregamento resolve no clique, não na abertura direta); Dashboard no celular desloca o layout (CLS 0,11).

DEPOIS: medir com `LABEL=depois ONLY=medir,acoes` no build novo (o roteiro grava `prints/experiencia/medidas-depois.json` ao lado do `medidas-antes.json`).

**Como rodar:** `npm i` não precisa. Banco `wf_ux` (`PGPORT=55442 bash marketing-db.sh wf_ux`), API na 3671, `vite build` + `vite preview --port 5272` (PREVIEW, com `VITE_API_URL=http://127.0.0.1:3671` no build) e `vite --port 5271` (WEB, para as peças isoladas). `DIST=<pasta do build> PGPORT=55442 HARNESS_DB=wf_ux node experiencia-e2e.cjs` roda tudo; `ONLY=movimento,pacote,pwa,prefetch,esqueleto,toast,folha,medir,acoes` escolhe partes. Testes de unidade: `node scripts/harness/experiencia-ux.test.mjs` (16 casos).

## Change Log

| Data | Quem | O quê |
|---|---|---|
| 2026-12-10 | Orquestrador | Spec criada a pedido do Nicolas. |
| 2026-12-10 | EXPERIENCIA-BASE | Seção "Como ficou": peças comuns, como usar e onde moram; dieta do pacote; medição de antes. |
