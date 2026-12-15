# 18. Agenda em tela cheia, com a marca de quem agenda

- **Status:** Concluída e em produção (15/12/2026, API 6ea2d88, front 094dbea)
- **Criada em:** 15/12/2026
- **Épico:** [central-de-ferramentas.md](../../../../epicos/central-de-ferramentas.md)
- **Antes desta:** [03-agendamento-calendly.md](03-agendamento-calendly.md), [06-reuniao-com-o-time.md](06-reuniao-com-o-time.md)
- **Origem:** pedido do Nicolas em 15/12: "os links estão errados, ele manda copiar para o srhub.vercel, a url certa é https://nevo.fluviotec.com"; "tem que ser a tela inteira, está muito centralizado"; "foto para a agenda, a pessoa não necessariamente quer a mesma"; "pode colocar a logo da empresa, customizar"; "do jeito que está não dá para competir com o Calendly". No mesmo dia, comparando a página de agendamento do Google Agenda com a do Calendly: "prefiro a do Calendly, mas podemos deixar ele colocar o nome e a descrição"; "dar a opção da pessoa ser convidada para colocar na agenda dela, tipo adicionar na minha agenda".

## Problema (conferido em 15/12)

1. **Link errado.** O Railway de produção não tem `FRONTEND_URL`, e a API cai no endereço de reserva do código, `https://srhub.vercel.app` (`workflow-api/src/common/front-links.ts`). Saem com ele: o link da página e dos tipos (que o painel copia, o QR, a assinatura, o WhatsApp e o código de incorporar), o "remarcar ou cancelar" do e-mail e do convite do Google, e os outros links da API (redefinir senha, avisos do Discord).
2. **Página pública pequena.** A agenda é um cartão de 1060 x 600 px no meio de um fundo cinza (`PublicBookingFrame.vue`); a 1440 sobra mais da metade da tela, e a 1920 parece um pop-up.
3. **Foto presa ao perfil.** A página usa a foto do perfil do Nevo, sem opção. Quem agenda como empresa não tem onde pôr a logo nem a cor da marca.

## Decisões

### D1. Link certo, em todo lugar

- `DEFAULT_FRONTEND_URL` passa a ser `https://nevo.fluviotec.com`. Nenhuma variável nova em produção: o padrão do código já resolve, e quem quiser outro domínio põe `FRONTEND_URL`.
- O CORS padrão (`cors-origins.ts`) inclui `https://nevo.fluviotec.com` (e segue com o `srhub.vercel.app`, que continua sendo o mesmo projeto na Vercel).
- `vercel.json`: no host `srhub.vercel.app`, `/agendar/*` e `/reuniao/*` redirecionam (308) para o mesmo caminho em `https://nevo.fluviotec.com`. Link antigo já enviado continua funcionando e termina no endereço certo. O resto do app NÃO redireciona: quem está logado no domínio antigo perderia a sessão (o `localStorage` é por domínio).
- A agenda incorporada (`/agendar/*?embed=...`) no domínio antigo NÃO redireciona: o script `nevo-agenda.js` de quem já incorporou confere a origem das mensagens, e o iframe que mudasse de domínio perderia o ajuste de altura e o aviso de "marcou".

### D2. Página pública em tela cheia

- **Computador (a partir de 1024 px):** duas colunas da altura da janela, sem cartão flutuante e sem fundo cinza em volta.
  - **Coluna da marca** (400 px a partir de 1280, 340 px entre 1024 e 1279 para o calendário e os horários caberem lado a lado; presa ao rolar): logo no topo (se houver); foto grande (88 px) e nome; frase; nome e descrição da agenda (D4); depois o tipo escolhido (título, duração, local, horário escolhido, fuso); "Agendamento pelo Nevo" no pé. Fundo com um toque da cor da marca.
  - **Coluna do passo:** ocupa o resto. O conteúdo tem no máximo 1100 px e fica no meio dela; o calendário e os horários crescem com a altura da tela.
  - Lista de tipos em grade de 2 colunas a partir de 1200 px.
- **Tablet e celular (abaixo de 1024 px):** a coluna da marca vira um cabeçalho (logo, foto, nome, tipo) e o passo vem embaixo, na largura toda.
- **Incorporada (`?embed=1`) e popup:** continuam como estão (fundo transparente, altura do conteúdo, `postMessage`), só ganham a marca.

### D3. Foto da agenda, separada do perfil

