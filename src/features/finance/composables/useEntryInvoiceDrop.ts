import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { hasPendingWrite } from '@/composables/ux'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { entryUploadTicket } from '@/service/finance/finance-service'
import type { EntriesPage, FinanceEntry, FinanceFileRef } from '@/service/finance/finance-types'
import { FINANCE_ACCEPT, fileProblem, UploadCanceled, uploadFinanceFile } from '@/service/finance/finance-upload'
import { entriesFromDrop, filesFromInput, hasFiles, swallowStrayDrop } from '@/features/marketing/uploads/file-sources'
import type { UploadBatch, UploadItem, UploadQueue, UploadTarget } from '@/features/marketing/uploads/upload-queue'
import { invoiceRouteOf, withInvoice, type InvoiceRoute } from '../entries-quick'
import { plural } from '../finance-labels'
import type { LedgerCompany } from '../ledger-scope'
import { isBookKey } from './useFinanceQueries'

/**
 * Nota solta em cima da linha dos Lançamentos (spec central/14, acabamento; o
 * conforto que a aba antiga da ala tinha). Arrastar um arquivo para a linha, ou
 * o botão "Anexar nota" dela, sobe pelo MESMO caminho do detalhe do lançamento:
 *
 * - lançamento de marketing de um grupo em que a pessoa é Editor da ala: a fila
 *   da ala (`upload-queue`, bandeja "Envios"), como nota fiscal da ala
 *   (`expenseInvoiceTarget`). Entra no "Notas (.zip)" e na campanha;
 * - o resto que a pessoa edita: anexo do lançamento (`uploadFinanceFile`, o do
 *   `EntryDialog`), com o tipo e o tamanho conferidos antes de gastar rede.
 *
 * A linha acende enquanto o arquivo está em cima, mostra o progresso e, quando
 * a nota chega, o "sem nota" sai na hora (o cache da lista é atualizado e a
 * busca de volta confirma). Arquivo solto fora de uma linha não faz o navegador
 * abrir o arquivo e sair da tela (`swallowStrayDrop`, o mesmo da ala).
 *
 * A fila da ala só desce (import sob demanda) para quem edita em algum grupo:
 * quem só tem a empresa não paga por ela.
 */

/** O mesmo filtro da fila da ala (`expenseInvoiceTarget`): PDF, XML ou imagem. */
const ALA_ACCEPT = '.pdf,.xml,image/*,application/pdf,text/xml,application/xml'
/** Arquivos por gesto no anexo do financeiro (o diálogo também para em 10). */
const MAX_PER_DROP = 10

interface AlaKit {
  queue: UploadQueue
  isPending: (item: UploadItem) => boolean
  target: (entryId: string, description: string) => UploadTarget
}

