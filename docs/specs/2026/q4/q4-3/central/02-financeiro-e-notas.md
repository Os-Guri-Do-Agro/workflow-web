# Spec: Módulo Financeiro e notas fiscais por pessoa

**Status:** Aprovado
**Autor:** Claude (Opus 5.5), orquestrador
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` (decisões D8 a D13)

---

## Visão Geral

Um modo Financeiro para a empresa inteira: entradas e saídas, contas a pagar e a receber, recorrentes, orçamento, visão do ano e as notas fiscais que cada pessoa envia todo mês. Os custos da ala Marketing passam a ser vistos e editados aqui, na área "Marketing".

## Motivação

Hoje o único financeiro do Nevo é o da ala Marketing, e as notas fiscais do time chegam por e-mail, WhatsApp e pasta solta. Quem cuida do dinheiro não tem onde ver quem já mandou a nota do mês, o que vence hoje e quanto saiu por categoria. O pedido é centralizar: cada pessoa anexa a nota uma vez, o financeiro confere e paga, e o pagamento já cai no caixa.

---

## Research Findings

- **Financeiro da ala** (`workflow-api/src/marketing/finance/**`, rotas `marketing/g/:groupId/finance/*`, guards `MarketingAccessGuard` e `MarketingFinanceGuard`): lançamentos, recorrentes (gerados por botão, sem cron), orçamento, ano, export xlsx, pdf e zip das notas, lixeira. Ligado a campanha, ativação, card, parceiro, orçamento da gráfica e gasto da Meta (`sourceKey`). 59 testes. Em produção: 4 lançamentos, 0 recorrentes, 0 orçamentos. **Não muda** (épico D8).
- **Front da ala**: `features/marketing/finance/*` (abas Lançamentos, Recorrentes, Orçamento, Ano; `MoneyInput.vue`, `finance-format.ts`, `finance.css`), `views/MarketingFinanceView.vue`, `service/marketing/marketing-finance.ts`. Consumidores de custo fora do financeiro (Campanhas, Ativações, painéis, orçamentos, resultados da Meta) continuam na ala.
- **Papéis:** `UserCompany.role` (ADMIN, WORKER). JWT traz `companies[{companyId,role}]`, mas acesso sensível se confere no banco. Não existe papel de financeiro.
- **Arquivos:** `drive/drive-storage.service.ts` (Supabase Storage, bucket privado, URL assinada de 1 h, upload direto assinado com confirmação conferindo o objeto). `DriveFile` de empresa é visível a qualquer membro, então a nota **não** vira DriveFile (vazaria valor e CNPJ).
- **Avisos:** `NotificationService.createForUsers` (sino + socket), `PushService.sendToUser`, `MailService.send` (SendGrid; devolve false sem configuração). O sino filtra pela empresa ativa, exceto o prefixo `MARKETING_` (`notification.service.ts`, `companyScope`).
- **Crons:** `@Cron(expr, { name, timeZone: 'America/Sao_Paulo' })`; sem lock distribuído, então idempotência vem do banco (chave única).
- **Pessoas e volume:** 7 pessoas, 10 empresas, quase todos ADMIN em várias. Joel e Leonardo são WORKER.

**Breaking changes:** a aba Financeiro some da ala; `/marketing/financeiro` redireciona para `/financeiro/marketing`. A API da ala não muda.

---

## Decisões

| # | Decisão |
|---|---|
| F1 | **Escopo é a empresa.** Toda tabela nova tem `companyId` com FK em `Company`. As listas aceitam várias empresas (`companyIds`), padrão: todas as que a pessoa pode ver. |
| F2 | **Papéis** em `FinanceMember` (um registro por pessoa e empresa): `role` `MANAGER` (cuida do financeiro: tudo, inclusive notas fiscais e equipe), `VIEWER` (lê lançamentos, recorrentes, orçamento, ano e visão geral; não abre notas fiscais nem a equipe), ou nulo (sem acesso). O mesmo registro guarda os combinados de quem envia nota: `sendsInvoice`, `invoiceDueDay`, `expectedAmountCents`. Acesso sempre exige vínculo vivo em `UserCompany`. |
| F3 | **(Ajustada em 10/12 pela D18 do épico: o ADMIN sempre define os papéis, sem ver valores.)** **Primeiro responsável** (épico D9): empresa sem nenhum `MANAGER` aceita que um ADMIN dela defina papéis (inclusive o próprio). Cada mudança de papel grava `FinanceLog` e avisa (sino) os ADMINs da empresa. Com um `MANAGER` existente, só `MANAGER` muda a equipe, e o último `MANAGER` não pode se rebaixar. |
| F4 | **Lançamento** (`FinanceEntry`): `kind` `EXPENSE` ou `INCOME`; `date` (competência, `YYYY-MM-DD`); `dueDate` (vencimento); `status` `PLANNED` (a pagar ou a receber) ou `PAID` (pago ou recebido) com `paidAt`; `category` e `costCenter` (textos das configurações da empresa); `counterparty` (fornecedor ou cliente), `paymentMethod`, `documentNumber`, `notes`. Lixeira por `deletedAt` (30 dias, cron de expurgo). Dinheiro em centavos inteiros. |
| F5 | **Recorrente** (`FinanceRecurring`) gera o lançamento do mês como `PLANNED` (data e vencimento no `dayOfMonth`, mês curto usa o último dia). Cron diário às 06:00 de São Paulo e na criação da regra; idempotente por `@@unique([recurringId, date])`. |
| F6 | **Orçamento** (`FinanceBudget`) por empresa, mês e categoria (`""` = total do mês). |
| F7 | **Configurações** (`FinanceSettings.data`): `expenseCategories`, `incomeCategories`, `costCenters` (pode ser vazio: a coluna some da tela), `noteDueDay` (padrão 5), `noteCategory` (padrão "Pessoas e prestadores"), `remindersEnabled` (padrão true). Padrões de categoria:<br>• despesa: Pessoas e prestadores, Impostos e taxas, Ferramentas e assinaturas, Infraestrutura, Marketing, Aluguel e escritório, Serviços contratados, Viagens, Outros;<br>• receita: Vendas, Serviços, Assinaturas, Investimento, Outros. |
| F8 | **Nota fiscal** (`FiscalNote`): da pessoa (`userId`) para a empresa (`companyId`), com `competence` (`YYYY-MM`, padrão o mês anterior), `amountCents`, `number`, `issueDate`, `description`, `notes` (da pessoa) e `financeNotes` (internas, só MANAGER). Arquivos em `FinanceFile` (PDF, XML, JPG ou PNG, até 10 MB cada, até 5 por nota). **Status:** `SENT` (enviada) para `APPROVED` (conferida) para `PAID` (paga). `REJECTED` (devolvida, com motivo obrigatório) volta a `SENT` quando a pessoa reenvia. A pessoa edita ou retira a nota enquanto `SENT` ou `REJECTED`. O MANAGER pode desfazer o pagamento (`PAID` para `APPROVED`) e reabrir a conferência (`APPROVED` para `SENT`). Duas notas da mesma pessoa na mesma competência e empresa são permitidas, mas a tela avisa antes de enviar a segunda. |
| F9 | **Pagar a nota** (`POST .../pay`) cria na mesma transação um `FinanceEntry` `EXPENSE` `PAID` (data = `paidAt`, valor da nota, categoria `noteCategory`, contraparte = nome da pessoa, documento = número da nota, `fiscalNoteId` único). Desfazer o pagamento apaga esse lançamento (de vez, não lixeira). Editar o valor da nota paga é proibido (desfazer primeiro). |
| F10 | **Arquivos:** caminho `finance/<companyId>/<id>.<ext>` no bucket do Drive (`DriveStorageService`), upload direto assinado: `upload-url` (cria `FinanceFile` `PENDING`) então PUT do navegador então `confirm` (confere o objeto real: existe, tamanho e tipo) então `READY`. Arquivo `PENDING` ou sem dono há 24 h é apagado por cron. Download sempre por URL assinada gerada na hora, após checar acesso (dono da nota ou MANAGER; anexo de lançamento: quem lê lançamentos da empresa). |
| F11 | **Notas esperadas:** quem tem `sendsInvoice` deve uma nota por competência. A visão do financeiro mostra, por competência, esperadas x recebidas x conferidas x pagas e quem falta. |
| F12 | **Avisos** (tipo com prefixo `FINANCE_`, que passa a atravessar empresas no sino como o `MARKETING_`):<br>• `FINANCE_NOTE_SENT` para os MANAGERs da empresa;<br>• `FINANCE_NOTE_REJECTED` (com motivo), `FINANCE_NOTE_APPROVED` e `FINANCE_NOTE_PAID` para a pessoa;<br>• `FINANCE_NOTE_REMINDER` para a pessoa 2 dias antes do dia limite, se a nota da competência não chegou;<br>• `FINANCE_NOTE_LATE` para a pessoa 1 dia depois do limite;<br>• `FINANCE_DIGEST` diário às 08:30 para cada MANAGER, só se houver conta vencida ou vencendo hoje, nota esperando conferência ou nota atrasada;<br>• `FINANCE_TEAM_CHANGED` para os ADMINs na mudança de papel.<br>Sino e push sempre; e-mail no lembrete, no atraso, na devolução e no resumo diário (quando o SendGrid estiver configurado). Idempotência dos crons em `FinanceReminder` (`@@id([companyId, userId, key])`, insere antes de enviar, `ON CONFLICT DO NOTHING`). |
| F13 | **(Revogada em 10/12 pela spec 14, livro único.)** **Marketing no Financeiro:** a área "Marketing" (`/financeiro/marketing`) usa a API da ala como é, com um seletor de grupo quando a pessoa tem mais de um. A Visão geral mostra o total da ala no mês por marca (empresa) para quem vê os dois. Quem só vê o financeiro da ala tem o modo Financeiro com Visão geral (só Marketing) e Marketing. |
| F14 | **Histórico** (`FinanceLog`): toda criação, edição relevante, mudança de status, pagamento e mudança de equipe, com quem, quando e um resumo legível. Aparece no detalhe da nota e do lançamento. |

---

## Modelo de dados (congelado pelo orquestrador em `schema.prisma`)

```prisma
model FinanceMember      { companyId, userId, role String?, sendsInvoice Boolean @default(false), invoiceDueDay Int?, expectedAmountCents Int?, addedById String?, createdAt, updatedAt; @@id([companyId, userId]); @@index([userId]) }
model FinanceSettings    { companyId String @id, data Json @default("{}"), updatedById String?, updatedAt }
model FinanceEntry       { id, companyId, kind @default("EXPENSE"), date, dueDate?, description, amountCents Int, category, costCenter?, status @default("PAID"), paidAt String?, paymentMethod?, counterparty?, documentNumber?, notes? @db.Text, recurringId?, fiscalNoteId? @unique, createdById?, createdAt, updatedAt, deletedAt?, deletedById?; @@unique([recurringId, date]); índices (companyId,date), (companyId,status,dueDate), (companyId,deletedAt) }
model FinanceRecurring   { id, companyId, kind, description, amountCents, category, costCenter?, counterparty?, paymentMethod?, dayOfMonth Int, startMonth, endMonth?, active @default(true), createdById?, createdAt, updatedAt, deletedAt?, deletedById? }
model FinanceBudget      { id, companyId, month, category @default(""), amountCents, updatedById?, createdAt, updatedAt; @@unique([companyId, month, category]) }
model FiscalNote         { id, companyId, userId, competence, amountCents, number?, issueDate?, description?, notes? @db.Text, financeNotes? @db.Text, status @default("SENT"), rejectReason?, reviewedAt?, reviewedById?, paidAt String?, paidById?, dueDate String?, createdAt, updatedAt, deletedAt?; índices (companyId,competence), (userId,competence), (companyId,status) }
model FinanceFile        { id, companyId, ownerId (quem subiu), fiscalNoteId?, entryId?, name, mimeType, size Int, storagePath @unique, sha256?, status @default("PENDING"), createdAt, deletedAt? }
model FinanceLog         { id, companyId, actorId?, entityType, entityId, verb, summary, data Json?, createdAt; índices (companyId,createdAt), (entityType,entityId) }
model FinanceReminder    { companyId, userId, key, sentAt @default(now()); @@id([companyId, userId, key]) }
```

Status, tipos e papéis são TEXTO validado no código (mesma regra da ala: valor novo não exige migration). Datas sem hora em `YYYY-MM-DD`, mês em `YYYY-MM`.

---

## Contrato da API (`workflow-api/src/finance/**`)

Autenticação JWT. **Não usa o `CompanyRoleGuard`** (o acesso é pelo papel no financeiro, conferido no banco por `FinanceAccessService`). Toda rota que recebe `companyId` ou um id de entidade resolve a empresa e confere o papel. 404 para entidade de empresa sem acesso (não 403, para não confirmar que existe).

### Acesso
- `GET /finance/me` então:
```ts
{
  available: boolean                        // tem o modo Financeiro
  companies: { companyId, name, role: 'MANAGER'|'VIEWER' }[]
  marketing: { groupId, name, canEdit: boolean }[]          // financeiro da ala (seeFinance)
  noteCompanies: { companyId, name, sendsInvoice: boolean, dueDay: number, hasManager: boolean }[] // onde a pessoa pode enviar nota (todas em que é membro)
  bootstrap: { companyId, name }[]          // ADMIN de empresa sem MANAGER
  badges: { notesToReview: number, payablesDueToday: number, payablesOverdue: number, myNotesMissing: number }
}
```
`available` = `companies.length > 0 || marketing.length > 0`. `myNotesMissing` conta competências esperadas (sendsInvoice) sem nota enviada.

### Lançamentos
- `GET /finance/entries?companyIds=a,b&from=YYYY-MM-DD&to=&kind=&status=&category=&costCenter=&q=&overdue=1&page=1&pageSize=50&sort=date|-date|amount|-amount|dueDate` então `{ items: Entry[], total, sums: { expense, income, plannedExpense, plannedIncome } }`. `Entry` traz `files: { id, name, mimeType, size }[]`, `fiscalNote: { id, userName } | null`, `createdBy: { id, name } | null`.
- `POST /finance/entries` `{ companyId, kind, date, dueDate?, description, amountCents, category, costCenter?, status, paidAt?, counterparty?, paymentMethod?, documentNumber?, notes? }` (MANAGER).
- `PATCH /finance/entries/:id` (MANAGER; lançamento de nota fiscal só aceita `notes`, `costCenter` e `category`).
- `DELETE /finance/entries/:id` (lixeira; lançamento de nota fiscal recusa com 409 "Desfaça o pagamento da nota"). `POST /finance/entries/:id/restore`. `GET /finance/trash?companyIds=`.
- `POST /finance/entries/bulk` `{ ids: string[] (até 200), action: 'pay'|'delete', paidAt? }` então `{ done, skipped }`.
- Anexos: `POST /finance/entries/:id/files/upload-url` `{ name, mimeType, size }` então `{ fileId, uploadUrl, headers }`; `POST /finance/files/:fileId/confirm`; `GET /finance/files/:fileId/download` então `{ url }`; `DELETE /finance/files/:fileId`.

### Recorrentes, orçamento, resumo, ano, export
- `GET /finance/recurring?companyIds=`; `POST /finance/recurring`; `PATCH /finance/recurring/:id`; `DELETE /finance/recurring/:id` (lixeira; os lançamentos já gerados ficam).
- `GET /finance/budgets?companyId=&year=`; `PUT /finance/budgets` `{ companyId, month, category, amountCents }`; `DELETE /finance/budgets` `{ companyId, month, category }` (MANAGER).
- `GET /finance/summary?companyIds=&month=YYYY-MM` então `{ month, income, expense, balance, plannedExpense, plannedIncome, overdue: Entry[] (até 10), dueSoon: Entry[] (próximos 7 dias, até 10), byCategory: { category, expense, income, budget }[], byCostCenter: { costCenter, expense, income }[], budgetTotal, series: { month, income, expense }[] (12 meses até o pedido), marketing: { groupId, companyId, companyName, expense }[], notes: { expected, sent, approved, paid, rejected, missing: { userId, name, companyId }[] } | null }`. `notes` só para quem é MANAGER de alguma das empresas pedidas. `marketing` só com acesso à ala.
- `GET /finance/year?companyIds=&year=YYYY` então `{ year, months: string[], rows: { kind, category, values: number[] (12), total }[], totals: { income: number[], expense: number[], balance: number[] } }`.
- `GET /finance/export.xlsx?companyIds=&from=&to=` (lançamentos do período; até 5.000 linhas, acima disso 413 com mensagem).

### Configurações e equipe (`MANAGER`, ou ADMIN no caso do primeiro responsável)
- `GET /finance/c/:companyId/settings`; `PUT /finance/c/:companyId/settings`.
- `GET /finance/c/:companyId/members` então os membros da empresa com `{ userId, name, email, avatarUrl, companyRole, financeRole, sendsInvoice, invoiceDueDay, expectedAmountCents }`.
- `PUT /finance/c/:companyId/members/:userId` `{ financeRole?, sendsInvoice?, invoiceDueDay?, expectedAmountCents? }`.

### Notas fiscais da pessoa
- `GET /finance/my-notes?year=YYYY` então `{ items: Note[], expected: { companyId, companyName, competence, dueDate, status: 'MISSING'|'SENT'|'APPROVED'|'PAID'|'REJECTED' }[] }`.
- `POST /finance/my-notes/upload-url` `{ companyId, name, mimeType, size }` então `{ fileId, uploadUrl, headers }` (arquivo sem nota ainda); `POST /finance/files/:fileId/confirm`.
- `POST /finance/my-notes` `{ companyId, competence, amountCents, number?, issueDate?, description?, notes?, fileIds: string[] (1 a 5, READY, da própria pessoa) }` então `Note` `SENT`.
- `PATCH /finance/my-notes/:id` (enquanto `SENT` ou `REJECTED`; `REJECTED` volta a `SENT`), aceita `fileIds` para acrescentar e `removeFileIds`.
- `DELETE /finance/my-notes/:id` (retira; só `SENT` ou `REJECTED`).

### Notas fiscais do financeiro (`MANAGER`)
- `GET /finance/notes?companyIds=&competence=YYYY-MM&status=&userId=` então `{ items: Note[], expected: { userId, name, companyId, companyName, competence, dueDate, status }[] }`.
- `GET /finance/notes/:id` (dono ou MANAGER) com `files`, `log` e `entry`.
- `POST /finance/notes/:id/approve`; `POST /finance/notes/:id/reject` `{ reason }` (5 a 500 caracteres); `POST /finance/notes/:id/pay` `{ paidAt }`; `POST /finance/notes/:id/unpay`; `POST /finance/notes/:id/reopen`; `PATCH /finance/notes/:id/internal` `{ financeNotes?, dueDate? }`.
- `POST /finance/notes/bulk` `{ ids (até 100), action: 'approve'|'pay', paidAt? }` então `{ done, skipped: { id, reason }[] }`.
- `GET /finance/notes/download.zip?ids=` (até 100 notas; nomes `AAAA-MM - Pessoa - Empresa - n.ext`; limite de 2 zips simultâneos por pessoa).

`Note` = `{ id, companyId, companyName, user: { id, name, avatarUrl }, competence, amountCents, number, issueDate, description, notes, financeNotes (só MANAGER), status, rejectReason, reviewedAt, reviewedBy, paidAt, paidBy, dueDate, files: { id, name, mimeType, size }[], entryId, createdAt, updatedAt }`.

### Como a API ficou (agente Financeiro API, 10/12/2026)

Detalhe do que o contrato acima deixava em aberto. Nada do contrato foi tirado nem renomeado; o que mudou de comportamento está marcado **(desvio)** e no Change Log.

**Erros e códigos.** Sem papel na empresa (ou id de outra empresa): `404` com a mesma frase de "não existe". `VIEWER` em rota de escrita de lançamento, recorrente, orçamento ou configurações: `403` (ele já vê a empresa). `VIEWER` em nota fiscal ou equipe: `404` (para ele não existem). Transição de status inválida e lançamento de nota fiscal: `409`. Validação: `400` com `message` em PT-BR pronta para a tela. Sem as tabelas (deploy antes da migration): `/finance/me` responde `available:false` com tudo vazio; as outras rotas `503`. Ações (`approve`, `reject`, `pay`, `unpay`, `reopen`, `bulk`, `confirm`, `restore`) respondem `200`; criações (`POST entries`, `recurring`, `my-notes`, `upload-url`) `201`.

**Convenção dos números.** Em toda resposta, `expense`/`income` = o que já foi pago/recebido (`PAID`); `plannedExpense`/`plannedIncome` = a pagar/a receber (`PLANNED`). O mês de um lançamento é o `date` (competência). "Vencido" = `PLANNED` com `dueDate` (ou `date`, sem vencimento) antes de hoje (São Paulo).

**Configurações e equipe.**
- `GET /finance/c/:companyId/settings` também para `VIEWER` (leitura: a tela usa as categorias nos filtros) **(desvio, só amplia)**. Resposta: `{ companyId, expenseCategories, incomeCategories, costCenters, noteDueDay, noteCategory, remindersEnabled, updatedAt, updatedBy }`.
- `PUT .../settings` aceita qualquer subconjunto dos campos; só `MANAGER`; lido e gravado sob uma trava por empresa (dois salvando juntos não se apagam). ADMIN no primeiro responsável leva `403` "Defina primeiro quem cuida do financeiro". Lista vazia de categorias, repetida ou com mais de 60 caracteres: `400`; `noteCategory` precisa estar entre as categorias de saída.
- `GET .../members` e `PUT .../members/:userId`: no primeiro responsável (ADMIN, empresa sem MANAGER vivo) o PUT aceita só `financeRole` (`403` com os outros campos) e o GET devolve `expectedAmountCents: null`. O último MANAGER vivo não sai do papel: `409`. As mudanças da equipe passam por uma trava por empresa (duas ao mesmo tempo não deixam a empresa sem MANAGER). Resposta do PUT: `{ userId, companyId, financeRole, sendsInvoice, invoiceDueDay, expectedAmountCents }`.

**Arquivos (upload direto).**
- `POST .../upload-url` responde `{ fileId, uploadUrl, headers, maxBytes }`. O navegador faz `fetch(uploadUrl, { method: 'PUT', headers, body: arquivo })` e depois `POST /finance/files/:fileId/confirm`, que responde `{ id, name, mimeType, size, status: 'READY' }`.
- Recusa já no `upload-url` (`400`): extensão e `mimeType` de formatos diferentes, fora de PDF/XML/JPG/PNG, acima de 10 MB. No `confirm` (`400`, e o objeto sai do storage): não chegou, maior que o declarado, tipo gravado diferente, ou os primeiros bytes não são do formato (o `.exe` renomeado para `.pdf` cai aqui). Mais de 30 arquivos soltos (sem nota) em 24 h: `429`.
- `GET /finance/files/:fileId/download` responde `{ url, name, mimeType, size, expiresInSec: 600 }`; `?inline=1` devolve a URL que ABRE no navegador (para o `FileViewer`), sem `?inline` a URL baixa com o nome do arquivo **(desvio, só amplia)**. XML sempre vem como download, mesmo com `?inline=1` (um XHTML com script rodaria na origem do storage).
- `DELETE /finance/files/:fileId`: arquivo de nota só quem enviou, com a nota Enviada ou Devolvida, e sem deixar a nota sem arquivo (`409`); MANAGER leva `403`. Anexo de lançamento: MANAGER. Até 10 anexos por lançamento.

**Lançamentos.**
- `GET /finance/entries` responde também `page` e `pageSize` (padrão 50, teto 200); `sort` aceita ainda `-dueDate`. `Entry` traz ainda `companyName`, `kind`, `date`, `dueDate`, `description`, `amountCents`, `category`, `costCenter`, `status`, `paidAt`, `paymentMethod`, `counterparty`, `documentNumber`, `notes`, `recurringId`, `fiscalNoteId`, `overdue` (boolean), `createdAt`, `updatedAt`.
- `GET /finance/entries/:id` (extra): o `Entry` com `log: { id, verb, summary, createdAt, actor: { id, name } | null }[]`.
- `POST`: `paidAt` padrão = `date` quando `status` é `PAID`; `costCenter` precisa estar na lista da empresa (lista vazia: só `null`).
- `PATCH`: trocar `companyId` dá `400`. Lançamento gerado por recorrente não muda de mês (`409`: o cron geraria o mês de novo); data que bate com outro lançamento do mesmo recorrente: `409`. Lançamento de nota fiscal: mudar qualquer campo além de `notes`, `category` e `costCenter` dá `409` (mandar o mesmo valor que já está não conta). `PLANNED` para `PAID` sem `paidAt` usa hoje.
- `GET /finance/trash` responde `{ items: Entry[] (com deletedAt e deletedBy), recurring: Recurring[] (com deletedAt e deletedBy) }`, só das empresas em que a pessoa é MANAGER. `POST /finance/recurring/:id/restore` (extra) tira o recorrente da lixeira.
- `bulk`: `{ done: number, skipped: number }`; `pay` sem `paidAt` usa hoje.

**Recorrentes, orçamento, resumo e ano.**
- `GET /finance/recurring` responde `{ month, items: Recurring[] }`, `Recurring` = `{ id, companyId, companyName, kind, description, amountCents, category, costCenter, counterparty, paymentMethod, dayOfMonth, startMonth, endMonth, active, createdBy, createdAt, updatedAt, monthDate, monthState: 'OUT'|'PENDING'|'LAUNCHED'|'TRASHED', monthEntryId }` (o mês é o atual). Criar, editar e restaurar já geram o lançamento do mês quando a regra cobre o mês e ainda não gerou.
- `GET /finance/budgets` responde `{ year, items: { id, companyId, month, category, amountCents, updatedAt, updatedBy }[] }` e aceita `companyIds` além de `companyId` (sem nenhum: todas as empresas com papel). `PUT` responde a linha; `DELETE` sem linha: `404`.
- `GET /finance/summary`: `byCategory` traz `{ category, expense, income, plannedExpense, plannedIncome, budget: number | null }`; `byCostCenter` traz `{ costCenter: string | null (null = sem centro), expense, income, plannedExpense, plannedIncome }`; `series` traz também `plannedExpense` e `plannedIncome`; `marketing` traz também `paid` e `planned` (`expense` = os dois somados); `overdue` e `dueSoon` são de hoje, não do mês. `notes` = `{ competence (o mês pedido), expected, received, sent, approved, paid, rejected, missing: { userId, name, companyId, dueDate }[] } | null`: `sent`, `approved`, `paid` e `rejected` contam as notas em CADA status agora (não acumulado) e `received` é o total. Quem só vê a ala (sem papel em empresa nenhuma) recebe zeros e o `marketing`.
- `GET /finance/year`: cada linha traz também `plannedValues: number[]` e `plannedTotal`; `totals` traz também `plannedIncome[]` e `plannedExpense[]`; as linhas vêm primeiro as de entrada, depois as de saída, na ordem das categorias das configurações.
- `GET /finance/export.xlsx` sem `from`/`to` usa o mês atual; acima de 5.000 linhas, `413` com a frase.

**Notas fiscais.**
- `GET /finance/my-notes` responde `{ year, items: Note[], expected }`. `expected` lista as competências esperadas do ano (do início do combinado até o mês anterior a hoje). O início da cobrança é o último dia em que a pessoa passou a enviar nota (ligar "envia nota" na equipe; uma pausa recomeça a cobrança no religar): a competência do mês anterior entra se o dia limite dela ainda não tinha passado nesse dia. Nota mandada de competência anterior ao início aparece em `expected` com o status dela, mas nada antes do início conta como `MISSING` (nem no contador `myNotesMissing`, nem no lembrete, no atraso ou no resumo diário). Com duas notas na mesma competência, o status é o da mais adiante (Paga, Conferida, Enviada, Devolvida).
- `POST /finance/my-notes`: competência de mês que ainda não começou dá `400`; arquivo que não está `READY`, não é da pessoa, é de outra empresa ou já está noutra nota: `400` e nada é criado.
- `PATCH /finance/my-notes/:id` responde a `Note`; depois de conferida: `409`. `fileIds` pode trazer a lista inteira (os que já estão na nota são ignorados).
- `GET /finance/notes`: quem não é MANAGER de nenhuma empresa recebe `404` (para ele as notas da equipe não existem; com `companyIds` sem papel, também `404`). Responde também `competence`. Sem `competence`, `items` vem sem filtro de competência (as 500 mais recentes) e `expected` é do mês anterior.
- `Note` para MANAGER traz também `expectedAmountCents` (o combinado da pessoa, para conferir). Para quem não é MANAGER da empresa, as chaves `financeNotes` e `expectedAmountCents` nem aparecem.
- `GET /finance/notes/:id`: `entry` = `{ id, date, amountCents, status, paidAt, category } | null`; `log` como o do lançamento.
- Transições: conferir só de Enviada; devolver de Enviada ou Conferida; pagar só de Conferida (Enviada: `409` "Confira a nota antes de pagar"); desfazer só de Paga; reabrir só de Conferida. `paidAt` depois de hoje (São Paulo): `400`. Numa corrida, o `409` diz o status de agora. O lançamento do pagamento sai da nota relida dentro da transação, e: `date` = `paidAt`, `description` "Nota fiscal de <mês>: <pessoa>", `category` = `noteCategory`, `counterparty` = a pessoa, `documentNumber` = número da nota, `dueDate` = a previsão de pagamento da nota.
- `bulk`: cada nota passa pelas mesmas regras; `skipped[].reason` é a frase do erro.
- `download.zip`: qualquer nota sem acesso derruba o pedido com `404`; acima de 300 MB, `413`; terceiro zip ao mesmo tempo, `429` (o limite é por instância da API; com uma instância, por pessoa).
- O `log` da nota para quem enviou não traz os registros da observação interna.
- Tirar arquivo da nota e editar a nota travam a linha da nota (`SELECT ... FOR UPDATE`) e decidem pelo status de agora: uma conferência no meio recusa (`409`), uma devolução no meio vira reenvio.

**Avisos (sino, push e e-mail).** Tipos `FINANCE_NOTE_SENT`, `FINANCE_NOTE_REJECTED`, `FINANCE_NOTE_APPROVED`, `FINANCE_NOTE_PAID`, `FINANCE_NOTE_REMINDER`, `FINANCE_NOTE_LATE`, `FINANCE_DIGEST`, `FINANCE_TEAM_CHANGED` e, extra, `FINANCE_MANAGER_NEEDED` (nota chegou em empresa sem MANAGER: vai aos ADMINs, sem valor, no máximo um por dia). `FINANCE_TEAM_CHANGED` vai aos ADMINs e à pessoa que mudou de papel (menos quem fez). Links: nota para o financeiro `/financeiro/notas?nota=<id>`; nota para a pessoa `/notas-fiscais?nota=<id>`; lembrete e atraso `/notas-fiscais`; equipe `/financeiro/configuracoes?empresa=<companyId>&aba=equipe`; resumo diário `/financeiro`. Push com `kind: 'finance'` e `data.url` = o link (o service worker abre o `data.url`).

**Crons (São Paulo).** 06:00 recorrentes do mês; 08:00 lembrete (de 2 dias antes até o dia limite) e atraso (do dia seguinte em diante) da competência do mês anterior; 08:30 resumo diário por MANAGER (todas as empresas dele juntas); 04:00 expurgo da lixeira de 30 dias; a cada hora (minuto 23) limpeza de arquivo `PENDING` ou sem dono há mais de 24 h. Idempotência por `FinanceReminder` (insere antes de enviar) e pelo `@@unique([recurringId, date])`.

---

## Telas (`work-flow/src/features/finance/**`)

Densas, estilo Jira/Azure, "não IA". Tabelas com cabeçalho fixo, números alinhados à direita em fonte tabular, valores de saída e entrada distinguidos por sinal e ícone (cor só como sinal: vencido, devolvido). Todas com os 5 estados (carregando, vazio, erro, cheio, parcial), claro e escuro, 375, 768 e 1440 px.

1. **Visão geral** (`/financeiro`): mês com setas e "Hoje"; seletor de empresas (chips, "Todas"); 4 números (Entradas, Saídas, Saldo, A pagar no mês); faixa de alertas (vencidas, vencem hoje, notas para conferir, notas atrasadas) com link para a lista filtrada; barras dos 12 meses (entradas x saídas, SVG próprio, sem biblioteca nova); orçamento x realizado por categoria; quadro "Notas de <mês>" (esperadas, enviadas, conferidas, pagas, quem falta, com avatares) para MANAGER; quadro "Marketing" com o total da ala por marca e link para a área.
2. **Lançamentos** (`/financeiro/lancamentos`): filtros na URL (empresa, tipo, status, categoria, centro de custo, período, busca, "vencidos"); tabela com seleção em lote (marcar pago, mandar para a lixeira); totais do filtro no rodapé; criar e editar em diálogo (com anexos arrastando arquivo); "Lixeira" no cabeçalho; export xlsx.
3. **Recorrentes**, 4. **Orçamento** (grade categorias x meses, editável por célula para MANAGER, realizado embaixo de cada valor), 5. **Ano** (matriz meses x categorias, totais, saldo).
6. **Notas fiscais** (`/financeiro/notas`, MANAGER): competência com setas; quadro de esperadas (quem falta em destaque); tabela de notas (pessoa, empresa, competência, valor, status, arquivos, data); painel lateral de detalhe com visualizador do PDF (`FileViewer`), histórico, observação interna e as ações (Conferir, Devolver com motivo, Marcar paga com data, Desfazer); seleção em lote (conferir, marcar pagas, baixar zip).
7. **Marketing** (`/financeiro/marketing`): o financeiro da ala (as abas que existiam em `MarketingFinanceView`), com seletor de grupo.
8. **Configurações** (`/financeiro/configuracoes`): Equipe (tabela de membros com papel no financeiro, "envia nota", dia limite, valor combinado; texto explicando cada papel; aviso de primeiro responsável para ADMIN), Categorias (despesa e receita, reordenáveis), Centros de custo, Notas (dia limite padrão, categoria do pagamento, lembretes).
9. **Minhas notas fiscais** (`/notas-fiscais`, qualquer membro): cabeçalho "Enviar nota" (diálogo: empresa, competência com padrão no mês anterior, valor, número, data de emissão, descrição, arquivos arrastando PDF/XML/imagem, observação; aviso de competência repetida); lista por competência com status em linha do tempo (Enviada, Conferida, Paga) e devolvidas em destaque com o motivo e "Corrigir e reenviar"; quadro "Esperado de você" quando `sendsInvoice`; aviso quando a empresa ainda não tem ninguém no financeiro ("sua nota fica guardada e chega a quem cuidar do financeiro").

`marketing-nav.ts` perde a seção Financeiro; `features/marketing/routes.ts` troca a rota `marketing-finance` por um redirecionamento para `/financeiro/marketing` (mesmo nome); os links internos da ala que apontavam para o financeiro (painel, orçamento da gráfica, resultados da Meta, lixeira) apontam para `/financeiro/marketing`.

### Como as telas ficaram (agente Financeiro tela, 10/12/2026)

**Peças.**
- `src/service/finance/`: `finance-types.ts` (o contrato), `finance-service.ts` (uma função por rota; `getFinanceMe` transforma 404 e 501 em `available:false`), `finance-upload.ts` (upload-url, PUT CRU no `uploadUrl` com os `headers` devolvidos e sem o nosso JWT, `confirm`; recusa local de tipo e tamanho antes de gastar rede).
- `src/features/finance/composables/`: `useFinanceMe.ts` (chave `['finance','me']`, ponto de import estável do menu e dos contadores; `financeAccessOf(me)` dá `available`, `ledger`, `manager`, `marketing`, `settings`, `myNotes`; rede fora e 5xx ficam em `isError`), `useFinanceQueries.ts` (chave `['finance', '<área>', ...]`; toda escrita invalida `['finance']`, contadores do menu inclusive), `useFinanceScope.ts` (empresas em `?empresas=a,b` com a última escolha guardada no navegador em `finance.companies`, para a seleção seguir de uma tela para outra pelo menu, que não leva a query; `?mes=`, `?competencia=` com padrão no mês anterior, `?ano=`), `useFileUploads.ts` (progresso e erro por arquivo, fila para lançamento novo, reenvio ao trocar a empresa).
- `components/`: `FinancePage` (título, ações, filtros e a guarda: quem não tem o papel vê quem tem acesso, nunca é redirecionado), `CompanyChips`, `PeriodNav`, `LoadError`, `FileDrop`, `MonthBars` (SVG próprio), `EntryDialog`, `RecurringDialog`, `TrashDialog`, `FiscalNoteDialog`, `NoteDetailPanel`, `NoteStatusChip`, `NoteTimeline`, `PayDialog`, `RejectDialog`, `SettingsTeam`, `ListEditor`, `FinanceFileViewer`. CSS do módulo em `finance-module.css` (prefixo `fm-`), por cima dos `mk-` e `fin-` da ala.
- Rotas planas, sem layout pai (cada tela desenha o próprio cabeçalho). Sem menu lateral nem fita de abas do módulo: o menu é o do modo Financeiro (spec 01).

**Decisões de tela (desvios pequenos do texto acima).**
1. Papéis com os nomes que a API usa nos avisos: "Responsável" (MANAGER) e "Leitura" (VIEWER), com a frase do que cada um faz ao lado.
2. Orçamento e Configurações são de UMA empresa (chips sem "Todas"): a grade de orçamento usa as categorias daquela empresa e a configuração é por empresa.
3. Abaixo de 900 px, Lançamentos, Recorrentes e Notas fiscais viram lista de cartões (no tablet a coluna do valor sumia na rolagem lateral da tabela). O painel da nota é coluna ao lado da tabela a partir de 1180 px e folha sobreposta abaixo disso. Os formulários (nota, lançamento, recorrente, lixeira) viram folha cheia no celular, com só o corpo rolando.
4. Quadro de notas da Visão geral: Esperadas, Recebidas, Para conferir e Pagas (o `sent` da API é o status ATUAL; "Enviadas" leria como o total). Na tela de Notas fiscais: Esperadas, Recebidas, Conferidas (inclui as pagas) e Pagas, com quem falta e o atraso em vermelho.
5. Quem só vê o financeiro da ala tem na Visão geral o resumo do mês de cada grupo (Pago, Previsto, Orçado) pela API da ala, e o botão para a área Marketing.
6. A área Marketing se guarda pela regra da ala (`seeFinance` do `/marketing/me` e o 403 da API), não pelo `/finance/me`: funciona igual mesmo com o módulo novo fora do ar. A tela `MarketingFinanceView.vue` foi MOVIDA para `features/finance/views/FinanceMarketingView.vue` (o arquivo antigo saiu); as abas da ala (`features/marketing/finance/*`) são reaproveitadas como estão. O redirecionamento leva a query e o hash (`?mes`, `?aba`, `?marca`, filtros); `?grupo=` escolhe o grupo (e vira o grupo ativo da ala, como no `MarketingLayout`).
7. Lixeira dos lançamentos também mostra e restaura os recorrentes (a API devolve os dois). Recorrentes mostram a situação no mês ("Lançado", "Ainda não lançado"...) pelo `monthState`.
8. Visualizador e prévia usam `download?inline=1`; o botão de baixar do visualizador usa a URL sem `inline`.
9. Valores: saída "−R$" com seta para baixo e entrada "+R$" com seta para cima, cor neutra; cor só em vencido, devolvido, estouro de orçamento e saldo negativo. Barras: azul = entradas, laranja = saídas (`--tag-blue`/`--tag-orange`, no escuro misturadas 85% com a superfície), par validado (claridade, croma, daltonismo e contraste) nos dois temas; legenda, dica no mouse e "Ver em tabela".
10. Link do aviso: `/notas-fiscais?nota=<id>` abre o ano da nota e a destaca; `/financeiro/notas?nota=<id>` abre o painel e leva a lista para a competência da nota; `/financeiro/configuracoes?empresa=<id>&aba=equipe` escolhe a empresa.

11. Equipe explica o que cada papel vê (decisão do orquestrador, 10/12): "Responsável: Cuida do financeiro. Vê e faz tudo, inclusive as notas fiscais (com o valor de cada pessoa) e a equipe." e "Leitura: Vê lançamentos, recorrentes, orçamento, ano e a visão geral, inclusive os pagamentos de notas às pessoas (valor e nome). Não abre as notas fiscais nem a equipe."
12. Sino: `utils/event-labels.ts` ganhou os rótulos dos 9 tipos `FINANCE_*` (Nota fiscal recebida, Nota conferida, Nota devolvida, Nota paga, Lembrete da nota, Nota atrasada, Resumo do financeiro, Equipe do financeiro, Financeiro sem responsável) e o padrão "Financeiro" para tipo novo; o clique leva ao `link` do aviso (comportamento do `InboxBell`, sem mudança). Ponto aberto para o dono do `InboxBell`: ao abrir um aviso `FINANCE_` ele troca a empresa ativa do topo (como faz com tudo que não é `MARKETING_`); inofensivo (quem recebe é membro da empresa do aviso e as telas do Financeiro não dependem da empresa ativa), mas pode receber a mesma exceção da ala.
13. Visão geral: o total da ala no mês aparece embaixo de "Saídas" ("+ R$ X na ala Marketing") e no quadro de Marketing por marca, sem entrar no saldo (é outro caixa, épico D8).
14. **Padrão de experiência (spec central/09; agente DRIVE-FINANCEIRO-AGENDA, 10/12/2026).**
    - Listas com filtro (`useEntries`, `useTeamNotes`, `useRecurring`, e também resumo, ano, orçamento e minhas notas) com `...FILTERED_LIST`: trocar filtro, mês, página ou empresa mantém a lista anterior na tela; esqueleto só pela `isLoading`. Em Lançamentos, Notas da equipe e Recorrentes, o fio `fm-refresh` (2 px no topo da lista, `finance-module.css`) aparece quando a lista nova demora mais de 150 ms (`isRefreshingList` + `useDelayedFlag`) e não empurra nada (altura zero; a margem de baixo devolve o vão da coluna).
    - **Lixeira sem pergunta (X3):** "Mandar para a lixeira" em lote, a "Lixeira" do lançamento aberto e o apagar do recorrente acontecem na hora e o toast "N lançamentos na lixeira" / "Lançamento na lixeira" / "Recorrente X na lixeira" oferece "Desfazer" por 6 s (restaura pela API de restaurar, um por um em paralelo; 404 conta como já restaurado). O lote some da lista na hora, com o total e as somas da página ajustados pela regra da API (`entries-trash.ts`, `withoutEntries`); pagamento de nota fiscal fica de fora (aviso "1 pagamento de nota fiscal ficou de fora"). Se a API recusar, a lista volta e o toast explica. **Pagar em lote continua com confirmação** (não tem volta pela tela).
    - **Pré-carregamento (X4):** `meta.prefetch` em Visão geral, Lançamentos, Recorrentes, Ano, Horas, Notas da equipe e Minhas notas (`routes.ts` carrega `finance-prefetch.ts` por `import()`). A chave é a MESMA da tela: `financeQuery.*` (fábrica em `useFinanceQueries.ts`), o filtro dos Lançamentos sai de `entriesFilterFrom(route.query, ids)` (`entries-filter.ts`, também usado pela tela) e as empresas de `scopeSelection`/`scopeApiIds` (`useFinanceScope.ts`, também usados pelo `useCompanyScope`), a partir do `['finance','me']` do cache.

**Tarefas (tela).**
- [x] Serviço, tipos e upload direto assinado (`src/service/finance/**`).
- [x] `useFinanceMe()` estável para o menu e os contadores (404 e erro = `available:false`).
- [x] As 9 telas, com os 5 estados, claro e escuro, 375/768/1440, foco visível e alvos de 44 px.
- [x] Ala sem Financeiro: seção fora do `marketing-nav.ts`, `marketing-finance` virou redirecionamento, `HomeActivity` aponta para `finance-marketing` (os outros pontos da ala só citam o financeiro em texto ou invalidam a chave dele).
- [x] Rótulos `FINANCE_*` no sino (`utils/event-labels.ts`) e a frase de cada papel na Equipe.
- [x] Roteiros `finance-e2e.cjs`, `fiscal-notes-e2e.cjs` e `marketing-finance-e2e.cjs` adaptado; prints em `scripts/harness/prints/finance/`.

---

## Riscos e Mitigações

| Nível | Risco | Mitigação |
|---|---|---|
| Alto | Vazar valor de nota (salário) a quem não deve. | `FinanceAccessService` único com testes da matriz (dono, MANAGER, VIEWER, ADMIN sem papel, membro de outra empresa, ex-membro); 404 em vez de 403; download só por URL assinada gerada após a checagem; `financeNotes` removido do payload para não MANAGER; roteiro e2e tentando cada rota com cada papel. |
| Alto | Quebrar o financeiro da ala ao mudar a tela de lugar. | API da ala intocada; a área Marketing reaproveita os componentes atuais; `marketing-finance-e2e.cjs` adaptado à rota nova roda inteiro. |
| Médio | Cron duplicar aviso ou lançamento com mais de uma instância. | Chaves únicas (`FinanceReminder`, `@@unique([recurringId,date])`) com inserção antes do envio. |
| Médio | Arquivo órfão no bucket. | `PENDING` e órfãos com mais de 24 h apagados por cron; apagar nota retirada apaga os arquivos. |
| Médio | Pagamento e lançamento divergirem. | Mesma transação; desfazer apaga o lançamento; lançamento de nota não vai para a lixeira. |
| Baixo | Empresa sem responsável acumulando notas. | Aviso ao enviar; notificação aos ADMINs da empresa com link para definir o responsável. |

## Requisitos Não-Funcionais

- **Segurança / privacidade:** ver risco alto acima; tipos de arquivo por extensão E `mimeType` E conferência do objeto no `confirm`; nome de arquivo saneado no download.
- **Performance:** listas paginadas (50); resumo com agregação no banco (`groupBy`), sem carregar lançamentos na memória; índices do modelo.
- **Observabilidade:** log de cada cron com contagens; `FinanceLog` para auditoria.

---

## Acceptance Criteria

### Comportamentais
- [x] **Given** Joel (WORKER, uma empresa, sem papel) **When** abre "Minhas notas fiscais" e envia a nota de novembro com um PDF **Then** a nota aparece como Enviada; **And** os MANAGERs da empresa recebem o aviso no sino com qualquer empresa ativa. _(tela: `fiscal-notes-e2e.cjs`, com a Ana no celular e o sino do Responsável com a Sentia ativa)_
- [x] **Given** a empresa sem nenhum MANAGER **When** Nicolas (ADMIN) abre Configurações do financeiro **Then** vê o aviso de primeiro responsável e consegue se definir MANAGER; **And** os outros ADMINs da empresa recebem o aviso da mudança. _(tela: `finance-e2e.cjs`, parte config)_
- [x] **Given** um MANAGER **When** devolve a nota com motivo **Then** a pessoa recebe o aviso com o motivo, vê a nota em destaque e consegue corrigir e reenviar (status volta a Enviada). _(tela: `fiscal-notes-e2e.cjs`, partes equipe e corrigir)_
- [x] **Given** uma nota conferida **When** o MANAGER marca paga em 05/12 **Then** a nota fica Paga e um lançamento de saída PAID aparece em Lançamentos com a categoria configurada e o link da nota; **When** desfaz **Then** o lançamento some e a nota volta a Conferida. _(tela: `fiscal-notes-e2e.cjs`, parte pagar)_
- [ ] **Given** Letícia (ADMIN de empresa, sem papel no financeiro) **When** chama `GET /finance/notes` ou o download de um arquivo de nota **Then** recebe 404 e não vê valores; **And** no modo Financeiro dela só aparecem Visão geral (Marketing) e Marketing.
- [x] **Given** um VIEWER **When** abre o financeiro **Then** vê Visão geral, Lançamentos, Recorrentes, Orçamento e Ano, sem botões de editar e sem Notas fiscais. _(tela: `finance-e2e.cjs`, parte papeis; o menu é do `modos-e2e.cjs`)_
- [ ] **Given** uma recorrente de dia 31 criada em fevereiro **When** o cron roda **Then** existe um lançamento PLANNED em 28/02 (ou 29), e rodar de novo não duplica.
- [ ] **Given** a pessoa com `sendsInvoice` e dia limite 5 sem nota de novembro **When** o cron roda em 03/12 e em 06/12 **Then** ela recebe um lembrete e depois um aviso de atraso, uma vez cada, mesmo com o cron rodando duas vezes.
- [x] **Given** a ala Marketing **When** alguém abre `/marketing/financeiro` (link antigo) **Then** cai em `/financeiro/marketing` com os mesmos lançamentos da ala; **And** a fita da ala não tem mais "Financeiro". _(tela: `marketing-finance-e2e.cjs`)_
- [x] **Given** upload de um `.exe` renomeado para `.pdf` **When** confirma **Then** a API recusa (tipo do objeto não bate) e a tela mostra o erro sem perder o formulário. _(tela: `fiscal-notes-e2e.cjs`, parte envio)_
- [x] **Given** a API fora do ar **When** abre qualquer tela do financeiro **Then** aparece o estado de erro com "Tentar de novo", sem tela em branco. _(tela: `finance-e2e.cjs`, parte erro)_

### Situação da parte de API (agente Financeiro API, 10/12/2026)

Os AC comportamentais acima ficam abertos até a tela fechar o fluxo. O lado da API de cada um está pronto e provado assim:

| AC | API | Prova |
|---|---|---|
| Joel envia a nota | pronto | roteiro B3 a B5 (PDF real no storage falso, nota Enviada, `FINANCE_NOTE_SENT` no sino com OUTRA empresa ativa); `fiscal-notes.service.spec.ts` |
| Primeiro responsável | pronto | roteiro A1 a A6 (ADMIN se define MANAGER, outro ADMIN recebe `FINANCE_TEAM_CHANGED`, depois o ADMIN sem papel leva 404); `finance-access.service.spec.ts` |
| Devolver, corrigir e reenviar | pronto | roteiro B9 e B10 (motivo no aviso com a outra empresa ativa, volta a Enviada); spec de notas |
| Pagar cria o lançamento, desfazer apaga | pronto | roteiro B12 a B14 (dois "pagar" juntos: um 200 e um 409, um lançamento só; desfazer some com ele e não vai para a lixeira); spec de notas (transação desfeita se o lançamento falha) |
| Letícia (ADMIN sem papel) 404 | pronto | roteiro A6, B7, B8, B17, C3, C9, D2, E1, F2 com a Carla (ADMIN da PetJourney sem papel); `/finance/me` dela só com `marketing` |
| VIEWER | pronto | roteiro A10, A12, C3 a C9, D2, E1, F2 e F4 (lê, 403 ao escrever, 404 em notas e equipe) |
| Recorrente de dia 31 em fevereiro | pronto | `finance-recurring.spec.ts` (28/02, 29/02 no bissexto, cron duas vezes sem duplicar, corrida P2002); roteiro D1 (dia 31 no mês atual) |
| Lembrete em 03/12 e atraso em 06/12 | pronto | `finance-reminders.spec.ts` (uma vez cada, também com duas rodadas ao mesmo tempo; e-mail e push com `data.url`) |
| `.exe` renomeado para `.pdf` | pronto (API) | roteiro B2 (o `confirm` recusa e o arquivo sai do banco e do storage); `finance-files.spec.ts` |
| Link antigo, API fora do ar | da tela | sem parte de API |

### Observáveis
- [x] Nenhuma rota de `finance/*` devolve dado de empresa sem papel: `finance-access.http.spec.ts` passa as 43 rotas pela HTTP com 6 papéis (dona, MANAGER, VIEWER, ADMIN sem papel, membro de outra empresa, ex-MANAGER que saiu da empresa), confere que nenhuma resposta negada traz o valor ou o número da nota e falha se aparecer rota nova sem caso na matriz. O roteiro `finance-api-e2e.cjs` repete isso contra a API real.
- [x] `marketing-finance-e2e.cjs` passa inteiro apontando para `/financeiro/marketing`. _(3 rodadas verdes seguidas)_
- [ ] Testes da API do módulo novo e `npm test` inteiro verdes; `tsc`, `vue-tsc --build`, `vite build` limpos.

---

## Estratégia de Testes

- **Unitários (API):** `finance-access.service.spec.ts` (matriz completa de papéis, primeiro responsável, último MANAGER), `finance-entries.service.spec.ts`, `finance-recurring.spec.ts` (dia 31, idempotência), `finance-summary.spec.ts`, `fiscal-notes.service.spec.ts` (fluxo de status, pagar e desfazer com lançamento, edição proibida quando paga, competência repetida), `finance-files.spec.ts` (tipos, tamanho, confirmação, órfãos), `finance-reminders.spec.ts` (lembrete, atraso, resumo, idempotência).
- **E2E:** `scripts/harness/finance-e2e.cjs` (API com cada papel; tela: lançamentos, recorrentes, orçamento, ano, notas da equipe, configurações) e `fiscal-notes-e2e.cjs` (envio pela pessoa no celular e no desktop, conferência, devolução, reenvio, pagamento, zip, avisos no sino), com prints claro e escuro em 375, 768 e 1440 px.
- **Regressão:** `marketing-finance-e2e.cjs` (rota nova), `marketing-trash-e2e.cjs`, `marketing-events-e2e.cjs`, `marketing-selects-e2e.cjs`.

## Arquivos Impactados

| Território | Arquivos |
|---|---|
| Agente Financeiro API | `workflow-api/src/finance/**` (módulo, controllers, services, DTOs, crons, specs), registro no `app.module.ts`, `src/notification/notification.service.ts` (prefixo `FINANCE_`) |
| Agente Financeiro tela | `work-flow/src/features/finance/**`, `src/service/finance/**`, `src/features/marketing/marketing-nav.ts` (tirar Financeiro), `src/features/marketing/routes.ts` (redirecionamento), links internos da ala para o financeiro, `scripts/harness/finance-e2e.cjs`, `fiscal-notes-e2e.cjs`, adaptação do `marketing-finance-e2e.cjs` |
| Orquestrador | `schema.prisma` (modelos acima), migration, `src/features/finance/routes.ts` inicial e o `...financeRoutes` no router |

## Tarefas da API (agente Financeiro API)

- [x] Módulo `src/finance/**` registrado no `app.module.ts` (`FinanceModule`).
- [x] `FinanceAccessService`: papel conferido no banco com vínculo vivo, 404 em vez de 403, primeiro responsável, último MANAGER, MANAGERs vivos.
- [x] `GET /finance/me` com `available:false` sem as tabelas; configurações e equipe (trava por empresa).
- [x] Arquivos: upload direto assinado, `confirm` conferindo o objeto (existe, tamanho, tipo gravado, assinatura dos bytes), download por URL assinada na hora, cron de órfãos e PENDING com mais de 24 h.
- [x] Notas da pessoa (enviar, editar, reenviar, retirar) e do financeiro (conferir, devolver, pagar com lançamento na transação, desfazer, reabrir, interno, lote, zip com 2 por pessoa).
- [x] Lançamentos (lista paginada com somas do banco, CRUD, lixeira de 30 dias, restaurar, lote, anexos), recorrentes (geração na criação e no cron das 06:00, idempotente), orçamento, resumo, ano e Excel (413 acima de 5.000 linhas).
- [x] Avisos F12 (sino e push sempre; e-mail no lembrete, atraso, devolução e resumo) com idempotência por `FinanceReminder`; prefixo `FINANCE_` no `companyScope` do sino.
- [x] `FinanceLog` em criação, edição, status, pagamento, equipe, configurações e arquivos.
- [x] Testes: 11 suítes do módulo e do sino (`src/finance`, `src/notification`) e a matriz HTTP de todas as rotas.
- [x] Roteiro `scripts/harness/finance-api-e2e.cjs` (181 checagens, 3 rodadas verdes seguidas).

## Change Log

| Data | Quem | O quê |
|---|---|---|
| 2026-12-10 | Orquestrador | Spec aprovada e schema congelado. |
| 2026-12-10 | Agente Financeiro API | Seção "Como a API ficou" com o que o contrato deixava em aberto. Desvios, todos só ampliando: `GET settings` também para VIEWER; `?inline=1` no download; `GET /finance/entries/:id` e `POST /finance/recurring/:id/restore` novos; campos extras (`page`, `pageSize`, `companyName`, `overdue`, `planned*`, `received`, `expectedAmountCents` para MANAGER); tipo de aviso extra `FINANCE_MANAGER_NEEDED`. Regras fixadas: devolver também de Conferida; pagar só de Conferida; `paidAt` no futuro 400; `GET /finance/notes` 404 para quem não é MANAGER de nenhuma empresa. Schema intocado. |
| 2026-12-10 | Agente Financeiro API | Depois da revisão independente do diff: a cobrança de notas começa no combinado (nota antiga só aparece na linha do tempo, sem atraso falso); lançamento de recorrente não muda de mês (409) e chave repetida vira 409 em vez de 500; tirar arquivo e editar a nota travam a linha da nota; pagar monta o lançamento com a nota relida na transação; XML sempre baixa; histórico da observação interna escondido de quem enviou; configurações sob trava; 503 garantido por interceptor quando falta tabela. |

| 2026-12-10 | Orquestrador | Decisões sobre os pontos levantados pela API: (1) o Leitor (VIEWER) continua vendo no caixa o lançamento do pagamento de nota (valor e nome): o papel é dado de propósito por quem cuida do financeiro, e a tela da Equipe diz isso com todas as letras; (2) a API não tem rota que tire alguém da empresa, e todo acesso ao financeiro exige o vínculo vivo em `UserCompany`, então quem sai perde o acesso na hora. Se um dia existir a rota de remover membro, ela apaga também o `FinanceMember`, para a pessoa readmitida não voltar com o papel antigo; (3) o service worker deixa o aviso `finance` sumir sozinho como os da ala e do agendamento. |
| 2026-12-10 | Agente Financeiro tela | As 9 telas em `features/finance/**` e o serviço em `service/finance/**` (seção "Como as telas ficaram"). Desvios de tela, todos registrados lá: papéis com os nomes da API (Responsável, Leitura) e a frase do que cada um vê; Orçamento e Configurações de uma empresa por vez; cartões abaixo de 900 px; quadro de notas com Recebidas e Para conferir; a área Marketing guardada pela regra da ala; `MarketingFinanceView.vue` movida para `FinanceMarketingView.vue`; lixeira com recorrentes; rótulos `FINANCE_*` no sino (`utils/event-labels.ts`, a pedido do orquestrador). Ala sem Financeiro (nav, redirecionamento com query e hash, `HomeActivity`). Roteiros: `finance-e2e.cjs` (98 checagens), `fiscal-notes-e2e.cjs` (57), `marketing-finance-e2e.cjs` adaptado (195), cada um 3 rodadas verdes seguidas contra a API da árvore; 88 prints em `scripts/harness/prints/finance/` (as 9 telas em claro e escuro, 375, 768 e 1440, mais os passos dos fluxos). |

| 2026-12-10 | Agente NOTAS-PIX | Auditoria de segurança (detalhe na spec 04, "Como ficou"): o combinado "envia nota" só vale depois do aceite da pessoa (sem aceite, nada de esperada, lembrete, atraso ou resumo); o envio mostra a empresa, o CNPJ e os Responsáveis; nota do próprio Responsável precisa de outro Responsável para conferir e pagar (sendo o único, avisa os ADMINs), e mudar o próprio combinado avisa os ADMINs; push de nota recebida sem valor; conferência de arquivo estrita (`%PDF-` no primeiro byte, tipo gravado igual ao declarado, XML só de nota fiscal, sem DOCTYPE). |
| 2026-12-10 | DRIVE-FINANCEIRO-AGENDA | Padrão de experiência no Financeiro (decisão de tela 14): `FILTERED_LIST` nas listas com filtro e fio discreto de "atualizando"; lixeira (lote, lançamento aberto, recorrente) sem confirmação e com "Desfazer" por 6 s, lote otimista; pagar em lote segue com confirmação; `meta.prefetch` nas rotas do /financeiro com a mesma chave das telas (`finance-prefetch.ts`, `entries-filter.ts`, `entries-trash.ts`). Roteiro `finance-e2e.cjs` precisa tirar o clique no diálogo de confirmação da lixeira em lote. |

## Plano de Rollout / Rollback

- Migration aditiva antes do deploy (épico D13). Sem as tabelas, `GET /finance/me` responde `available: false` para não quebrar a tela.
- Rollback: redeploy dos commits anteriores; tabelas novas ficam vazias e sem efeito. A ala nunca deixou de funcionar porque a API dela não mudou.
