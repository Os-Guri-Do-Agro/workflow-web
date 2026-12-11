<script setup lang="ts">
import { computed, ref } from 'vue'
import { Info, Lock, Users } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { usePhoneViewport } from '@/composables/usePhoneViewport'
import { useOptimisticMutation } from '@/composables/ux'
import { updateMember } from '@/service/finance/finance-service'
import type {
  FinanceMemberRow,
  FinanceRole,
  FinanceTeamCompany,
  FinanceTeamOverview,
  FinanceTeamPerson,
} from '@/service/finance/finance-types'
import { asText } from '../../marketing/select-items'
import { financeMeKey } from '../composables/useFinanceMe'
import { financeKeys, useTeamOverview } from '../composables/useFinanceQueries'
import { ROLE_LABEL } from '../finance-labels'
import { cellState, lockedHint, withMemberRole, withRole, type CellRole } from '../team-overview'
import LoadError from './LoadError.vue'

/**
 * Equipe de TODAS as empresas de uma vez (spec central/14, T1.5, "Todas as
 * empresas"): linhas = pessoas, colunas = empresas, célula = o papel da pessoa
 * naquela empresa, editável onde ela pode mexer. Dados de `GET /finance/team`
 * (`useTeamOverview`); grava com o MESMO `updateMember(companyId, userId,
 * { financeRole })` da visão "Uma empresa" (`SettingsTeam.vue`).
 *
 * - Otimista (`useOptimisticMutation`): a célula muda na hora; se a API recusar
 *   (último Responsável, sem permissão), volta e o toast mostra a frase da API.
 * - Só papéis: nenhum valor combinado aparece aqui (nem para o Responsável; os
 *   valores ficam na visão "Uma empresa").
 * - O único Responsável de uma empresa fica travado, com a dica na célula.
 * - Sair do próprio papel de Responsável pede a mesma confirmação da outra visão.
 * - Cabeçalho de coluna e primeira coluna presos ao rolar; no celular vira uma
 *   lista por pessoa com as empresas dela.
 */
const isPhone = usePhoneViewport()
const { me: currentUser } = useCurrentUser()
const myId = computed(() => currentUser.value?.id ?? null)

const team = useTeamOverview()
const overview = computed<FinanceTeamOverview>(() => team.data.value ?? { companies: [], people: [] })
const companies = computed(() => overview.value.companies)
const people = computed(() => overview.value.people)
const anyRestricted = computed(() => companies.value.some((c) => c.access !== 'MANAGER'))

const ROLE_ITEMS = [
  { value: 'MANAGER', label: ROLE_LABEL.MANAGER },
  { value: 'VIEWER', label: ROLE_LABEL.VIEWER },
  { value: '', label: 'Sem acesso' },
]

interface RoleChange {
  companyId: string
  companyName: string
  userId: string
  userName: string
  role: FinanceRole | null
  /** O papel de antes: a volta da célula se a API recusar. */
  previous: FinanceRole | null
}

const mutation = useOptimisticMutation({
  mutationFn: (v: RoleChange) => updateMember(v.companyId, v.userId, { financeRole: v.role }),
  optimistic: (v) => [
    {
      queryKey: financeKeys.team,
      exact: true,
      update: (o: FinanceTeamOverview) => withRole(o, v.userId, v.companyId, v.role),
      rollback: (o: FinanceTeamOverview, vars: RoleChange) => withRole(o, vars.userId, vars.companyId, vars.previous),
    },
    // A visão "Uma empresa" lê a lista de membros: ela já chega com o papel novo.
    {
      queryKey: financeKeys.members(v.companyId),
      exact: true,
      update: (rows: FinanceMemberRow[]) => withMemberRole(rows, v.userId, v.role),
      rollback: (rows: FinanceMemberRow[], vars: RoleChange) => withMemberRole(rows, vars.userId, vars.previous),
    },
  ],
  // Depois de gravar: o acesso (`['finance','me']`, que o menu lê), esta visão e as listas de membros.
  invalidate: [financeMeKey, financeKeys.team, ['finance', 'members']],
  error: 'Não foi possível salvar o papel. A célula voltou como estava.',
})

