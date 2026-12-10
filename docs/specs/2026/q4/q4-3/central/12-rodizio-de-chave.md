# Spec: Rodízio da chave de cifra dos segredos (sem perda e sem tirar do ar)

**Status:** Concluído. Implementado pelo agente CHAVES e executado em produção pelo orquestrador em 10/12/2026 (kid novo `e468caae`)
**Autor:** Claude (Opus 5.5), agente CHAVES
**Criado em:** 2026-12-10
**Versão:** 1.0
**Épico:** `docs/specs/epicos/central-de-ferramentas.md`

---

## Visão Geral

A API cifra segredos com AES-256-GCM (`workflow-api/src/shared/crypto`). A `ENCRYPTION_KEY` de produção é igual à chave de reserva escrita no código, que está no GitHub: tudo o que o Nevo guarda cifrado pode ser aberto por quem lê o repositório. Esta spec troca a chave sem perder dado e sem tirar a API do ar: formato versionado com identificador da chave, chaves antigas só para ler, recusa de cifrar com a chave pública em produção e um script que recifra tudo na chave nova.

## Motivação

- Vazamento real e atual: credenciais das empresas (Variáveis), PAT do GitHub, senhas dos links e tokens das redes da ala Marketing, e (com o NOTAS-PIX) chave Pix, CPF/CNPJ e conta.
- O `decrypt` antigo devolvia o texto cifrado quando falhava: chave errada virava "PAT inválido", senha revelada em hex, ou conta de rede marcada como vencida. Erro de configuração ficava invisível.
- O `main.ts` só avisava quando a chave faltava ou era a antiga, e mesmo assim a API cifrava com a pública.

---

## Research Findings

**Colunas cifradas (todas as que passam pelo `CryptoService.encrypt`):**

| Tabela.coluna | Quem grava / lê | Observação |
|---|---|---|
| `CompanyVariable.fields` (JSON) | `company-variable.service.ts` | Só `value` dos itens com `type === 'SECRET'`; TEXT e URL ficam em claro. Histórico (`git show 949d0ef`) confirma que sempre foi assim. |
| `GithubConnection.encryptedToken` | `github-connection.service.ts`, `repository/github.service.ts` | NOT NULL. |
| `Repository.encryptedToken` | `repository.service.ts`, `repository/github.service.ts`, `github-connection.service.ts#getTokenForRepo` (sem chamador hoje) | PAT legado por repositório, anulável. |
| `MarketingLink.secretCipher` | `marketing/links/marketing-links.service.ts` | Anulável. |
| `MarketingSocialAccount.accessTokenEnc` | `marketing/social/social-accounts.service.ts` | NOT NULL; `''` quando a conta é desconectada. |
| `MarketingSocialAccount.refreshTokenEnc` | idem | Anulável. |
| `FinancePaymentProfile.pixKeyEnc`, `holderDocEnc`, `bankAccountEnc` | `finance/finance-payment.service.ts` (NOTAS-PIX) | Tabela nova (migration `20261210120000_central_de_ferramentas`); o script pula se não existir. |

- A reserva social em memória (`SocialAccountsService.pending`) guarda tokens cifrados por 10 minutos; some no redeploy, não precisa de rodízio.
- Um formato só na história (`d11a525` em diante): `iv(12 bytes):tag(16):cifrado`, hex, chave = env em utf8 com 32 bytes.
- Não há gatilho no banco; `updatedAt` é preenchido pelo Prisma, então um `UPDATE` cru não mexe nele. Importa: no Pix, `FinancePaymentProfile.updatedAt` é o sinal de "dados de recebimento mudaram depois da nota".
- O `.env` local da API aponta para produção: o script NÃO lê `.env`.
- `kid` da chave pública do código: `e1b85b27`.
- Fora do escopo, mas visto: `User.googleRefreshToken` e o `secret` do webhook ficam em claro (não passam pelo CryptoService).

---

## Decisões

