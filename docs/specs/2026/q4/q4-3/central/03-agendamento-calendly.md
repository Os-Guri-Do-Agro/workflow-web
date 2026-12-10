# Spec: Agendamento no nível do Calendly

**Status:** Implementado (aguardando a migration única do épico e o deploy)
**Autor:** Claude (Opus 5.5), agente Agendamento
**Aprovador:** orquestrador do épico (escopo aprovado em 10/12/2026)
**Criado em:** 2026-12-10
**Versão:** 1.2
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` (decisões D13 e D14 valem aqui)
**Spec original:** `docs/specs/2026/q4/agendamento-publico.md` (D1 a D11 continuam valendo, exceto onde esta spec diz o contrário)

---

## Visão Geral

O agendamento público do Nevo passa a fazer o que o Calendly faz no dia a dia: o tipo de reunião define onde ela acontece (Meet, telefone, presencial, link próprio), quanto pode durar (várias durações à escolha), o que perguntar, quem mais pode vir, quando lembrar e para onde mandar depois. O anfitrião controla o próprio dia (teto diário, agendas que contam como ocupado), gera links de uso único, incorpora a agenda no site dele e acompanha as reuniões num painel com busca, filtro, detalhe e "não compareceu". O convidado recebe lembrete do Nevo por e-mail, adiciona à agenda que usar e vê a reunião sempre igual ao que está no Google.

## Motivação

Pedido do Nicolas (10/12): "o agendamento é para funcionar igual um Calendly, fazer da melhor forma possível". A primeira versão (nov/2026) resolveu o essencial (horário livre no fuso certo, Meet, remarcar e cancelar por link), mas tudo que diferencia um tipo de reunião de outro era fixo, e a revisão encontrou 14 pontos de risco, entre eles reserva órfã, convite vivo depois de cancelado e reunião movida no Google que o Nevo não via.

---

## Research Findings

Levantamento no código de 10/12 (conferido arquivo a arquivo):

- **API** (`workflow-api/src/booking/**`): `BookingService` (público e anfitrião), `BookingSettingsService` (página e tipos), `BookingCalendarService` (Google), motor puro `engine/slots.ts` + `engine/tz.ts` com testes de DST. Lock por anfitrião (`pg_advisory_xact_lock`), throttle por IP, teto de 3 reuniões futuras por e-mail, Meet com releitura curta quando nasce pendente.
- **Front** (`work-flow/src/features/booking/**`): painel `/agendamentos` (abas Reuniões, Tipos, Horários, Página), páginas públicas `/agendar/:slug`, `/agendar/:slug/:eventSlug`, `/reuniao/:token`; `SlotPicker`, `TimezoneSelect`, `PublicBookingFrame`, folha global `styles/booking.css` (prefixo `bk-`). Regras de `src/CLAUDE.md`, seção "Agendamento público".
- **Infra:** `MailService.send` (SendGrid, devolve false sem configuração, nunca lança); `PushService.sendToUser` (nunca lança); `@Cron` sem trava distribuída (idempotência vem do banco); `frontendBaseUrl()`; sync do Google em `auth/google.service.ts` (`syncEventsFromGoogle`, chamado ao abrir o calendário).
- **Produção:** 2 páginas, 2 tipos, 0 reservas. Nada a migrar.
- **Vercel:** `vercel.json` com rewrite catch-all para o SPA e `X-Frame-Options: SAMEORIGIN` + `frame-ancestors 'self'` em tudo fora de `report|r|public|f`. A página pública não podia ser incorporada em outro site.

### Bugs encontrados (todos confirmados no código)

| # | Bug | Onde | Confirmado |
|---|---|---|---|
| 1 | Mover o evento no Google não muda `Booking.startAt/endAt` (nem o espelho, nem os lembretes) | `google.service.ts`, ramo do evento existente só olhava o `meetLink` | Sim |
| 2 | Reserva órfã: a linha é commitada antes do Google; processo que cai deixa a reserva sem evento, bloqueando o horário para sempre | `booking.service.ts` (create na transação, Google depois) | Sim |
| 3 | Google cria, a resposta se perde, o catch apaga a reserva: evento vivo no Google sem reserva | `booking.service.ts` (catch do createMeeting) | Sim |
| 4 | Cancelar com o Google desconectado só cancela no Nevo: o convite fica vivo e ninguém avisa o convidado | `cancel()` | Sim |
| 5 | Dois cancelamentos ao mesmo tempo duplicam o aviso (sem transação) | `cancel()` | Sim |
| 7 | Folga assimétrica: a folga do tipo da reunião EXISTENTE não valia (nem no motor nem no lock) | `withHostLock` e `loadBusy` | Sim |
| 10 | `notes` cru na descrição do Google, que o Google interpreta como HTML (link clicável forjado no convite) | `descriptionOf` | Sim |
| 11 | `IsISO8601` aceita data sem fuso; o servidor lia na hora da máquina | DTOs de slots, book e reschedule | Sim |
| 12 | Sem prazo mínimo para o convidado cancelar ou remarcar; remarcar não conferia tipo arquivado ou desligado | `assertModifiable`, `reschedule` | Sim |
| 13 | Meet pendente nunca preenchido na reserva | `createMeeting` (releitura única) | Sim |
| 14 | A mensagem do 429 revelava que o e-mail já tinha reuniões com o anfitrião | `withHostLock` | Sim |

---

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| C1 | **Local por tipo** (`locationKind`): `google_meet` (padrão), `phone_invitee` (o anfitrião liga para o número que o convidado informa), `phone_host` (o convidado liga para o número do anfitrião), `in_person` (endereço), `custom_link` (Zoom, Teams; só https). Sem Meet, nada de `conferenceData`: o texto vai no campo `location` do evento do Google e na descrição. Telefone do anfitrião, endereço e link só aparecem para quem JÁ marcou (convite, confirmação, link de gerenciar). | Endereço e telefone pessoal não devem ficar abertos a qualquer um que tenha o link da página. |
| C2 | **Perguntas próprias** (até 10; texto curto, texto longo, escolha única, múltipla escolha, telefone; obrigatória ou não), guardadas no tipo com id estável. As respostas são validadas contra as perguntas DO TIPO (nunca contra o que o cliente diz), guardadas na reserva com o rótulo da hora (`answers`), mostradas ao anfitrião e na descrição do Google escapadas. O campo "O que você quer tratar?" continua opcional. | Retrato com rótulo: o anfitrião pode mudar a pergunta depois sem bagunçar as respostas antigas. |
| C3 | **Convidados extras** por tipo (`maxGuests`, 0 = desligado, até 10). Entram como participantes no Google; repetido e o próprio e-mail do convidado são descartados. O teto de 3 reuniões futuras vale só para o e-mail do convidado. | Igual ao Calendly; o Google manda o convite a cada um. |
| C4 | **Várias durações por tipo** (`durationOptions`, até 6). `durationMin` é a pré-escolhida. Horários calculados para a duração escolhida (`/slots?duration=`), o POST só aceita duração oferecida, e remarcar mantém a duração da reunião marcada. | A mesma regra do motor para tudo: o que a tela mostra é o que o POST aceita (D3 da original). |
| C5 | **Teto diário do anfitrião** (`BookingPage.dailyLimit`), somando todos os tipos, além do teto por tipo. Vale no motor e no lock. | Pedido explícito; o teto por tipo não protege quem tem 3 tipos. |
| C6 | **Agendas que contam como ocupado:** a principal conta SEMPRE (é onde a reunião nasce); o anfitrião acrescenta outras do `calendarList` (até 19). Agenda extra com erro no free/busy (apagada, sem permissão) é ignorada com aviso no log; a principal com erro continua fechando a agenda (D5 da original). | Deixar a principal de fora permitiria marcar por cima de compromisso real; travar a página por uma agenda extra que sumiu tiraria o anfitrião do ar sem motivo. |
| C7 | **Lembretes do Nevo** por tipo (`reminderOffsets`, padrão 24 h e 1 h, de 5 min a 7 dias, até 5): e-mail ao convidado com o link de gerenciar e push ao anfitrião. Cron a cada 5 min. Idempotência por `BookingReminder` com chave `@@id([bookingId, offsetMin])`, inserida ANTES do envio (P2002 = outra instância já tratou). Lembrete só vale se o momento dele for depois de `Booking.scheduledAt` (quem marca para daqui a 2 h não recebe "faltam 24 h"); vários vencidos de uma vez saem como um só (o mais próximo). Remarcar ou mover no Google apaga as marcas da reserva. Antes de lembrar, a reserva é conferida no Google. O Nevo NÃO manda confirmação: o convite do Google é a confirmação. | Chave única pedida pelo orquestrador; `scheduledAt` evita a rajada de lembretes atrasados. |
| C8 | **Confirmação com "Adicionar à agenda":** Google (link de modelo), Outlook (outlook.live.com e outlook.office.com) e `.ics` gerado pela API (`GET /public/booking/manage/:token/event.ics`) com o UID do convite do Google (`<googleEventId>@google.com`), para importar sem duplicar. | A pessoa que não usa Google Agenda precisa de um caminho; o UID igual evita evento repetido. |
| C9 | **Redirecionamento opcional por tipo** (`redirectUrl`, só https, sem usuário e senha) com `redirectPassParams` repassando `invitee_full_name`, `invitee_email`, `event_start_time`, `event_end_time`, `event_type_name` (nomes do Calendly). A URL final é montada no servidor e vem na resposta do POST (`redirectTo`). | Nomes do Calendly: quem já tem integração não reescreve nada. |
| C10 | **Incorporar no site:** (a) inline: iframe de `/agendar/...?embed=1`, sem moldura, fundo transparente, altura enviada por `postMessage` (`nevo-agenda:height`); (b) popup: `public/embed/nevo-agenda.js` (JS puro, sem dependência) cria o overlay com o iframe, Esc fecha, foco preso e devolvido; o mesmo script faz o inline crescer com a altura. Eventos para a página que incorpora: `nevo-agenda:booked` (início, fim, tipo; sem e-mail nem token) e `nevo-agenda:redirect`. Tela "Incorporar no site" no painel com os trechos prontos e uma prévia real (o próprio script). `vercel.json` libera o frame só em `/agendar/*` (sem `X-Frame-Options` e sem `frame-ancestors` lá); `/reuniao/*` continua só no próprio site, e o link de gerenciar abre em aba nova dentro do embed. | Calendly faz exatamente isso. Liberar o frame só onde precisa mantém o resto protegido contra clickjacking. |
| C11 | **Tipo secreto** (`secret`): fora da lista da página, abre pelo link direto. **Link de uso único** (`BookingSingleUseLink`, token de 128 bits em `?link=`): o anfitrião gera por tipo, vale para uma reserva, expira em 1 a 90 dias (padrão 7), pode ser desativado; abre o tipo mesmo secreto ou desligado (o anfitrião abriu a exceção), arquivado não. O link é gasto na MESMA transação da reserva (lock do anfitrião); se o Google recusar e a reserva sair, o link volta a valer. Lista com status (valendo, usado, expirado, desativado), quem usou e "copiar". | Corrida de dois convidados com o mesmo link: o lock do anfitrião serializa e o segundo leva 410. |
| C12 | **Cor do tipo:** chave da paleta de tags (`TAG_COLOR_KEYS`), nunca hex; sem cor = a determinística do slug (`tagColorVar`). | Regra do design system. |
| C13 | **Prazo do convidado** (`inviteeCutoffMin`, 0 a 7 dias): depois dele, o link de gerenciar não cancela nem remarca e diz até quando dava; o anfitrião sempre pode. Remarcar exige tipo não arquivado e ativo (ou reunião vinda de link de uso único). | Bug 12. |
| C14 | **Painel do anfitrião:** `GET /booking/bookings/search` (escopo próximas, passadas, canceladas ou todas; tipo; busca por nome ou e-mail; páginas de 50; contadores por escopo) e `GET /booking/bookings/:id` (detalhe conferido no Google, com respostas, convidados, local e o link de remarcar). "Não compareceu" (`noShowAt`) só depois do início e reversível. Cancelar com motivo. O token do convidado nunca vai na lista, só no detalhe (o anfitrião pode reenviar o link). A rota antiga `GET /booking/bookings` continua com o mesmo formato. | Front e API sobem separados: a lista antiga não muda de formato. |
| C15 | **Prévia de link (og) por regra ESTÁTICA da Vercel, não por Routing Middleware.** `vercel.json` ganha dois rewrites ANTES do catch-all: `/agendar/:slug` e `/agendar/:slug/:eventSlug`, com `has` no `user-agent` (WhatsApp, facebookexternalhit, Facebot, Twitterbot, Slackbot, TelegramBot, LinkedInBot, Discordbot) e `missing` na query `abrir`, apontando para `https://srhub.up.railway.app/public/booking/og/...`. A API monta o HTML (`buildOgHtml`, testado em Node) e nunca lança (erro = prévia genérica). | Ver "Por que não Routing Middleware" abaixo. |
| C16 | **Correções dos bugs:** (1) sync do Google e `reconcile` (ao abrir o link do convidado, o detalhe do anfitrião e antes de cada lembrete) levam mudança e exclusão do Google à reserva, ao espelho e aos lembretes; (2) e (3) id do evento no Google FIXO por reserva (`nevo` + hex do id, base32hex): repetir o insert dá 409 e o evento é adotado; na dúvida o serviço pergunta ao Google pelo id; a varredura a cada 5 min adota ou libera reservas sem evento com mais de 3 min (chamadas ao Google com teto de 20 s); (4) cancelar sem Google cancela no Nevo, avisa convidado e extras por e-mail, marca `googleCancelPending` e a varredura apaga no Google quando a conexão volta (só se a reunião ainda não passou); (5) cancelar e remarcar com lock por reserva na transação: o segundo lê o estado novo e sai sem avisar; remarcar move no Google DENTRO da transação (Google recusou = nada mudou); (7) folga de cada reserva existente conta com a do tipo dela, no motor e no lock; (10) descrição escapada (`&`, `<`, `>`) e o espelho usa a mesma descrição; (11) instante só com fuso explícito (regex no DTO e no serviço); (12) C13; (13) varredura e `reconcile` gravam a sala do Meet quando fica pronta; (14) 429 com mensagem neutra. | Cada um com teste (Estratégia de Testes). |
| C18 | **O passado não se reescreve.** `reconcile`, a varredura de órfãs e o ramo de exclusão do sync do Google só mexem em reunião que ainda não acabou (`endAt > agora`). | Achado no E2E: o anfitrião que limpa a agenda depois de uma reunião via a reunião virar "cancelada" no histórico (e perderia o "não compareceu"). |
| C19 | **Conferência com o Google ao abrir uma tela tem teto de 4 s** (link do convidado e detalhe do anfitrião). Passou disso, vale o banco; a varredura confere depois. | Google lento não pode segurar a página do convidado por 20 s. |
| C20 | **Mover a reunião pelo calendário do Nevo** (`event.service.ts`, que já levava o horário à reserva) agora também zera `scheduledAt` e os lembretes da reserva, como os outros caminhos de mudança de horário. | Sem isso, o lembrete de 24 h já enviado para o horário antigo impediria o do horário novo. |
| C17 | **Google falso só no harness:** `HARNESS_GOOGLE_API_URL` (lida só com `NODE_ENV !== 'production'` E apontando para 127.0.0.1 ou localhost) troca o `rootUrl` do Calendar e dá um token de acesso falso de longa validade. `scripts/harness/fake-google.mjs` imita o subconjunto usado, com controle de falhas. | Exercitar a reserva de ponta a ponta sem tocar no Google real; nenhum efeito em produção. |
| C21 | **Endereço de uma reunião** (`/agendamentos?reuniao=<id do agendamento>`, pedido do Hoje, spec 05): abre a aba Reuniões com o detalhe daquela reunião por cima. O detalhe aberto mora na URL: clicar numa linha grava `?reuniao=`, fechar tira, recarregar reabre, voltar do navegador fecha; trocar de aba limpa. Abre na hora quando a reunião já está numa lista do cache (a página à vista ou as "próximas" do resumo); fora dela (passada, cancelada, outra página) pede `GET /booking/bookings/:id` e o diálogo usa esse detalhe sem pedir de novo; "abrindo a reunião..." só depois de 200 ms; id malformado é ignorado; 404 ou erro avisa e tira o parâmetro. O "Próxima reunião" do resumo abre o detalhe dela (antes só trocava de aba). A busca do painel passou a `...FILTERED_LIST` e o "atualizando..." só aparece enquanto o filtro anterior espera o novo (a atualização sozinha não anima). Funções puras em `booking-deeplink.ts` (`meetingIdFrom`, `bookingMeetingLink`, `findCachedBooking`). | O "Abrir" do Hoje levava à lista e a pessoa tinha que achar a reunião de novo (lacuna da spec 05). Na URL e não em estado da tela: o link do Hoje, do push e do sino passa a ser o mesmo. |

### Por que não Routing Middleware (C15)

Pesquisa na documentação atual da Vercel (10/12/2026: `vercel.com/docs/routing-middleware`, `.../js-reference`, `.../getting-started`, `docs/routing`, `docs/frameworks/frontend/vite`, `docs/project-configuration/vercel-json`):

- O `matcher` restringe a invocação ao caminho (seguro em tempo de execução), mas a documentação diz: "Your Routing Middleware must use the same runtime as your app. If the runtimes don't match, the build fails with `proxy_runtime_mismatch`", sem dizer como isso se aplica a um SPA estático do Vite; a página do Vite não menciona middleware. Um build quebrado travaria o deploy do front inteiro do épico.
- Exceção não tratada vira 500 (`MIDDLEWARE_INVOCATION_FAILED`) e erro no carregamento do módulo derruba `/agendar/*` para TODOS, inclusive pessoas: o risco cairia justamente na página que o pedido quer bonita e confiável.
- Não dá para validar localmente (`vite dev` não roda middleware; `vercel dev` exige a conta ligada) e cada visita humana a `/agendar/*` seria uma invocação cobrada.
- A própria Vercel recomenda: "If your routing logic doesn't need custom code, use static configuration instead of Routing Middleware". Robô + caminho é exatamente um rewrite com `has`.

Com a regra estática, pessoas nunca passam por código novo (o `has` não casa com navegador), o HTML é montado e testado na API, e a falha possível é só a prévia não aparecer (o comportamento de hoje). A ressalva: o `has` "não funciona localmente com `vercel dev`" (doc), então a prova local é estrutural (`scripts/harness/booking-og-vercel.test.mjs` confere a ordem das regras, o escopo `/agendar/` e a expressão contra user-agents de robô e de navegador) e o HTML é provado contra a API real do harness. Conferir no Preview com `curl -A "WhatsApp/2.23" <url>/agendar/<slug>` antes de produção.

---

## Modelo de dados (só acréscimos; migration gerada pelo orquestrador)

```prisma
model BookingPage {
  // + 
  dailyLimit      Int?
  busyCalendarIds Json @default("[]")
}
model BookingEventType {
  // +
  durationOptions    Json    @default("[]")
  locationKind       String  @default("google_meet")
  locationValue      String?
  questions          Json    @default("[]")
  maxGuests          Int     @default(0)
  reminderOffsets    Json    @default("[1440,60]")
  redirectUrl        String?
  redirectPassParams Boolean @default(false)
  secret             Boolean @default(false)
  color              String?
  inviteeCutoffMin   Int     @default(0)
  singleUseLinks     BookingSingleUseLink[]
}
model Booking {
  // +
  answers             Json     @default("[]")
  guests              Json     @default("[]")
  locationKind        String?
  location            String?
  scheduledAt         DateTime @default(now())
  noShowAt            DateTime?
  googleCancelPending Boolean  @default(false)
  reminders           BookingReminder[]
  singleUseLink       BookingSingleUseLink?
  @@index([status, startAt])
}
model BookingSingleUseLink { id, eventTypeId (FK cascade), token @unique, label?, expiresAt, usedAt?, bookingId? @unique (FK set null), revokedAt?, createdAt; @@index([eventTypeId, createdAt]) }
model BookingReminder      { bookingId (FK cascade), offsetMin Int, status @default("sent"), sentAt @default(now()); @@id([bookingId, offsetMin]) }
```

Tipos e status são TEXTO validado no código (`booking-config.ts`): valor novo não exige migration.

## Contrato da API

Anfitrião (JWT):

| Método | Rota | O quê |
|---|---|---|
| PUT | `/booking/page` | + `dailyLimit`, `busyCalendarIds` |
| GET | `/booking/calendars` | Agendas do Google com `selected` |
| POST/PATCH | `/booking/event-types[/:id]` | + `durationOptions`, `locationKind`, `locationValue`, `questions`, `maxGuests`, `reminderOffsets`, `redirectUrl`, `redirectPassParams`, `secret`, `color`, `inviteeCutoffMin` |
| GET/POST | `/booking/event-types/:id/links` | Links de uso único (lista; gera `{ expiresInDays?, label? }`) |
| DELETE | `/booking/links/:linkId` | Desativa |
| GET | `/booking/bookings/search` | `scope`, `eventTypeId`, `q`, `page`, `pageSize` → `{ items, total, page, pageSize, counts }` |
| GET | `/booking/bookings/:id` | Detalhe (com `manageUrl`) |
| POST | `/booking/bookings/:id/no-show` | `{ noShow }` |
| POST | `/booking/bookings/:id/cancel` | + resposta `googleRemoved`, `inviteeNotified` |

Público:

| Método | Rota | Novidade |
|---|---|---|
| GET | `/public/booking/pages/:slug/:eventSlug?link=` | `durations`, `location { kind, title, hint }`, `questions`, `maxGuests`, `color`, `inviteeCutoffMin`, `singleUse` |
| GET | `.../slots?start&end&duration&link` | instantes com fuso obrigatório |
| POST | `.../book` | + `durationMin`, `phone`, `answers`, `guests`, `link`; resposta + `redirectTo` |
| GET | `/public/booking/manage/:token` | + `answers`, `guests`, `location { kind, title, detail, url, phone }`, `canCancel`, `canReschedule`, `cutoffAt`, `durationMin` |
| GET | `/public/booking/manage/:token/event.ics` | `.ics` |
| GET | `/public/booking/og/:slug[/:eventSlug]` | HTML da prévia |

Códigos novos que a tela trata: **410** (link de uso único usado, expirado ou desativado), **400** do prazo do convidado.

---

## Riscos e Mitigações

| Nível | Risco | Mitigação |
|---|---|---|
| Alto | Convite do Google sem reserva, ou reserva sem convite (falhas parciais). | Id fixo do evento, consulta pelo id na dúvida, varredura de órfãs com teto de tempo; testes de cada caminho. |
| Alto | Mensagem dupla (lembrete, cancelamento) com mais de uma instância. | Marca inserida antes do envio com chave única; lock por reserva no cancelamento; testes de concorrência com mutex real no mock. |
| Alto | Incorporar abrir brecha de clickjacking no resto do site. | Frame liberado só em `/agendar/*`; `/reuniao/*` e o app continuam `SAMEORIGIN`. |
| Médio | Prévia de link pegar pessoa por engano (navegador com nome de robô). | Só tokens de robô no `has`; o HTML leva o link com `?abrir=1`, que a regra deixa passar. |
| Médio | Segurar o lock do anfitrião durante a chamada ao Google ao remarcar. | Teto de 20 s por chamada e 45 s na transação; volume baixo (uma agenda por pessoa). |
| Médio | Google lento na abertura do link do convidado (reconcile). | Best-effort: erro ou demora cai no que está no banco. |
| Baixo | Deploy do front antes da API. | Campos novos opcionais no front; a lista antiga mantém o formato. |

## Requisitos Não-Funcionais

- **Segurança:** todo texto de fora escapado no destino (Google, og, e-mail, .ics); `redirectUrl` e link próprio só https; token de gerenciar fora das listas; link de uso único de 128 bits.
- **Visual:** "não IA" (sem gradiente, sem glass, sem caixa alta, cor como sinal), tokens do tema, claro e escuro, 375, 768 e 1440 px, 5 estados em cada tela nova (carregando, vazio, erro, cheio, parcial). Página pública bonita e confiável.
- **Acessibilidade:** popup do embed com `role=dialog`, foco preso e devolvido, Esc fecha; campos com rótulo; alvos de 44 px no celular.

---

## Acceptance Criteria

### Comportamentais
- [x] **Given** um tipo com durações 15, 30 e 60 **When** o convidado escolhe 60 **Then** os horários mostrados cabem 60 min e a reunião criada no Google dura 60 min.
- [x] **Given** um tipo "Telefone (o anfitrião liga)" **When** o convidado marca sem informar o número **Then** a tela pede o telefone; **And** com o número, o evento no Google não tem Meet e tem o telefone no local.
- [x] **Given** um tipo com pergunta obrigatória e convidados extras ligados **When** o convidado responde e adiciona 2 e-mails **Then** a reserva guarda as respostas, os 3 e-mails entram como participantes no Google e o anfitrião vê as respostas no detalhe.
- [x] **Given** a reunião confirmada **When** a tela de confirmação abre **Then** há "Adicionar à agenda" com Google, Outlook e .ics (o .ics baixa um VEVENT válido com o UID do convite do Google).
- [x] **Given** um tipo com redirecionamento e "repassar dados" **When** o convidado confirma **Then** vai para a URL com `invitee_full_name`, `invitee_email`, `event_start_time`.
- [x] **Given** o teto diário do anfitrião em 1 **When** já existe uma reunião no dia (de qualquer tipo) **Then** nenhum tipo oferece horário naquele dia.
- [x] **Given** a agenda "Família" marcada como ocupado com um compromisso às 15:00 **When** o convidado abre o dia **Then** 15:00 não aparece.
- [x] **Given** um tipo secreto **When** alguém abre a página do anfitrião **Then** ele não aparece; **And** o link direto abre.
- [x] **Given** um link de uso único **When** alguém marca por ele **Then** a reserva é criada e o link passa a "usado"; **And** uma segunda tentativa mostra que o link já foi usado.
- [x] **Given** a página em `?embed=1` dentro de um iframe de outro site **When** carrega **Then** não há moldura nem fundo, a altura chega por postMessage e o popup do script abre, prende o foco e fecha com Esc.
- [x] **Given** prazo do convidado de 24 h **When** faltam 23 h **Then** o link de gerenciar não mostra cancelar nem remarcar e diz até quando dava; **And** o anfitrião cancela pelo painel.
- [x] **Given** a reunião arrastada no Google **When** o convidado abre o link de gerenciar **Then** vê o horário novo.
- [x] **Given** o painel **When** o anfitrião busca pelo e-mail e filtra por tipo **Then** a lista e os contadores mudam; **And** no detalhe marca "não compareceu" numa reunião passada e copia o link de remarcar.
- [x] **Given** o Google respondendo 503 ao criar, mas tendo criado o evento **When** o convidado confirma **Then** a reunião é confirmada uma vez só (sem evento duplicado nem órfão).
- [x] **Given** o robô do WhatsApp **When** pede `/agendar/<slug>/<tipo>` **Then** recebe og:title "<tipo> com <anfitrião>", og:description e og:image (provado na API e na regra estrutural do `vercel.json`; a regra da Vercel em si só dá para conferir no Preview, ver Rollout 4).

### Observáveis
- [x] `npx jest src/booking` verde, com um teste por bug confirmado.
- [x] `tsc --noEmit` (API) e `vue-tsc --build` (front) sem erro nos arquivos do agendamento; `eslint` limpo nos arquivos tocados.
- [x] `booking-calendly-e2e.cjs` 3 rodadas seguidas verdes; `booking-real-e2e.mjs` verde.
- [x] Nenhum `—` em texto visível; nenhum hex em componente; nenhum `<select>` nativo; nenhum `<v-icon>mdi-*` novo.

---

## Estratégia de Testes

- **Unitários (API):** `booking.service.spec.ts` (fluxos, cada bug, links, durações, local, perguntas, convidados, teto do anfitrião, secreto, .ics, og, painel) com transação simulada que serializa pelo advisory lock e desfaz no erro; `booking-config.spec.ts`; `booking-format.spec.ts` (`.ics` dobrado em 75 octetos, og escapado, descrição, e-mails); `booking-reminders.service.spec.ts` (vencimento, marca antes do envio, duas instâncias, reconcile); `google-sync-booking.spec.ts` (bug 1 no sync); `engine/*.spec.ts` (motor e fuso, já existentes).
- **Estrutural (Node):** `scripts/harness/booking-og-vercel.test.mjs` (regras da Vercel).
- **E2E:** `scripts/harness/booking-calendly-e2e.cjs` contra a API real do harness com o Google falso, conferido no banco e no estado do Google falso; prints claro e escuro em 375, 768 e 1440 px em `scripts/harness/prints/booking/`.
- **Regressão:** `booking-real-e2e.mjs`.

## Arquivos Impactados

| Território | Arquivos |
|---|---|
| API | `src/booking/**` (novos: `booking-config.ts`, `booking-format.ts`, `booking-types.ts`, `booking-sync.service.ts`, `booking-reminders.service.ts` e specs); `prisma/schema.prisma` (só os modelos Booking*); `src/auth/google.service.ts` (edição pontual: Google falso do harness e bug 1); `src/event/event.service.ts` (C20, 6 linhas); `scripts/verify-booking.ts` (contrato novo) |
| Front | `src/features/booking/**`, `src/service/booking/booking-service.ts`, `public/embed/nevo-agenda.js`, `vercel.json` (frame em `/agendar/*` e os dois rewrites de robô), `src/CLAUDE.md` (seção do agendamento) |
| Front (C21) | `src/features/booking/booking-deeplink.ts` (novo, puro), `BookingView.vue`, `components/host/BookingsPanel.vue`, `components/host/BookingDetailDialog.vue`, `composables/useBookingSettings.ts` (busca com `FILTERED_LIST`) |
| Harness | `scripts/harness/fake-google.mjs`, `booking-calendly-e2e.cjs`, `booking-og-vercel.test.mjs`, `booking-real-e2e.mjs` (porta do Postgres por env) |

## Plano de Rollout / Rollback

1. Migration aditiva antes do deploy da API (épico D13). Sem ela a API nova quebra nas consultas de Booking*: a ordem importa.
2. API (Railway): sem env nova obrigatória. SendGrid (`SENDGRID_API_KEY`, `SENDGRID_FROM`) já existe: sem ele os lembretes e o aviso de cancelamento sem Google não saem (o resto funciona).
3. Front (Vercel): o `vercel.json` aponta a prévia para `https://srhub.up.railway.app`. Se a API mudar de domínio, trocar ali.
4. Conferir no Preview: `curl -A "WhatsApp/2.23" <preview>/agendar/<slug>` devolve og; `curl <preview>/agendar/<slug>` devolve o index.html; `curl -I <preview>/agendar/<slug>` sem `X-Frame-Options`; `curl -I <preview>/` com `X-Frame-Options: SAMEORIGIN`.
5. Rollback: redeploy dos commits anteriores. Colunas e tabelas novas ficam, sem efeito no código antigo.

---

## Tasks

- [x] Schema (acréscimos) + validate + generate
- [x] API: config, formatos, Google (id fixo, local, extras, agendas, timeouts), sync e varredura, lembretes, serviço, settings, controllers
- [x] Bugs 1 a 14 com teste
- [x] Front: página pública (durações, local, perguntas, convidados, confirmação, redirecionamento, embed)
- [x] Front: painel (tipo em abas, links de uso único, reuniões com busca e detalhe, agendas e teto, incorporar)
- [x] `public/embed/nevo-agenda.js`
- [x] `vercel.json` + teste estrutural
- [x] Harness: Google falso, roteiro e prints
- [x] Gates e revisão

## Change Log

- 2026-12-10 v1.0: spec escrita e aprovada pelo orquestrador; decisão C15 (regra estática em vez de Routing Middleware) registrada com o motivo.
- 2026-12-10 v1.1: implementado. API: 134 testes do agendamento verdes (8 suítes), `tsc` limpo, ESLint limpo em `src/booking`. Front: `vue-tsc --build` limpo, ESLint limpo em `src/features/booking`, `src/service/booking` e `public/embed`. Harness: `booking-calendly-e2e.cjs` 79/79 em 3 rodadas seguidas, `booking-real-e2e.mjs` 32/32, `booking-og-vercel.test.mjs` 6/6. Achados do E2E corrigidos: C18 (passado não se reescreve), foco perdido no "Não compareceu" (o Esc deixava de fechar o detalhe), fundo do embed (wrappers do Vuetify e a barra do roteador), acento do script de incorporar em site sem UTF-8. Decisões C18 a C20 acrescentadas.

- 2026-12-10 v1.2 (agente Time, auditoria de segurança do código publicado em 803dd4e): **M1** o link público não dispara mais e-mail do Google do anfitrião sem limite: remarcar pelo link no máximo 3 vezes por reserva (firme, no banco, conferido sob o lock da reserva) e 2 por dia por link (memória da instância); a página aceita até 30 reservas novas e 20 reservas remarcadas em 24 h (429 com mensagem neutra); o nome do convidado (que vai no TÍTULO do convite) só aceita letras, espaço, apóstrofo, hífen, ponto e vírgula, de 2 a 80, sem ponto colado em letra (recusa link, `@`, domínio e números, inclusive telefone de golpe), com a mesma regra na tela; o teto de 3 reuniões por e-mail compara a chave do e-mail (sem `+alias`, sem os pontos do Gmail, googlemail = gmail); convidados extras: "Até 3 (recomendado)" e aviso na tela acima de 3 (o máximo configurável continua 10). **B1** a prévia og não mostra tipo desligado, e tipo inexistente e desligado respondem o MESMO 404 ("Este tipo de reunião não está disponível."). **B2** `@ToBoolean()` em todo booleano dos DTOs do agendamento (`{"noShow":"false"}` gravava "não compareceu"), com teste estático. **B3** o log de erro (filtro global, `urlForLog`) mascara `/manage/<token>` e os parâmetros `link` e `token`. **B7** a mensagem `nevo-agenda:redirect` do embed vai SEM a URL (que pode levar nome e e-mail e saía com destino `'*'`); quem leva a janela de cima é a própria agenda ou o botão "Continuar"; o script de incorporar só dispara o evento `nevo-agenda:redirect` (sem dado). Testes: `booking.service.spec.ts` (+7), `booking-config.spec.ts` (+2), `dto/booking-dto-booleans.spec.ts` (3), `common/all-exceptions.filter.spec.ts` (+2). Roteiros do auditor rodados de novo contra a API corrigida (cópias em `scratchpad/time/audit-rerun`, só com porta e banco trocados e nomes sem número): og e 404 iguais; `noShow` "false"/"0" gravam false; nome-isca 400; 5 remarcações = 201, 201, 429, 429, 429; log sem token nem link.
- 2026-12-10 v1.3 (agente DRIVE-FINANCEIRO-AGENDA): C21, endereço de uma reunião (`/agendamentos?reuniao=<id>`) para o "Abrir" do Hoje e o "Próxima reunião" do resumo; busca do painel com `FILTERED_LIST`. `vue-tsc --build` sem erro nos arquivos do agendamento; teste puro `scripts/harness/booking-deeplink.test.mjs` 4/4 (módulo real pelo esbuild). Falta, fora deste território: o `link` da reunião no `GET /user/today` (`workflow-api/src/today/today.service.ts`, `link: '/agendamentos'`) e o `url` do push de lembrete e de sync (`booking-reminders.service.ts`, `booking-sync.service.ts`) passarem a levar `?reuniao=<id>`.
- **Follow-up (não feito agora, pedido do orquestrador):** captcha (ou desafio equivalente) na reserva pública, para o limite por IP não depender só do `X-Forwarded-For`.

### Desvios e observações da implementação

- **C15 (prévia de link):** feita com regra estática da Vercel apontando para a API, não com Routing Middleware (motivo na seção "Por que não Routing Middleware").
- **Agenda principal sempre conta como ocupado** (C6): o pedido dizia "padrão só a principal"; ela ficou obrigatória porque é onde a reunião nasce.
- **Popup do embed:** a página dentro do popup usa `?embed=popup` (com fundo e cartão de página), e o inline usa `?embed=1` (transparente).
- **Harness:** o roteiro abre o "site do cliente" em `http://127.0.0.1:5999` e desliga no navegador de teste a checagem de rede privada do Chromium (origem de fora carregando de `localhost`), que é artefato do ambiente local; em produção as duas pontas são https públicas.
- **Lacuna conhecida:** o `.ics` e o "adicionar à agenda" do Google/Outlook duplicam o evento para quem já tem o convite do Google na agenda; a tela diz que o convite já chega por e-mail. O UID igual ao do Google evita a duplicata só na importação do `.ics`.
