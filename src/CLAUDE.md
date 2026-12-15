# work-flow — src/ guide

Guia interno para navegar e evoluir o código.

**Specs:**

- [design-system-evolution.md](../docs/specs/design-system-evolution.md) — spec-mãe (F1-F4 + Fase P)
- [shell-nav-unification.md](../docs/specs/shell-nav-unification.md) — Q1-Q4 em todos os shells + dead buttons + modais (entregue `0d1ea7c`)
- [legacy-views-migration.md](../docs/specs/legacy-views-migration.md) — migração mdi→lucide + tokens das views legadas (L1-L4, planejada)
- [overhaul-visual-premium.md](../docs/specs/2026/q3/q3-2/overhaul-visual-premium.md) — F0 fundações (gsap, `v-reveal`, `useCountUp`, `ProgressRing`, `echarts-theme`) + F1 Dashboard + F2 Roadmap (entregue ago/2026)
- [sequencia-diaria-nevo.md](../docs/specs/2026/q3/q3-3/sequencia-diaria-nevo.md): sequência diária com o Nevo (chip na topbar, módulo da home, comemoração, equipe, vitrine 3D). Contrato da API na spec irmã `workflow-api/docs/specs/2026/q3/q3-3/sequencia-diaria-api.md`

## Stack

- Vue 3.5 + Vuetify 4.0 + Pinia 3 + Vue Router 5
- @tanstack/vue-query para cache de fetch
- TypeScript 5.9, Vite 7
- Ícones: **lucide-vue-next** (padrão) + `mdi` via fonte (legado, em migração)
- Fonte: **Figtree** (OFL 1.1; self-host VARIÁVEL 300–900 + itálico via `@fontsource-variable/figtree`, importada no `main.ts`; Inter fica de fallback). Escolhida pelo time em set/2026 no lugar da Geist, que achou pouco confortável no board (a Geist segue em `assets/fonts/geist/`, sem import). Trocar em `tokens.ts` (`--font-family`). Não ligar stylistic sets no reset: o corte padrão é o desenho do produto
- Motion: `motion-v` (springs de estado, ex.: anéis de progresso) + **gsap** (coreografia de entrada e count-up; spec overhaul-visual-premium). O gsap NUNCA entra no chunk de entrada: a diretiva `v-reveal` (`plugins/reveal.ts`, registrada no `main.ts`) importa a lib dinamicamente, e `useCountUp` só é importado por views lazy. Toda animação decorativa respeita `prefers-reduced-motion`
- 3D: **three.js**, só na vitrine da home. Import de `three` **apenas** em `components/nevo/showcase/`, e a vitrine chega por `defineAsyncComponent` + `useLazyLoad` (`features/dashboard/components/ShowcaseSection.vue`). Nunca no chunk de entrada nem no da home (checar no build)
- Toast: **vue-sonner** (consumido via `useToast()` bridge)
- Charts: `vue-echarts` (line, bar, pie). **Proibido usar as cores default do ECharts**: todo gráfico resolve tokens via `plugins/echarts-theme.ts` (paleta de status, tooltip, textStyle) e monta o `option` num `computed` que depende de `uiStore.theme`/`accent` pra repintar na troca de tema. Ver `components/dashboard/OverviewChart.vue` como referência
- Headless primitives: `reka-ui` — em uso em `components/ui/AppSelect.vue`. Preferir para menus/popovers/selects novos.
- Editor de texto rico: **TipTap 3.28** (MIT). Configuração de notas centralizada em `features/notes/composables/useNoteEditor.ts`. Toolbar compartilhada em `components/ui/TipTapToolbar.vue` (relatório e comentários); a nota tem a própria, `features/notes/components/NoteToolbar.vue`. **Link e Underline vêm dentro do StarterKit no v3**: declarar por fora derruba o editor com "duplicate extension names".

## Design System

### Tokens

**Single source of truth:** [`plugins/tokens.ts`](./plugins/tokens.ts).

Camadas disponíveis como CSS custom properties em `:root` (atualizadas runtime ao trocar tema/acento):

| Família            | Tokens                                                                                |
| ------------------ | ------------------------------------------------------------------------------------- |
| **Background**     | `--bg`, `--surface`, `--surface-2`, `--surface-3`                                     |
| **Tag**            | `--tag-slate`, `--tag-blue`, `--tag-cyan`, `--tag-teal`, `--tag-green`, `--tag-lime`, `--tag-amber`, `--tag-orange`, `--tag-red`, `--tag-pink`, `--tag-purple`, `--tag-indigo` (paleta das tags de atividade; a lista precisa bater com `TAG_COLOR_KEYS` da API) |
| **Border**         | `--border`, `--border-strong`                                                         |
| **Text hierarchy** | `--text`, `--text-2` (70%), `--text-3` (48%), `--text-4` (32%)                        |
| **Status**         | `--status-todo`, `--status-prog`, `--status-test`, `--status-done`, `--status-block`  |
| **Semantic**       | `--success`, `--warn`, `--err`, `--info`                                              |
| **Accent**         | `--accent`, `--accent-fg` (trocável em runtime via `uiStore.accent`). Derivados para dar cor sem neon: `--accent-ink` (ícone/texto, passa AA sobre o `soft`), `--accent-soft` (fundo de item ativo), `--accent-wash` (moldura: sidebar e topo do CommandShell). Destaque de conteúdo nunca usa o `--accent` puro |
| **Radius**         | `--radius-sm` (6px), `--radius` (10px), `--radius-lg` (14px), `--radius-xl` (20px); de trabalho (board): `--radius-xs` (4px, tag/badge) e `--radius-md` (8px, coluna/menu) |
| **Shadow**         | `--shadow-sm`, `--shadow`, `--shadow-overlay`                                         |
| **Motion**         | `--motion-fast` (120ms), `--motion` (180ms), `--motion-slow` (280ms), `--motion-ease` |
| **Typography**     | `--font-family` (Figtree), `--font-mono`                                               |
| **Board de tarefas** | `--surface-sunken` (poço da coluna), `--shadow-raised` (card: fio de 1px no escuro, sombra `raised` do Atlassian no claro), `--task-status-todo/prog/test/done` (cor do ÍCONE de status: A fazer neutro, Em andamento azul; os gráficos seguem em `--status-*`), `--prio-urgent`, `--prio-high`, `--due-late`, `--due-soon` (texto de 12px com AA), `--task-status-review` (Revisados), `--test-signal-*` (bolinha do teste) e `--test-check-on`/`-on-bg`/`-on-border` (plataforma testada). Spec [board-tarefas-redesign.md](../docs/specs/2026/q3/q3-3/board-tarefas-redesign.md). No Modo XP valem os do tema claro |
| **Sequência (Nevo)** | `--streak-flame`, `--streak-flame-soft`, `--streak-off`, `--streak-rest`, `--streak-perfect`, `--streak-missed`, `--streak-done`, `--nevo-floor` e os níveis `--tier-basico`, `--tier-progresso`, `--tier-determinado`, `--tier-especialista`, `--tier-lendario`. Cor como sinal chapado (número, anel, tinta), nunca brilho em volta. No Modo XP o `styles/xp.css` força os valores do tema claro no `<html>` (a paleta Luna é clara) e um laranja claro na barra azul do topo |

**Nunca escreva hex em componentes.** Se precisar de uma cor que não existe, adicione o token em `tokens.ts` primeiro.

**Sem rótulo em CAIXA ALTA com espaçamento largo** acima de título ou seção (o "eyebrow" de tela gerada por IA). Rótulo é caixa normal, peso 600-700, 12px no mínimo. Caixa alta só onde ela é dado: dia da semana em grade de calendário, código, hex, badge de status. A passada de nov/2026 está em `scripts/de-caps.mjs` (rodar de novo com `--dry` mostra o que escapou).

**Fonte:** a Figtree é a padrão do token; a pessoa pode trocar em Aparência (`ui.font`: `figtree`, `plex`, `source`, `atkinson`, `system`). `applyFontFamily` (tokens.ts) grava `--font-family-user`, que o `--font-family` lê primeiro; a woff2 de cada opção só é baixada por quem escolhe (e pela prévia da Aparência). Para trocar a padrão do time, mude a pilha do token, não a lista de opções.

Para Vuetify-compat, `plugins/tokens.ts` também exporta `vuetifyThemeColors` que alimenta o `createVuetify({ theme })`. Mantemos o padrão do projeto:

- `primary` = bg do surface elevado (drawer/appbar background)
- `secondary` = cor do texto principal

Classes tipográficas utilitárias estão em [`styles/typography.css`](./styles/typography.css): `.text-display`, `.text-title`, `.text-subtitle`, `.text-body`, `.text-label`, `.text-meta`, `.text-eyebrow`, `.text-mono`.

### Preferências do usuário

- **Store:** [`stores/uiStores.ts`](./stores/uiStores.ts) — Pinia store persistida em `localStorage` (`ui.theme`, `ui.accent`, `ui.density`, `ui.shell`).
- **Composable:** [`composables/useUiPreferences.ts`](./composables/useUiPreferences.ts) — API ergonômica. Use sempre este composable para ler/escrever preferências (não acesse `localStorage` direto).

```ts
const { theme, accent, density, shell, setTheme, toggleTheme, setAccent } = useUiPreferences()
```

### Ícones

- Sempre `lucide-vue-next` em código novo: `import { Search } from 'lucide-vue-next'`.
- **Não** use `<v-icon>mdi-*</v-icon>` em componentes novos.
- Componentes legados ainda têm `mdi-*` — serão migrados incrementalmente ao serem tocados. A fonte `@mdi/font` só sai quando todos os `mdi-*` desaparecerem do código (~171 ocorrências restantes em 19 files de features).

## App Shell

O layout principal é gerenciado por [`core/components/shells/AppShell.vue`](./core/components/shells/AppShell.vue), que escolhe a variante de shell a partir do store `ui.shell`:

| Variante            | Arquivo                                                         | Descrição                                                  |
| ------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| `command` (default) | [`CommandShell.vue`](./core/components/shells/CommandShell.vue) | Topbar + sidebar clássica. Breadcrumbs na topbar.          |
| `focus`             | [`FocusShell.vue`](./core/components/shells/FocusShell.vue)     | Rail 56px + coluna de contexto 240px. Inspirado em Linear. |
| `canvas`            | [`CanvasShell.vue`](./core/components/shells/CanvasShell.vue)   | Nav horizontal + dock flutuante. Full-bleed.               |

Trocar a variante é feito em `/settings` e é aplicada em runtime (sem reload).

**Celular e tela pequena (spec `docs/specs/2026/q4/q4-2/v2-mobile-e-home.md`):** abaixo de 900px (`useCompactViewport`, um `matchMedia` compartilhado) o `AppShell` monta o [`MobileShell.vue`](./core/components/shells/MobileShell.vue) em QUALQUER variante: topo compacto (marca, empresa, busca, sequência, sino, avatar), conteúdo com rolagem própria e tab bar (Início, Tarefas do mês corrente, Tempo com o relógio quando roda, Notas, Mais). "Mais" abre a folha `MobileMoreSheet.vue` com o `NavList` inteiro, tema, assistente e configurações. Regras:
- Enquanto o `MobileShell` existe, o `<html>` tem `--shell-bottom-inset` (altura da tab bar + área segura). Tudo que é `position: fixed` no rodapé soma essa variável (assistente, recados do Nevo, toasts). Componente fixo novo no rodapé precisa fazer o mesmo.
- Área segura: topo e tab bar usam `env(safe-area-inset-*)` (o `index.html` tem `viewport-fit=cover`).
- No celular saem: o botão flutuante do assistente (vai para a folha "Mais"), o recado de permissão de ociosidade e o chrome do Modo XP.
- O `theme-color` da barra do sistema segue a cor do topo (sincronizado pelo `MobileShell` ao trocar tema/acento). O app é instalável (`public/manifest.webmanifest`).
- Tela nova: teste em 375px no harness (`scripts/harness`) antes de fechar. Zero rolagem horizontal da página; alvo de toque de 44px.
- Quem precisa da altura toda pede para a tab bar sair por `composables/useShellChrome.ts` (`hideTabbar(dono, inset)` / `showTabbar(dono)`; cada pedido tem dono e a barra só volta quando o último devolve). O `--shell-bottom-inset` passa a ser o `inset` informado (ou só a área segura) e o `<html>` ganha `shell-tabbar-hidden`. Hoje só o editor de nota usa (spec `docs/specs/2026/q4/q4-2/v2-celular-roadmap-notas.md`, D3). Quem pediu devolve no `onBeforeUnmount`, senão a barra fica presa fora.
- "Celular em retrato" é `composables/usePhoneViewport.ts` (`max-width: 640px`, um `matchMedia` só): é a régua do board de uma coluna por vez e da barra de formatação da nota. Não confundir com o `useCompactViewport` (899px, a troca da moldura).

**Para rotas sem shell** (`login`, `reset-password` (`/redefinir-senha`), `download`, `public-file` e as públicas de board/roadmap/bug-report): `AppShell` renderiza `<slot />` raw quando `route.name` é uma dessas. Rota nova sem shell precisa entrar em DOIS lugares: no `BARE_ROUTES` do `AppShell` e no `PUBLIC_ROUTES` do router (senão o guard manda pro login).

**Nada autenticado sai sem sessão (nov/2026).** Antes da 1ª navegação resolver, o `route` é o START_LOCATION (sem nome): o `AppShell` decide o `bare` pelo endereço da barra e, sem sessão, nunca monta a moldura logada (era nesse instante que sino, sequência, cronômetro largado e paleta levavam 401 no `/login`). O que mora no setup do `AppShell` e roda em toda rota (cronômetro do topo, push) olha `hasSession` (`composables/useSession.ts`, token presente e válido, relido no `afterEach` do router e no evento `storage`). Query nova que nasça fora da área logada precisa de `enabled: hasSession`. O harness confere: `ONLY=sessao node celular-e2e.cjs`.

**Componentes shared dos shells** em [`core/components/shells/shared/`](./core/components/shells/shared/):

- `BrandMark.vue` — logo do mascote (icone-rosto-detalhes.png) clicável, leva ao Dashboard; usado nos 3 shells
- `CompanySwitcher.vue` — toggle de empresa (3 variantes: full / compact / inline); avatar é a logo do mascote (icone-cabeca-circulo.png)
- `UserMenu.vue`: avatar (`PersonAvatar` de quem está logado) + dropdown com Trocar foto (`/settings#perfil`) / Configurações / Tema (mostra Claro ou Escuro, `[data-action="user-theme"]`) / "Ajuda e primeiros passos" (`user-help`, prop `help`) / "Modo Windows XP" (`user-xp`, prop `xp`, nunca no celular) / Sair. Desde a spec central/15 (D3) Ajuda, Tema e XP NÃO ficam no topo: o topo é modo, empresa, caminho, busca, lançador, sequência, cronômetro, sino e avatar. Ícone novo no topo precisa de motivo forte.
- `CmdKButton.vue` — disparador da Command Palette (full / compact / icon)
- `ThemeToggle.vue` — botão sol/lua que usa `useUiPreferences` (só na folha "Mais" do celular)
- `OpenNowSection.vue`: "Aberto agora" (spec central/15, D1). Quando a rota atual não está no menu do modo (padrão + fixados), o topo do menu mostra a tela acesa e "Fixar neste modo" (`pinWithUndo`, com Desfazer). O modo da aba NÃO muda. Regra pura `openNowFor` no catálogo; `/`, rotas donas de modo e rota sem rótulo ficam de fora; telas fora do catálogo (Configurações) aparecem sem o botão. Ganchos: `[data-open-now]` e `[data-action="pin-open-now"]`; não usa `.nav-section`/`.nav-item`.
- `NavList.vue`: desenha o menu do MODO da aba (`useAppMode().menu`, montado por `buildModeMenu` do catálogo `config/nav-catalog.ts`); usado pelo CommandShell e pela folha "Mais". Não tem lista própria: seções, ordem, regra de acesso (`can`) e itens escondidos (`isNavHidden`) vêm do catálogo. "Fixados" fecha a lista (alfinete para tirar, com Desfazer). Seções recolhíveis pelo nome (`nav.collapsed`; na primeira vez Empresa e Ferramentas nascem recolhidas). Os links pré-carregam a tela com 80 ms de mouse ou foco.
- `StreakChip.vue`: chama + número da sequência antes do `TimerWidget` nos 3 shells (`compact` no Canvas). Popover reka-ui com portal (estilo global `streak-pop`, z 3000) com semana, missões, próximo marco e atalhos (`/#sequencia`, `/time?tab=team`). Corpo do popover em chunks sob demanda; some quando a API não tem a rota (404/403)

Os rótulos do breadcrumb (CommandShell) e do título da barra (FocusShell) saem do catálogo (`toolForPath`, `offMenuLabel`); rota sem rótulo cai em "Nevo". O caminho do topo NUNCA corta com reticências (spec central/15, D2): duas cópias invisíveis medem o caminho inteiro e o último nível (`ResizeObserver`) e o `.crumbs-slot[data-crumbs="full|last|none"]` mostra o que cabe, ou nada. O menu do modo vale em todas as molduras: o Focus desenha `app.menu` no rail e na coluna; o Canvas e o Modo XP leem `app.allMenu`; a barra de baixo do celular segue o modo. A regra de acesso é o `can(access)` de cada item do catálogo; não existe mais `userMeetsRole` por moldura.


## UI Primitives

Em [`components/ui/`](./components/ui/):

| Componente             | Uso                                                                                                                  |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `EmptyState.vue`       | Estado vazio padrão. Props: `icon`, `title`, `description`. Slot `action`.                                           |
| `Skeleton.vue`         | Loading. Types: `row`, `card`, `text`, `block`.                                                                      |
| `Pill.vue`             | Chip monocromático com ícone. Variants: `soft`, `outline`, `solid`.                                                  |
| `AuroraBackground.vue` | Gradient blobs animados + noise + grid mask. Props: `intensity="subtle\|medium\|bold"`. Usado no fundo dos 3 shells. |
| `SaveStatus.vue` + `save-state.ts` | Indicador de autosave ("Salvando… / Salvo às HH:MM / Erro + Tentar de novo"). Nunca diz "salvo" antes do servidor confirmar. |
| `InlineEditText.vue`   | Campo com autosave debounced, flush no blur, Esc desfaz.                                                             |
| `AppDialog.vue`        | **Casca de overlay do design system** (Teleport + scrim `--scrim` + Esc + foco entra/volta). Props: `label`, `size` (sm 400/md 520/lg 640/xl 900), `loading` (trava fechar), `persistent`. Conteúdo via slot (header ícone+X, body, footer ghost+primary). **Zero `v-dialog` no código** (migração concluída em jul/2026) e proibido reintroduzir. |
| `ConfirmDialog.vue`    | Modal de confirmação pronto por cima do AppDialog. Para confirmar exclusão etc., use ele direto.                     |
| `TipTapToolbar.vue`    | Toolbar tokenizada de editor. Prop `groups` escolhe o que aparece; `bare` para uso dentro de popover.                |
| `FileViewer.vue`       | Visualizador de arquivo em tela cheia (Teleport, imagem/PDF/markdown/vídeo/áudio, setas, foco preso). Promovido do antigo `AttachmentViewer` das tarefas. `item.url` pronto OU `resolveUrl` assíncrono (Drive: URL assinada fresca). |
| `AppSelect.vue`        | Select padrão (reka-ui Select). Single/multiple. Sem busca. Com `chip-avatars` (itens = pessoas, `value` = id do usuário) desenha o `PersonAvatar` no chip e em cada opção. |
| `DateField.vue` / `MonthField.vue` / `TimeField.vue` / `DateTimeField.vue` | **Campos de data, mês e hora do app (spec central/15, D6). `<input type="date\|month\|time\|datetime-local">` nativo é PROIBIDO em `.vue`.** v-model no MESMO formato do nativo (`YYYY-MM-DD`, `YYYY-MM`, `HH:MM`, `YYYY-MM-DDTHH:MM`, vazio = `''`); emitem `update:modelValue` e depois `change(valor)`. Digitáveis ("15/12", "15122026", ISO; "930" vira 09:30), calendário em popover (reka) no desktop e `BottomSheet` no celular, atalhos Hoje/Amanhã/Próxima segunda/Limpar (`clearable`), teclado completo com o foco sempre no input (`aria-activedescendant`). `class`/`style` vão para a caixa (as classes de largura da tela continuam valendo); `id`, `aria-*`, `data-*` e ouvintes vão para o input de texto; `name` vai para um `input hidden` com o valor ISO. Raiz: `data-date-field`, `data-month-field`, `data-time-field`, `data-datetime-field`. Grava sozinho só com o texto completo (dd/mm/aaaa). Núcleo puro em `date-field-core.ts` (teste `scripts/harness/date-field.test.mjs`, com `--experimental-strip-types`). Roteiros: `[data-date-field] input` e `fill('dd/mm/aaaa')`. |
| `LottiePlayer.vue`     | Animação Lottie (`lottie-web` light, import dinâmico). Arquivos em `public/lottie/`, GERADOS por `scripts/lottie/build.mjs` (desenhados em código, sem licença de terceiro). Cores são marcadores (azul puro = principal, vermelho puro = fundo suave, verde puro = acento) trocados por tokens na hora via prop `palette`; segue tema e acento. Reduced-motion mostra o último quadro. Falha de rede some sem quebrar. Animação nova: acrescente no `build.mjs` e rode `node scripts/lottie/build.mjs` |
| `ProgressRing.vue`     | Anel de progresso genérico (linguagem do `SubtaskProgress`: 12h, spring motion-v, done = `--status-done`). Slot no centro p/ número/label. |
| `CountUp.vue` + `useCountUp` | Número que conta até o valor (gsap, pt-BR, reduced-motion salta direto). O componente existe p/ uso em `v-for`. |
| `ActivitySelect.vue`   | Select COM busca (reka-ui Combobox): trigger estilo select + campo de filtro no topo. Contrato `{label, value}[]` com "Sem tarefa" (value null) fixo. **Não é mais usado no time tracking** (ver `TaskPicker`); segue disponível para lista plana. |
| `TaskPicker.vue`       | Seletor de tarefa do Meu tempo: menu navegável trimestre → mês → tarefa, busca global sem acento, atalhos (Recentes / Minhas), concluídas ocultas por padrão e teclado completo. Props `modelValue` + `companyId` (ele mesmo busca a árvore, via `useTaskPicker`). Inclui **subtarefas**. |
| `MascotCard.vue`       | Aviso do Nevo no formato de mensagem recebida: carinha da marca como avatar à esquerda e balão com bico. Slots `meta` / `actions` / `dismiss`; prop `tone` (`warn` tinge de âmbar) e `live` (`assertive` para o que pede ação). Posicionamento é do container, não dele. |
| `TagChip.vue` + `tag-palette.ts` | Chip de tag. Cor vem de `var(--tag-<chave>)` (definido em `tokens.ts`, por tema), nunca hex. Tag sem cor recebe uma determinística pelo slug. |
| `TagInput.vue`         | Campo de tags estilo Azure Boards: chips na caixa, Enter cria a que não existe, Backspace remove a última. Combobox ARIA à mão (não reka) — ver o comentário no arquivo. |
| `PersonAvatar.vue`     | **O componente único de pessoa.** Foto (`<img>` redondo, `object-fit: cover`, `loading="lazy"`, `decoding="async"`, fio neutro `--border` por cima) ou, sem foto ou com a imagem quebrada, as iniciais no tom de `utils/avatar.ts` (`avatarTone` + `initials`). Props: `id` (id do usuário, quando o payload tem), `name` (obrigatório: iniciais, tom e `alt`), `avatarUrl` (com valor sobrepõe o diretório; é a prévia do upload), `size` (px, padrão 24; iniciais em metade do disco abaixo de 24, nunca menos de 12px de 24 para cima), `ring` (anel na cor do fundo para pilhas; cor e espessura por `--pa-ring-color`/`--pa-ring-width` no CSS de quem empilha), `variant` (`solid` no board e menus, `soft` na equipe e no feed), `shape` (`circle` ou `rounded`, o quadro do XP), `decorative` (nome já escrito ao lado: some da árvore de acessibilidade e `alt=""`). `title` e `class` caem no elemento raiz. |

