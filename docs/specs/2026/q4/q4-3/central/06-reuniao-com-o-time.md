# Spec: Reunião com o time e kit de divulgação do agendamento

**Status:** Implementado (aguardando a integração do orquestrador; a migration já está em produção)
**Autor:** Claude (Opus 5.5), agente Time
**Aprovador:** orquestrador do épico (escopo aprovado em 10/12/2026, "Segunda leva", parte 6)
**Criado em:** 2026-12-10
**Versão:** 1.1
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` (D13 e D14 valem aqui)
**Specs irmãs:** `03-agendamento-calendly.md` (motor, Google, lock, id fixo, varredura; C1 a C20 continuam valendo)

---

## Visão Geral

Duas coisas dentro de Agendamentos:

1. **Com o time:** escolho colegas (gente das minhas empresas), a duração e a janela (hoje, esta semana, próximas 2 semanas) e o Nevo mostra os horários em que TODOS estão livres, olhando o Google de cada um, as reuniões do Nevo e o horário de trabalho de cada pessoa. Os melhores vêm primeiro. Quando ninguém está livre junto, mostra onde falta só uma pessoa, dizendo quem. Escolhi o horário: o evento nasce no meu Google com Meet e todos convidados (o Google manda os convites), aparece no calendário do Nevo e cada convidado é avisado no sino.
2. **Divulgar:** o link de agendamento ganha o kit para ser usado de fato: copiar, abrir, QR em PNG, assinatura de e-mail pronta para o Gmail e o Outlook, mensagem pronta para o WhatsApp e o link direto de cada tipo. Quem tem a página no ar e nunca compartilhou vê um lembrete discreto, que some depois de usar o kit.

## Motivação

Em produção há 2 páginas de agendamento e ZERO reservas: o link existe, mas ninguém o divulga. E marcar reunião entre colegas hoje é ir e voltar no chat ("terça às 15h?", "não posso, quarta?"). O épico (segunda leva) pede utilidade real, sem IA de vitrine: as duas partes tiram atrito do dia a dia aproveitando o que a spec 03 acabou de construir (motor de horários, Google, lock e id fixo).

---

## Research Findings

Levantamento no código de 10/12 (arquivo a arquivo):

- **Motor** (`workflow-api/src/booking/engine/slots.ts`, `tz.ts`): funções puras com fuso só por `Intl`; `windowsForDate`, `mergeSpans`, `zonedTimeToInstant` (hora que não existe empurrada para frente, repetida fica com a primeira). Reaproveitado sem mudança.
- **Google** (`booking-calendar.service.ts`): `busySpans` (free/busy com cache de 45 s e agendas extras ignoradas com erro), `createMeeting` (id fixo, 409 adota, Meet pendente relido), `getMeeting`, `cancelMeeting`, `health`, teto de 20 s por chamada. O cliente vem do `GoogleService` (mesma conexão do `/calendar`).
- **Lock e órfã** (`booking.service.ts`, `booking-sync.service.ts`): `pg_advisory_xact_lock(hashtext('booking-host:<id>'))`; linha antes do Google; recusa definitiva tira a linha, dúvida pergunta pelo id, varredura a cada 5 min (3 min para órfã, 60 min sem acesso).
- **Calendário do Nevo** (`Event`): pessoal (`companyId` nulo, do criador) ou da empresa. O sync do Google (`google.service.ts`, `syncEventsFromGoogle`) EMPURRA para o Google todo evento pessoal com `googleEventId` nulo e importa os do Google casando por `googleEventId`. Consequência: espelho só pode nascer com o `googleEventId` já preenchido.
- **Sino** (`Notification`): exige `companyId` e é filtrado pela empresa ativa (só `MARKETING_` e `FINANCE_` atravessam empresas, `notification.service.ts`, território de outro agente).
- **Pessoas:** `UserCompany` (quem divide empresa comigo); foto pelo `PersonAvatar` (diretório da sessão). `User` não tem fuso: o fuso vem da página de agendamento ou da agenda do Google.
- **QR:** `qr-code-styling` em `src/utils/qr-styled.ts` (`renderInto`, `exportQr` em PNG 1024 px), usado por `features/qr`.
- **Harness:** `fake-google.mjs` só conhecia UMA agenda (o token de acesso falso era o mesmo para todo mundo).

---

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| T1 | **Aba "Com o time"** em `/agendamentos?tab=time`. Abre mesmo sem página de agendamento (a reunião com o time não depende do link público); no primeiro acesso há um atalho para ela. Pessoas = quem divide pelo menos uma empresa comigo, com foto (`PersonAvatar`). Até 10 convidados. | É onde a pessoa já pensa em "reunião"; sem página ela ainda precisa marcar com o time. |
| T2 | **O que conta como ocupado, por pessoa:** (a) free/busy do Google (a principal e as agendas que ela marcou como ocupado na página dela) quando conectou e respondeu em até 8 s; (b) reservas da página dela (com as folgas do tipo); (c) reuniões com o time em que ela está; (d) eventos pessoais do calendário do Nevo de reunião, retrospectiva ou pessoal que não vieram do Google (quem tem Google: os do Google já estão no free/busy); (e) eventos de empresa em que o e-mail dela é participante. **Só intervalos:** nenhum título, descrição ou participante de compromisso alheio sai da API. | Privacidade: o que a tela precisa é "livre ou ocupado". Evento importado do Google em dia inteiro vira bloco de 24 h no Nevo; por isso o Google vale pelo free/busy, não pela cópia. |
| T3 | **Horário de cada um:** com página, `weeklyHours` + `dateOverrides` no fuso da página; sem página, 9h às 18h de segunda a sexta no fuso da agenda do Google da pessoa (`calendars.get primary`, guardado 6 h), senão `America/Sao_Paulo`. | Pedido; o fuso é o que mais erra horário entre pessoas. |
| T4 | **"Só no horário de trabalho"** (ligado por padrão): o horário cabe no expediente de TODOS. Desligado: cabe entre 7h e 22h de cada um, todos os dias, e o que cai fora do expediente de alguém vem marcado com o nome e vai para o fim da fila. | Desligado sem limite sugeriria 3h da manhã; com a marca, a pessoa decide sabendo quem sai do horário. |
| T5 | **Grade:** passo de 15 min para reuniões de até 15 min, 30 min nas demais, alinhado ao relógio de quem marca; antecedência mínima de 10 min. Durações: 15, 30, 45, 60, 90 e 120 min. Janela no fuso de quem marca: hoje (até a meia-noite), esta semana (até domingo à meia-noite), próximas 2 semanas (14 dias). | Horário "quebrado" (14:10) ninguém marca. |
| T6 | **Ordem ("melhores primeiro"):** pontuação = dias até o horário + 0,75 × fragmentação média + 3 por pessoa fora do expediente (menor é melhor). Fragmentação de cada pessoa: sobra livre de 1 a 29 min antes ou depois (até o compromisso vizinho ou a borda do expediente) vale 1; de 30 a 59, 0,5; colado ou 60+, 0. "Melhores" = até 5, sem sobreposição e no máximo 2 por dia. A lista completa vem por dia. | "Mais cedo, menos fragmentação": colar no compromisso existente preserva os blocos livres de todos; um dia a mais pesa mais que uma sobra ruim. |
| T7 | **Falta só 1:** com menos de 3 horários em comum, a tela mostra até 8 horários em que só uma pessoa não pode, dizendo quem e por quê ("ocupada" ou "fora do horário"), na mesma ordem de T6. Dá para escolher: a pessoa recebe o convite mesmo assim e a tela avisa antes. | Pedido; e "não dá" sem alternativa trava a decisão. |
| T8 | **Sem agenda conectada** (ou Google que não respondeu): a pessoa aparece marcada ("sem agenda conectada: só o horário de trabalho conta" ou "agenda do Google não respondeu agora") e entram só o horário e as reuniões do Nevo dela. A busca não falha por causa de uma pessoa. | Pedido; a busca é sugestão, não reserva pública (lá a regra é falhar fechado, C6 da spec 03). |
| T9 | **Marcar exige o Google de quem marca:** o evento nasce na agenda principal dele, com Meet (`conferenceData`) e todos como convidados, `sendUpdates: 'all'` (o Google manda os convites). Convite vai para o e-mail da conta Google conectada da pessoa; sem Google, para o e-mail do Nevo. Título e descrição editáveis; a descrição é escapada (`&`, `<`, `>`: o Google interpreta HTML) e ganha "Marcada por <nome> pelo Nevo." | Pedido; o convite do Google é o que entra na agenda de cada um. |
| T10 | **Sem órfão (lições do booking):** a linha `TeamMeeting` nasce ANTES do Google, numa transação com o lock `booking-host:<id>` de CADA participante (ordem fixa por id: sem impasse), conferindo no banco reuniões com o time e reservas da página. O id do evento no Google é FIXO por linha (`nevot` + hex do id; `t` não é hex, então nunca colide com o `nevo` + hex das reservas). Recusa definitiva do Google: a linha sai. Dúvida (5xx, tempo esgotado): pergunta ao Google pelo id; achou, adota; não achou, a linha sai; não deu para perguntar, a resposta diz isso e a varredura decide (a cada 5 min: órfã com mais de 3 min é adotada ou liberada; sem acesso ao Google há 60 min, sai). | Mesma garantia das reservas: nunca convite sem linha nem linha sem convite. |
| T11 | **Conferência fresca antes do lock:** free/busy SEM cache de todos para o horário escolhido. Quem ficou ocupado e não estava aceito pela tela (`acceptBusy`, a pessoa do "falta só 1") dá 409 com o nome; a tela recarrega os horários. O expediente não é conferido de novo (foi sugestão; quem marca decidiu). | Entre a busca e o clique alguém pode ter marcado outra coisa. |
| T12 | **A página pública passa a contar as reuniões com o time** como ocupado (motor e checagem no lock). | Fecha a janela entre gravar a linha e o Google saber, com o MESMO lock: ninguém de fora marca por cima de uma reunião do time sendo criada. |
| T13 | **Espelho no calendário do Nevo:** de quem marca, sempre; de cada convidado SEM Google, um evento pessoal com o mesmo `googleEventId` (o sync nunca empurra nem duplica). Convidado com Google recebe a reunião pelo próprio sync. | Espelhar quem tem Google arriscaria duplicata se o id da cópia do convite fosse outro. |
| T14 | **Avisos:** sino de cada convidado (`TEAM_MEETING_INVITE`; cancelamento `TEAM_MEETING_CANCELED`), na empresa ativa de quem marcou quando o convidado é membro dela, senão na primeira empresa em comum; push (`kind: 'team-meeting'`) e `booking:changed` em tempo real para todos os envolvidos. | O sino é filtrado pela empresa ativa; a empresa de quem marcou é a mais provável de estar aberta. Push não tem empresa. |
| T15 | **Próximas com o time:** lista das reuniões em que estou (marquei ou fui convidado), conferidas no Google ao abrir (4 s de teto; movida ou apagada lá acompanha, C18 e C19 da spec 03). Cancelar só quem marcou: apaga no Google (que avisa todos), tira os espelhos e avisa no sino. Sem Google conectado, cancela no Nevo e diz que o convite continua lá. | Quem marca precisa desfazer; quem foi convidado precisa achar o Meet. |
| T16 | **Cache do free/busy na busca:** a janela pedida ao Google vai para a grade de 15 min (começa "agora" e sem isso a chave do cache de 45 s nunca se repetiria). Marcar, cancelar e o 409 esquecem o cache das pessoas envolvidas: a próxima busca não mostra horário velho. | Busca repetida (trocar duração, desmarcar e marcar) não pode custar uma ida ao Google por pessoa a cada clique. |
| T17 | **Google de quem marca revogado** na conferência fresca: 400 pedindo para reconectar (não "o Google não respondeu"). Na busca, a pessoa só aparece como "não respondeu". | Mensagem que diz o que fazer. |
| T18 | **Ordem das pessoas na resposta:** quem marca primeiro, os convidados por nome. O título sugerido ("Reunião com Ana, Letícia e Marcel") não depende da ordem dos cliques. | Tela estável e título previsível. |
| T19 | **"Falta só 1" só com quem falta acordado:** o horário pode cair fora do expediente de quem falta, mas não fora das 7h às 22h dele (nada de "Falta você" à meia-noite, nem colega dormindo do outro lado do mundo). | Achado nos prints: sugestão à meia-noite é ruído. |
| T20 | **Lista velha não aceita clique:** enquanto a seleção mudou e a busca nova não chegou (o Vue Query mantém a anterior na tela), a lista fica esmaecida (`inert`) e escolher um horário não faz nada. | Achado no E2E: quem marcava três pessoas rápido abria o diálogo com as pessoas da busca ANTERIOR e marcaria a reunião sem alguém. |
| T21 | **Experiência (spec 09):** os horários aparecem enquanto a pessoa marca os colegas (250 ms depois do último clique, sem botão "calcular"), com transição suave entre os estados; esqueleto só depois de 200 ms e no espaço exato; confirmar vira folha de baixo no celular (puxador, arrastar para fechar, Esc, foco preso e devolvido, área segura); setas, Home e End nos grupos de opção (duração, janela, Gmail/Outlook) com um só ponto de Tab por grupo; Ctrl+Enter confirma; "Copiado" aparece antes da área de transferência responder (e volta se ela falhar); estado de pressionado nos botões e horários. Cancelar a reunião continua com confirmação: o Google manda o cancelamento por e-mail, não tem volta (X3). | Pedido do Nicolas ("padrão Apple"), spec 09. Os tokens de movimento usados são os de hoje (`--motion-*`); a folha lê `--motion-sheet-ease` quando a base criar. |
| K1 | **Aba "Divulgar"** com: cartão "Seu link" (copiar, abrir, QR com o `qr-code-styling` do QR, baixar PNG 1024 px); assinatura de e-mail em HTML de tabela com estilos em linha (foto 64 px, nome, frase, link "Agendar uma conversa"), copiada como HTML rico (e texto puro junto) para colar no Gmail e no Outlook, com o passo a passo de cada um; mensagem do WhatsApp editável com `https://wa.me/?text=` (texto codificado); link direto de cada tipo ativo (secreto marcado). Todo texto da pessoa vai escapado na assinatura; o link só sai se for http(s). | É o que falta para alguém receber o link. Tabela com estilo em linha é o único HTML que Gmail e Outlook preservam no editor de assinatura. |
| K2 | **"Compartilhou"** = `BookingPage.sharedAt`, gravado na primeira ação do kit (copiar, QR, assinatura, WhatsApp, link de tipo; também o "Copiar link" do resumo) por `POST /booking/page/shared` (idempotente). Lembrete discreto quando a página está no ar, nunca compartilhou e nunca recebeu reserva; some depois de usar o kit. | Dado no servidor: vale no celular e no computador. |
| K3 | **Foto na assinatura** só se for https (a do perfil); sem foto, a assinatura sai sem imagem. | E-mail não carrega caminho relativo nem iniciais desenhadas. |

