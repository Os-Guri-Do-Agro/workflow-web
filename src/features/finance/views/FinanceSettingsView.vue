<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Info } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { putSettings } from '@/service/finance/finance-service'
import type { FinanceSettingsData, TeamAccess } from '@/service/finance/finance-types'
import { asText, selectItems } from '../../marketing/select-items'
import CompanyChips from '../components/CompanyChips.vue'
import FinancePage from '../components/FinancePage.vue'
import ListEditor from '../components/ListEditor.vue'
import LoadError from '../components/LoadError.vue'
import SettingsTeam from '../components/SettingsTeam.vue'
import SettingsTeamAll from '../components/SettingsTeamAll.vue'
import { useFinanceMe } from '../composables/useFinanceMe'
import { useFinanceInvalidate, useSettings } from '../composables/useFinanceQueries'
import { useCompanyScope, useQueryPatch } from '../composables/useFinanceScope'

/**
 * Configurações do financeiro de UMA empresa (`/financeiro/configuracoes`,
 * spec central/02, tela 8): Equipe, Categorias, Centros de custo e Notas.
 * `?empresa=<id>&aba=equipe` é o link do aviso de mudança de equipe. Quem mexe
 * na equipe de 2 empresas ou mais ganha, no topo da Equipe, o seletor "Uma
 * empresa | Todas as empresas" (`?visao=todas`; spec central/14, T1.5): a visão
 * "Todas" é a tabela pessoas x empresas (`SettingsTeamAll`).
 * ADMIN da empresa sem ser Responsável (com ou sem alguém no financeiro): só a
 * Equipe, onde define os papéis, inclusive o próprio (10/12, caso EMMI).
 */
type Tab = 'equipe' | 'categorias' | 'centros' | 'notas'
const route = useRoute()
const patch = useQueryPatch()
const toast = useToast()
const fin = useFinanceMe()
const invalidate = useFinanceInvalidate()

/** Empresas desta tela: onde a pessoa cuida do financeiro, mais as em que ela é Admin (só a Equipe). */
const companies = computed(() => {
  const list = fin.me.value.companies.filter((c) => c.role === 'MANAGER').map((c) => ({ companyId: c.companyId, name: c.name }))
  for (const b of [...fin.me.value.bootstrap, ...fin.me.value.adminTeam]) {
    if (!list.some((c) => c.companyId === b.companyId)) list.push({ companyId: b.companyId, name: b.name })
  }
  return list.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
})
const scope = useCompanyScope(companies, true)
const companyId = computed(() => scope.companyId.value)
const companyName = computed(() => scope.nameOf(companyId.value))
const teamAccess = computed<TeamAccess>(() => {
  const id = companyId.value
  if (fin.me.value.companies.some((c) => c.companyId === id && c.role === 'MANAGER')) return 'manager'
  if (fin.me.value.bootstrap.some((b) => b.companyId === id)) return 'first'
  if (fin.me.value.adminTeam.some((b) => b.companyId === id)) return 'admin'
  return 'manager'
})
const restricted = computed(() => teamAccess.value !== 'manager')

// Link do aviso: `?empresa=` escolhe a empresa e sai da URL.
watch(
  () => [route.query.empresa, companies.value.length] as const,
  ([id]) => {
    if (typeof id !== 'string' || !companies.value.length) return
    if (companies.value.some((c) => c.companyId === id)) scope.only(id)
    void patch({ empresa: null })
  },
  { immediate: true },
)

const TABS: { key: Tab; label: string }[] = [
  { key: 'equipe', label: 'Equipe' },
  { key: 'categorias', label: 'Categorias' },
  { key: 'centros', label: 'Centros de custo' },
  { key: 'notas', label: 'Notas fiscais' },
]
/** Admin sem ser Responsável: só a Equipe; o resto é de quem cuida do financeiro. */
const visibleTabs = computed(() => (restricted.value ? TABS.filter((t) => t.key === 'equipe') : TABS))
const tab = computed<Tab>(() => {
  const q = route.query.aba
  return typeof q === 'string' && TABS.some((t) => t.key === q) ? (q as Tab) : 'equipe'
})

// ── Equipe: uma empresa ou todas (T1.5) ──
/** O seletor só aparece para quem mexe na equipe de 2 empresas ou mais. */
const canSeeAll = computed(() => companies.value.length >= 2)
/** A Equipe está à mostra (a aba, ou o Admin sem ser Responsável, que só tem ela). */
const showingTeam = computed(() => tab.value === 'equipe' || restricted.value)
const teamView = computed<'one' | 'all'>(() => (canSeeAll.value && route.query.visao === 'todas' ? 'all' : 'one'))
/** Na visão "Todas" a escolha de empresa não vale: some da faixa de filtros. */
const hideCompanyChips = computed(() => showingTeam.value && teamView.value === 'all')