- Três escolhas no painel: **usar a foto do perfil** (padrão), **enviar outra foto** só para a agenda, ou **não mostrar foto** (uso como empresa, só com a logo).
- A foto passa pelo mesmo tratamento da foto de perfil (formato conferido pelos bytes, EXIF girado e descartado, quadrado de 512 px em WebP) e mora no bucket público `avatars`.

### D4. Logo e cor da marca

- **Logo:** JPG, PNG ou WebP até 5 MB. Mantém a proporção e a transparência e cabe em 640 x 240 (nunca aumenta). Fica no topo da coluna da marca, com até 48 px de altura.
- **Cor da marca:** 8 sugestões mais um campo `#RRGGBB`. Vira o acento da página pública (botão principal, dia escolhido, horário). A cor do texto em cima dela e a versão suave (dia com horário, selo) saem de uma conta de contraste: o texto sempre passa AA (4,5:1). Sem cor, vale a do Nevo.
- **Nome da agenda** (`pageTitle`, até 80 caracteres, opcional): em destaque embaixo da pessoa (ex.: "Agenda Comercial da Atelier"), no título da aba da lista de tipos e no `og:title` da prévia do link da página.
- **Descrição da agenda** (a coluna `welcomeMessage`, que nasceu como "mensagem de boas-vindas"): até 1000 caracteres, texto puro. O front desenha `**negrito**` (só dentro da mesma linha), as quebras de linha e os links `http(s)` (aba nova, `noopener noreferrer nofollow`), com `h()` e nunca `v-html` (`brand-text.ts`, `BrandText.ts`). Acima de 280 caracteres aparece cortada, com "Ver mais".
- Nada disso é por tipo de reunião: a marca é da página.

### D5. Painel: "Aparência" na aba Página

- Card **Aparência** com foto, logo, cor, nome e descrição da agenda, ao lado da **prévia ao vivo** (o topo da página com a marca, no tema em que o painel está), que muda enquanto a pessoa escolhe. Os dois temas lado a lado ocupariam o dobro do espaço; a conta de contraste garante o outro tema (AC5).
- Enviar e remover gravam na hora (como a foto de perfil). Cor, nome e descrição gravam no "Salvar" do card (nome acessível "Salvar aparência", porque a tela tem outro "Salvar").
- Ajuda curta no próprio card: "Vai usar para a empresa? Envie a logo, escolha a cor da marca e, se quiser, tire a foto."

### D6. Prévia do link (robôs)

A prévia do WhatsApp e afins usa a logo, se houver; senão a foto própria da agenda; senão a imagem padrão do Nevo. O `og:title` da rota da página é o nome da agenda, quando há um.

Revisão do mesmo dia: a logo NÃO vai crua para o `og:image` (WebP pequeno e transparente some ou fica preto na prévia, e a Meta pede pelo menos 300 px). Ao enviar a logo, a API gera um JPEG 1200x630 (`booking-og-image.ts`):
- a logo tem a sobra em volta cortada (`withoutMargin`) e cabe em 760x300, centralizada, podendo crescer;
- fundo `#111418` quando a logo é clara e tem transparência, branco no resto (a cor é decidida pela logo inteira, antes do corte);
- até 300 KB (a qualidade desce se precisar);
- bucket público próprio `booking-og` (só JPEG, até 1 MB), criado sozinho no primeiro envio, caminho `booking/<userId>/og-<carimbo>.jpg`;
- falha ao gerar não impede a logo de entrar (log `booking.brand_og_failed`; a prévia cai na foto ou na imagem padrão);
- remover a logo apaga o JPEG também.

### D9. Voltar para o domínio de onde a pessoa saiu

O mesmo front responde em `nevo.fluviotec.com` e no antigo `srhub.vercel.app`, e a sessão mora no `localStorage`, que é por domínio. O que a API manda a pessoa abrir logo em seguida volta para o domínio de onde ela pediu (`front-links.ts`: `frontOriginFrom`, `frontendBaseFor`):
- retorno do OAuth do Google e das redes do Marketing: a origem vai no `state` assinado (campo `o`) e é conferida de novo na volta;
- link de "esqueci minha senha": pela origem da requisição (`Origin`, senão `Referer`).

Só vale origem da lista do CORS e, em produção, só `https://`; fora disso, o domínio padrão (nada de redirecionador aberto). Link compartilhado com outra pessoa (agendamento, `/reuniao`, convite de primeiro acesso, avisos) fica SEMPRE no domínio padrão.

### D7. O assistente sabe

`platform-guide.ts` explica onde trocar foto, logo, cor, nome e descrição da agenda.

### D8. "Na sua agenda" na confirmação

