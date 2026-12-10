<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Mail, X } from 'lucide-vue-next'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { answerInvoiceRequest, formatDoc } from '@/service/finance/finance-pix'
import type { FinanceMeNoteCompany } from '@/service/finance/finance-types'
import { useFinanceInvalidate } from '../../composables/useFinanceQueries'
import { dayBr, isoToYmd } from '../../finance-labels'

/**
 * Pedidos "envie nota todo mês" esperando a resposta da pessoa (auditoria de
 * 10/12, M2): sem o aceite, nada é cobrado (sem lembrete, sem atraso, sem
 * "Esperado de você"). O cartão diz quem pediu, quando, o CNPJ da empresa e
 * quem vai ver as notas, para a pessoa reconhecer um pedido estranho.
 */
const props = defineProps<{ companies: FinanceMeNoteCompany[] }>()

const toast = useToast()
const invalidate = useFinanceInvalidate()
const pending = computed(() => props.companies.filter((c) => c.invoiceRequest))
const busy = ref<string | null>(null)

async function answer(c: FinanceMeNoteCompany, accept: boolean) {
  if (busy.value) return
  busy.value = c.companyId
  try {
    await answerInvoiceRequest(c.companyId, accept)
    toast.success(
      accept
        ? `Combinado aceito: a nota da ${c.name} passa a contar a partir de agora.`
        : `Pedido recusado. A ${c.name} fica sabendo.`,
    )
    await invalidate()
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível responder agora. Tente de novo.'))
  } finally {
    busy.value = null
  }
}

const managersOf = (c: FinanceMeNoteCompany) => (c.managers ?? []).map((m) => m.name).join(', ')
</script>

<template>
  <section v-if="pending.length" class="ivr" aria-label="Pedidos de nota mensal" data-testid="invoice-requests">
    <article v-for="c in pending" :key="c.companyId" class="ivr-card" :data-company="c.companyId">
      <div class="ivr-head">
        <Mail :size="16" aria-hidden="true" />
        <strong>A {{ c.name }} pediu que você envie nota fiscal todo mês</strong>
      </div>
      <p class="ivr-text">
        Pedido de {{ c.invoiceRequest?.requestedBy?.name ?? 'quem cuida do financeiro' }}
        em {{ dayBr(isoToYmd(c.invoiceRequest?.requestedAt ?? ''), true) }}.
        <template v-if="c.cnpj">CNPJ {{ formatDoc(c.cnpj) }}.</template>
        <template v-if="managersOf(c)"> Quem vê as suas notas: {{ managersOf(c) }}.</template>
      </p>
      <p class="fm-sub ivr-text">
        Aceitando, você recebe o lembrete antes do dia {{ c.dueDay }} e a nota entra em "Esperado de você". Se não
        reconhece a empresa, recuse.
      </p>
      <div class="ivr-actions">
        <button
          type="button"
          class="mk-btn mk-btn--primary"
          :disabled="busy === c.companyId"
          data-testid="invoice-accept"
          @click="answer(c, true)"
        >
          <Check :size="14" aria-hidden="true" /> Aceitar
        </button>
        <button
          type="button"
          class="mk-btn mk-btn--ghost"
          :disabled="busy === c.companyId"
          data-testid="invoice-decline"
          @click="answer(c, false)"
        >
          <X :size="14" aria-hidden="true" /> Recusar
        </button>
      </div>
    </article>
  </section>
</template>

<style scoped>
.ivr {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ivr-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--accent) 35%, var(--border));
  border-radius: var(--radius-md);
  background: var(--surface);
}

.ivr-head {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 14px;
}

.ivr-head svg {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--accent-ink);
}

.ivr-text {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
}

.ivr-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

@media (max-width: 640px) {
  .ivr-actions .mk-btn {
    flex: 1 1 auto;
    min-height: 44px;
  }
}
</style>