## Pessoas e fotos de perfil

**Pessoa na tela é sempre `components/ui/PersonAvatar.vue`.** Círculo de iniciais feito à mão (`avatarTone(` + `initials(` num `<span>`) é regressão: ele não mostra a foto e não atualiza quando a pessoa troca a dela. As únicas exceções são o que não é pessoa (empresa no Drive e no `CompanySwitcher`, o Nevo, o assistente) e o canvas da vitrine 3D (`nevo/showcase/phone-screen.ts`), que desenha as iniciais direto no canvas.

- **Onde a foto mora:** `avatarUrl: string | null` em `GET /user/me`, `GET /user`, `GET /user/search` e `GET /company/:id/members` (dentro de `user`). Pode ser URL absoluta `https://` (upload no bucket público) ou, só na transição, caminho relativo `/avatars/<nome>.webp` (as quatro fotos iniciais em `public/avatars/`, servidas pelo próprio front). A migration grava as iniciais como caminho relativo e a API as leva para o bucket sozinha na primeira leitura (`AvatarSeedMigrationService`); depois disso tudo é `https://`. Os arquivos de `public/avatars/` só podem sair quando não houver mais linha com `storagePath` nulo. `resolveAvatarSrc` (`utils/avatar.ts`) normaliza e recusa esquema estranho. Os outros payloads (board, comentários, equipe, sequência) não trazem foto: trazem `user.id` e/ou o nome, e o `PersonAvatar` resolve pelo diretório.
- **Diretório** (`composables/usePeopleDirectory.ts`): Vue Query com a chave `['people', 'directory']`, montado de `GET /user` + `GET /user/me` (o `/me` passa pelo cache `['me']`). Índice por id e por nome normalizado (sem acento, sem caixa; nome repetido não entra, porque foto errada é pior do que iniciais), calculado uma vez por resposta. `staleTime` de 10 min. Exporta `avatarFor({ id?, name? })` (URL pronta para o `<img>` ou `null`), `personFor`, `applyMyAvatar` e `invalidatePeopleDirectory`. A chave não leva a empresa ativa (`/user` já é "quem divide empresa comigo") e por isso é poupada na troca de empresa (`isPersonScoped` em `service/realtime/session-reset.ts`); o logout limpa tudo.
- **Trocar e remover a foto:** Configurações > **Seu perfil** (`features/settings/components/ProfileAvatarCard.vue`, âncora `/settings#perfil`, que também é o item "Trocar foto" do menu do avatar na topbar). Escolher ou arrastar a imagem, validar no cliente (JPG, PNG ou WebP até 5 MB), ver a prévia e só então "Salvar foto" (`POST /user/me/avatar`, multipart, campo `file`). O servidor corta em quadrado de 512 px e converte para WebP. Remover passa pelo `ConfirmDialog` (`DELETE /user/me/avatar`). Nos dois casos `applyMyAvatar` grava a URL nova no cache na hora e invalida `['me']` e `['people']`: todo avatar da tela troca junto. Com a migration pendente o POST volta 503 com a mensagem em PT-BR, que aparece na tela; as leituras vêm com `avatarUrl: null` e tudo fica nas iniciais.
- A âncora de seção das Configurações vale para qualquer seção (`/settings#cronometro` etc.): o hash abre a seção certa antes do router rolar até ela.

## Nevo (sequência diária)

Spec: [sequencia-diaria-nevo.md](../docs/specs/2026/q3/q3-3/sequencia-diaria-nevo.md). A sequência é **derivada** na API (`GET /streak/me`, `GET /streak/team`), sem tabela nova. No front: `service/streak/streak-service.ts` (cliente tipado, sempre com `tzOffset`), `composables/useStreak.ts` (Vue Query, `streakKeys`; `available=false` em 404/403 esconde a UI) e `composables/useStreakCelebration.ts` (dispara a festa uma vez por dia e por pessoa: chaves `nevo.celebrated.<userId>.<data>` e `nevo.milestone.<userId>.<dias>.<data>`; só abre com a aba visível e sem dialog modal na frente, senão fica pendente e a chave só é gravada quando ela aparece). O `useRealtimeQuerySync` invalida `['streak']` com eventos de socket que já existem (tarefa entrando ou saindo de concluída, timer, comentário, feed) e rebusca a equipe de novo ~31 s depois, quando vence o cache de 30 s do `/streak/team`; nenhum evento novo no backend. Lançar, editar ou excluir tempo não gera evento: quem invalida é o `useTimeTracking`.

Regras que moram no front e valem em toda tela:
- A troca de empresa (`resetCompanyScopedState`) faz `resetQueries`, NUNCA `removeQueries`: remover destruía a Query sem avisar os observadores montados (chip, cronômetro do topo, a view na tela), que ficavam presos numa Query fora do cache e surdos a invalidação e `setQueryData`. `['streak', 'me']` e `['time', 'current']` são da pessoa e nem são resetados (a chave não muda e o dado vale em qualquer empresa).
- A linha de quem está logado na equipe vem do `/me` (`withMyStreak`), para o painel não contradizer a home durante o cache do servidor.
- O relógio de 60 s do `useStreak` cuida da virada do dia e da meta de foco batida com o timer AINDA rodando (nenhum evento marca o minuto 30).
- Humor (`moodFor`), regra de pontos (`POINTS_RULES`) e cor de nível como texto (`tierToneText`) saem de `nevo-assets.ts`; "quebrou" só vale até 7 dias depois da quebra.
- Próximo marco é sempre relativo à sequência ATUAL (o `nextMilestone` da API); a conquista dos marcos é pelo recorde.
- Festa pendente é revista a cada `/me`: some se o dia deixou de estar garantido (ou o marco mudou), e "Dia perfeito!" vira "Dia garantido!" se o dia deixou de ser perfeito. "De volta ao marco" vale com `best > current` OU `previous >= dias` (empate com o recorde).
- "Dialog modal na frente" é qualquer `[role=dialog][aria-modal=true]` à vista (a paleta Ctrl+K também tem). Com festa pendente, o `MutationObserver` olha a árvore inteira do `body` (`subtree`), no máximo uma checagem por quadro: há dialogs modais dentro das views, sem Teleport.

Em [`components/nevo/`](./components/nevo/) (sprites WebP em `public/brand/nevo/`, pipeline de recorte em `scripts/sprites/`; manifesto, níveis, marcos, humores e regra de pontos em `nevo-assets.ts`):

| Componente | Uso |
| --- | --- |
| `NevoSprite.vue` | O mascote a partir dos sprites, animação só em CSS (`idle`, `walk`/`run` flipbook, `bounce`, `sleep`, `still`). Decorativo por padrão; reduced-motion vira `still`. `hop()` (exposto) dá um pulinho por Web Animations, sem gsap |
| `NevoFlame.vue` | Chama da sequência (`fogo-*`) ou chama-cristal de marco (`seq-*`); `lit=false` = apagada, `live` = tremula. Com `tier`, a chama ACESA segue o nível (`tierLitFlame`): sem nível e Básico usam a laranja animada; Em progresso, Determinado (azul), Especialista (roxo) e Lendário (dourado) usam o cristal `seq-*` com tremulação em CSS. O número ao lado usa `litTone` |
| `StreakWeek.vue` | Semana seg..dom, um círculo por dia (garantido, perfeito, hoje pendente, descanso, perdido, futuro), com texto para leitor de tela |
| `StreakMissions.vue` | "Sua jornada": as 3 missões do dia (`cards` na home, `compact` no popover) |
| `TierTrack.vue` | Evolução do Nevo pelos 5 níveis |
| `MilestoneTrack.vue` | Marcos de 7/14/30/60/100 dias (conquista pelo recorde; o destaque de "próximo" segue a sequência atual, o mesmo do palco e do chip) |
| `StreakCelebration.vue` | Overlay da comemoração, montado UMA vez no AppShell (teleport, z 4000, `aria-live`, some sozinho em 7 s) |
| `showcase/NevoShowcase.vue` | Vitrine 3D da home (three.js + GSAP). Único lugar do app que importa `three`; carregada por `defineAsyncComponent` quando o card entra na tela, pausa fora da tela e com reduced-motion vira quadro estático. Pede WebGL2 com `failIfMajorPerformanceCaveat` (renderização por software fica no pôster em CSS) e, se o contexto cair, remonta a cena num canvas novo quando o navegador devolve a GPU |

Na home: `features/dashboard/components/StreakHero.vue` (primeiro módulo, âncora `#sequencia`), `TeamStreakPanel.vue` e `ShowcaseSection.vue`. O Nevo do palco é um botão: hover e foco fazem ele reagir, o clique mostra uma dica de `NEVO_TIPS`, e nos humores pendente e novo ele olha para os lados a cada 12 a 20 s (desligado com reduced-motion, aba oculta e à noite). `moodFor` tem a faixa `night`: das 22h às 23h59 avisa que o dia fecha à meia-noite; das 0h às 5h manda descansar. O Nevo também aparece na 404 (`confuso`) e no `ErrorBoundary` (`sad`). Na Equipe do `/time`: `TeamStreakCard.vue` e a ordenação Horas / Sequência / Pontos do `TeamView`.

## Colaboração

- **Comentários** (spec [10-comentarios.md](../docs/specs/2026/q4/q4-3/central/10-comentarios.md)): `components/collaboration/CommentsPanel.vue` (conversa, "Novos", link `?comment=`, Desfazer), `CommentItem.vue` (uma linha densa; ações Reagir, Responder e "…" na linha do nome, nada só no hover), `CommentComposer.vue` (@ com teclado, markdown leve com Prévia, anexo por colar, arrastar ou clipe, rascunho, Ctrl/⌘+Enter), `CommentBody.ts` + `comment-markdown.ts` (markdown leve desenhado com `h()`, NUNCA `v-html`; link só http(s) ou mailto). Regras puras em `comment-thread.ts`, `comment-drafts.ts`, `comment-mentions.ts` (testes: `scripts/harness/comment-v2.test.mjs`, `comment-mentions.test.mjs`; ponta a ponta: `comentarios-e2e.cjs`).
- `composables/useComments.ts`: Vue Query `['comments', empresa, tipo, id]`, otimista (o `clientId` casa o provisório com o `comment:new`), socket `comment:new|updated|deleted`. `composables/useCommentUnread.ts`: não lidos por entidade da empresa (`GET /comments/unread`), para o card do board.
- Respostas têm UM nível (`parentId`; a API leva resposta de resposta ao mesmo pai). Apagar é soft (`deletedAt`) com "Desfazer" (`POST /comments/:id/restore`, 10 min); toda leitura de comentário fora do módulo (Hoje, assistente) filtra `deletedAt: null`. Abrir o painel marca como lido (`POST /comments/read`).
- Anexo de comentário é anexo DA TAREFA (`POST /activity/:id/attachment`) referenciado em `Comment.attachmentIds`; o Ctrl+V no campo do comentário fica no campo.
- Aviso de comentário leva `&comment=<id>`; o `ActivityResolverView` repassa e o painel rola e destaca. Menção e resposta também vão por push (`kind: 'comment'`).
- `composables/useCompanyFeed.ts`: timeline da empresa com `/feed` e `feed:new`.

## O que há de novo (dez/2026)

Botão de presente ao lado do sino nas molduras do computador (`core/components/shells/shared/WhatsNewButton.vue`), que abre um popover. No celular o topo de 375 px não comporta mais um botão (cortava o nome da empresa). Lá a moldura monta `<WhatsNewButton bare />`, que tem só a folha, e as novidades ficam no menu do avatar (`<UserMenu news />`): o item "O que há de novo" (`data-action="user-news"`) e o ponto no avatar.

- O ponto verde aparece quando há entrada não vista. A última vista fica em `localStorage` `whatsNew.seen`, por aparelho, e abrir o painel marca tudo como visto.
- Catálogo: `features/whats-new/releases.ts` (`RELEASES`, da mais nova para a mais antiga).
- **Regra: toda publicação que muda algo que a pessoa VÊ ganha uma entrada no topo, antes do push.**
  - O texto é para quem usa o Nevo: o que mudou, onde achar e como usar, em 1 a 3 frases.
  - Sem jargão e sem travessão.
  - O `id` (`AAAA-MM-DD`, com sufixo se houver duas no mesmo dia) nunca muda depois de publicado.
  - Cada item tem `kind`: Novo, Melhoria ou Correção. Se tiver `to`, ganha o botão "Abrir".
- `scripts/harness/whats-new.test.mjs` segura o formato: id único, ordem por data, link interno e nenhum travessão.

## Assistente do Nevo (dez/2026)

Spec: [16-assistente-da-plataforma.md](../docs/specs/2026/q4/q4-3/central/16-assistente-da-plataforma.md). É o agente da plataforma: tira dúvida pelo guia, lê o workspace com as regras de acesso de cada módulo e PROPÕE ações. Quem grava é a pessoa, no cartão.

- **API** (`workflow-api/src/copilot/`):
  - modelo `ASSISTANT_MODEL` (padrão `claude-opus-5-5`), esforço `medium`, sem `thinking` nem `temperature` (os dois dão 400 no Opus 5.5);
  - `system` em 2 blocos: o primeiro são as regras mais o `platform-guide.ts`, com cache e igual para todo mundo; o segundo é volátil (data, pessoa, empresa, tela);
  - ferramentas em ordem fixa em `assistant-tools.ts`. As de leitura ficam em `assistant-reads.service.ts` e as `propose_*` em `assistant-proposals.service.ts` (validam no servidor e emitem `assistant:proposal`);
  - teto de 200 perguntas por pessoa por dia (`assistant-limit.ts`).
- **Front:**
  - estado em `composables/useAssistant.ts`;
  - lógica pura em `components/assistant/assistant-actions.ts` (testes em `scripts/harness/assistant-actions.test.mjs`);
  - rotas da confirmação em `assistant-execute.ts`;
  - cartão em `AssistantProposalCard.vue` (`data-testid="assistant-proposal"`, `data-kind`, `data-status`).
- **Conversa:** fica em `localStorage` `assistant.chat.v1.<userId>.<companyId>` (últimas 40). Resposta pendente no reload volta como "A resposta foi interrompida".
- **Links da resposta:** `renderMarkdown`, depois `classifyHref`, depois `DOMPurify`. Link interno vai pelo router; externo abre em aba nova com `noopener`.
- **Ação nova do agente mexe em 5 lugares:**
  - o tipo em `service/ai/ai-service.ts`;
  - as regras em `assistant-actions.ts` (`initialDraft`, `toXBody`, `draftProblem`, `confirmationText`, `invalidationKeys`);
  - a execução em `assistant-execute.ts`;
  - os campos no cartão;
  - a ferramenta `propose_*` na API.
- **Guia (`workflow-api/src/copilot/platform-guide.ts`):** tela nova, rótulo trocado ou regra de acesso nova entra nele na mesma rodada. Nada variável (cache), nenhum travessão.
- **Roteiro:** `scripts/harness/assistente-e2e.cjs`, com o Claude de verdade. A API do harness sobe com `ANTHROPIC_API_KEY`; sem a chave, o roteiro sai PULADO.

## Padrão de experiência (dez/2026)

Spec: [09-experiencia.md](../docs/specs/2026/q4/q4-3/central/09-experiencia.md) (regras X1 a X10 e "Como ficou"). Tudo sai de `@/composables/ux`.

- **Movimento:** só `--motion-fast` (120), `--motion` (200), `--motion-slow` (320), `--motion-ease` e `--motion-ease-sheet` (fonte: `plugins/motion.ts`); transições `ux-fade`, `ux-pop`, `ux-sheet`, `ux-panel`, `ux-list` em `styles/motion.css`. Nunca duração ou curva solta; só `opacity` e `transform`.
- **Pressionado:** todo botão já afunda 2% (`:where()`, especificidade zero); card e linha usam `v-press` / `v-press="'row'"`.
- **Ação reversível:** `undoToast({ message, undo })` (6 s, Ctrl+Z), nunca `ConfirmDialog`. Confirmação só para o que não tem volta.
- **Ação do dia:** `useOptimisticMutation` (tela muda na hora, volta e explica no erro).
- **Navegação:** todo `<a href>` interno pré-carrega código e consulta (`installPrefetch` no `main.ts`). Consulta principal da rota em `meta.prefetch` ou `export const prefetch` na view, com a MESMA chave do composable. Botão que navega: `v-prefetch="'/rota'"`.
- **Listas com filtro:** `...FILTERED_LIST` (`keepPreviousData`); esqueleto pela `isLoading`, nunca pela `isFetching`. `<Skeleton>` só aparece depois de 200 ms e ocupa o espaço.
- **Celular:** folha de baixo é `components/ui/BottomSheet.vue` (puxador, arrastar para fechar); diálogo que vira folha usa `AppDialog sheet-on-phone` (desligado por padrão até a decisão de ligar em todos).
- **Vuetify:** sem registro global (`plugins/vuetify.ts`); o `autoImport` traz cada componente. Em render function, importe de `vuetify/components`. Ícone `mdi-*` em texto não renderiza mais (a fonte saiu; os ícones internos do Vuetify seguem pelo `mdi-svg`): use lucide.
- **Abertura:** `public/theme-boot.js` pinta o tema antes do JS (as cores do `index.html` são o `--bg` de `tokens.ts`). PWA em `public/icons/` + manifest, sem service worker de cache.
- **Pacote de entrada:** o que só aparece por estado vai sob demanda (`defineAsyncComponent`): Ctrl K (o atalho mora no `AppShell`; o código desce no ocioso), `components/onboarding/*`, `socket.io-client` (import no primeiro `connect`). Não traga de volta import estático disso no `AppShell`/`main.ts`. Roteiro que digita logo depois do Ctrl K espera o `.palette-input`.
- **Empresas:** `workspace.fetchCompanies()` tem uma ida no ar por vez; leitura que aceita lista recente passa `{ maxAgeMs }`. Nunca chame `companiesServices.getCompany()` direto na moldura.
- **Teclado no celular:** a moldura publica `--keyboard-inset` e `html.kb-open` (`shells/shared/keyboard-inset.ts`). Painel ou folha com rolagem própria soma `padding-bottom: var(--keyboard-inset, 0px)` no corpo; `AppDialog sheet-on-phone` já faz sozinho.
- **`sheet-on-phone`:** desligado por padrão; ligado em Confirmar, Nova tarefa, Detalhe da reunião e Trocar empresa. Ligue em conteúdo curto ou com cabeçalho, corpo que rola e rodapé, sem layout próprio de celular; formulário caro de perder usa `persistent`.
- **Canto do mascote:** no desktop o canto inferior direito é do botão do assistente (52 px a 22 px da borda, z-index 9996, acima até de diálogo). Barra de ações de página que encosta no rodapé (formulário de configurações, por exemplo) fica `position: sticky; bottom: 0` e soma `var(--launcher-clearance, 0px)` no `padding-right` (o `AppShell` publica 86 px fora do celular, onde não há mascote). Modelo: `.fsv-actions` em `FinanceSettingsView.vue`. Desde a spec central/15 (D4) o mascote (`AssistantLauncher`, `data-testid="assistant-launcher"`, `data-away` quando escondido) some ao rolar para baixo qualquer área com rolagem de 240 px ou mais e volta ao subir, ao parar 1,2 s ou no fim; e a área de rolagem de cada moldura (`.main` do Command e do Canvas, `.main-scroll` do Focus) soma `var(--launcher-clearance)` no `padding-bottom`, para a última linha subir acima dele. Não anima em laço (X6). Erro de carga de tela usa `describeLoadError` (`src/lib/load-error.ts`): sem conexão, não existe (404), sem acesso (401/403) e erro do servidor, cada um com texto e ação; nunca "a conexão falhou" para 404.
- **Cache:** `vercel.json` serve `/assets/*` com `immutable` de 1 ano (nome com hash) e o catch-all do SPA é `/((?!assets/).*)`, para asset que sumiu num deploy dar 404 e não virar `index.html` guardado. Rewrite de um caminho para ele mesmo NÃO para a cadeia na Vercel (a primeira versão fazia isso e não funcionava).
- **Roteiros:** `scripts/harness/experiencia-e2e.cjs` (medição e peças), `experiencia-ux.test.mjs` e `leveza-celular.test.mjs` (unidade; este com `node --experimental-strip-types`).

## Atualização do app (dez/2026)

Spec: [notas-a-vista-e-atualizacao.md](../docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md), Parte A. Aba aberta antes de um deploy chega na versão nova sem a pessoa recarregar, e o pedaço de código antigo que sumiu (404 em `/assets/*`) não quebra a tela.

- **Id do build:** `vite.config.ts` gera um id por build, embute em `__NEVO_BUILD__` (`define`, declarado no `env.d.ts`) e grava `dist/version.json` (`{ "id": "..." }`). O `vercel.json` serve `/version.json` com `no-store`. Em `vite dev` o id é `dev` e nada liga, nem a ida à rede.
- **Conferir:** `composables/useAppUpdate.ts` (`startAppUpdates(router)` no `main.ts`) busca `/version.json?t=` com `cache: 'no-store'` ao voltar à aba, no foco e a cada 10 min, sempre com a aba visível e no máximo 1 vez por minuto. Erro, 404 ou JSON ruim não mudam nada. Só conta id remoto de verdade e diferente do local.
- **Versão nova:** aviso único "Saiu uma versão nova do Nevo." com "Atualizar agora" (recarrega). A próxima TROCA DE TELA (registro de rota novo) vira `location.assign` do destino, pelo `router.beforeEach` registrado por último. Query, hash e parâmetro da mesma tela seguem normais (nota nova que ganha id, filtro na URL, `onBeforeRouteUpdate` do relatório). As guardas de saída rodam antes. Voltar/avançar do navegador recarrega no lugar. Nunca recarrega sozinho com a pessoa parada na tela.
- **Pedaço que sumiu (`vite:preloadError`):** durante uma troca de tela (ou até 3 s depois dela) recarrega no destino, no máximo 1 vez a cada 30 s (instante em `sessionStorage` `nevo.reloadedAt`). Sem rede, ou com o `sessionStorage` em memória do `storage-shim` (a trava não sobreviveria), não recarrega. Fora de troca de tela (pré-carregamento no hover, componente lazy aberto depois) não recarrega: confere o `version.json` e, se for o caso, avisa.
- **Regras puras:** `lib/app-update.ts`. Testes: `scripts/harness/app-update.test.mjs` (regras, `node --experimental-strip-types`) e `app-update-runtime.test.mjs` (o runtime com o vue-router de verdade e um navegador de mentira).
- **Prova com dois builds de verdade:** `scripts/harness/app-update-e2e.cjs` builda A, abre abas, builda B por cima (os pedaços de A somem), sobe o próprio `vite preview` na 4173 (porta que a API aceita no CORS) e confere aviso, troca de tela, pedaço sumido e laço. O relógio é o do Playwright (`clock.fastForward`), para o minuto entre conferências não pesar. Leva ~2 min (dois builds).

## Utilities CSS (em [`styles/reset.css`](./styles/reset.css))

Classes utilitárias premium que qualquer componente pode usar:

| Classe             | Efeito                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `.glass`           | Backdrop-filter blur 14px + superfície semi-transparente. Use em topbars/sidebars.                                            |
| `.glass-strong`    | Blur 20px, mais opaco. Para overlays (command palette, dock).                                                                 |
| `.gradient-border` | Borda cônica rotacionando 9s infinito. Pseudo-elemento, não afeta layout. Use em CTAs premium (plan card, palette container). |
| `.press`           | Scale 0.97 + brightness 0.95 no `:active`.                                                                                    |
| `.hover-lift`      | translateY(-2px) + shadow on hover.                                                                                           |

View Transitions API registrado via `::view-transition-*` no reset — ativo se o browser suportar e for usado via `document.startViewTransition`. Atualmente usamos `<Transition name="route">` em `AppShell.vue` (fade + translate + blur) como fallback universal.

