<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, Info, ShieldCheck, Users } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { updateMember } from '@/service/finance/finance-service'
import type { FinanceMemberRow, FinanceRole, MemberPatch, TeamAccess } from '@/service/finance/finance-types'
import { useCurrentUser } from '@/composables/useCurrentUser'
import MoneyInput from '../../marketing/finance/MoneyInput.vue'
import { asText } from '../../marketing/select-items'
import { useFinanceInvalidate, useMembers } from '../composables/useFinanceQueries'
import { ROLE_HINT, ROLE_LABEL } from '../finance-labels'
import LoadError from './LoadError.vue'

/**
 * Equipe do financeiro de UMA empresa (spec central/02, tela 8): papel de cada
 * pessoa e os combinados de quem envia nota. Cada campo grava sozinho; recusa
 * da API volta o valor e mostra a frase.
 *
 * `access`: `manager` mexe em tudo. O ADMIN da empresa sem ser Responsável só
 * define papéis (inclusive o próprio), sem ver valores: `first` quando ninguém
 * cuida do financeiro ainda (primeiro responsável), `admin` quando alguém já
 * cuida (10/12: o Admin nunca fica trancado fora da equipe).
 */
const props = defineProps<{ companyId: string; companyName: string; access: TeamAccess; noteDueDay: number }>()
/** Só papéis, sem combinados nem valores. */
const restricted = computed(() => props.access !== 'manager')

const toast = useToast()
const isPhone = usePhoneViewport()
const invalidate = useFinanceInvalidate()
const { me: currentUser } = useCurrentUser()
const myId = computed(() => currentUser.value?.id ?? null)

const members = useMembers(() => props.companyId)
const rows = computed(() => members.data.value ?? [])
const managers = computed(() => rows.value.filter((r) => r.financeRole === 'MANAGER').length)

/**
 * "O que cada papel pode" (spec central/15, C5): abre e fecha. Começa aberto só
 * quando ninguém cuida do financeiro da empresa (é quando a escolha do papel
 * importa); depois a pessoa decide e a tela não fecha sozinha.
 */
const nobodyManages = computed(() => props.access === 'first' || (!!members.data.value && managers.value === 0))
const rolesOpen = ref(nobodyManages.value)
watch(nobodyManages, (v) => {
  if (v) rolesOpen.value = true
})
function onRolesToggle(event: Event) {
  rolesOpen.value = (event.target as HTMLDetailsElement).open
}

const ROLE_ITEMS = [
  { value: 'MANAGER', label: `${ROLE_LABEL.MANAGER}: cuida de tudo` },
  { value: 'VIEWER', label: `${ROLE_LABEL.VIEWER}: só vê` },
  { value: '', label: 'Sem acesso' },
]

/** Valor combinado sendo digitado, por pessoa (grava ao sair do campo ou no Enter). */
const pending = ref<Record<string, number | null>>({})
function commitAmount(r: FinanceMemberRow) {
  if (!(r.userId in pending.value)) return
  const v = pending.value[r.userId] ?? null
  const next = { ...pending.value }
  delete next[r.userId]
  pending.value = next
  saveAmount(r, v)
}

/** Escolha mostrada na hora, por pessoa (volta ao gravado se a API recusar). */
const shownRole = ref<Record<string, string>>({})
const busy = ref<Record<string, boolean>>({})
const roleShown = (r: FinanceMemberRow) => shownRole.value[r.userId] ?? r.financeRole ?? ''

async function save(r: FinanceMemberRow, patch: MemberPatch, okText?: string): Promise<boolean> {
  busy.value = { ...busy.value, [r.userId]: true }
  try {
    await updateMember(props.companyId, r.userId, patch)
    if (okText) toast.success(okText)
    await invalidate()
    return true
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível salvar.'))
    return false
  } finally {
    busy.value = { ...busy.value, [r.userId]: false }
  }
}

