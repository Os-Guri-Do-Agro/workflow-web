import type { ModeId, NavFinanceAccess } from '@/config/nav-catalog'

/**
 * Texto das boas-vindas da primeira vez em cada modo (spec central/01 v1.1,
 * M17): duas linhas do que o modo tem e de como chegar ao resto. Função PURA
 * (testada em `scripts/harness/nav-catalog.test.mjs`), sem travessão.
 */

export interface WelcomeCopy {
  title: string
  lines: [string, string]
}

export interface WelcomeContext {
  /** Acesso ao financeiro (o texto do modo Financeiro muda com o papel). */
  finance: NavFinanceAccess | null
  /** Rótulo do atalho de um modo ("Alt+1", "⌥1"); `null` no celular (sem teclado, sem atalho no texto). */
  hotkey: ((mode: ModeId) => string) | null
}

/** " (Alt+0)" quando há teclado; nada no celular. */
function keyHint(ctx: WelcomeContext, mode: ModeId): string {
  return ctx.hotkey ? ` (${ctx.hotkey(mode)})` : ''
}

function financeLine(fin: NavFinanceAccess | null): string {
  if (fin?.manager) return 'O dinheiro da empresa: lançamentos, recorrentes, orçamento e as notas da equipe para conferir e pagar.'
  if (fin?.hasRole) return 'O dinheiro da empresa: lançamentos, recorrentes, orçamento e o resumo do ano.'
  if (fin?.marketing) return 'O financeiro da ala Marketing: o que a ala gasta e recebe em campanhas, gráfica e ativações.'
  return 'Os lançamentos, as contas e as notas fiscais da empresa.'
}

export function welcomeCopy(mode: ModeId, ctx: WelcomeContext): WelcomeCopy {
  if (mode === 'marketing') {
    return {
      title: 'Você está no Nevo Marketing',
      lines: [
        'Aqui o menu é o da ala: Aprovações, Calendário, Acervo e o resto da produção.',
        'Quer o Board junto? Abra o outro modo em nova aba pelo seletor do topo e deixe os dois lado a lado.',
      ],
    }
  }
  if (mode === 'finance') {
    return {
      title: 'Você está no modo Financeiro',
      lines: [financeLine(ctx.finance), 'Uma ferramenta de outro modo que você usa sempre dá para fixar aqui pelo lançador.'],
    }
  }
  if (mode === 'all') {
    return {
      title: 'Você está no modo Tudo',
      lines: [
        'Todas as ferramentas no menu, como antes.',
        `Quer um menu mais curto? Troque para o Board no topo${keyHint(ctx, 'board')} e fixe só o que usa.`,
      ],
    }
  }
  return {
    title: 'Você está no modo Board',
    lines: [
      'O menu mostra o trabalho do dia: tarefas, roadmap, tempo, notas e agendamentos.',
      `Usa Variáveis ou QR Codes toda hora? Fixe pelo lançador ou troque para o modo Tudo${keyHint(ctx, 'all')}.`,
    ],
  }
}
