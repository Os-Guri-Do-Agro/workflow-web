<script setup lang="ts">
import { computed, ref, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { useActivityPublish } from '@/features/tasks/useActivityPublish'
import activityService from '@/service/activities/activity-service'
import { getApiErrorMessage } from '@/service/api'
import companiesServices from '@/service/companies/companies-services'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { useToast } from '@/composables/useToast'
import { useTaskQuarters } from '@/composables/useCompanyQuarters'
import { normalizePriority } from '@/utils/priority'
import { PRIORITY_OPTIONS, priorityLevel, prioritySpec, statusSpec } from '@/features/tasks/task-meta'
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  FileText,
  Info,
  Lightbulb,
  ListChecks,
  Loader2,
  Maximize2,
  Paperclip,
  Pencil,
  Plus,
  Sparkles,
  Tag as TagIcon,
  Trash2,
  X,
} from 'lucide-vue-next'
import {
  dateOnlyInMonth,
  dateOnlyToUtcNoonIso,
  dueDatePatchValue,
  formatDateOnly,
  isoToDateOnly,
  todayDateOnly,
} from '@/utils/date'
import Pill from '@/components/ui/Pill.vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import DateField from '@/components/ui/DateField.vue'
import TagInput from '@/components/ui/TagInput.vue'
import TaskAttachments from '@/features/tasks/components/TaskAttachments.vue'
import TaskMarketingCards from '@/features/marketing/tasks/TaskMarketingCards.vue'
import TaskDocs from '@/features/tasks/components/TaskDocs.vue'
import InheritedDocs from '@/features/tasks/components/InheritedDocs.vue'
import { isMarkdownFilename } from '@/utils/file-kind'
import type { ActivityDocMeta, ActivityTag } from '@/features/tasks/activity-types'
import EmptyState from '@/components/ui/EmptyState.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import CommentsPanel from '@/components/collaboration/CommentsPanel.vue'
import TaskDescriptionEditor from './components/TaskDescriptionEditor.vue'
import { htmlToPlainText, plainToHtml, toEditorHtmlCached } from './description-html'
import { withYear } from './task-years'
import './styles/task-content.css'

function getActivityMonthId(activity: any): string | undefined {
  if (!activity) return undefined
  return activity.monthId ?? activity.month?.id ?? undefined
}

function getResponsibleUserIds(activity: any): string[] {
  return (
    activity?.responsibles?.map((r: any) => r.userId ?? r.user?.id).filter(Boolean) ?? []
  )
}

/**
 * Payload da troca rápida de mês.
 *
 * `dueDate` fica FORA de propósito, e é justamente o que faz o prazo acompanhar
 * o mês: a API só realinha a data quando o corpo não traz uma. Mandar `dueDate`
 * aqui significaria "o usuário escolheu este dia", e ele não escolheu nada — ele
 * trocou o mês.
 */
function buildActivityMovePayload(activity: any, monthId: string) {
  return {
    title: activity.title,
    description: activity.description || '',
    priorityNumber: normalizePriority(activity.priorityNumber, 0),
    monthId,
    responsibleUserIds: getResponsibleUserIds(activity),
  }
}

/** `year` desde a spec tarefas-com-ano: o prazo vai para o mês E o ano do destino. */
type PlanningMonth = { number: number; year?: number }

function findMonthInQuarters(monthId: string, quarters: any[]): PlanningMonth | null {
  for (const quarter of quarters) {
    const found = quarter.months?.find((m: any) => m.id === monthId)
    if (found) return found
  }
  return null
}

/**
 * Sugestão de data ao trocar o mês de planejamento: mantém o dia e vai para o
 * mês e o ano do destino (Dezembro de 2026 para Janeiro de 2027 leva 31/12/2026
 * a 31/01/2027). Vale como SUGESTÃO visível no formulário, nunca como reescrita
 * silenciosa: quem decide a data de entrega é o usuário.
 *
 * Aceita 'YYYY-MM-DD' (valor do input) ou ISO completo (valor da API) e devolve
 * 'YYYY-MM-DD', que é o formato do `<input type="date">`.
 */
function dueDateForPlanningMonth(
  currentDueDate: string,
  targetMonth: PlanningMonth,
): string {
  return dateOnlyInMonth(isoToDateOnly(currentDueDate), targetMonth.number, targetMonth.year)
}

const route = useRoute()
const router = useRouter()
const { publishActivity } = useActivityPublish()
const workspaceStore = useWorkspaceStore()

const taskId = computed(() => route.params.taskId as string)
const month = computed(() => route.params.month as string)

const companyId = computed(
  () => workspaceStore.activeCompanyId ?? localStorage.getItem('activeCompany') ?? '',
)
// Trimestres de todos os anos (cada ano na sua chave): a tarefa pode ir de
// Dezembro de 2026 para Janeiro de 2027 (spec tarefas-com-ano).
const { quarters: allQuarters, currentYear } = useTaskQuarters(companyId)

const showSubtaskModal = ref(false)
const selectedSubtask = ref<any>(null)
const showCreateSubtaskModal = ref(false)
const members = ref<any[]>([])
const formSubtask = ref({
  title: '',
  description: '',
  priorityNumber: 0,
  dueDate: '',
  responsibleUserIds: [] as string[],
  attachment: null as File | null,
})

const suggest = ref<any>(null)
const loadingSuggest = ref(false)
const { success: showSuccess, error: showError } = useToast()

const improveWithAI = async () => {
  loadingSuggest.value = true
  try {
    const response = await activityService.postSuggest(taskId.value)
    suggest.value = response
    showSuccess('Sugestões geradas com sucesso')
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao aprimorar texto')
  } finally {
    loadingSuggest.value = false
  }
}

const applySuggestion = () => {
  if (!suggest.value) return
  formActivity.value.description =
    suggest.value.improvedDescription || formActivity.value.description
  formActivity.value.priorityNumber =
    suggest.value.suggestedPriority ?? formActivity.value.priorityNumber
}

const dismissSuggestion = () => {
  suggest.value = null
}

const showQuickSubtaskModal = ref(false)
const quickSubtaskTitle = ref('')
/** Descrição no ato da criação — antes a subtarefa nascia obrigatoriamente vazia. */
const quickSubtaskDescription = ref('')

const openQuickSubtask = (title: string) => {
  quickSubtaskTitle.value = title
  quickSubtaskDescription.value = ''
  showQuickSubtaskModal.value = true
}

const createQuickSubtask = async () => {
  if (!quickSubtaskTitle.value) return
  saving.value = true
  try {
    await activityService.postActivity({
      title: quickSubtaskTitle.value,
      // O texto do campo é plano; `plainToHtml` dá a ele a mesma forma que o
      // editor de descrição produz, para a leitura não precisar de dois casos.
      description: plainToHtml(quickSubtaskDescription.value),
      priorityNumber: 0,
      dueDate: dateOnlyToUtcNoonIso(todayDateOnly()),
      monthId: activeMonthId.value,
      parentId: taskId.value,
      responsibleUserIds: [],
    })
    await reloadAndPublish()
    showQuickSubtaskModal.value = false
    showSuccess('Subtarefa criada com sucesso')
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao criar subtarefa')
  } finally {
    quickSubtaskTitle.value = ''
    quickSubtaskDescription.value = ''
    saving.value = false
  }
}

const isSubtaskCreated = (suggestedTitle: string) => {
  return subtasks.value.some(
    (st: any) => st.title.toLowerCase().trim() === suggestedTitle.toLowerCase().trim(),
  )
}

/**
 * Voltar para a página não mostra esqueleto (spec central/09, X4): a tarefa já
 * vista (pelo painel, pelo pré-carregamento do link ou por uma visita anterior)
 * está no cache `['activity', id]`, a mesma chave do `useActivityDetail`. Ela
 * aparece na hora e a busca de sempre atualiza por trás. O esqueleto é decidido
 * pela FALTA de dado (o `isLoading` do Vue Query), nunca pela busca em curso.
 * Cópia profunda: esta tela muta `activityInfo` no lugar, e o cache não pode
 * receber essas mutações sem passar por `setQueryData`.
 */
const queryClient = useQueryClient()

function cachedActivity(id: string): Record<string, unknown> | null {
  const cached = id ? queryClient.getQueryData(['activity', id]) : undefined
  if (!cached) return null
  try {
    return JSON.parse(JSON.stringify(cached)) as Record<string, unknown>
  } catch {
    return null
  }
}

const activityInfo = ref<any>(cachedActivity(taskId.value))
const loading = ref(!activityInfo.value)

