# Spec: Notas fiscais inteligentes e Pix

**Status:** Implementado (agente NOTAS-PIX, 10/12/2026; aguardando integração do orquestrador)
**Autor:** Claude (Opus 5.5), agente NOTAS-PIX
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md` (segunda leva, parte 4, decisões D15 a D17)
**Base:** `02-financeiro-e-notas.md` (módulo financeiro e notas por pessoa, já implementado)

---

## Visão Geral

Soltar o XML ou o PDF da nota no formulário preenche valor, número, data de emissão e competência sozinho, com a origem de cada campo à vista ("lido do XML"). O Nevo confere a nota contra o CNPJ da empresa, contra o valor combinado e contra as notas já enviadas, e mostra o que estiver fora do lugar antes de enviar e no detalhe do financeiro. A pessoa guarda os dados de recebimento uma vez (cifrados) e quem paga vê, na nota conferida, um QR Pix e o "copia e cola" já com o valor, sem pedir a chave por mensagem.

## Motivação

Na primeira leva a pessoa digita de novo o que já está no arquivo (valor, número, data) e quem cuida do financeiro confere à mão o CNPJ do tomador, o valor combinado e se a nota não foi mandada duas vezes. Para pagar, ainda pede a chave Pix pelo WhatsApp e digita o valor no app do banco. É o atrito real do dia (memória `foco-utilidade-sem-ia`), resolvido sem IA de vitrine: leitura determinística (D15), Pix estático montado no servidor (D16) e dado pessoal só para quem paga (D17).

---

## Research Findings

### Código existente
- **Módulo financeiro** (`workflow-api/src/finance/**`, spec 02): `FiscalNotesService` (enviar, editar, conferir, pagar com lançamento na mesma transação), `FinanceFilesService` (upload direto assinado; `confirm` confere o objeto real e os primeiros bytes, então o arquivo `READY` é PDF, XML, JPG ou PNG de verdade), `FinanceAccessService` (papel conferido no banco, 404 no lugar de 403), `FinanceLogService`, `FinanceNotifyService` (sino, push, e-mail; prefixo `FINANCE_` atravessa empresas). Matriz HTTP de todas as rotas em `finance-access.http.spec.ts` (falha se aparecer rota sem caso).
- **Schema congelado pelo orquestrador** (já gerado): `FiscalNote.issuerDoc`, `takerDoc`, `verificationCode`, `extracted Json?`, `checks Json @default("[]")` e o modelo `FinancePaymentProfile` (`userId` PK; `pixKeyType`, `pixKeyEnc`, `holderName`, `holderDocEnc`, `bankName`, `bankAccountEnc`, `city`, `updatedAt`). Nada foi mudado no schema.
- **Leitor de PDF do OCR** (`src/ocr/pdf-text.service.ts`): pdf.js com triagem de texto escondido (`Tr 3`/`Tr 7`) que derruba o documento para "visão". Reaproveitado como está (provider novo no módulo financeiro, mesma classe, sem tocar o arquivo nem o OCR). Só carrega o pdf.js com `--experimental-vm-modules` no Jest (o `npm test` passa a flag).
- **XML**: `fast-xml-parser` 5.4 já é dependência (usado no import do Jira). Processa entidades de DOCTYPE por padrão, então o DTD é recusado ANTES do parser.
- **Cifra**: `CryptoService` (AES-256-GCM, IV aleatório, `ENCRYPTION_KEY` de 32 bytes exigida no boot pelo `main.ts`). O `decrypt` devolve o próprio texto cifrado quando falha (legado): o serviço novo trata isso como "não decifrou" e devolve vazio.
- **Front**: `FiscalNoteDialog.vue` (envio), `NoteDetailPanel.vue` (detalhe do Responsável, coluna a partir de 1180 px e folha sobreposta abaixo), `MyFiscalNotesView.vue`, `PayDialog.vue`, `useFileUploads` (cada arquivo sobe e é confirmado assim que entra). QR do front: `qr-code-styling` via `features/qr/components/QrPreview.vue` (fundo branco próprio, necessário para leitura).

### Leiautes pesquisados (fontes oficiais)
- **NFS-e do padrão nacional** (Sistema Nacional NFS-e, leiaute 1.00, namespace `http://www.sped.fazenda.gov.br/nfse`; notas técnicas em gov.br/nfse): `NFSe/infNFSe` com `Id` = "NFS" + chave de acesso de 50 posições, `nNFSe`, `dhProc` (emissão da NFS-e), `emit` (CNPJ ou CPF), `valores/vLiq`; a DPS dentro: `DPS/infDPS` com `dhEmi`, `dCompet`, `prest`, `toma` (CNPJ, CPF ou NIF), `serv/cServ/xDescServ`, `valores/vServPrest/vServ`. A regra do dígito verificador da chave de 50 não está no material público consultado: a chave é aceita por formato (50 dígitos, começando pelo código IBGE).
- **NFS-e ABRASF** 1.0 e 2.0x: `CompNfse/Nfse/InfNfse` com `Numero`, `CodigoVerificacao`, `DataEmissao`, `Competencia` (no 1.0 direto no InfNfse; no 2.0x dentro de `DeclaracaoPrestacaoServico/InfDeclaracaoPrestacaoServico`), `ValorServicos`, `ValorLiquidoNfse`, `PrestadorServico` (1.0: `IdentificacaoPrestador/Cnpj`; 2.0x: `CpfCnpj/Cnpj`), `TomadorServico` (2.02 chama `Tomador`), e `NfseCancelamento` quando cancelada. Prefixos de namespace variam por prefeitura (`ns2:`), e há prefeitura em ISO-8859-1.
- **NF-e modelo 55** (leiaute 4.00, MOC): `nfeProc/NFe/infNFe` com `Id` = "NFe" + chave de 44 (dígito módulo 11), `ide/nNF`, `ide/dhEmi`, `ide/mod`, `emit`, `dest`, `total/ICMSTot/vNF`; `protNFe/infProt` com `chNFe` e `cStat` (100 autorizada). A chave traz AAMM, CNPJ do emitente, modelo, série e número (usados para conferir o XML e completar o DANFE).
- **NFS-e da Prefeitura de São Paulo** (a maior fora do ABRASF): `NFe/ChaveNFe` (`NumeroNFe`, `CodigoVerificacao`), `DataEmissaoNFe`, `DataFatoGeradorNFe`, `CPFCNPJPrestador`, `CPFCNPJTomador`, `ValorServicos`, `StatusNFe` (`C` = cancelada).
- **BR Code** (BCB, "Manual do BR Code" de maio de 2020 e "Manual de Padrões para Iniciação do Pix", seções 2.5 e 2.6; PDFs baixados e lidos): TLV com ID de 2 dígitos, tamanho de 2 e valor; `00` = "01"; `26` com `00` = "br.gov.bcb.pix", `01` = chave (até 77), `02` = texto livre; `52` = "0000"; `53` = "986"; `54` = valor ("123.45", até 13); `58` = "BR"; `59` = nome (até 25); `60` = cidade (até 15); `62-05` = txid (até 25, só letras e dígitos no Pix; "***" sem txid); `63` = CRC16 com polinômio 0x1021 e valor inicial 0xFFFF sobre tudo antes, inclusive "6304". Exemplos oficiais com CRC: `...6008BRASILIA62070503***63041D3D` (Pix estático) e `...6304AD38` (BR Code com valor). Formato das chaves (manual do Pix, 2.5.1): CPF e CNPJ só os caracteres (CNPJ alfanumérico como `12ABC34501DE35`), celular `+5561912345678`, e-mail, aleatória como UUID com hífens. O nome que o app do pagador mostra é o do DICT, não o campo 59.
- **CNPJ alfanumérico** (Receita, a partir de julho de 2026): mesmo cálculo do dígito do numérico, com cada caractere valendo o código ASCII menos 48. Conferido contra os dois exemplos do manual do Pix.

**Breaking changes:** nenhuma. Só acréscimo de rotas e de campos nas respostas. Sem a tabela `FinancePaymentProfile` a API responde 503 nas rotas novas de dados de recebimento e o resto segue.

---

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| P1 | **Leitura só no servidor e de novo ao enviar.** `POST /finance/files/:fileId/read` lê para o formulário; ao enviar e ao editar, o servidor lê de novo os arquivos da nota (cache em memória por arquivo e sha256, 1 h) e grava `extracted`, `issuerDoc`, `takerDoc` e `verificationCode` a partir do ARQUIVO. A tela não manda CNPJ nem chave. | A conferência não pode depender do que o navegador diz. Arquivo pronto não muda, então o cache é seguro. |
| P2 | **XML vence PDF, foto não é lida.** Entre os arquivos da nota vale o XML de leiaute conhecido; sem ele, o PDF que mais leu. Foto (JPG/PNG) tem só o aviso "preencha os dados" (D15: sem OCR de IA). | XML é estruturado e assinado; o PDF é texto solto. |
| P3 | **PDF pelo leitor do OCR, sem confiar em texto escondido.** O `PdfTextService` é usado como está; PDF com texto escondido (o mesmo critério do OCR) não é lido e avisa. Rótulo procurado na mesma linha ("Data de emissão: 02/12/2026") e, no DANFSe em grade, na linha de baixo na coluna do rótulo. Confiança do PDF no máximo `medium`. | O texto escondido trocaria o CNPJ sem sinal nenhum. |
| P4 | **Segurança do XML:** DOCTYPE/ENTITY recusados antes do parser (XXE e "billion laughs"), teto de 5 MB para ler, parser sem conversão de valores (`parseTagValue: false`), profundidade de busca limitada. Codificação pela declaração (ISO-8859-1 das prefeituras). | Arquivo vem de fora. |
| P5 | **Valor = valor dos serviços (bruto).** NFS-e: `vServ`/`ValorServicos`; NF-e: `vNF`. O líquido (depois das retenções) vai em `extra.netAmountCents` e, quando menor, vira o aviso "a nota tem retenções". O Pix sai com o valor da nota (o que a pessoa enviou e o Responsável conferiu). | No time (PJ no Simples) bruto e líquido são iguais; quando não são, o aviso diz quanto pagar. |
| P6 | **Conferências gravadas em `checks`** (`{ code, level, message, audience? }`) ao enviar e ao editar. Erro (bloqueia com 409 e a frase) só no que é certo: mesma chave de acesso (44 ou 50) já enviada e viva (não devolvida), mesmo número + prestador + código de verificação, nota cancelada no XML. O resto é aviso: tomador diferente do CNPJ da empresa (filial tem frase própria), valor diferente do combinado, mesmo número e prestador, emissão no futuro, competência de mais de 3 meses antes do mês passado, o digitado diferente do arquivo (valor, competência, número, emissão), retenção. | "Erro bloqueia só o que é certo." |
| P7 | **Repetida em qualquer empresa**, com frase que não revela nada de nota de outra pessoa ("já foi enviada"; "por você em 05/12 para a PetJourney" só quando é da própria pessoa). Corrida de duas abas: trava pela chave (`pg_advisory_xact_lock`) dentro da transação e confere de novo. | A mesma nota não tem dois tomadores; o texto não vaza dado alheio. |
| P8 | **"Valor diferente do combinado" é só do Responsável** (`audience: 'manager'`): sai da resposta para quem enviou (lista, detalhe e prévia) e é refeito com o combinado de AGORA na resposta do Responsável. | O combinado só aparece para o Responsável (spec 02, F2). |
| P9 | **Prévia das conferências** `POST /finance/my-notes/checks` (o mesmo cálculo do envio, sem gravar), chamada pela tela a cada mudança (450 ms). | Avisar ANTES de enviar sem duplicar regra no front. |
| P10 | **Dados de recebimento**: chave, CPF/CNPJ do titular e agência/conta cifrados (`CryptoService`); nome do titular, banco e cidade em claro (vão em qualquer Pix). `GET` devolve mascarado; `?reveal=1` em claro só para a própria pessoa (o formulário de edição). `PUT` parcial (ausente não mexe, `null` limpa), chave validada por tipo (CPF e CNPJ com dígito, e-mail, celular +55 com DDD e 9, aleatória UUID); com chave, nome e cidade são obrigatórios. `DELETE` apaga. | D16 e D17; o mínimo que o BR Code pede. |
| P11 | **D17 no código** (`canRead`): em claro para a própria pessoa e para quem é MANAGER VIVO de uma empresa para a qual ela tem nota viva (retirada não conta). O Responsável lê pelo detalhe da nota (`paymentProfile`) e pelo Pix; a lista mostra só o resumo mascarado (`payment`). | Chave e conta são dado pessoal. |
| P12 | **Golpe da troca de chave**: mudar a chave ou a conta avisa a própria pessoa (sino e e-mail, `FINANCE_PAYMENT_CHANGED`), e o Pix diz ao Responsável quando os dados mudaram depois do envio da nota (`changedAfterSent`). | Se a conta for invadida, a pessoa fica sabendo e quem paga desconfia. |
| P13 | **Pix estático** `GET /finance/notes/:id/pix` (MANAGER, nota Conferida): chave, valor da nota, nome até 25 e cidade até 15 sem acento, txid "NEVO" + 16 do sha256 do id da nota (estável, só letras e dígitos), CRC16. Sem `01` (Point of Initiation), como o exemplo do manual. Cada geração vai para o histórico da nota ("gerou o Pix de R$ X"), uma vez a cada 10 minutos por pessoa. | D16; o histórico mostra quem gerou. |
| P14 | **"Pedir os dados"** `POST /finance/notes/:id/ask-payment` (MANAGER): sino e e-mail para a pessoa (`FINANCE_PAYMENT_REQUESTED`, link `/notas-fiscais?recebimento=1`), uma vez por nota por dia (`FinanceReminder`), registrado no histórico. Sem valor no aviso. | Tira o "me manda a chave?" do WhatsApp. |
| P15 | **Rotas novas num controller novo** (`FinanceNoteToolsController`), coberto pela matriz HTTP do módulo. | Território e prova de acesso de todas as rotas. |

---

## Contrato da API (acréscimos)

### Leitura
`POST /finance/files/:fileId/read` (quem enviou o arquivo; arquivo `READY`, solto ou da própria nota; 404 para o resto; 429 com mais de 3 leituras ao mesmo tempo) responde `200`:
```ts
{
  fileId, fileName,
  source: 'xml' | 'pdf' | 'none',
  layout: 'nfse-nacional' | 'nfse-abrasf' | 'nfe' | 'nfse-sp' | 'xml-desconhecido' | 'danfse-nacional' | 'danfe' | 'pdf-texto' | null,
  fields: { number, issueDate /* YYYY-MM-DD */, amountCents, issuerDoc, takerDoc, verificationCode, competence /* YYYY-MM */ },
  confidence: { [campo]: 'high' | 'medium' | 'low' },   // só dos campos lidos
  warnings: string[],                                    // frases prontas
  extra: { netAmountCents, canceled, issuerName, takerName, description }
}
```
Nunca lança por arquivo estranho: o que não deu vira `warnings`.

### Conferências
- `POST /finance/my-notes/checks` `{ companyId, competence, amountCents?, number?, issueDate?, fileIds?, noteId? }` responde `{ checks: NoteCheck[], reading }` (sem as do Responsável).
- `NoteCheck` = `{ code, level: 'warn' | 'error', message, audience?: 'manager' }`. Códigos: `CANCELED`, `DUPLICATE_KEY`, `DUPLICATE_KEY_REJECTED`, `DUPLICATE_CODE`, `DUPLICATE_NUMBER`, `TAKER_MISMATCH`, `TAKER_BRANCH`, `AMOUNT_DEAL`, `ISSUE_FUTURE`, `COMPETENCE_OLD`, `FILE_AMOUNT`, `FILE_COMPETENCE`, `FILE_NUMBER`, `FILE_ISSUE_DATE`, `NET_DIFFERS`.
- `POST /finance/my-notes` e `PATCH /finance/my-notes/:id`: com erro, `409` e a frase da conferência; sem erro, a nota grava `checks`, `extracted`, `issuerDoc`, `takerDoc`, `verificationCode`.
- `Note` ganha `issuerDoc`, `takerDoc`, `verificationCode`, `checks` (filtradas por quem vê) e `reading: { source, layout, fileId, readAt } | null`; para MANAGER, também `payment: { pixReady, pixKeyType, pixKeyMasked, holderName, updatedAt } | null`.
- `GET /finance/notes/:id` para MANAGER traz `paymentProfile` (os dados em claro, D17); para quem enviou, não traz.

### Dados de recebimento
- `GET /finance/my-payment-profile[?reveal=1]` responde `{ configured, pixReady, pixKeyType, pixKeyMasked, holderName, holderDocMasked, bankName, bankAccountMasked, city, updatedAt }` e, com `reveal`, `pixKey`, `holderDoc`, `bankAccount`.
- `PUT /finance/my-payment-profile` `{ pixKeyType?, pixKey?, holderName?, holderDoc?, bankName?, bankAccount?, city? }` responde a forma mascarada; `400` com a frase.
- `DELETE /finance/my-payment-profile` responde `{ ok: true }`.

### Pix
- `GET /finance/notes/:id/pix` (MANAGER; nota `APPROVED`; `409` com a frase para Enviada, Devolvida, Paga e pessoa sem dados; `404` para quem não é MANAGER da empresa, inclusive a dona) responde `{ payload, amountCents, holderName, keyMasked, pixKeyType, qrName, qrCity, txid, profileUpdatedAt, changedAfterSent }`.
- `POST /finance/notes/:id/ask-payment` (MANAGER; `409` com a nota paga) responde `{ sent }`.

---

## Telas

1. **Enviar nota** (`FiscalNoteDialog`): soltar um XML ou PDF dispara a leitura assim que o arquivo fica pronto; valor, número, data de emissão, competência e descrição vazios (ou que a leitura tinha posto) recebem o valor lido, com a etiqueta "lido do XML" (ou "lido do PDF, confira") ao lado do rótulo; o que a pessoa troca vira "você mudou" e nunca é sobrescrito. Avisos da leitura (sem protocolo, cancelada, foto) aparecem acima dos campos; as conferências (prévia) aparecem acima do rodapé, e um erro bloqueia o botão com a frase.
2. **Minhas notas fiscais**: seção "Meus dados de recebimento" na coluna lateral (vazio com o porquê e "Cadastrar chave Pix"; mascarado depois de salvo; "Editar" traz em claro só para a pessoa; conta para TED opcional; "Apagar"); `?recebimento=1` rola até ela e abre o formulário se faltar o Pix.
3. **Detalhe da nota** (`NoteDetailPanel`, Responsável): "Conferências automáticas" em destaque logo abaixo do valor (ou "nada fora do lugar") com o que foi lido (tomador, prestador, chave ou código, origem); para nota Conferida, o bloco "Pagar com Pix" com o QR, "Copiar Pix copia e cola", "Marcar como paga" ali mesmo, o aviso de dados alterados depois do envio, os dados em claro e, sem dados, o aviso claro com "Pedir os dados". Na folha sobreposta (abaixo de 1180 px) o foco fica preso dentro enquanto aberta.
4. **Lista de notas** (`FinanceNotesView`): sinal de conferência por nota (ícone e contagem, erro em vermelho) e "sem Pix" quando a pessoa não cadastrou.

Densas, "não IA", tokens do tema, claro e escuro, 375/768/1440, os 5 estados.

### Como ficou (agente NOTAS-PIX, 10/12/2026)

**API** (`workflow-api/src/finance/`):
- `note-reader.ts` (puro): `readNoteXml` (os 4 leiautes, DTD recusado, teto de 5 MB, ISO-8859-1, prefixo de namespace, cancelada, substituída, NF-e sem protocolo e NFC-e avisadas, chave da NF-e conferida contra número e emitente) e `readNoteText` (rótulo na mesma linha ou coluna da linha de baixo, chave de 44 ou 50 em bloco ou em grupos de 4, documentos pela seção). `finance-note-reader.service.ts`: rota de leitura, cache por arquivo e sha256 (1 h, 300 itens), até 3 leituras por pessoa, PDF pelo `PdfTextService` (10 s, 5 páginas), `readBest` (XML de leiaute conhecido vence).
- `note-checks.ts` (puro) e `finance-note-checks.service.ts` (`evaluate`, `preview`, `lockKey` com `pg_advisory_xact_lock` pela chave). Frases sem "você": a mesma frase serve para quem envia e para o Responsável; quando é nota da própria pessoa, diz quando e para qual empresa foi.
- `fiscal-notes.service.ts`: envio e edição leem e conferem ANTES da transação (409 com a frase do erro), travam pela chave dentro dela e gravam `issuerDoc`, `takerDoc`, `verificationCode`, `extracted` e `checks`; a edição reaproveita a leitura gravada se os arquivos não mudam. Número e emissão em branco no envio vêm do arquivo (emissão só se não for futura). `NoteDto` com `issuerDoc`, `takerDoc`, `verificationCode`, `reading`, `checks` (filtradas por quem vê) e, para MANAGER, `payment`; o detalhe do MANAGER traz `paymentProfile` (D17). Sem a tabela de dados de recebimento, a lista e o detalhe seguem sem o bloco.
- `finance-payment.service.ts` (dados de recebimento, `canRead`, `clearFor`, `summaries`, `pixForNote`, `askForProfile`), `pix-brcode.ts`, `pix-keys.ts`, `finance-docs.ts` (CPF, CNPJ numérico e alfanumérico, chave da NF-e, máscaras).
- `finance-note-tools.controller.ts` com as 7 rotas novas; `finance.module.ts` registra `PdfTextService` (a mesma classe do OCR, sem tocar o OCR), os serviços novos e o `CryptoModule`. `FINANCE_NOTICE` ganhou `FINANCE_PAYMENT_CHANGED` e `FINANCE_PAYMENT_REQUESTED`; `FINANCE_LINKS.payment` = `/notas-fiscais?recebimento=1`; `FinancePaymentProfile` entrou na lista de tabelas do 503.

**Tela** (`work-flow/src/features/finance/components/pix/` e `src/service/finance/finance-pix.ts`):
- `useNoteAutofill`: lê cada XML ou PDF novo que fica pronto, preenche só campo vazio ou que ela mesma preencheu (a competência troca só se ainda é a do padrão), marca a origem (`ReadSourceTag`: "lido do XML", "lido do PDF, confira", "você mudou") e dá ao campo um halo de chegada de 1,4 s (só opacidade; some com movimento reduzido); prévia das conferências 450 ms depois de cada mudança; erro desabilita "Enviar" com a frase no `title` e na validação.
- `FiscalNoteDialog`: os arquivos vêm primeiro ("Comece pelo XML ou PDF da nota: o Nevo lê e preenche o resto"), depois "Lendo o arquivo da nota..." e os avisos da leitura, os campos e, acima do rodapé, "Conferência antes de enviar".
- `NoteDetailPanel`: `NoteConference` logo abaixo do valor (conferências ou "nada fora do lugar", origem da leitura, tomador, prestador, chave em grupos de 4); a linha "Combinado" só aparece quando bate (a diferença está nas conferências); `PixPayBlock` na nota Conferida (QR pelo `QrPreview` dos QR Codes carregado sob demanda, "Copiar Pix copia e cola" que vira "Copiado" na hora e cai para um campo selecionado se o navegador negar a área de transferência, "Marcar como paga", aviso de dados alterados depois do envio, dados em claro, "Pedir os dados"); ações otimistas no detalhe e nas listas em cache (conferir, reabrir, desfazer; devolver e pagar depois da confirmação), com volta e toast se a API recusar; o Pix espera a conferência chegar ao servidor (`hold`); a folha sobreposta prende o foco (Tab e Shift+Tab circulam, foco que escapa volta, Esc fecha, nada disso com diálogo ou visualizador por cima).
- `MyFiscalNotesView`: `PaymentProfileCard` na coluna lateral (vazio com o porquê, mascarado, "Editar" com os dados em claro só para a pessoa, conta para TED opcional, "Apagar" com confirmação porque não tem volta); `?recebimento=1` rola até a seção e abre o formulário se falta o Pix.
- `FinanceNotesView`: `NoteSignals` no status (contagem de avisos, erro em vermelho, frase inteira no `title` e para leitor de tela; "sem Pix" na nota Conferida sem dados).
- Botões do módulo, do formulário e do painel afundam ao pressionar (spec 09, X1), com as transições de cor mantidas.

**Desvios (todos só ampliam):** rotas extras `POST /finance/my-notes/checks`, `DELETE /finance/my-payment-profile` e `POST /finance/notes/:id/ask-payment`; leiaute extra da Prefeitura de São Paulo; campos extras (`layout`, `extra`, `fileId`, `fileName` na leitura; `reading`, `payment`, `paymentProfile` nas notas; `qrName`, `qrCity`, `txid`, `profileUpdatedAt`, `changedAfterSent` no Pix); número e emissão em branco vêm do arquivo; "Marcar paga" da fileira de ações ficou (secundário) além do "Marcar como paga" do bloco Pix, porque o pagamento também pode ser por TED.

**Auditoria de segurança de 10/12 (corrigida nesta parte, com teste em `finance-security.spec.ts`):**
- **M2 (a):** o combinado "envia nota" só vale depois do aceite da PRÓPRIA pessoa (`POST /finance/my-invoice-requests/:companyId/accept` ou `/decline`). O pedido é o último `invoice_on` do histórico; o aceite e a recusa ficam em `FinanceLog` (`invoice_accepted`, `invoice_declined`, ator = a pessoa), sem mudar o schema. Quem liga o combinado para si mesmo já aceitou. Sem aceite: fora das esperadas, sem "Esperado de você", sem contador, lembrete, atraso nem resumo diário. A cobrança começa no aceite. Recusar desliga o combinado. Avisos: `FINANCE_INVOICE_REQUESTED` (para a pessoa) e `FINANCE_INVOICE_ANSWERED` (para quem pediu e os Responsáveis). Em "Minhas notas fiscais", o cartão "A <empresa> pediu que você envie nota fiscal todo mês" diz quem pediu, quando, o CNPJ e quem vê as notas, com Aceitar e Recusar; na Equipe, "Aguardando aceite" ou "Recusou".
- **M2 (b):** `/finance/me` traz em cada empresa o `cnpj`, os `managers` e o `invoiceRequest`; o envio da nota mostra "Vai para a <empresa> (CNPJ ...). Quem recebe e vê a nota: <Responsáveis>."
- **M2 (c):** D17 mais estreita: dados em claro só para o Responsável de empresa em que a pessoa JÁ teve nota conferida ou paga, e só no detalhe da nota Conferida (a hora de pagar) e no Pix. Cada leitura em claro grava `payment_viewed` no histórico da nota e avisa a pessoa no sino ("<Fulano> viu seus dados de recebimento", `FINANCE_PAYMENT_VIEWED`), uma vez por dia por nota e por quem viu. Na lista, o resumo mascarado só de quem já teve nota conferida; dos outros, só "tem Pix ou não".
- **M4:** o serviço de dados de recebimento trata a recusa do `CryptoService` ao cifrar ou decifrar: 503 "Os dados de recebimento estão indisponíveis no momento." e log sem conteúdo; a lista de notas e o detalhe não caem. A checagem da chave em si é do `CryptoService` (agente CHAVES).
- **B4:** o push de nota recebida vai sem valor ("Nota fiscal recebida de Ana"); o valor fica no sino e na tela (`FinanceNotice.push`).
- **B5:** conferência estrita do arquivo: `%PDF-` no primeiro byte, tipo gravado igual ao declarado (`octet-stream` recusa), imagem pelo número mágico, XML só com raiz de nota fiscal (NF-e, NFS-e nacional e DPS, respostas ABRASF, São Paulo) e sem DOCTYPE.
- **B6:** nota do próprio Responsável: com outro Responsável na empresa, conferir e pagar a própria é 409; sendo o único, pode, e os ADMINs recebem no sino "<Fulano> conferiu/pagou a própria nota de R$ X" (push sem valor). Mudar o próprio combinado também avisa os ADMINs (`FINANCE_SELF_ACTION`).
- **B8:** chave Pix de e-mail só no formato do DICT (ASCII, minúsculas, até 77); o TLV do BR Code conta bytes e recusa o que não é ASCII.

**Fora do território (para o orquestrador):** `src/utils/event-labels.ts` ainda mostra o rótulo padrão "Financeiro" para os tipos novos (sugestão: `FINANCE_PAYMENT_CHANGED` "Dados de recebimento alterados", `FINANCE_PAYMENT_REQUESTED` "Pedido dos dados de recebimento", `FINANCE_PAYMENT_VIEWED` "Dados de recebimento vistos", `FINANCE_INVOICE_REQUESTED` "Pedido de nota mensal", `FINANCE_INVOICE_ANSWERED` "Resposta ao pedido de nota", `FINANCE_SELF_ACTION` "Responsável na própria nota").

---

## Riscos e Mitigações

| Nível | Risco | Mitigação |
|---|---|---|
| Alto | Vazar chave Pix ou conta. | Cifra AES-GCM; em claro só por `canRead` (D17) com testes da matriz; lista mascarada; ciphertext que não decifra nunca vira texto; aviso à pessoa quando muda. |
| Alto | Pagar a pessoa errada (chave trocada). | Aviso à pessoa ao mudar, `changedAfterSent` no Pix, o app do banco mostra o nome do DICT (a tela lembra de conferir). |
| Médio | XML malicioso (XXE, bomba de entidade, arquivo gigante). | DTD recusado antes do parser, teto de 5 MB, profundidade limitada, testes. |
| Médio | Leitura errada do PDF preenchendo valor errado. | Confiança `medium`, etiqueta "confira", PDF com texto escondido não é lido, aviso "o digitado difere do arquivo" quando a pessoa corrige. |
| Médio | Bloquear nota legítima. | Erro só nas certezas (chave, código + número + prestador, cancelada); devolvida não bloqueia. |
| Baixo | Ler o arquivo atrasa o envio. | Cache por arquivo; a leitura gravada é reaproveitada na edição quando os arquivos não mudam. |

## Requisitos Não-Funcionais

- **Segurança:** sem IA, sem chamada externa; o Nevo não movimenta dinheiro; Pix só para MANAGER e nota Conferida; histórico de quem gerou.
- **Performance:** leitura sob demanda com cache; até 3 leituras simultâneas por pessoa; PDF com teto de 10 s e 5 páginas.
- **Observabilidade:** `FinanceLog` (`pix`, `asked_payment`); avisos com tipo próprio no sino.

---

## Acceptance Criteria

- [x] **Given** a Ana no envio da nota **When** solta o XML da NFS-e nacional **Then** valor, número, emissão e competência se preenchem com "lido do XML" **And** um valor que ela mude vira "você mudou". _(`notas-pix-e2e.cjs`, tela, em 1440 e 375)_
- [x] **Given** um XML cujo tomador é outro CNPJ **When** a Ana solta o arquivo **Then** aparece o aviso com o CNPJ do tomador e o da empresa, antes de enviar **And** o Responsável vê o mesmo aviso no detalhe e o sinal na lista. _(roteiro, tela e API; `note-checks.spec.ts`)_
- [x] **Given** uma nota já enviada com a chave de acesso X **When** alguém tenta enviar outra nota com a chave X **Then** o envio é recusado (409) com a frase, e a prévia já mostrava o erro. _(roteiro: prévia, botão travado e 409; `fiscal-notes-checks.spec.ts`)_
- [x] **Given** o combinado da Ana de R$ 5.000,00 e a nota de R$ 5.100,00 **When** o Responsável abre a nota **Then** vê "valor diferente do combinado" **And** a Ana nunca vê esse aviso. _(roteiro com R$ 7.500,00 x R$ 8.000,00; matriz HTTP)_
- [x] **Given** a Ana em Minhas notas fiscais **When** cadastra a chave Pix (CPF) **Then** os dados aparecem mascarados e ficam cifrados no banco; CPF com dígito errado é recusado com a frase. _(roteiro no celular; banco conferido)_
- [x] **Given** a nota da Ana Conferida e os dados cadastrados **When** o Responsável abre o detalhe **Then** vê o QR e o "copia e cola" com o valor da nota (CRC certo) **And** "Marcar como paga" no mesmo bloco **And** o histórico registra quem gerou o Pix. _(roteiro: o texto copiado = o da API, CRC conferido; `finance-payment.spec.ts`)_
- [x] **Given** a pessoa sem dados de recebimento **When** o Responsável abre a nota Conferida **Then** vê o aviso claro e "Pedir os dados", que chega à pessoa no sino. _(roteiro, tela e sino com outra empresa ativa)_
- [x] **Given** um MANAGER de outra empresa, um VIEWER, um ADMIN sem papel e a própria dona **When** pedem o Pix da nota **Then** 404; **And** só o MANAGER com nota da pessoa lê os dados em claro. _(`finance-payment.spec.ts`, matriz HTTP com a chave em claro procurada em toda resposta, roteiro)_

### Observáveis
- [x] Testes: leitura (cada leiaute, PDFs, arquivo estranho e malicioso), conferências, chave Pix, BR Code contra os exemplos do Banco Central, matriz de acesso dos dados de recebimento, matriz HTTP com as rotas novas.
- [x] `notas-pix-e2e.cjs` 3 rodadas verdes; regressão `finance-api-e2e.cjs` e `fiscal-notes-e2e.cjs`.
- [x] `tsc`, `jest src/finance`, `vue-tsc --build`, `eslint`, `vite build` limpos.

---

## Estratégia de Testes

- **Unitários (API):** `note-reader.spec.ts` (XML dos 4 leiautes, cancelada, sem protocolo, NFC-e, XXE e "billion laughs", quebrado, desconhecido, grande, aninhado; texto do DANFSe em grade; PDFs gerados com pdfkit pelo `PdfTextService`: DANFSe nacional, DANFSe de prefeitura, DANFE, texto escondido, escaneado, corrompido; foto; cache), `note-checks.spec.ts` (cada conferência e a prévia pelo serviço com arquivo no storage falso), `pix-keys.spec.ts` (CPF, CNPJ numérico e alfanumérico, chaves por tipo, máscaras, chave da NF-e), `pix-brcode.spec.ts` (CRC contra 1D3D e AD38 dos manuais, payload byte a byte igual ao do manual, campos e limites), `finance-payment.spec.ts` (cifra, reveal, validação, aviso de troca, D17 com dono, MANAGER com e sem nota, VIEWER, ADMIN, ex-MANAGER, Pix e "Pedir os dados"), envio e edição com conferência em `fiscal-notes.service.spec.ts`, rotas novas na matriz `finance-access.http.spec.ts`.
- **E2E:** `scripts/harness/notas-pix-e2e.cjs` (API e tela): soltar XML preenche; tomador errado avisa; chave repetida bloqueia; cadastrar dados; Responsável vê o QR, copia e paga; prints claro e escuro em 375/768/1440 em `scripts/harness/prints/notas-pix/`.
- **Regressão:** `finance-api-e2e.cjs`, `fiscal-notes-e2e.cjs`.

## Arquivos Impactados

| Onde | Arquivos |
|---|---|
| API (novos) | `src/finance/finance-docs.ts`, `note-reader.ts`, `note-checks.ts`, `pix-brcode.ts`, `pix-keys.ts`, `finance-note-reader.service.ts`, `finance-note-checks.service.ts`, `finance-payment.service.ts`, `finance-payment.dto.ts`, `finance-note-tools.controller.ts`; specs `note-reader.spec.ts`, `note-checks.spec.ts`, `pix-keys.spec.ts`, `pix-brcode.spec.ts`, `finance-payment.spec.ts`, `fiscal-notes-checks.spec.ts`; `testing/note-fixtures.helper-spec.ts`, `testing/pix-kit.helper-spec.ts` |
| API (alterados) | `finance.module.ts`, `fiscal-notes.service.ts`, `finance-errors.ts`, `finance-rules.ts`, `testing/fake-prisma.helper-spec.ts`, `testing/finance-fixture.helper-spec.ts`, `finance-access.http.spec.ts` |
| Front (novos) | `src/service/finance/finance-pix.ts`, `src/features/finance/components/pix/*` (`NoteChecks`, `ReadSourceTag`, `NoteConference`, `NoteSignals`, `PixPayBlock`, `PaymentProfileCard`, `useNoteAutofill`, `usePaymentProfile`) |
| Front (alterados) | `FiscalNoteDialog.vue`, `NoteDetailPanel.vue`, `FileDrop.vue`, `MyFiscalNotesView.vue`, `FinanceNotesView.vue`, `finance-module.css`, `service/finance/finance-types.ts` |
| Harness | `scripts/harness/notas-pix-e2e.cjs` (novo), `fiscal-notes-e2e.cjs` (espera o servidor depois das ações otimistas), `prints/notas-pix/` |

## Tarefas

- [x] Research (código, leiautes oficiais, manuais do BR Code e do Pix).
- [x] Leitura determinística (XML e PDF) com testes.
- [x] Conferências (regras puras, prévia, trava pela chave) com testes.
- [x] Dados de recebimento cifrados, D17, Pix estático e "Pedir os dados" com testes.
- [x] Ligar no envio, na edição e nas respostas das notas (`fiscal-notes.service.ts`), módulo e matriz HTTP.
- [x] Telas: formulário que se preenche, conferências, dados de recebimento, bloco Pix, sinal na lista, foco preso na folha.
- [x] Padrão de experiência (spec 09): halo de chegada dos campos lidos, "Copiado" na hora, conferir e pagar otimistas (pagar e devolver depois da confirmação), botões que afundam ao pressionar, arquivos primeiro no celular.
- [x] Roteiro `notas-pix-e2e.cjs` (3 rodadas) e regressão.

## Change Log

| Data | Quem | O quê |
|---|---|---|
| 2026-12-10 | Agente NOTAS-PIX | Spec aprovada (o orquestrador já tinha aprovado o escopo no épico, parte 4). |
| 2026-12-10 | Agente NOTAS-PIX | Correções da auditoria de segurança (M2 a, b e c; M4; B4; B5; B6; B8), descritas em "Como ficou". Rotas novas `POST /finance/my-invoice-requests/:companyId/accept` e `/decline`; tipos de aviso novos `FINANCE_PAYMENT_VIEWED`, `FINANCE_INVOICE_REQUESTED`, `FINANCE_INVOICE_ANSWERED` e `FINANCE_SELF_ACTION`. Roteiros do harness passam a aceitar o pedido antes de esperar a nota. Schema intocado. |
| 2026-12-10 | Agente NOTAS-PIX | Implementado (seção "Como ficou"). Desvios só ampliam: 3 rotas extras (prévia, apagar dados, pedir dados), leiaute de São Paulo, campos extras, número e emissão em branco vindos do arquivo. Padrão da spec 09 aplicado no que mudou. `fiscal-notes-e2e.cjs` ajustado para esperar o servidor depois das ações otimistas (antes lia a API no mesmo instante em que a tela mudava). Correção pequena no `FileDrop` (faltava o espaço em "aqui ou escolha"). Schema intocado. |

## Plano de Rollout / Rollback

- Schema já na migration da central (colunas novas da `FiscalNote` e a tabela `FinancePaymentProfile`, só acréscimo). Sem a tabela, as rotas de dados de recebimento respondem 503 e o resto segue.
- Nenhuma variável de ambiente nova (usa a `ENCRYPTION_KEY` que o boot já exige).
- Rollback: redeploy anterior; as colunas e a tabela ficam sem uso.
