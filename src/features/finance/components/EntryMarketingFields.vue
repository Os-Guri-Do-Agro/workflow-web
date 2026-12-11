<script setup lang="ts">
import { computed, watch } from 'vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import type { FinanceOptions } from '@/service/marketing/marketing-finance'
import type { EntryMarketing } from '@/service/finance/finance-types'
import { asText, selectItems, type SelectItem } from '../../marketing/select-items'

/**
 * Vínculos da ala num lançamento de marketing (spec central/14, U13): campanha,
 * ativação, parceiro e card. São os seletores que o diálogo de gasto da ala
 * usava, com as MESMAS opções (`GET /marketing/g/:grupo/finance/options`) e a
 * mesma regra: só o que é da marca do lançamento (parceiro do grupo inteiro
 * serve para qualquer marca).
 *
 * - Trocar a marca solta o vínculo que era da outra; na marca de quando abriu
 *   não mexe (o card arquivado, fora das opções, continua ligado).
 * - Vínculo ligado que não está nas opções (arquivado, na lixeira) aparece
 *   com o nome que veio na linha, para o seletor não ficar em branco.
 * - Sem as opções (o Responsável da empresa que não é da ala): mostra os
 *   vínculos só para ler.
 */
export interface MarketingLinksForm {
  campaignId: string
  activationId: string
  partnerId: string
  cardId: string
}

const props = defineProps<{
  modelValue: MarketingLinksForm
  companyId: string
  options: FinanceOptions | undefined
  /** O que a linha já tem (nomes para o que saiu das opções). */
  current?: EntryMarketing | null
  disabled?: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: MarketingLinksForm] }>()

const sameBrand = <T extends { companyId: string | null }>(list: T[] | undefined, allowGroup = false) =>
  (list ?? []).filter((x) => x.companyId === props.companyId || (allowGroup && x.companyId === null))

const campaigns = computed(() => sameBrand(props.options?.campaigns))
const activations = computed(() => sameBrand(props.options?.activations))
const cards = computed(() => sameBrand(props.options?.cards))
const partners = computed(() => sameBrand(props.options?.partners, true))

/** Acrescenta o vínculo ligado que não está nas opções (nome da linha, ou um rótulo neutro). */
function withCurrent(items: SelectItem[], id: string, name: string | null | undefined, fallback: string): SelectItem[] {
  if (!id || items.some((i) => i.value === id)) return items
  return [...items, { value: id, label: name || fallback }]
}

const campaignItems = computed(() =>
  withCurrent(selectItems(campaigns.value, (c) => c.id, (c) => c.name, 'Nenhuma'), props.modelValue.campaignId, props.current?.campaign?.name, 'Campanha fora da lista'),
)
const activationItems = computed(() =>
  withCurrent(selectItems(activations.value, (a) => a.id, (a) => a.title, 'Nenhuma'), props.modelValue.activationId, props.current?.activation?.title, 'Ativação fora da lista'),
)
const partnerItems = computed(() =>
  withCurrent(selectItems(partners.value, (p) => p.id, (p) => p.name, 'Nenhum'), props.modelValue.partnerId, props.current?.partner?.name, 'Parceiro fora da lista'),
)
const cardItems = computed(() =>
  withCurrent(selectItems(cards.value, (c) => c.id, (c) => c.title, 'Nenhum'), props.modelValue.cardId, props.current?.card?.title, 'Card arquivado'),
)

function set(key: keyof MarketingLinksForm, value: unknown) {
  emit('update:modelValue', { ...props.modelValue, [key]: asText(value) })
}

// Trocar a marca solta os vínculos que eram da outra (a de quando abriu não mexe).
watch(
  () => props.companyId,
  (now, before) => {
    if (!before || now === before || !props.options) return
    const m = props.modelValue
    const next = { ...m }
    if (m.campaignId && !campaigns.value.some((c) => c.id === m.campaignId)) next.campaignId = ''
    if (m.activationId && !activations.value.some((a) => a.id === m.activationId)) next.activationId = ''
    if (m.cardId && !cards.value.some((c) => c.id === m.cardId)) next.cardId = ''
    if (m.partnerId && !partners.value.some((p) => p.id === m.partnerId)) next.partnerId = ''
    if (Object.keys(next).some((k) => next[k as keyof MarketingLinksForm] !== m[k as keyof MarketingLinksForm])) {
      emit('update:modelValue', next)
    }
  },
)

/** Sem as opções da ala: o que a linha tem, só para ler. */
const readOnlyLinks = computed(() => {
  const c = props.current
  if (!c) return []
  return [
    { label: 'Campanha', value: c.campaign?.name ?? (c.campaignId ? 'Campanha fora da lista' : '') },
    { label: 'Ativação', value: c.activation?.title ?? (c.activationId ? 'Ativação fora da lista' : '') },
    { label: 'Parceiro', value: c.partner?.name ?? (c.partnerId ? 'Parceiro fora da lista' : '') },
    { label: 'Card (peça)', value: c.card?.title ?? (c.cardId ? 'Card arquivado' : '') },
  ].filter((l) => l.value)
})
</script>

<template>
  <div v-if="options" class="emf" data-testid="entry-marketing-links">
    <div class="mk-field">
      <span class="mk-label">Campanha</span>
      <AppSelect :model-value="modelValue.campaignId" :items="campaignItems" label="Campanha" density="compact" :disabled="disabled" @update:model-value="set('campaignId', $event)" />
    </div>
    <div class="mk-field">
      <span class="mk-label">Ativação</span>
      <AppSelect :model-value="modelValue.activationId" :items="activationItems" label="Ativação" density="compact" :disabled="disabled" @update:model-value="set('activationId', $event)" />
    </div>
    <div class="mk-field">
      <span class="mk-label">Parceiro</span>
      <AppSelect :model-value="modelValue.partnerId" :items="partnerItems" label="Parceiro" density="compact" :disabled="disabled" @update:model-value="set('partnerId', $event)" />
    </div>
    <div class="mk-field">
      <span class="mk-label">Card (peça)</span>
      <AppSelect :model-value="modelValue.cardId" :items="cardItems" label="Card (peça)" density="compact" :disabled="disabled" @update:model-value="set('cardId', $event)" />
    </div>
  </div>
  <dl v-else-if="readOnlyLinks.length" class="emf-read" data-testid="entry-marketing-links">
    <div v-for="l in readOnlyLinks" :key="l.label">
      <dt>{{ l.label }}</dt>
      <dd>{{ l.value }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.emf {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 12px;
}

.emf-read {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 12px;
  margin: 0;
}

.emf-read dt {
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.emf-read dd {
  margin: 0;
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 640px) {
  .emf,
  .emf-read {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