| # | Decisão | Motivo |
|---|---|---|
| K1 | **Formato v2:** `v2:<kid>:iv:tag:cifrado` (hex). `kid` = 8 hex do SHA-256 da chave. O formato antigo de 3 partes continua lido. Reconhecimento estrito por regex (IV 24 hex, tag 32 hex, cifrado hex par); o que não casa é texto legado. | Saber com qual chave abrir, sem revelar nada da chave; ler o que já existe. |
| K2 | **Anel de chaves:** `ENCRYPTION_KEY` (atual, a única que cifra), `ENCRYPTION_KEYS_PREVIOUS` (vírgula, só para ler) e a chave pública do código, sempre por último e só para ler. v2 tenta só as chaves do `kid`; v1 tenta todas na ordem. | Rodízio sem janela: a API lê o velho e o novo ao mesmo tempo. A pública implícita evita perda se alguém esquecer de listar a atual de hoje. |
| K3 | **Recusa de cifrar em produção** (`NODE_ENV=production`) sem chave, com tamanho errado ou com a chave pública: `EncryptionUnavailableError` (503, "Não deu para guardar o segredo... Nada foi gravado."). A API sobe mesmo assim. Fora de produção, sem chave, a pública cifra como antes. | Nunca mais cifrar segredo novo com chave publicada. |
| K4 | **Leitura com a pública em produção** gera aviso agregado no log (um na hora, depois no máximo um a cada 10 minutos com a contagem), sem conteúdo. | Mostra se ainda sobrou dado na chave velha depois do rodízio. |
| K5 | **`decrypt` distingue:** texto fora do formato volta como está (legado); formato cifrado que nenhuma chave abre lança `DecryptionFailedError` (503, "Não deu para ler um segredo guardado...") com só formato e `kid`. Log agregado (1 por minuto), sem conteúdo. `decryptOrNull` devolve `null` no lugar do erro. | Erro de chave aparece em vez de virar segredo em hex ou "PAT inválido". |
| K6 | **Chamadores:** Variáveis: dica da lista com `decryptOrNull` (lista não cai); revelar e exportar `.env` decifram ANTES de registrar (503 sem "revelou" falso no Histórico, sem `.env` pela metade). GitHub e links: o 503 sobe como está (mensagem clara no lugar de "PAT inválido"). Redes: falha de chave vira `SocialError('transient')` (a conta NÃO vira vencida nem pede reconexão); sem chave para cifrar, não renova o token na rede (o TikTok troca o refresh token e o novo se perderia) e segue com o atual enquanto vale. | Mudança mínima, cada um com o comportamento certo. |
| K7 | **Envs lidas a cada chamada** (cache pela combinação de valores). | Trocar env em teste vale na hora; `new CryptoService()` sem argumento segue valendo. |
| K8 | **Boot** (`main.ts`): diagnóstico em `describeEncryptionConfig` (sem valor de chave): sem chave ou tamanho errado ou anterior inválida = problema (fatal fora de produção, log de erro em produção); pública como atual = erro no log; anteriores definidas = aviso "rodízio em andamento"; resumo com os `kid`s. | Conferir o rodízio pelo log do deploy. |
| K9 | **Script** `workflow-api/scripts/rotate-encryption.mjs`: percorre as colunas da tabela acima, abre com qualquer chave do anel e recifra em v2 com a atual; lotes por chave primária (padrão 100), uma transação por lote com `FOR UPDATE` e `UPDATE` compare-and-set (o valor lido precisa ser o do banco); JSON das Variáveis via `jsonb_set` só no `value` do item SECRET; confere ida e volta antes de gravar; não toca `updatedAt`. `--dry-run` abre tudo em transação `READ ONLY` e não grava. Relatório por tabela.coluna (linhas, cifrados, na atual, a recifrar/recifrados, em texto, falharam), por chave usada, e ids (nunca conteúdo) do que falhou ou está em texto. Saída 0 (tudo abriu), 2 (algum não abriu, deixado como estava), 1 (configuração ou banco). Recusa a chave pública como `ENCRYPTION_KEY`. `--kids` só mostra os `kid`s das chaves do ambiente (sem banco, sem valor), para conferir a Railway sem ecoar segredo. Banco: `ROTATE_DATABASE_URL`, senão `DATABASE_URL_IPV4_POOL_CONNECTION`, senão `DATABASE_URL_IPV6_FAST_CONNECTION`; SSL como a API (`?sslmode=disable` desliga). | Idempotente e seguro com a API no ar. |
| K10 | **Texto legado não é cifrado pelo script**, só listado por id. | Cifrá-lo mudaria comportamento (ex.: o Pix trata texto fora do formato como dado estragado e mostra vazio). Recadastrar pela tela resolve. |

