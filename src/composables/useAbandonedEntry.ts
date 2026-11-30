import { ref, watch } from 'vue'
import timeService, {
  type AbandonedEntry,
  type ResolveAction,
} from '@/service/time/time-service'
import { useTimeTracking } from '@/composables/useTimeTracking'
import { onTabVisible } from '@/utils/tab-visibility'

/**
 * Cronômetro largado: o servidor tem uma entrada aberta cujo cliente sumiu
 * (spec timer-confiavel, P2).
 *
 * A consulta acontece ao abrir o app e toda vez que a aba volta — os dois
 * momentos em que a pessoa reaparece depois de um reboot, de uma suspensão ou
 * de um navegador que morreu. Enquanto houver pendência, o diálogo fica de pé:
 * é a única coisa nesta feature que pode APAGAR tempo, então precisa de decisão
 * explícita, não de um "ok" distraído.
 */

const pending = ref<AbandonedEntry | null>(null)
const resolving = ref(false)
let installed = false

export function useAbandonedEntry() {
  const { afterEntryChange, running } = useTimeTracking()

  async function check(): Promise<void> {
    try {
      pending.value = await timeService.abandoned()
    } catch {
      // Offline ou backend antigo (rota inexistente): sem pendência conhecida.
      pending.value = null
    }
  }

  async function resolve(action: ResolveAction, endedAt?: string): Promise<void> {
    const entry = pending.value
    if (!entry || resolving.value) return
    resolving.value = true
    try {
      await timeService.resolveEntry(entry.entry.id, action, endedAt)
      pending.value = null
      // Descartar ou fechar o timer largado mexe no foco do dia: a sequência
      // entra junto (ver `afterEntryChange`).
      await afterEntryChange()
    } catch (error) {
      // A entrada pode ter sido fechada em outro lugar (outra aba, o celular)
      // com o diálogo aberto aqui: o servidor recusa ("já foi encerrada") e a
      // pergunta perdeu o objeto. Confere de novo; se aquela pendência sumiu,
      // não há erro a mostrar. Recusa de verdade (horário no futuro) continua
      // subindo para a tela dizer.
      await check()
      if (pending.value?.entry.id === entry.entry.id) throw error
      await afterEntryChange()
    } finally {
      resolving.value = false
    }
  }

  // O timer parou ou trocou em outro lugar (outra aba, o celular, o socket):
  // a pergunta era sobre aquela entrada aberta. Sem isto o diálogo ficava de
  // pé com uma entrada já fechada, e toda opção dava "Não foi possível
  // resolver esse cronômetro". Um watch por montagem (o diálogo é montado uma
  // vez no AppShell), preso ao ciclo de vida de quem chamou.
  watch(
    () => running.value?.id ?? null,
    (id) => {
      if (pending.value && pending.value.entry.id !== id) void check()
    },
  )

  /** Fecha sem decidir: a pendência volta na próxima verificação, de propósito. */
  function dismiss(): void {
    pending.value = null
  }

  if (!installed && typeof window !== 'undefined') {
    installed = true
    void check()
    onTabVisible(() => void check())
  }

  return { pending, resolving, check, resolve, dismiss }
}