// ── Configurações (rascunho local, grava no botão) ──
const settings = useSettings(companyId, () => fin.access.value.settings && !!companyId.value)
const draft = reactive<FinanceSettingsData>({
  expenseCategories: [],
  incomeCategories: [],
  costCenters: [],
  noteDueDay: 5,
  noteCategory: '',
  remindersEnabled: true,
})
const loadedFor = ref('')
function reset() {
  const s = settings.data.value
  if (!s) return
  draft.expenseCategories = [...s.expenseCategories]
  draft.incomeCategories = [...s.incomeCategories]
  draft.costCenters = [...s.costCenters]
  draft.noteDueDay = s.noteDueDay
  draft.noteCategory = s.noteCategory
  draft.remindersEnabled = s.remindersEnabled
  loadedFor.value = companyId.value
}
const clean = (list: string[]) => list.map((x) => x.trim()).filter(Boolean)
const dirty = computed(() => {
  const s = settings.data.value
  if (!s || loadedFor.value !== companyId.value) return false
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])
  return (
    !same(clean(draft.expenseCategories), s.expenseCategories) ||
    !same(clean(draft.incomeCategories), s.incomeCategories) ||
    !same(clean(draft.costCenters), s.costCenters) ||
    draft.noteDueDay !== s.noteDueDay ||
    draft.noteCategory !== s.noteCategory ||
    draft.remindersEnabled !== s.remindersEnabled
  )
})

watch(
  () => [settings.data.value, companyId.value] as const,
  () => {
    // Troca de empresa ou primeira carga: o rascunho segue o servidor.
    if (!dirty.value || loadedFor.value !== companyId.value) reset()
  },
  { immediate: true },
)

const saving = ref(false)
const error = ref('')
async function save() {
  error.value = ''
  const day = Number(draft.noteDueDay)
  if (!Number.isInteger(day) || day < 1 || day > 28) return void (error.value = 'Dia limite das notas: de 1 a 28.')
  if (!clean(draft.expenseCategories).length) return void (error.value = 'Deixe pelo menos uma categoria de saída.')
  if (!clean(draft.incomeCategories).length) return void (error.value = 'Deixe pelo menos uma categoria de entrada.')
  const dup = (list: string[]) => new Set(list.map((x) => x.toLowerCase())).size !== list.length
  if (dup(clean(draft.expenseCategories)) || dup(clean(draft.incomeCategories)) || dup(clean(draft.costCenters))) {
    return void (error.value = 'Há nomes repetidos na lista.')
  }
  saving.value = true
  try {
    await putSettings(companyId.value, {
      expenseCategories: clean(draft.expenseCategories),
      incomeCategories: clean(draft.incomeCategories),
      costCenters: clean(draft.costCenters),
      noteDueDay: day,
      noteCategory: draft.noteCategory,
      remindersEnabled: draft.remindersEnabled,
    })
    toast.success('Configurações salvas.')
    loadedFor.value = ''
    await invalidate()
  } catch (e) {
    error.value = getApiErrorMessage(e, 'Não foi possível salvar as configurações.')
  } finally {
    saving.value = false
  }
}

const noteCategoryItems = computed(() => selectItems(clean(draft.expenseCategories), (c) => c, (c) => c))
</script>