**Diretiva `v-reveal`** (global, `plugins/reveal.ts`): entrada opacity+translateY quando o elemento entra no viewport. `v-reveal` simples, `v-reveal="indice"` pra stagger entre irmãos, `v-reveal="{ index, y }"`. O elemento nunca nasce invisível (só esconde depois do gsap carregar) e reduced-motion desliga tudo. Em uso no Dashboard e no Roadmap (spec `docs/specs/2026/q3/q3-2/overhaul-visual-premium.md`).

## Features registradas

| Feature         | View principal                                                                                 | Rota               | Observações                                                           |
| --------------- | ---------------------------------------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------- |
| Dashboard | [`features/dashboard/DashboardView.vue`](./features/dashboard/DashboardView.vue) | `/` e `/dashboard` | Três abas, só a aberta monta: **Hoje** (padrão; `today/TodayPanel.vue` com um pedido só, `GET /user/today`), *Jornada* e *Painel*. Ver a seção **Hoje**. |
| Board           | [`features/board/BoardView.vue`](./features/board/BoardView.vue)                               | `/board`           | Kanban                                                                |
| Canvas          | [`features/boards/BoardsListView.vue`](./features/boards/BoardsListView.vue)                   | `/boards`          | **Desabilitado (feature flag)** — `CANVAS_ENABLED` (`config/feature-flags.ts`); reativar com `VITE_CANVAS_ENABLED=true`. Ver [docs/CANVAS_DEACTIVATION.md](../docs/CANVAS_DEACTIVATION.md). Arquivos preservados, nada deletado |
| Público         | [`features/public/PublicBoardView.vue`](./features/public/PublicBoardView.vue)                 | `/public/board/:token` | Board read-only por token                                         |
| Público         | [`features/public/PublicRoadmapView.vue`](./features/public/PublicRoadmapView.vue)             | `/public/roadmap/:token` | Roadmap read-only por token                                   |
| Roadmap         | [`features/roadmap/RoadmapView.vue`](./features/roadmap/RoadmapView.vue)                       | `/roadmap`         | Visões **Mês** e **Ano** (nov/2026), 100% API real. Ver a seção **Roadmap** abaixo. Spec: [v2-celular-roadmap-notas.md](../docs/specs/2026/q4/q4-2/v2-celular-roadmap-notas.md) |
| Tarefas         | [`features/tasks/TasksView.vue`](./features/tasks/TasksView.vue)                               | `/tasks/:month`    | Por trimestre → mês. Abas **Board · Agenda · Backlog**. Tags, arquivos e documentos `.md` na tarefa (ver abaixo). Filtro por tag em `?tags=slug1,slug2`. **Repetição** é um campo da tarefa (estado local em `localStorage` por empresa, sem chamada de API): o board mostra UMA linha por regra (a corrente + as abertas), com contadores "+N no mês" e "N atrasadas" que levam à Agenda; o botão "Recorrentes" do header abre a gestão das regras — ver a seção abaixo |
| Tickets         | [`features/tickets/TicketsView.vue`](./features/tickets/TicketsView.vue)                       | `/tickets`         | Rota registrada na navegação                                           |
| **Variáveis** ★ | [`features/companies/CompanyVariablesView.vue`](./features/companies/CompanyVariablesView.vue) | `/variables`       | Refatorada em F3 — sub-components em `features/companies/components/` |
| **Notas** ★     | [`features/notes/NotesView.vue`](./features/notes/NotesView.vue)                               | `/notes`           | Redesenhada na P1 do épico de notas colaborativas. Autosave, pastas com CRUD e aninhamento, bubble/slash menu, modo imersivo. Sub-components em `features/notes/` |
| Calendário      | [`features/calendar/CalendarView.vue`](./features/calendar/CalendarView.vue)                   | `/calendar`        | Google Calendar integration                                           |
| Agendamentos    | [`features/booking/BookingView.vue`](./features/booking/BookingView.vue)                       | `/agendamentos`    | Página pública estilo Calendly (pessoal). Públicas sem shell: `/agendar/:slug`, `/agendar/:slug/:eventSlug`, `/reuniao/:token`. Ver a seção abaixo. Spec: [agendamento-publico.md](../docs/specs/2026/q4/agendamento-publico.md) |
| Time Tracking   | [`features/time/TimeTrackingView.vue`](./features/time/TimeTrackingView.vue)                   | `/time`            | Timer estilo Clockify. Widget global nos 3 shells + `useTimeTracking` (Vue Query + socket `time:*`). Período = **Hoje · Mês navegável · Tudo** (`useTimePeriod` + `PeriodPicker`, uma instância por aba); totais e ritmo vêm de `/time/summary`, não da lista paginada. **Aviso de ociosidade** (ver abaixo). Specs: [time-periodos-mes-e-lifetime.md](../docs/specs/2026/q3/q3-2/time-periodos-mes-e-lifetime.md) · [timer-ociosidade.md](../docs/specs/2026/q3/q3-2/timer-ociosidade.md) |
| **Drive** ★     | [`features/drive/DriveView.vue`](./features/drive/DriveView.vue)                               | `/drive`           | Arquivos em bucket PRIVADO (signed URL, nunca URL pública). Sidebar **multi-empresa** (modelo QR): Pessoal + TODAS as empresas do usuário, seleção em `?scope=personal\|<companyId>` sem mexer na empresa ativa do topo. Capas derivadas no navegador (`useFileCover`: pdf.js p/ 1ª página, frame de vídeo, snippet de texto, capa tipográfica por extensão em `file-palette.ts`), menu de ações reka-ui, painel de detalhes, ordenação, upload com fila, viewer compartilhado (`components/ui/FileViewer.vue`). **Link público** de download (`/f/:token`, rota sem shell): token revogável, URL assinada de 60s gerada no acesso e nunca persistida. Permissão padrão QR: pessoal = dono; empresa = membro vê/sobe, uploader gerencia o próprio, ADMIN tudo. Spec: docs/specs/2026/q3/q3-2/drive-p1-nativo.md |
| OCR Digital     | [`features/ocr/OcrDigitalView.vue`](./features/ocr/OcrDigitalView.vue)                         | `/ocr`             | Ferramenta de integração (seção Ferramentas): leitura inteligente sem configuração (template opcional por empresa), acervo de documentos lidos, webhook. Spec: docs/specs/ocr-digital.md |
| Biblioteca      | [`features/library/ResourceLibraryView.vue`](./features/library/ResourceLibraryView.vue) | `/recursos`        | Catálogo curado de bancos de vídeo, foto, trilha, ícone, 3D, edição e IA (seção Ferramentas). **Só leitura e sem escopo de empresa.** O dado vive em `features/library/marketing-resources.ts`, não no banco: é conteúdo que muda poucas vezes por ano e precisa de revisão antes de entrar, porque licença errada aqui vira problema jurídico depois. O campo que organiza a tela é a LICENÇA, não o preço — quem está editando às onze da noite precisa saber de uma olhada se pode usar em anúncio pago e se tem que creditar alguém. |
| Acessos Públicos | [`features/public-access/PublicAccessView.vue`](./features/public-access/PublicAccessView.vue) | `/public-access`   | Tokens de API das ferramentas (seção Ferramentas): listagem agregada de todas as empresas onde o usuário é ADMIN, escopo por ferramenta (QR/OCR/ambas), revogação só pelo criador. Gate `meta.anyCompanyAdmin`. Spec: docs/specs/acessos-publicos.md |
| Usuários        | [`features/companies/CompanyUsersView.vue`](./features/companies/CompanyUsersView.vue)         | `/company-users`   | ADMIN only. "Pessoas e acessos" (`CompanyMembersDialog`) gera o link de primeiro acesso por membro; o `CreateUserModal` cria sem senha, põe a pessoa na empresa ativa e já oferece o link (`components/AccessLinkBox.vue`). A pessoa cria a senha em `/redefinir-senha` (rota pública), a mesma do "Esqueci minha senha" do login |
| Configurações   | [`features/settings/SettingsView.vue`](./features/settings/SettingsView.vue)                   | `/settings`        | Seu perfil (foto, `#perfil`), tema, acento, densidade, shell variant, cronômetro, notificações, integrações, atalhos |
| Sequência (Nevo) | [`features/dashboard/components/StreakHero.vue`](./features/dashboard/components/StreakHero.vue) | `/#sequencia` (home) + chip nos 3 shells | Sequência diária, missões, níveis, marcos, ranking de pontos da equipe e vitrine 3D. Ver a seção **Nevo (sequência diária)**. Spec: [sequencia-diaria-nevo.md](../docs/specs/2026/q3/q3-3/sequencia-diaria-nevo.md) |

| **Marketing** | [`features/marketing/MarketingLayout.vue`](./features/marketing/MarketingLayout.vue) | `/marketing/*` | Ala de um GRUPO de empresas (cada empresa ligada é uma marca). Acesso pelo papel no grupo, não pela empresa ativa. Ver a seção **Ala Marketing** abaixo. Épico: [ala-marketing.md](../docs/specs/epicos/ala-marketing.md) |
| **Modos** | [`features/modes/ModeSelectView.vue`](./features/modes/ModeSelectView.vue) | `/modos` | Escolha de modo na entrada (Board, Marketing, Financeiro, Tudo), seletor e lançador no topo. Ver **Modos e menu**. Spec: [01-modos-e-escolha.md](../docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md) |
| **Financeiro** | [`features/finance/`](./features/finance/) | `/financeiro/*`, `/notas-fiscais` | Lançamentos (com o gasto da ala, livro único), recorrentes, orçamento, ano, notas fiscais da equipe e "Minhas notas fiscais". Ver **Financeiro e notas fiscais**. Spec: [02-financeiro-e-notas.md](../docs/specs/2026/q4/q4-3/central/02-financeiro-e-notas.md) |

★ = redesign completo entregue pelo design-system-evolution spec.

### Modos e menu (dez/2026)

Épico: [central-de-ferramentas.md](../docs/specs/epicos/central-de-ferramentas.md). Spec: [01-modos-e-escolha.md](../docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md).

1. **O modo é da ABA** (`sessionStorage` `ui.mode`, lido por `useAppMode`), não da conta: Marketing numa aba e Board na outra é uso pensado. A conta (`UserPreference`, `GET/PATCH /user/preferences`) guarda só o padrão ("Sempre entrar em"), o último modo e os fixados por modo, com cópia em `localStorage` (`ui.modePrefs`) para o primeiro desenho não esperar a rede.
2. **O modo só filtra o MENU.** Nenhuma rota é bloqueada por modo: link colado, aviso do sino e Ctrl K abrem qualquer tela que a pessoa já podia abrir.
3. **Rota dona acende o modo dela:** `/marketing/**` acende Marketing e `/financeiro/**` acende Financeiro (link do sino para um card da ala abre "no site de marketing"). `?modo=<id>` abre uma aba já num modo ("Abrir em nova aba" do seletor).
4. **A escolha (`/modos`) só aparece** com escolha de verdade (`hasRealChoice`: 2 modos ou mais além do Tudo) e sem "Sempre entrar em"; quem só tem Board e Tudo entra no último modo usado. Link profundo nunca passa por ela. Enquanto decide, mostra o esqueleto da moldura.
5. **Catálogo único** (`config/nav-catalog.ts`): menu de cada moldura, barra do celular, lançador, Ctrl K, Modo XP e breadcrumb leem dele, com `buildModeMenu(modo, acesso)` (função pura, testada em `scripts/harness/nav-catalog.test.mjs`). Ferramenta nova = uma linha no catálogo.
6. **Fixar no menu** é pelo lançador (grade no topo); fixados são por modo e aparecem na seção "Fixados".
7. **Modo Marketing no desktop:** o menu lateral vira o menu da ala e o `MarketingLayout` esconde a fita de abas e os atalhos do cabeçalho. No celular e no `MarketingOnlyShell` a fita continua.
8. Roteiro: `scripts/harness/modos-e2e.cjs`. Os roteiros antigos que abrem o app pela home precisam abrir a aba num modo (`?modo=all` ou `sessionStorage['ui.mode']`), senão caem na escolha.
9. Quem tem empresa tem Board e Tudo (`modesAvailable`); Marketing e Financeiro por acesso.
10. Primeira vez em cada modo: `ModeWelcome` no topo do conteúdo; "visto" em `modes.seen` (soma, nunca tira). Roteiro que mede a tela chama `scripts/harness/modes-seen.cjs` antes.
11. Atalhos Alt+1/2/3/0 (`features/modes/ModeHotkeys.ts`, só na moldura logada).
12. `activeCompany` que não é da pessoa é esquecido na origem (`features/auth/active-company.ts`).
13. **Topo do celular** (spec [13-celular.md](../docs/specs/2026/q4/q4-3/central/13-celular.md), C1): um botão de contexto só (`data-testid="mobile-context"`: placa do modo, nome da empresa e "Modo X") abre a folha "Onde você está" (`shared/MobileContextSheet.vue`, sobre o `BottomSheet`) com modos e empresas. Não pôr de volta o seletor de modo e o de empresa lado a lado no topo do celular. A marca só aparece a partir de 600 px.
14. **Barra de baixo do celular** (C2): fica por cima do conteúdo e o `main` reserva a altura dela (`.m-main--tabs`). Ao rolar ela sai só por `transform` (`.m-tabs--away`), sem mudar `--shell-bottom-inset`. Tocar na aba aberta volta ao topo.
15. Pré-carregamento e Desfazer das molduras usam `composables/ux` (`prefetchRoute`, `undoToast`); o `unpinWithUndo` mora em `features/modes/unpin-with-undo.ts`.
16. **Escolha e seletor (10/12, direção B + segmentado, escolhida pelo dono no protótipo):** em `/modos` cada modo é um cartão com até 3 linhas do que espera lá (`modeLines` em `mode-context.ts`, função pura testada no `nav-catalog.test.mjs`; só `modes-summary` e os `badges` do `/finance/me`, sem número inventado, zero vira frase). No celular (até 640 px) viram lista compacta com as linhas numa só. "Sempre entrar em" é `<input type="checkbox" role="switch">` (desenho em `styles/controls.css`). No topo, o `ModeSwitcher` `full` é um segmentado (`data-mode-seg`, `aria-pressed`, setas andam): trocar de modo é 1 clique; o menu de antes (nova aba, atalhos, "Escolher modo…") abre pelo chevron no fim, que é o `data-testid="mode-switcher"`. Só ícones abaixo de 1180 px (1280 px com os quatro modos); `fill` divide a coluna do Focus. A cor do modo é tinta suave (`ModePlate variant="tint"`). O "Nevo Marketing" do M9 saiu: o segmento aceso diz o modo.
17. **Ferramenta geral no menu do Marketing** (o Encurtador, 11/12): `modes` inclui `'marketing'` e `section` diz a seção da ala (Divulgação). Ela entra no fim da seção, depois dos itens da ala, e só para quem tem a ala. Antes disso, o Encurtador só aparecia no Tudo, e o time do Marketing achou que ele tinha sumido. Ao mudar o modo de uma ferramenta, pergunte quem vive em qual modo.

### Financeiro e notas fiscais (dez/2026)

Spec: [02-financeiro-e-notas.md](../docs/specs/2026/q4/q4-3/central/02-financeiro-e-notas.md) (leia "Como a API ficou" e "Como as telas ficaram").

1. **Papel do financeiro é por empresa e separado do papel da empresa** (`FinanceMember.role`: `MANAGER` aparece como "Responsável", `VIEWER` como "Leitura"). ADMIN da empresa NÃO vê o financeiro por ser ADMIN: nota fiscal mostra quanto cada pessoa ganha. Empresa sem Responsável aceita que um ADMIN defina o primeiro.
2. **Quem vê nota fiscal:** a própria pessoa e o Responsável da empresa para a qual ela enviou. A API responde 404 (não 403) para o resto. A Leitura vê no caixa o lançamento do pagamento da nota (valor e nome), mas não abre a nota.
3. **Pagar a nota cria o lançamento de saída** na mesma transação; desfazer o pagamento apaga esse lançamento. Lançamento de nota não vai para a lixeira.
4. **Arquivo do financeiro** (nota, comprovante) vai para o bucket privado do Drive por upload direto assinado (`upload-url`, PUT sem o JWT, `confirm`), nunca como `DriveFile` (que todo membro da empresa veria). Download só por URL assinada gerada na hora.
5. **Livro único** (spec [14](../docs/specs/2026/q4/q4-3/central/14-financeiro-um-lugar-so.md), Parte 2): o gasto da ala é `FinanceEntry` da empresa da marca (`marketing` na linha, `canEdit`/`canDelete` por linha). Não existe mais área "Marketing": `/financeiro/marketing` e `/marketing/financeiro` só redirecionam (`marketingAreaRedirect` em `finance-tabs.ts`) para Lançamentos com `?origem=marketing` (ou Orçamento). Ver o item 11.
6. **Avisos `FINANCE_*` atravessam empresas** no sino, como os `MARKETING_*` (API: `companyScope`; front: o `InboxBell` não troca a empresa ativa ao abrir).
7. Chave do Vue Query começa com `'finance'` (`['finance','me']` é o acesso, usado também pelo menu). Roteiros: `finance-api-e2e.cjs`, `finance-e2e.cjs`, `fiscal-notes-e2e.cjs` e `marketing-finance-e2e.cjs` (rota nova).
8. **Listas com filtro** usam `...FILTERED_LIST` mais o fio `fm-refresh` (trocar filtro não pisca). **Lixeira não pergunta:** some na hora e oferece Desfazer (`entries-trash.ts`); pagar segue com confirmação. Consulta nova de tela entra em `financeQuery` (`useFinanceQueries.ts`) e filtro da URL em `entries-filter.ts`, que a tela e o `finance-prefetch.ts` (`meta.prefetch` das rotas) dividem.
9. **Menu enxuto e abas** (spec [14-financeiro-um-lugar-so.md](../docs/specs/2026/q4/q4-3/central/14-financeiro-um-lugar-so.md), Parte 1): o menu do Financeiro tem 6 itens: Visão geral, Lançamentos, Orçamento, Horas por empresa, Notas fiscais e Configurações ("Gastos de marketing" é atalho só da busca, id `fin-marketing`, que a moldura de quem só tem a ala lê). **Recorrentes e Ano são abas**: Lançamentos tem `?aba=recorrentes` (`FinanceLedgerView` escolhe entre `FinanceEntriesView` e `FinanceRecurringView`) e Orçamento tem `?aba=ano` (`FinanceBudgetTabsView`: `FinanceBudgetView` e `FinanceYearView`). Cada aba é uma view com o próprio `FinancePage` e a faixa `FinanceTabs` no slot `tabs`; abas, padrão e redirecionamento em `finance-tabs.ts` (a primeira aba não leva `aba` na URL; trocar de aba só troca o `aba`). `/financeiro/recorrentes` e `/financeiro/ano` só redirecionam, mantendo os outros parâmetros (`?ano=`, `?empresas=`). No Ctrl K, "Recorrentes" e "Ano" seguem achando a aba: itens `searchOnly` no catálogo (`searchableTools`), fora do menu e do lançador. O `prefetchEntries` e o `prefetchBudget` olham o mesmo `?aba=`.
10. **Equipe "Todas as empresas"** (Configurações > Equipe, `?visao=todas`): o seletor "Uma empresa | Todas as empresas" aparece só para quem mexe na equipe de 2 empresas ou mais. A visão "Todas" (`SettingsTeamAll.vue`, regras puras em `team-overview.ts`) é a tabela pessoas x empresas lida de `GET /finance/team` (`useTeamOverview`, chave `['finance','team']`), com cabeçalho e primeira coluna presos; no celular vira lista por pessoa. A célula é o seletor de papel e grava com o mesmo `updateMember` da visão "Uma empresa", de forma otimista (volta e mostra a frase da API se recusar); o único Responsável da empresa fica travado ("Último Responsável da X") e sair do próprio papel pede a mesma confirmação. Só papéis: nenhum valor combinado aparece nessa visão.
11. **Livro único na tela** (Parte 2, T2.7 e T2.8):
    - Empresas das telas do livro (Visão geral, Lançamentos, Recorrentes, Orçamento, Ano) = papel no financeiro + marcas da ala (`ledgerCompanies` em `ledger-scope.ts`, do `/finance/me` `marketing[].brands`). Quem só tem a ala abre as mesmas telas (`FinancePage need="book"`, regra `readsBook` do catálogo), já no Marketing, sem Horas, Notas e Configurações.
    - Lançamentos: filtro Origem (`?origem=marketing|notas|manual`), filtros da ala em chips (`grupo`, `campanha`, `ativacao`, `semNota`), selo `.fm-origin` (campanha ou "Marketing", e "Meta"), ações pela permissão da LINHA, PDF e zip da ala no Marketing de um grupo. Somas sempre da API (nunca somar o Marketing de novo).
    - `EntryDialog`: seção Marketing (`EntryMarketingFields.vue`, opções de `useFinanceOptions` da ala): o Responsável liga e desliga; quem só tem a ala lança sempre de marketing; categorias da ala no de marketing (U14); Meta trava valor e data; notas da ala junto dos anexos (download por `/finance/entries/:id/invoices/:assetId/download`). `RecurringDialog` tem o mesmo interruptor (U2).
    - Orçamento: o da ala não fundiu (U3); o bloco Marketing (`BudgetMarketingBlock.vue`) é a `FinanceBudgetTab` da ala por marca e mês (`?mes=`). Visão geral: "Marketing no mês por marca" é recorte de `summary.marketing`.
    - Escrita no livro invalida também `['marketing', grupo, 'finance', ...]` (`isBookKey`). Campanha e ativação da ala têm "Abrir no Financeiro" (`marketingEntriesLink`).
12. **Confortos que vieram da aba antiga da ala** (acabamento da spec 14; regras puras em `entries-quick.ts`, testadas em `financeiro-lancamentos.test.mjs`; tela em `marketing-finance-e2e.cjs`):
    - **Lançamento rápido** (`EntryQuickLine.vue`, fora do celular): data, descrição, categoria, empresa (só com mais de uma), situação e valor; Enter grava com o `createEntry` do diálogo. Otimista: a linha `novo-*` (`data-pending`, não abre nem seleciona) entra na lista só se casa com o filtro (`matchesFilter`, `withEntry`); recusa da API tira a linha (`withoutProvisional`), mostra a frase dela embaixo da linha rápida e devolve o digitado. Destino por `quickTargetFor` (a regra U8 do diálogo): quem só tem a ala grava de marketing (grupo da marca); o Responsável grava da empresa, ou de marketing com a tela no Marketing; filtro de campanha ou ativação da mesma marca já liga o lançamento. Quem só lê não vê a linha.
    - **Nota na linha** (`useEntryInvoiceDrop`): arrastar o arquivo para a linha (realce `is-drop`, "Solte aqui") ou o botão "Anexar nota" (com o mouse ou o foco na linha; sempre no celular e sem mouse). Caminho por `invoiceRouteOf`: lançamento de marketing de grupo em que a pessoa é Editor da ala sobe pela fila da ala (`expenseInvoiceTarget`, bandeja "Envios", entra no "Notas (.zip)"); o resto vira anexo do lançamento (`uploadFinanceFile`, PDF, XML, JPG ou PNG até 10 MB conferidos antes). O "sem nota" sai na hora (`withInvoice`) e a busca de volta confirma. `swallowStrayDrop` fica ligado na tela. A fila da ala só desce (import sob demanda) para quem edita em algum grupo.
    - **Recorrentes pendentes:** a aba Recorrentes avisa o que ainda não lançou no mês. "Lançar pendentes do mês" chama `POST /finance/recurring/generate` (spec central/15, D8): lança o mês corrente das regras que a pessoa edita (Responsável na empresa, ou Editor da ala na marca), com a MESMA função do cron, sempre como a pagar ou a receber (PLANNED), idempotente pelo `@@unique([recurringId, date])`; devolve `{ month, created, existing, entryIds }`. `companyIds` recorta e `origin: 'marketing'` fica só nas regras do Marketing. A fachada da ala usa o mesmo `launch`. Lançamento de marketing (criar, editar, pagar, apagar, restaurar, lançar pendentes) grava no histórico da ala pelo `FinanceAlaFeedService` (`entityType: 'expense'`).
    - **Moldura de quem só tem a ala:** dentro do Financeiro, a faixa sob o topo do `MarketingOnlyShell` é o menu do modo (`marketingOnlyFinanceMenu` do catálogo: Visão geral, Lançamentos e Orçamento, as mesmas rotas). A regra de acesso do menu é `navFinanceAccessOf` (`useFinanceMe.ts`), a mesma do `useAppMode`.