const activeMonthId = computed(() => getActivityMonthId(activityInfo.value) ?? month.value)

const quartersList = computed<any[]>(() => allQuarters.value)

/** Com mais de um ano, o seletor de trimestre agrupa por ano e o rótulo leva o ano. */
const manyYears = computed(() => new Set(allQuarters.value.map((q) => q.year)).size > 1)

const quarterOptions = computed(() =>
  allQuarters.value.map((q) => ({
    id: q.id,
    label: manyYears.value ? `${q.label} ${q.year}` : withYear(q.label, q.year, currentYear.value),
    group: manyYears.value ? String(q.year) : undefined,
    months: q.months,
  })),
)

const placementSelection = ref({ quarterId: '', monthId: '' })

const selectedQuarterMonths = computed(() => {
  const quarter = quartersList.value.find((q: any) => q.id === placementSelection.value.quarterId)
  return quarter?.months ?? []
})

const quarterSelectItems = computed<{ label: string; value: string; group?: string }[]>(() =>
  quarterOptions.value.map((q) => ({ label: q.label, value: q.id, ...(q.group ? { group: q.group } : {}) })),
)

const monthSelectItems = computed<{ label: string; value: string }[]>(() =>
  selectedQuarterMonths.value.map((m: any) => ({ label: m.name, value: m.id })),
)

// Membros como { label, value } para os AppSelect de "Responsáveis" (multiple).
const memberItems = computed<{ label: string; value: string }[]>(() =>
  members.value.map((m: any) => ({
    label: m.user?.name ?? m.name,
    value: m.user?.id ?? m.id,
  })),
)

const currentMonthData = computed(() => {
  const monthId = activeMonthId.value
  for (const quarter of quartersList.value) {
    const found = quarter.months?.find((m: any) => m.id === monthId)
    if (found) return found
  }
  return null
})

const syncPlacementSelection = () => {
  const monthId = activeMonthId.value
  const quarter =
    quartersList.value.find((q: any) => q.months?.some((m: any) => m.id === monthId)) ?? null
  placementSelection.value = {
    quarterId: quarter?.id ?? placementSelection.value.quarterId,
    monthId,
  }
}

watch([activityInfo, quartersList], syncPlacementSelection, { immediate: true })

const InfoActivity = async (): Promise<boolean> => {
  try {
    const fresh = await activityService.getActivityById(taskId.value)
    activityInfo.value = fresh
    // A próxima volta (e o painel) já encontram a versão nova no cache.
    try {
      queryClient.setQueryData(['activity', taskId.value], JSON.parse(JSON.stringify(fresh)))
    } catch {
      /* dado sem cópia possível: só não vai para o cache */
    }
    return true
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao buscar atividade')
    return false
  }
}

/**
 * Toda gravação desta tela termina aqui: sem isto o board de destino repinta o
 * card com o valor antigo até a própria request dele voltar.
 */
const publishCurrentActivity = (previousMonthId?: string | null) => {
  publishActivity(activityInfo.value, previousMonthId)
}

/**
 * Recarrega a atividade (subtarefas/anexos) e publica o resultado no board.
 *
 * Recarga que falhou deixa `activityInfo` com o estado ANTERIOR à gravação:
 * publicar nesse caso gravaria o dado velho no cache como se fosse novidade.
 */
const reloadAndPublish = async () => {
  if (await InfoActivity()) publishCurrentActivity()
}

// ─── Tags, documentos e herança ──────────────────────────────────────────────

const activityTags = computed<ActivityTag[]>(() =>
  (activityInfo.value?.tags ?? []).map((link: { tag: ActivityTag }) => link.tag),
)
const docs = computed<ActivityDocMeta[]>(() => activityInfo.value?.docs ?? [])
const inheritedDocs = computed<ActivityDocMeta[]>(
  () => activityInfo.value?.inheritedDocs ?? [],
)

/**
 * Documento e anexo vivem na atividade: mudou lá, recarrega e republica.
 *
 * A re-sincronização de `selectedSubtask` é obrigatória, não zelo: o modal de
 * subtarefa segura uma REFERÊNCIA ao objeto antigo, então sem isto o anexo
 * removido continuaria na tela até fechar e reabrir o modal. Era o que o
 * `deleteAttachment` desta view fazia antes de o `TaskAttachments` assumir.
 */
const reloadActivity = async () => {
  await reloadAndPublish()
  if (!selectedSubtask.value) return
  const fresh = activityInfo.value?.subtasks?.find(
    (s: { id: string }) => s.id === selectedSubtask.value.id,
  )
  if (fresh) selectedSubtask.value = fresh
}

/**
 * Desvincular tag NÃO exclui a tag: ela continua no catálogo da empresa. O
 * `tagIds` é o conjunto completo, então o que sai da lista sai do vínculo.
 */
const onTagsChange = async (next: ActivityTag[]) => {
  const previous = activityInfo.value?.tags ?? []
  // Otimista: o chip some (ou aparece) na hora, e volta se o servidor recusar.
  activityInfo.value = {
    ...activityInfo.value,
    tags: next.map((tag) => ({ tag })),
  }
  try {
    await activityService.patchActivity(taskId.value, {
      tagIds: next.map((t) => t.id),
    })
    publishCurrentActivity()
  } catch (error) {
    activityInfo.value = { ...activityInfo.value, tags: previous }
    showError(getApiErrorMessage(error, 'Erro ao salvar tags'))
  }
}

/** Abre a tarefa do módulo a partir da frente (link do documento herdado). */
const openParent = () => {
  const parentId = activityInfo.value?.parentId
  if (!parentId) return
  void router.push({
    path: `/tasks/${activeMonthId.value}/${parentId}`,
    query: route.query.company ? { company: route.query.company } : undefined,
  })
}

const findMembers = async () => {
  const id = localStorage.getItem('activeCompany')
  if (!id) return
  try {
    const response = await companiesServices.getCompanyMembers(id)
    members.value = response.data || response
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao buscar membros')
  }
}

const createSubtask = async () => {
  if (!formSubtask.value.title) return
  saving.value = true
  try {
    const created = await activityService.postActivity({
      title: formSubtask.value.title,
      description: formSubtask.value.description || '',
      priorityNumber: normalizePriority(formSubtask.value.priorityNumber, 0),
      dueDate: formSubtask.value.dueDate
        ? dateOnlyToUtcNoonIso(formSubtask.value.dueDate)
        : dateOnlyToUtcNoonIso(todayDateOnly()),
      monthId: activeMonthId.value,
      parentId: taskId.value,
      responsibleUserIds: formSubtask.value.responsibleUserIds,
    })
    if (formSubtask.value.attachment) {
      const fd = new FormData()
      fd.append('file', formSubtask.value.attachment)
      // O campo se chama "Anexo": escolher um `.md` aqui já é dizer que ele é
      // para ficar como arquivo. A escolha documento-ou-anexo mora na seção
      // Arquivos da subtarefa, depois que ela existe.
      await activityService.postActivityAttachment(created.id, fd, {
        asFile: isMarkdownFilename(formSubtask.value.attachment.name),
      })
    }
    await reloadAndPublish()
    formSubtask.value = {
      title: '',
      description: '',
      priorityNumber: 0,
      dueDate: '',
      responsibleUserIds: [],
      attachment: null,
    }
    showCreateSubtaskModal.value = false
    showSuccess('Subtarefa criada com sucesso')
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao criar subtarefa')
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  // Se a URL traz ?company=, garante que o contexto está correto antes de buscar
  const companyFromQuery = route.query.company as string | undefined
  if (companyFromQuery && companyFromQuery !== workspaceStore.activeCompanyId) {
    workspaceStore.setActiveCompany(companyFromQuery)
  }

  await Promise.all([InfoActivity(), findMembers()])
  loading.value = false
})

const editingSubtask = ref(false)
const saving = ref(false)
const deleting = ref<string | null>(null)

const showEditActivityModal = ref(false)
const formActivity = ref({
  title: '',
  description: '',
  priorityNumber: 0,
  dueDate: '',
  quarterId: '',
  monthId: '',
  responsibleUserIds: [] as string[],
  attachment: null as File | null,
})

/**
 * `v-model` de prioridade por NÍVEL que guarda o número CRU.
 *
 * O select só tem os 5 níveis (0 a 4; Urgente cobre 4 e 5, D3 da spec
 * board-tarefas-redesign). Os formulários guardam o número que veio do servidor
 * (ou da sugestão da IA, que também grava 1 a 5) e o select mostra o nível dele:
 * - tarefa com 5 abre como "Urgente" e, sem a pessoa mexer, salva 5 (antes o
 *   formulário já abria com 4 e rebaixava a tarefa em silêncio);
 * - "Aplicar sugestão" com 5 mostra "Urgente" (antes o select não achava a
 *   opção 5 e mostrava o placeholder "Sem prioridade", gravando 5 escondido).
 * Escolher outro nível grava o nível escolhido.
 */
