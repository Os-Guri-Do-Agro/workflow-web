import { CalendarClock, ClipboardCheck, NotebookPen, RefreshCcw, Rocket, Users } from 'lucide-vue-next'
import type { LucideIcon } from 'lucide-vue-next'
import type { NoteTemplateId } from './templates'

/** Ícone de cada modelo: o mesmo no "Nova nota" da lista e no "Comece com" da nota vazia. */
export const TEMPLATE_ICON: Record<NoteTemplateId, LucideIcon> = {
  meeting: CalendarClock,
  'one-on-one': Users,
  spec: ClipboardCheck,
  retro: RefreshCcw,
  deploy: Rocket,
  journal: NotebookPen,
}
