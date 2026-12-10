import { shallowReactive } from 'vue'
import { apiBaseUrl } from '@/service/api'
import driveService from '@/service/drive/drive-service'
import { safeStorage } from '@/utils/safe-storage'

/**
 * Revogar link público com "Desfazer" (spec central/09, X3; central/08, D14).
 *
 * O link some da lista na hora e a revogação só vai ao servidor quando o toast
 * fecha sem Desfazer (modo adiado do `undoToast`). Nesses 6 s nada mudou no
 * servidor, por isso dá para voltar atrás sem rota de "desrevogar".
 *
 * `pendingRevokes` vive no módulo para o link continuar escondido se a pessoa
 * fechar e abrir o compartilhamento do mesmo arquivo antes do toast fechar (a
 * API ainda o devolveria como ativo).
 */
export const pendingRevokes = shallowReactive(new Set<string>())

/**
 * DELETE com `keepalive`: o toast adiado grava também quando a aba fecha
 * (`pagehide`), e só o `fetch` com `keepalive` sobrevive ao fechamento. Sem a
 * URL da API configurada, cai no cliente de sempre.
 */
export async function revokeShareNow(fileId: string, linkId: string): Promise<void> {
  const base = apiBaseUrl()
  if (!base) {
    await driveService.revokeShare(fileId, linkId)
    return
  }
  const headers: Record<string, string> = {}
  const token = safeStorage.getItem('token')
  const company = safeStorage.getItem('activeCompany')
  if (token) headers.Authorization = `Bearer ${token}`
  if (company) headers['x-company-id'] = company
  const response = await fetch(
    `${base}/drive/files/${encodeURIComponent(fileId)}/share/${encodeURIComponent(linkId)}`,
    { method: 'DELETE', keepalive: true, headers },
  )
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}
