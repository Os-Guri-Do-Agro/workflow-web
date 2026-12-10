import api from '../api'
import type { ModeId } from '@/config/nav-catalog'

/**
 * Preferências da conta para os modos e contadores da escolha (spec
 * docs/specs/2026/q4/q4-3/central/01-modos-e-escolha.md, M13). Contrato da API
 * `workflow-api/src/user-preference/`.
 */

export interface ModesPreferences {
  /** "Sempre entrar em" (`null` = nunca escolhido). */
  default: ModeId | null
  remember: boolean
  last: ModeId | null
  /** Fixados por modo, na ordem em que foram fixados (ids do catálogo). */
  pins: Record<ModeId, string[]>
  /** Modos em que as boas-vindas já foram vistas (v1.1). API antiga não manda. */
  seen?: ModeId[]
}

export interface UserPreferences {
  modes: ModesPreferences
}

/**
 * PATCH é merge raso por chave; cada modo de `pins` troca a lista daquele
 * modo; `seen` SOMA aos já vistos (nunca tira).
 */
export interface ModesPreferencesPatch {
  default?: ModeId | null
  remember?: boolean
  last?: ModeId | null
  pins?: Partial<Record<ModeId, string[]>>
  seen?: ModeId[]
}

export interface ModesSummary {
  board: { dueToday: number; overdue: number }
  /** `null` = sem ala. `canApprove` falso = não aprova em grupo nenhum (Editor, Visualizador). */
  marketing: { awaitingMyApproval: number; canApprove: boolean } | null
}

export async function getUserPreferences(): Promise<UserPreferences> {
  const { data } = await api.get<UserPreferences>('/user/preferences')
  return data
}

export async function patchUserPreferences(modes: ModesPreferencesPatch): Promise<UserPreferences> {
  const { data } = await api.patch<UserPreferences>('/user/preferences', { modes })
  return data
}

export async function getModesSummary(): Promise<ModesSummary> {
  const { data } = await api.get<ModesSummary>('/user/modes-summary')
  return data
}