function priorityByLevel(form: { value: { priorityNumber: number } }) {
  return computed<number>({
    get: () => priorityLevel(form.value.priorityNumber),
    set: (level) => {
      if (level === priorityLevel(form.value.priorityNumber)) return
      form.value.priorityNumber = level
    },
  })
}

const activityPriority = priorityByLevel(formActivity)
const subtaskPriority = priorityByLevel(formSubtask)

const formQuarterMonths = computed(() => {
  const quarter = quartersList.value.find((q: any) => q.id === formActivity.value.quarterId)
  return quarter?.months ?? []
})

// Meses do trimestre selecionado no FORM, como { label, value } para o AppSelect.
const formMonthSelectItems = computed<{ label: string; value: string }[]>(() =>
  formQuarterMonths.value.map((m: any) => ({ label: m.name, value: m.id })),
)

const changingMonth = ref(false)

const applyActivityResponse = (updated: any, monthId: string) => {
  activityInfo.value = {
    ...activityInfo.value,
    ...updated,
    monthId: getActivityMonthId(updated) ?? monthId,
    month: updated?.month ?? { id: monthId, name: currentMonthData.value?.name },
  }
}

const navigateToMonth = async (newMonthId: string) => {
  if (newMonthId === month.value) return
  await router.replace({
    name: 'task-details',
    params: { month: newMonthId, taskId: taskId.value },
    query: route.query,
  })
}

const changeActivityMonth = async (newMonthId: string) => {
  if (!newMonthId || newMonthId === activeMonthId.value || !activityInfo.value) return
  const previousMonthId = activeMonthId.value
  changingMonth.value = true
  try {
    // Troca rápida de mês pela barra lateral. O prazo acompanha o mês novo (o
    // realinhamento é feito pela API), então o aviso diz para onde a data foi:
    // mexer na entrega da pessoa sem ela ver é pior do que não mexer.
    const prazoAntes = activityInfo.value.dueDate ?? null
    const updated = await activityService.patchActivity(
      taskId.value,
      buildActivityMovePayload(activityInfo.value, newMonthId),
    )
    applyActivityResponse(updated, newMonthId)
    await navigateToMonth(newMonthId)
    syncPlacementSelection()
    publishCurrentActivity(previousMonthId)
    const prazoDepois = updated?.dueDate ?? null
    showSuccess(
      prazoDepois && prazoDepois !== prazoAntes
        ? `Mês atualizado. Entrega movida para ${formatDateOnly(prazoDepois)}`
        : 'Mês atualizado com sucesso',
    )
  } catch (error: any) {
    syncPlacementSelection()
    showError(error.response?.data?.message || 'Erro ao alterar mês')
  } finally {
    changingMonth.value = false
  }
}

const onPlacementQuarterChange = (quarterId: string) => {
  const months = quartersList.value.find((q: any) => q.id === quarterId)?.months ?? []
  const keepMonth = months.some((m: any) => m.id === placementSelection.value.monthId)
  const newMonthId = keepMonth ? placementSelection.value.monthId : (months[0]?.id ?? '')
  placementSelection.value = { quarterId, monthId: newMonthId }
  if (newMonthId && newMonthId !== activeMonthId.value) {
    changeActivityMonth(newMonthId)
  }
}

/**
 * A data digitada nesta edição manda. Sem esta trava, qualquer emissão do
 * select de mês (inclusive escolher o mês que já estava lá) reescrevia por
 * baixo a data de entrega que o usuário tinha acabado de selecionar.
 */
const dueDateTouched = ref(false)

const onFormDueDateChange = (value: string) => {
  formActivity.value.dueDate = value
  dueDateTouched.value = true
}

const onFormMonthChange = (newMonthId: string) => {
  const monthReallyChanged = newMonthId !== formActivity.value.monthId
  formActivity.value.monthId = newMonthId
  if (!monthReallyChanged || dueDateTouched.value) return

  const targetMonth = findMonthInQuarters(newMonthId, quartersList.value)
  if (!targetMonth) return

  const sourceDueDate = formActivity.value.dueDate || activityInfo.value?.dueDate
  if (!sourceDueDate) return

  formActivity.value.dueDate = dueDateForPlanningMonth(sourceDueDate, targetMonth)
}

const onFormQuarterChange = (quarterId: string) => {
  const months = quartersList.value.find((q: any) => q.id === quarterId)?.months ?? []
  const keepMonth = months.some((m: any) => m.id === formActivity.value.monthId)
  formActivity.value.quarterId = quarterId
  if (!keepMonth) {
    const newMonthId = months[0]?.id ?? ''
    // Quem grava `monthId` é o `onFormMonthChange`: gravar aqui antes fazia a
    // guarda de "o mês mudou mesmo?" ver os dois iguais e pular o realinhamento,
    // deixando a troca de trimestre com um comportamento diferente da troca de mês.
    if (newMonthId) onFormMonthChange(newMonthId)
    else formActivity.value.monthId = ''
  }
}

const openEditActivityModal = () => {
  const monthId = getActivityMonthId(activityInfo.value) ?? month.value
  const quarter =
    quartersList.value.find((q: any) => q.months?.some((m: any) => m.id === monthId)) ?? null
  formActivity.value = {
    title: activityInfo.value.title,
    description: activityInfo.value.description || '',
    priorityNumber: normalizePriority(activityInfo.value.priorityNumber, 0),
    dueDate: activityInfo.value.dueDate ? isoToDateOnly(activityInfo.value.dueDate) : '',
    quarterId: quarter?.id ?? '',
    monthId,
    responsibleUserIds: getResponsibleUserIds(activityInfo.value),
    attachment: null,
  }
  dueDateTouched.value = false
  suggest.value = null
  showEditActivityModal.value = true
}

const updateActivity = async () => {
  if (!formActivity.value.title || !activityInfo.value) return
  saving.value = true
  const previousMonthId = activeMonthId.value
  const newMonthId = formActivity.value.monthId || previousMonthId
  const monthChanged = newMonthId !== previousMonthId
  try {
    // A data que vai para a API é exatamente a que está no formulário, com ou
    // sem troca de mês: nada de recalcular por baixo depois que o usuário
    // escolheu o dia. Campo vazio vira `null` para conseguir apagar a data.
    const updated = await activityService.patchActivity(taskId.value, {
      title: formActivity.value.title,
      description: formActivity.value.description || '',
      priorityNumber: normalizePriority(formActivity.value.priorityNumber, 0),
      dueDate: dueDatePatchValue(formActivity.value.dueDate),
      monthId: newMonthId,
      responsibleUserIds: formActivity.value.responsibleUserIds,
    })
    // O anexo saiu daqui: a edição da atividade não sobe mais arquivo junto. A
    // seção Arquivos do modal (`TaskAttachments`) sobe na hora, com progresso e
    // vários de uma vez, e recarrega sozinha. Guardar um arquivo escolhido para
    // enviar só no "Salvar" era o motivo de o upload parecer que sumiu quando a
    // pessoa fechava o modal sem salvar.
    applyActivityResponse(updated, newMonthId)
    if (monthChanged) {
      await navigateToMonth(newMonthId)
    }
    syncPlacementSelection()
    // Fora do `if (monthChanged)` de propósito: era exatamente esse recuo que
    // deixava a edição comum (título, prioridade, data, responsáveis) sem
    // atualizar nada no board de destino.
    publishCurrentActivity(monthChanged ? previousMonthId : null)
    showEditActivityModal.value = false
    showSuccess('Atividade atualizada com sucesso')
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao atualizar atividade')
  } finally {
    saving.value = false
  }
}

const deleteSubtask = async (task: any) => {
  deleting.value = task.id
  try {
    await activityService.deleteActivity(task.id)
    await reloadAndPublish()
    showSubtaskModal.value = false
    showSuccess('Subtarefa deletada com sucesso')
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao deletar subtarefa')
  } finally {
    deleting.value = null
  }
}

const openSubtaskModal = (task: any) => {
  selectedSubtask.value = task
  editingSubtask.value = false
  formSubtask.value = {
    title: task.title,
    description: task.description || '',
    priorityNumber: normalizePriority(task.priorityNumber, 0),
    dueDate: task.dueDate ? isoToDateOnly(task.dueDate) : '',
    responsibleUserIds: task.responsibles?.map((r: any) => r.userId) ?? [],
    attachment: null,
  }
  showSubtaskModal.value = true
}

