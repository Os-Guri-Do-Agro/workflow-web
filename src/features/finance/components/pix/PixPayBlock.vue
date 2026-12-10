<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue'
import { Banknote, BellRing, Copy, CopyCheck, Landmark, QrCode, TriangleAlert } from 'lucide-vue-next'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { askPaymentProfile, formatDoc, pixKeyLabel, type PaymentProfile } from '@/service/finance/finance-pix'
import { dateTimeBr, formatCents } from '../../finance-labels'
import { useNotePix } from './usePaymentProfile'

/**
 * "Pagar com Pix" no detalhe da nota conferida (spec central/04, parte e):
 * QR do Pix estático com o valor da nota, "Copiar Pix copia e cola" e
 * "Marcar como paga" no mesmo lugar. Sem os dados da pessoa, o aviso claro e
 * "Pedir os dados" (sino e e-mail para ela).
 *
 * O QR é desenhado pela mesma biblioteca dos QR Codes do Nevo
 * (`qr-code-styling`, via `QrPreview`), carregada só quando o bloco aparece.
 */
const QrPreview = defineAsyncComponent(() => import('@/features/qr/components/QrPreview.vue'))

const props = defineProps<{
  noteId: string
  personName: string
  amountCents: number
  /** Dados de recebimento em claro (vem no detalhe da nota para o Responsável). */
  payment: PaymentProfile | null | undefined
  busy?: boolean
  /** A conferência ainda está a caminho do servidor (otimista): o Pix espera para ser gerado. */
  hold?: boolean
}>()
const emit = defineEmits<{ pay: [] }>()

const toast = useToast()
const first = computed(() => props.personName.split(' ')[0] || 'A pessoa')
const ready = computed(() => !!props.payment?.pixReady)
const pix = useNotePix(() => props.noteId, () => ready.value && !props.hold)

const copied = ref(false)
const fallback = ref(false)
const fallbackInput = ref<HTMLInputElement | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

async function copy() {
  const payload = pix.data.value?.payload
  if (!payload) return
  // Retorno na hora (X1): o botão diz "Copiado" antes da área de transferência responder.
  copied.value = true
  if (copiedTimer) clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copied.value = false), 2500)
  try {
    await navigator.clipboard.writeText(payload)
    toast.success('Pix copia e cola copiado. Cole no app do banco.')
  } catch {
    // Sem permissão de área de transferência: mostra o texto selecionado para copiar à mão.
    copied.value = false
    fallback.value = true
    setTimeout(() => fallbackInput.value?.select(), 0)
  }
}
onBeforeUnmount(() => copiedTimer && clearTimeout(copiedTimer))

const asking = ref(false)
const asked = ref(false)
async function ask() {
  asking.value = true
  try {
    const r = await askPaymentProfile(props.noteId)
    asked.value = true
    toast.success(r.sent ? `${first.value} recebeu o pedido no sino e por e-mail.` : `${first.value} já recebeu o pedido hoje.`)
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível pedir os dados.'))
  } finally {
    asking.value = false
  }
}

const bankLine = computed(() => {
  const p = props.payment
  if (!p) return ''
  return [p.bankName, p.bankAccount ?? p.bankAccountMasked].filter(Boolean).join(' · ')
})
</script>

