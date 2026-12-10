<script setup lang="ts">
import { computed, ref } from 'vue'
import { RotateCcw, Trash2, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import { restoreEntry, restoreRecurring } from '@/service/finance/finance-service'
import { useFinanceInvalidate, useTrash } from '../composables/useFinanceQueries'
import { dateTimeBr, dayBr, signedCents } from '../finance-labels'
import LoadError from './LoadError.vue'

/** Lixeira dos lançamentos: o que foi apagado nos últimos 30 dias, com Restaurar. */
const props = defineProps<{ modelValue: boolean; companyIds: string[]; multi: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [v: boolean] }>()
const toast = useToast()
const invalidate = useFinanceInvalidate()
const trash = useTrash(() => props.companyIds, () => props.modelValue)
const busy = ref<string | null>(null)

const entries = computed(() => trash.data.value?.items ?? [])
const rules = computed(() => trash.data.value?.recurring ?? [])
const empty = computed(() => !entries.value.length && !rules.value.length)

async function restore(id: string, kind: 'entry' | 'rule' = 'entry') {
  if (busy.value) return
  busy.value = id
  try {
    if (kind === 'rule') await restoreRecurring(id)
    else await restoreEntry(id)
    toast.success(kind === 'rule' ? 'Recorrente de volta.' : 'Lançamento de volta.')
    await invalidate()
  } catch (e) {
    toast.error(getApiErrorMessage(e, 'Não foi possível restaurar.'))
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <AppDialog :model-value="modelValue" label="Lixeira dos lançamentos" size="lg" @update:model-value="emit('update:modelValue', $event)">
    <div class="fm-sheet ftd" data-testid="trash-dialog">
      <header class="fm-dlg-head">
        <Trash2 :size="18" aria-hidden="true" />
        <h2>Lixeira dos lançamentos</h2>
        <button type="button" class="mk-icon-btn" aria-label="Fechar" @click="emit('update:modelValue', false)"><X :size="16" /></button>
      </header>
      <div class="fm-dlg-body">
        <p class="fm-sub ftd-hint">O que vai para a lixeira sai das somas e some de vez depois de 30 dias.</p>
        <Skeleton v-if="trash.isLoading.value" type="text" :lines="4" />
        <LoadError
          v-else-if="trash.isError.value"
          :error="trash.error.value"
          fallback="Não foi possível abrir a lixeira."
          :busy="trash.isFetching.value"
          @retry="trash.refetch()"
        />
        <p v-else-if="empty" class="fm-sub">A lixeira está vazia.</p>
        <template v-else>
          <ul v-if="entries.length" class="ftd-list" aria-label="Lançamentos na lixeira">
            <li v-for="e in entries" :key="e.id">
              <div class="ftd-main">
                <strong>{{ e.description }}</strong>
                <span class="fm-sub">
                  {{ dayBr(e.date, true) }} · {{ e.category }}<template v-if="multi && e.companyName"> · {{ e.companyName }}</template>
                  <template v-if="e.deletedAt"> · apagado {{ dateTimeBr(e.deletedAt) }}</template>
                  <template v-if="e.deletedBy"> por {{ e.deletedBy.name }}</template>
                </span>
              </div>
              <span class="mk-num">{{ signedCents(e.kind, e.amountCents) }}</span>
              <button type="button" class="mk-btn" :disabled="!!busy" @click="restore(e.id)">
                <RotateCcw :size="14" aria-hidden="true" /> {{ busy === e.id ? 'Restaurando...' : 'Restaurar' }}
              </button>
            </li>
          </ul>
          <template v-if="rules.length">
            <h3 class="fm-section-title">Recorrentes</h3>
            <ul class="ftd-list" aria-label="Recorrentes na lixeira">
              <li v-for="r in rules" :key="r.id">
                <div class="ftd-main">
                  <strong>{{ r.description }}</strong>
                  <span class="fm-sub">
                    todo dia {{ r.dayOfMonth }} · {{ r.category }}<template v-if="multi && r.companyName"> · {{ r.companyName }}</template>
                    <template v-if="r.deletedAt"> · apagado {{ dateTimeBr(r.deletedAt) }}</template>
                  </span>
                </div>
                <span class="mk-num">{{ signedCents(r.kind, r.amountCents) }}</span>
                <button type="button" class="mk-btn" :disabled="!!busy" @click="restore(r.id, 'rule')">
                  <RotateCcw :size="14" aria-hidden="true" /> {{ busy === r.id ? 'Restaurando...' : 'Restaurar' }}
                </button>
              </li>
            </ul>
          </template>
        </template>
      </div>
    </div>
  </AppDialog>
</template>

<style scoped>
.ftd {
  display: flex;
  flex-direction: column;
  min-height: 0;
  max-height: calc(100vh - 40px);
}

.ftd-hint {
  margin: 0;
}

.ftd-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
}

.ftd-list li {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--border);
}

.ftd-list li:last-child {
  border-bottom: 0;
}

.ftd-main {
  display: flex;
  flex-direction: column;
  gap: 1px;
  flex: 1;
  min-width: 0;
  font-size: 13px;
}

@media (max-width: 640px) {
  .ftd {
    max-height: none;
  }

  .ftd-list li {
    flex-wrap: wrap;
  }

  .ftd-list .mk-btn {
    width: 100%;
  }
}
</style>
