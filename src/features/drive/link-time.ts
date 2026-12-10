/**
 * Regras de tempo do Drive, puras (sem Vue, sem rede), para dar teste em Node:
 * validade da URL assinada da capa e prazo do link público.
 */

/**
 * A URL assinada da capa vale 1 h na API (`DRIVE_URL_TTL_PREVIEW_SEC`). Uma URL
 * renovada aqui passa a ser tratada como velha aos 50 min: a próxima montagem
 * do card volta para a da listagem (que o Vue Query refaz) ou renova de novo,
 * em vez de apontar para um endereço que vai expirar no meio da tela.
 */
export const PREVIEW_URL_FRESH_MS = 50 * 60 * 1000

export function isPreviewFresh(signedAt: number, now: number): boolean {
  return now - signedAt < PREVIEW_URL_FRESH_MS
}

export interface ShareExpiry {
  /** Prazo vencido: o link já não baixa e não pode aparecer como ativo. */
  expired: boolean
  /** "Sem prazo", "Expira em 17/12 às 14:30" ou "Expirou em 03/12 às 10:00". */
  label: string
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** "17/12 às 14:30"; com o ano quando não é o corrente ("17/12/2027 às 14:30"). */
export function dayAndTime(date: Date, now: Date): string {
  const day = `${pad(date.getDate())}/${pad(date.getMonth() + 1)}`
  const year = date.getFullYear() === now.getFullYear() ? '' : `/${date.getFullYear()}`
  return `${day}${year} às ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function shareExpiry(expiresAt: string | null | undefined, now: Date): ShareExpiry {
  if (!expiresAt) return { expired: false, label: 'Sem prazo' }
  const date = new Date(expiresAt)
  if (Number.isNaN(date.getTime())) return { expired: false, label: 'Sem prazo' }
  // Mesma regra da API (`expiresAt < agora` recusa): no instante exato ainda vale.
  const expired = date.getTime() < now.getTime()
  return {
    expired,
    label: `${expired ? 'Expirou em' : 'Expira em'} ${dayAndTime(date, now)}`,
  }
}