// Sair do papel: confirma (a pessoa perde o acesso na hora).
const confirmSelf = ref<{ row: FinanceMemberRow; role: FinanceRole | null } | null>(null)
async function pickRole(r: FinanceMemberRow, value: string) {
  const role = (value || null) as FinanceRole | null
  if (role === (r.financeRole ?? null)) return
  if (r.userId === myId.value && r.financeRole === 'MANAGER' && role !== 'MANAGER') {
    confirmSelf.value = { row: r, role }
    return
  }
  await applyRole(r, role)
}
async function applyRole(r: FinanceMemberRow, role: FinanceRole | null) {
  shownRole.value = { ...shownRole.value, [r.userId]: role ?? '' }
  const ok = await save(
    r,
    { financeRole: role },
    role ? `${r.name}: ${ROLE_LABEL[role]} no financeiro da ${props.companyName}.` : `${r.name} ficou sem acesso ao financeiro.`,
  )
  const next = { ...shownRole.value }
  delete next[r.userId]
  shownRole.value = next
  void ok
}
async function confirmSelfChange() {
  const c = confirmSelf.value
  confirmSelf.value = null
  if (c) await applyRole(c.row, c.role)
}

function toggleInvoice(r: FinanceMemberRow, on: boolean) {
  void save(
    r,
    { sendsInvoice: on },
    on ? `Pedido enviado a ${r.name}: a nota passa a contar quando a pessoa aceitar.` : `${r.name} saiu das notas esperadas.`,
  )
}

/** A pessoa precisa aceitar o pedido (auditoria M2): "Sim" só depois do aceite. */
function consentLabel(r: FinanceMemberRow): string {
  if (!r.sendsInvoice) return r.invoiceConsent === 'declined' ? 'Recusou' : 'Não'
  if (r.invoiceConsent === 'pending') return 'Aguardando aceite'
  if (r.invoiceConsent === 'declined') return 'Recusou'
  return 'Sim'
}
function saveDueDay(r: FinanceMemberRow, raw: string) {
  const v = raw.trim() === '' ? null : Number(raw)
  if (v !== null && (!Number.isInteger(v) || v < 1 || v > 28)) {
    toast.error('Dia limite: de 1 a 28 (ou vazio para o padrão da empresa).')
    return
  }
  if (v === (r.invoiceDueDay ?? null)) return
  void save(r, { invoiceDueDay: v })
}
function saveAmount(r: FinanceMemberRow, cents: number | null) {
  if (cents === (r.expectedAmountCents ?? null)) return
  void save(r, { expectedAmountCents: cents })
}

const companyRoleLabel = (role: string) => (role === 'ADMIN' ? 'Admin' : 'Membro')
</script>

