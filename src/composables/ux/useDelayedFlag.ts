import { getCurrentScope, onScopeDispose, readonly, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from 'vue'

export interface DelayedFlagOptions {
  /** Só liga depois de a origem ficar verdadeira por este tempo (ms). Padrão 200. */
  delay?: number
  /** Depois de ligar, fica ligado pelo menos este tempo (ms). Padrão 0. */
  minDuration?: number
}

/**
 * Bandeira com atraso (spec central/09, X1 e X5): segue a origem, mas só liga se
 * ela continuar verdadeira por `delay` ms. Rede rápida não pisca esqueleto nem
 * "Salvando…"; rede lenta mostra depois de 200 ms. `minDuration` segura o
 * indicador na tela depois que ele apareceu (evita o pisca de 10 ms).
 *
 *   const { isPending } = useMutation(...)
 *   const busy = useDelayedFlag(isPending, { delay: 150 })   // X1: progresso no botão
 *
 *   const showSkeleton = useDelayedFlag(() => query.isLoading.value)   // X5
 */
export function useDelayedFlag(source: MaybeRefOrGetter<boolean>, options: DelayedFlagOptions = {}): Readonly<Ref<boolean>> {
  const delay = Math.max(0, options.delay ?? 200)
  const minDuration = Math.max(0, options.minDuration ?? 0)
  const flag = ref(false)
  let showTimer: ReturnType<typeof setTimeout> | null = null
  let hideTimer: ReturnType<typeof setTimeout> | null = null
  let shownAt = 0

  const clear = () => {
    if (showTimer) clearTimeout(showTimer)
    if (hideTimer) clearTimeout(hideTimer)
    showTimer = hideTimer = null
  }

  const turnOn = () => {
    flag.value = true
    shownAt = Date.now()
  }

  watch(
    () => !!toValue(source),
    (on) => {
      if (on) {
        if (hideTimer) {
          // Voltou a carregar enquanto segurava o mínimo: continua ligado.
          clearTimeout(hideTimer)
          hideTimer = null
          return
        }
        if (flag.value || showTimer) return
        if (delay === 0) turnOn()
        else
          showTimer = setTimeout(() => {
            showTimer = null
            turnOn()
          }, delay)
        return
      }
      if (showTimer) {
        // Terminou antes do atraso: nunca apareceu.
        clearTimeout(showTimer)
        showTimer = null
        return
      }
      if (!flag.value) return
      const left = minDuration - (Date.now() - shownAt)
      if (left <= 0) flag.value = false
      else
        hideTimer = setTimeout(() => {
          hideTimer = null
          flag.value = false
        }, left)
    },
    { immediate: true, flush: 'sync' },
  )

  if (getCurrentScope()) onScopeDispose(clear)
  return readonly(flag)
}