13. **Planilhas** (spec [17-planilhas-com-evolucao.md](../docs/specs/2026/q4/q4-3/central/17-planilhas-com-evolucao.md)): todo "Excel" do financeiro é o botão dividido `components/XlsxExportButton.vue`. O clique direto baixa a primeira opção (o período da tela, como sempre), e a seta abre "Este período" e "Todos os meses". O nome acessível da seta NUNCA contém "Excel", porque os roteiros acham o botão por esse nome.
    - Telas e `data-testid`:
      - Lançamentos: `export-xlsx`, `export-xlsx-menu`, `export-xlsx-period`, `export-xlsx-history`;
      - Horas: `hours-export`, `hours-export-menu`, `hours-export-month`, `hours-export-history`;
      - Orçamento, aba Ano: `year-export`, `year-export-menu`, `year-export-year`, `year-export-all`;
      - Notas fiscais: `notes-export`, `notes-export-menu`, `notes-export-competence`, `notes-export-all`.
    - Rotas (o escopo é o mesmo da tela de cada uma):
      - `GET /finance/export-history.xlsx?companyIds&from&to` (meses `AAAA-MM`, teto de 60);
      - `GET /finance/hours/export.xlsx?from&to` (o `?month` continua);
      - `GET /finance/notes/export.xlsx?from&to` (só o Responsável).
    - Onde fica cada parte, na API: o gerador é `marketing/finance/export/xlsx.ts`; o kit de layout é `report-kit.ts`; as planilhas são montadas em `finance/finance-xlsx.ts`, `finance/fiscal-notes-export.ts` e `finance-hours/finance-hours-export.ts`.
    - Regras: os estilos 1 a 7 do gerador nunca mudam de índice (o pacote da ala usa), e estilo novo entra no fim. Aba de relatório tem faixa de título e fica sem grade. Aba de lista (Lançamentos, Notas) mantém o cabeçalho na linha 1, para filtro e tabela dinâmica (e os roteiros) lerem direto. Fonte Calibri (mede igual no Excel, no Google Planilhas e no LibreOffice).
    - Roteiro: `scripts/harness/exports-e2e.cjs`.

### Hoje, a casa do Board e do Tudo (dez/2026)

Spec: [05-hoje.md](../docs/specs/2026/q4/q4-3/central/05-hoje.md). `/` e `/dashboard` têm três abas e só a aberta monta: **Hoje** (padrão), *Jornada* e *Painel* (`components/PanelTab.vue`). A aba fica em `dashboard.tab`.

1. **Um pedido só:** `GET /user/today` (`service/today/today-service.ts`, API `workflow-api/src/today/`). Seções em ordem de urgência: Agora, Atrasadas, Vence hoje, Conversa, Para aprovar, Financeiro, Agenda de hoje, Em andamento, Sua fila. Quando o dia está limpo, "Tudo em dia" com o resumo de amanhã.
2. **Fonte nova** entra em `today.service.ts` com a regra de acesso da tela dona e o nome em `errors` quando falha (vira a faixa "Não deu para carregar X"). Fonte que não se aplica à pessoa volta `null` sem erro. "Tudo em dia" só com o estado `clean`: nada pendente e nenhuma fonte falhando.
3. **Linhas:** tarefa é `TodayTaskRow` (classes `row-wrap`, `row`, `row-meta`, `row-actions`, que os roteiros procuram); o resto é `TodayItemRow` (`ti-*`). Estilo em `today/today.css`, preso a `.today-list`. O modelo é puro em `today-model.ts` (prova: `scripts/harness/hoje-model.test.mjs`).
4. **Ações otimistas** no `['today']` pelo `useTodayActions`, voltando ao estado anterior se a API recusar; as reversíveis mostram "Desfazer" por 6 s (Adiar também). Atualiza a cada 60 s com a aba visível e quando a pessoa age.
5. A consulta sai de `todayQuery()` (mesma chave no `useToday` e no `export const prefetch` do DashboardView). Em uma coluna, nada embaixo do `TodayPanel` aparece antes do `ready` (CLS). Reunião do agendamento abre em `/agendamentos?reuniao=<id>` (`bookingMeetingLink`).

### Horas por empresa (dez/2026)

Spec: [11-horas-por-empresa.md](../docs/specs/2026/q4/q4-3/central/11-horas-por-empresa.md). Tela `/financeiro/horas`; API `workflow-api/src/finance-hours/`.

1. Horas de uma empresa só para quem tem papel no financeiro DELA; as próprias horas sempre (marcadas "Só as suas horas"). Empresa sem papel entra somada em "Outras empresas", sem o nome.
2. Mês de São Paulo: entrada que atravessa a virada é dividida entre os meses (o Meu tempo conta a entrada inteira no dia em que começou). Cronômetro aberto conta até agora, no máximo 12 h.
3. **Custo estimado é só do Responsável:** o valor combinado de quem tem "envia nota" é dividido pelas horas de cada pessoa por maior resto e fecha ao centavo. A Leitura recebe `cost: null`, nem total por empresa (com 1 a 3 pessoas por empresa, o total revelaria salário).
4. "Lançar no financeiro" cria uma saída a pagar por empresa e mês (marca `HORAS-AAAA-MM`, sob trava); lançar de novo atualiza sem duplicar, e Desfazer devolve o estado anterior. Chave do Vue Query: `['finance','hours',mês]`. Roteiro: `horas-e2e.cjs`.

### Notas inteligentes e Pix (dez/2026)

Spec: [04-notas-inteligentes-e-pix.md](../docs/specs/2026/q4/q4-3/central/04-notas-inteligentes-e-pix.md). Componentes em `features/finance/components/pix/`, serviço em `service/finance/finance-pix.ts`.

1. **Leitura da nota é determinística** (XML da NFS-e nacional, ABRASF, NF-e 55 e Prefeitura de São Paulo; PDF pelo `PdfTextService` do OCR). `useNoteAutofill` preenche só campo vazio ou que ele mesmo preencheu, com `ReadSourceTag` mostrando de onde veio. O formulário nunca manda CNPJ nem chave: o servidor lê o arquivo de novo ao enviar.
2. **Conferências:** mesma chave de acesso, mesmo número e prestador, ou nota cancelada bloqueiam (409); o resto é aviso. "Valor diferente do combinado" só para o Responsável.
3. **"Envia nota" só vale depois do aceite da pessoa** (`InvoiceRequests`, rota `my-invoice-requests`): sem aceite, sem lembrete, sem atraso e sem "Esperado de você".
4. **Dados de recebimento cifrados.** Em claro só no formulário da própria pessoa (`?reveal=1`) e, para o Responsável, na nota Conferida de empresa em que a pessoa já teve nota conferida; cada leitura vai para o histórico e avisa a pessoa no sino. Se o `CryptoService` recusar, a rota responde 503.
5. **Pix estático (BR Code) no servidor** (`GET /finance/notes/:id/pix`); `PixPayBlock` usa o `QrPreview` dos QR Codes, carregado sob demanda. A própria nota do Responsável precisa de outro Responsável para conferir e pagar; sendo o único, os ADMINs são avisados.

### Telas do dia (dez/2026)

Spec: [08-telas-do-dia.md](../docs/specs/2026/q4/q4-3/central/08-telas-do-dia.md). Regras que nasceram da auditoria de uso:

1. **Relatório do trimestre tem lista própria no servidor** (`workflow-api/src/quarter/report-sanitize.ts`, `REPORT_SANITIZE_OPTIONS`): títulos, tabela, imagem `http(s)`, alinhamento, cor, destaque, sub/sobrescrito e bloco de código. Extensão nova no `components/reports/TiptapEditor.vue` entra lá também, senão a formatação some ao salvar. O Jest da API não carrega o `sanitize-html` (os specs o simulam): a prova é o `scripts/harness/report-sanitize.test.mjs`, que roda o pacote de verdade contra o build. A tela grava só no Salvar ou Ctrl+S, diz "Alterações não salvas" e pergunta antes de sair (sair sem salvar perde dado: aqui a confirmação vale mesmo com a regra X3).
2. **Agenda do mês mostra os prazos** (`RecurringAgenda`, prop `deadlines`, evento `open-task`): toda tarefa de verdade com prazo no mês entra no dia do prazo, pela MESMA leitura do card (dia UTC do ISO), e abre o painel. No celular (640 px) a grade vira lista por dia.
3. **Painel da tarefa no celular (até 760 px):** título, status, propriedades, descrição, subtarefas, specs, arquivos, comentários e histórico, nessa ordem, por `display: contents` + `order` (classes `block--*`). Bloco novo no painel ganha a classe e a ordem dele no `@media`, senão cai no começo.
4. **Capa no `/board`:** o `/dashboard/workspace` manda `coverUrl` (primeira imagem anexada, no mesmo `findMany`) e o `TaskCard` aceita `coverUrl` pronto. A busca do `/board` acha pela chave (`PJ-XXXXXX`).
5. **Nota: o 409 nunca apaga o que se digitou.** Fixar e compartilhar mudam o `updatedAt`; o fixar já devolve a base nova. Se só o metadado mudou (o texto do servidor é o último que vimos), a gravação é refeita sozinha; se outra pessoa escreveu, o texto daqui fica, o estado vai para erro e a faixa pergunta "Manter a minha" ou "Usar a do servidor". Trocar de nota pela rota (inclusive "Nova nota") grava antes e começa limpo. "Fixar" é só do dono.
6. **Drive: o destino do upload é o de quando a pessoa soltou**, gravado no item da fila (`target` do `UploadDropzone`), não o da tela quando o arquivo começa a subir. Erro ao listar é erro com "Tentar de novo", nunca "pasta vazia". Abaixo de 900 px o corpo é coluna com `align-items: stretch` (com `flex-start` a área principal crescia até a faixa de Recentes).
7. **Banco de horas:** todo `invalidateAll` do time tracking derruba também `['time','statement']` (o saldo acumulado do card). A linha de hoje do Fechamento usa `chargedSec`, como o total, o CSV e o extrato. "Hoje" e "mês corrente" dependem do `useToday()` (virada do dia com a aba aberta).
8. **Alvo de 44 px no toque sem mudar o desenho:** `@media (pointer: coarse)` com `::after`. O `inset` conta a partir da CAIXA DE PADDING: botão de 34 px com borda de 1 px precisa de `-6px`, não `-5px` (com `-5px` fecha 42). Onde a conta não é simples, `min-width`/`min-height: 44px` só no toque.
9. **Resumo do Roadmap Ano** sai das entregas do ano à vista (as mesmas das colunas), não dos `totals` do `/company/:id/roadmap`, que são da história inteira.
10. **Roadmap "Próximos 14 dias" cruza o ano:** `useRoadmap` busca também o ano seguinte quando hoje + 13 cai em janeiro (`roadmap-lookahead.ts`); a visão Mês lê `agendaMonths`, a visão Ano e o resumo continuam em `months`, e `monthByKey` procura nos dois. Remover foco é Desfazer adiado (`undoToast` com `commit`); remover a foto do mês pede confirmação, porque apaga o arquivo.
11. **Meu tempo busca só o que a aba mostra:** `useTimeEntries(filtros, enabled)` e `useTimeSummary(filtros, staleTime, enabled)`; no `/time`, o `enabled` é a aba Pessoal. A reconexão do socket é do `startRealtimeQuerySync`; composable de tela não refaz no `reconnect`. O `prefetch` do `TimeTrackingView` monta a chave por `periodRange` + `readStoredKind`, as mesmas do `useTimePeriod`.
12. **Nota tem rascunho local** (`features/notes/note-draft.ts`, chave `notes.draft.<id>`) enquanto título ou texto difere do último confirmado pelo servidor; gravado 400 ms depois da última mudança e na hora em `pagehide`, aba escondida, troca de nota e saída. Ao abrir, `draftDecision`: igual ao servidor, apaga; servidor ainda com o texto de base, recupera, grava e avisa ("Descartar"); texto mudado em outro lugar, abre a faixa de conflito. Prova: `scripts/harness/dia-pendencias.test.mjs`.
13. **Drive:** nunca guarde URL assinada por id sem validade. Use `previewUrlFor` e `renewPreviewUrl` (`features/drive/composables/usePreviewUrl.ts`): URL fixa por 50 min, uma renovação no `@error` e o ícone do tipo se falhar de novo. Revogar link é Desfazer adiado (`share-revoke.ts`, DELETE com `keepalive`); o prazo sai de `shareExpiry` (`link-time.ts`); o download público usa `signedDownloadUrl` com `publicDownloadName` (sempre com o nome original).

Prova: `scripts/harness/telas-do-dia-e2e.cjs` (`ONLY=relatorio,agenda,painel,board,tempo,notas,drive,roadmap,texto`).

### Ala Marketing (nov/2026)

Specs: [00-fundacao.md](../docs/specs/2026/q4/q4-2/ala-marketing/00-fundacao.md) (leia as "Regras para quem implementa uma fase"), [m1](../docs/specs/2026/q4/q4-2/ala-marketing/m1-aprovacao-calendario.md), [m2](../docs/specs/2026/q4/q4-2/ala-marketing/m2-rastreio-estrategia.md), [m3](../docs/specs/2026/q4/q4-2/ala-marketing/m3-dinheiro-eventos.md).

```
features/marketing/
  MarketingLayout.vue        moldura: grupo, filtro de marca (?marca=), abas e atalhos do cabeçalho; tempo real
  marketing-nav.ts           FONTE ÚNICA das seções (abas, cabeçalho, breadcrumb, Ctrl+K); `placement: 'header'` tira da fita
                             (Meus avisos, Lixeira, Configurações; a fita de 13 abas cabe em 1440 px); financeiro some sem permissions.seeFinance
  routes.ts                  rotas filhas (não renomeie: avisos do sino apontam para elas)
  marketing-labels.ts        tipo, rede e status do card, cor da marca, dinheiro em centavos
  marketing-calendar.ts      contrato das fontes do calendário (card, campanha, ativação)
  marketing.css              utilitários mk- (botão, campo, chip com data-tone, painel, tabela densa)
  composables/useMarketing.ts  grupo ativo, papel, can(), marcas, permissões, membros, socket
  approvals/ calendar/ links/ home/            M1 (aprovação com versões e pinos, calendário, cofre, painel)
  utm/ print/ ideas/ campaigns/                M2 (UTM sobre o encurtador, QR, gráfica, ideias, campanhas)
  finance/ activations/ partners/ quotes/ events/  M3 (financeiro, ativações, parceiros, orçamentos)
  settings/                  Configurações (Dono e Admin) e "Criar grupo"
service/marketing/           um cliente por área; mkt(groupId, '/rota') monta /marketing/g/<g>/...
core/components/shells/MarketingOnlyShell.vue  moldura de quem só tem a ala (sem empresa)
```

Regras que não são óbvias:

1. **O papel é do grupo** (`OWNER` Dono > `ADMIN` > `EDITOR` > `VIEWER`), lido de `GET /marketing/me`; a ala NÃO usa `x-company-id`. Conta sem empresa e com grupo (freelancer, diretoria) cai na `MarketingOnlyShell`, e o `AppShell` manda qualquer rota fora de `/marketing` e `/settings` para `/marketing` (só depois de a rota resolver: `route.matched`, senão engole o link do aviso).
2. **Chave do Vue Query sempre `['marketing', groupId, '<área>', ...]`.** O socket `marketing:changed` invalida o grupo inteiro; chave fora disso não atualiza em tempo real nem na troca de grupo. `['marketing', 'me']` é a exceção.
3. **Todo arquivo da ala sobe pela fila global** `useUploadQueue().enqueue(groupId, entries, target)` (`features/marketing/uploads/`, destinos prontos em `upload-targets.ts`), que mostra a bandeja "Envios" em qualquer tela da ala. O sha256 é calculado num worker; acima de 6 MB o envio vai em partes (TUS do Supabase, com o token assinado, retomável), e até 6 MB num PUT só. Fechar o diálogo não cancela o envio. O teto por arquivo é o `MARKETING_MAX_FILE_BYTES`, o do plano. Arte CMYK ganha prévia RGB à parte (`previewUrl`); o original nunca muda. O Acervo (`features/marketing/library/library-upload.ts`) põe o lote inteiro na mesma fila (o painel da tela só LÊ os itens `kind: 'library'`) e cria o item no `onUploaded`, que passa pelo `withRetry`: falhou, o arquivo fica com erro e o "Tentar de novo" refaz só esse passo. Repetido é pergunta da fila (`{ prompt }`, desenhada na bandeja, sem segurar vaga); ao sair da ala o pendente vira "Pular". Cada execução tem id e todo `await` corre contra o `signal` do cancelar (cancelar e tentar de novo não duplicam). Entrada de arquivo é uma só: `uploads/file-sources.ts` (arrastar, colar com "Colado <data hora>.png", seletor); com diálogo modal aberto, colar só cai na área dentro dele. Sair da conta pergunta se `hasPending()` (`composables/useLogout.ts`) e o `resetSessionState` limpa fila, miniaturas, rascunhos e teto pelo `service/session-hooks.ts`. Zip do Acervo: `POST library/zip/ticket` e download nativo num iframe escondido (`GET library/zip/:token`, uso único, 60 s). "Escolher do acervo" e "Mandar para o acervo" copiam o objeto no storage, com o mesmo sha256, e só entre a marca do arquivo (ou do card) e a Geral do grupo: um lado nunca quebra o outro.
4. **Dinheiro só para quem vê o financeiro**: a API devolve `null` (custo de ativação, gasto de campanha, valor de orçamento); a tela trata `null` como "sem valor", não como zero.
5. **Calendário:** fontes em `calendar/calendar-sources.ts`; item com `end` vira faixa (fim inclusivo), `draggable: false` não arrasta, dias em Brasília.
6. **Avisos do sino** (`notify.link` na API) hoje saem de card (`/marketing/cards/<id>`, inclusive os da Gráfica e o aviso diário de prazo) e de campanha (`/marketing/campanhas?campanha=<id>`). Ativação e parceiro abrem o painel por `?ativacao=<id>` e `?parceiro=<id>`, mas não mandam aviso. Todo link de aviso da ala leva `?grupo=<groupId>` (a API acrescenta em `MarketingLogService.notify`); o `MarketingLayout` seleciona o grupo e tira o parâmetro. Clicar num aviso `MARKETING_*` no sino NÃO troca a empresa ativa (a marca do aviso pode ser uma empresa da qual a pessoa não é membro).
7. **Tarefa do Nevo ligada ao card** (`features/marketing/tasks/`, API `src/marketing/tasks/`): o status do card anda a tarefa pelo mapa de `marketing-task-sync.ts` (Em produção e Ajustes vão para Em andamento, Aguardando para Em teste, Aprovado em diante para Concluído, e Revisados nunca). Quem move é o servidor, pelo `applyStatusFromMarketing`; o id do log começa com `mkt_` e o histórico mostra "pela ala Marketing". Essa conclusão não conta na Sequência.

8. **Board da Aprovação cabe na tela** (`approvals/components/MarketingBoard.vue`): as colunas dividem a largura (232px a 320px) e só rolam de lado quando nem assim cabe. Coluna vazia e a final da trilha (Publicado, Impresso e entregue) viram faixa de 44px; abrir ou recolher coluna COM cards fica em `safeStorage` por pessoa e por trilha (`marketing.board.columns.<userId>`, regras em `approvals/board-columns.ts`), vazia aberta é só por agora. Durante o arraste nada muda de largura (toda faixa é alvo) e a fita rola sozinha a 80px da borda visível. "Mover para" no card (`MarketingMoveMenu.vue`, reka-ui) e a folha do celular usam o MESMO espelho `moveTargets` de `approvals-meta.ts`, cópia de `checkMove` mais as travas do `POST /move` (trilha da gráfica só pela tela Gráfica, Aguardando exige versão); a decisão segue o servidor regra por regra, e mudar a regra lá pede mudar aqui. O resumo não diz se a V1 tem arte ou legenda: nesse caso vale a recusa do servidor. A altura da fita é medida no JS (vai até o pé da tela): com "reduzir movimento" o `reset.css` dá transição a tudo, por isso a fita tem `transition-property: none`.

9. **Nada de `<select>` nativo na ala: sempre `AppSelect`** (`density="compact"`), com os itens de `select-items.ts` (`selectItems`, `labelItems`, `asText`; "Nenhum" é o valor `''`). O `label` vira o `aria-label` do gatilho; o rótulo visível fica num `<span class="mk-label">` (não `<label for>`, o gatilho é um botão). Campo que SALVA SOZINHO ao escolher usa `useSavedSelect(() => valorGravado)`: mostra a escolha na hora, acompanha o tempo real e o `revert()` volta ao valor gravado quando a API recusa (no card, o `patch` leva o `onFail`). Nunca grave ao montar nem ao reabrir. Select de AÇÃO (Mudar status, Mencionar) fica sempre no texto da ação e executa a escolha. Atalho de teclado da tela ignora `[role="combobox"]` e `[role="listbox"]`, e o Enter da linha rápida do Financeiro não lança em cima de um select. Únicos nativos com motivo: o `<datalist>` de "Forma de pagamento" (texto livre com sugestões) e os checkboxes de formulário (com o desenho de `styles/controls.css`). Datas e horas usam `DateField` e afins. Roteiros pelo helper `scripts/harness/app-select.cjs`; prova em `marketing-selects-e2e.cjs`.

10. **Publicação nas redes (R2, A)** (`features/marketing/social/`, API `src/marketing/social/`): conta de rede é por MARCA e só Dono e Admin conectam (OAuth no servidor, `state` HMAC de 10 min e uso único; callback público `GET /marketing/social/callback/:rede` NÃO grava conta: guarda o que a rede trouxe numa reserva de 10 min e uso único, em memória e presa à pessoa e ao grupo do `state`, e volta para `/marketing/configuracoes?aba=redes&escolher=<chave>`; a aba Redes abre o `SocialConnectPicker`, a pessoa logada escolhe a marca e marca as contas, e só então `POST .../social/pending/:chave/confirm` grava. Quem não é o dono da reserva recebe 404; conta já ligada a outra marca vem travada. Erro volta como `erro=` com o `motivo` limpo por `cleanMotivo`). Token NUNCA sai: o DTO da conta não tem o campo (só `autoRenew`), cifrado pelo `CryptoService`, frases de erro passam pelo `redact`. Sem `META_APP_ID`/`YOUTUBE_CLIENT_ID`/`LINKEDIN_CLIENT_ID`/`TIKTOK_CLIENT_KEY` a rede é inerte (passo a passo com a URL de callback) e o post sai À mão. `publishAt` do card é a fonte: o card chama `MARKETING_PUBLISH_HOOKS` (sair de Agendado cancela e avisa; mudar a data reagenda; TODO caminho que muda `publishAt` chama `onPublishAtChanged`, e card Agendado não aceita data no passado: `scheduledPublishAtProblem` de `core/marketing-status.ts`). As GUARDAS do mesmo contrato rodam ANTES de gravar e lançam 409: `assertNotPublishing` (com publicação saindo, o card não sai de Agendado, não vai para a lixeira e não ganha versão nova) e `hasLivePublication` (Agendado sem publicação viva é recusado: agendar é pelo diálogo; soltar em Agendado no board abre o card com `?agendar=1`) e a lixeira da parte C chama `MARKETING_CARD_TRASH` (`onCardTrashed`, `restoreForCard`, `onCardPurged`); fora do card, use `SocialPublicationsService.cancelForCard(cardId, motivo)`. O agendador pega por UPDATE CONDICIONAL (`status` + `lockedAt`) e toda gravação confere a mesma trava: nunca rode publicação fora dele. Teto de 3 envios por processo, e cada vaga solta é preenchida na hora (uma rodada longa não segura a fila). Logo antes do passo que não volta, o provedor chama `job.beforeFinal()` (o card ainda pode sair?). Nunca publica duas vezes: o Instagram grava o container (`externalId` com o prefixo `ctr:`) antes do `media_publish` e a nova tentativa consulta o `status_code`; Facebook, LinkedIn e o fim do YouTube viram FAILED "confira na rede" no erro ambíguo (`finalPost`), sem repetir. Token só vai para host conferido (`hostAllowed`). Uma `MarketingPublication` por card e rede (`@@unique`): rede já PUBLICADA não se agenda de novo no mesmo card. Foto sai como JPEG sRGB derivado (`marketing/<g>/publish/<id>/<n>.jpg`, apagado depois); vídeo é lido só no cabeçalho (mp4box.js por Range). Painel no card pelo slot `after-details` do `MarketingCardFields`; números e anúncios na aba Resultados da campanha (`CampaignSocialResults`). Chave do Vue Query `['marketing', g, 'social', ...]`. Harness: `fake-social.mjs` (54351) e as envs `*_API_URL`/`*_AUTH_URL` (README da API).

