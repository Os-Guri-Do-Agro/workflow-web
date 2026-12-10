/**
 * Sistema de movimento único do Nevo (spec central/09, X6).
 *
 * Três durações e duas curvas, e só isso:
 * - 120 ms (`fast`): retorno de toque, hover, troca de estado pequeno;
 * - 200 ms (`base`): popover, menu, item de lista entrando ou saindo;
 * - 320 ms (`slow`): folha, painel e tela inteira;
 * - curva padrão `cubic-bezier(.2, 0, 0, 1)` (sai rápido e assenta);
 * - curva de folha `cubic-bezier(.32, .72, 0, 1)` (a do iOS para sheet e painel).
 *
 * As mesmas constantes viram as variáveis CSS (`--motion-fast`, `--motion`,
 * `--motion-slow`, `--motion-ease`, `--motion-ease-sheet`), aplicadas pelo
 * `applyThemeTokens` (tokens.ts). CSS usa as variáveis; código (Web Animations,
 * gsap, arrastar) usa `MOTION`/`EASE` daqui. Só se anima `opacity` e `transform`.
 * Com `prefers-reduced-motion`, `motionMs()` devolve 0 e o reset.css zera as
 * transições de CSS.
 */
export const MOTION = {
  fast: 120,
  base: 200,
  slow: 320,
} as const

export const EASE = {
  standard: 'cubic-bezier(0.2, 0, 0, 1)',
  sheet: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const

export type MotionSpeed = keyof typeof MOTION

/** Variáveis CSS do movimento (entram no `:root` junto com os outros tokens). */
export const motionCssVars: Record<string, string> = {
  '--motion-fast': `${MOTION.fast}ms`,
  '--motion': `${MOTION.base}ms`,
  '--motion-slow': `${MOTION.slow}ms`,
  '--motion-ease': EASE.standard,
  '--motion-ease-sheet': EASE.sheet,
}

let reducedQuery: MediaQueryList | null = null

/** A pessoa pediu menos movimento no sistema? (lido na hora, acompanha a troca) */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  reducedQuery ??= window.matchMedia('(prefers-reduced-motion: reduce)')
  return reducedQuery.matches
}

/** Duração em ms para animação feita em código; 0 com movimento reduzido. */
export function motionMs(speed: MotionSpeed = 'base'): number {
  return prefersReducedMotion() ? 0 : MOTION[speed]
}
