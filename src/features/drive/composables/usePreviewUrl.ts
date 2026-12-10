import { shallowReactive } from 'vue'
import driveService from '@/service/drive/drive-service'
import { isPreviewFresh } from '@/features/drive/link-time'

/**
 * URL da capa que se renova sozinha (spec central/08, D14).
 *
 * A listagem traz `previewUrl` assinada por 1 h. Card montado depois disso
 * (aba aberta a tarde toda, voltar para uma pasta que estava no cache) pedia a
 * URL vencida e mostrava a imagem quebrada. Aqui:
 *
 * - `previewUrlFor(id, daLista)` devolve a URL renovada mais nova (enquanto tem
 *   menos de 50 min) ou a da listagem. A da listagem fica PRESA por 50 min:
 *   cada nova busca da lista assina outra URL para o mesmo arquivo, e trocar o
 *   `src` a cada busca baixaria a imagem de novo (a capa derivada tinha esse
 *   efeito pelo cache por id, que nunca vencia e por isso quebrava em 1 h);
 * - `renewPreviewUrl(id, falhou)` pede uma URL nova ao `/drive/files/:id/url`
 *   quando a carga falha. Uma renovação por URL: se a URL que JÁ veio da
 *   renovação também falha, devolve `false` e a capa cai no ícone do tipo (sem
 *   laço de pedidos). Pedidos do mesmo arquivo ao mesmo tempo viram um só.
 *
 * Estado de módulo de propósito: grade, lista, recentes e detalhes mostram o
 * mesmo arquivo, e a URL renovada por um vale para todos.
 */

interface RenewedUrl {
  url: string
  at: number
}

const MAX_ENTRIES = 300

const renewedById = shallowReactive(new Map<string, RenewedUrl>())
/**
 * URL da listagem em uso por arquivo, com a hora em que apareceu. Não é
 * reativo de propósito: é escrito dentro do `computed` do componente, e quem
 * faz a tela trocar de URL é a listagem (prop) ou a renovação (mapa reativo).
 */
const pinnedById = new Map<string, RenewedUrl>()
/** URLs que já são fruto de renovação (falhar de novo nelas é desistir). */
const renewedUrls = new Set<string>()
const inflight = new Map<string, Promise<boolean>>()

function remember(id: string, url: string): void {
  if (renewedById.size >= MAX_ENTRIES && !renewedById.has(id)) {
    const oldest = renewedById.keys().next().value
    if (oldest !== undefined) {
      const entry = renewedById.get(oldest)
      if (entry) renewedUrls.delete(entry.url)
      renewedById.delete(oldest)
    }
  }
  renewedUrls.add(url)
  renewedById.set(id, { url, at: Date.now() })
}

/** A URL a usar na capa: a renovada (se ainda nova) ou a da listagem, presa. */
export function previewUrlFor(id: string, fromList: string | null): string | null {
  if (!fromList) return null
  const now = Date.now()
  const renewed = renewedById.get(id)
  if (renewed && isPreviewFresh(renewed.at, now)) return renewed.url
  const pinned = pinnedById.get(id)
  if (pinned && isPreviewFresh(pinned.at, now)) return pinned.url
  if (pinnedById.size >= MAX_ENTRIES && !pinnedById.has(id)) {
    const oldest = pinnedById.keys().next().value
    if (oldest !== undefined) pinnedById.delete(oldest)
  }
  pinnedById.set(id, { url: fromList, at: now })
  return fromList
}

/**
 * Pede uma URL nova porque `failedUrl` não carregou. `true` quando há uma URL
 * nova para tentar (ela chega por `previewUrlFor`); `false` quando não vale
 * insistir (a que falhou já era renovada, ou a API recusou).
 */
export function renewPreviewUrl(id: string, failedUrl: string): Promise<boolean> {
  if (renewedUrls.has(failedUrl)) return Promise.resolve(false)
  const current = renewedById.get(id)
  if (current && current.url !== failedUrl && isPreviewFresh(current.at, Date.now())) {
    return Promise.resolve(true)
  }
  const pending = inflight.get(id)
  if (pending) return pending
  const request = driveService
    .fileUrl(id)
    .then((url) => {
      if (!url || url === failedUrl) return false
      remember(id, url)
      return true
    })
    .catch(() => false)
    .finally(() => inflight.delete(id))
  inflight.set(id, request)
  return request
}