<template>
  <FinancePage title="Configurações" need="settings">
    <template v-if="!hideCompanyChips" #filters>
      <CompanyChips :companies="companies" :selected="scope.selected.value" single label="Empresa" @toggle="scope.only" />
    </template>

    <!-- Uma aba só (Admin sem ser Responsável: só a Equipe): sem barra de abas (spec central/15, C5). -->
    <nav v-if="visibleTabs.length > 1" class="fsv-tabs" role="tablist" aria-label="Configurações do financeiro">
      <button
        v-for="t in visibleTabs"
        :key="t.key"
        type="button"
        role="tab"
        class="fsv-tab"
        :class="{ 'is-active': tab === t.key }"
        :aria-selected="tab === t.key"
        @click="patch({ aba: t.key === 'equipe' ? null : t.key })"
      >
        {{ t.label }}
      </button>
    </nav>

    <template v-if="showingTeam">
      <!-- Uma empresa | Todas as empresas: só com a equipe de 2 empresas ou mais. -->
      <div v-if="canSeeAll" class="fm-seg fsv-view" role="group" aria-label="Ver a equipe de">
        <button type="button" data-view="one" :aria-pressed="teamView === 'one'" @click="patch({ visao: null })">Uma empresa</button>
        <button type="button" data-view="all" :aria-pressed="teamView === 'all'" @click="patch({ visao: 'todas' })">Todas as empresas</button>
      </div>

      <SettingsTeamAll v-if="teamView === 'all'" />
      <SettingsTeam
        v-else
        :key="companyId"
        :company-id="companyId"
        :company-name="companyName"
        :access="teamAccess"
        :note-due-day="settings.data.value?.noteDueDay ?? 5"
      />
    </template>

    <template v-else>
      <Skeleton v-if="settings.isLoading.value" type="text" :lines="6" />
      <LoadError
        v-else-if="settings.isError.value && !settings.data.value"
        :error="settings.error.value"
        fallback="Não foi possível carregar as configurações."
        :busy="settings.isFetching.value"
        @retry="settings.refetch()"
      />
      <form v-else class="fsv-form" novalidate @submit.prevent="save">
        <div v-if="tab === 'categorias'" class="fsv-two">
          <section class="fsv-block" aria-labelledby="fsv-out">
            <h2 id="fsv-out" class="fm-section-title">Categorias de saída</h2>
            <ListEditor
              v-model="draft.expenseCategories"
              label="Categorias de saída"
              placeholder="Nova categoria de saída"
              :locked="[draft.noteCategory]"
              locked-hint="É a categoria do pagamento de nota: troque em Notas fiscais antes de tirar."
            />
          </section>
          <section class="fsv-block" aria-labelledby="fsv-in">
            <h2 id="fsv-in" class="fm-section-title">Categorias de entrada</h2>
            <ListEditor v-model="draft.incomeCategories" label="Categorias de entrada" placeholder="Nova categoria de entrada" />
          </section>
          <p class="fm-sub fsv-span">A ordem daqui é a ordem dos selects e do orçamento. Renomear não muda os lançamentos antigos.</p>
        </div>

        <section v-else-if="tab === 'centros'" class="fsv-block fsv-narrow" aria-labelledby="fsv-cc">
          <h2 id="fsv-cc" class="fm-section-title">Centros de custo</h2>
          <p class="fm-note">
            <Info :size="16" aria-hidden="true" />
            <span>Opcional. Com a lista vazia, o campo e a coluna de centro de custo somem das telas.</span>
          </p>
          <ListEditor v-model="draft.costCenters" label="Centros de custo" placeholder="Ex.: Produto, Comercial" />
        </section>

        <section v-else class="fsv-block fsv-narrow" aria-labelledby="fsv-notes">
          <h2 id="fsv-notes" class="fm-section-title">Notas fiscais</h2>
          <label class="mk-field fsv-day">
            <span class="mk-label">Dia limite padrão para a nota do mês</span>
            <input v-model.number="draft.noteDueDay" type="number" min="1" max="28" class="mk-input mk-num" />
            <span class="fm-sub">A nota de novembro vence nesse dia de dezembro. Cada pessoa pode ter o seu em Equipe.</span>
          </label>
          <div class="mk-field">
            <span class="mk-label">Categoria do pagamento de nota</span>
            <AppSelect
              :model-value="draft.noteCategory"
              :items="noteCategoryItems"
              label="Categoria do pagamento de nota"
              density="compact"
              @update:model-value="draft.noteCategory = asText($event)"
            />
            <span class="fm-sub">Pagar a nota lança a saída nesta categoria.</span>
          </div>
          <label class="fm-checkline">
            <input v-model="draft.remindersEnabled" type="checkbox" />
            Lembrar quem envia nota 2 dias antes do limite e avisar no dia seguinte se não chegou
          </label>
        </section>

        <p v-if="error" class="mk-error" role="alert">{{ error }}</p>
        <div class="fsv-actions">
          <span v-if="dirty" class="fm-sub">Alterações não salvas.</span>
          <button type="button" class="mk-btn mk-btn--ghost" :disabled="!dirty || saving" @click="reset">Desfazer</button>
          <button type="submit" class="mk-btn mk-btn--primary" :disabled="!dirty || saving">{{ saving ? 'Salvando...' : 'Salvar' }}</button>
        </div>
      </form>
    </template>
  </FinancePage>
</template>

<style scoped>
.fsv-tabs {
  display: flex;
  gap: 2px;
  border-bottom: 1px solid var(--border);
  overflow-x: auto;
  scrollbar-width: none;
}

.fsv-tab {
  flex-shrink: 0;
  margin-bottom: -1px;
  padding: 7px 10px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  color: var(--text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.fsv-tab:hover:not(:disabled) {
  color: var(--text);
}

.fsv-tab.is-active {
  border-bottom-color: var(--accent);
  color: var(--accent-ink);
}

.fsv-tab:disabled {
  color: var(--text-4);
  cursor: not-allowed;
}

.fsv-tab:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.fsv-view {
  align-self: flex-start;
}

.fsv-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.fsv-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.fsv-span {
  grid-column: 1 / -1;
  margin: 0;
}

.fsv-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.fsv-narrow {
  max-width: 560px;
}

.fsv-day .mk-input {
  width: 90px;
}

.fsv-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

/* Desktop: a barra fica presa ao rodapé (lista longa de categorias não
   esconde o Salvar) e recua o canto do mascote do assistente, que cobria o
   botão quando a página terminava rente à tela. No celular não há mascote e
   a tab bar mora no rodapé: a barra fica no fim do formulário. */
@media (min-width: 641px) {
  .fsv-actions {
    position: sticky;
    bottom: 0;
    z-index: 2;
    margin: 0 -20px;
    padding: 10px calc(20px + var(--launcher-clearance, 0px)) 10px 20px;
    background: var(--bg);
    border-top: 1px solid var(--border);
  }
}

@media (max-width: 640px) {
  .fsv-two {
    grid-template-columns: minmax(0, 1fr);
  }

  .fsv-tab {
    min-height: 44px;
  }

  .fsv-actions .mk-btn {
    flex: 1;
  }
}
</style>