---

## Modelo de dados (só acréscimos; migration gerada pelo orquestrador)

```prisma
model BookingPage {
  // +
  /// Primeira vez que o dono usou o kit de divulgação (spec central/06, K2).
  sharedAt DateTime?
}

/// Reunião com o time marcada pelo Nevo (spec central/06). Pessoas em texto
/// sem FK (convenção do épico). A linha nasce antes do evento no Google.
model TeamMeeting {
  id             String    @id @default(cuid())
  organizerId    String
  participantIds String[]
  title          String
  description    String?   @db.Text
  startAt        DateTime
  endAt          DateTime
  timezone       String
  companyId      String?
  status         String    @default("confirmed") // confirmed | canceled
  googleEventId  String?   @unique
  meetLink       String?
  eventId        String?
  canceledAt     DateTime?
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  @@index([organizerId, startAt])
  @@index([status, startAt])
}
```

## Contrato da API (JWT)

| Método | Rota | O quê |
|---|---|---|
| GET | `/booking/team/people` | `{ me, people[] }`: id, nome, `googleConnected`, `hasHours`, `timezone` |
| GET | `/booking/team/availability` | `people=id,id&duration=30&window=today\|week\|two_weeks&workingHours=1\|0&timezone=` → `{ range, people[] (calendar: google\|none\|unavailable, hours: page\|default, timezone), best[], slots[] (start, end, outside[]), near[] (start, end, missing, reason) }` |
| POST | `/booking/team/meetings` | `{ participantIds, startAt, durationMin, title, description?, timezone, acceptBusy? }` → a reunião; 409 com `busy[]` (nomes) se alguém ficou ocupado |
| GET | `/booking/team/meetings` | próximas em que estou |
| POST | `/booking/team/meetings/:id/cancel` | só quem marcou → `{ ..., googleRemoved }` |
| POST | `/booking/page/shared` | `{ channel }` → `{ sharedAt }` (idempotente) |
| GET | `/booking/page` | + `page.sharedAt`, `page.everBooked` |

