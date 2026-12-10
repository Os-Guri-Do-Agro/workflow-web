<script setup lang="ts">
/**
 * Quem vem (spec central/06, T1): colegas que dividem empresa comigo, com a
 * foto (`PersonAvatar`) e o estado da agenda de cada um. Quem marca sempre
 * vai e aparece fixo no topo. Busca sem acento quando a lista é grande.
 */
import { computed, ref } from 'vue'
import { Search } from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import type { TeamPerson } from '@/service/booking/team-meeting-service'

const props = withDefaults(
  defineProps<{
    me: TeamPerson
    people: TeamPerson[]
    max?: number
  }>(),
  { max: 10 },
)
const selected = defineModel<string[]>({ required: true })

const query = ref('')
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

const filtered = computed(() => {
  const q = fold(query.value.trim())
  if (!q) return props.people
  return props.people.filter((p) => fold(p.name).includes(q) || p.companies?.some((c) => fold(c).includes(q)))
})

const full = computed(() => selected.value.length >= props.max)

function toggle(id: string, on: boolean) {
  if (on) {
    if (!selected.value.includes(id) && !full.value) selected.value = [...selected.value, id]
  } else {
    selected.value = selected.value.filter((x) => x !== id)
  }
}

function note(p: TeamPerson): string {
  if (!p.googleConnected) return 'Sem agenda conectada'
  return p.hasHours ? 'Agenda do Google e horário da página' : 'Agenda do Google'
}
</script>

<template>
  <div class="tpp">
    <div class="tpp__head">
      <span id="tpp-label" class="bk-label">Quem vem</span>
      <span class="tpp__count" aria-live="polite">
        {{ selected.length ? `${selected.length} ${selected.length === 1 ? 'pessoa' : 'pessoas'} além de você` : 'Escolha pelo menos uma' }}
      </span>
    </div>

    <label v-if="people.length > 6" class="tpp__search">
      <Search :size="14" aria-hidden="true" />
      <input v-model="query" class="bk-input" type="search" placeholder="Buscar por nome ou empresa" aria-label="Buscar pessoa" />
    </label>

    <ul class="tpp__list" aria-labelledby="tpp-label">
      <li class="tpp__row tpp__row--me">
        <PersonAvatar :id="me.id" :name="me.name" :size="28" decorative />
        <span class="tpp__text">
          <span class="tpp__name">Você</span>
          <span class="tpp__sub" :class="{ 'is-off': !me.googleConnected }">
            <span class="bk-dot" aria-hidden="true" />
            {{ me.googleConnected ? 'Quem marca' : 'Quem marca · sem agenda conectada' }}
          </span>
        </span>
      </li>
      <li v-for="p in filtered" :key="p.id">
        <label class="tpp__row tpp__row--pick" :class="{ 'is-on': selected.includes(p.id) }">
          <input
            type="checkbox"
            :checked="selected.includes(p.id)"
            :disabled="full && !selected.includes(p.id)"
            :data-person="p.name"
            @change="toggle(p.id, ($event.target as HTMLInputElement).checked)"
          />
          <PersonAvatar :id="p.id" :name="p.name" :size="28" decorative />
          <span class="tpp__text">
            <span class="tpp__name">{{ p.name }}</span>
            <span class="tpp__sub" :class="{ 'is-off': !p.googleConnected }" :title="p.companies?.join(', ')">
              <span class="bk-dot" aria-hidden="true" />
              {{ note(p) }}
            </span>
          </span>
        </label>
      </li>
    </ul>
    <p v-if="!filtered.length" class="tpp__none">Ninguém com esse nome.</p>
    <p v-if="full" class="bk-hint">No máximo {{ max }} pessoas por reunião.</p>
  </div>
</template>

<style scoped>
.tpp {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.tpp__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.tpp__count {
  color: var(--text-3);
  font-size: 12px;
}

.tpp__search {
  position: relative;
  display: block;
}

.tpp__search svg {
  position: absolute;
  top: 50%;
  left: 10px;
  color: var(--text-3);
  transform: translateY(-50%);
  pointer-events: none;
}

.tpp__search input {
  padding-left: 30px;
}

.tpp__list {
  display: flex;
  flex-direction: column;
  max-height: 340px;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  list-style: none;
}

.tpp__list > li + li {
  border-top: 1px solid var(--border);
}

.tpp__row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 6px 10px;
}

.tpp__row--me {
  background: var(--surface-2);
}

.tpp__row--pick {
  cursor: pointer;
  transition: background var(--motion-fast) var(--motion-ease);
}

.tpp__row--pick:hover {
  background: var(--surface-2);
}

.tpp__row--pick:active {
  background: var(--surface-3);
}

.tpp__row--pick.is-on {
  background: var(--accent-soft);
}

.tpp__row--pick:has(input:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.tpp__row--pick:has(input:disabled) {
  cursor: not-allowed;
  opacity: 0.55;
}

.tpp__row input {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
  margin: 0;
  accent-color: var(--accent);
}

.tpp__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.tpp__name {
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tpp__sub {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-3);
  font-size: 12px;
}

.tpp__sub .bk-dot {
  color: var(--success);
}

.tpp__sub.is-off .bk-dot {
  color: var(--warn);
}

.tpp__none {
  margin: 0;
  color: var(--text-3);
  font-size: 12.5px;
}
</style>
