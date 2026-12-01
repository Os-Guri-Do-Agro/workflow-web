/**
 * Teste por plataforma (spec docs/specs/2026/q4/q4-1/teste-por-plataforma.md).
 *
 * Fonte única das três plataformas (ordem, nome, ícone) e da regra que segura
 * a tarefa em "Em teste" até as plataformas que ela pede estarem marcadas. A
 * API aplica a mesma regra (409); aqui ela existe para o card voltar NA HORA,
 * sem request, com a mesma frase que a API devolveria.
 *
 * **O que a tarefa pede vem das TAGS** (dez/2026): cada tag tem
 * `testPlatforms` (app -> iOS e Android, web -> Web, api -> nada), ajustável em
 * Configurações > Tags, e a tarefa pede a UNIÃO das tags dela. Sem tag, ou só
 * com tags que não pedem plataforma, não há checklist e Revisados é livre.
 * Mesma conta da API (`requiredTestPlatforms`, workflow-api src/tag).
 *
 * Ícones de `@mdi/js` (SVG por constante, só estes três entram no bundle): o
 * Lucide não tem logo de marca, e o `simple-icons` não tem navegador genérico.
 * Não confundir com o `@mdi/font` legado: nada de classe `mdi-*` aqui.
 */
import { mdiAndroid, mdiApple, mdiWeb } from '@mdi/js'
import type { TestCheckView, TestPlatform } from './activity-types'

export interface TestPlatformSpec {
  value: TestPlatform
  label: string
  /** Nome acessível por extenso ("Web (navegador)"). */
  spoken: string
  /** `d` do SVG 24x24. */
  icon: string
}

export const TEST_PLATFORMS: readonly TestPlatformSpec[] = [
  { value: 'WEB', label: 'Web', spoken: 'Web (navegador)', icon: mdiWeb },
  { value: 'IOS', label: 'iOS', spoken: 'iOS (Apple)', icon: mdiApple },
  { value: 'ANDROID', label: 'Android', spoken: 'Android', icon: mdiAndroid },
]

const ALL_PLATFORMS: TestPlatform[] = TEST_PLATFORMS.map((p) => p.value)

/** Sem repetição e na ordem da tela (Web, iOS, Android). */
export function orderPlatforms(list: readonly TestPlatform[] | null | undefined): TestPlatform[] {
  const wanted = new Set(list ?? [])
  return ALL_PLATFORMS.filter((p) => wanted.has(p))
}

/** Qualquer forma de tag das telas (id/nome ficam opcionais: só as plataformas contam). */
type TagLike = { id?: string; name?: string; testPlatforms?: readonly TestPlatform[] | null }

/** A tag como vem em cada tela: solta (formulário) ou na linha da pivô (`{ tag }`). */
function tagOf(entry: TagLike | { tag: TagLike }): TagLike {
  return 'tag' in entry && entry.tag && typeof entry.tag === 'object' ? entry.tag : (entry as TagLike)
}

export interface TaskTestScope {
  tags?: ReadonlyArray<TagLike | { tag: TagLike }> | null
  /** O roadmap não recebe tags: a API manda a conta pronta. */
  requiredTestPlatforms?: readonly TestPlatform[] | null
}

/**
 * O que a tarefa precisa testar antes de Revisados: a união das plataformas
 * das tags dela, na ordem da tela. `[]` = não pede teste.
 *
 * Tag sem o campo `testPlatforms` é de uma API anterior ao recurso: aí vale a
 * regra antiga (as três), a mesma que aquela API aplica.
 */
export function requiredPlatforms(task: TaskTestScope | null | undefined): TestPlatform[] {
  if (Array.isArray(task?.requiredTestPlatforms)) return orderPlatforms(task.requiredTestPlatforms)
  const tags = (task?.tags ?? []).map(tagOf)
  if (tags.some((tag) => !Array.isArray(tag.testPlatforms))) return [...ALL_PLATFORMS]
  return orderPlatforms(tags.flatMap((tag) => tag.testPlatforms ?? []))
}

/** Plataformas pedidas e ainda sem check, na ordem da tela. */
export function missingPlatforms(
  checks: readonly TestCheckView[] | null | undefined,
  required: readonly TestPlatform[] = ALL_PLATFORMS,
): TestPlatform[] {
  const done = new Set((checks ?? []).map((c) => c.platform))
  return orderPlatforms(required).filter((p) => !done.has(p))
}

/**
 * De onde vem cada teste, para a pessoa entender o checklist: "app (iOS e
 * Android) · web (Web)". Só as tags que pedem alguma coisa.
 */
export function requiredByTags(
  tags: ReadonlyArray<({ name: string } & TagLike) | { tag: { name: string } & TagLike }> | null | undefined,
): string {
  return (tags ?? [])
    .map((entry) => tagOf(entry) as { name: string } & TagLike)
    .filter((tag) => (tag.testPlatforms ?? []).length > 0)
    .map((tag) => `${tag.name} (${platformNames(orderPlatforms(tag.testPlatforms))})`)
    .join(' · ')
}

/** "Android", "iOS e Android", "Web, iOS e Android". */
export function platformNames(list: readonly TestPlatform[]): string {
  const nomes = list.map((p) => TEST_PLATFORMS.find((s) => s.value === p)?.label ?? p)
  return nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : (nomes[0] ?? '')
}

/** A mesma frase do 409 da API (`missingTestChecksMessage`). */
export function missingChecksMessage(missing: readonly TestPlatform[]): string {
  return `Marque o teste em ${platformNames(missing)} antes de mover para Revisados`
}

/**
 * Motivo para recusar JÁ NO CLIENTE a ida para Revisados, ou `null` para
 * deixar seguir. Só decide o caso que o cliente conhece: card saindo de "Em
 * teste" com o checklist carregado. Vindo de outra coluna, ou com o recurso
 * indisponível (`testChecks` nulo), quem decide é a API. Tarefa que não pede
 * teste (sem tag, ou só tags sem plataforma) segue livre.
 */
export function reviewBlockReason(
  task: ({ testChecks?: TestCheckView[] | null } & TaskTestScope) | null | undefined,
  from: string | null | undefined,
  to: string,
): string | null {
  if (to !== 'REVIEWED' || from !== 'IN_TESTING') return null
  if (!Array.isArray(task?.testChecks)) return null
  const missing = missingPlatforms(task.testChecks, requiredPlatforms(task))
  return missing.length ? missingChecksMessage(missing) : null
}

/**
 * Os checks depois de a tarefa ir para `to`, como o servidor faz: voltar para
 * A fazer ou Em andamento é retrabalho e apaga; o resto mantém.
 */
export function checksAfterMove(
  checks: TestCheckView[] | null | undefined,
  to: string,
): TestCheckView[] | null | undefined {
  if ((to === 'TODO' || to === 'IN_PROGRESS') && Array.isArray(checks)) return []
  return checks
}