/**
 * Leva a subtarefa para a tela de detalhe, que é a mesma da tarefa: lá ela tem
 * documentos `.md`, anexos, tags e histórico. O modal continua servindo para o
 * ajuste rápido de título, prazo e responsável.
 */
const openSubtaskPage = (task: { id: string } | null) => {
  if (!task?.id) return
  showSubtaskModal.value = false
  void router.push({
    path: `/tasks/${route.params.month}/${task.id}`,
    query: route.query.company ? { company: route.query.company } : undefined,
  })
}

const updateSubtask = async () => {
  if (!selectedSubtask.value || !formSubtask.value.title) return
  saving.value = true
  try {
    await activityService.patchActivity(selectedSubtask.value.id, {
      title: formSubtask.value.title,
      description: formSubtask.value.description || '',
      priorityNumber: normalizePriority(formSubtask.value.priorityNumber, 0),
      // Campo vazio limpa a data (null explicito), não mantém a antiga.
      dueDate: dueDatePatchValue(formSubtask.value.dueDate),
      monthId: activeMonthId.value,
      parentId: taskId.value,
      responsibleUserIds: formSubtask.value.responsibleUserIds,
    })
    if (formSubtask.value.attachment) {
      const fd = new FormData()
      fd.append('file', formSubtask.value.attachment)
      await activityService.postActivityAttachment(selectedSubtask.value.id, fd, {
        asFile: isMarkdownFilename(formSubtask.value.attachment.name),
      })
    }
    await reloadAndPublish()
    showSubtaskModal.value = false
    showSuccess('Subtarefa atualizada com sucesso')
  } catch (error: any) {
    showError(error.response?.data?.message || 'Erro ao atualizar subtarefa')
  } finally {
    saving.value = false
  }
}

// ─── Descrição: derivada em `computed`, NUNCA chamada do template ────────────
//
// Converter/sanitizar HTML é O(tamanho do documento). Chamado direto no template,
// isso roda a CADA RE-RENDER — e no caso do resumo das subtarefas, uma vez por
// subtarefa por render. Com o painel re-renderizando enquanto se digita, era
// trabalho suficiente para estourar o orçamento de 16ms do frame e derrubar a
// tela para algo perto de 10fps. `computed` recalcula só quando a entrada muda.
const descriptionHtml = computed(() => toEditorHtmlCached(activityInfo.value?.description ?? ''))

const selectedSubtaskHtml = computed(() =>
  toEditorHtmlCached(selectedSubtask.value?.description ?? ''),
)

/** Resumo de uma linha por subtarefa, calculado uma vez por mudança da lista. */
const subtaskSummaries = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {}
  for (const task of subtasks.value) {
    if (task?.description) out[task.id] = htmlToPlainText(task.description)
  }
  return out
})

const goBack = () => {
  router.push(`/tasks/${activeMonthId.value}`)
}

const subtasks = computed(() => activityInfo.value?.subtasks ?? [])
const responsibles = computed(() => activityInfo.value?.responsibles ?? [])

const pageMonthLabel = computed(() => currentMonthData.value?.name ?? 'Mês')

// Status e prioridade: a fonte única (task-meta). Esta tela tinha a escala
// DECRESCENTE (P0 vermelho = crítica), oposta à do formulário e do board.
const getStatusConfig = (status: string) => statusSpec(status)

const statusConfig = computed(() => getStatusConfig(activityInfo.value?.status ?? 'TODO'))

const getPriorityMeta = (priority: unknown) => prioritySpec(priority)

const toggleSubtaskStatus = async (task: any) => {
  const previousStatus = task.status
  const newStatus = previousStatus === 'DONE' ? 'TODO' : 'DONE'
  task.status = newStatus
  try {
    await activityService.patchActivityStatus(task.id, newStatus)
    // O card do board mostra o progresso das subtarefas: publicar mantém o
    // contador certo sem esperar o refetch do board.
    publishCurrentActivity()
    showSuccess('Status atualizado com sucesso')
  } catch (error: any) {
    // Rollback: sem isto a subtarefa ficava marcada na tela depois de a
    // gravação falhar, e o contador de progresso mentia até o próximo refetch.
    task.status = previousStatus
    showError(error.response?.data?.message || 'Erro ao atualizar status')
  }
}

const formatDate = (date: string | null) => {
  if (!date) return null
  return formatDateOnly(date)
}

const onSubtaskFileChange = (f: File | File[]) => {
  const file = Array.isArray(f) ? f[0] : f
  if (file && file.size > 10 * 1024 * 1024) {
    showError('O arquivo excede o limite de 10MB')
    formSubtask.value.attachment = null
    return
  }
  formSubtask.value.attachment = file ?? null
}

// Ponte do `<input type="file">` nativo do modal de CRIAR subtarefa, que ainda
// anexa um arquivo junto com a criação (a atividade ainda não existe, então não
// há para onde subir antes). Zerar `input.value` permite escolher o mesmo
// arquivo de novo; cancelar o seletor não mexe no anexo já escolhido.
const onSubtaskFilePick = (e: Event) => {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) onSubtaskFileChange(file)
}
</script>

