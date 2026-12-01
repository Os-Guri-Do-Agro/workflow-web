<script setup lang="ts">
/**
 * Configurações > Tags: o que cada tag pede de teste antes de Revisados.
 *
 * A tarefa em "Em teste" mostra (e exige) só as plataformas que as tags dela
 * pedem, somadas: tag app pede iOS e Android, web pede Web, api não pede nada.
 * Sem tag nenhuma, a tarefa não tem checklist e vai para Revisados livre. Tag
 * nova nasce com a sugestão pelo nome (a API decide); aqui a pessoa ajusta.
 *
 * Cada clique grava sozinho (PATCH da tag) e vale para todas as tarefas com a
 * tag, inclusive as que já estão em teste. Otimista, com volta se a API recusar.
 */
import { computed, ref } from 'vue'
import { Loader2, Search, Tag as TagIcon } from 'lucide-vue-next'
import TagChip from '@/components/ui/TagChip.vue'
import PlatformIcon from '@/components/tasks/PlatformIcon.vue'
import { useTags } from '@/composables/useTags'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import { TEST_PLATFORMS, orderPlatforms, platformNames } from '@/features/tasks/test-platforms'
import type { TestPlatform } from '@/features/tasks/activity-types'
import type { TagWithUsage } from '@/service/tags/tag-service'

const workspace = useWorkspaceStore()
const companyId = computed(() => workspace.activeCompanyId)
const companyName = computed(() => workspace.activeCompany?.name ?? 'empresa ativa')

const { tags, isLoading, isFetching, term, renameTag } = useTags(companyId, { limit: 200 })
const { error: toastError } = useToast()

/** O que foi clicado e a API ainda não confirmou (id da tag -> plataformas). */
const pending = ref<Record<string, TestPlatform[]>>({})
const saving = ref<Record<string, boolean>>({})

function platformsOf(tag: TagWithUsage): TestPlatform[] {
  return pending.value[tag.id] ?? orderPlatforms(tag.testPlatforms ?? [])
}

function summary(tag: TagWithUsage): string {
  const list = platformsOf(tag)
  return list.length ? `Pede teste em ${platformNames(list)}` : 'Não pede teste'
}

async function toggle(tag: TagWithUsage, platform: TestPlatform) {
  if (saving.value[tag.id]) return
  const before = platformsOf(tag)
  const next = before.includes(platform)
    ? before.filter((p) => p !== platform)
    : orderPlatforms([...before, platform])
  pending.value = { ...pending.value, [tag.id]: next }
  saving.value = { ...saving.value, [tag.id]: true }
  try {
    await renameTag(tag.id, { testPlatforms: next })
  } catch (err) {
    const rest = { ...pending.value }
    delete rest[tag.id]
    pending.value = rest
    toastError(getApiErrorMessage(err, `Não foi possível alterar a tag "${tag.name}"`))
  } finally {
    saving.value = { ...saving.value, [tag.id]: false }
  }
}

const usage = (n: number) => (n === 1 ? '1 tarefa' : `${n} tarefas`)
</script>

<template>
  <div class="tts">
    <div class="tts-head">
      <h2 class="tts-title">
        <TagIcon :size="16" aria-hidden="true" />
        Tags e testes
      </h2>
      <p class="tts-sub">
        O que cada tag da {{ companyName }} pede de teste antes de uma tarefa ir para Revisados. A
        tarefa pede a soma das tags dela; sem tag, ou só com tags que não pedem nada (como
        <em>api</em>), ela vai para Revisados sem checklist.
      </p>
    </div>

    <label class="tts-search">
      <Search :size="14" aria-hidden="true" />
      <input v-model="term" type="search" placeholder="Buscar tag..." aria-label="Buscar tag" />
      <Loader2 v-if="isFetching" :size="14" class="tts-spin" aria-hidden="true" />
    </label>

    <p v-if="!companyId" class="tts-empty">Escolha uma empresa no topo para ver as tags dela.</p>
    <p v-else-if="isLoading" class="tts-empty">Carregando tags...</p>
    <p v-else-if="!tags.length" class="tts-empty">
      {{ term ? 'Nenhuma tag com esse nome.' : 'Nenhuma tag ainda. Elas nascem quando alguém digita uma tag numa tarefa.' }}
    </p>

    <ul v-else class="tts-list">
      <li v-for="tag in tags" :key="tag.id" class="tts-row" :aria-busy="saving[tag.id] || undefined">
        <div class="tts-tag">
          <TagChip :tag="tag" size="md" />
          <span class="tts-usage">{{ usage(tag.usageCount) }}</span>
        </div>
        <div class="tts-platforms" role="group" :aria-label="`Testes pedidos pela tag ${tag.name}: ${summary(tag)}`">
          <button
            v-for="spec in TEST_PLATFORMS"
            :key="spec.value"
            type="button"
            class="tts-platform"
            :class="{ 'is-on': platformsOf(tag).includes(spec.value) }"
            :aria-pressed="platformsOf(tag).includes(spec.value)"
            :aria-label="`${spec.spoken} para a tag ${tag.name}`"
            :title="
              platformsOf(tag).includes(spec.value)
                ? `Tarefas com ${tag.name} pedem teste em ${spec.label}. Clique para tirar`
                : `Pedir teste em ${spec.label} nas tarefas com ${tag.name}`
            "
            :disabled="saving[tag.id]"
            @click="toggle(tag, spec.value)"
          >
            <PlatformIcon :path="spec.icon" :size="14" />
            <span>{{ spec.label }}</span>
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.tts {
  display: grid;
  gap: 14px;
}

.tts-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
}

.tts-sub {
  max-width: 72ch;
  margin: 4px 0 0;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.5;
}

.tts-sub em {
  color: var(--text-2);
  font-style: normal;
  font-weight: 600;
}

.tts-search {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 320px;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-3);
}

.tts-search:focus-within {
  border-color: var(--accent);
}

.tts-search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
}

.tts-spin {
  animation: tts-spin 0.8s linear infinite;
}

.tts-empty {
  margin: 0;
  color: var(--text-3);
  font-size: 13px;
}

.tts-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  list-style: none;
  overflow: hidden;
}

.tts-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  padding: 10px 12px;
}

.tts-row + .tts-row {
  border-top: 1px solid var(--border);
}

.tts-tag {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.tts-usage {
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.tts-platforms {
  display: flex;
  gap: 4px;
}

.tts-platform {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-3);
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.tts-platform:hover:not(:disabled) {
  border-color: var(--border-strong);
  color: var(--text);
}

.tts-platform.is-on {
  border-color: var(--test-check-on-border);
  background: var(--test-check-on-bg);
  color: var(--test-check-on);
}

.tts-platform:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.tts-platform:disabled {
  cursor: progress;
  opacity: 0.7;
}

@keyframes tts-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