O convite do Google Agenda (`sendUpdates: 'all'`) já vai para o e-mail de quem marcou, e o `.ics` da API tem o MESMO UID dele. A confirmação (e a página de gerenciar) deixa isso claro e sugere uma agenda pelo domínio do e-mail (`calendar-pick.ts`, puro):

- **Gmail:** "Conferir no Google Agenda" abre o DIA da reunião no fuso de quem marcou (`calendar.google.com/calendar/r/day/AAAA/M/D`). O link de modelo do Google sai: o convite costuma entrar sozinho, e somar outro duplicaria a reunião (e a cópia não acompanha remarcação).
- **Outlook, Hotmail, Live, MSN** (qualquer domínio nacional): "Adicionar ao Outlook" em destaque.
- **iCloud, me.com, mac.com:** o `.ics` em destaque, como "Calendário da Apple" (no iPhone abre o Calendário pronto para adicionar).
- **Sem palpite** (e-mail de empresa, que pode ser Google ou Microsoft): as quatro opções iguais.
- O `.ics` aparece como "Calendário da Apple" também em aparelho da Apple.
- Pé do bloco: "Aceitando o convite do e-mail, a sua agenda acompanha se a reunião for remarcada."

## Contrato da API

**`BookingPage`** (migration aditiva `20261215180000_booking_page_brand`, colunas que aceitam nulo ou têm padrão):

| Coluna | Tipo | O que é |
| --- | --- | --- |
| `photoUrl`, `photoPath` | `String?` | foto própria da agenda (URL pública e caminho no bucket) |
| `showPhoto` | `Boolean @default(true)` | `false` = a página não mostra foto de pessoa |
| `logoUrl`, `logoPath` | `String?` | logo da empresa |
| `brandColor` | `String?` | `#rrggbb` minúsculo; nulo = cor do Nevo |
| `welcomeMessage` | `String?` | "Descrição da agenda", até 1000 caracteres, texto puro |
| `pageTitle` | `String?` | "Nome da agenda", até 80 caracteres |
| `ogImageUrl`, `ogImagePath` | `String?` | JPEG 1200x630 da prévia do link, gerado da logo (D6), no bucket `booking-og` |

São 10 colunas, todas com `ADD COLUMN IF NOT EXISTS`.

**Rotas novas** (logado, dono da página):

- `POST /booking/page/photo` e `POST /booking/page/logo`: multipart, campo `file`. Respondem o `BookingOverview` atualizado. Erros em PT-BR:
  - 400: "Envie uma imagem JPG, PNG ou WebP.";
  - 400: "A imagem passa de 5 MB.";
  - 404: "Crie sua página de agendamento primeiro.";
  - 503: armazenamento indisponível.
- `DELETE /booking/page/photo` e `DELETE /booking/page/logo`: apagam o arquivo e respondem o `BookingOverview`.
- Caminho no bucket: `booking/<userId>/photo-<carimbo>.webp` e `booking/<userId>/logo-<carimbo>.webp`. O arquivo antigo sai depois que o novo está gravado.

**`PUT /booking/page`** aceita também:
- `showPhoto?: boolean`, com `@ToBoolean()`;
- `brandColor?: string | null`: `#RRGGBB`, gravado minúsculo; 400 "Use uma cor no formato #RRGGBB.";
- `welcomeMessage?: string | null`: aparado; vazio vira `null`; 400 "Use até 1000 caracteres na descrição." acima de 1000;
- `pageTitle?: string | null`: aparado; vazio vira `null`; 400 "Use até 80 caracteres no nome da agenda." acima de 80.

**`BookingOverview.page`** ganha:
- `photoUrl: string | null`, a foto PRÓPRIA da agenda;
- `profilePhotoUrl: string | null`, a do perfil, para a prévia;
- `showPhoto: boolean`;
- `logoUrl: string | null`;
- `brandColor: string | null`;
- `welcomeMessage: string | null`;
- `pageTitle: string | null`.

**Páginas públicas** (`GET /public/booking/pages/:slug`, `GET /public/booking/pages/:slug/:event`, `GET /public/booking/manage/:token` e as respostas de marcar, remarcar e cancelar):
- `host.avatarUrl` = `showPhoto ? (photoUrl ?? foto do perfil) : null`;
- objeto novo `brand: { logoUrl: string | null, color: string | null, title: string | null, welcome: string | null, showPhoto: boolean }`. O `showPhoto` separa "não mostrar foto" (a página não desenha avatar nenhum) de "a pessoa não tem foto" (iniciais): com `avatarUrl` nulo, os dois casos seriam iguais.

## Front