// Sair do próprio papel de Responsável: confirma (a pessoa perde o acesso na hora).
const confirmSelf = ref<RoleChange | null>(null)

function pick(person: FinanceTeamPerson, company: FinanceTeamCompany, value: string) {
  const role = (value || null) as FinanceRole | null
  const previous = person.roles[company.companyId]?.financeRole ?? null
  if (role === previous) return
  const change: RoleChange = {
    companyId: company.companyId,
    companyName: company.name,
    userId: person.userId,
    userName: person.name,
    role,
    previous,
  }
  if (person.userId === myId.value && previous === 'MANAGER' && role !== 'MANAGER') {
    confirmSelf.value = change
    return
  }
  mutation.mutate(change)
}

function confirmSelfChange() {
  const change = confirmSelf.value
  confirmSelf.value = null
  if (change) mutation.mutate(change)
}

const stateOf = (person: FinanceTeamPerson, company: FinanceTeamCompany) => cellState(overview.value, person, company)
const roleOf = (person: FinanceTeamPerson, company: FinanceTeamCompany): CellRole => {
  const s = stateOf(person, company)
  return s.kind === 'absent' ? '' : s.role
}
</script>

<template>
  <div class="sta">
    <p class="fm-note" role="note">
      <Info :size="16" aria-hidden="true" />
      <span>
        Só os papéis, de todas as empresas em que você cuida da equipe. Valor combinado, dia limite e a opção de enviar nota
        ficam em "Uma empresa".<template v-if="anyRestricted"> Onde você é só Admin da empresa, define os papéis sem ver valores.</template>
      </span>
    </p>

    <Skeleton v-if="team.isLoading.value" type="text" :lines="6" />
    <LoadError
      v-else-if="team.isError.value && !team.data.value"
      :error="team.error.value"
      fallback="Não foi possível carregar a equipe das empresas."
      :busy="team.isFetching.value"
      @retry="team.refetch()"
    />
    <EmptyState v-else-if="!people.length" :icon="Users" title="Ninguém nas empresas" description="Inclua as pessoas nas empresas em Usuários." />

    <!-- Celular: uma lista por pessoa, com as empresas dela -->
    <ul v-else-if="isPhone" class="sta-cards" data-testid="team-all-cards">
      <li v-for="p in people" :key="p.userId" class="sta-card" :data-user="p.userId">
        <div class="sta-person">
          <PersonAvatar :id="p.userId" :name="p.name" :avatar-url="p.avatarUrl" :size="28" decorative />
          <strong>{{ p.name }}<template v-if="p.userId === myId"> (você)</template></strong>
        </div>
        <template v-for="c in companies" :key="c.companyId">
          <div v-if="stateOf(p, c).kind !== 'absent'" class="sta-line" :data-company="c.companyId">
            <span class="sta-line__name">{{ c.name }}</span>
            <AppSelect
              :model-value="roleOf(p, c)"
              :items="ROLE_ITEMS"
              :label="`Papel de ${p.name} na ${c.name}`"
              density="compact"
              :disabled="stateOf(p, c).kind === 'locked'"
              @update:model-value="pick(p, c, asText($event))"
            />
            <span v-if="stateOf(p, c).kind === 'locked'" class="sta-lock fm-sub">
              <Lock :size="12" aria-hidden="true" /> {{ lockedHint(c.name) }}
            </span>
          </div>
        </template>
      </li>
    </ul>

    <!-- Desktop: pessoas x empresas -->
    <div v-else class="fm-table-wrap sta-wrap" data-testid="team-all-wrap">
      <table class="mk-table fin-table sta-table" data-testid="team-all-table">
        <thead>
          <tr>
            <th class="sta-first" scope="col">Pessoa</th>
            <th v-for="c in companies" :key="c.companyId" scope="col" class="sta-col" :data-company="c.companyId">
              <span class="sta-head" :title="c.name">{{ c.name }}</span>
              <span v-if="c.access !== 'MANAGER'" class="fm-sub">só papéis</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in people" :key="p.userId" class="is-static" :data-user="p.userId">
            <th class="sta-first" scope="row">
              <span class="sta-person">
                <PersonAvatar :id="p.userId" :name="p.name" :avatar-url="p.avatarUrl" :size="24" decorative />
                <span class="sta-person__text">
                  <strong>{{ p.name }}<template v-if="p.userId === myId"> (você)</template></strong>
                  <span class="fm-sub">{{ p.email }}</span>
                </span>
              </span>
            </th>
            <td
              v-for="c in companies"
              :key="c.companyId"
              class="sta-cell"
              :class="{ 'is-absent': stateOf(p, c).kind === 'absent' }"
              :data-company="c.companyId"
              :title="stateOf(p, c).kind === 'absent' ? 'Não é da empresa' : stateOf(p, c).kind === 'locked' ? lockedHint(c.name) : undefined"
            >
              <span v-if="stateOf(p, c).kind === 'absent'" class="sta-sr">{{ p.name }} não é da {{ c.name }}</span>
              <span v-else class="sta-select">
                <AppSelect
                  :model-value="roleOf(p, c)"
                  :items="ROLE_ITEMS"
                  :label="`Papel de ${p.name} na ${c.name}`"
                  density="compact"
                  :disabled="stateOf(p, c).kind === 'locked'"
                  @update:model-value="pick(p, c, asText($event))"
                />
                <Lock v-if="stateOf(p, c).kind === 'locked'" :size="12" class="sta-lock__icon" aria-hidden="true" />
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <ConfirmDialog
      :model-value="!!confirmSelf"
      title="Sair do papel de responsável?"
      :message="`Você deixa de cuidar do financeiro da ${confirmSelf?.companyName ?? 'empresa'} na hora: notas da equipe e configurações somem para você.`"
      confirm-label="Sair do papel"
      danger
      @update:model-value="(v: boolean) => { if (!v) confirmSelf = null }"
      @confirm="confirmSelfChange"
    />
  </div>
