import { computed, ref } from 'vue'
import { latestReleaseId, RELEASES, unseenCount } from './releases'

/**
 * Estado do "O que há de novo", de módulo (um botão por moldura, um estado só):
 * aberto ou fechado, e a última entrada vista (`localStorage` `whatsNew.seen`,
 * por aparelho). Abrir marca tudo como visto.
 */
const KEY = 'whatsNew.seen'

function readSeen(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

const seenId = ref<string | null>(readSeen())
const isOpen = ref(false)
/** Quantas eram novas no momento de abrir: o destaque "Novo" fica na lista aberta. */
const highlight = ref(0)

function markSeen() {
  highlight.value = unseenCount(seenId.value)
  const latest = latestReleaseId()
  if (!latest) return
  seenId.value = latest
  try {
    localStorage.setItem(KEY, latest)
  } catch {
    /* sem armazenamento (aba privada): o ponto volta no próximo acesso */
  }
}

export function useWhatsNew() {
  const unseen = computed(() => unseenCount(seenId.value))
  /** A entrada era nova quando a lista abriu (destaque "Novo"), pelo índice. */
  const isUnseen = (index: number) => index < highlight.value
  return {
    releases: RELEASES,
    isOpen,
    unseen,
    isUnseen,
    open() {
      isOpen.value = true
      markSeen()
    },
    close() {
      isOpen.value = false
    },
    toggle() {
      isOpen.value = !isOpen.value
      if (isOpen.value) markSeen()
    },
  }
}