---

## Procedimento de produção (executável de ponta a ponta pelo orquestrador)

Rodar no Git Bash, de `C:/TRABALHO/workflow/workflow-api`, com o `railway` CLI logado. Cada bloco é UM comando (o estado do shell não passa de uma chamada para outra; por isso os ids vão escritos em cada linha). Ids: projeto `b06e3632-1418-464d-90d9-64ef36c635bc`, ambiente `9a589581-dad9-499f-ba75-e5eb03ad204c`, serviço `(PROD) NEVO-api` `2ec61add-4642-4a4a-92b6-fd73cc9b1984`.

**Nunca** rodar `railway run ... env`, `printenv`, `railway variable list --json` ou `--kv` (imprimem segredos). Para conferir chave, use só o `--kids` do script, que mostra o `kid` (8 hex do SHA-256) e nunca o valor. O `kid` da chave pública do código é `e1b85b27`.

**0. Antes (leitura):** confirmar que a atual de produção é a pública.
```bash
railway run -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 -- node scripts/rotate-encryption.mjs --kids
```
Esperado: `ENCRYPTION_KEY: kid e1b85b27 (a PÚBLICA do código)`. Se der outro `kid`, PARE: a atual não é a pública e precisa ir para `ENCRYPTION_KEYS_PREVIOUS` com o valor dela (ver "Se a atual não for a pública", no fim).

**1. Deploy deste código** (commit e push pelo orquestrador; esperar o deploy terminar):
```bash
railway deployment list -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 --limit 3
```
Esperado: o deploy do commit novo em `SUCCESS`. Leitura segue igual (a pública está sempre no anel). Efeito conhecido até o passo 2: SALVAR segredo responde 503 com frase clara (variável SECRET, conectar GitHub, senha de link, conectar rede, dados de recebimento) e a renovação de token das redes espera (segue com o token atual enquanto vale). Por isso o passo 2 vem logo em seguida.

**2. Chave nova, gravada sem ecoar** (dois comandos, nesta ordem):
```bash
printf %s '12345678901234567890123456789012' | railway variable set ENCRYPTION_KEYS_PREVIOUS --stdin --skip-deploys -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 > /dev/null && echo "PREVIOUS ok"
```
(O valor acima é a chave PÚBLICA, que já está no repositório: não é segredo. O anel já a lê sem isso; listá-la deixa explícito o rodízio em andamento e o passo 5 tira.)
```bash
node -e "process.stdout.write(require('crypto').randomBytes(24).toString('base64url'))" | railway variable set ENCRYPTION_KEY --stdin -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 > /dev/null && echo "ENCRYPTION_KEY ok"
```
A chave nova: 24 bytes aleatórios em base64url = 32 caracteres `[A-Za-z0-9_-]` (32 bytes em utf8, 192 bits), gerada e entregue pela pipe, sem passar por tela, argumento ou histórico. Este segundo comando dispara o redeploy. Conferir (sem valor):
```bash
railway run -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 -- node scripts/rotate-encryption.mjs --kids
```
Esperado: `ENCRYPTION_KEY: kid <novo, diferente de e1b85b27>` e `ENCRYPTION_KEYS_PREVIOUS: kid e1b85b27 (a PÚBLICA do código)`. Anote o kid novo. Esperar o redeploy em `SUCCESS` (mesmo `railway deployment list` do passo 1) ANTES do passo 3: a instância do passo 1 só conhece a pública e não abriria o que o script grava com a nova. **Guardar a chave:** ela só existe na Railway; o Nicolas copia o valor de `ENCRYPTION_KEY` do painel da Railway para o gerenciador de senhas dele (perder essa variável = perder todos os segredos).