<template>
  <div class="fst">
    <div v-if="access === 'first'" class="fm-note fm-note--warn" role="note" data-testid="bootstrap-note">
      <ShieldCheck :size="16" aria-hidden="true" />
      <p>
        <strong>Ninguém cuida do financeiro da {{ companyName }} ainda.</strong>
        Como Admin da empresa, você define o primeiro responsável (pode ser você). A mudança fica no histórico e os outros
        Admins recebem o aviso. Os valores ficam com quem cuida do financeiro; os papéis, você segue podendo mudar.
      </p>
    </div>
    <div v-else-if="access === 'admin'" class="fm-note" role="note" data-testid="admin-team-note">
      <ShieldCheck :size="16" aria-hidden="true" />
      <p>
        <strong>Você é Admin da {{ companyName }}, mas não cuida do financeiro dela.</strong>
        Aqui você define os papéis, inclusive o seu. Para ver notas e lançamentos e mudar as configurações, ponha-se como
        Responsável. Fica no histórico e quem já cuida do financeiro recebe o aviso.
      </p>
    </div>

    <details class="fst-roles" :open="rolesOpen" data-testid="roles-legend" @toggle="onRolesToggle">
      <summary class="fst-roles__sum">
        <ChevronRight :size="14" class="fst-roles__chev" aria-hidden="true" />
        O que cada papel pode
      </summary>
      <ul class="fst-roles__list">
        <li><strong>{{ ROLE_LABEL.MANAGER }}:</strong> {{ ROLE_HINT.MANAGER }}</li>
        <li><strong>{{ ROLE_LABEL.VIEWER }}:</strong> {{ ROLE_HINT.VIEWER }}</li>
        <li><strong>Sem acesso:</strong> {{ ROLE_HINT.NONE }}</li>
        <li class="fm-sub">Ser Admin da empresa não abre o financeiro, porque as notas mostram quanto cada pessoa recebe. O Admin define os papéis (inclusive o próprio) e isso fica no histórico.</li>
      </ul>
    </details>

    <Skeleton v-if="members.isLoading.value" type="text" :lines="5" />
    <LoadError
      v-else-if="members.isError.value && !members.data.value"
      :error="members.error.value"
      fallback="Não foi possível carregar a equipe."
      :busy="members.isFetching.value"
      @retry="members.refetch()"
    />
    <EmptyState v-else-if="!rows.length" :icon="Users" title="Ninguém na empresa" description="Inclua as pessoas na empresa em Usuários." />

    <!-- Celular: cartões -->
    <ul v-else-if="isPhone" class="fst-cards" data-testid="team-cards">
      <li v-for="r in rows" :key="r.userId" class="fst-card" :data-user="r.userId">
        <div class="fst-person">
          <PersonAvatar :id="r.userId" :name="r.name" :avatar-url="r.avatarUrl" :size="28" decorative />
          <div class="fst-person__text">
            <strong>{{ r.name }}</strong>
            <span class="fm-sub">{{ companyRoleLabel(r.companyRole) }} na empresa</span>
          </div>
        </div>
        <div class="mk-field">
          <span class="mk-label">Papel no financeiro</span>
          <AppSelect
            :model-value="roleShown(r)"
            :items="ROLE_ITEMS"
            :label="`Papel de ${r.name} no financeiro`"
            density="compact"
            :disabled="busy[r.userId]"
            @update:model-value="pickRole(r, asText($event))"
          />
        </div>
        <template v-if="!restricted">
          <label class="fm-checkline">
            <input type="checkbox" :checked="r.sendsInvoice" :disabled="busy[r.userId]" @change="toggleInvoice(r, ($event.target as HTMLInputElement).checked)" />
            Envia nota fiscal todo mês
            <span v-if="r.sendsInvoice && r.invoiceConsent !== 'accepted'" class="fm-sub">({{ consentLabel(r) }})</span>
          </label>
          <div v-if="r.sendsInvoice" class="fm-grid2">
            <label class="mk-field">
              <span class="mk-label">Dia limite</span>
              <input
                class="mk-input mk-num"
                type="number"
                min="1"
                max="28"
                inputmode="numeric"
                :value="r.invoiceDueDay ?? ''"
                :placeholder="`Padrão: dia ${noteDueDay}`"
                @change="saveDueDay(r, ($event.target as HTMLInputElement).value)"
              />
            </label>
            <div class="mk-field">
              <span class="mk-label">Valor combinado</span>
              <MoneyInput
                :model-value="r.expectedAmountCents"
                :label="`Valor combinado de ${r.name}`"
                @update:model-value="(v: number | null) => (pending[r.userId] = v)"
                @blur="commitAmount(r)"
                @enter="commitAmount(r)"
              />
            </div>
          </div>
        </template>
      </li>
    </ul>

    <!-- Desktop: tabela -->
    <div v-else class="fin-scroll">
      <table class="mk-table fin-table fst-table" data-testid="team-table">
        <thead>
          <tr>
            <th>Pessoa</th>
            <th>Na empresa</th>
            <th>Papel no financeiro</th>
            <th v-if="!restricted">Envia nota</th>
            <th v-if="!restricted" class="mk-num">Dia limite</th>
            <th v-if="!restricted" class="mk-num">Valor combinado</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.userId" class="is-static" :data-user="r.userId">
            <td>
              <span class="fst-person">
                <PersonAvatar :id="r.userId" :name="r.name" :avatar-url="r.avatarUrl" :size="24" decorative />
                <span class="fst-person__text">
                  <strong>{{ r.name }}<template v-if="r.userId === myId"> (você)</template></strong>
                  <span class="fm-sub">{{ r.email }}</span>
                </span>
              </span>
            </td>
            <td class="fin-muted">{{ companyRoleLabel(r.companyRole) }}</td>
            <td class="fst-role">
              <AppSelect
                :model-value="roleShown(r)"
                :items="ROLE_ITEMS"
                :label="`Papel de ${r.name} no financeiro`"
                density="compact"
                :disabled="busy[r.userId]"
                @update:model-value="pickRole(r, asText($event))"
              />
            </td>
            <td v-if="!restricted">
              <label class="fm-checkline">
                <input
                  type="checkbox"
                  :checked="r.sendsInvoice"
                  :aria-label="`${r.name} envia nota fiscal todo mês`"
                  :disabled="busy[r.userId]"
                  @change="toggleInvoice(r, ($event.target as HTMLInputElement).checked)"
                />
                <span class="fm-sub" :data-consent="r.invoiceConsent ?? undefined">{{ consentLabel(r) }}</span>
              </label>
            </td>
            <td v-if="!restricted" class="fst-num">
              <input
                v-if="r.sendsInvoice"
                class="mk-input mk-num fst-day"
                type="number"
                min="1"
                max="28"
                inputmode="numeric"
                :value="r.invoiceDueDay ?? ''"
                :placeholder="String(noteDueDay)"
                :aria-label="`Dia limite da nota de ${r.name} (vazio: dia ${noteDueDay}, o padrão)`"
                @change="saveDueDay(r, ($event.target as HTMLInputElement).value)"
              />
            </td>
            <td v-if="!restricted" class="fst-num">
              <MoneyInput
                v-if="r.sendsInvoice"
                class="fst-money"
                :model-value="r.expectedAmountCents"
                :label="`Valor combinado de ${r.name}`"
                @update:model-value="(v: number | null) => (pending[r.userId] = v)"
                @blur="commitAmount(r)"
                @enter="commitAmount(r)"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="!members.isLoading.value && rows.length && !managers && !restricted" class="fm-note" role="note">
      <Info :size="16" aria-hidden="true" />
      <span>Ninguém cuida do financeiro desta empresa.</span>
    </p>

    <ConfirmDialog
      :model-value="!!confirmSelf"
      title="Sair do papel de responsável?"
      :message="`Você deixa de cuidar do financeiro da ${companyName} na hora: notas da equipe e configurações somem para você.`"
      confirm-label="Sair do papel"
      danger
      @update:model-value="(v: boolean) => { if (!v) confirmSelf = null }"
      @confirm="confirmSelfChange"
    />
  </div>
