<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { ChevronsUpDown, CheckCircle2, X } from 'lucide-vue-next'
import router from '@/router'
import { getInfoAuth } from '@/utils/authContent'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { withStaleCompanyRetry } from '@/features/auth/active-company'
import AppDialog from '@/components/ui/AppDialog.vue'

type Company = {
  id: string
  name: string
  cnpj: string
  active?: boolean
}

withDefaults(
  defineProps<{
    variant?: 'full' | 'compact' | 'inline'
  }>(),
  { variant: 'full' },
)

const emit = defineEmits<{
  change: [companyId: string]
}>()

const companies = ref<Company[]>([])
const workspace = useWorkspaceStore()
const showDialog = ref(false)
const activeCompany = computed(() => companies.value.find((c) => c.active))

/** Lista recente da store vale (o AppShell acabou de buscar na mesma carga). */
const RECENT_LIST_MS = 30_000

const findCompanies = async () => {
  try {
    // Mesma ida do AppShell (store com uma busca só por vez; spec central/09:
    // o `GET /company` saía duas vezes em toda carga). Empresa ativa que não é
    // mais da pessoa: o 403 da lista esquece a empresa e tenta de novo
    // (spec central/01 v1.1, M19).
    const list = await withStaleCompanyRetry(() =>
      workspace.fetchCompanies({ maxAgeMs: RECENT_LIST_MS }),
    )
    const savedCompanyId = localStorage.getItem('activeCompany')
    companies.value = list.map((item, index) => ({
      id: item.id,
      name: item.name,
      cnpj: item.cnpj,
      active: savedCompanyId ? item.id === savedCompanyId : index === 0,
    }))
    const first = companies.value[0]
    if (!savedCompanyId && first) {
      workspace.setActiveCompany(first.id)
      localStorage.setItem('activeCompany', first.id)
    }
  } catch (e) {
    console.error(e)
  }
}

const switchCompany = (company: Company) => {
  companies.value.forEach((c) => (c.active = c.id === company.id))
  workspace.setActiveCompany(company.id)
  localStorage.setItem('activeCompany', company.id)
  getInfoAuth()
  showDialog.value = false
  emit('change', company.id)
  setTimeout(() => router.push('/'))
}

onMounted(() => {
  if (localStorage.getItem('token')) findCompanies()
})
</script>

<template>
  <button
    v-if="variant === 'full'"
    class="switch-btn switch-btn--full press"
    @click="showDialog = true"
  >
    <div class="avatar-mark">
      <img src="/brand/caneca-circulo.svg" alt="" class="avatar-logo" draggable="false" />
    </div>
    <div class="switch-info">
      <span class="switch-eyebrow">Empresa</span>
      <span class="switch-name">{{ activeCompany?.name || 'Selecione' }}</span>
    </div>
    <ChevronsUpDown :size="13" class="switch-chevron" />
  </button>

  <button
    v-else-if="variant === 'compact'"
    class="switch-btn switch-btn--compact press"
    @click="showDialog = true"
  >
    <div class="avatar-mark avatar-mark--sm">
      <img src="/brand/caneca-circulo.svg" alt="" class="avatar-logo" draggable="false" />
    </div>
    <span class="switch-name-inline">{{ activeCompany?.name || 'Empresa' }}</span>
    <ChevronsUpDown :size="12" class="switch-chevron" />
  </button>

  <button v-else class="switch-btn switch-btn--inline press" @click="showDialog = true">
    <div class="avatar-mark avatar-mark--sm">
      <img src="/brand/caneca-circulo.svg" alt="" class="avatar-logo" draggable="false" />
    </div>
    <span class="switch-name-inline">{{ activeCompany?.name || 'Empresa' }}</span>
    <ChevronsUpDown :size="12" class="switch-chevron" />
  </button>

  <!-- Picker de empresa (padrão AppDialog, sem v-dialog) -->
  <!-- Celular e tablet estreito: folha de baixo (spec central/13). -->
  <AppDialog v-model="showDialog" label="Trocar Empresa" size="sm" sheet-on-phone>
    <header class="dialog-header">
      <span class="dialog-title">Trocar Empresa</span>
      <button class="close-btn" type="button" aria-label="Fechar" @click="showDialog = false">
        <X :size="16" />
      </button>
    </header>
    <div class="dialog-body">
      <button
        v-for="company in companies"
        :key="company.id"
        type="button"
        class="company-row"
        :class="{ 'company-row--active': company.active }"
        @click="switchCompany(company)"
      >
        <div class="company-row-avatar">
          <img src="/brand/caneca-circulo.svg" alt="" class="avatar-logo" draggable="false" />
        </div>
        <div class="company-row-info">
          <span class="company-row-name">{{ company.name }}</span>
          <span class="company-row-cnpj">{{ company.cnpj }}</span>
        </div>
        <CheckCircle2 v-if="company.active" :size="14" class="check-icon" />
      </button>
    </div>
  </AppDialog>
</template>

<style scoped>
.switch-btn {
  display: inline-flex;
  align-items: center;
  gap: 9px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  cursor: pointer;
  text-align: left;
  color: var(--text);
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease);
  font-family: inherit;
}

.switch-btn:hover {
  background: var(--surface-3);
  border-color: var(--border-strong);
}

.switch-btn--full {
  width: 100%;
  padding: 7px 10px;
}

.switch-btn--compact {
  padding: 6px 10px;
  color: var(--text-2);
}

.switch-btn--inline {
  background: transparent;
  border: none;
  padding: 4px 6px;
}

.avatar-mark {
  width: 24px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.avatar-mark--sm {
  width: 20px;
  height: 20px;
}

.company-row-avatar {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.avatar-logo {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 50%;
}

.switch-info {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  line-height: 1.2;
}

.switch-eyebrow {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-4);
}

.switch-name {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.switch-name-inline {
  font-size: 12.5px;
  font-weight: 600;
}

.switch-chevron {
  color: var(--text-3);
  flex-shrink: 0;
}

.dialog-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 16px 12px;
  border-bottom: 1px solid var(--border);
}

.dialog-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}

.close-btn {
  background: transparent;
  border: none;
  cursor: pointer;
  color: var(--text-3);
  padding: 4px;
  border-radius: 6px;
  display: inline-flex;
  transition: background var(--motion-fast) var(--motion-ease);
}

.close-btn:hover {
  background: var(--surface-2);
  color: var(--text);
}

.dialog-body {
  padding: 10px;
  overflow-y: auto;
}

.company-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 8px 10px;
  cursor: pointer;
  text-align: left;
  font-family: inherit;
  color: var(--text);
  margin-bottom: 2px;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease);
}

.company-row:hover {
  background: var(--surface-2);
  border-color: var(--border);
}

.company-row--active {
  background: color-mix(in srgb, var(--accent) 7%, transparent);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
}

.company-row-info {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
}

.company-row-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.company-row-cnpj {
  font-size: 11px;
  color: var(--text-3);
}

.check-icon {
  color: var(--success);
  flex-shrink: 0;
}

/* Folha no celular: alvos do tamanho do dedo (X7). */
@media (max-width: 640px) {
  .close-btn {
    min-width: 44px;
    min-height: 44px;
    align-items: center;
    justify-content: center;
    margin: -10px -10px -10px 0;
  }

  .company-row {
    min-height: 52px;
  }
}
</style>
