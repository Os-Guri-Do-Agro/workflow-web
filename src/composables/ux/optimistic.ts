import { useMutation, useQueryClient, type QueryClient, type QueryKey } from '@tanstack/vue-query'
import { toast as sonner } from 'vue-sonner'
import { undoToast, type UndoToastHandle } from './undo-toast'

/**
 * Atualização otimista no Vue Query (spec central/09, X2).
 *
 * A tela muda NA HORA (`setQueryData` em todas as consultas afetadas) e a
 * escrita vai para o servidor por trás. Se a API recusar, cada consulta volta
 * ao valor de antes e um toast explica, com "Tentar de novo". No fim (deu certo
 * ou não), as consultas tocadas são buscadas de novo, mas só quando a ÚLTIMA
 * escrita pendente sobre elas termina: duas mudanças seguidas não piscam o
 * estado intermediário que o servidor devolveria no meio do caminho.
 *
 *   const mover = useOptimisticMutation({
 *     mutationFn: (v: { id: string; status: Status }) => activityService.move(v.id, v.status),
 *     optimistic: (v) => [
 *       { queryKey: ['boards', monthId.value], update: (board) => moveCard(board, v.id, v.status) },
 *       { queryKey: ['activity', v.id], update: (a) => ({ ...a, status: v.status }) },
 *     ],
 *     error: 'Não deu para mover a tarefa.',
 *     // Opcional (X3): toast "Desfazer" na hora.
 *     undo: { message: (v) => `Tarefa movida para ${label(v.status)}`, run: (v) => mover.mutate({ id: v.id, status: anterior }) },
 *   })
 *   mover.mutate({ id, status: 'IN_TESTING' })
 *
 * Regras:
 * - `update` recebe o valor atual do cache e devolve o NOVO (sem mutar o velho).
 *   Consulta que ainda não tem dado não é tocada.
 * - Por padrão `queryKey` pega todas as consultas que COMEÇAM com a chave (a
 *   lista com cada combinação de filtro). Use `exact: true` para uma só.
 * - `rollback` (opcional) desfaz por função inversa em vez de restaurar a foto
 *   de antes: necessário quando várias escritas na mesma lista correm juntas.
 */

// O dado de cada chave tem um formato (lista do board, detalhe da tarefa...):
// `any` aqui deixa quem chama tipar o parâmetro do jeito da chave dele.
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface OptimisticPatch<TVars> {
  queryKey: QueryKey
  exact?: boolean
  update: (old: any, vars: TVars) => any
  /** Desfaz esta mudança sobre o valor ATUAL (preserva escritas concorrentes). */
  rollback?: (current: any, vars: TVars) => any
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface OptimisticOptions<TData, TVars> {
  mutationFn: (vars: TVars) => Promise<TData>
  /** O que muda na tela antes da resposta. */
  optimistic: (vars: TVars) => OptimisticPatch<TVars>[]
  /**
   * O que buscar de novo no fim. Padrão: as chaves de `optimistic`. `false` não
   * busca nada (quem chama grava a resposta em `onSuccess`).
   */
  invalidate?: false | QueryKey[] | ((vars: TVars) => QueryKey[])
  /** Mensagem do erro (padrão: a da API, senão uma frase genérica). `false` não mostra toast. */
  error?: string | false | ((error: unknown, vars: TVars) => string)
  /** Toast "Desfazer" mostrado assim que a tela muda (X3). */
  undo?: {
    message: string | ((vars: TVars) => string)
    run: (vars: TVars) => unknown
  }
  /** Resposta do servidor (para gravar ids reais, por exemplo). */
  onSuccess?: (data: TData, vars: TVars, queryClient: QueryClient) => void
  onError?: (error: unknown, vars: TVars) => void
  onSettled?: (data: TData | undefined, error: unknown, vars: TVars) => void
}

interface Snapshot<TVars> {
  key: QueryKey
  data: unknown
  patch: OptimisticPatch<TVars>
}

export interface OptimisticContext<TVars = unknown> {
  snapshots: Snapshot<TVars>[]
  keys: QueryKey[]
  undo?: UndoToastHandle
}

// Escritas pendentes por chave (hash), para só buscar de novo quando a última
// escrita sobre a mesma lista terminar. Prefixo conta como a mesma lista.
const pending = new Map<string, { key: QueryKey; count: number }>()

const hash = (key: QueryKey) => JSON.stringify(key)

function overlaps(a: QueryKey, b: QueryKey): boolean {
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) if (hash([a[i]]) !== hash([b[i]])) return false
  return true
}

function hold(keys: QueryKey[]) {
  for (const key of keys) {
    const h = hash(key)
    const entry = pending.get(h)
    if (entry) entry.count++
    else pending.set(h, { key, count: 1 })
  }
}

function release(keys: QueryKey[]) {
  for (const key of keys) {
    const h = hash(key)
    const entry = pending.get(h)
    if (!entry) continue
    entry.count--
    if (entry.count <= 0) pending.delete(h)
  }
}

/** Ainda há escrita pendente que toca esta chave (ela mesma ou um prefixo)? */
export function hasPendingWrite(key: QueryKey): boolean {
  for (const { key: other } of pending.values()) if (overlaps(key, other)) return true
  return false
}