<template>
  <div v-if="activityInfo" class="detail-page">
    <header class="page-top">
      <button type="button" class="back-btn press" @click="goBack">
        <ArrowLeft :size="15" />
        Voltar
      </button>
      <nav class="breadcrumb" aria-label="Navegação">
        <span>Tarefas</span>
        <ChevronRight :size="12" class="breadcrumb-sep" />
        <span>{{ pageMonthLabel }}</span>
      </nav>
    </header>

    <div class="detail-grid">
      <div class="main-col">
        <section class="panel">
          <div class="title-row">
            <div class="title-main">
              <span class="eyebrow">
                <FileText :size="11" />
                Atividade
              </span>
              <h1 class="task-title">{{ activityInfo.title }}</h1>
            </div>
            <button
              type="button"
              class="icon-btn press"
              aria-label="Editar atividade"
              @click="openEditActivityModal"
            >
              <Pencil :size="15" />
            </button>
          </div>
          <!-- eslint-disable-next-line vue/no-v-html - `toEditorHtml` sanitiza
               com DOMPurify e escapa descrição legada em texto plano. Este
               v-html era XSS armazenado: a descrição é escrita por usuário e o
               servidor só passou a sanitizar na escrita nesta rodada, então a
               leitura continua sendo a defesa do conteúdo que já está no banco. -->
          <div
            v-if="activityInfo.description"
            class="task-prose desc-body"
            v-html="descriptionHtml"
          />
          <p v-else class="desc-empty">Sem descrição</p>
        </section>

        <!-- Documentos do módulo (só quando esta tarefa é uma frente) -->
        <InheritedDocs
          v-if="inheritedDocs.length"
          :docs="inheritedDocs"
          :parent-id="activityInfo.parentId"
          :company-id="companyId"
          @open-parent="openParent"
        />

        <!-- Documentos markdown: onde a spec da tarefa mora -->
        <section class="panel">
          <TaskDocs
            :activity-id="taskId"
            :docs="docs"
            :company-id="companyId"
            @changed="reloadActivity"
          />
        </section>

        <section class="panel">
          <header class="panel-head">
            <div class="panel-head-left">
              <ListChecks :size="16" />
              <h2 class="panel-title">Subtarefas</h2>
              <span class="count-badge">{{ subtasks.length }}</span>
            </div>
            <button type="button" class="btn-secondary press" @click="showCreateSubtaskModal = true">
              <Plus :size="14" />
              Nova subtarefa
            </button>
          </header>

          <div v-if="subtasks.length" class="subtask-list">
            <div
              v-for="task in subtasks"
              :key="task.id"
              class="subtask-item"
              :class="{ done: task.status === 'DONE' }"
            >
              <button
                type="button"
                class="check-btn press"
                :aria-label="task.status === 'DONE' ? 'Marcar como pendente' : 'Marcar como concluída'"
                @click.stop="toggleSubtaskStatus(task)"
              >
                <CheckCircle2 v-if="task.status === 'DONE'" :size="18" class="check-on" />
                <Circle v-else :size="18" class="check-off" />
              </button>

              <div class="subtask-body clickable" @click="openSubtaskModal(task)">
                <div class="subtask-top">
                  <span class="subtask-title">{{ task.title }}</span>
                  <Pill :icon="getPriorityMeta(task.priorityNumber).icon" :color="getPriorityMeta(task.priorityNumber).token" size="sm">
                    {{ getPriorityMeta(task.priorityNumber).label }}
                  </Pill>
                </div>
                <!-- Resumo em UMA linha: aqui a descrição não pode vir como HTML
                     (mostraria as tags) nem como interpolação crua do campo
                     (idem, depois de a descrição virar texto rico). -->
                <p v-if="task.description" class="subtask-desc">
                  {{ subtaskSummaries[task.id] }}
                </p>
                <div class="subtask-meta">
                  <Pill :icon="getStatusConfig(task.status).icon" :color="getStatusConfig(task.status).token">
                    {{ getStatusConfig(task.status).label }}
                  </Pill>
                  <Pill v-if="task.dueDate" :icon="Calendar" color="var(--text-3)">
                    {{ formatDate(task.dueDate) }}
                  </Pill>
                </div>
                <div v-if="task.responsibles?.length" class="avatar-row">
                  <PersonAvatar
                    v-for="r in task.responsibles"
                    :id="r.userId"
                    :key="r.userId"
                    :name="r.user.name"
                    :size="22"
                    variant="soft"
                    :title="r.user.name"
                  />
                </div>
              </div>

              <button
                type="button"
                class="icon-btn icon-btn--danger press"
                aria-label="Excluir subtarefa"
                :disabled="deleting === task.id"
                @click.stop="deleteSubtask(task)"
              >
                <Loader2 v-if="deleting === task.id" :size="15" class="spin" />
                <Trash2 v-else :size="15" />
              </button>
            </div>
          </div>

          <EmptyState
            v-else
            :icon="ListChecks"
            title="Nenhuma subtarefa"
            description="Quebre o trabalho em passos menores para acompanhar o progresso."
          >
            <template #action>
              <button type="button" class="btn-primary press" @click="showCreateSubtaskModal = true">
                <Plus :size="14" />
                Nova subtarefa
              </button>
            </template>
          </EmptyState>
        </section>
      </div>

      <aside class="side-col">
        <section class="panel meta-panel">
          <header class="panel-head panel-head--compact">
            <div class="panel-head-left">
              <Info :size="15" />
              <h2 class="panel-title">Informações</h2>
            </div>
          </header>

          <dl class="meta-list">
            <div class="meta-row">
              <dt>Status</dt>
              <dd>
                <Pill :icon="statusConfig.icon" :color="statusConfig.token">
                  {{ statusConfig.label }}
                </Pill>
              </dd>
            </div>

            <div v-if="quarterOptions.length" class="meta-row">
              <dt>Trimestre</dt>
              <dd>
                <AppSelect
                  :model-value="placementSelection.quarterId"
                  :items="quarterSelectItems"
                  label="Trimestre"
                  density="compact"
                  :disabled="changingMonth"
                  @update:model-value="onPlacementQuarterChange(String($event))"
                />
              </dd>
            </div>

            <div v-if="selectedQuarterMonths.length" class="meta-row">
              <dt>Mês</dt>
              <dd class="meta-month">
                <AppSelect
                  :model-value="placementSelection.monthId"
                  :items="monthSelectItems"
                  label="Mês"
                  density="compact"
                  :disabled="changingMonth || selectedQuarterMonths.length <= 1"
                  @update:model-value="changeActivityMonth(String($event))"
                />
                <Loader2 v-if="changingMonth" :size="14" class="spin meta-loading" />
              </dd>
            </div>

            <div class="meta-row">
              <dt>Prioridade</dt>
              <dd>
                <Pill :icon="getPriorityMeta(activityInfo.priorityNumber).icon" :color="getPriorityMeta(activityInfo.priorityNumber).token">
                  {{ getPriorityMeta(activityInfo.priorityNumber).label }}
                </Pill>
              </dd>
            </div>

            <div class="meta-row">
              <dt>Criado em</dt>
              <dd class="meta-value">
                <Clock :size="13" />
                {{ formatDate(activityInfo.createdAt) }}
              </dd>
            </div>

            <div v-if="activityInfo.dueDate" class="meta-row">
              <dt>Entrega</dt>
              <dd class="meta-value">
                <CalendarClock :size="13" />
                {{ formatDate(activityInfo.dueDate) }}
              </dd>
            </div>

            <div v-if="responsibles.length" class="meta-row meta-row--stack">
              <dt>Responsáveis</dt>
              <dd>
                <div class="responsible-list">
                  <span
                    v-for="r in responsibles"
                    :key="r.userId"
                    class="responsible-chip"
                    :title="r.user.name"
                  >
                    <PersonAvatar :id="r.userId" :name="r.user.name" :size="20" variant="soft" decorative />
                    <span class="responsible-name">{{ r.user.name }}</span>
                  </span>
                </div>
              </dd>
            </div>
          </dl>
        </section>

        <!-- Tags: cria digitando, reusa da empresa. Remover desvincula da
             tarefa; a tag continua no catálogo. -->
        <section class="panel">
          <header class="panel-head panel-head--compact">
            <div class="panel-head-left">
              <TagIcon :size="15" />
              <h2 class="panel-title">Tags</h2>
            </div>
          </header>
          <div class="panel-body">
            <TagInput
              :model-value="activityTags"
              :company-id="companyId"
              @update:model-value="onTagsChange"
            />
          </div>
        </section>

        <!-- Arquivos: markup vive só no TaskAttachments -->
        <section class="panel">
          <div class="panel-body">
            <TaskAttachments
              :activity-id="taskId"
              :attachments="activityInfo.attachments ?? []"
              :company-id="companyId"
              @changed="reloadActivity"
            />
          </div>
        </section>

        <!-- Cards da ala Marketing ligados (carga à parte; sem card, nem o cartão aparece) -->
        <TaskMarketingCards v-if="taskId" class="panel" :activity-id="taskId" :company-id="companyId" variant="page" />

      </aside>

      <CommentsPanel
        class="comments-wide"
        entity-type="ACTIVITY"
        :entity-id="taskId"
        title="Comentários da atividade"
      />
    </div>
  </div>

  <div v-else-if="loading" class="detail-page detail-page--center">
    <div class="loading-wrap">
      <Skeleton type="text" />
      <Skeleton type="block" />
      <Skeleton type="card" />
    </div>
  </div>

  <div v-else class="detail-page detail-page--center">
    <EmptyState :icon="AlertCircle" title="Tarefa não encontrada" description="Ela pode ter sido removida ou o link está incorreto.">
      <template #action>
        <button type="button" class="btn-secondary press" @click="goBack">
          <ArrowLeft :size="14" />
          Voltar
        </button>
      </template>
    </EmptyState>
  </div>

  <AppDialog v-model="showEditActivityModal" label="Editar atividade" size="xl" :loading="saving">
    <div class="dialog-header">
      <div class="dialog-head-main">
        <span class="dialog-head-icon"><Pencil :size="16" /></span>
        <span class="dialog-title-text">Editar atividade</span>
      </div>
      <button type="button" class="icon-btn press" aria-label="Fechar" :disabled="saving" @click="showEditActivityModal = false">
        <X :size="16" />
      </button>
    </div>

    <div class="dialog-body">
      <div class="field-ai-row">
        <label class="field field-grow">
          <span class="view-label">Título *</span>
          <input v-model="formActivity.title" class="field-input" type="text" />
        </label>
        <button
          type="button"
          class="btn-secondary press ai-btn"
          :disabled="loadingSuggest"
          @click="improveWithAI"
        >
          <Loader2 v-if="loadingSuggest" :size="14" class="spin" />
          <Lightbulb v-else :size="15" />
          Aprimorar com IA
        </button>
      </div>

      <div v-if="suggest" class="suggest-card">
        <div class="suggest-head">
          <Sparkles :size="16" />
          <span>Sugestões de IA</span>
        </div>

        <div v-if="suggest.improvedDescription" class="suggest-section">
          <span class="suggest-label">Descrição Aprimorada:</span>
          <p class="suggest-text">{{ suggest.improvedDescription }}</p>
        </div>

        <div v-if="suggest.suggestedSubtasks?.length" class="suggest-section">
          <span class="suggest-label">Subtarefas Sugeridas:</span>
          <div class="suggest-list">
            <div
              v-for="(task, i) in suggest.suggestedSubtasks"
              :key="i"
              class="suggest-task"
              :class="{ 'suggest-task--done': isSubtaskCreated(task) }"
            >
              <div class="suggest-task-main">
                <CheckCircle2 v-if="isSubtaskCreated(task)" :size="15" class="suggest-check" />
                <span class="suggest-task-title">{{ task }}</span>
              </div>
              <button
                type="button"
                class="icon-btn press"
                aria-label="Criar subtarefa a partir da sugestão"
                :disabled="isSubtaskCreated(task)"
                @click="openQuickSubtask(task)"
              >
                <Plus :size="14" />
              </button>
            </div>
          </div>
        </div>

        <div v-if="suggest.suggestedPriority" class="suggest-section">
          <span class="suggest-label">Prioridade Sugerida:</span>
          <Pill :icon="getPriorityMeta(suggest.suggestedPriority).icon" :color="getPriorityMeta(suggest.suggestedPriority).token">
            {{ getPriorityMeta(suggest.suggestedPriority).label }}
          </Pill>
        </div>

        <div class="suggest-actions">
          <button
            v-if="suggest.improvedDescription || suggest.suggestedPriority"
            type="button"
            class="btn-primary press"
            @click="applySuggestion"
          >
            <Check :size="14" />
            Aplicar sugestão
          </button>
          <button type="button" class="btn-ghost press" @click="dismissSuggestion">
            Descartar
          </button>
        </div>
      </div>

      <div class="field">
        <span class="view-label">Descrição</span>
        <TaskDescriptionEditor
          :model-value="formActivity.description"
          field-label="Descrição da atividade"
          variant="field"
          min-height="112px"
          hide-count
          @save="formActivity.description = $event"
        />
      </div>

      <div class="field-row">
        <div class="field">
          <span class="view-label">Prioridade</span>
          <AppSelect
            v-model="activityPriority"
            :items="PRIORITY_OPTIONS"
            density="compact"
            placeholder="Sem prioridade"
            label="Prioridade"
          />
        </div>
        <label class="field">
          <span class="view-label">Data de Entrega</span>
          <DateField
            :model-value="formActivity.dueDate"
            class="field-input"
            @update:model-value="onFormDueDateChange"
          />
        </label>
      </div>

      <div v-if="quarterOptions.length" class="field-row">
        <div class="field">
          <span class="view-label">Trimestre</span>
          <AppSelect
            :model-value="formActivity.quarterId"
            :items="quarterSelectItems"
            label="Trimestre"
            density="compact"
            @update:model-value="onFormQuarterChange(String($event))"
          />
        </div>
        <div class="field">
          <span class="view-label">Mês</span>
          <AppSelect
            :model-value="formActivity.monthId"
            :items="formMonthSelectItems"
            label="Mês"
            density="compact"
            @update:model-value="onFormMonthChange(String($event))"
          />
        </div>
      </div>

      <div class="field">
        <span class="view-label">Responsáveis</span>
        <AppSelect
          multiple
          chip-avatars
          :model-value="formActivity.responsibleUserIds"
          :items="memberItems"
          label="Responsáveis"
          density="compact"
          placeholder="Selecione os responsáveis"
          @update:model-value="formActivity.responsibleUserIds = ($event as string[])"
        />
      </div>

      <div class="view-field">
        <span class="view-label">Tags</span>
        <TagInput
          :model-value="activityTags"
          :company-id="companyId"
          @update:model-value="onTagsChange"
        />
      </div>

      <!-- Arquivos: o mesmo componente do resto do app, com upload múltiplo e
           progresso. O antigo "escolher UM arquivo" saiu junto com o markup
           duplicado. -->
      <div class="view-field">
        <TaskAttachments
          :activity-id="taskId"
          :attachments="activityInfo.attachments ?? []"
          :company-id="companyId"
          @changed="reloadActivity"
        />
      </div>
    </div>

    <div class="dialog-actions">
      <button type="button" class="btn-ghost press" :disabled="saving" @click="showEditActivityModal = false">
        Cancelar
      </button>
      <button
        type="button"
        class="btn-primary press"
        :disabled="!formActivity.title || saving"
        @click="updateActivity"
      >
        <Loader2 v-if="saving" :size="14" class="spin" />
        Salvar
      </button>
    </div>
  </AppDialog>

  <AppDialog v-model="showCreateSubtaskModal" label="Nova subtarefa" size="md" :loading="saving">
    <div class="dialog-header">
      <div class="dialog-head-main">
        <span class="dialog-head-icon"><Plus :size="16" /></span>
        <span class="dialog-title-text">Nova subtarefa</span>
      </div>
      <button type="button" class="icon-btn press" aria-label="Fechar" :disabled="saving" @click="showCreateSubtaskModal = false">
        <X :size="16" />
      </button>
    </div>

    <div class="dialog-body">
      <label class="field">
        <span class="view-label">Título *</span>
        <input v-model="formSubtask.title" class="field-input" type="text" />
      </label>

      <div class="field">
        <span class="view-label">Descrição</span>
        <TaskDescriptionEditor
          :model-value="formSubtask.description"
          field-label="Descrição da subtarefa"
          variant="field"
          min-height="84px"
          hide-count
          @save="formSubtask.description = $event"
        />
      </div>

      <div class="field-row">
        <div class="field">
          <span class="view-label">Prioridade</span>
          <AppSelect
            v-model="subtaskPriority"
            :items="PRIORITY_OPTIONS"
            density="compact"
            placeholder="Sem prioridade"
            label="Prioridade da subtarefa"
          />
        </div>
        <label class="field">
          <span class="view-label">Data de Entrega</span>
          <DateField v-model="formSubtask.dueDate" class="field-input" />
        </label>
      </div>

      <div class="field">
        <span class="view-label">Responsáveis</span>
        <AppSelect
          multiple
          chip-avatars
          :model-value="formSubtask.responsibleUserIds"
          :items="memberItems"
          label="Responsáveis"
          density="compact"
          placeholder="Selecione os responsáveis"
          @update:model-value="formSubtask.responsibleUserIds = ($event as string[])"
        />
      </div>

      <div class="field">
        <span class="view-label">Anexo</span>
        <div class="file-pick">
          <label class="file-btn press">
            <Paperclip :size="14" />
            <span>{{ formSubtask.attachment ? 'Trocar arquivo' : 'Escolher arquivo' }}</span>
            <input type="file" class="file-hidden" accept="*/*" @change="onSubtaskFilePick" />
          </label>
          <span v-if="formSubtask.attachment" class="file-name">{{ formSubtask.attachment.name }}</span>
          <button
            v-if="formSubtask.attachment"
            type="button"
            class="icon-btn press"
            aria-label="Remover anexo selecionado"
            @click="formSubtask.attachment = null"
          >
            <X :size="14" />
          </button>
        </div>
      </div>
    </div>

    <div class="dialog-actions">
      <button type="button" class="btn-ghost press" :disabled="saving" @click="showCreateSubtaskModal = false">
        Cancelar
      </button>
      <button
        type="button"
        class="btn-primary press"
        :disabled="!formSubtask.title || saving"
        @click="createSubtask"
      >
        <Loader2 v-if="saving" :size="14" class="spin" />
        Criar
      </button>
    </div>
  </AppDialog>

  <AppDialog
    v-model="showSubtaskModal"
    label="Detalhes da subtarefa"
    size="xl"
    :loading="saving || deleting === selectedSubtask?.id"
  >
    <template v-if="selectedSubtask">
      <div class="dialog-header">
        <div class="dialog-head-main">
          <span class="dialog-head-icon"><CheckCircle2 :size="16" /></span>
          <span class="dialog-title-text">Detalhes da subtarefa</span>
        </div>
        <div class="dialog-head-actions">
          <!--
            Abrir em tela cheia. Este modal edita título, descrição e prazo, mas
            documento `.md` e anexo só existem na tela de detalhe — e sem este
            caminho a subtarefa ficava sem nenhum: era criada só com título, e
            não abria em lugar nenhum onde o resto pudesse ser adicionado.
          -->
          <button
            type="button"
            class="icon-btn press"
            aria-label="Abrir subtarefa em tela cheia"
            title="Abrir em tela cheia (documentos, anexos e histórico)"
            :disabled="saving"
            @click="openSubtaskPage(selectedSubtask)"
          >
            <Maximize2 :size="15" />
          </button>
          <button
            type="button"
            class="icon-btn press"
            :aria-label="editingSubtask ? 'Cancelar edição' : 'Editar'"
            :disabled="saving"
            @click="editingSubtask = !editingSubtask"
          >
            <X v-if="editingSubtask" :size="16" />
            <Pencil v-else :size="16" />
          </button>
          <button
            type="button"
            class="icon-btn icon-btn--danger press"
            aria-label="Excluir subtarefa"
            :disabled="deleting === selectedSubtask?.id"
            @click="deleteSubtask(selectedSubtask)"
          >
            <Loader2 v-if="deleting === selectedSubtask?.id" :size="15" class="spin" />
            <Trash2 v-else :size="15" />
          </button>
          <button type="button" class="icon-btn press" aria-label="Fechar" :disabled="saving" @click="showSubtaskModal = false">
            <X :size="16" />
          </button>
        </div>
      </div>

      <div class="dialog-body">
        <template v-if="!editingSubtask">
          <div class="view-field">
            <span class="view-label">Título</span>
            <p class="view-value view-value--title">{{ selectedSubtask.title }}</p>
          </div>

          <div class="view-pills">
            <Pill :icon="getStatusConfig(selectedSubtask.status).icon" :color="getStatusConfig(selectedSubtask.status).token">
              {{ getStatusConfig(selectedSubtask.status).label }}
            </Pill>
            <Pill :icon="getPriorityMeta(selectedSubtask.priorityNumber).icon" :color="getPriorityMeta(selectedSubtask.priorityNumber).token">
              {{ getPriorityMeta(selectedSubtask.priorityNumber).label }}
            </Pill>
          </div>

          <div v-if="selectedSubtask.description" class="view-field">
            <span class="view-label">Descrição</span>
            <!-- eslint-disable-next-line vue/no-v-html - sanitizado por `toEditorHtml` -->
            <div
              class="view-value task-prose desc-body"
              v-html="selectedSubtaskHtml"
            />
          </div>

          <div class="view-field">
            <TaskAttachments
              :activity-id="selectedSubtask.id"
              :attachments="selectedSubtask.attachments ?? []"
              :company-id="companyId"
              compact
              @changed="reloadActivity"
            />
          </div>

          <div class="view-grid">
            <div v-if="selectedSubtask.responsibles?.length" class="view-field">
              <span class="view-label">Responsáveis</span>
              <div class="responsible-list">
                <span
                  v-for="r in selectedSubtask.responsibles"
                  :key="r.userId"
                  class="responsible-chip"
                  :title="r.user.name"
                >
                  <PersonAvatar :id="r.userId" :name="r.user.name" :size="20" variant="soft" decorative />
                  <span class="responsible-name">{{ r.user.name }}</span>
                </span>
              </div>
            </div>
            <div v-if="selectedSubtask.dueDate" class="view-field">
              <span class="view-label">Entrega</span>
              <span class="meta-value">
                <Calendar :size="13" />
                {{ formatDate(selectedSubtask.dueDate) }}
              </span>
            </div>
          </div>
        </template>

        <template v-else>
          <label class="field">
            <span class="view-label">Título *</span>
            <input v-model="formSubtask.title" class="field-input" type="text" />
          </label>

          <div class="field">
            <span class="view-label">Descrição</span>
            <TaskDescriptionEditor
              :model-value="formSubtask.description"
              field-label="Descrição da subtarefa"
              variant="field"
              min-height="84px"
              hide-count
              @save="formSubtask.description = $event"
            />
          </div>

          <div class="field-row">
            <div class="field">
              <span class="view-label">Prioridade</span>
              <AppSelect
                v-model="subtaskPriority"
                :items="PRIORITY_OPTIONS"
                density="compact"
                placeholder="Sem prioridade"
                label="Prioridade da subtarefa"
              />
            </div>
            <label class="field">
              <span class="view-label">Data de Entrega</span>
              <DateField v-model="formSubtask.dueDate" class="field-input" />
            </label>
          </div>

          <div class="field">
            <span class="view-label">Responsáveis</span>
            <AppSelect
              multiple
              chip-avatars
              :model-value="formSubtask.responsibleUserIds"
              :items="memberItems"
              label="Responsáveis"
              density="compact"
              placeholder="Selecione os responsáveis"
              @update:model-value="formSubtask.responsibleUserIds = ($event as string[])"
            />
          </div>

          <div class="view-field">
            <TaskAttachments
              :activity-id="selectedSubtask.id"
              :attachments="selectedSubtask.attachments ?? []"
              :company-id="companyId"
              @changed="reloadActivity"
            />
          </div>
        </template>
      </div>

      <div class="dialog-actions">
        <template v-if="editingSubtask">
          <button type="button" class="btn-ghost press" :disabled="saving" @click="editingSubtask = false">Cancelar</button>
          <button
            type="button"
            class="btn-primary press"
            :disabled="!formSubtask.title || saving"
            @click="updateSubtask"
          >
            <Loader2 v-if="saving" :size="14" class="spin" />
            Salvar
          </button>
        </template>
        <button v-else type="button" class="btn-secondary press" @click="showSubtaskModal = false">
          Fechar
        </button>
      </div>
    </template>
  </AppDialog>

  <AppDialog v-model="showQuickSubtaskModal" label="Criar subtarefa" size="sm" :loading="saving">
    <div class="dialog-header">
      <div class="dialog-head-main">
        <span class="dialog-head-icon"><Sparkles :size="16" /></span>
        <span class="dialog-title-text">Criar subtarefa</span>
      </div>
      <button type="button" class="icon-btn press" aria-label="Fechar" :disabled="saving" @click="showQuickSubtaskModal = false">
        <X :size="16" />
      </button>
    </div>

    <div class="dialog-body">
      <div class="field">
        <label class="view-label" for="quick-subtask-title">Título da subtarefa</label>
        <input
          id="quick-subtask-title"
          v-model="quickSubtaskTitle"
          class="field-input"
          type="text"
          autofocus
        />
      </div>

      <!--
        Descrição na CRIAÇÃO. Antes a subtarefa nascia só com título e a
        descrição ia vazia por decisão do código, não da pessoa: quem quisesse
        explicar o que era a subtarefa tinha que criar, reabrir e editar.
      -->
      <div class="field">
        <label class="view-label" for="quick-subtask-desc">Descrição (opcional)</label>
        <textarea
          id="quick-subtask-desc"
          v-model="quickSubtaskDescription"
          class="field-input field-input--area"
          rows="4"
          placeholder="O que precisa ser feito nesta subtarefa?"
        />
        <p class="field-hint">
          Depois de criar, dá para abrir a subtarefa e acrescentar documentos e anexos.
        </p>
      </div>
    </div>

    <div class="dialog-actions">
      <button type="button" class="btn-ghost press" :disabled="saving" @click="showQuickSubtaskModal = false">
        Cancelar
      </button>
      <button
        type="button"
        class="btn-primary press"
        :disabled="!quickSubtaskTitle || saving"
        @click="createQuickSubtask"
      >
        <Loader2 v-if="saving" :size="14" class="spin" />
        <Plus v-else :size="14" />
        Criar
      </button>
    </div>
  </AppDialog>

