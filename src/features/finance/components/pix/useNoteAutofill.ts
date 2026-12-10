import { computed, nextTick, onScopeDispose, reactive, ref, watch, type Ref } from 'vue'
import { getApiErrorMessage } from '@/service/api'
import {
  previewNoteChecks,
  readNoteFile,
  type NoteCheck,
  type NoteReading,
  type ReadConfidence,
  type ReadSource,
} from '@/service/finance/finance-pix'

/**
 * O formulário da nota que se preenche sozinho (spec central/04, parte e):
 * cada XML ou PDF que termina de subir é lido no servidor e os campos vazios
 * (ou os que a própria leitura tinha preenchido) recebem o valor lido, com a
 * origem à vista. O que a pessoa digitou nunca é sobrescrito. Em paralelo, a
 * prévia das conferências (tomador, repetida, datas) roda a cada mudança.
 */
export type AutofillField = 'amountCents' | 'number' | 'issueDate' | 'competence' | 'description'

export interface AutofillForm {
  companyId: string
  competence: string
  amountCents: number | null
  number: string
  issueDate: string
  description: string
}

interface UploadLike {
  key: string
  status: string
  mimeType: string
  existing?: boolean
  ref?: { id: string }
}

interface Filled {
  value: string | number
  source: ReadSource
  confidence: ReadConfidence | null
  fileId: string
}

const READABLE = /^(application\/(pdf|xml)|text\/xml)$/

function rank(r: NoteReading): number {
  const fields = Object.values(r.fields).filter((v) => v !== null).length
  return (r.source === 'xml' && r.layout && r.layout !== 'xml-desconhecido' ? 100 : 0) + fields
}