11. **Avisos fora do sino e cadência (R2, C)** ("Meus avisos" em `/marketing/avisos`, `views/MarketingNotifyView.vue`; API `src/marketing/notify/`, `core/marketing-notify.ts` e `core/marketing-notify-delivery.service.ts`): todo aviso da ala continua saindo SÓ por `MarketingLogService.notify`, que grava o sino e chama `MarketingNotifyDeliveryService.dispatch` (push e e-mail imediato fora da transação; falha não derruba a ação). Preferência é por pessoa e grupo (`GET/PUT marketing/g/<g>/notify/prefs`, qualquer cargo); sem linha vale push ligado e e-mail no resumo diário (`DEFAULT_NOTIFY_PREF`). Tipo novo de aviso entra em `NOTIFY_KINDS` (rótulo e área), senão não aparece para silenciar (o `notify.spec.ts` varre o código e cobra), e ganha rótulo do sino em `utils/event-labels.ts`. Silenciar corta push e e-mail; o sino sempre recebe. Resumo diário: cron `marketing-notify-digest` às 8h05 de Brasília, pega a vez por UPDATE CONDICIONAL em `lastDigestAt` (duas instâncias não mandam dois) e junta os não lidos `MARKETING_*` cujo link tem `grupo=<g>`, só os que a pessoa AINDA vê (papel e marcas atuais, marca ligada na ala, card e campanha fora da lixeira; aviso de Admin só para quem ainda é Admin; `MEMBER_ADDED` é do grupo inteiro). Envio que falha ou erro no meio DEVOLVE a reserva (`lastDigestAt` volta ao começo da janela, só se ainda é a desta rodada) e uma pessoa com erro não para as outras; acima de 1.000 avisos a frase diz "mais de". `PUT notify/prefs` grava só o campo que veio; silenciar vai em delta (`mute`/`unmute`, só o tipo clicado, numa instrução no banco), e `muted` (a lista inteira) segue aceito. Sem VAPID o push é inerte e sem SendGrid o e-mail também (a tela diz). Push da ala leva `kind: 'marketing'`, `renotify` e `data.url`: o `public/idle-sw.js` só aceita caminho do próprio Nevo (uma barra, nunca `//`), e com o Nevo aberto manda `nevo-open-url` para a aba, que troca de tela pelo roteador (`composables/usePushNavigation.ts`, sem recarregar; aba de versão velha que não responde é navegada); sem aba, abre uma. Sair da conta desassina o push deste navegador antes de limpar a sessão (`unsubscribePushOnLogout`). Cadência (`src/marketing/cadence/`, aba Cadência das Configurações, só Admin grava): meta por marca e rede na semana ISO de Brasília, conta card Agendado ou Publicado com data na semana; o cron `marketing-cadence-alert` (9h) avisa de quarta a domingo UMA vez por meta e semana (`lastAlertWeek` por UPDATE condicional), para Editor em diante da marca. A meta é única por marca e rede: o upsert leva o `groupId` de agora (marca que mudou de grupo) e toda leitura filtra pelo grupo. Na tela, o número salva depois de uma pausa e "Tirar a meta" pede confirmação. A faixa "Cadência da semana" do painel vem dentro do `GET home` (sem pedido a mais); promessa que corre junto com as listas do painel tem `.catch` NA CRIAÇÃO (rejeição sem dono derruba o processo da API).

12. **Lixeira (R2, C)** (`/marketing/lixeira`, `views/MarketingTrashView.vue`; API `src/marketing/trash/` e `core/marketing-trash.ts`): apagar card, campanha, ideia, link, UTM, ativação, parceiro, despesa, recorrente, orçamento, pasta e item do Acervo só carimba `deletedAt`/`deletedById` (`trashStamp`); os vínculos ficam como estão e quem LÊ esconde. Regra: TODA leitura desses 12 modelos (`find*`, `count`, `aggregate`, `groupBy` e SQL cru) filtra `deletedAt` DENTRO do `where`, e relação para um que pode estar na lixeira passa por `alive()`. O `trash-reads.spec.ts` lê o `src/` pela árvore do TypeScript e falha em: `where` sem `deletedAt` (no select ou num comentário não vale), relação de lista ou `_count` sem `where` com `deletedAt`, relação de um só com `select` sem o `deletedAt` (e sem filtro no `where` de fora), delegate em apelido ou por colchete, e SQL cru (template, `Prisma.sql`, `$queryRawUnsafe`, string concatenada) que cita uma das 12 tabelas sem `"deletedAt"`. Exceção só com motivo na lista dele (as leituras que olham a lixeira de propósito e pedem o `deletedAt` no select); as brechas que a auditoria achou ficam no próprio spec como teste. Na lixeira vale o efeito de apagar: UTM para de redirecionar e some do Encurtador e do QR, card cancela a publicação pendente (`MARKETING_CARD_TRASH`) e devolve a ideia para Aberta (religa ao restaurar), arquivo de dono na lixeira dá 404, despesa sai das somas, recorrente lançada na lixeira conta como lançada, orçamento escolhido na lixeira não trava os outros. Pasta leva subpastas e itens com o MESMO `deletedAt` (Editor com item de outra pessoa dentro recebe 403 e a tela oferece mover o conteúdo para cima); restaurar devolve o lote e renomeia se o nome já existe. Editor vê e restaura o que ELE apagou, Admin tudo, "Apagar de vez" só Admin, Leitor não vê, financeiro só para quem vê dinheiro. O cron `marketing-trash-purge` (3h) apaga de vez o que passou de 30 dias, com storage e miniatura. "Apagar de vez" (Admin e expurgo, `purgeOne`) roda o banco numa transação que começa com `SELECT ... FOR UPDATE` da linha (só se ainda na lixeira) e apaga o storage DEPOIS do commit: o "Restaurar" que chega junto espera e recusa com a frase ("foi apagado de vez agora há pouco"), e o que chega antes faz o apagar não pegar nada (409, nada some). Pedaço do lote de uma pasta (arquivo ou subpasta com o mesmo `deletedAt` da de cima) não volta nem sai sozinho; subpasta que foi para a lixeira por conta própria não vai na cascata da de cima (solta para a raiz). Restaurar em lote segue nos outros quando um falha e devolve `failed`. O expurgo conta só o que a trava pegou e grava um registro por grupo e dia (soma, sob advisory lock). No front, todo apagar devolve `trashed` e passa por `useTrashUndo().announce(...)` (toast com Desfazer; `undoNote` quando o Desfazer não devolve tudo); voltou ou saiu de vez, `refreshAfterTrash` invalida a ala e, para UTM, `['qr']` e `['short-links']`. A confirmação diz "Mandar para a lixeira" (`TRASH_CONFIRM_LABEL`). Visualizador que abre `/marketing/lixeira` vê "sem acesso". Modelo novo com lixeira entra em `TRASH_TYPES`, no `lockInTrash`, no `purgeOne` e no spec.

13. **Booleano de query e de body, e Feed (R2, C):** com `enableImplicitConversion`, `?x=false` e o body `{"x":"false"}` viram `true`. Todo campo booleano de classe de `@Query()`, e todo booleano com `@IsBoolean()` de DTO da ala (body também), leva `@ToBoolean()` antes do `@IsBoolean()` (`src/common/to-boolean.ts`), parâmetro solto usa `queryFlag()`, e o `to-boolean.spec.ts` confere o `src/` inteiro. Lista grande da ala pagina no servidor: UTM por `GET utm/page` (cursor), ativações por `listPage`, Lançamentos mostra "2.000 de N". Feed do Instagram (Calendário, modo Feed, tecla F, `GET calendar/feed?companyId=`): grade de 3 colunas por marca com a capa da versão aprovada; trocar horário é UMA chamada, `POST calendar/feed/swap { a, b }`, cada lado com o `publishAt` que a grade mostrava: o servidor troca numa transação com o horário esperado no `where` (ordem fixa por id) e, se um já mudou, responde 409 com a frase, nada muda e o front recarrega a grade. Otimista na tela, volta se a API recusar. O reagendamento da publicação vem pelo `MARKETING_PUBLISH_HOOKS`, que o arrastar do calendário (`PATCH calendar/cards/:id`) também chama. A dica de arrastar não aparece no celular (lá é a do botão de trocar). Card Agendado não vai para o passado por nenhum caminho (`PATCH /cards`, arrastar e troca do feed: 400 com a frase de `scheduledPublishAtProblem`). Limite conhecido: o `PATCH /cards/:id` é "o último ganha" (sem horário esperado no `where`); duas pessoas mudando o mesmo campo juntas, fica a última gravação.

14. **Dados do app (R2, B = M4)** (`/marketing/dados`, `views/MarketingAppDataView.vue` e `features/marketing/app-data/`; API `src/marketing/app-data/`; contrato em `docs/specs/2026/q4/q4-2/ala-marketing/m4-contrato-dados-do-app.md`, espelho em `petjourney-api/docs/integracoes/nevo-agregados-v1.md`).
    - **Entrada:** a PetJourney manda só agregados por `POST /public/marketing/app-metrics` com `Bearer wfapp_...`. O token é por MARCA; o Dono cria e revoga em Configurações, aba "Conexão com o app", e o Admin só vê. O token aparece uma vez; o banco guarda o sha256 e a tela mostra o prefixo e o último uso.
    - **Pipe fechado:** a rota usa o próprio pipe (`forbidNonWhitelisted`, sem conversão implícita) e o parâmetro é `unknown`, para o pipe global não apagar a chave a mais antes. O `payloadProblems` recusa célula de 1 a 4 com número, família fora da métrica e qualquer coisa que pareça id, e-mail, IP, token, CPF ou telefone. Nada entra pela metade.
    - **Dia e semana (revisão de 07/11):** o corpo tem `days` e `weeks`. UTM e parceiro só vêm na semana FECHADA (`cadastros_semana`, `week` = a segunda-feira, o domingo antes de hoje), e o total dela soma só os dias que saíram exatos. Estoque (`assinaturas_ativas`, `pets`) vem só com o total, arredondado para CIMA de 5 em 5 e nunca nulo; sem canceladas, sem plano e tipo; os pets novos vêm por espécie.
    - **Reenvio substitui:** para cada métrica que veio num dia (ou numa semana), as dimensões dela são apagadas e regravadas na mesma transação (chave marca, data, métrica e dimensão; a semana fica na mesma tabela, com `date` = a segunda-feira). Nunca duplica, e métrica que não veio fica.
    - **Leitura:** toda soma de célula é `CellSum` (intervalo): `null` vale de 1 a 4, e a tela escreve "32 a 38" ou "menos de 5" (`app-data-format.ts`), nunca um número inventado. O total do período é a soma dos dias da série (mesmo cálculo, testado).
    - **Funil por UTM:** casa a tupla fonte, mídia, campanha e conteúdo, normalizada dos DOIS lados (`utmKey`, a mesma regra do gerador), com a `MarketingUtm` da mesma marca. Tupla do app sem UTM no Nevo aparece como "sem UTM no Nevo". Lê a semana fechada: o período arredonda para semanas inteiras (`weekWindow`), os cliques e as leituras de QR contam no mesmo intervalo, e a resposta traz `weeks` (com a semana em curso em `open`). Embaixo, "Outras UTMs" e "Sem UTM" fecham a conta.
    - **Parceiro:** soma o código de indicação (`parceiro:<codigo>|<rótulo>`, ligado ao parceiro do Nevo pela UTM que aponta para `/r/<codigo>` ou pelo nome) com as UTMs ligadas a ele. Não soma a UTM que leva ao próprio `/r/` quando o código trouxe cadastro (seria contar duas vezes). Por semana fechada, como o funil.
    - **Visualizador vê** a área inteira. Depois de 36 h sem envio, a área e o painel avisam (`AppStatusLine`). Os indicadores do painel inicial vêm DENTRO do `GET home` (`app`, montado pelo `MarketingAppDataService.home`, com falha virando `null`). O painel continua com uma chamada só, e o `marketing-shot.cjs` confere isso. Sem app conectado, o bloco não aparece. O link do Looker Studio é `CompanyGroup.settings.lookerStudioUrl` (só https do Looker; o Admin edita).
    - **CSV:** o nome do arquivo vem do período no cliente, porque o CORS não expõe o `Content-Disposition`.
    - **Tempo real:** chave do Vue Query `['marketing', g, 'app-data', ...]`; a entrada dispara `marketing:changed`.
    - **Ao mexer:** métrica, família ou regra nova muda os DOIS contratos e os dois `*-contrato.ts`, e sobe a `payloadVersion`.
15. **Registrar o que já saiu e a volta pela origem (24/11, pedido da Leticia)** (spec `docs/specs/2026/q4/q4-2/ala-marketing/registro-do-que-ja-saiu.md`)
    - **Registro:** o Admin põe no fim da trilha (Publicado, ou Impresso e entregue na peça) o que saiu fora do Nevo, sem versão e sem aprovação, pelo `POST /cards/:id/record-done` (`checkRecordDone` da API; `canRecordDone`, `wantsRecord` e `finalStatusOf` no `approvals-meta.ts`). NÃO é seta do `checkMove`: arrastar para o fim continua recusado, com a frase apontando para "Registrar como já publicado". O front decide no `wantsRecord`: o fim da trilha que o fluxo normal recusaria abre o `MarketingRecordDoneDialog` (board: soltar, "Mover para" e a folha do celular, pelo `onMove` do `MarketingApprovalsView`; página do card: o "Mudar status"). Post grava `publishedAt` E `publishAt` com a data de verdade (nunca no futuro: o que vai sair é "Agendar publicação") e o link opcional; vindo de Agendado, o `onCardStatus` cancela o que não saiu. Card publicado não recebe versão: o diálogo avisa para subir a V1 antes.
    - **"Mudar status" da página do card** é o mesmo `MarketingMoveMenu` do board (`variant="button"`), com os status da trilha inteira e o motivo de quem não pode ir. Na página, `allowed` e `canRecord` vêm do servidor (`me.allowedMoves`, `me.canRecordDone`); no board, o espelho pelo papel. Pegadinha: prop booleana opcional que não foi passada chega `false` no Vue (não `undefined`), então `canRecord` só vale junto com `allowed`.
    - **Origem do card:** `cardOrigin` em `marketing-nav.ts`, gravado pelo `router.afterEach(rememberCardOrigin)` do `MarketingLayout` (zera ao montar e ao desmontar a ala). A volta do card, a aba acesa e o breadcrumb seguem a aba de onde ele foi aberto (Calendário com `?vista=&dia=`, Painel, Ideias...); sem origem (link colado, sino de fora da ala), Aprovações. De card para card a origem fica.

Provas no harness (`scripts/harness/`): `marketing-shot.cjs`, `marketing-settings-e2e.cjs`, `marketing-approvals-e2e.cjs`, `marketing-board-fit-e2e.cjs` (board que cabe, faixas, "Mover para", borda), `marketing-calendar-e2e.cjs`, `marketing-utm-e2e.cjs`, `marketing-print-e2e.cjs`, `marketing-strategy-e2e.cjs`, `marketing-finance-e2e.cjs`, `marketing-events-e2e.cjs`, e os da rodada R1: `marketing-library-e2e.cjs`, `marketing-uploads-e2e.cjs`, `marketing-tasks-e2e.cjs`, `marketing-r1-stitch-e2e.cjs`, `marketing-r1-audit-e2e.cjs` (achados da auditoria do front: repetido, cancelar e tentar de novo, falha do item, subpasta, logout, zip nativo, rodapé do convite, larguras) e `marketing-selects-e2e.cjs` (zero `<select>` nativo, teclado, valor que volta com a API recusando, celular); da R2: `marketing-publish-e2e.cjs` (com `fake-social.mjs`: sem chave, conectar, carrossel CMYK, mídia barrada, dois agendadores, rede fora do ar, reagendar e cancelar, TikTok e à mão, números e anúncios, acesso, token em lugar nenhum, 375px; sobe a própria API na 3651), `marketing-notify-e2e.cjs` (preferências, push respeitando o silêncio, e-mail imediato e resumo sem repetir, cadência uma vez por semana, link do aviso, 375px), `marketing-trash-e2e.cjs` (os 12 tipos com Desfazer, efeitos na lixeira, pasta em lote, permissões, apagar de vez, expurgo de 30 dias com storage, card agendado que cancela e volta a agendar a publicação, 375px) e `marketing-feed-e2e.cjs` (grade por marca, capa aprovada, trocar horário com e sem recusa da API e a publicação reagendada junto, 375px), `marketing-record-done-e2e.cjs` (registrar como já publicado pelo board, pelo menu, pela página e pela folha do celular, a peça entregue, as recusas da API e a volta pela origem) e `marketing-appdata-e2e.cjs`. Este último leva do clique no link curto do post ao cadastro no funil: o petjourney-web em dev grava o primeiro toque, o cadastro passa pelo `UsuarioService` de verdade num banco local da PetJourney (`pj_m4`) e o job de verdade manda o dia. Cobre também o recorte por semana (1 cadastro na semana vai para "Outras UTMs", 5 aparecem), o corpo fora do contrato, o reenvio sem duplicar o dia nem a semana, o parceiro pelo `/r/`, o token revogado (401 e "Revogado" na tela), o alerta de 36 h, a área sem dado, o CSV, o Looker e 375px. O roteiro nunca deixa o navegador seguir o 302 do link curto: o Playwright não intercepta navegação redirecionada e iria ao site de produção. Banco por roteiro: `bash marketing-db.sh <banco>`; API: `HARNESS_DB=<banco> bash api.sh ../../../workflow-api <porta>`, direto da árvore principal; storage falso: `node fake-storage.mjs`. **Nada de pasta de cópia** (pedido do Nicolas em 30/11): o `api-run.sh` copia o build para `.api-run-<porta>` fora do repositório, com um atalho para o `node_modules` da API, e essas pastas se acumulavam; não use. Ao terminar a rodada, pare API, Vite e Postgres e apague o que ela criou (`pgdata/`, `fake-storage-data/`, `prints/`, `seed-out*`); tudo isso é recriado pelos scripts. Com outro Postgres na 55432 (ex.: contêiner Docker), suba o do harness noutra porta (`PGPORT=55442 node pg.mjs`) e passe o mesmo `PGPORT` ao `marketing-db.sh`, ao `api-run.sh` e aos roteiros (todos leem). No Windows, o Docker reserva faixas de porta (`netsh int ipv4 show excludedportrange protocol=tcp`): a API que dá `EACCES` no `listen` está numa delas.

### Roadmap (nov/2026)

Spec: [v2-celular-roadmap-notas.md](../docs/specs/2026/q4/q4-2/v2-celular-roadmap-notas.md) (R1 a R3).

```
features/roadmap/
  RoadmapView.vue              orquestra: Mês/Ano, navegação (← → T N), menus, dialogs, PDF
  roadmap-meta.ts              FONTE ÚNICA: tipos de item (rótulo, ícone, cor), datas 'YYYY-MM-DD'
                               em UTC, grade do mês, janela de teste, empilhamento da linha do tempo
  roadmap-items.ts             item da agenda, entrega e marco numa forma só (calendário, ano, PDF)
  composables/useRoadmap.ts    as duas cargas (`/roadmap/monthly` + `/company/:id/roadmap`) e todas
                               as gravações; erro de carga nunca apaga a tela
  components/RoadmapMonthView  calendário com o título no dia (até 3 + "+N"), faixas de teste por
                               cima, painel (dia, próximos 14 dias, Em teste agora, foco, imagens,
                               comentários); no celular vira calendário de pontos
  components/RoadmapYearView   linha do tempo (objetivos, marcos e testes, entregas), zoom Q1 a Q4
                               (abre no trimestre atual); no celular vira lista por mês
  components/RoadmapItemDialog criar/editar item (tipos, Teste incluso) e marco (com janela de teste)
  components/RoadmapAgendaList lista por dia, reusada no painel e no celular
  components/RoadmapPrint      relatório de impressão (Teleport no body; esconde o resto da página)
```

Cinco regras que não são óbvias:

1. **Três origens, nunca fundidas** (`roadmap-items.ts`): item da agenda (`RoadmapEntry`, abre o editor), entrega (tarefa com prazo, abre o painel do board em `/tasks/:mes?task=`) e marco (`RoadmapMilestone`, abre o marco). "Marco" como tipo de item é legado: o filtro junta os dois em "Marcos" e item novo não oferece esse tipo.
2. **Janela de teste = `testStart` até a véspera do marco** (`testWindow`). Mudar só a data do marco também é validado contra a janela (400). Sem a coluna no banco, a API lê com `testStart: null`, grava o resto e responde 503 a quem pede janela; ela tenta a coluna de novo a cada minuto.
3. **A categoria `test` precisa da migration `20261105220000_roadmap_teste`**. Sem ela, criar item de Teste dá 503 em PT-BR; as outras categorias seguem gravando.
4. **Mudar a data de um item para outro mês move o item de mês no servidor** (`PATCH .../entries/:id` cria o mês de destino se precisar). O front só acompanha a lista local.
5. **"Em teste agora" (`inTesting`) e o checklist das entregas vêm do `GET /roadmap/monthly`**, com o mesmo `withTestChecks` do board. O link público não leva nenhum dos dois.

Prova: `scripts/harness/roadmap-e2e.cjs` (31 checagens, banco conferido, inclusive a API sem a coluna nova).

### Seleção de tarefa e som do Meu tempo

Spec: [time-selecao-de-tarefa-e-som.md](../docs/specs/2026/q3/q3-2/time-selecao-de-tarefa-e-som.md).

O seletor de tarefa do time tracking (`components/ui/TaskPicker.vue` +
`composables/useTaskPicker.ts`) lê `GET /activity/picker`, **não** o payload do
dashboard. A diferença importa:

1. **O dashboard exclui subtarefas** (`parentId: null`, deliberado para o board
   agregado não duplicar métricas), então elas nunca podiam receber tempo. A rota
   do picker inclui, com o título do pai junto.
2. **`workspaceData` era carregado uma vez por sessão**, então tarefa criada
   agora só aparecia depois de recarregar a página. A query do picker tem
   `staleTime` de 30s e revalida ao abrir o menu.
3. **Concluídas ficam ocultas** por padrão (`ui.pickerShowDone`), porque em
   empresa madura elas são a maioria e enterravam a tarefa certa. O estado vazio
   oferece "Mostrar N concluídas" quando é isso que está escondendo tudo.

Navegação, busca e contagens são 100% locais (a árvore vem inteira numa
requisição, só com títulos). Ordem da raiz: Sem tarefa → Recentes (por empresa,
em `localStorage`) → Minhas tarefas → Trimestres.

**Constância (heatmap)** (`features/time/components/TimeHeatmap.vue`): grade estilo
GitHub, uma coluna por semana. Aparece no rail do Meu tempo (26 semanas, query
própria com `staleTime` de 5 min) e na Equipe em dois lugares: o mapa do escopo
no rail e uma faixa de 13 semanas por pessoa no ranking, herdando a cor do avatar
(`--accent` local). A escala é sempre do **máximo da janela desenhada**, nunca do
mapa inteiro — quem recebe 6 meses e desenha 13 semanas teria tudo achatado por
um pico antigo. O backend ganhou `byUserDay` no `company-report` só para isso.