Instantes sempre com fuso explícito (C11 da spec 03).

---

## Riscos e Mitigações

| Nível | Risco | Mitigação |
|---|---|---|
| Alto | Convite no Google sem linha, ou linha sem convite. | T10 com teste de cada caminho (recusa, dúvida com e sem evento, Google mudo, varredura). |
| Alto | Vazar compromisso de colega. | Só intervalos saem do servidor; teste que confere que nenhum título de evento ou reserva aparece na resposta. |
| Médio | Duas pessoas marcando o mesmo colega ao mesmo tempo, ou um convidado de fora marcando por cima. | Lock por pessoa, compartilhado com a página pública (T10, T12); teste com mutex real. |
| Médio | Fuso e horário de verão errados entre pessoas. | Motor por instantes; testes com São Paulo, Lisboa e Nova York na troca de horário. |
| Médio | Aviso no sino sumir com outra empresa ativa. | T14 (empresa de quem marcou se o convidado é membro) + push; recomendação ao orquestrador: pôr `TEAM_MEETING_` entre os prefixos que atravessam empresas (arquivo de outro agente). |
| Baixo | Google de uma pessoa lento segurando a busca. | 8 s por pessoa, em paralelo; passou disso, a pessoa sai marcada (T8). |

## Requisitos Não-Funcionais

