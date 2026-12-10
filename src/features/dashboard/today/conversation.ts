/**
 * Conversa do "Hoje" (spec central/05, H13).
 *
 * - **Visto da resposta:** a resposta numa tarefa não gera aviso no sino (só a
 *   menção gera), e o schema está congelado. O "visto" dela fica neste
 *   aparelho, por pessoa (`today.seenReplies.<userId>`, até 300 ids). Responder
 *   na tarefa também tira a resposta da lista, pela própria API. A menção usa o
 *   aviso do sino (o "visto" vale em todo aparelho).
 * - **Abrir no comentário:** o link leva `?comment=<id>`, o mesmo dos avisos
 *   do sino; o painel de comentários (spec central/10) rola até ele e destaca.
 *   `revealComment` é a reserva para o painel que ainda não lê o parâmetro:
 *   acha o comentário (`#comment-<id>`, `data-comment-id` ou o começo do
 *   texto), espera os comentários chegarem até 10 s e, se ele já estiver à
 *   vista, não mexe (não briga com a rolagem do painel).
 */
import { ref } from 'vue'
import { safeStorage } from '@/utils/safe-storage'

const MAX_SEEN = 300
const seen = ref<Set<string>>(new Set())
let loadedFor: string | null = null

function keyOf(userId: string) {
  return `today.seenReplies.${userId}`
}

export function useSeenReplies(userId: () => string | null) {
  function load() {
    const id = userId()
    if (!id || loadedFor === id) return
    loadedFor = id
    try {
      const raw = safeStorage.getItem(keyOf(id))
      const list = raw ? (JSON.parse(raw) as unknown) : []
      seen.value = new Set(Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      seen.value = new Set()
    }
  }

  function mark(ids: string[]) {
    load()
    const id = userId()
    const next = new Set(seen.value)
    for (const c of ids) next.add(c)
    const list = [...next].slice(-MAX_SEEN)
    seen.value = new Set(list)
    if (id) safeStorage.setItem(keyOf(id), JSON.stringify(list))
  }

  /** O "Desfazer" do visto. */
  function unmark(ids: string[]) {
    load()
    const id = userId()
    const next = new Set(seen.value)
    for (const c of ids) next.delete(c)
    seen.value = next
    if (id) safeStorage.setItem(keyOf(id), JSON.stringify([...next]))
  }

  load()
  return { seen, mark, unmark, load }
}

export function revealComment(commentId: string, excerpt: string, timeoutMs = 10_000) {
  const probe = excerpt.replace(/\.\.\.$/, '').slice(0, 40).trim()
  const started = Date.now()
  const tick = () => {
    const panel = document.querySelector<HTMLElement>('.comments-panel')
    const cards = panel ? Array.from(panel.querySelectorAll<HTMLElement>('.comment-card')) : []
    const card =
      document.getElementById(`comment-${commentId}`) ??
      cards.find((c) => c.dataset.commentId === commentId) ??
      (probe ? cards.find((c) => (c.textContent ?? '').replace(/\s+/g, ' ').includes(probe)) : undefined)
    if (card) {
      const r = card.getBoundingClientRect()
      // O painel novo já rolou e destacou: nada a fazer.
      if (r.top >= 0 && r.bottom <= window.innerHeight) return
      card.scrollIntoView({ block: 'center', behavior: 'smooth' })
      card.style.outline = '2px solid var(--accent)'
      card.style.outlineOffset = '2px'
      window.setTimeout(() => {
        card.style.outline = ''
        card.style.outlineOffset = ''
      }, 2500)
      return
    }
    // Os comentários chegam depois do painel: espera por eles; só no fim leva aos comentários.
    if (Date.now() - started < timeoutMs) {
      window.setTimeout(tick, 200)
      return
    }
    panel?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
  window.setTimeout(tick, 300)
}
