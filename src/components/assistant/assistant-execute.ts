import type { QueryClient } from '@tanstack/vue-query'
import activityService from '@/service/activities/activity-service'
import collaborationService from '@/service/collaboration/collaboration-service'
import notesService from '@/service/notes/notes-service'
import shortLinkService from '@/service/short-link/short-link-service'
import type { StartTimerInput, TimeEntry } from '@/service/time/time-service'
import { resolveMentions } from '@/components/collaboration/comment-mentions'
import {
  invalidationKeys,
  taskRoute,
  toCommentBody,
  toCreateTaskBody,
  toNoteBody,
  toShortLinkBody,
  toTimerBody,
  toUpdateTaskRequests,
  type ProposalEntry,
  type ProposalResult,
} from './assistant-actions'

/**
 * Confirmação de um cartão do assistente (spec central/16, D5 e D6): chama a
 * MESMA rota que a tela usa para a mesma ação, com a autenticação da pessoa
 * (as regras de permissão de hoje valem sem nada novo):
 *
 * | ação                | rota (serviço do front)                                   |
 * | ------------------- | --------------------------------------------------------- |
 * | `create_task`       | `POST /activity` (activityService.postActivity)           |
 * | `update_task`       | `PATCH /activity/:id` + `PATCH /activity/:id/status`      |
 * | `add_comment`       | `POST /comments` (collaborationService.createComment)     |
 * | `create_note`       | `POST /notes` (notesService.createNote)                   |
 * | `create_short_link` | `POST /short-link` (shortLinkService.create)              |
 * | `start_timer`       | `POST /time/start` (a mutation do `useTimeTracking`)      |
 *
 * Erro sobe como veio (axios): o cartão mostra a mensagem do servidor e
 * continua editável. As queries da tela atrás são invalidadas aqui (as mesmas
 * chaves dos composables donos), sem esperar o socket.
 */
export interface ExecuteContext {
  queryClient: QueryClient
  /** Empresa ativa (a conversa é dela: o copiloto exige `x-company-id`). */
  companyId: string | null
  /** Pessoas da empresa, para a @menção do comentário virar aviso. */
  people: () => Promise<{ id: string; name: string }[]>
  /** Rótulo do mês pelo id, com o ano fora do ano corrente ("Janeiro de 2027"). */
  monthName: (monthId: string) => string | null
  /** Liga o cronômetro pelo caminho do play da tarefa (cache do topo, sons). */
  startTimer: (input: StartTimerInput) => Promise<TimeEntry>
}

interface ActivityLike {
  id?: string
  title?: string
  monthId?: string
}

function invalidate(ctx: ExecuteContext, entry: ProposalEntry, taskId?: string) {
  for (const queryKey of invalidationKeys(entry.proposal.kind, { taskId })) {
    void ctx.queryClient.invalidateQueries({ queryKey })
  }
}

export async function executeProposal(entry: ProposalEntry, ctx: ExecuteContext): Promise<ProposalResult> {
  const p = entry.proposal
  switch (p.kind) {
    case 'create_task': {
      const body = toCreateTaskBody(entry.draft)
      const created = ((await activityService.postActivity(body)) ?? {}) as ActivityLike
      invalidate(ctx, entry)
      const monthId = created.monthId ?? body.monthId
      return {
        label: created.title ?? body.title,
        to: created.id ? taskRoute(monthId, created.id) : `/tasks/${encodeURIComponent(monthId)}`,
        // O rótulo da lista vem com o ano fora do ano corrente (spec tarefas-com-ano);
        // o da API só quando o mês não está na lista.
        monthLabel: ctx.monthName(monthId) ?? (monthId === p.data.monthId ? p.data.monthLabel : ''),
      }
    }
    case 'update_task': {
      const req = toUpdateTaskRequests(p, entry.draft)
      let monthId = p.data.monthId
      let title = p.data.taskTitle
      try {
        if (req.patch) {
          const updated = ((await activityService.patchActivity(req.taskId, req.patch)) ?? {}) as ActivityLike
          monthId = updated.monthId ?? monthId
          title = updated.title ?? req.patch.title ?? title
        }
        if (req.status) {
          const moved = ((await activityService.patchActivityStatus(req.taskId, req.status)) ?? {}) as ActivityLike
          monthId = moved.monthId ?? monthId
        }
      } finally {
        // Campos gravados e status recusado (Revisados sem as plataformas): a
        // tela atrás já mudou em parte e precisa mostrar o que ficou.
        invalidate(ctx, entry, req.taskId)
      }
      return { label: title, to: taskRoute(monthId, req.taskId), fields: req.fields }
    }
    case 'add_comment': {
      let mentions: string[] = []
      if (entry.draft.body.includes('@')) {
        try {
          mentions = resolveMentions(entry.draft.body, await ctx.people())
        } catch {
          // Sem a lista de pessoas o comentário sai, só sem aviso de menção.
        }
      }
      await collaborationService.createComment(toCommentBody(p, entry.draft, mentions))
      invalidate(ctx, entry)
      return { label: p.data.entityTitle, to: taskRoute(p.data.monthId, p.data.entityId) }
    }
    case 'create_note': {
      const body = toNoteBody(entry.draft)
      const note = await notesService.createNote(body)
      invalidate(ctx, entry)
      return { label: note?.title ?? body.title, to: note?.id ? `/notes/${encodeURIComponent(note.id)}` : '/notes' }
    }
    case 'create_short_link': {
      const link = await shortLinkService.create(toShortLinkBody(entry.draft, ctx.companyId))
      invalidate(ctx, entry)
      return { label: link?.label || link?.shortUrl || entry.draft.targetUrl, shortUrl: link?.shortUrl, to: '/links' }
    }
    case 'start_timer': {
      await ctx.startTimer(toTimerBody(p, ctx.companyId))
      invalidate(ctx, entry)
      return { label: p.data.taskTitle, to: taskRoute(p.data.monthId, p.data.taskId) }
    }
  }
}