**Sons** (`composables/useTimerSounds.ts`): sintetizados com Web Audio no mesmo
molde do `useXpSounds` (sem arquivo binário, volume baixo). São SEIS timbres à
escolha (`TIMER_SOUND_PACKS`: nevo, sino, marimba, bolha, retrô, suave), todos
obedecendo a mesma gramática — **início sobe, parada desce e resolve** —, com
variação de ±5 cents por execução para a repetição não cansar. Tocam DEPOIS da
confirmação do servidor e só em gesto do usuário: o corte por ociosidade é
silencioso de propósito.

Preferências: `ui.timerSounds` (liga/desliga), `ui.timerSoundPack` (timbre) e
`ui.timerVolume` (0.35 | 0.6 | 1). A galeria de `/settings` toca ao escolher, e
a prévia funciona mesmo com o som desligado — quem está decidindo precisa ouvir
antes de ligar.

Para timbre novo, acrescente um item em `TIMER_SOUND_PACKS` com `start`/`stop`:
a UI é derivada da lista. Os auxiliares de síntese já cobrem os casos comuns
(`note` com envelope, `sweep` para deslize, `bell` com parciais inarmônicas,
`wood` para percussão de madeira, `breath` para ruído filtrado).

### Banco de horas, fechamento e o player do Meu tempo

Spec: [banco-de-horas.md](../docs/specs/2026/q3/q3-2/banco-de-horas.md).

**O saldo é sempre derivado, nunca armazenado.** Quem calcula é o servidor
(`balance.service.ts`), a partir das entradas mais a jornada — saldo
materializado desincroniza na primeira edição retroativa, e aqui um número
errado não é bug de tela, é discussão sobre horas trabalhadas.

Quatro regras que o cálculo carrega:

1. **Padrão de 8h por dia útil** (`DEFAULT_DAY_TARGET_SEC`), que fecha 40h
   semanais de segunda a sexta. Ninguém precisa configurar nada.
2. **A jornada é do usuário e versionada** (`WorkSchedule.validFrom`): o dia 10
   usa a jornada vigente no dia 10. Alterar a meta não reescreve mês fechado.
3. **Feriado nacional zera a meta**, e trabalho em dia sem meta (fim de semana,
   feriado) entra inteiro como crédito. Os feriados são calculados em
   `holidays.ts` (Páscoa por Meeus, sem dependência externa) e testados ano a
   ano de 2024 a 2035 — lista errada = uma jornada de dívida falsa para o time.
4. **Dia futuro não cobra meta.** Senão o mês nasce todo devedor no dia 1. Por
   isso a UI mostra `businessDaysElapsed` (dias já cobrados) ao lado da meta, e
   não `businessDays` do período: usar o segundo faz a conta não fechar na tela.

A projeção só aparece com 3+ dias úteis registrados e sempre declara a premissa
("no seu ritmo de Xh por dia"). Projeção sem premissa vira promessa.

```
features/time/
  components/BalanceCard.vue      saldo + conta aberta + projeção (rail do Meu tempo)
  components/BalanceReport.vue    fechamento semanal/mensal, individual e equipe, CSV
  composables/useBalance.ts       Vue Query + currentWeek/currentMonth (semana começa segunda)
composables/useTimerPause.ts      contexto da pausa (localStorage, expira em 12h)
features/settings/components/WorkScheduleCard.vue   jornada por dia da semana
```

Três coisas que não são óbvias:

1. **Pausar encerra a entrada** e guarda o contexto; retomar abre uma entrada
   nova com os mesmos vínculos. `durationSec` continua significando o que
   sempre significou, então nada muda no heartbeat nem na reconciliação. A
   pausa expira em 12h: retomar de ontem criaria entrada com contexto de um dia
   já fechado.
2. **A tarefa é o título da entrada.** Com tarefa escolhida, o campo de texto
   some e o próprio `TaskPicker` (`variant="hero"`) vira o título da barra.
   Passe `fallbackTitle` quando você já souber o nome: a árvore do picker não
   contém tarefa concluída nem de outra empresa, e sem isso o título do
   trabalho em andamento aparece como "Tarefa indisponível".
3. **`timeKeys.balance` entra em todo `invalidateAll`**: parar o cronômetro
   precisa mexer o saldo na hora, senão vira relatório em vez de acompanhamento.

### Aviso de ociosidade do timer

Specs: [timer-ociosidade.md](../docs/specs/2026/q3/q3-2/timer-ociosidade.md) (o
recurso) · [timer-confiavel.md](../docs/specs/2026/q3/q3-2/timer-confiavel.md)
(a política de corte, que corrigiu o cronômetro parando ao minimizar).

**A regra que manda em tudo:** corte automático só acontece com fonte de sinal
que enxergue o computador inteiro (`protectionLevel === 'full'`). Em modo `tab`
— só eventos da própria aba — "não vejo eventos" é indistinguível de "minimizou
o navegador", então o Nevo **avisa e nunca corta**. Foi a falta dessa regra que
parou o cronômetro de quem só tinha ido trabalhar em outro programa.