- **Visual:** "não IA" (sem gradiente, sem glass, sem caixa alta, cor como sinal), denso, tokens do tema, claro e escuro, 375, 768 e 1440 px, 5 estados (carregando, vazio, erro, cheio, parcial). Sem hex, sem `<select>` nativo, sem `<v-icon>mdi-*`, nenhum `—` em texto visível.
- **Acessibilidade:** pessoas como caixas marcáveis com rótulo; horários como botões; alvos de 44 px no celular; diálogo com foco preso (AppDialog).

---

## Acceptance Criteria

### Comportamentais
- [x] **Given** três colegas com Google em fusos diferentes **When** procuro 30 min "esta semana" **Then** só aparecem horários livres no Google e dentro do expediente dos três, no meu fuso, os melhores primeiro.
- [x] **Given** um colega sem Google **When** procuro **Then** ele aparece como "sem agenda conectada: só o horário de trabalho conta" e os horários respeitam o expediente dele.
- [x] **Given** ninguém livre junto na janela **When** procuro **Then** vejo os horários em que falta só 1 pessoa, com o nome e o motivo.
- [x] **Given** um horário escolhido **When** confirmo com título e descrição **Then** o evento nasce no meu Google com Meet e os colegas como convidados, aparece no meu calendário do Nevo (e no de quem não tem Google) e cada convidado recebe o aviso no sino.
- [x] **Given** o Google criando e respondendo 503 **When** confirmo **Then** a reunião existe uma vez só (sem evento duplicado nem linha órfã).
- [x] **Given** um colega que ficou ocupado depois da busca **When** confirmo **Then** recebo 409 com o nome dele e os horários recarregam.
- [x] **Given** uma reunião com o time marcada **When** alguém de fora abre a página pública de um participante **Then** aquele horário não aparece.
- [x] **Given** a reunião marcada **When** cancelo **Then** o evento sai do Google, dos calendários do Nevo e os convidados são avisados.
- [x] **Given** minha página no ar sem nunca ter compartilhado **When** abro Agendamentos **Then** vejo o lembrete; **And** depois de copiar o link ou baixar o QR ele some.
- [x] **Given** a aba Divulgar **When** copio a assinatura **Then** a área de transferência leva HTML com a foto, o nome escapado e o link "Agendar uma conversa"; **And** o WhatsApp abre `wa.me` com a mensagem e o link.

