/**
 * Kit de divulgação do link de agendamento (spec central/06, K1 e K3).
 * Funções PURAS: montam a assinatura de e-mail (HTML e texto) e o link do
 * WhatsApp. Testadas em `scripts/harness/share-kit.test.mjs`.
 *
 * Por que a assinatura é uma TABELA com estilo em linha: é o único HTML que o
 * editor de assinatura do Gmail e o do Outlook preservam ao colar (eles
 * descartam `<style>`, classes, flex e variáveis CSS). Pelo mesmo motivo as
 * cores são literais aqui: a assinatura vive no e-mail de quem recebe, fora
 * do tema do Nevo.
 */

export const SIGNATURE_LABEL = 'Agendar uma conversa'
export const WHATSAPP_MAX = 1000

/** Cores da assinatura (texto, texto secundário, link): legíveis em fundo branco. */
const INK = 'rgb(17, 24, 39)'
const MUTED = 'rgb(75, 85, 99)'
const LINK = 'rgb(37, 99, 235)'
const FONT = 'Arial, Helvetica, sans-serif'

/** Escape para texto e atributo em HTML (`&`, `<`, `>`, aspas e apóstrofo). */
export function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
}

/** Só http(s), sem usuário e senha. Qualquer outra coisa vira null. */
export function safeHttpUrl(raw: string | null | undefined): string | null {
  const text = (raw ?? '').trim()
  if (!text) return null
  try {
    const url = new URL(text)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

/** Foto da assinatura: só https (e-mail não carrega caminho relativo nem http misto). */
export function safePhotoUrl(raw: string | null | undefined): string | null {
  const url = safeHttpUrl(raw)
  return url && url.startsWith('https://') ? url : null
}

export interface SignatureInput {
  name: string
  headline?: string | null
  url: string
  photoUrl?: string | null
  label?: string
}

/**
 * HTML da assinatura: foto (64 px, se houver https), nome, frase e o link
 * "Agendar uma conversa". Todo texto da pessoa vai escapado. Sem link http(s)
 * válido, devolve string vazia (nada para colar).
 */
export function signatureHtml(input: SignatureInput): string {
  const url = safeHttpUrl(input.url)
  if (!url) return ''
  const name = escapeHtml(input.name.trim() || 'Agenda')
  const headline = input.headline?.trim() ? escapeHtml(input.headline.trim()) : ''
  const label = escapeHtml(input.label?.trim() || SIGNATURE_LABEL)
  const photo = safePhotoUrl(input.photoUrl)
  const href = escapeHtml(url)

  const photoCell = photo
    ? `<td style="padding:0 12px 0 0;vertical-align:middle;">` +
      `<img src="${escapeHtml(photo)}" width="64" height="64" alt="${name}" ` +
      `style="display:block;width:64px;height:64px;border:0;border-radius:50%;" />` +
      `</td>`
    : ''
  const headlineLine = headline
    ? `<div style="font-size:13px;line-height:1.4;color:${MUTED};">${headline}</div>`
    : ''
  return (
    `<table cellpadding="0" cellspacing="0" border="0" role="presentation" ` +
    `style="border-collapse:collapse;font-family:${FONT};">` +
    `<tr>${photoCell}` +
    `<td style="vertical-align:middle;">` +
    `<div style="font-size:14px;line-height:1.3;font-weight:bold;color:${INK};">${name}</div>` +
    headlineLine +
    `<div style="padding-top:6px;font-size:13px;line-height:1.4;">` +
    `<a href="${href}" target="_blank" style="color:${LINK};font-weight:bold;text-decoration:underline;">${label}</a>` +
    `</div>` +
    `</td></tr></table>`
  )
}

/** Texto puro da assinatura (cliente que não aceita HTML). */
export function signatureText(input: SignatureInput): string {
  const url = safeHttpUrl(input.url)
  if (!url) return ''
  return [
    input.name.trim(),
    input.headline?.trim() || null,
    `${input.label?.trim() || SIGNATURE_LABEL}: ${url}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/** Mensagem pronta do WhatsApp (editável na tela). */
export function defaultWhatsappMessage(url: string, typeTitle?: string | null): string {
  const what = typeTitle?.trim() ? ` (${typeTitle.trim()})` : ''
  return `Oi! Para marcarmos uma conversa${what}, escolha o melhor horário direto na minha agenda: ${url}`
}

/**
 * `https://wa.me/?text=...` com a mensagem codificada (abre o WhatsApp com o
 * texto pronto e a pessoa escolhe o contato). Texto longo é cortado.
 */
export function whatsappLink(message: string): string {
  const text = message.trim().slice(0, WHATSAPP_MAX)
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}