As duas permissões são **independentes**: a de detecção (que muda o
comportamento) vem primeiro, a de notificação (que muda o alcance do aviso)
depois. Encadear as duas fazia a detecção nunca ser pedida em máquina com
"silenciar solicitações de notificação" ligado. Quando a proteção está limitada,
`IdleProtectionDialog` interrompe no início do cronômetro (adia 24h no "agora
não") — o card discreto no canto não estava sendo visto por ninguém.

Sem atividade por 15 min com o timer rodando, o Nevo avisa (notificação do
sistema com botões + favicon e título piscando); se ninguém responder em mais 5,
a entrada é encerrada **no instante da última atividade** e o tempo ocioso não
entra em total nenhum, com recuperação de um clique por 12h.

```
composables/
  idle-state.ts          estado compartilhado (refs + localStorage + IDLE_DEBUG)
  useIdleDetection.ts    sensores: IdleDetector (SO) + eventos de DOM + cross-tab
  useTimerIdleGuard.ts   política: alerta → carência → corte, ações e recuperação
  useSystemNotification.ts  permissão, service worker e notificação com actions
  useIdleAlerts.ts       as duas permissões, sempre sob gesto do usuário
components/onboarding/   IdleAlert.vue (card com as ações), IdlePermissionPrompt.vue
public/idle-sw.js        service worker SÓ de notificação (sem handler de fetch)
```

Cinco coisas que não são óbvias:

1. **Ociosidade nunca sai do cliente.** O backend recebe só o fim da entrada
   (`POST /time/stop` com `endedAt` retroativo, que marca `autoStopped`). Nada de
   "fulano está ocioso" no socket ou na visão de equipe: o produto é de gestão de
   tempo, não de vigilância, e esse sinal faria o time abandonar o timer.
2. **A última atividade é da ORIGEM, não da aba** (`localStorage` +
   evento `storage`). Sem isso, a aba esquecida em segundo plano mataria o timer
   de quem está trabalhando na outra aba.
3. **As permissões só podem ser pedidas dentro de um clique**, e o pedido roda
   ANTES do `await` do start (a ativação do gesto expira e não sobrevive à
   resposta da rede). Pontos de pedido: card do primeiro acesso e os três botões
   de iniciar timer.
4. **O service worker não tem handler de `fetch`** — existe só porque notificação
   com botões exige `ServiceWorkerRegistration.showNotification`. Não intercepta
   nem cacheia nada; reverter o front exige `unregister()` (ver Plano de Rollback
   da spec).
5. **As ações do alerta vivem fora do popover do timer** (`IdleAlert.vue`, montado
   no AppShell). Foi o que a verificação de ponta a ponta mostrou: com os botões
   dentro do painel fechado, quem voltava ao computador não via nada na tela.

**Cronômetro largado** (`AbandonedTimerDialog`, "Seu cronômetro ficou aberto"):
aparece quando a entrada segue aberta no servidor e o navegador ficou 30 min sem
sinal (`staleSince`). Duas regras de 30/11, achadas nos dados de produção:
- **A última atividade fica presa no sumiço enquanto a pergunta está pendente**
  (`heartbeat` da API). Antes, o sinal da volta a empurrava para a hora da volta,
  e o "Registrar até a última atividade" fechava ali, com a ausência inteira
  contada como trabalho, embora o diálogo mostrasse outra hora.
- **O diálogo acompanha o timer** (`useAbandonedEntry`): parado ou trocado em
  outro lugar (outra aba, celular), ele confere de novo e some; resolver uma
  entrada que já fechou não vira toast de erro.
Prova: `scripts/harness/timer-abandoned-e2e.cjs`.

Os avisos vivem na pilha `.nevo-stack` (AppShell), fixa no canto inferior direito
ACIMA do botão do assistente — os dois disputavam o mesmo canto. O container tem
`pointer-events: none` e os cards `auto`, senão a área vazia roubaria cliques.

**Teste de notificação** (`/settings`): dispara o aviso real com os dois botões.
O `data.kind` (`idle-warning` / `idle-cut` / `idle-test`) viaja pelo canal de
ações e é o que impede o botão "Parar agora" de um TESTE de parar o timer de
verdade — o guard ignora tudo que não for aviso real.

Para exercitar sem esperar 20 minutos: `?idleDebug=1` (só em dev) usa 30s de
aviso e 15s de carência, e ignora o sinal da `IdleDetector` (a API só informa
"parado há pelo menos 60s", o que atropelaria limiares de segundos).

**Diagnóstico na tela** (`features/settings/components/IdleDiagnostics.vue`, em
`/settings`): mostra os quatro sinais que decidem o comportamento — nível de
proteção, fonte do sinal, extensão conectada e último batimento aceito pelo
servidor — e o botão **Testar agora**, que chama `simulateAbsence()` e faz o
ciclo real acontecer na hora. Existe porque "isso funciona na minha máquina?"
não podia depender de esperar 15 minutos nem de uma flag que só roda em dev:
quem instala a extensão precisa conseguir provar em produção. O teste NÃO é
encenação; com proteção completa ele encerra a entrada de verdade (recuperável
em um clique, como qualquer corte), e a tela avisa disso antes.

**Extensão do Nevo** (`extension/`, MV3 com `chrome.idle`): fonte de maior
confiança, enxerga o sistema sem permissão web e sobrevive à aba fechada. Fala
com o app por `postMessage` (`useExtensionBridge`), trafegando só o instante da
última atividade. Empacotar com `npm run extension:build -- --origin https://...`: ele injeta o
domínio (o manifesto versionado guarda um marcador), gera o `.zip` da loja e as
políticas de instalação automática para Chrome, Edge e MDM. **Nunca** use
curinga de plataforma (`*.vercel.app` injetaria o content script em todo site
hospedado lá).

**A extensão não é o primeiro caminho.** A tela `/protecao`
(`features/settings/ProtectionView.vue`) oferece, nesta ordem: permitir no
navegador (um clique, nada para instalar, mesma proteção), instalar da loja
(`VITE_EXTENSION_STORE_URL`) e pedir para a TI (política do navegador, zero
passos para o funcionário). Mandar cada pessoa carregar extensão sem compactação
não é distribuição.

### Estrutura de Notas (P1 do épico de notas colaborativas)

```
features/notes/
  NotesView.vue           lista, busca com debounce, filtros, seções fixadas/outras
  NoteEditorView.vue      orquestrador (~250 linhas); no imersivo é teleportado pro body
  types.ts                Note, NoteListItem, NoteFolder, NoteFolderNode
  note-palette.ts         cores e emojis (hex aqui é dado persistido, não tema)
  components/             NoteHeader, NoteMetaMenu, NoteBubbleMenu, NoteSlashMenu,
                          NoteCard, NoteFolderTree (recursivo), NoteFolderDialog,
                          NoteKeyboardBar (celular: formatação acima do teclado)
  composables/            useNotes (Vue Query + buildFolderTree), useNote,
                          useNoteEditor, useNoteAutosave, useNoteImmersive
  extensions/             slash-command.ts (menu "/" via @tiptap/suggestion)
  styles/note-content.css tipografia e blocos do conteúdo, reusável na leitura
```

**Celular (spec [v2-celular-roadmap-notas.md](../docs/specs/2026/q4/q4-2/v2-celular-roadmap-notas.md), D3):** abaixo de 640px a toolbar do topo não existe; com o editor em foco aparece `components/NoteKeyboardBar.vue`, presa à borda de baixo do `visualViewport` (`offsetTop + height`: o teclado encolhe só o viewport visual, e um `fixed; bottom: 0` ficaria atrás dele), rolável de lado, com botões que não roubam o foco (`mousedown.prevent`) e "Fechar teclado". Enquanto ela está de pé a tab bar sai (`useShellChrome`, dono `note-editor`, inset de 52px). O bubble menu não abre quando a seleção veio do toque (`shouldShow` olha o último `pointerType`; no celular nunca abre): o menu nativo de seleção já ocupa aquele lugar. O topo é uma linha só em qualquer estado (`SaveStatus short`: "Salvo", "Salvando", "Erro" e o tentar de novo em ícone; "Só leitura"; Compartilhar em ícone). O harness simula o teclado trocando o `window.visualViewport` por um que encolhe (shim no `celular-e2e.cjs`); posição real no iOS e no Android só o aparelho prova.

**Header fixo:** `NoteEditorView` é o container de scroll (`.note-page` height 100% + `.note-scroll` overflow interno); a região do topo (`.note-topbar` = NoteHeader + NoteToolbar) fica fora do scroll. Não depende do scroll do shell. As opções de formatação existem em DOIS lugares: a toolbar fixa do header E o slash menu (`/`).

**Notas à vista (dez/2026, spec [notas-a-vista-e-atualizacao.md](../docs/specs/2026/q4/q4-3/notas-a-vista-e-atualizacao.md), Parte B).** O que as notas v2 fazem tem que aparecer sem tecla:
- `components/NoteToolbar.vue`: "Texto ▾" (estilo do bloco), marcas, listas, **"+ Inserir"** (abre o MESMO menu "/") e "Mais ▾" (imagem, tabela, divisória, alinhamento). O `hydrate` põe o cursor no começo (`setTextSelection(0)`) para o "Texto ▾" abrir no estilo do primeiro bloco.
- `extensions/open-menu.ts`: `openMenu(editor, pending, tipo, depois?)` abre `/`, `@`, `#` ou `[[` por clique: escreve o gatilho no cursor (com espaço antes se grudaria numa palavra), ou numa linha nova quando o bloco já tem texto ou é código. `useNoteEditor` expõe `openMenu`. Quem quiser abrir um menu por botão usa ele, nunca `insertContent('/')` solto.
- "+" na alça do bloco (`note-drag-add`, `DragHandle :on-node-change`): linha nova embaixo do bloco e o menu "/".
- Nota vazia (`isEmptyNoteHtml`, `note-a-vista.ts`) e editável mostra os modelos (`note-starters`, ícones em `template-icons.ts`, os mesmos do "Nova nota") e "Importar arquivo"; o título só é preenchido se estiver vazio.
- Rodapé: dicas clicáveis (`note-hint-*`). Somem pela largura do PRÓPRIO rodapé (`container: note-footer`), nunca cortadas embaixo do mascote: abaixo de 860 px de conteúdo saem "ir para nota" e "atalhos", abaixo de 640 fica só o "/", abaixo de 470 nenhuma.
- `components/NoteSideList.vue`: a lista ao lado do editor a partir de 1280 px (`SIDE_LIST_MIN_WIDTH`), fora do imersivo e do celular; recolher fica em `notes.sideList` (`'0'` recolhe). Trocar de nota por ela é troca de rota (o editor grava antes).
- Roteiro: `scripts/harness/notas-a-vista-e2e.cjs`; regras puras em `notas-a-vista.test.mjs`.

**Compartilhamento (P2, código pronto — migration pendente em prod):** `NoteShareDialog` (convidar pessoas VIEW/EDIT + link público revogável), `PublicNoteView` (`/public/note/:token`, HTML via DOMPurify), `useNoteAccess`. Backend: `NoteAccess` + `resolveAccess` central em `note.service.ts`. Nota compartilhada abre em somente-leitura para nível VIEW; 409 no PATCH trata edição concorrente.

Especificações: [épico](../docs/specs/epicos/notas-colaborativas-premium.md) · [P1](../docs/specs/notas-p1-editor-premium.md) · [P2](../docs/specs/notas-p2-compartilhamento.md) · [P3](../docs/specs/notas-p3-edicao-ao-vivo.md) · [P4](../docs/specs/notas-p4-rabisco.md)

### Tarefas com ano (dez/2026)

Spec: [tarefas-com-ano.md](../docs/specs/2026/q4/q4-3/tarefas-com-ano.md).

- **O trimestre tem ano.** A API tem `Quarter.year`, e o ano nasce sob demanda (`ensureYear`) entre 2026 e o ano corrente mais 1. Cada mês de cada ano tem id próprio, então `/tasks/:monthId` continua valendo. O prazo acompanha o mês E o ano: mover de Dezembro de 2026 para Janeiro de 2027 leva 31/12/2026 para 31/01/2027.
- **Lógica pura:** `features/tasks/task-years.ts` (teste em `scripts/harness/task-years.test.mjs`).
- **`useNavQuarters()`** devolve `quarters`, só do ano em vista (para a árvore), e `allQuarters`, de todos os anos. Quem calcula o mês corrente ou procura um mês por id usa `allQuarters`. O mês corrente (`current-month.ts`) olha `year` e `number`, nunca só o nome.
- **Ano em vista:** `useTasksYear`, compartilhado. Ele segue o mês aberto, e o seletor é o `TasksYearPicker` (`data-testid="tasks-year"`, `data-year`, `aria-pressed`). O `localStorage` `tasks.year` só guarda ano diferente do corrente, para a virada não prender o menu.
- **Chaves do Vue Query:** `['quarters', empresa, ano]` e `['quarters', empresa, 'years']`. Invalidar `['quarters', empresa]` pega as duas.
- **Rótulos:** o ano aparece sempre no título do quadro ("Janeiro de 2027", `month-title`, setas `month-prev` e `month-next`, que atravessam o ano). No menu, no breadcrumb, no relatório e no cartão do assistente, só fora do ano corrente ("Q1 2027").
- `dateOnlyInMonth(data, mês, ano?)`.
- O `AppSelect` aceita `group` nos itens; os meses aparecem agrupados por ano.
- **Roteiro:** `scripts/harness/tarefas-ano-e2e.cjs`. As buscas de mês por número nos roteiros prendem o ano corrente (`q.year = ...`).

### Board de tarefas: card, coluna, status e prioridade

Spec: [board-tarefas-redesign.md](../docs/specs/2026/q3/q3-3/board-tarefas-redesign.md) (fatias S0 a S6 entregues).

```
features/tasks/
  task-meta.ts        FONTE ÚNICA de status e prioridade: rótulo, cor e ícone (SVG próprio,
                      componente funcional com `size`). Prioridade D3, crescente:
                      0 Sem, 1 Baixa, 2 Média, 3 Alta, 4 e 5 Urgente (`priorityLevel`).
                      `dueSignal()` = regra de cor do prazo (vermelho vencido/hoje, laranja até 7d)
  task-key.ts         chave de exibição `PJ-K7Q2XM` (iniciais da empresa + 6 últimos do id),
                      sem migration; rotina virtual (`rec:*`) não tem chave
  board-order.ts      a ordem das colunas: `sortByDue` (Entrega, o padrão), `dueInsertIndex`
                      (o índice do `PATCH /move` em Entrega) e `resolveDropIndex` (Manual:
                      traduz a soltura da lista FILTRADA para o índice absoluto da coluna
                      pela âncora do vizinho visível). Testes: `scripts/harness/board-order.test.mjs`
  board-lanes.ts      `groupByPerson` (S6): linhas por 1º responsável, "Sem responsável" no
                      topo, depois "você", depois alfabética. Computado, nunca cópia
  pending-task.ts     id `tmp:*` do card otimista da criação inline (sem chave, sem arrastar)
  composables/useCollapsedColumns.ts   Concluído recolhido (safeStorage, vale nos dois boards)
  composables/useBoardFilters.ts       filtros do board do mês (S2): estado, URL, memória,
                      predicados e contagens. E entre grupos; pessoas e prioridades por OU,
                      tags por E. Roda sobre as colunas COMPUTADAS do mesmo ref do arraste
  composables/useTaskSelection.ts      seleção da Lista (S5): toggle, intervalo por Shift na
                      ordem visível, poda do que o filtro esconde
  composables/useTaskKeyboard.ts       teclado global do board (S4): C, /, ?, J/K e setas na
                      ordem do DOM, ← →, Enter/O, E, Esc, O/U agrupado. Fora do Board só C, / e ?
  composables/useQuickCreate.ts        criação inline (S4): campo aberto, otimistas FORA de
                      `tasks`, fila de POST (com `status`) + `PATCH /move` para o fim, rollback
  components/TaskShortcutsDialog.vue   a ajuda do "?" (documenta o que o useTaskKeyboard faz)
  components/TaskBoardToolbar.vue      a toolbar sempre à vista (busca `/`, rostos, 4 filtros
                      rápidos com contagem, menus Tags e Prioridade, Limpar, Lembrar filtro)
  components/TaskDetailPanel.vue       o painel sobre o board (S3), no mês e no `/board`
  components/TaskListView.vue          a vista Lista (S5): as mesmas colunas filtradas em grupos
                      por status, linhas de 36px, seleção e teclado próprios, e a massa
                      com otimismo pelo `applyPanelPatch` do TasksView
  components/TaskBulkBar.vue           a barra de massa (Status, Responsável, Prioridade, Mês,
                      Excluir): só apresenta e emite a intenção; quem grava é a Lista
components/tasks/
  TaskCard.vue        o card único do board do mês e do `/board` (`pending`, `omitPerson` e a
                      tecla E pelo evento `task-card-rename`)
  TaskColumn.vue      a coluna única (poço de 280px, cabeçalho de 36px, "+" e "…" no hover;
                      "Ordenar por prioridade" só na tela)
  KanbanBoard.vue     o board simples do mês ("Criar" depois do último card, campo inline)
  TaskLanes.vue       o "Agrupar: Pessoa" (S6): linhas recolhíveis, cabeçalhos presos,
                      arraste só dentro da linha
  TaskQuickCreate.vue o campo da criação inline (Enter cria e continua aberto, Esc cancela)
  BoardColumnTabs.vue as abas do celular (nome e contagem por coluna, a ativa com o acento)
  TaskMoveSheet.vue   a folha "Mover para" do celular, sobre o BottomSheet (puxador, arrastar para fechar, alvos de 48px)
features/tasks/composables/
  useBoardPager.ts    a fita de colunas com snap ligada às abas (rolagem acende a aba, aba rola)
  useCardLongPress.ts segurar 300ms e soltar sem mexer = `onHold`; mexer antes = rolagem
```

**URL do board do mês:** `?q=&pessoa=u2,u3&prioridade=3,4&tags=app&minhas=1&atrasadas=1&recentes=1&sem-responsavel=1&agrupar=pessoa&ordem=manual`
(filtro, agrupamento e ordem, sempre por `replace`; `ordem` só aparece como `manual`, Entrega é o padrão) e `?task=<id>` (painel aberto; abrir é `push`, então o voltar do
navegador fecha; J/K e setas trocam por `replace`). A página cheia `/tasks/:month/:taskId` continua
existindo ("Abrir em página"). O breadcrumb do `CommandShell` monta `Tarefas / Q3 / Setembro / PJ-XXXXXX`
a partir do `useNavQuarters` e da chave. Teclado do board (`useTaskKeyboard`, ajuda no `?`): C cria
inline em "A fazer", `/` busca, J/K e setas movem o foco (com o painel, trocam a tarefa), Enter/O
abrem, E renomeia, Esc tira o foco; agrupado, O e U expandem e recolhem as linhas (o card abre com
Enter). Tudo ignorado em campo de texto, com menu ou diálogo aberto e com modificador. A vista também vai na URL:
`?vista=lista` (ou `agenda`, `historico`; o Board não aparece), por `replace`, e o `‹ ›` leva junto.
Na Lista, o teclado é dela (J/K, ↓/↑, Enter/O, X, Shift+X, Esc), e com o painel aberto sobre ela
J/K trocam a tarefa na ordem da LISTA.

**Celular, abaixo de 640px (spec [v2-celular-roadmap-notas.md](../docs/specs/2026/q4/q4-2/v2-celular-roadmap-notas.md), D1 e D2):** o board do mês, o agrupado por pessoa e o `/board` mostram UMA coluna por vez, com `BoardColumnTabs` no topo. Deslizar é a rolagem do navegador (`scroll-snap-stop: always`, a aba acompanha pelo `useBoardPager`); o Sortable só pega o card depois de segurar (`delay` 300 + `delayOnTouchOnly`, então o mouse não muda) e no celular só reordena DENTRO da coluna (grupo por coluna; no agrupado, a célula da coluna ativa), e só na ordem Manual: em Entrega, o padrão, nem isso (trocar de coluna é a folha). O controle "Ordem" sai no celular como o "Agrupar"; vale o que veio pela URL ou pelo "Lembrar filtro". Segurar e soltar sem mexer abre a `TaskMoveSheet`, que NÃO tem caminho próprio de gravação: emite o status e o board chama o mesmo `onMenuMove` (mês e agrupado) ou `updateTaskStatus` (`/board`) do "Mover para" do menu "…"; a regra de Revisados (`reviewBlockReason`) vale ali e a folha só adianta a frase embaixo da opção. O `/board` no celular não arrasta nada (HTML5 não funciona com o dedo; `draggable` sai). O engolir do clique fantasma depois do segurar vale só para o mesmo card e por 400ms: mais largo que isso engolia o toque seguinte (o "…" do reka abre no `click`). Roteiro: `scripts/harness/celular-e2e.cjs` (toque de verdade pelo CDP).

Quatro regras que não são óbvias:

1. **Nenhuma tela declara escala própria.** Rótulo "P0..P5", `Record` de prioridade ou mapa
   de status local é regressão: foi assim que a mesma tarefa virou "Baixíssima" verde numa
   tela e "Crítica" vermelha na outra. Filtro de prioridade compara `priorityLevel`, não o
   número (Urgente pega 4 e 5).
2. **O índice do Sortable é o da lista visível.** O `KanbanBoard` emite `visibleIds` e o
   `TasksView` resolve a posição absoluta; aplicar o índice cru na lista completa grava a
   ordem errada com qualquer filtro ligado.
3. **Clique no título espera o duplo clique.** O primeiro clique de um duplo clique abria o
   detalhe e a página saía antes de renomear; no título o card espera ~220ms, no resto abre
   na hora.
4. **Cor só no ícone de status, no prazo, em Alta/Urgente e no avatar.** Nada de borda
   (esquerda ou não), fundo de coluna, régua ou pill tintada de tag.
5. **O `data` do Vue Query é `readonly` profundo.** Escrever num card vindo direto do cache
   falha em silêncio (só um aviso no console). O `TasksView` copia cada card (`{ ...toRaw(t) }`)
   ao sincronizar `tasks`; é o que deixa o renomear no card e o patch do painel (prop
   `applyPatch`) mudarem o card na hora, antes do refetch.
   **Desfazer é `refreshTasks()`, que refaz `tasks` do cache DEPOIS do refetch** (`syncFromQuery`).
   O `watch(tasksData)` sozinho não desfaz: com o structural sharing do Vue Query, um refetch
   igual ao cache devolve a mesma referência e o watch não roda (a escrita recusada ficava na
   tela). Vale também com o refetch falhando (o cache é o último estado confirmado). A Lista usa
   o mesmo caminho pela prop `refresh`. `structuralSharing: false` não resolveria: não cobre o
   refetch que falha e faria todo refetch de fundo (socket, foco) apagar otimismo em voo.
   O painel recebe `applyPatch` como PROP função, não evento: com `key` por tarefa, o J/K
   desmonta o painel com a gravação no ar, e o `emit` de instância desmontada é descartado
   (o rollback nunca chegava ao card). Troca de coluna ou de mês pelo `applyPanelPatch` guarda
   de onde o card saiu (`patchOrigin`): o rollback volta ao MESMO lugar, e o card que foi para
   outro mês volta ao board.
6. **O lozenge do painel no board do mês grava por `PATCH /move`** (fim da coluna nova em Manual,
   lugar da data em Entrega), injetado por `writeStatus`. `PATCH /status` não renumera: o card ia
   para o fim e pulava de volta para a posição antiga no refetch. O `/board` (várias empresas)
   continua no `PATCH /status`.
7. **Alvo de 44px sem empurrar o board:** os botões da toolbar têm 32px de desenho e um `::after`
   que fecha 44px, medido pela caixa de padding (com borda de 1px são 7px). Cabeçalho e toolbar
   ocupam faixas de 44px que se tocam sem se sobrepor; por isso o 1º card fica em 124px do topo da
   área de conteúdo (44 + 44 + 36 do cabeçalho da coluna).
8. **Status em massa vai em SÉRIE; o resto da massa, em paralelo.** Na API, o `move` renumera a
   coluna de origem e a de destino numa transação; dois `PATCH /move` em paralelo saindo da mesma
   coluna travam as mesmas linhas em ordem cruzada e o Postgres aborta um por deadlock. A Lista
   manda um `/move` por vez (fim da coluna, na ordem da tela). Prioridade, responsável, mês e
   exclusão só tocam a própria linha e vão com `Promise.allSettled`, com rollback por item.
   `responsibleUserIds` SUBSTITUI a lista: a massa manda a lista completa de cada tarefa.
9. **Criação inline é POST com `status` MAIS `PATCH /move` para o fim.** A tarefa nasce com
   `position` 0 e a API ordena por `(position, createdAt)`: numa coluna já renumerada ela cairia
   em 2º lugar. As criações vão numa fila (a ordem digitada é a ordem gravada). Os cards
   otimistas (`tmp:*`) moram fora de `tasks`, porque o refetch substitui aquele ref inteiro.
10. **O "+" e o "Criar" do Board abrem o campo inline (`openComposer`); o `openCreateIn` é o
    formulário completo** e é o que o "+" da Lista usa. Não troque um pelo outro.
11. **Agrupado, a ordem de arraste é da coluna do mês inteiro:** cada linha é um grupo do Sortable
    (entre linhas não solta) e o `move-task` leva a ordem visível da CÉLULA, que o
    `resolveDropIndex` traduz pela âncora do vizinho, como no filtro (na ordem Manual).
12. **"Ordem: Entrega" é só apresentação, e é o padrão** (`board-order.ts`, `displayTasks` no
    TasksView). Chave: o dia do prazo pela MESMA leitura do card (`dateOnlyDiffDays`, o que escreve
    "Hoje" e "Atrasada"), crescente, sem data no fim; no empate a prioridade mais alta
    (`priorityLevel`); depois a ordem manual, que é o ÍNDICE na lista (a API manda por
    `position, createdAt`), nunca o campo `position` do card, que fica velho no otimismo. Rotina
    virtual e otimista entram pela data como qualquer card. `tasks` continua na ordem manual do
    servidor; a tela é sempre a mesma conta sobre ele, então eco e refetch não mexem em nada.
    Regras que seguem disso:
    - em Entrega nenhuma lista reordena (`sort: false`); soltar na mesma coluna não grava;
    - todo `PATCH /move` em Entrega (arraste entre colunas, menu e folha "Mover para", lozenge,
      massa da Lista, "Mover todas para Concluído", criação pelo formulário) leva o
      `dueInsertIndex` da coluna INTEIRA, e o card entra no MESMO índice em `tasks`: tela e
      servidor ficam iguais, e quem abre "Manual" encontra o card no lugar da data;
    - na massa, os cards que a Lista já empurrou para a coluna e o servidor ainda não gravou (têm
      `patchOrigin` de outra coluna) ficam fora da conta: num empate eles contariam como "antes"
      e o índice iria um a mais (o roteiro prova com um par empatado);
    - a criação inline continua indo para o fim: ela nasce sem prazo e sem prioridade, e aí o fim
      É o lugar da data. Quem gravar no fim por fora (a ala Marketing) aparece no lugar da data
      na tela; só a ordem manual fica no fim;
    - trocar prazo ou prioridade no painel reordena a tela na hora e NÃO regrava a posição.
    - Roteiro: `scripts/harness/board-entrega-e2e.cjs`.
13. **Ações do dia (spec 09).** O painel grava cada campo pelo `optimisticHandlers`
    (`useActivityDetail.runSave`): o rollback é por inversa só nas chaves tocadas, e o toast "Tentar
    de novo" refaz o campo. Mover no board do mês e no `/board` continua otimista no estado da tela
    (a cópia `tasks` e a store), e o erro usa `optimisticErrorMessage` com "Tentar de novo". Não troque
    a cópia `tasks` por `setQueryData` em `['boards', mês]` (regra 5). **Excluir tarefa é Desfazer
    adiado** (`deleteWithUndo`): o card sai, o `DELETE` sai quando o toast fecha, e `pendingDeletes`
    segura o card fora do `syncFromQuery` até lá; a exclusão em massa da Lista mantém a confirmação.
    A `TaskMoveSheet` é o `BottomSheet` (mantém `.ms__opt`, `data-move-to` e `move-sheet-*`).
    **Comentários novos no card:** `useCommentUnread` uma vez por board (no `/board`,
    `CompanyUnreadSource` por empresa), entregue por `provide(CARD_UNREAD_KEY)`; o rótulo sai de
    `card-unread-label.ts`. **Pré-carregamento:** `companyBoardsQuery(mês)` é a fonte da chave do
    board do mês; a store do workspace grava e lê `WORKSPACE_QUERY_KEY` (`hydrateFromCache`); a
    página cheia começa pelo cache `['activity', id]`. Prova: `scripts/harness/tarefas-instantaneas.test.mjs`.

### Em teste, Revisados e o teste por plataforma

Specs: [board-revisados-sinal-e-dialog.md](../docs/specs/2026/q4/q4-1/board-revisados-sinal-e-dialog.md) (coluna Revisados, bolinha do sinal) e [teste-por-plataforma.md](../docs/specs/2026/q4/q4-1/teste-por-plataforma.md) (checklist Web, iOS, Android).

**Os componentes:**
- `components/tasks/TestSignalDot.vue`: a bolinha do card em Em teste.
- `components/tasks/TestPlatformChecks.vue`: o checklist.
  - variante `card`: a faixa no rodapé do card de Em teste;
  - variante `field`: a linha "Testes" do dialog.
- `features/tasks/test-platforms.ts`: fonte única das três plataformas (ordem, nome e o ícone de `@mdi/js`), do que a tarefa pede (`requiredPlatforms`) e da regra `reviewBlockReason`.
- `features/settings/components/TagTestSettingsCard.vue`: Configurações > Tags, o que cada tag pede de teste.

Os dois controles gravam sozinhos e avisam por evento (`signal`, `checks`); `TasksView`, `BoardView` e o dialog guardam o valor novo.

Cinco regras que não são óbvias:

1. **Revisados só com as plataformas que as TAGS pedem** (dez/2026).
   - Cada tag tem `testPlatforms` (Web, iOS, Android), ajustável em Configurações > Tags (`#tags`). A tarefa pede a UNIÃO das tags dela (`requiredPlatforms`, a mesma conta da API em `src/tag/tag-test-platforms.ts`).
   - Sem tag, ou só com tags que não pedem nada (api, urgente), não há checklist: o card fica sem faixa, o painel diz que não pede teste e Revisados é livre.
   - Tag nova nasce com a sugestão pelo nome (app/mobile -> iOS e Android; web, site, portal, admin, cms, painel, back-office, landing -> Web; ios; android; o resto, nada). A migration `20261201120000_tag_test_platforms` aplicou a mesma regra nas tags que existiam.
   - O painel mostra de onde vem cada teste ("Pedido pelas tags: app (iOS e Android)") com o atalho "Ajustar nas tags"; o formulário de criação diz o que a tarefa vai pedir; a sugestão de tag mostra os ícones.
   - Tag sem o campo (API anterior ao recurso): vale o antigo, as três.
   - A API recusa com 409 no `move` e no `status`, com a frase das que FALTAM entre as pedidas.
   - O front recusa ANTES, sem request, quando o card sai de Em teste com o checklist carregado. Isso vale no board do mês, no agrupado por pessoa, no "Mover para", no `/board`, no dialog e na massa da Lista.
   - Vindo de outra coluna, quem decide é a API.
   - A recusa no `handleMove` é síncrona: o `onEnd` do `KanbanBoard`/`TaskLanes` ressincroniza pela prop e o card volta sozinho.
2. **`testChecks: null` = recurso indisponível** (API sem a migration `20261026120000_activity_test_check`, ou card virtual `rec:`). Nesse caso o checklist some e nada é bloqueado. `[]` = nada marcado. A API manda os checks válidos de TODA tarefa real, em qualquer coluna: o card que entra em Em teste já chega com o checklist.
3. **Retrabalho apaga o teste.** Voltar para A fazer ou Em andamento apaga os checks, e o front limpa SÓ depois da troca confirmada (`checksAfterMove`), para um rollback não sumir com check válido. Revisados e Concluído mantêm os checks como registro.
4. **Ícone de marca vem de `@mdi/js`** (SVG por constante, tree-shaken), desenhado por `PlatformIcon.vue`. O Lucide não tem logo; o `@mdi/font` (classes `mdi-*`) continua proibido em código novo.
5. **`container-type: inline-size` exige largura explícita** em item que não é esticado pelo pai. Sem `width: 100%`, o `.tpf` media 0px dentro do `<dd>` do dialog e cortava o nome de quem testou.

### Agendamento público (estilo Calendly)

Spec: [agendamento-publico.md](../docs/specs/2026/q4/agendamento-publico.md).

```
features/booking/
  BookingView.vue                 /agendamentos (anfitrião): resumo (link, estado, próxima reunião,
                                  números) + abas Reuniões · Tipos · Horários · Página
  booking-time.ts                 fuso só com Intl: instante ↔ data civil, rótulos, lista de fusos
  availability.ts                 validação dos intervalos (mesma regra do servidor)
  styles/booking.css              folha GLOBAL da feature (prefixo bk-): botões, campos, chips,
                                  avisos, fatos da reunião. Painel e páginas públicas usam a mesma
  components/PublicBookingFrame   moldura pública: anfitrião + fatos à esquerda, passo à direita
  components/SlotPicker.vue       calendário do mês + horários do dia (manhã/tarde/noite), no fuso
                                  escolhido; no celular, grade de 3 colunas e "Próximo" fixo no pé
  components/BookingSteps.vue     Horário → Seus dados → Confirmação
  components/BookingAvatar.vue    foto/iniciais de quem está na reunião (NÃO o PersonAvatar)
  components/TimezoneSelect.vue   combobox de fuso com busca (reka)
  components/host/*               painéis do anfitrião
  public/*                        as três páginas sem login
service/booking/booking-service.ts   bookingService (api) + publicBookingService (publicApi)
```

Quatro coisas que não são óbvias:

1. **O servidor fala em instantes UTC; a tela escolhe o fuso.** O convidado vê
   no fuso do navegador dele (trocável e lembrado), o anfitrião configura no
   fuso da página. Nunca `getHours()` de `Date` aqui: é a hora da máquina, o erro
   que faz alguém em Lisboa entrar três horas atrasado.
2. **O mês do calendário é pedido como janela de instantes no fuso do
   CONVIDADO** (`zonedMidnight`). Horário 23:30 de SP aparece no dia seguinte
   para Lisboa, e precisa estar nesse dia.
3. **409 volta ao calendário recarregado; 429 e 503 ficam no formulário.** São
   ações diferentes: horário tomado pede outro horário; limite por e-mail e
   Google fora do ar pedem outra coisa, sem redigitar os dados.
4. **As páginas públicas usam `publicApi`**, sem token: o anfitrião logado que
   testa o próprio link vê exatamente o que o convidado vê, e um 401 nunca o
   manda para o login.
5. **A foto do anfitrião vem da API (`host.avatarUrl`, a do perfil), e o avatar
   é o `BookingAvatar`, não o `PersonAvatar`.** O `PersonAvatar` sem foto
   procura a pessoa no diretório da sessão pelo NOME: um convidado de fora (ou um
   visitante logado no Nevo) sairia com a foto de um homônimo da empresa.
6. **Tema da página pública:** quem nunca escolheu tema no Nevo vê no tema do
   sistema (`prefers-color-scheme`), sem gravar nada; quem escolheu, vê o dele
   (`PublicBookingFrame`).
7. **Cor:** `--accent` puro só no que é ação (botão primário, dia escolhido,
   interruptor). Destaque de conteúdo (dia com horário, horário, selo de duração)
   usa `--accent-soft` e `--accent-ink`.

8. **Rodada Calendly (dez/2026, spec [03-agendamento-calendly.md](../docs/specs/2026/q4/q4-3/central/03-agendamento-calendly.md)).**
   Apoio puro em `booking-calendly.ts` (local, cor do tipo, rótulos, "adicionar
   à agenda", modo incorporado). Componentes novos: `BookingForm` (perguntas,
   telefone, convidados), `AddToCalendar`, e no painel `BookingDetailDialog`,
   `SingleUseLinksDialog`, `ConflictsCard` (teto diário e agendas que contam
   como ocupado) e `EmbedPanel`. Cor do tipo é a chave da paleta de tags
   (`typeColor`), sempre como traço ou bolinha, nunca pintando o texto.
9. **Incorporar:** `?embed=1` (inline: sem moldura, fundo transparente via
   `html.bk-embed`, altura por `postMessage` `nevo-agenda:height`) e
   `?embed=popup` (dentro do popup; Esc manda `nevo-agenda:close`). O script
   público é `public/embed/nevo-agenda.js` (JS puro, só abre `/agendar/` do
   mesmo Nevo e só ouve o iframe que criou). Dentro do iframe, link que sai
   do `/agendar` (gerenciar) abre em aba nova: `/reuniao/*` não é incorporável
   (`vercel.json`). A prévia de link para robôs é uma regra estática do
   `vercel.json`, não middleware (C15 da spec).

Provas no harness: `booking-shot.mjs` (todas as telas com a API de agendamento
simulada no navegador: reunião acontecendo agora, Google recusando, pausada,
horário tomado, remarcar e cancelar; `VP=d1440,m375`, `TALL=1`) e
`booking-real-e2e.mjs` (painel inteiro contra a API real do harness, conferido
no banco; apaga a página no fim). Banco: `wf_bk`. A rodada Calendly tem o
`booking-calendly-e2e.cjs` (ponta a ponta com o Google FALSO,
`fake-google.mjs`, e prints em `prints/booking/`) e o
`booking-og-vercel.test.mjs` (regras da Vercel).

10. **Com o time e Divulgar (dez/2026, spec [06-reuniao-com-o-time.md](../docs/specs/2026/q4/q4-3/central/06-reuniao-com-o-time.md)).** Abas `?tab=time` (abre mesmo sem página) e `?tab=divulgar`. Apoio puro em `team-meeting.ts` (janelas, durações, `rovingIndex` das setas) e `share-kit.ts` (assinatura em tabela com estilo em linha e cores literais, porque vive no e-mail; link `wa.me`). Componentes em `components/team/`, `components/host/SharePanel` e `ShareReminder`, `components/BkSheet` (folha de baixo do celular). Consultas em `composables/useTeamMeetings.ts`, debaixo de `['booking','team']`: o `booking:changed` que a API emite para todos os envolvidos invalida. A busca roda sozinha 250 ms depois do último clique; enquanto a seleção mudou e a busca nova não chegou, a lista fica `inert` (clicar abriria o diálogo com as pessoas da busca anterior). A API só devolve livre ou ocupado, nunca título de compromisso alheio. O lembrete de divulgar some quando `page.sharedAt` existe (todo copiar, QR, assinatura ou WhatsApp chama `useShareKit().markShared`). A mensagem `nevo-agenda:redirect` do embed não leva URL nem dado pessoal (auditoria de 10/12). Avisos `TEAM_MEETING_*` atravessam empresas no sino. Harness: `reuniao-time-e2e.cjs` (Google falso de várias pessoas, `POST /__control/users`) e `share-kit.test.mjs`.

11. **Tela cheia e marca (dez/2026, spec [18-agenda-tela-cheia-e-marca.md](../docs/specs/2026/q4/q4-3/central/18-agenda-tela-cheia-e-marca.md)).**
    - **Moldura:** a `PublicBookingFrame` é celular primeiro. A partir de 1024 px (`.pbf--full`) vira a coluna da marca, presa e da altura da janela (340 px até 1279, 400 px depois), e o passo ocupa o resto (no máximo 1040 px, no meio). Incorporada e popup seguem com a coluna de 320 px a partir de 900 px. Estado de erro (`compact`) é só o recado no meio da tela, sem cartão.
    - **O passo é um contêiner** (`container: bk-step / inline-size`). O `SlotPicker` troca de formato pela largura DELE (`@container bk-step`, estreito abaixo de 560, largo a partir de 820); a lista de tipos é uma lista agrupada só, de até 720 px. Componente novo dentro do passo mede o contêiner, não a janela (a coluna da marca come 340 a 400 px).
    - **Marca:** prop `brand` (o objeto da API: `logoUrl`, `color`, `welcome`, `showPhoto`). A cor vira variáveis presas na raiz `.pbf` por `brandStyle(cor, tema)` (`brand-tokens.ts`, puro, teste em `scripts/harness/brand-tokens.test.mjs`): o texto em cima da cor e a tinta passam 4,5:1 em qualquer cor e nos dois temas. Nunca escreva a cor da marca no `<html>`: o tema do app não muda. O tema da vez vem do `data-theme` do `<html>` (relido pelo `themeVersion`). Popover em portal (fuso) leva a paleta da página (`.bk-pub-layer`), sem a cor da marca.
    - **`brand.showPhoto === false`** tira o avatar (nem as iniciais). Com `host.avatarUrl` nulo e `showPhoto` verdadeiro, a pessoa só não tem foto e as iniciais aparecem.
    - **Painel:** card "Aparência" em `PageSettingsPanel.vue` (testids `brand-*`) e a prévia `host/BookingBrandPreview.vue`, com a paleta da página pública (`.bk-pub-layer`) no tema do painel. Foto e logo gravam na hora (`uploadPagePhoto`, `uploadPageLogo` e os `remove*`, que devolvem o overview e viram o cache por `setQueryData`); cor, nome e descrição no "Salvar" do card (`aria-label="Salvar aparência"`: a tela tem outro "Salvar"). Enviar arquivo não apaga o rascunho dos cards. A prévia é `inert` (link da descrição não recebe foco).
    - **Nome e descrição da agenda:** `brand.title` (`pageTitle`, até 80) aparece sob a pessoa, no `document.title` da lista e no `og:title`. A descrição (`brand.welcome`, coluna `welcomeMessage`, até 1000) é texto puro que o `components/BrandText.ts` desenha com `h()`: `**negrito**` na mesma linha, quebras e links `http(s)` em aba nova (`parseBrandText` em `brand-text.ts`, teste `brand-text.test.mjs`). Nunca `v-html`: quem lê é gente de fora. Quem usa o `BrandText` põe `white-space: pre-line`.
    - **"Na sua agenda"** (`components/AddToCalendar.vue`, regras em `calendar-pick.ts`, teste `calendar-pick.test.mjs`): diz para qual e-mail o convite foi e sugere a agenda pelo domínio. No Gmail, "Conferir no Google Agenda" abre o dia (o link de modelo do Google sai, porque duplicaria o convite que já entrou); Hotmail/Outlook põem o Outlook em destaque; iCloud, o `.ics` como "Calendário da Apple"; e-mail de empresa mostra as quatro iguais (`data-calendar` `google`, `outlook`, `office`, `ics`, e `google-day` no Gmail). O `.ics` tem o UID do convite do Google: importar não duplica.
    - **Link:** todo link do painel sai do `publicUrl` da API (`FRONTEND_URL`, padrão `https://nevo.fluviotec.com`). O `vercel.json` leva `/agendar/*` e `/reuniao/*` de `srhub.vercel.app` para lá (308), menos a agenda incorporada (`?embed=`), porque o script de quem incorporou confere a origem. O `booking-og-vercel.test.mjs` segura a regra.
    - **Prévia do link com logo:** o `og:image` NÃO é a logo, é um JPEG 1200x630 que a API gera no envio (`workflow-api/src/booking/booking-og-image.ts`, bucket público `booking-og`, colunas `ogImageUrl`/`ogImagePath`): sobra em volta cortada, logo centralizada em 760x300, fundo escuro só para logo clara com transparência, até 300 KB. O front não faz nada com isso.
    - **Domínio da volta:** OAuth do Google e das redes e o link de "esqueci minha senha" voltam ao domínio de onde a pessoa pediu (srhub ou nevo, se estiver no CORS; a sessão é por domínio). O Google pega o `Origin` da chamada XHR do `/auth/google/link`: não troque essa chamada por navegação direta, senão a origem some. Links compartilhados ficam sempre no domínio padrão.
    - **Provas:** `booking-marca-e2e.cjs` (API real e storage falso: recusas, WebP com alfa, arquivo que sai do storage, JPEG da prévia, origem no `state` do Google, painel, página pública e larguras, com prints) e os cenários `pub-marca-*` e `pub-empresa-*` do `booking-shot.mjs` (larguras `d1024` e `d1920` novas).
12. **O detalhe da reunião mora na URL** (`/agendamentos?reuniao=<id>`, `features/booking/booking-deeplink.ts`): clicar numa linha grava, fechar tira, id inválido é ignorado e 404 avisa. Para linkar uma reunião de qualquer tela (Hoje, push), use `bookingMeetingLink(id)`.
13. **Visual da página pública (dez/2026, spec [19-agenda-visual.md](../docs/specs/2026/q4/q4-3/central/19-agenda-visual.md)), na linha do iOS e do Notion.**
    - **Paleta própria** em `styles/public-page.css`, presa em `.pbf` (a raiz da moldura) e em `.bk-pub-layer` (o que abre em portal e a prévia do painel). Ela redefine `--surface`, `--text*`, `--border*`, `--accent*` e soma `--pb-side` (coluna e blocos cinza), `--pb-fill`/`--pb-fill-strong` (campo e botão secundário), `--pb-seg` (segmento aceso) e `--pb-ring` (foco). Neutros quentes do Notion; sem cor de marca o acento é o azul da Apple (`#0071e3`). O acento e o tema do app (`ui.accent`, as variáveis no `<html>`) nunca entram na página pública.
    - **Fonte do sistema** (`--pb-font`: SF no Apple, Segoe no Windows), não a Figtree do app.
    - **Peças compartilhadas** (`bk-btn`, `bk-input`, `bk-choice`, `bk-alert`, `bk-fact`) ganham o desenho da página só por `.pbf .bk-*` no mesmo arquivo: o painel do anfitrião continua com o `booking.css` como era. Classe com escopo que precisa vencer o `.pbf .bk-*` sobe a especificidade (`.atc .atc__primary`, `.bf .bf__guests`), porque a ordem entre CSS com escopo e o importado não é garantida.
    - **`brand-tokens.ts` mede a tinta contra as superfícies DESTA paleta** (`SURFACE`, `SIDE`, `TEXT`). Mudou a cor de fundo ou do texto na `public-page.css`, mude lá e no `brand-tokens.test.mjs` juntos.
    - Com a página aberta, o `<html>` ganha `bk-public` (fundo da borda elástica da rolagem na cor da página), com contador de molduras montadas; a incorporada não ganha (o fundo dela é transparente).
    - Tipo de reunião: a cor é um ponto antes do nome (lista e coluna), nunca um traço. Voltar é o chevron do iOS (`bk-back`, cor de ação). Passos: `BookingSteps` é "Passo N de 3" com barra de três segmentos.

### Memória do filtro do board

[`features/tasks/composables/useTaskFilterMemory.ts`](./features/tasks/composables/useTaskFilterMemory.ts) —
o botão **Lembrar filtro** (marcador no fim da toolbar) de `/tasks/:month`. Guarda
pessoas, prioridades, tags, os quatro filtros rápidos, o agrupamento (S6) e a ordem (Entrega ou Manual) em `localStorage` **por
empresa** (`workflow:tasks-filter:v1:<companyId>`; tag de uma empresa aplicada em
outra filtraria para o vazio sem explicação). A busca por texto não é guardada. O
registro antigo (`user` por nome, `priority` único) ainda é lido e convertido.

Cinco regras que não são óbvias:

1. **A presença do registro É o estado ligado.** Não existe um `enabled`
   separado para os dois saírem de sincronia; desligar apaga a chave.
2. **Desligar limpa a tela junto**, não só o registro. Se apenas parasse de
   gravar, a pessoa continuaria olhando um board filtrado depois de dizer que
   não quer mais filtro guardado, e a ação pareceria não ter feito nada.
3. **Link compartilhado ganha do que está guardado.** Quem abre `?tags=cms`
   quer ver o CMS, não o recorte que deixou ligado semana passada. Qualquer
   filtro na URL desliga a restauração naquela visita.
4. **Filtro restaurado fica à vista.** A toolbar não se esconde mais: os chips
   marcados e o "Limpar filtros" mostram o recorte que voltou, e ele também vai
   para a URL. Recorte guardado agindo em silêncio é a receita do "o board está
   vazio, o time parou de trabalhar".
5. **A view é reaproveitada entre `/tasks/:month`.** Trocar de mês por um link sem
   filtro (o menu lateral) com a memória ligada abre o mês com o recorte guardado e
   o leva para a URL; sem isso a URL nova zerava os filtros e a memória gravava o
   zerado. E saindo do board, a URL de outra tela é ignorada (a view ainda está
   montada quando a rota nova chega).

### Tarefas recorrentes — modo API (flag `VITE_RECURRING_API_ENABLED`)

A integração com a API real existe e está **desligada por padrão**
(`RECURRING_API_ENABLED` em `config/feature-flags.ts`). Ligar troca a origem do
dado; a tela não muda.

```
features/tasks/recurring/
  useRecurring.ts               ponto ÚNICO de entrada: escolhe local x API pela flag
  useRecurringApi.ts            modo API (lê do payload do board + lista de rotinas)
  useRecurringTasks.ts          modo LOCAL (localStorage) — continua como plano B
  recurrence-api-mapping.ts     tradução tela ↔ API (funções puras)
  migrate-local-recurrences.ts  sobe as rotinas locais uma vez, por empresa
service/activities/activity-recurrence-service.ts   as 8 rotas
```

Cinco coisas que não são óbvias:

1. **`useRecurring` normaliza os dois modos numa superfície ASSÍNCRONA.** O modo
   local é síncrono e vai envolvido em `Promise.resolve`: custa nada e dá à tela
   um caminho só, em vez de `if (isRemote)` em cada handler.
2. **O colapso do board, no modo API, vale só para os cards VIRTUAIS.** Uma
   ocorrência materializada é `Activity` comum e já vem nas colunas — esconder
   tarefa real seria esconder trabalho de alguém.
3. **Arrastar card virtual cai no caminho normal de propósito.**
   `PATCH /activity/:id/move` aceita o id `rec:<regra>:<data>` e materializa na
   mesma transação. Depois do sucesso é obrigatório refetch: o card trocou de
   identidade (`rec:…` virou cuid) e sem isso o próximo arraste tentaria
   materializar de novo.
4. **Renomear um card de rotina edita a REGRA, não a ocorrência.** `PATCH
   /activity/rec:…` funcionaria, mas materializaria e renomearia só aquele dia —
   o oposto do que a pessoa pediu.
5. **`month-key.ts` continua existindo como rede de segurança.** O board agora
   manda `from`/`to`/`monthNumber` e a heurística não é mais usada quando eles
   vêm; ela cobre o backend que ainda não tem esse commit. É o último arquivo a
   sair, não o primeiro.

A migração (`migrate-local-recurrences.ts`) **nunca apaga o registro local** —
nem depois de migrar. A marca de "já migrei" vive numa chave separada
(`workflow:recurring:migrated:v1:<companyId>`), justamente para o original
continuar sendo backup. Tags e responsáveis **não** vão junto: no modo local
eram nomes soltos, sem id de membro ou de tag, e vínculo errado numa rotina é
copiado para toda ocorrência futura.

### Tarefas recorrentes — modo LOCAL (o plano B)

- [tarefas-recorrentes-backend-contract.md](../docs/specs/tarefas-recorrentes-backend-contract.md) —
  o contrato: modelo de dados, algoritmo de expansão com vetores de teste,
  endpoints e as duas mudanças pedidas em `POST /activity` e `PATCH /activity/:id`
- [tarefas-recorrentes-handoff-backend.md](../docs/specs/tarefas-recorrentes-handoff-backend.md) —
  o delta: o que o front faz hoje (colapso do board, dívida, persistência), o
  que isso pede do backend além do contrato e o mapeamento campo a campo

**Não existe tela de recorrentes.** Recorrência é um CAMPO da tarefa e vive
inteira dentro de `/tasks/:month`: o campo "Repetição" no `TaskForm`, os cards
gerados no board do mês, a aba **Agenda** e o diálogo **Recorrentes** do header.
Uma rota própria existiu por uma rodada e foi removida — ela criava dois lugares
para procurar a mesma tarefa (o board com os cards, a tela com as regras), que é
o problema que a feature deveria resolver, não criar.

**Nenhuma requisição de recorrência sai para o servidor**; o estado é gravado em
`localStorage` **por empresa** (`workflow:recurring:v1:<companyId>`, via
`safeStorage`), então sobrevive ao F5 e não vaza de uma empresa para outra. Não
sincroniza entre navegadores — é protótipo. A tarefa AVULSA continua indo pela
API real. A versão na chave existe para o payload poder ser descartado sem
cerimônia quando a API chegar.

```
features/tasks/recurring/
  recurrence-types.ts     modelo x ocorrência x exceção + id `rec:<modelo>:<data>`
  recurrence-engine.ts    funções PURAS de data ('YYYY-MM-DD', aritmética em UTC)
  month-key.ts            monthId (uuid) → 'YYYY-MM'; some quando o backend existir
  current-day.ts          o "hoje" reativo do board (vira sozinho na meia-noite)
  recurring-mock.ts       sementes de DEMO — não carregadas (ver nota no fim)
  useRecurringTasks.ts    store do protótipo; vira o composable de Vue Query quando a API existir
  components/             RecurrenceRuleEditor (dentro do TaskForm),
                          RecurrenceManagerDialog, RecurringAgenda,
                          RecurringTemplateCard
```

Oito decisões que estruturam tudo:

1. **Ocorrência é derivada, nunca materializada.** As datas saem de
   `expandRule` a cada render; só o que a pessoa mudou em UMA data vira
   registro (`overrides`, chaveado por `rec:<modelo>:<data>`). Materializar
   "toda segunda, para sempre" por antecedência traria de volta exatamente o
   trabalho manual de virada de mês que a feature existe para matar.
2. **O mês é derivado do prazo.** Não existe campo de mês no formulário: mudar
   a data leva a tarefa para o mês da data (`dateInMonth`). Mês E data
   separados é a chance de os dois discordarem.
3. **Status inicial é campo da criação** (`initialStatus`). Tarefa nem sempre
   nasce em "A fazer"; as fixas do mês nascem em "Em teste". Na tarefa avulsa
   isso vira `POST /activity` + `PATCH /activity/:id/move`, porque a API cria
   sempre em `TODO` — a §10.1 do contrato pede `status` no POST para virar uma
   requisição só.
4. **Recorrente e avulsa são o mesmo objeto** (`frequency: 'once'`): um
   formulário só, e virar uma na outra é trocar um campo.
5. **O prefixo `rec:` no id é o que separa os dois mundos** dentro do board.
   `isOccurrenceId` decide, em cada escrita, se ela vai para a API ou para o
   store do protótipo. Arrastar um card gerado muda só aquele dia; renomear
   muda o MODELO (o título é dele); excluir dispensa a data e a regra continua.
6. **O board mostra UMA linha por regra** (`boardOccurrences`), não as datas
   todas. O board é a superfície do MÊS, mas uma rotina diária é coisa do DIA:
   despejar as 22 datas de "todo dia útil" numa coluna trata a repetição como
   22 tarefas diferentes — o trabalho manual que a feature existe para matar,
   só que gerado sozinho. Entram a ocorrência **corrente** (hoje → a próxima →
   a última) e as **tocadas que continuam abertas** (arrastadas e não
   terminadas — sem elas, começar a de segunda e voltar na quarta faria o
   trabalho em andamento sumir do quadro). O resto vira o contador
   `hiddenInMonth`, que o card mostra como "+N no mês" e leva para a Agenda.
   O mês por dia é a **Agenda**; o board é o que está pedindo algo agora.
   O critério: **o quadro não engorda porque a regra repete, só porque a
   pessoa atrasou.**
7. **Atrasar é NÚMERO, nunca card novo** (`overdueInMonth`). Colapsar o board
   tinha um efeito colateral perverso: quem ignorava a rotina a semana toda
   via um quadro tão limpo quanto quem estava em dia. O card corrente carrega
   um chip âmbar "N atrasadas" — as datas escondidas que já venceram e ninguém
   tocou. Conta só o que está FORA do quadro (o card em tela já pinta o próprio
   prazo vencido de vermelho) e some quando a data é dispensada ou concluída.
8. **O "hoje" do board é reativo** (`current-day.ts`), não `today()` direto no
   computed. Função pura não é dependência do Vue: uma aba aberta durante a
   madrugada continuava mostrando o card de ontem até o F5. Revalida no foco da
   aba e num timeout até a meia-noite (aba visível a noite toda nunca recebe
   foco). O motor de datas segue puro e sem Vue — quem precisa de reatividade
   importa de `current-day.ts`.
7. **A Agenda recebe as dispensadas, o board não.** `monthOccurrences` inclui
   `skipped`; é ele que a Agenda desenha apagado com o botão de trazer de
   volta. Filtrar na origem (como era antes) transformava "dispensar esta
   segunda" numa ação sem desfazer: o card sumia e não sobrava nada em tela
   para clicar.

As sementes de `recurring-mock.ts` **não são carregadas**. Elas já foram o
estado inicial e o resultado era um board real poluído — só a diária gerava 18
cards, ao lado de atividades de verdade e com responsáveis que não existem na
empresa. Para demonstrar a feature com o quadro cheio, hidrate o store com
`MOCK_TEMPLATES` de propósito.

Aritmética de data sempre em UTC (`dateOnlyToUtc`), nunca `new Date('2026-09-01')`
em fuso local: em UTC-3 o construtor local faz o dia RECUAR e uma regra "toda
segunda" passa a cuspir domingos. É a mesma convenção de `utils/date.ts`.

### Tarefa: tags, arquivos e documentos

Spec: [tasks-tags-arquivos-markdown.md](../docs/specs/2026/q3/q3-2/tasks-tags-arquivos-markdown.md).

```
features/tasks/
  (o antigo attachment-kind.ts foi promovido para @/utils/file-kind pela spec do Drive)
  components/
    TaskAttachments.vue     DONO ÚNICO do markup de anexo (lista/grade, dropzone, progresso)
                            (o viewer virou components/ui/FileViewer.vue, compartilhado)
    TaskDocs.vue            lista lateral de documentos + leitor/editor
    MarkdownDocEditor.vue   textarea mono + preview (renderMarkdown)
    InheritedDocs.vue       "Do módulo": documentos do pai, somente leitura
  composables/useActivityDocs.ts   conteúdo sob demanda + autosave com guarda anti-laço
  styles/task-content.css   (a prosa do documento virou src/styles/markdown-doc.css,
                            compartilhada com o FileViewer do design system)
```

Três coisas que não são óbvias e custam caro se forem esquecidas:

1. **Conteúdo de documento nunca entra em payload de lista.** O board e o `GET /activity/:id` trazem só metadados e `_count`; o markdown vem por `GET /activity/doc/:id`. Incluir o conteúdo no board multiplica specs de dezenas de KB pelos cards do mês.
2. **O editor de documento é textarea, não TipTap, de propósito.** O valor do campo é ser markdown fiel para levar ao agente; o round-trip por HTML é lossy. Todo render passa por `renderMarkdown` (marked + DOMPurify).
3. **Tag não é excluída, nunca.** Tirar a tag da tarefa apaga o vínculo (`PATCH /activity/:id` com `tagIds`), não a tag. A API não tem rota de delete, e isso é a regra, não uma lacuna. Por isso o slug é normalizado (sem acento, sem caixa, sem espaço sobrando) com unicidade no banco: duplicata que entra fica para sempre.

**`.md` tem dois destinos e quem escolhe é o usuário** (spec [tasks-markdown-anexo-ou-documento.md](../docs/specs/2026/q3/q3-2/tasks-markdown-anexo-ou-documento.md)): documento (legível, herdado, copiável cru) ou anexo (arquivo na lista). Onde a pergunta aparece:

- **Criação** (`TaskForm`): cada `.md` escolhido vira uma linha com o seletor `Documento | Anexo`. O primeiro do lote assume Documento só se o campo ainda estiver vazio.
- **Tarefa existente** (`TaskAttachments`): arrastar/escolher um `.md` abre o diálogo de destino antes de qualquer upload. Os arquivos comuns do mesmo lote sobem na hora, sem esperar a resposta.
- **Seção Documentos** (`TaskDocs`): "Subir .md" não pergunta nada — quem entra por ali já escolheu documento.

No servidor, `POST /activity/:id/attachment` **continua recusando `.md` com 400** a menos que o multipart traga o campo `asFile=true`. A declaração é o que impede um cliente que desconhece a bifurcação de criar anexo `.md` por acidente; a regra vive em `common/upload-rules.ts` (com testes) e nada além dela mudou (10 MB, denylist de executável).

Anexo `.md` é legível: o `FileViewer` baixa o texto e renderiza por `renderMarkdown`. Sem isso, escolher "anexo" devolveria um link opaco.

**Print colado vira anexo** (`utils/clipboard-files.ts`, `composables/usePasteFiles.ts`, botão `components/ui/PasteImageButton.vue`):

- **Onde:** na criação (`TaskForm`, Ctrl+V em qualquer ponto do formulário e o botão "Colar print" ao lado do seletor, com miniatura) e na tarefa existente (`TaskAttachments`, Ctrl+V em qualquer lugar da tarefa e o mesmo botão na área de anexos). O print chega como "Captura <data hora>.png".
- **Na descrição também:** a descrição não aceita imagem (a allowlist do servidor barra `<img>`), então o editor (`useTaskDescriptionEditor`, `handlePaste`) não cola nada e o campo, marcado com `data-paste-files="attach"`, entrega o print para o `usePasteFiles` virar anexo.
- **Texto ganha de imagem num campo de texto:** células do Excel e trechos do Word vêm com texto E uma imagem deles; com o foco num campo de texto e texto junto, cola o texto (`attachableFromPaste`). Print de tela vem só com a imagem e anexa de qualquer lugar.
- **Um destino só:** com `root`, o `usePasteFiles` só recebe dentro do diálogo modal da frente (antes, com o modal da subtarefa aberto, o print subia na subtarefa E na tarefa de trás). O `TaskForm` trata o paste na fase de captura e para o evento, para a tarefa aberta atrás do diálogo de criação não levar o mesmo print.
- Prova: `scripts/harness/paste-print-e2e.mjs` (API real do harness + fake-storage).

### Sub-components de Variables (F3)

Em [`features/companies/components/`](./features/companies/components/):

- `VariablesToolbar.vue` — busca + filtro por tipo + sort + view toggle + export dropdown
- `VariablesList.vue` + `VariableRow.vue` — tabela densa (view default)
- `VariablesGrid.vue` — view em cards (opcional via toggle)
- `VariableDrawer.vue`: painel lateral 480px (Teleport para o body, z 4500; dentro do `main` ele ficava atrás da topbar e da tab bar) com edit inline + tabs (Campos / Histórico, de `GET /company-variable/:id/history`)
- `VariableCreateDialog.vue`: modal rápido de criação
- `VariableFieldInput.vue`: linha key/value/type com copy, Revelar SECRET (30s auto-hide), open URL
- `VariableTypeChip.vue`: chip colorido por tipo (TEXT/URL/SECRET)
- `useEnvExport.ts`: composable que gera `.env` a partir de variáveis (`KEY=value` com prefixo automático)

**Cofre (nov/2026):** a API devolve todo SECRET mascarado (`value: null`, `masked: true`, `hint` com os 2 últimos quando o valor tem 10+ caracteres). O valor só vem por `POST /company-variable/:id/reveal` (e `POST /company-variable/reveal` em lote, que o `.env` usa), e cada revelação vira um `FeedEvent` `secret_revealed` antes da resposta. Três regras: o valor revelado mora só na memória do drawer e some em 30 s ou ao fechar; o PATCH manda só o que mudou, e SECRET que ninguém digitou vai SEM `value` (com `originalKey`), para a API manter o guardado; copiar um segredo mascarado usa `utils/clipboard.ts` (`ClipboardItem` com Promise, senão o Safari recusa o `writeText` depois do `await`). Quem pode revelar: `SECRET_REVEAL_MIN_ROLE` em `workflow-api/src/company-variable/secret-policy.ts`.

Atalhos globais na página Variables: `/` (foca busca), `N` (abre criação), `Esc` (fecha drawer).

## Convenções

### Organização

- Tudo por feature em `features/<feature>/`. Sub-components da feature em `features/<feature>/components/`.
- Componentes globais em `components/`. Primitives reutilizáveis em `components/ui/`.
- Plumbing do shell em `core/components/shells/`.

### Nomenclatura

- Componentes em PascalCase. Composables em `useX.ts`. Stores em `xStores.ts`.

### State

- Preferências de UI → `uiStore` via `useUiPreferences`.
- Dados de auth/company → `authStores.ts`, `workspaceStores.ts`.
- Dados remotos → Vue Query (`composables/useX.ts`).

### Boundaries

- `rgb(var(--v-theme-X))` — só use para compor com estilos internos do Vuetify (quando um componente Vuetify toca `color` prop). Para estilo próprio, sempre tokens `var(--text)` / `var(--surface)` etc.
- Componentes shared dos shells **não devem** importar de `features/*`. Features podem importar de `components/`, `components/ui/`, `composables/`, `stores/`.
- **Conteúdo de rota não cobre a topbar por `z-index`.** A view renderiza dentro do `main` do shell, que cria contexto de empilhamento próprio: nenhum `z-index` de dentro passa por cima do chrome do shell. Para overlay de tela cheia (modo imersivo, viewer), use `Teleport to="body"` — funciona igual nas três variantes de shell sem que a feature precise conhecê-las. Ver `features/notes/NoteEditorView.vue`.

## Como adicionar uma feature nova

1. Crie `features/<nome>/<Nome>View.vue`.
2. Registre a rota em [`router/index.ts`](./router/index.ts).
3. Adicione UMA entrada no catálogo [`config/nav-catalog.ts`](./config/nav-catalog.ts) (`id` estável, `title`, `icon`, `to`, `group`, `modes` em que aparece por padrão, `can` com a regra de acesso, `keywords` para o Ctrl K). Menu lateral de todas as molduras, barra do celular, folha "Mais", lançador, Ctrl K, menu do Modo XP e breadcrumb leem o catálogo: não existe mais lista para copiar. Ver **Modos e menu** abaixo.
4. Use tokens e lucide icons desde o início.
5. Atualize a tabela de features nesta doc.

## Como adicionar uma variante de shell nova

1. Crie `core/components/shells/XShell.vue` com `shared/*` e `useAppMode()`: menu = `app.menu`, menu completo = `app.allMenu`, marca = `app.brand`. Nunca copie lista de ferramentas.
2. No topo, `ModeSwitcher` (segmentado; `fill` numa coluna estreita, `variant="compact"` em tela pequena) e `AppLauncher`; no conteúdo, `<ModeWelcome />` antes do `<slot />`.
3. Se desenhar o menu da ala na lateral, forneça `SHELL_DRAWS_MARKETING_MENU` (`features/modes/shell-menu.ts`).
4. Adicione o valor em `ShellVariant` (`plugins/tokens.ts`), a opção no `SettingsView.vue` e o caso no `ActiveShell` do `AppShell.vue`.
5. Rode `nav-catalog.test.mjs` e `modos-e2e.cjs` (a parte `focus` mostra como conferir uma moldura).