### Observáveis
- [x] `npx jest src/booking` verde, com os testes novos da interseção (fusos, DST, ninguém livre, falta 1, sem Google, expediente), da criação (id fixo, falha do Google sem órfão, corrida) e do kit (assinatura escapada, link wa.me).
- [x] `tsc --noEmit` (API) e `vue-tsc --build` (front) limpos nos arquivos desta parte; ESLint limpo nos arquivos tocados; `vite build` ok.
- [x] `reuniao-time-e2e.cjs` 3 rodadas verdes; `booking-calendly-e2e.cjs` e `booking-real-e2e.mjs` verdes.

---

## Estratégia de Testes

- **Unitários (API):** `team-meeting/team-availability.spec.ts` (motor puro), `team-meeting/team-meeting.service.spec.ts` (criação, lock, Google, varredura, avisos, privacidade), `booking.service.spec.ts` (+ T12).
- **Unitários (front, `node:test` compilando o módulo real com esbuild):** `scripts/harness/share-kit.test.mjs` (assinatura escapada, link wa.me, texto puro).
- **E2E:** `scripts/harness/reuniao-time-e2e.cjs` contra a API real com o Google falso de várias pessoas, conferido no banco e no estado do Google falso; prints claro e escuro em 375, 768 e 1440 em `scripts/harness/prints/reuniao-time/`.
- **Regressão:** `booking-calendly-e2e.cjs`, `booking-real-e2e.mjs`.

