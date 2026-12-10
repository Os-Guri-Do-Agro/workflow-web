/**
 * Endereço de uma reunião específica (spec central/03, C21):
 * `/agendamentos?reuniao=<id do agendamento>` abre a aba Reuniões com o
 * detalhe dela por cima. É o "Abrir" do Hoje e o "Próxima reunião" do resumo.
 *
 * Puro (sem Vue nem rede): o Hoje e o painel importam daqui sem puxar a tela.
 */

/** Nome do parâmetro na URL. */
export const MEETING_PARAM = 'reuniao'

/** Id aceito na URL: o cuid/uuid do banco; nada de texto livre na chave. */
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

type QueryValue = string | null | undefined | Array<string | null>

/** O id da reunião pedida na URL, ou `null` (ausente, vazio ou malformado). */
export function meetingIdFrom(query: Record<string, QueryValue | unknown>): string | null {
  const raw = query[MEETING_PARAM]
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') return null
  const id = value.trim()
  return ID_RE.test(id) ? id : null
}

/** Rota do detalhe da reunião, pronta para o `:to` de um `RouterLink`. */
export function bookingMeetingLink(id: string): { path: string; query: Record<string, string> } {
  return { path: '/agendamentos', query: { [MEETING_PARAM]: id } }
}

/**
 * Procura a reunião nas listas que já estão no cache do Vue Query (as
 * "próximas" do resumo, as páginas da busca), para abrir o detalhe na hora,
 * sem esperar a rede. Aceita os dois formatos de lista: `T[]` e `{ items: T[] }`.
 */
export function findCachedBooking<T extends { id: string }>(
  entries: ReadonlyArray<readonly [unknown, unknown]>,
  id: string,
): T | null {
  for (const [, data] of entries) {
    const list: unknown = Array.isArray(data)
      ? data
      : data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)
        ? (data as { items: unknown[] }).items
        : null
    if (!Array.isArray(list)) continue
    for (const row of list) {
      if (row && typeof row === 'object' && (row as { id?: unknown }).id === id) return row as T
    }
  }
  return null
}
