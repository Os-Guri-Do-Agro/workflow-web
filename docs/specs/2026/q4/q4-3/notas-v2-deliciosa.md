# Notas v2: deliciosa de usar (nível de mercado)

| Campo | Valor |
|---|---|
| Status | Concluído e em produção (15/12/2026, Partes A e B) |
| Versão | 1.1 |
| Criada | 15/12/2026 |
| Épico | [notas-colaborativas-premium.md](../../../epicos/notas-colaborativas-premium.md) (P1 e P2 em produção; P3 edição ao vivo e P4 rabisco seguem no épico) |
| Pedido | Nicolas, 15/12: "tem um pessoal usando notas, melhorar isso em 500%, deixar top e gostoso de usar, nível top de mercado; ache coisas para melhorar, libs, SDKs, o que for" |

## Uso real (produção, 15/12)

- 32 notas, 4 autores: Letícia com 15 (última em 15/12), Emilio com 13, Leonardo com 3 e Nicolas com 1.
- Tamanho médio de 3 mil caracteres; a maior tem 25 mil.
- O que aparece nas notas: 12 com checklist, 11 com link, 3 com tabela e 1 com imagem. Nenhuma com código ou bloco recolhível.
- Nenhum compartilhamento (`NoteAccess` = 0). O uso é PESSOAL: escrever, achar e organizar.

## Research

- **Editor:** Tiptap 3.28 em `features/notes/composables/useNoteEditor.ts`.
  - Extensões em uso: StarterKit, tabela, imagem, checklist, highlight, typography, cor, código com lowlight, details, character count.
  - Componentes: slash menu (`extensions/slash-command.ts`, 13 itens), bubble menu, drag handle, modo imersivo, barra de teclado no celular, autosave com rascunho local (`note-draft.ts`), pastas, capa, emoji e cor.
- **Disponível no npm, MIT e na mesma linha 3.x** (verificado em 15/12):
  - extensões Tiptap: `@tiptap/markdown`, `extension-mention`, `extension-emoji`, `extension-file-handler`, `extension-table-of-contents`, `extension-mathematics`, `extension-unique-id`, `extension-youtube`, `extension-node-range`, `extension-collaboration` e `extension-collaboration-caret`;
  - fora do Tiptap: `katex` 0.19 (MIT) e `mammoth` 1.13 (BSD-2).
  - O projeto está na 3.28 e as extensões novas saem na 3.35: **todos os `@tiptap/*` sobem juntos para a mesma versão**.
- **API:** `src/note/*` (CRUD, pastas, compartilhamento e link público). `Note` não tem `deletedAt` (apagar é definitivo) nem histórico.

## Parte A: escrever (só front, agora)

1. **Slash menu de verdade.**
   - Grupos: Básico, Listas, Mídia, Blocos, Nevo.
   - Busca por sinônimos em pt-BR ("todo", "checklist", "tarefa").
   - Cada item tem ícone, descrição curta e atalho de teclado.
   - Itens novos: Destaque (callout em 4 tons: nota, dica, atenção, perigo), Emoji, Mencionar pessoa, Link para tarefa do Nevo, Link para nota, Data de hoje, Vídeo (YouTube e Loom por link), Fórmula (KaTeX), Sumário e Código com linguagem.