**3. Recifrar** (com as envs da Railway; o script não lê `.env`):
```bash
railway run -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 -- node scripts/rotate-encryption.mjs --dry-run
```
Esperado: `Chave atual: kid <novo>`, `Só para ler: pública do código (kid e1b85b27)`, `falharam` 0 em todas as linhas e "Simulação: N valor(es) iriam para a chave atual. Nada foi gravado." (saída 0). Se `falharam` > 0 (saída 2): PARAR, ver os ids listados e não seguir. Com 0 falhas:
```bash
railway run -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 -- node scripts/rotate-encryption.mjs
```
Esperado: "Gravado: N valor(es) recifrados na chave atual" e saída 0. Pode rodar com a API no ar. Se cair no meio, rode de novo (idempotente; cada lote é uma transação).

**4. Conferir que tudo abre com a nova:**
```bash
railway run -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 -- node scripts/rotate-encryption.mjs --dry-run
```
Esperado: `OK: todos os N valor(es) cifrados já estão na chave atual e abrem com ela.` (0 a recifrar, 0 falharam). Na tela (opcional, com o Nicolas): revelar uma variável SECRET, listar repositórios de uma conexão GitHub, revelar a senha de um link da ala. Linhas em "Em texto, fora do formato cifrado" não são erro (legado sem cifra; recadastrar pela tela cifra).

**5. Tirar a anterior:**
```bash
railway variable delete ENCRYPTION_KEYS_PREVIOUS -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 && echo "PREVIOUS removida"
```
Depois do redeploy, `--kids` mostra `ENCRYPTION_KEYS_PREVIOUS: ausente`. A pública continua aceita só para LER (com aviso agregado no log), então dado esquecido não se perde: aparece no log como "Dado aberto com a chave PÚBLICA".

**Se a atual não for a pública** (passo 0 com outro kid): no passo 2, em vez do primeiro comando, copie o valor atual para a anterior sem ecoar, ANTES de trocar a `ENCRYPTION_KEY`:
```bash
railway run -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 -- node -e "const k=process.env.ENCRYPTION_KEY||'';if(Buffer.byteLength(k)!==32)process.exit(3);process.stdout.write(k)" | railway variable set ENCRYPTION_KEYS_PREVIOUS --stdin --skip-deploys -p b06e3632-1418-464d-90d9-64ef36c635bc -e 9a589581-dad9-499f-ba75-e5eb03ad204c -s 2ec61add-4642-4a4a-92b6-fd73cc9b1984 > /dev/null
```
e confira com `--kids` que `ENCRYPTION_KEYS_PREVIOUS` mostra o kid antigo antes de seguir.

**Rollback:** depois do passo 2 NÃO volte o código para a versão anterior (ela não lê v2). Corrija para frente: a chave nova nunca sai do anel; se algo não abrir, devolva a chave que falta em `ENCRYPTION_KEYS_PREVIOUS`. Antes do passo 2, voltar o código é seguro.

**Dado vazado:** o rodízio impede leitura FUTURA com a chave pública, mas quem já tem uma cópia do banco e o repositório já pode ter os segredos atuais. Recomendado depois do passo 5: trocar os PATs do GitHub, as senhas dos links e as credenciais das Variáveis mais sensíveis.

---

## Acceptance Criteria

### Comportamentais
- [x] `encrypt` grava `v2:<kid da atual>:...`; `decrypt` lê v2 e v1.
- [x] Com a nova em `ENCRYPTION_KEY` e a antiga em `ENCRYPTION_KEYS_PREVIOUS`, tudo que a antiga cifrou abre; sem a antiga, erro explícito (v2: chave desconhecida; v1: autenticação).
- [x] Produção sem chave, com tamanho errado ou com a pública: cifrar responde 503 e nada é cifrado; ler dado antigo segue.
- [x] Texto fora do formato volta como está; dado adulterado lança `DecryptionFailedError`; logs sem conteúdo nem chave.
- [x] Variáveis: lista não cai (dica `null`); revelar e exportar dão 503 sem evento no Histórico.
- [x] Redes: falha de chave não marca a conta como vencida; sem chave para cifrar não renova na rede.
- [x] Script: dry-run não grava; gravação deixa tudo em v2 com a nova (abre só com ela), sem tocar texto legado, nulos, `''`, TEXT/URL nem `updatedAt`; segunda rodada não muda nada; valor que nenhuma chave abre fica como estava (saída 2, só o id); chave pública como nova é recusada (saída 1).