</template>

<style scoped>
/* Sem cap de largura nem centralização: esta era a página MAIS estreita do app
   (1200px, contra 1600px do board) e é justamente a que carrega o editor de
   documento em duas colunas. Com a sobra da tela desperdiçada nas laterais,
   markdown e preview ficavam com ~430px cada e a leitura da spec era péssima.
   O que precisa de cap é o texto corrido, e esse cap vive no bloco de texto. */
.detail-page {
  padding: 24px 28px;
  width: 100%;
}

.detail-page--center {
  min-height: 60vh;
  display: flex;
  align-items: center;
  justify-content: center;
}

.page-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}

.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-2);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: color var(--motion-fast) var(--motion-ease);
}

.back-btn:hover {
  color: var(--text);
}

.breadcrumb {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-3);
}

.breadcrumb-sep {
  opacity: 0.5;
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 16px;
  align-items: start;
}

.main-col,
.side-col {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.comments-wide {
  grid-column: 1 / -1;
}

.panel {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

/* O `.panel` não tem padding porque nem todo conteúdo quer um: abas de
   documento e listas com divisória precisam ir de ponta a ponta. Quem é bloco
   comum (tags, arquivos) entra por aqui e ganha o respiro. Sem isto, um campo
   com borda própria encostava na borda do cartão e virava linha dupla. */
.panel-body {
  padding: 12px 14px 14px;
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  color: var(--text);
}

.panel-head--compact {
  padding: 12px 14px;
  gap: 8px;
}

.panel-head-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.panel-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.01em;
}

.count-badge {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
  background: var(--surface-2);
  border-radius: 999px;
  padding: 2px 7px;
}

.title-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 16px 0;
}