</template>

<style scoped>
.sta {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
}

.sta-table {
  min-width: max-content;
}

/* Primeira coluna presa à esquerda; o cabeçalho de coluna já fica preso pelo `.fm-table-wrap`. */
.sta-first {
  position: sticky;
  left: 0;
  z-index: 1;
  min-width: 220px;
  max-width: 280px;
  background: var(--surface);
  box-shadow: inset -1px 0 0 var(--border);
  text-align: left;
}

thead .sta-first {
  z-index: 3;
}

/* O `th` de linha herdaria o estilo de cabeçalho (cinza, pequeno): aqui é o nome da pessoa. */
tbody .sta-first {
  color: var(--text);
  font-size: 13px;
  font-weight: 400;
}

.sta-table tbody tr:hover .sta-first {
  background: var(--surface-2);
}

.sta-col {
  min-width: 170px;
  text-align: left;
}

.sta-head {
  display: block;
  max-width: 190px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sta-person {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.sta-person__text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  font-weight: 400;
}

.sta-person__text strong,
.sta-person__text .fm-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sta-cell {
  vertical-align: middle;
}

.sta-cell.is-absent {
  background: var(--surface-2);
}

.sta-select {
  position: relative;
  display: block;
}

.sta-lock__icon {
  position: absolute;
  top: 50%;
  right: 30px;
  transform: translateY(-50%);
  color: var(--text-3);
  pointer-events: none;
}

.sta-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}

.sta-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.sta-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
}

.sta-line {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr);
  align-items: center;
  gap: 4px 10px;
}

.sta-line__name {
  overflow: hidden;
  color: var(--text-2);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sta-lock {
  display: inline-flex;
  align-items: center;
  grid-column: 1 / -1;
  gap: 4px;
}
</style>