## Arquivos Impactados

| Território | Arquivos |
|---|---|
| API (novos) | `src/booking/team-meeting/`: `team-availability.ts` (motor puro) + spec, `team-meeting.service.ts` + spec, `team-calendar.service.ts` (criar o evento com o id dado e ler o fuso da agenda), `team-busy.ts` (reuniões do time como ocupado), `team-meeting-format.ts`, `team-meeting.dto.ts`, `team-meeting.controller.ts` |
| API (editados) | `src/booking/booking.module.ts` (registro + `NotificationModule`), `booking.service.ts` (T12 no motor e no lock) + `booking.service.spec.ts` (3 testes), `booking-settings.service.ts` (`sharedAt`, `everBooked`, `markShared`), `booking.controller.ts` (`POST /booking/page/shared`), `src/auth/google.service.ts` (UMA linha, só no ramo do harness: o token falso leva o refresh token), `prisma/schema.prisma` (acréscimos, já na migration `20261210120000`) |
| Front (novos) | `src/features/booking/components/team/` (`TeamMeetingPanel`, `TeamPeoplePicker`, `TeamSlotsCard`, `TeamConfirmDialog`, `TeamUpcomingCard`), `components/host/SharePanel.vue`, `components/host/ShareReminder.vue`, `components/BkSheet.vue` (folha de baixo), `team-meeting.ts`, `share-kit.ts`, `composables/useTeamMeetings.ts`, `composables/useShareKit.ts`, `src/service/booking/team-meeting-service.ts` |
| Front (editados) | `BookingView.vue` (abas Com o time e Divulgar, lembrete, Com o time sem página, rótulos curtos abaixo de 1100 px), `styles/booking.css` (pressionado), `src/service/booking/booking-service.ts` (`sharedAt`, `everBooked`) |
| Harness | `scripts/harness/fake-google.mjs` (várias pessoas, compatível com o roteiro do booking), `reuniao-time-e2e.cjs` (novo), `share-kit.test.mjs` (novo) |