function isNetworkError(error: unknown): boolean {
  const e = error as { isAxiosError?: boolean; response?: unknown; message?: string } | null
  if (!e) return false
  if (e.isAxiosError && !e.response) return true
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Frase do erro para a pessoa (X9): o que aconteceu e o que fazer. */
export function optimisticErrorMessage(error: unknown, fallback?: string): string {
  if (isNetworkError(error)) return 'Sem conexão. A mudança foi desfeita; tente de novo quando a internet voltar.'
  const data = (error as { response?: { data?: { message?: unknown } } } | null)?.response?.data
  const msg = data?.message
  if (Array.isArray(msg) && msg.length) return msg.join(', ')
  if (typeof msg === 'string' && msg.trim()) return msg
  return fallback ?? 'Não deu para salvar. A tela voltou como estava.'
}

/**
 * Os três ganchos (`onMutate`, `onError`, `onSettled`) para quem precisa montar
 * o próprio `useMutation`. `retry` é chamado pelo "Tentar de novo" do toast.
 */
export function optimisticHandlers<TData, TVars>(
  queryClient: QueryClient,
  options: OptimisticOptions<TData, TVars>,
  retry?: (vars: TVars) => void,
) {
  return {
    async onMutate(vars: TVars): Promise<OptimisticContext<TVars>> {
      const patches = options.optimistic(vars)
      const keys = patches.map((p) => p.queryKey)
      hold(keys)
      // Busca em andamento chegaria DEPOIS e apagaria a mudança da tela.
      await Promise.all(patches.map((p) => queryClient.cancelQueries({ queryKey: p.queryKey, exact: p.exact })))
      const snapshots: Snapshot<TVars>[] = []
      for (const patch of patches) {
        for (const [key, data] of queryClient.getQueriesData({ queryKey: patch.queryKey, exact: patch.exact })) {
          if (data === undefined) continue
          snapshots.push({ key, data, patch })
          queryClient.setQueryData(key, (old: unknown) => (old === undefined ? old : patch.update(old, vars)))
        }
      }
      let undo: OptimisticContext<TVars>['undo']
      if (options.undo) {
        const { message, run } = options.undo
        undo = undoToast({ message: typeof message === 'function' ? message(vars) : message, undo: () => run(vars) })
      }
      return { snapshots, keys, undo }
    },

    onError(error: unknown, vars: TVars, context: OptimisticContext<TVars> | undefined) {
      // Não há o que desfazer: a mudança nem aconteceu.
      context?.undo?.dismiss()
      if (context) {
        const concurrent = context.keys.some((key) => {
          const entry = pending.get(hash(key))
          if (entry && entry.count > 1) return true
          for (const [h, other] of pending) if (h !== hash(key) && overlaps(key, other.key)) return true
          return false
        })
        for (const snap of context.snapshots) {
          if (snap.patch.rollback) {
            queryClient.setQueryData(snap.key, (current: unknown) =>
              current === undefined ? current : snap.patch.rollback!(current, vars),
            )
          } else if (!concurrent) {
            queryClient.setQueryData(snap.key, snap.data)
          }
        }
        // Com outra escrita correndo na mesma lista, a foto de antes apagaria a
        // mudança dela: quem resolve é o servidor (busca já).
        if (concurrent) {
          for (const key of context.keys) void queryClient.invalidateQueries({ queryKey: key })
        }
      }
      options.onError?.(error, vars)
      if (options.error === false) return
      const message =
        typeof options.error === 'function'
          ? options.error(error, vars)
          : optimisticErrorMessage(error, options.error)
      sonner.error(message, retry ? { action: { label: 'Tentar de novo', onClick: () => retry(vars) } } : undefined)
    },

    onSuccess(data: TData, vars: TVars) {
      options.onSuccess?.(data, vars, queryClient)
    },

    async onSettled(data: TData | undefined, error: unknown, vars: TVars, context: OptimisticContext<TVars> | undefined) {
      const keys = context?.keys ?? []
      release(keys)
      options.onSettled?.(data, error, vars)
      if (options.invalidate === false) return
      const targets =
        typeof options.invalidate === 'function'
          ? options.invalidate(vars)
          : (options.invalidate ?? keys)
      // Só a última escrita sobre a lista busca de novo.
      await Promise.all(
        targets.filter((key) => !hasPendingWrite(key)).map((key) => queryClient.invalidateQueries({ queryKey: key })),
      )
    },
  }
}

/** `useMutation` com a tela mudando antes da resposta. Ver o comentário do módulo. */
export function useOptimisticMutation<TData = unknown, TVars = void>(options: OptimisticOptions<TData, TVars>) {
  const queryClient = useQueryClient()
  let mutate: ((vars: TVars) => void) | null = null
  const handlers = optimisticHandlers<TData, TVars>(queryClient, options, (vars) => mutate?.(vars))
  const mutation = useMutation<TData, unknown, TVars, OptimisticContext<TVars>>({
    mutationFn: options.mutationFn,
    // Escrita do dia não repete sozinha: quem decide é a pessoa ("Tentar de novo").
    retry: 0,
    ...handlers,
  })
  mutate = (vars) => mutation.mutate(vars)
  return mutation
}
