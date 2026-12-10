import { MODES, modeForHotkeyCode, type ModeId } from '@/config/nav-catalog'

/**
 * Atalhos de teclado para trocar o modo da aba (spec central/01 v1.1, M18):
 * Alt+1 Board, Alt+2 Marketing, Alt+3 Financeiro, Alt+0 Tudo. Só os modos que
 * a pessoa tem; com o foco num campo de texto o atalho não age (Alt+número
 * digita caractere em alguns teclados). No Mac é Option (⌥).
 *
 * Lê `KeyboardEvent.code` (a tecla física), não `key`: no Mac, Option+1 vira
 * "¡" no `key`; no Windows o AltGr chega como Ctrl+Alt e fica de fora.
 *
 * Funções PURAS (testadas em `scripts/harness/nav-catalog.test.mjs`); quem
 * liga o ouvinte é o `ModeHotkeys.ts`, dentro da moldura logada.
 */

function detectMac(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '')
}

const IS_MAC = detectMac()

/** Rótulo do atalho do modo como a pessoa aperta: "Alt+1", ou "⌥1" no Mac. */
export function hotkeyLabel(mode: ModeId, mac: boolean = IS_MAC): string {
  const key = MODES[mode].hotkey
  return mac ? `⌥${key}` : `Alt+${key}`
}

/** Tipos de `<input>` que não digitam texto: o atalho vale com o foco neles. */
const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image'])

interface TargetLike {
  tagName?: string
  type?: string
  isContentEditable?: boolean
}

/** Foco num lugar de digitar (campo, área de texto, lista de opções, editor rico). */
export function isTypingTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false
  const el = target as TargetLike
  if (el.isContentEditable) return true
  const tag = (el.tagName ?? '').toUpperCase()
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (tag !== 'INPUT') return false
  return !NON_TEXT_INPUTS.has((el.type ?? 'text').toLowerCase())
}

export interface HotkeyEventLike {
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  repeat?: boolean
  code: string
  target: unknown
}

/** Modo pedido pelo evento, se for o atalho de um modo que a pessoa tem. */
export function modeFromKeyEvent(e: HotkeyEventLike, available: readonly ModeId[]): ModeId | null {
  if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return null
  const mode = modeForHotkeyCode(e.code)
  if (!mode || !available.includes(mode)) return null
  if (isTypingTarget(e.target)) return null
  return mode
}