export function useNoteAutofill(opts: {
  form: AutofillForm
  items: Ref<UploadLike[]>
  noteId: () => string | null
  enabled: () => boolean
}) {
  const { form } = opts
  const readings = new Map<string, NoteReading>()
  /** Arquivos já pedidos ao servidor (lidos ou lendo). */
  const requested = new Set<string>()
  /** A competência com que o formulário abriu (o padrão): a leitura pode trocar. */
  let baseCompetence = ''
  const reading = ref<NoteReading | null>(null)
  const readingFileId = ref<string | null>(null)
  const readingBusy = ref(0)
  const readError = ref('')
  const filled = reactive<Partial<Record<AutofillField, Filled>>>({})
  const checks = ref<NoteCheck[]>([])
  const checksBusy = ref(false)
  const checksError = ref('')
  /** Campos que a leitura acabou de preencher (a tela dá um destaque breve). */
  const fresh = reactive(new Set<AutofillField>())
  let freshTimer: ReturnType<typeof setTimeout> | undefined
  let alive = true

  function clearTagsFrom(fileId: string | null) {
    for (const key of Object.keys(filled) as AutofillField[]) {
      if (!fileId || filled[key]?.fileId === fileId) delete filled[key]
    }
  }

  function reset() {
    readings.clear()
    requested.clear()
    reading.value = null
    readingFileId.value = null
    readError.value = ''
    clearTagsFrom(null)
    checks.value = []
    checksError.value = ''
  }

  /** Campo vazio, ou ainda com o valor que a leitura pôs: pode receber o novo. */
  function free(field: AutofillField): boolean {
    const now = form[field]
    const empty = now === null || now === undefined || now === ''
    return empty || (!!filled[field] && filled[field]!.value === now)
  }

  function apply(fileId: string, r: NoteReading) {
    const source = r.source
    const put = (field: AutofillField, value: string | number | null, confidence: ReadConfidence | null) => {
      if (value === null || value === '' || !free(field)) return
      ;(form as unknown as Record<string, unknown>)[field] = value
      filled[field] = { value, source, confidence, fileId }
      fresh.add(field)
    }
    put('amountCents', r.fields.amountCents, r.confidence.amountCents ?? null)
    put('number', r.fields.number, r.confidence.number ?? null)
    put('issueDate', r.fields.issueDate, r.confidence.issueDate ?? null)
    // A competência tem padrão (o mês passado): só troca se a leitura trouxe uma.
    if (r.fields.competence) {
      const comp = r.fields.competence
      const untouched = filled.competence ? filled.competence.value === form.competence : form.competence === baseCompetence
      if (untouched) {
        form.competence = comp
        filled.competence = { value: comp, source, confidence: r.confidence.competence ?? null, fileId }
        fresh.add('competence')
      }
    }
    if (r.extra.description) put('description', r.extra.description.slice(0, 200), 'high')
    reading.value = r
    readingFileId.value = fileId
    if (freshTimer) clearTimeout(freshTimer)
    freshTimer = setTimeout(() => fresh.clear(), 1400)
  }

  async function readOne(fileId: string) {
    readingBusy.value++
    try {
      const r = await readNoteFile(fileId)
      if (!alive) return
      readings.set(fileId, r)
      readError.value = ''
      const current = reading.value
      if (!current || rank(r) > rank(current)) apply(fileId, r)
    } catch (e) {
      if (alive) readError.value = getApiErrorMessage(e, 'Não foi possível ler o arquivo. Preencha os dados.')
    } finally {
      readingBusy.value--
    }
  }

  // Arquivo novo pronto: lê. Arquivo que saiu: as etiquetas dele saem (o valor fica).
  watch(
    () => (opts.enabled() ? opts.items.value.map((i) => `${i.key}:${i.status}:${i.ref?.id ?? ''}`).join('|') : ''),
    () => {
      if (!opts.enabled()) return
      const present = new Set<string>()
      for (const item of opts.items.value) {
        const id = item.ref?.id
        if (!id || item.status !== 'ready') continue
        present.add(id)
        if (item.existing || requested.has(id) || !READABLE.test(item.mimeType)) continue
        requested.add(id)
        void readOne(id)
      }
      if (readingFileId.value && !present.has(readingFileId.value)) {
        clearTagsFrom(readingFileId.value)
        reading.value = null
        readingFileId.value = null
      }
    },
  )

  watch(
    () => opts.enabled(),
    (open) => {
      if (!open) return reset()
      // Depois de o diálogo pôr os valores iniciais (o watch dele roda antes).
      void nextTick(() => (baseCompetence = form.competence))
    },
    { immediate: true },
  )

  // ── Prévia das conferências (debounced) ──
  let timer: ReturnType<typeof setTimeout> | undefined
  let token = 0
  async function runChecks() {
    const fileIds = opts.items.value.filter((i) => i.status === 'ready' && i.ref).map((i) => i.ref!.id)
    if (!opts.enabled() || !form.companyId || !/^\d{4}-\d{2}$/.test(form.competence)) {
      checks.value = []
      return
    }
    const my = ++token
    checksBusy.value = true
    try {
      const r = await previewNoteChecks({
        companyId: form.companyId,
        noteId: opts.noteId(),
        competence: form.competence,
        amountCents: form.amountCents && form.amountCents > 0 ? form.amountCents : null,
        number: form.number.trim() || null,
        issueDate: form.issueDate || null,
        fileIds,
      })
      if (my !== token || !alive) return
      checks.value = r.checks
      checksError.value = ''
    } catch (e) {
      if (my !== token || !alive) return
      // A prévia é ajuda: falhar não trava o envio (o servidor confere de novo ao enviar).
      checks.value = []
      checksError.value = getApiErrorMessage(e, '')
    } finally {
      if (my === token) checksBusy.value = false
    }
  }
  watch(
    () => [
      opts.enabled(),
      form.companyId,
      form.competence,
      form.amountCents,
      form.number,
      form.issueDate,
      opts.items.value.map((i) => `${i.status}:${i.ref?.id ?? ''}`).join('|'),
    ],
    () => {
      if (timer) clearTimeout(timer)
      if (!opts.enabled()) return
      timer = setTimeout(() => void runChecks(), 450)
    },
  )

  onScopeDispose(() => {
    alive = false
    if (timer) clearTimeout(timer)
    if (freshTimer) clearTimeout(freshTimer)
  })

  /** A etiqueta de origem de um campo (null: digitado pela pessoa ou sem leitura). */
  function tagFor(field: AutofillField): { source: ReadSource; confidence: ReadConfidence | null; edited: boolean } | null {
    const f = filled[field]
    if (!f) return null
    return { source: f.source, confidence: f.confidence, edited: form[field] !== f.value }
  }

  /** O campo acabou de ser preenchido pela leitura (para o destaque de chegada). */
  const isFresh = (field: AutofillField) => fresh.has(field)

  const blocking = computed(() => checks.value.find((c) => c.level === 'error') ?? null)
  const busy = computed(() => readingBusy.value > 0)

  return { reading, busy, readError, tagFor, isFresh, checks, checksBusy, checksError, blocking, reset, recheck: runChecks }
}
