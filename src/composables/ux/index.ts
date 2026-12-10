/**
 * Infraestrutura comum do padrão de experiência (spec
 * docs/specs/2026/q4/q4-3/central/09-experiencia.md, seção "Como ficou").
 *
 *   import { undoToast, useOptimisticMutation, prefetchRoute, useDelayedFlag, FILTERED_LIST } from '@/composables/ux'
 *
 * Movimento: `@/plugins/motion` (TS) e `styles/motion.css` (classes e transições).
 * Componentes: `components/ui/BottomSheet.vue`, `Skeleton.vue` (atraso de 200 ms)
 * e `AppDialog` com `sheet-on-phone`.
 */
export { undoToast, openUndoToasts, UNDO_TOAST_MS } from './undo-toast'
export type { UndoToastOptions, UndoToastHandle, UndoOutcome } from './undo-toast'
export { useOptimisticMutation, optimisticHandlers, optimisticErrorMessage, hasPendingWrite } from './optimistic'
export type { OptimisticOptions, OptimisticPatch } from './optimistic'
export {
  prefetchRoute,
  prefetchRouteNow,
  cancelPrefetchRoute,
  prefetchQuerySafely,
  warmRouteCode,
  vPrefetch,
  PREFETCH_INTENT_MS,
} from './prefetch'
export type { RoutePrefetch, RoutePrefetchContext } from './prefetch'
export { useDelayedFlag } from './useDelayedFlag'
export { useSheetDrag } from './useSheetDrag'
export { FILTERED_LIST, isRefreshingList, keepPreviousData } from './query'
