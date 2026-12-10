<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { Landmark, Pencil, ShieldCheck, Trash2, TriangleAlert } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import {
  deleteMyPaymentProfile,
  getMyPaymentProfile,
  PIX_KEY_TYPES,
  pixKeyLabel,
  saveMyPaymentProfile,
  type PaymentProfileInput,
  type PixKeyType,
} from '@/service/finance/finance-pix'
import { asText, selectItems } from '../../../marketing/select-items'
import { dayBr, isoToYmd } from '../../finance-labels'
import LoadError from '../LoadError.vue'
import { paymentKeys, useMyPaymentProfile } from './usePaymentProfile'
import { useQueryClient } from '@tanstack/vue-query'

/**
 * "Meus dados de recebimento" (spec central/04, parte c), em Minhas notas
 * fiscais: a pessoa guarda a chave Pix uma vez e quem paga a nota gera o Pix
 * com o valor certo. Depois de salvo, aparece mascarado; para editar, os dados
 * vêm em claro só para ela.
 */
const props = withDefaults(defineProps<{ focus?: boolean }>(), { focus: false })

const toast = useToast()
const client = useQueryClient()
const profile = useMyPaymentProfile()
const data = computed(() => profile.data.value ?? null)

const editing = ref(false)
const opening = ref(false)
const saving = ref(false)
const error = ref('')
const removeOpen = ref(false)
const removing = ref(false)
const root = ref<HTMLElement | null>(null)
const firstField = ref<HTMLInputElement | null>(null)

const form = reactive({
  pixKeyType: '' as PixKeyType | '',
  pixKey: '',
  holderName: '',
  city: '',
  bankName: '',
  bankAccount: '',
  holderDoc: '',
})
const showBank = ref(false)

const typeItems = selectItems(PIX_KEY_TYPES, (t) => t.value, (t) => t.label)
const typeMeta = computed(() => PIX_KEY_TYPES.find((t) => t.value === form.pixKeyType) ?? null)

async function startEdit() {
  error.value = ''
  opening.value = true
  try {
    // Em claro só aqui, para a própria pessoa editar (a tela não guarda depois).
    const clear = data.value?.configured ? await getMyPaymentProfile(true) : null
    form.pixKeyType = clear?.pixKeyType ?? ''
    form.pixKey = clear?.pixKey ?? ''
    form.holderName = clear?.holderName ?? ''
    form.city = clear?.city ?? ''
    form.bankName = clear?.bankName ?? ''
    form.bankAccount = clear?.bankAccount ?? ''
    form.holderDoc = clear?.holderDoc ?? ''
    showBank.value = !!(form.bankName || form.bankAccount || form.holderDoc)
    editing.value = true
    await nextTick()
    firstField.value?.focus()
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível abrir os seus dados agora.'))
  } finally {
    opening.value = false
  }
}

function cancel() {
  editing.value = false
  error.value = ''
  for (const k of Object.keys(form) as (keyof typeof form)[]) form[k] = ''
}

function validate(): string | null {
  if (!form.pixKeyType && form.pixKey.trim()) return 'Escolha o tipo da chave Pix.'
  if (form.pixKeyType && !form.pixKey.trim()) return 'Informe a chave Pix.'
  if (form.pixKey.trim() && !form.holderName.trim()) return 'Informe o nome do titular da conta.'
  if (form.pixKey.trim() && !form.city.trim()) return 'Informe a cidade (o Pix pede).'
  return null
}

async function save() {
  error.value = validate() ?? ''
  if (error.value) return
  saving.value = true
  const input: PaymentProfileInput = {
    pixKeyType: form.pixKeyType || null,
    pixKey: form.pixKey.trim() || null,
    holderName: form.holderName.trim() || null,
    city: form.city.trim() || null,
    bankName: form.bankName.trim() || null,
    bankAccount: form.bankAccount.trim() || null,
    holderDoc: form.holderDoc.trim() || null,
  }
  try {
    const saved = await saveMyPaymentProfile(input)
    client.setQueryData(paymentKeys.mine, saved)
    toast.success('Dados de recebimento salvos.')
    cancel()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Não foi possível salvar. Confira os dados e tente de novo.')
  } finally {
    saving.value = false
  }
}

