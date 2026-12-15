# 19. Visual da página pública de agendamento (iOS + Notion)

- **Status:** Em produção desde 15/12/2026 (front `672adc2`, build `mxp8ys3f-gdqxru`)
- **Criada em:** 15/12/2026
- **Escopo:** só a página pública: `/agendar/:slug`, `/agendar/:slug/:eventSlug` (horário, dados, confirmação) e `/reuniao/:token`. A prévia da marca no painel acompanha. Nada de API, nada de migration.
- **Depende de:** [18-agenda-tela-cheia-e-marca.md](./18-agenda-tela-cheia-e-marca.md) (moldura em tela cheia, marca, coluna de 400 px).

## Problema

Depois da spec 18, o dono achou a página feia: "ta feio as cores e td mais, n ta premium". A causa principal era a página herdar o acento padrão do app (verde-água) e o `--accent-wash` dele na coluna inteira, mais a Figtree e os tamanhos densos do painel (13 px). Pedido: chegar o mais perto possível do iOS e do Notion, sem cara de IA.

## Decisões

| # | Decisão | Por quê |
|---|---|---|
| D1 | Paleta própria da página (`styles/public-page.css`) presa em `.pbf` e `.bk-pub-layer`, nunca no `<html>` | O `applyThemeTokens` grava as variáveis em linha no `<html>`; a raiz da página redefine e os filhos herdam. O tema e o acento do app não mudam. |
| D2 | Neutros quentes do Notion (`#f7f7f5` na coluna, fios `rgba(55,53,47,.1)`, textos `#1d1d1f` a `#6f6e6a`); escuro `#191919`/`#202020` | Estrutura cinza quente, cor só no que é ação ou escolha. `--text-3` escurecido de `#787774` para `#6f6e6a` para passar 4,5:1 também sobre a coluna. |
| D3 | Sem cor de marca, o acento é o azul do sistema da Apple (`#0071e3`, tinta `#0062c4` / `#4aa3ff`) | O verde-água do app era o que mais pesava. A cor da marca (`brandStyle`) continua passando por cima. |
| D4 | Fonte do sistema (`-apple-system`, SF, Segoe UI Variable) | É o que dá a leitura de iOS no iPhone e no Mac; no Windows cai na Segoe. |
| D5 | Peças por `.pbf .bk-*` no mesmo arquivo | Botão cheio cinza (secundário) e azul (principal), campo preenchido sem borda até o foco com anel, durações como controle segmentado, avisos sem borda. O painel do anfitrião fica intacto. |
| D6 | Calendário no jeito do iOS | Mês em 19 a 21 px, setas redondas na cor de ação, dias em círculo de até 54 px com 16 a 17 px; livre em azul claro, escolhido cheio, hoje com ponto. |
| D7 | Horários: contorno fino, 48 px, raio 12; escolhido fica cinza e abre "Próximo" azul ao lado | O gesto do Calendly com o acabamento do iOS. No celular, grade de 3 e "Próximo" preso no pé com sombra neutra. |
| D8 | Lista de tipos como lista agrupada do iOS | Um bloco só, fios que começam no texto, duração em caixa neutra, ponto da cor do tipo, chevron cinza. Até 720 px, uma coluna. |
| D9 | `BookingSteps` vira "Passo N de 3" com barra de três segmentos | Os círculos numerados liam como formulário de sistema. A lista (`ol`, `aria-current="step"`) continua para leitor de tela. |
| D10 | Confirmação com o check verde cheio do iOS, título de 26 a 30 px, resumo como lista agrupada cinza, "Adicionar à agenda" com botão tingido | Hierarquia de iOS; nada de brilho, gradiente ou vidro. |
| D11 | `brand-tokens.ts` mede a tinta da marca contra as superfícies da nova paleta (`SURFACE` escuro `#191919`, mais `SIDE`) | A tinta precisa passar 4,5:1 também sobre a coluna cinza. Teste atualizado. |
| D12 | Prévia do painel (`BookingBrandPreview`) com a classe `bk-pub-layer` | O dono vê a página como ela é, inclusive a fonte e a coluna. |

