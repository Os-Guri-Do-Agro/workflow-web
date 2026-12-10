import type { InjectionKey, Ref } from 'vue'

/**
 * A moldura está desenhando o menu da ala Marketing na lateral (desktop, modo
 * Marketing: CommandShell e FocusShell). O `MarketingLayout` lê para esconder
 * a fita de abas e os atalhos do cabeçalho, que viraram o menu (spec
 * central/01, M9). Quem não fornece (celular, MarketingOnlyShell, Canvas)
 * fica com a fita como sempre.
 */
export const SHELL_DRAWS_MARKETING_MENU: InjectionKey<Ref<boolean>> = Symbol('shell-draws-marketing-menu')