<template>
  <section class="ppb" aria-labelledby="ppb-title" data-testid="pix-block">
    <header class="ppb-head">
      <QrCode :size="15" aria-hidden="true" />
      <h3 id="ppb-title" class="fm-section-title">Pagar com Pix</h3>
    </header>

    <!-- Sem dados de recebimento -->
    <template v-if="!ready">
      <div class="fm-note fm-note--warn" role="note" data-testid="pix-missing">
        <TriangleAlert :size="16" aria-hidden="true" />
        <p>
          {{ first }} ainda não cadastrou a chave Pix{{ payment?.configured ? ' completa (falta a chave, o nome ou a cidade)' : '' }}.
          Peça os dados pelo Nevo: a pessoa recebe o aviso e preenche uma vez só.
        </p>
      </div>
      <div class="ppb-actions">
        <button type="button" class="mk-btn" :disabled="asking || asked" data-testid="pix-ask" @click="ask">
          <BellRing :size="14" aria-hidden="true" /> {{ asked ? 'Pedido enviado' : asking ? 'Pedindo...' : 'Pedir os dados' }}
        </button>
        <button type="button" class="mk-btn mk-btn--primary" :disabled="busy" data-testid="pix-pay" @click="emit('pay')">
          <Banknote :size="14" aria-hidden="true" /> Marcar como paga
        </button>
      </div>
    </template>

    <!-- Carregando o Pix (ou esperando a conferência chegar ao servidor) -->
    <div v-else-if="hold || pix.isLoading.value" class="ppb-body" aria-busy="true">
      <div class="ppb-qr-skel"><Skeleton type="block" height="168px" /></div>
      <Skeleton type="text" :lines="3" />
    </div>

    <!-- Erro ao gerar -->
    <div v-else-if="pix.isError.value && !pix.data.value" class="mk-load-error" role="alert" data-testid="pix-error">
      <p>{{ getApiErrorMessage(pix.error.value, 'Não foi possível gerar o Pix.') }}</p>
      <button type="button" class="mk-btn" :disabled="pix.isFetching.value" @click="pix.refetch()">
        {{ pix.isFetching.value ? 'Tentando...' : 'Tentar de novo' }}
      </button>
    </div>

    <!-- QR e copia e cola -->
    <template v-else-if="pix.data.value">
      <div v-if="pix.data.value.changedAfterSent" class="fm-note fm-note--warn" role="note" data-testid="pix-changed">
        <TriangleAlert :size="16" aria-hidden="true" />
        <p>
          Os dados de recebimento de {{ first }} mudaram depois do envio da nota
          ({{ dateTimeBr(pix.data.value.profileUpdatedAt) }}). Se a mudança não foi combinada, confirme com {{ first }} antes de pagar.
        </p>
      </div>
      <div class="ppb-body">
        <div class="ppb-qr">
          <QrPreview :text="pix.data.value.payload" :size="168" />
        </div>
        <div class="ppb-info">
          <span class="mk-num ppb-amount" data-testid="pix-amount">{{ formatCents(pix.data.value.amountCents) }}</span>
          <dl class="ppb-facts">
            <div><dt>Para</dt><dd>{{ pix.data.value.holderName }}</dd></div>
            <div>
              <dt>Chave ({{ pixKeyLabel(pix.data.value.pixKeyType) }})</dt>
              <dd class="ppb-mono" data-testid="pix-key">{{ pix.data.value.keyMasked }}</dd>
            </div>
            <div><dt>Identificador</dt><dd class="ppb-mono">{{ pix.data.value.txid }}</dd></div>
          </dl>
          <div class="ppb-actions">
            <button type="button" class="mk-btn mk-btn--primary" data-testid="pix-copy" @click="copy">
              <component :is="copied ? CopyCheck : Copy" :size="14" aria-hidden="true" />
              {{ copied ? 'Copiado' : 'Copiar Pix copia e cola' }}
            </button>
            <button type="button" class="mk-btn" :disabled="busy" data-testid="pix-pay" @click="emit('pay')">
              <Banknote :size="14" aria-hidden="true" /> Marcar como paga
            </button>
          </div>
          <label v-if="fallback" class="mk-field">
            <span class="mk-label">Copie o código abaixo</span>
            <input ref="fallbackInput" class="mk-input ppb-mono" :value="pix.data.value.payload" readonly @focus="($event.target as HTMLInputElement).select()" />
          </label>
        </div>
      </div>
      <p class="fm-sub ppb-hint">
        O app do banco mostra o nome do dono da chave antes de confirmar: confira que é {{ personName }}.
      </p>
    </template>

    <!-- Dados de recebimento em claro (D17: quem paga as notas dela) -->
    <dl v-if="payment && (payment.pixKey || bankLine || payment.holderDoc)" class="ppb-data" data-testid="pix-data">
      <div v-if="payment.pixKey">
        <dt>Chave Pix ({{ pixKeyLabel(payment.pixKeyType) }})</dt>
        <dd class="ppb-mono">{{ payment.pixKeyType === 'CPF' || payment.pixKeyType === 'CNPJ' ? formatDoc(payment.pixKey) : payment.pixKey }}</dd>
      </div>
      <div v-if="bankLine">
        <dt><Landmark :size="12" aria-hidden="true" /> Conta para TED</dt>
        <dd>{{ bankLine }}</dd>
      </div>
      <div v-if="payment.holderDoc">
        <dt>CPF ou CNPJ do titular</dt>
        <dd class="ppb-mono">{{ formatDoc(payment.holderDoc) }}</dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.ppb {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border));
  border-radius: var(--radius-md);
  background: var(--surface);
}

.ppb-head {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--accent-ink);
}

.ppb-head h3 {
  margin: 0;
  color: var(--text);
}

.ppb-body {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.ppb-qr-skel {
  flex-shrink: 0;
  width: 168px;
}

.ppb-qr {
  flex-shrink: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.ppb-info {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.ppb-amount {
  align-self: flex-start;
  font-size: 20px;
  font-weight: 700;
  text-align: left;
}

.ppb-facts,
.ppb-data {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
}

.ppb-facts dt,
.ppb-data dt {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.ppb-facts dd,
.ppb-data dd {
  margin: 0;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.ppb-data {
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

.ppb-mono {
  font-variant-numeric: tabular-nums;
}

.ppb-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ppb-hint {
  margin: 0;
  line-height: 1.4;
}

@media (max-width: 640px) {
  .ppb-body {
    flex-direction: column;
    align-items: center;
  }

  .ppb-info {
    align-self: stretch;
  }

  .ppb-actions .mk-btn {
    flex: 1 1 auto;
    min-height: 44px;
  }
}
</style>