## Arquivos

- `src/features/booking/styles/public-page.css` (novo): paleta, tema escuro, fundo do `<html>` com `bk-public`, peças `.pbf .bk-*`, lista de fusos `.bk-pub-layer`.
- `components/PublicBookingFrame.vue`: template e estilo refeitos; contador de molduras para a classe `bk-public` do `<html>` (a incorporada não ganha).
- `components/SlotPicker.vue`, `BookingSteps.vue`, `BookingSummary.vue`, `AddToCalendar.vue`, `BookingForm.vue`, `TimezoneSelect.vue` (gatilho em linha e `bk-pub-layer` no popover só na variante `inline`).
- `public/PublicBookingPageView.vue`, `PublicBookingEventView.vue`, `PublicBookingManageView.vue`: cabeçalhos de 24 a 28 px, estados com ícone de 56 px, voltar com chevron.
- `brand-tokens.ts` e `scripts/harness/brand-tokens.test.mjs`.
- `components/host/BookingBrandPreview.vue`.
- `scripts/harness/booking-shot.mjs`: os cenários públicos rodam sem login (o login só quando há cenário `host-*`).
- `src/CLAUDE.md` (item 13 da seção de agendamento) e `features/whats-new/releases.ts` (`2026-12-15-agenda-visual`).

## O que foi preservado

Lógica, estado, chamadas de API, rotas, `postMessage` do embed, testids (`pbf-*`, `brand-*`), classes que os roteiros usam (`.pbf__brand`, `.pbf__step`, `.sp__*`, `.pb-type`, `.ev-*`, `.bs__time`, `.bk-*`), coluna de 400 px presa e da altura da janela, logo com no máximo 48 px.

## Critérios de aceite

- [x] Sem o verde-água do app em nenhum lugar da página pública (prints claro e escuro).
- [x] Com cor de marca (inclusive `#ffe600`), botão, dia escolhido, barra de passos e horários seguem a marca com contraste AA (teste de tokens e `booking-marca-e2e`).
- [x] Painel do anfitrião sem mudança (peças só por `.pbf .bk-*`; `booking-real-e2e` passa).
- [x] Sem rolagem lateral em 375, 768, 1024, 1280, 1440 e 1920.
- [x] Nenhum travessão em texto visível.

## Provas (15/12/2026)

- `vue-tsc --build` limpo.
- `brand-tokens.test.mjs`: 8/8. `whats-new.test.mjs`: 3/3.
- `booking-calendly-e2e.cjs` (API real do harness, Google falso): 79 ok, 0 falha.
- `booking-marca-e2e.cjs`: 91 ok, 0 falha (coluna de 400 px presa, logo até 48 px, `--accent-fg` do amarelo, `<html>` sem a cor, larguras sem rolagem lateral).
- `booking-real-e2e.mjs`: 32 ok, 0 falha (prévia, frase, pausada).
- Prints `booking-shot.mjs` claro e escuro em `d1440`, `d1024` e `m375` (lista, horário, dados, confirmada, gerenciar, marca, empresa, 404, carregando), olhados um a um.

### Em produção (15/12/2026)

- `nevo.fluviotec.com/version.json` trocou para `mxp8ys3f-gdqxru` depois do push de `672adc2`.
- `/agendar/nicolas` em 1440 e 375, claro e escuro, no Edge: 200; `<html>` com `bk-public`; fonte do sistema; `--pb-side` `#f7f7f5` no claro e `#202020` no escuro; nenhuma rolagem lateral; nenhum erro de JS.
- A lista de tipos e o passo do horário não puderam ser vistos lá. As duas páginas (`nicolas` e `luis`) ainda estão sem Google (`googleRefreshToken` nulo, leitura de 15/12), e a API responde "Agenda temporariamente indisponível", que aparece com o visual novo. Esses passos foram provados no harness (acima).

## Fora do escopo

Painel do anfitrião, e-mails, a prévia de link (OG). Hosts sem Google seguem com "Agenda temporariamente indisponível" (pendência da spec 18).