async function confirmRemove() {
  removing.value = true
  try {
    await deleteMyPaymentProfile()
    await client.invalidateQueries({ queryKey: paymentKeys.mine })
    toast.success('Dados de recebimento apagados.')
    removeOpen.value = false
    cancel()
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível apagar os dados.'))
  } finally {
    removing.value = false
  }
}

// Link do aviso "pediram seus dados" (`?recebimento=1`): rola até aqui e abre o formulário se não há nada.
watch(
  () => [props.focus, profile.isSuccess.value] as const,
  async ([focus, ok]) => {
    if (!focus || !ok) return
    await nextTick()
    root.value?.scrollIntoView({ block: 'center' })
    if (!data.value?.pixReady && !editing.value) void startEdit()
    else root.value?.focus()
  },
  { immediate: true },
)
</script>

<template>
  <section
    ref="root"
    class="mk-panel ppc"
    :class="{ 'is-focus': focus }"
    tabindex="-1"
    aria-labelledby="ppc-title"
    data-testid="payment-profile"
  >
    <header class="mk-panel__head ppc-head">
      <h2 id="ppc-title" class="fm-section-title">Meus dados de recebimento</h2>
      <button
        v-if="data?.configured && !editing"
        type="button"
        class="mk-btn mk-btn--ghost"
        :disabled="opening"
        data-testid="payment-edit"
        @click="startEdit"
      >
        <Pencil :size="14" aria-hidden="true" /> {{ opening ? 'Abrindo...' : 'Editar' }}
      </button>
    </header>

    <div class="mk-panel__body ppc-body">
      <Skeleton v-if="profile.isLoading.value" type="text" :lines="3" />

      <LoadError
        v-else-if="profile.isError.value && !data"
        :error="profile.error.value"
        fallback="Não foi possível carregar os seus dados."
        :busy="profile.isFetching.value"
        @retry="profile.refetch()"
      />

      <!-- Formulário -->
      <form v-else-if="editing" class="ppc-form" novalidate data-testid="payment-form" @submit.prevent="save">
        <div class="mk-field">
          <span class="mk-label">Tipo da chave Pix</span>
          <AppSelect
            :model-value="form.pixKeyType"
            :items="typeItems"
            label="Tipo da chave Pix"
            placeholder="Escolha o tipo"
            density="compact"
            @update:model-value="form.pixKeyType = asText($event) as PixKeyType | ''"
          />
        </div>
        <label class="mk-field">
          <span class="mk-label">Chave Pix</span>
          <input
            ref="firstField"
            v-model="form.pixKey"
            class="mk-input"
            maxlength="120"
            autocomplete="off"
            spellcheck="false"
            :inputmode="typeMeta?.inputmode ?? 'text'"
            :placeholder="typeMeta?.placeholder ?? 'Escolha o tipo primeiro'"
            data-testid="payment-key"
          />
        </label>
        <label class="mk-field">
          <span class="mk-label">Nome do titular (como está no banco)</span>
          <input v-model="form.holderName" class="mk-input" maxlength="120" autocomplete="name" data-testid="payment-holder" />
        </label>
        <label class="mk-field">
          <span class="mk-label">Cidade</span>
          <input v-model="form.city" class="mk-input" maxlength="60" autocomplete="address-level2" data-testid="payment-city" />
        </label>

        <button type="button" class="fm-link ppc-more" :aria-expanded="showBank" @click="showBank = !showBank">
          {{ showBank ? 'Esconder conta para TED' : 'Conta para TED (opcional)' }}
        </button>
        <template v-if="showBank">
          <label class="mk-field">
            <span class="mk-label">Banco</span>
            <input v-model="form.bankName" class="mk-input" maxlength="60" />
          </label>
          <label class="mk-field">
            <span class="mk-label">Agência e conta</span>
            <input v-model="form.bankAccount" class="mk-input" maxlength="60" placeholder="0001 / 12345-6" autocomplete="off" />
          </label>
          <label class="mk-field">
            <span class="mk-label">CPF ou CNPJ do titular</span>
            <input v-model="form.holderDoc" class="mk-input" maxlength="30" inputmode="numeric" autocomplete="off" />
          </label>
        </template>

        <p v-if="error" class="mk-error" role="alert" data-testid="payment-error">{{ error }}</p>

        <div class="ppc-actions">
          <button type="submit" class="mk-btn mk-btn--primary" :disabled="saving" data-testid="payment-save">
            {{ saving ? 'Salvando...' : 'Salvar' }}
          </button>
          <button type="button" class="mk-btn mk-btn--ghost" :disabled="saving" @click="cancel">Cancelar</button>
          <span class="fm-spacer" />
          <button
            v-if="data?.configured"
            type="button"
            class="mk-btn mk-btn--ghost mk-btn--danger"
            :disabled="saving"
            @click="removeOpen = true"
          >
            <Trash2 :size="14" aria-hidden="true" /> Apagar
          </button>
        </div>
      </form>

      <!-- Vazio -->
      <div v-else-if="!data?.configured" class="ppc-empty" data-testid="payment-empty">
        <p class="fm-sub">
          Cadastre uma vez a sua chave Pix. Quem paga a sua nota gera o Pix com o valor certo, sem pedir a chave por mensagem.
        </p>
        <button type="button" class="mk-btn mk-btn--primary" :disabled="opening" data-testid="payment-start" @click="startEdit">
          {{ opening ? 'Abrindo...' : 'Cadastrar chave Pix' }}
        </button>
      </div>

      <!-- Mascarado -->
      <template v-else>
        <div v-if="!data.pixReady" class="fm-note fm-note--warn" role="note">
          <TriangleAlert :size="16" aria-hidden="true" />
          <p>Falta a chave Pix, o nome do titular ou a cidade: sem isso, quem paga não consegue gerar o Pix.</p>
        </div>
        <dl class="ppc-facts" data-testid="payment-masked">
          <div v-if="data.pixKeyMasked">
            <dt>Chave Pix ({{ pixKeyLabel(data.pixKeyType) }})</dt>
            <dd class="ppc-mono">{{ data.pixKeyMasked }}</dd>
          </div>
          <div v-if="data.holderName"><dt>Titular</dt><dd>{{ data.holderName }}</dd></div>
          <div v-if="data.city"><dt>Cidade</dt><dd>{{ data.city }}</dd></div>
          <div v-if="data.bankName || data.bankAccountMasked">
            <dt><Landmark :size="12" aria-hidden="true" /> Conta</dt>
            <dd>{{ [data.bankName, data.bankAccountMasked].filter(Boolean).join(' · ') }}</dd>
          </div>
        </dl>
      </template>

      <p v-if="!editing && !profile.isLoading.value" class="fm-sub ppc-privacy">
        <ShieldCheck :size="13" aria-hidden="true" />
        Guardados cifrados. Só você e quem paga as notas que você enviou veem.
        <template v-if="data?.updatedAt"> Atualizados em {{ dayBr(isoToYmd(data.updatedAt), true) }}.</template>
      </p>
    </div>

    <ConfirmDialog
      :model-value="removeOpen"
      title="Apagar os dados de recebimento?"
      message="A chave Pix e a conta saem do Nevo. Quem paga as suas notas vai precisar pedir de novo."
      confirm-label="Apagar"
      danger
      :loading="removing"
      @update:model-value="(v: boolean) => (removeOpen = v)"
      @confirm="confirmRemove"
    />
  </section>
</template>

<style scoped>
.ppc {
  outline: none;
}

.ppc.is-focus {
  box-shadow: 0 0 0 2px var(--accent);
}

.ppc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.ppc-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ppc-form {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ppc-more {
  align-self: flex-start;
  font-size: 12.5px;
}

.ppc-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.ppc-empty {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

.ppc-empty p {
  margin: 0;
  line-height: 1.45;
}

.ppc-facts {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
}

.ppc-facts dt {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.ppc-facts dd {
  margin: 0;
  font-size: 13px;
  overflow-wrap: anywhere;
}

.ppc-mono {
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.01em;
}

.ppc-privacy {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 0;
  line-height: 1.4;
}

.ppc-privacy svg {
  flex-shrink: 0;
  margin-top: 2px;
}

@media (max-width: 640px) {
  .ppc-actions .mk-btn {
    flex: 1 1 auto;
    min-height: 44px;
  }
}
</style>
