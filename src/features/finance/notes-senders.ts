import type { NoteSender } from '@/service/finance/finance-types'
import { monthLabel, plural } from './finance-labels'

/**
 * O quadro "Notas de <mês>" quando a lista de esperadas vem vazia ou curta
 * (spec central/15, C6). As esperadas só levam quem ACEITOU o combinado e já
 * está na cobrança (auditoria M2). Antes, sem esperadas, a tela dizia "Ninguém
 * está marcado como envia nota" mesmo com gente marcada esperando o aceite.
 * Aqui sai a verdade: quantas pessoas estão marcadas, quem aguarda o aceite e
 * quem só começa a enviar depois da competência da tela.
 */
export interface SendersSummary {
  /** Marcadas como "envia nota" (sem quem recusou). */
  marked: number
  /** Esperando o aceite do combinado: nada é cobrado delas ainda. */
  pending: NoteSender[]
  /** Aceitaram, mas a cobrança começa depois desta competência. */
  later: NoteSender[]
}

export function sendersSummary(senders: readonly NoteSender[], competence: string): SendersSummary {
  const live = senders.filter((s) => s.state !== 'declined')
  return {
    marked: live.length,
    pending: live.filter((s) => s.state === 'pending'),
    later: live.filter((s) => s.state === 'accepted' && !!s.start && s.start > competence),
  }
}

/** "Ana", "Ana e Luis", "Ana, Bia e Luis", "Ana, Bia, Caio e mais 2". */
export function namesText(list: readonly { name: string }[], max = 3): string {
  const names = [...new Set(list.map((p) => p.name))]
  if (names.length <= 1) return names[0] ?? ''
  if (names.length <= max) return `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}`
  return `${names.slice(0, max).join(', ')} e mais ${names.length - max}`
}

function waitingText(pending: readonly NoteSender[]): string {
  return `${namesText(pending)} ${pending.length === 1 ? 'aguarda' : 'aguardam'} o aceite do combinado`
}

function laterText(later: readonly NoteSender[]): string[] {
  const byStart = new Map<string, NoteSender[]>()
  for (const s of later) byStart.set(s.start!, [...(byStart.get(s.start!) ?? []), s])
  return [...byStart.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, list]) => `${namesText(list)} ${list.length === 1 ? 'começa' : 'começam'} a enviar em ${monthLabel(start)}`)
}

/** A frase do quadro sem nenhuma nota esperada na competência. */
export function noExpectedText(s: SendersSummary, competence: string): string {
  if (!s.marked) return 'Ninguém está marcado como "envia nota" nestas empresas.'
  const head = `${plural(s.marked, 'pessoa está marcada', 'pessoas estão marcadas')} como "envia nota", mas nenhuma nota de ${monthLabel(competence)} é esperada`
  const parts = [...(s.pending.length ? [waitingText(s.pending)] : []), ...laterText(s.later)]
  return parts.length ? `${head}: ${parts.join('; ')}.` : `${head}.`
}

/** Linha extra quando há esperadas E gente esperando o aceite (a nota dela ainda não conta). */
export function pendingNoteText(s: SendersSummary): string | null {
  if (!s.pending.length) return null
  return `${waitingText(s.pending)}: a nota só passa a contar depois do aceite.`
}

/** A empresa a abrir na Equipe: a de quem pede ação primeiro (aceite), senão a de quem começa depois. */
export function teamCompanyOf(s: SendersSummary): string | null {
  return (s.pending[0] ?? s.later[0])?.companyId ?? null
}
