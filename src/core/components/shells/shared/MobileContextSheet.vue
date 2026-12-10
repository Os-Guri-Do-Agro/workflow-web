<script setup lang="ts">
/**
 * Folha "Onde você está" do celular (spec central/13, C1): modo e empresa num
 * lugar só. No topo do celular, o seletor de modo e o de empresa disputavam a
 * mesma linha e o nome da empresa virava "PetJ…"; agora o topo tem um botão de
 * contexto (placa do modo, empresa e modo escritos) que abre esta folha.
 *
 * Folha de baixo comum (`components/ui/BottomSheet.vue`): puxador, arrastar
 * para fechar, Esc, foco preso e devolvido, área segura.
 */
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { Check, Shuffle } from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import ModePlate from './ModePlate.vue'
import { useAppMode } from '@/composables/useAppMode'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { getInfoAuth } from '@/utils/authContent'
import { MODES, type ModeId } from '@/config/nav-catalog'

const open = defineModel<boolean>('open', { required: true })

const router = useRouter()
const app = useAppMode()
const workspace = useWorkspaceStore()

const companies = computed(() => workspace.companies)

function close() {
  open.value = false
}

function pickMode(mode: ModeId) {
  if (mode !== app.mode.value) app.switchMode(mode)
  close()
}

function chooseAgain() {
  close()
  void router.push({ name: 'modes', query: { trocar: '1' } })
}

/** Mesmo efeito do seletor de empresa do desktop (`CompanySwitcher`). */
function pickCompany(id: string) {
  close()
  if (id === workspace.activeCompanyId) return
  workspace.setActiveCompany(id)
  void getInfoAuth()
  void router.push('/')
}
</script>

<template>
  <BottomSheet v-model:open="open" label="Modo e empresa">
    <template #header>
      <h2 class="ctx-title">Onde você está</h2>
    </template>
    <div class="ctx" data-testid="mobile-context-sheet">
      <section v-if="app.canSwitch.value" class="ctx-section" aria-labelledby="ctx-modes">
        <h3 id="ctx-modes" class="ctx-label">Modo</h3>
        <div class="ctx-modes">
          <button
            v-for="m in app.availableModes.value"
            :key="m"
            type="button"
            class="ctx-mode"
            :class="{ 'is-current': m === app.mode.value }"
            :aria-pressed="m === app.mode.value"
            :data-context-mode="m"
            @click="pickMode(m)"
          >
            <ModePlate :mode="m" :size="26" radius="var(--radius-xs)" />
            <span>{{ MODES[m].title }}</span>
          </button>
        </div>
        <button v-if="app.realChoice.value" type="button" class="ctx-link" @click="chooseAgain">
          <Shuffle :size="16" aria-hidden="true" />
          <span>Escolher modo…</span>
        </button>
      </section>

      <section v-if="app.mode.value !== 'marketing' && companies.length" class="ctx-section" aria-labelledby="ctx-companies">
        <h3 id="ctx-companies" class="ctx-label">Empresa</h3>
        <ul class="ctx-list">
          <li v-for="c in companies" :key="c.id">
            <button
              type="button"
              class="ctx-company"
              :class="{ 'is-current': c.id === workspace.activeCompanyId }"
              :aria-pressed="c.id === workspace.activeCompanyId"
              :data-context-company="c.id"
              @click="pickCompany(c.id)"
            >
              <span class="ctx-company__text">
                <span class="ctx-company__name">{{ c.name }}</span>
                <span v-if="c.cnpj" class="ctx-company__meta">{{ c.cnpj }}</span>
              </span>
              <Check v-if="c.id === workspace.activeCompanyId" :size="18" class="ctx-company__check" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>
    </div>
  </BottomSheet>
</template>

<style scoped>
.ctx-title {
  margin: 0;
  font-size: 17px;
  font-weight: 700;
  color: var(--text);
}

.ctx {
  display: flex;
  flex-direction: column;
  gap: 18px;
  padding-top: 4px;
}

.ctx-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ctx-label {
  margin: 0;
  color: var(--text-2);
  font-size: 13px;
  font-weight: 700;
}

.ctx-modes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(72px, 1fr));
  gap: 6px;
}

.ctx-mode {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-height: 64px;
  padding: 8px 4px 6px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.ctx-mode.is-current {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.ctx-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 44px;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--surface-2);
  color: var(--text);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.ctx-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.ctx-list li + li {
  border-top: 1px solid var(--border);
}

.ctx-company {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 52px;
  padding: 6px 14px;
  border: 0;
  background: var(--surface);
  color: var(--text);
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.ctx-company:active {
  background: var(--surface-2);
}

.ctx-company__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
}

.ctx-company__name {
  overflow: hidden;
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ctx-company__meta {
  color: var(--text-3);
  font-size: 12px;
}

.ctx-company.is-current .ctx-company__name {
  color: var(--accent-ink);
}

.ctx-company__check {
  flex: none;
  color: var(--accent-ink);
}

.ctx-mode:focus-visible,
.ctx-link:focus-visible,
.ctx-company:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
</style>