</template>

<style scoped>
.fst {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.fst-roles {
  align-self: flex-start;
  max-width: 100%;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.45;
}

.fst-roles__sum {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 28px;
  padding: 2px 6px 2px 2px;
  border-radius: var(--radius-sm);
  color: var(--text-2);
  font-weight: 600;
  list-style: none;
  cursor: pointer;
  user-select: none;
}

.fst-roles__sum::-webkit-details-marker {
  display: none;
}

.fst-roles__sum:hover {
  color: var(--text);
}

.fst-roles__sum:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.fst-roles__chev {
  flex-shrink: 0;
  color: var(--text-3);
  transition: transform var(--motion-fast) var(--motion-ease);
}

.fst-roles[open] .fst-roles__chev {
  transform: rotate(90deg);
}

.fst-roles__list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 4px 0 0;
  padding: 0 0 0 22px;
}

@media (prefers-reduced-motion: reduce) {
  .fst-roles__chev {
    transition: none;
  }
}

@media (max-width: 640px) {
  .fst-roles__sum {
    min-height: 44px;
  }
}

.fst-person {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.fst-person__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.fst-role {
  width: 230px;
}

.fst-num {
  width: 130px;
}

.fst-day {
  width: 70px;
  margin-left: auto;
}

.fst-money {
  width: 140px;
  margin-left: auto;
}

.fst-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.fst-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
}
</style>