.title-main {
  min-width: 0;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
  margin-bottom: 6px;
}

.task-title {
  margin: 0 0 14px;
  font-size: 22px;
  font-weight: 700;
  color: var(--text);
  letter-spacing: -0.02em;
  line-height: 1.25;
}

/* A prosa em si vem de `styles/task-content.css` (mesma folha que o editor usa,
   para leitura e escrita não divergirem). Aqui só o que é específico da página
   cheia: o recuo do painel e uma escala um pouco maior, porque é tela inteira e
   não um campo dentro de painel. Duas classes para ganhar da folha global. */
.task-prose.desc-body {
  padding: 0 16px 16px;
  font-size: 14px;
  /* Cap de LEITURA, não de layout: a página é full-bleed, mas linha de prosa
     com 200 caracteres cansa a vista. O painel continua ocupando a largura
     toda; só o texto para de esticar. */
  max-width: 88ch;
}

.desc-empty {
  margin: 0;
  padding: 0 16px 16px;
  font-size: 14px;
  color: var(--text-3);
  font-style: italic;
}

.subtask-list {
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.subtask-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--surface);
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease);
}

.subtask-item:hover {
  background: var(--surface-2);
  border-color: var(--border-strong);
}

.subtask-item.done .subtask-title,
.subtask-item.done .subtask-desc {
  text-decoration: line-through;
  color: var(--text-3);
}