- `features/booking/brand-tokens.ts` (puro e testado): `isBrandHex`, `BRAND_SWATCHES` e `brandTokens(hex, tema)`. Devolve `accent`, `accentFg`, `soft`, `ink` e `wash` com o contraste garantido.
- `PublicBookingFrame.vue`: o desenho de D2. Prop nova `brand` (o objeto da API). A marca vira variáveis CSS (`--accent`, `--accent-fg`, `--accent-soft`, `--accent-ink`, `--accent-wash`) presas à raiz da página, sem mexer no tema do app. O passo é um contêiner (`container: bk-step`): o `SlotPicker` e a lista de tipos se ajustam pela largura dele, não pela da janela.
- As três páginas públicas passam `brand`.
- `PageSettingsPanel.vue`: o card Aparência (D5) e a prévia `BookingBrandPreview.vue`.
- `booking-service.ts`: os tipos novos e `uploadPagePhoto`, `removePagePhoto`, `uploadPageLogo`, `removePageLogo`.
- `brand-text.ts` (puro e testado) e `components/BrandText.ts`: a descrição com negrito, linhas e links (D4).
- `calendar-pick.ts` (puro e testado) e `components/AddToCalendar.vue`: o bloco "Na sua agenda" (D8), na confirmação e no gerenciar.

## Fora do escopo

- Marca por tipo de reunião, domínio próprio por cliente e esconder o "Agendamento pelo Nevo".
- Logo no e-mail de confirmação (fica de follow-up).
- Foto de capa (banner).

## Critérios de aceite

- **AC1.** Em produção, o link copiado no painel, o QR, o código de incorporar e o "remarcar ou cancelar" do e-mail usam `https://nevo.fluviotec.com`. `/agendar/x` no `srhub.vercel.app` leva a `https://nevo.fluviotec.com/agendar/x`.
- **AC2.** A 1440 e a 1920 a página pública ocupa a janela inteira, sem cartão flutuante. A coluna da marca tem a altura da janela, e não há rolagem lateral a 375, 768, 1280, 1440 e 1920.
- **AC3.** Foto própria enviada aparece na página pública no lugar da do perfil. "Usar a do perfil" volta, e "Não mostrar foto" tira a foto da página.
- **AC4.** Logo enviada aparece no topo da página, com transparência preservada. Removida, some, e o arquivo sai do bucket.
- **AC5.** Com a cor da marca, o botão principal, o dia escolhido e os horários usam a cor, e o texto em cima passa 4,5:1 nos temas claro e escuro (teste do `brand-tokens`). Uma cor clara como `#ffe600` continua legível.
- **AC6.**
  - Arquivo que não é imagem (um SVG ou um PDF renomeado) dá 400 com a frase;
  - acima de 5 MB dá 400;
  - em todos os casos a tela mostra a frase e não perde o resto.
- **AC8.** Nome da agenda aparece em destaque na coluna e na prévia do painel, e vira o `og:title` da página. Descrição com `**negrito**` sai em negrito sem os asteriscos; link abre em aba nova com `noopener`; HTML digitado aparece como texto. 81 caracteres no nome e 1001 na descrição dão 400 com a frase.
- **AC9.** A confirmação diz para qual e-mail o convite foi e sugere a agenda pelo domínio: Gmail confere o dia no Google Agenda (sem link de modelo do Google), Hotmail e Outlook põem o Outlook em destaque, iCloud põe o Calendário da Apple; e-mail de empresa mostra Google, Outlook, Office 365 e .ics iguais.
- **AC7.**
  - API: `npm test` e `tsc` limpos;
  - front: `vue-tsc --build` limpo;
  - roteiro novo `booking-marca-e2e.cjs` verde contra a API real;
  - prints a 375, 768, 1440 e 1920, claro e escuro;
  - nenhum travessão no texto novo.

## Publicação

1. A migration é aditiva e pode rodar de novo (`ADD COLUMN IF NOT EXISTS`): aplica ANTES do deploy da API. A API antiga ignora coluna a mais; a API NOVA sem as colunas responde 500 em toda rota de agendamento (o Prisma lista todas as colunas do modelo em cada leitura). Por isso a ordem não se inverte.
2. `migrate resolve --applied 20261215180000_booking_page_brand` (do Nicolas).
3. Depois sobe a API e, por fim, o front.
4. Quem publica é o Nicolas (autorização explícita).

## Resultado

Concluída e publicada em 15/12/2026.