## Plano de Rollout / Rollback

1. Migration aditiva (coluna `BookingPage.sharedAt` e tabela `TeamMeeting`) antes do deploy da API (D13).
2. API e front sem env nova.
3. Rollback: redeploy anterior; coluna e tabela ficam sem efeito.

---

## Tasks

- [x] Schema (acréscimos) + validate + generate
- [x] Motor de interseção + testes
- [x] Serviço, controller, Google (criar com id dado), varredura, avisos + testes
- [x] T12 na página pública + teste
- [x] Front: aba Com o time, aba Divulgar, lembrete
- [x] Harness: Google falso de várias pessoas, roteiro, prints, teste do kit
- [x] Experiência (spec 09) aplicada nas duas telas
- [x] Gates e revisão

## Change Log

- 2026-12-10 v1.0: spec escrita e aprovada (escopo do orquestrador).
- 2026-12-10 v1.1: implementado. API: `src/booking/team-meeting/**` (motor puro, serviço, Google, ocupado do time, DTOs, controller), T12 no `booking.service.ts`, `sharedAt`/`everBooked`/`POST /booking/page/shared`, uma linha no ramo do harness do `google.service.ts`. Testes: `jest src/booking` 13 suítes verdes (motor 20, serviço 25, T12 3, mais os da auditoria), `tsc --noEmit` limpo. Front: abas Com o time e Divulgar, lembrete, folha de baixo, ESLint limpo. Harness: Google falso de várias pessoas; `reuniao-time-e2e.cjs` 3 rodadas verdes no build final (72, 72 e 121 checagens, a 3ª com 48 prints claro e escuro em 375/768/1440 em `prints/reuniao-time/`); `share-kit.test.mjs` 7/7. Achados no E2E corrigidos: T19, T20, foco perdido depois do erro no diálogo (Esc não fechava), `pg` gravando `Date` na hora local nas linhas que o roteiro insere. Experiência (spec 09) aplicada: T21.

- 2026-12-10 v1.2 (agente DRIVE-FINANCEIRO-AGENDA): nada muda na reunião com o time. O endereço `/agendamentos?reuniao=<id>` (spec 03, C21) vale só para agendamento pela página (`Booking`); a reunião com o time chega ao Hoje como evento do calendário (o espelho, T13) e o "Abrir" dela segue para `/calendar`. Abrir na aba Com o time pelo id da `TeamMeeting` fica para quando o Hoje listar a reunião com o time como item próprio.
### Desvios e observações da implementação

- **Sino entre empresas:** o aviso nasce numa empresa (T14). Para aparecer com QUALQUER empresa ativa, falta pôr `TEAM_MEETING_` em `CROSS_COMPANY_NOTIFICATION_PREFIXES` (`src/notification/notification.service.ts`, território de outro agente): recomendado ao orquestrador. O push já chega sem depender disso.
- **Teto diário de remarcação por link** (spec 03, auditoria) fica na memória da instância; o teto de 3 por reserva é o firme (banco).
- **Espelho de convidado com Google:** não é criado (T13); a reunião entra no calendário do Nevo dele pelo sync do próprio Google, que roda ao abrir o `/calendar`.
- **Tokens de movimento:** usados os de hoje (`--motion-fast`, `--motion`, `--motion-slow`, `--motion-ease`); a folha lê `--motion-sheet-ease` quando a base da spec 09 criar.
- **Roteiro no mesmo banco que os outros:** `reuniao-time-e2e.cjs` limpa as páginas do Marcel e do Luis no começo e devolve tokens e páginas no fim (o `booking-real-e2e` espera o Nicolas sem Google).