export function useEntryInvoiceDrop(opts: {
  book: MaybeRefOrGetter<readonly LedgerCompany[]>
  canEdit: (e: FinanceEntry) => boolean
}) {
  const toast = useToast()
  const queryClient = useQueryClient()

  const routeOf = (e: FinanceEntry): InvoiceRoute | null => invoiceRouteOf(e, toValue(opts.book), opts.canEdit(e))

  // ── Fila da ala (sob demanda) ──
  const ala = shallowRef<AlaKit | null>(null)
  let loading: Promise<AlaKit> | null = null
  function loadAla(): Promise<AlaKit> {
    if (!loading) {
      loading = Promise.all([
        import('@/features/marketing/uploads/upload-queue'),
        import('@/features/marketing/uploads/upload-targets'),
      ]).then(([q, t]) => {
        const kit: AlaKit = { queue: q.useUploadQueue(), isPending: q.isUploadPending, target: t.expenseInvoiceTarget }
        ala.value = kit
        return kit
      })
      // Rede caiu no meio do import: a próxima tentativa busca de novo.
      loading.catch(() => (loading = null))
    }
    return loading
  }
  /** Quem edita em algum grupo da ala já tem a fila à mão (o progresso de antes aparece). */
  const editsAla = computed(() => toValue(opts.book).some((c) => c.groups.some((g) => g.canEdit)))
  watch(
    editsAla,
    (on) => {
      if (on) void loadAla().catch(() => undefined)
    },
    { immediate: true },
  )

  // ── Progresso por lançamento (0 a 99) ──
  const local = reactive(new Map<string, { entryId: string; size: number; pct: number }>())
  let seq = 0
  const progress = computed(() => {
    const acc = new Map<string, { size: number; sent: number }>()
    const add = (id: string, size: number, sent: number) => {
      const cur = acc.get(id) ?? { size: 0, sent: 0 }
      cur.size += size
      cur.sent += sent
      acc.set(id, cur)
    }
    for (const f of local.values()) add(f.entryId, f.size, (f.size * f.pct) / 100)
    const kit = ala.value
    if (kit) {
      for (const i of kit.queue.items.value) {
        if (!i.target.key.startsWith('expense:') || !kit.isPending(i)) continue
        add(i.target.key.slice('expense:'.length), i.size, i.sent)
      }
    }
    const out = new Map<string, number>()
    for (const [id, v] of acc) out.set(id, v.size ? Math.min(99, Math.floor((v.sent / v.size) * 100)) : 0)
    return out
  })

  // ── Cache da lista ──
  function patchRow(entryId: string, file: FinanceFileRef, route: InvoiceRoute['kind']) {
    queryClient.setQueriesData<EntriesPage>({ queryKey: ['finance', 'entries'] }, (old) => (old ? withInvoice(old, entryId, file, route) : old))
  }
  /**
   * Busca de volta o livro (somas do "sem nota", Visão geral, painel da ala). Com
   * um lançamento rápido ainda no ar, a lista espera ele: a volta dele busca tudo
   * e a linha provisória não pisca.
   */
  function refreshBook() {
    const busy = hasPendingWrite(['finance', 'entries'])
    void queryClient.invalidateQueries({
      predicate: (q) => isBookKey(q.queryKey) && !(busy && q.queryKey[0] === 'finance' && q.queryKey[1] === 'entries'),
    })
  }

  // ── Envio ──
  async function attachFinance(entry: FinanceEntry, files: File[]) {
    const problems: string[] = []
    const ok: File[] = []
    for (const f of files) {
      const p = fileProblem(f)
      if (p) problems.push(p)
      else ok.push(f)
    }
    if (problems.length) {
      const more = problems.length > 1 ? ` E mais ${plural(problems.length - 1, 'arquivo', 'arquivos')}.` : ''
      toast.error(`${problems[0]} A nota vai em PDF, XML, JPG ou PNG, até 10 MB.${more}`)
    }
    if (ok.length > MAX_PER_DROP) toast.warning(`Até ${MAX_PER_DROP} arquivos por vez: ${ok.length - MAX_PER_DROP} ficaram de fora.`)
    let done = 0
    await Promise.all(
      ok.slice(0, MAX_PER_DROP).map(async (file) => {
        const key = `f${++seq}`
        local.set(key, { entryId: entry.id, size: file.size, pct: 0 })
        try {
          const ref = await uploadFinanceFile(file, (meta) => entryUploadTicket(entry.id, meta), {
            onProgress: (pct) => {
              const cur = local.get(key)
              if (cur) local.set(key, { ...cur, pct })
            },
          })
          patchRow(entry.id, ref, 'finance')
          done++
        } catch (error) {
          if (error instanceof UploadCanceled) return
          toast.error(
            error instanceof Error && !('isAxiosError' in error)
              ? error.message
              : getApiErrorMessage(error, `O servidor recusou "${file.name}".`),
          )
        } finally {
          local.delete(key)
        }
      }),
    )
    if (done) {
      toast.success(`${plural(done, 'arquivo anexado', 'arquivos anexados')} a ${entry.description}.`)
      refreshBook()
    }
  }

  async function attachAla(entry: FinanceEntry, groupId: string, files: File[]) {
    let kit: AlaKit
    try {
      kit = await loadAla()
    } catch {
      toast.error('Não deu para preparar o envio da nota. Confira a conexão e tente de novo.')
      return
    }
    let announced = 0
    const batch: UploadBatch = kit.queue.enqueue(
      groupId,
      files.map((file) => ({ file })),
      kit.target(entry.id, entry.description),
      {
        onItemDone: (_item, asset) => {
          patchRow(entry.id, { id: asset.id, name: asset.name, mimeType: asset.mimeType, size: asset.size }, 'ala')
        },
        onItemSettled: (item) => {
          if (item.status === 'error' && item.error) toast.error(`${item.name}: ${item.error}`)
        },
        onBatchSettled: (b) => {
          const done = b.items.filter((i) => i.status === 'done').length
          if (done > announced) {
            toast.success(`${plural(done - announced, 'nota fiscal anexada', 'notas fiscais anexadas')} a ${entry.description}.`)
            announced = done
            refreshBook()
          }
        },
      },
    )
    if (batch.rejected.length) {
      const first = batch.rejected[0]!
      const more = batch.rejected.length > 1 ? ` E mais ${plural(batch.rejected.length - 1, 'arquivo', 'arquivos')}.` : ''
      toast.error(`"${first.name}" não entrou: ${first.reason}${more}`)
    }
  }

  function attach(entry: FinanceEntry, files: File[]) {
    const route = routeOf(entry)
    if (!route || !files.length) return
    if (route.kind === 'ala') void attachAla(entry, route.groupId, files)
    else void attachFinance(entry, files)
  }

  // ── Arrastar para a linha ──
  /** A linha com o arquivo em cima (o realce). */
  const dropTarget = ref<string | null>(null)
  let beat: ReturnType<typeof setTimeout> | undefined

  /**
   * `dragenter` e `dragover`: o navegador manda um `dragover` a cada ~50 ms
   * enquanto o arquivo está em cima; sem ele por 250 ms, o realce apaga sozinho
   * (sem contador de entrar e sair, que desanda com as células da linha).
   */
  function onDragOver(event: DragEvent, entry: FinanceEntry) {
    if (!hasFiles(event.dataTransfer) || !routeOf(entry)) return
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
    dropTarget.value = entry.id
    clearTimeout(beat)
    beat = setTimeout(() => {
      if (dropTarget.value === entry.id) dropTarget.value = null
    }, 250)
  }

  function onDragLeave(event: DragEvent, entry: FinanceEntry) {
    const to = event.relatedTarget as Node | null
    if (to && (event.currentTarget as HTMLElement).contains(to)) return
    if (dropTarget.value === entry.id) dropTarget.value = null
  }

  function onDrop(event: DragEvent, entry: FinanceEntry) {
    if (!hasFiles(event.dataTransfer) || !routeOf(entry)) return
    event.preventDefault()
    event.stopPropagation()
    clearTimeout(beat)
    dropTarget.value = null
    // Os arquivos saem do DataTransfer AGORA (ele só vale durante o evento).
    void entriesFromDrop(event.dataTransfer!).then((list) => attach(entry, list.map((x) => x.file)))
  }

  // ── Botão "Anexar nota" (quem não arrasta, e o celular) ──
  /** O `<input type=file>` escondido da tela (`ref="invoiceInput"`). */
  const input = ref<HTMLInputElement | null>(null)
  let pickFor: FinanceEntry | null = null

  function pick(entry: FinanceEntry) {
    const route = routeOf(entry)
    const el = input.value
    if (!route || !el) return
    pickFor = entry
    // O tipo aceito muda pelo caminho (a ala aceita mais formatos de imagem).
    el.accept = route.kind === 'ala' ? ALA_ACCEPT : FINANCE_ACCEPT
    el.click()
  }

  function onPicked(event: Event) {
    const files = filesFromInput(event).map((x) => x.file)
    const entry = pickFor
    pickFor = null
    if (entry && files.length) attach(entry, files)
  }

  /*
   * Arquivo solto fora de uma linha (margem, cabeçalho, filtro) faria o
   * navegador abrir o arquivo e sair da tela. Alvos de verdade (a linha, a área
   * do diálogo) chamam `preventDefault` antes e seguem funcionando. Ouvinte
   * próprio (não a função da ala direto): na troca de rota com transição, o
   * `MarketingLayout` saindo tiraria o mesmo ouvinte desta tela entrando.
   */
  const swallow = (event: DragEvent) => swallowStrayDrop(event)
  onMounted(() => {
    document.addEventListener('dragover', swallow)
    document.addEventListener('drop', swallow)
  })
  onBeforeUnmount(() => {
    clearTimeout(beat)
    document.removeEventListener('dragover', swallow)
    document.removeEventListener('drop', swallow)
  })

  return {
    routeOf,
    dropTarget,
    progress,
    /** A fila da ala já desceu (a bandeja "Envios" pode montar). */
    alaReady: computed(() => !!ala.value),
    onDragOver,
    onDragLeave,
    onDrop,
    input,
    pick,
    onPicked,
  }
}