### Observáveis
- [x] Boot loga o resumo do anel só com `kid`s.
- [x] Leitura com a pública em produção gera um aviso agregado.

## Estratégia de Testes

- `src/shared/crypto/crypto.service.spec.ts` (19 testes): formato, rodízio, pública, legado, adulterado, agregação de log, recusa em produção, diagnóstico do boot.
- `src/shared/crypto/rotate-encryption.spec.ts` (5 testes, roda com `ROTATE_TEST_DATABASE_URL`, senão fica pulado): o script de verdade contra o Postgres do harness (`wf_chaves`, schema inteiro), com dados como os de produção (v1 com a pública, v2 com uma anterior, um já na nova, texto legado, nulos, `''`).
  ```bash
  ROTATE_TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:55442/wf_chaves?sslmode=disable" npx jest src/shared/crypto
  ```
- `company-variable.spec.ts` e `social-services.spec.ts`: um teste novo de chave que não abre em cada; dois no social (falha de chave e sem chave para cifrar).

## Arquivos Impactados

- `workflow-api/src/shared/crypto/crypto-keys.ts` (novo), `crypto.errors.ts` (novo), `crypto.service.ts`, `crypto.service.spec.ts`, `rotate-encryption.spec.ts` (novo)
- `workflow-api/src/main.ts` (só a checagem da chave)
- `workflow-api/src/company-variable/company-variable.service.ts` (+ spec)
- `workflow-api/src/marketing/social/social-accounts.service.ts` (+ spec)
- `workflow-api/scripts/rotate-encryption.mjs` (novo)

**Fora do território, para quem é dono ajustar:**
- `src/finance/finance-payment.service.ts`: o NOTAS-PIX já trata (`seal` e `open` pegam o erro e respondem 503 com `PAYMENT_UNAVAILABLE`; a regex do spec já aceita v2). Decisão dele, registrada: dado de recebimento que nenhuma chave abre dá 503 (antes viraria "vazio"). Se preferir "vazio", basta `this.crypto.decryptOrNull(value)` e tratar `null` como trata `out === value`.
- `work-flow/scripts/harness/marketing-publish-e2e.cjs` (`decrypt`, linha ~74): aceitar v2, ex.: `const p = enc.split(':'); const [iv, tag, data] = p.length === 5 ? p.slice(2) : p`.

## Change Log

- 2026-12-10, v1.0: criada e implementada (agente CHAVES).
- 2026-12-10, v1.1: procedimento executado em produção, ~18h05 a 18h25 (Brasília -1).
  - Passo 0: `--kids` deu a pública (`e1b85b27`), sem PREVIOUS.
  - Passo 1: deploy da API 87681b6.
  - Passo 2: PREVIOUS = pública e chave nova gerada direto para a Railway (kid `e468caae`, valor nunca impresso).
  - Passo 3: dry-run com 5 segredos de Variáveis a recifrar e 0 falhas; gravação com 5 recifrados; dry-run final com 0 a recifrar.
  - Passo 4: PREVIOUS removida.
  - Pegadinha: `railway variable delete` NÃO dispara redeploy (o `set` dispara). Foi preciso `railway redeploy -y` para a instância subir sem a variável. A API subiu limpa e o dry-run final passou com o ambiente final.
  - Pendência do dono: copiar `ENCRYPTION_KEY` do painel da Railway para o gerenciador de senhas e trocar o que a chave pública pode ter exposto (PATs do GitHub, segredos das Variáveis).