2. **Markdown nos dois sentidos** (`@tiptap/markdown`):
   - colar markdown vira texto rico;
   - "Copiar como Markdown" e "Baixar .md" no menu da nota;
   - os atalhos de digitação (`# `, `- `, `[] `, `> `, ``` ``` ```, `---`) funcionam e estão documentados na ajuda.
3. **Menções e ligações**, ambas como chip clicável e sem aviso a ninguém. Avisar só faz sentido com nota compartilhada, o que fica para a P3.
   - `@` menciona pessoa da empresa (`extension-mention`).
   - `[[` liga a outra nota e `#` liga a uma tarefa do Nevo, com busca. O chip da tarefa mostra o status.
4. **Emoji** com `:` e sugestões (`extension-emoji`).
5. **Imagem e arquivo** (`extension-file-handler`):
   - colar e arrastar sobem para o armazenamento de arquivos que já existe (Drive), com progresso;
   - imagem redimensionável, legenda opcional e ampliação ao clicar;
   - erro honesto quando o tipo ou o tamanho não serve.
6. **Bloco de código:** seletor de linguagem, botão copiar e realce que acompanha o tema claro e o escuro.
7. **Bubble menu:**
   - "Transformar em" (texto, títulos, listas, citação, destaque);
   - link com edição em popover (colar URL em texto selecionado vira link);
   - cores do texto e do realce pelos tokens.
8. **Buscar e substituir** na nota (Ctrl+F e Ctrl+H no editor), com contagem e navegação.
9. **Sumário lateral** (`extension-table-of-contents`) em nota com 3 títulos ou mais:
   - acompanha a rolagem;
   - clicar rola até a seção;
   - no celular, vira menu.
10. **Tipografia de leitura:**
    - largura confortável (cerca de 72 caracteres), títulos com ritmo e espaçamento entre blocos;
    - citação, tabela, checklist riscado com animação curta e divisória refinadas, no claro e no escuro;
    - contagem de palavras e tempo de leitura no rodapé.
11. **Celular:** a barra de teclado ganha slash, checklist, imagem e desfazer, com área de toque de 44 px.

## Parte B: organizar e achar (API e front, em seguida)

12. **Histórico de versões.** `NoteVersion` (título, conteúdo, autor e data). Fotografa no autosave quando passaram 10 min da última versão ou a mudança é grande. Lista, prévia lado a lado e "Restaurar" (que também vira uma versão).
13. **Lixeira.** `Note.deletedAt`: apagar oferece Desfazer; a Lixeira fica 30 dias com restaurar e apagar de vez.
14. **"Mencionada em"** (backlinks): as notas que ligam a esta, no fim da nota.
15. **Ir para nota** (Ctrl+P na tela de notas e no Ctrl K): busca no título e no conteúdo, com trecho destacado, mais as recentes.
16. **Busca da lista** no conteúdo, com trecho, e não só no título.
17. **Modelos:** Reunião, 1:1, Spec, Retrospectiva, Checklist de deploy e Diário; e "Nova nota a partir de modelo".
18. **Importar** `.md` e `.docx` (`mammoth`) arrastando para a lista. **Exportar** PDF pela impressão com CSS próprio.

## Critérios de aceite

- AC1. **Slash menu:** "/" abre o menu agrupado; "check" acha Lista de tarefas; cada item novo funciona e sobrevive ao salvar e reabrir (HTML do `content`).
- AC2. **Markdown:** colar um markdown com título, lista, checklist, código e tabela vira texto rico. "Baixar .md" devolve um markdown equivalente.
- AC3. **Imagem:** colar uma imagem sobe, mostra o progresso e fica na nota depois do reload. Redimensionar persiste.
- AC4. **Chips:** `@`, `[[` e `#` acham e inserem o chip, e o chip abre o destino.
- AC5. **Sumário:** aparece com 3 títulos e acompanha a rolagem.
- AC6. **Buscar e substituir:** acha e troca.
- AC7. **Notas antigas:** as 32 de produção abrem iguais (nenhuma extensão nova quebra HTML antigo). Teste com amostras reais anonimizadas.
- AC8. **Gates:** `vue-tsc --build` limpo e roteiro de tela das notas verde. Nenhum travessão.

## Resultado (15/12/2026)

- **AC1 a AC6, atendidos na tela.** O `notas-v2-e2e.cjs` passou com 22 de 22:
  - "/check" põe lista de tarefas, e @ e [[ viram chip;
  - colar markdown vira título, lista e código, e "Baixar .md" devolve markdown;
  - Ctrl+F conta as ocorrências, e o sumário aparece com 3 títulos;
  - o histórico lista as versões, e a nota mostra "Mencionada em";
  - Ctrl+P, modelo de reunião, lixeira e restaurar funcionam;
  - no celular, sem rolagem lateral.
- **AC7, atendido.** As 32 notas de produção (estrutura anonimizada) abrem e gravam iguais.
- **AC8, atendido.** `vue-tsc` limpo; testes de unidade com 40 (Parte A) e 16 (Parte B); jest da API com 3530.
- **Limite conhecido.** A imagem colada vai para o Drive pessoal, então o convidado de uma nota compartilhada não vê a imagem. Hoje há 0 compartilhamentos; fica para a P3 do épico.

## Change Log

- 1.0 (15/12/2026): criada.
- 1.1 (15/12/2026): concluída. Tiptap 3.35.2, katex 0.18.11, mammoth 1.13. A migration 20261215140000 (`NoteVersion` e `Note.deletedAt`) foi aplicada antes do deploy.