.check-btn {
  flex-shrink: 0;
  margin-top: 1px;
  border: none;
  background: transparent;
  padding: 0;
  cursor: pointer;
  display: inline-flex;
}

.check-off {
  color: var(--text-4);
}

.check-on {
  color: var(--status-done);
}

.subtask-body {
  flex: 1;
  min-width: 0;
}

.subtask-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.subtask-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--text);
  line-height: 1.35;
}

.subtask-desc {
  margin: 4px 0 0;
  font-size: 12.5px;
  color: var(--text-3);
  line-height: 1.4;
}

.subtask-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}

.avatar-row {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}

.meta-panel {
  padding-bottom: 4px;
}

.meta-list {
  margin: 0;
  padding: 8px 14px 12px;
}

.meta-row {
  display: grid;
  grid-template-columns: 88px 1fr;
  gap: 10px;
  align-items: center;
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
}

.meta-row:last-child {
  border-bottom: none;
}

/* Linha que carrega uma lista (responsáveis): o rótulo sobe e o conteúdo ganha
   a largura inteira do painel. Espremido na coluna de 1fr ao lado de um dt de
   88px, um nome como "Bruno Carvalho Mendes" quebrava em 3 linhas dentro da
   cápsula. */
.meta-row--stack {
  grid-template-columns: 1fr;
  gap: 6px;
  align-items: start;
}

.meta-row dt {
  margin: 0;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text-3);
}

.meta-row dd {
  margin: 0;
  /* Item de grid nasce com min-width auto: sem isto, um chip de nome longo
     empurra a coluna e estoura a largura do painel lateral. */
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.meta-value {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--text-2);
}

.meta-month {
  display: flex;
  align-items: center;
  gap: 8px;
}

.meta-month > :first-child {
  flex: 1;
  min-width: 0;
}

.meta-loading {
  color: var(--text-3);
}

/* Lista de responsáveis em LINHA que quebra, não em coluna: em coluna cada chip
   era esticado à largura toda (align-items: stretch) e virava uma cápsula
   gigante por pessoa. Agora cada chip abraça o próprio conteúdo. */
.responsible-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-width: 0;
  max-width: 100%;
}

/* Chip sóbrio: superfície neutra e só o disco de iniciais carrega o tom da
   pessoa. Cápsula inteira tingida, com 4 pessoas, virava confete. */
.responsible-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  max-width: 100%;
  min-width: 0;
  padding: 0 10px 0 3px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
  font-weight: 500;
}

.responsible-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* O markup de anexo saiu desta view para o `TaskAttachments.vue`, que passou
   a ser o dono unico: o mesmo bloco existia em quatro lugares so aqui. */

.icon-btn {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.icon-btn:hover {
  background: var(--surface-3);
  color: var(--text);
}

.icon-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.icon-btn--danger:hover {
  color: var(--err);
  border-color: color-mix(in srgb, var(--err) 35%, var(--border));
}

.btn-primary,
.btn-secondary,
.btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  border: 1px solid transparent;
  padding: 7px 12px;
  transition:
    background var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.btn-primary {
  background: var(--accent);
  color: var(--accent-fg);
}

.btn-primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn-secondary {
  background: var(--surface-2);
  color: var(--text);
  border-color: var(--border);
}

.btn-ghost {
  background: transparent;
  color: var(--text-2);
}

.clickable {
  cursor: pointer;
}

.loading-wrap {
  width: min(560px, 100%);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* Dialogs — a casca (scrim, borda, raio, foco, Esc) é do AppDialog; aqui só
   header/corpo/footer do conteúdo. */
.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 18px 12px;
  border-bottom: 1px solid var(--border);
  gap: 10px;
}

.dialog-head-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.dialog-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.dialog-head-icon {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.dialog-title-text {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
}

/* Corpo rola quando o conteúdo passa do max-height do AppDialog. */
.dialog-body {
  padding: 16px 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  min-height: 0;
}

/* O espaçamento dentro do dialog vem do gap do corpo, não das margens legadas. */
.dialog-body > .view-field,
.dialog-body > .view-pills {
  margin-bottom: 0;
}

/* ─── Campos tokenizados dos dialogs (substituem os v-text-field/v-textarea) ─── */
.field {
  display: block;
  min-width: 0;
}

.field-grow {
  flex: 1;
}

.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.field-ai-row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}

.field-input,
.field-textarea {
  width: 100%;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 13px;
  outline: none;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    box-shadow var(--motion-fast) var(--motion-ease);
}

.field-input {
  height: 38px;
  padding: 0 10px;
  color-scheme: light dark;
}

.field-textarea {
  min-height: 68px;
  padding: 8px 10px;
  line-height: 1.5;
  resize: vertical;
}

.field-input::placeholder,
.field-textarea::placeholder {
  color: var(--text-4);
}

.field-input:focus,
.field-textarea:focus {
  border-color: color-mix(in srgb, var(--accent) 60%, var(--border-strong));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
}

/* ─── Anexo: input file nativo escondido atrás de um botão tokenizado ─── */
.file-pick {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.file-btn {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 38px;
  padding: 0 12px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
  transition:
    color var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease);
}

.file-btn:hover {
  color: var(--text);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border-strong));
}

.file-btn:focus-within {
  border-color: color-mix(in srgb, var(--accent) 60%, var(--border-strong));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
}

.file-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.file-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--text-2);
}

.dialog-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px 16px;
  border-top: 1px solid var(--border);
}

.suggest-card {
  padding: 12px;
  border-radius: var(--radius);
  border: 1px solid var(--border);
  background: var(--surface-2);
}

.suggest-section {
  margin-bottom: 10px;
}

.suggest-label {
  display: block;
  margin-bottom: 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.03em;
  color: var(--text-3);
}

.suggest-text {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--text-2);
}

.suggest-list {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.suggest-task-main {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 0;
}

.suggest-task-title {
  font-size: 11px;
  color: var(--text-2);
}

.suggest-task--done .suggest-task-title {
  text-decoration: line-through;
}

.suggest-actions {
  display: flex;
  gap: 8px;
}

.suggest-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 10px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
}

.suggest-task {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
}

.suggest-task--done {
  opacity: 0.7;
  background: color-mix(in srgb, var(--success) 10%, var(--surface-2));
  border-color: color-mix(in srgb, var(--success) 28%, var(--border));
}

.suggest-check {
  color: var(--success);
  flex-shrink: 0;
}

/* Alinha o botão de IA com a altura do input ao lado. */
.ai-btn {
  flex-shrink: 0;
  height: 38px;
  white-space: nowrap;
}

.ai-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.field-hint {
  margin: 8px 0 0;
  font-size: 11px;
  color: var(--text-4);
}

.view-field {
  margin-bottom: 14px;
  /* Idem .meta-row dd: dentro do .view-grid (1fr 1fr) o auto-min deixaria um
     nome longo esticar a coluna. */
  min-width: 0;
}

.view-label {
  display: block;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-3);
  margin-bottom: 4px;
}

.view-value {
  font-size: 13px;
  color: var(--text-2);
}

.view-value--title {
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  margin: 0;
}

.view-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.view-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

@media (max-width: 960px) {
  .detail-grid {
    grid-template-columns: 1fr;
  }

  .view-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .detail-page {
    padding: 16px;
  }

  .meta-row {
    grid-template-columns: 1fr;
    gap: 4px;
  }
}
</style>