**Publicação:**
1. A migration foi aplicada com `run-prod-migration.mjs` às 19h23 UTC. As 10 colunas foram conferidas por leitura em `information_schema`.
2. A API 6ea2d88 está em SUCCESS na Railway. O front 094dbea está na Vercel.
3. O `migrate resolve --applied` da migration ainda não foi rodado. A API não depende dele, mas o `migrate status` lista a migration como pendente até ele rodar.

**Critérios:**
- **AC1:** atendido e conferido em produção.
  - `srhub.vercel.app/agendar/nicolas` responde 308 para `nevo.fluviotec.com/agendar/nicolas`, e `/reuniao/*` também.
  - Com `?embed=1`, o srhub responde 200 e não redireciona.
  - O `og:url` da API (`/public/booking/og/nicolas`) sai com `https://nevo.fluviotec.com/agendar/nicolas`.
  - A página pública abre em tela cheia a 1440 e 375 px, sem erro de JS, sem 5xx e sem rolagem lateral.
  - As duas agendas de produção (`nicolas`, `luis`) mostram "Agenda temporariamente indisponível" porque nenhum dos dois anfitriões tem o Google conectado (`accepting` é o Google conectado, regra que esta rodada não mexeu).
- **AC2 a AC6:** atendidos. `booking-marca-e2e.cjs` dá 91 OK e 0 falhas contra a API real, o storage falso e o banco, nas larguras 375, 768, 1280, 1440 e 1920, nos temas claro e escuro.
- **AC8:** atendido, no mesmo roteiro (nome, negrito, link, HTML, 81 e 1001 caracteres, `og:title`). O `og:image` é o JPEG do bucket `booking-og`, com 1200x630 declarados e conferidos no arquivo, abaixo de 300 KB; removida a logo, as colunas zeram e o arquivo sai do storage.
- **AC9:** atendido. O `calendar-pick.test.mjs` dá 7 de 7. Os prints da confirmação foram feitos com Gmail, Hotmail e e-mail de empresa. O `booking-calendly-e2e.cjs` confere as quatro opções e o UID do `.ics`.
- **D9:** o mesmo roteiro pede o link do Google com `Origin` do srhub e do nevo (o `state` leva a origem) e com um domínio de fora (não leva).
- **AC7:**
  - API: `npm test` dá 206 suítes e 3688 testes; `tsc` e `build` estão limpos.
  - Front: `vue-tsc --build` está limpo.
  - Regressão: `booking-calendly-e2e.cjs` dá 79 OK e `booking-real-e2e.mjs` dá 32 OK, os dois contra a API final. Eles procuravam classes da moldura antiga (`.pbf__aside`, `.pbf__card`, `.pv__*`) e foram atualizados.
  - Fora do escopo, mas corrigido: o teste `team-meeting.service.spec` falhava depois das 17h30 UTC, porque o serviço lia `new Date()` e o teste congelava só o `Date.now`. O serviço passou a usar `new Date(Date.now())`.

**Decisões que a spec não previa:**
- Enviar uma foto liga "mostrar foto".
- Falha no storage devolve 503 com "Nada mudou na sua página".
- Trocar a imagem confere se outra aba não trocou no meio, com até 3 tentativas, para não deixar arquivo órfão.
- A prévia `BookingBrandPreview` é `inert`, então link da descrição não recebe foco.
- A revisão de código do mesmo dia apontou dois problemas, e os dois foram resolvidos nesta rodada: a prévia do WhatsApp (virou o JPEG de D6) e a volta do OAuth e do reset de senha para o domínio errado (virou D9).
- Olhando o JPEG gerado, a logo saía fora do centro quando o arquivo tinha sobra transparente de um lado só. Agora a sobra é cortada antes do encaixe (`withoutMargin`, com 3 testes no `booking-og-image.spec.ts`).
- `state` vencido mas com assinatura válida ainda decide o domínio da volta: a volta só mostra o erro, e é melhor mostrar no domínio certo.

**Follow-ups:**
- **Bucket `booking-og` em produção:** a API cria o bucket sozinha no primeiro envio de logo. Não deu para conferir se a chave do storage de produção tem permissão de criar bucket. Se não tiver, a logo entra normalmente, a prévia cai na foto e o log mostra `booking.brand_og_failed`. Nesse caso, crie o bucket `booking-og` como público no Supabase.
- **E-mail de confirmação:** a logo e o nome da agenda no e-mail de confirmação seguem fora do escopo.
- **Agendas de produção sem Google:** `nicolas` e `luis` só passam a aceitar horário quando o anfitrião conectar o Google em Agendamentos.
- **Registro da migration:** falta rodar `npx prisma migrate resolve --applied 20261215180000_booking_page_brand`. Neste ambiente a permissão do comando foi negada.
