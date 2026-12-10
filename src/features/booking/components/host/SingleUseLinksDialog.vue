<script setup lang="ts">
/**
 * Links de uso único de um tipo de reunião (spec central/03, C11). Cada link
 * vale para UMA reunião e expira em X dias; abre o tipo mesmo secreto ou
 * desligado. A lista mostra o status de cada um (valendo, usado, expirado,
 * desativado) e quem usou, com "copiar" e "desativar".
 */
import { computed, ref, watch } from 'vue'
import { Check, Copy, Link2Off, Loader2, Plus, RotateCw, Ticket, X } from 'lucide-vue-next'
import AppDialog from '@/components/ui/AppDialog.vue'
import AppSelect from '@/components/ui/AppSelect.vue'
import { useToast } from '@/composables/useToast'
import { getApiErrorMessage } from '@/service/api'
import {
  bookingService,
  type BookingEventType,
  type SingleUseLink,
  type SingleUseStatus,
} from '@/service/booking/booking-service'
import { browserTimeZone, formatTime, relativeDayLabel } from '../../booking-time'

const props = defineProps<{ eventType: BookingEventType | null }>()
const open = defineModel<boolean>({ required: true })

const { error: showError, success: showSuccess } = useToast()
const tz = browserTimeZone()

const links = ref<SingleUseLink[]>([])
const loading = ref(false)
const loadError = ref<string | null>(null)
const creating = ref(false)
const revoking = ref<string | null>(null)
const copied = ref<string | null>(null)
const label = ref('')
const days = ref(7)

const DAY_ITEMS = [1, 3, 7, 14, 30, 90].map((d) => ({ label: `Vale por ${d} ${d === 1 ? 'dia' : 'dias'}`, value: d }))

const STATUS: Record<SingleUseStatus, { label: string; tone: string }> = {
  open: { label: 'Valendo', tone: 'success' },
  used: { label: 'Usado', tone: 'accent' },
  expired: { label: 'Expirado', tone: '' },
  revoked: { label: 'Desativado', tone: '' },
}

const openCount = computed(() => links.value.filter((l) => l.status === 'open').length)

async function load() {
  if (!props.eventType) return
  loading.value = true
  loadError.value = null
  try {
    links.value = await bookingService.listLinks(props.eventType.id)
  } catch (e) {
    loadError.value = getApiErrorMessage(e, 'Não foi possível carregar os links.')
  } finally {
    loading.value = false
  }
}

watch(open, (isOpen) => {
  if (!isOpen) return
  label.value = ''
  days.value = 7
  links.value = []
  void load()
})

async function create() {
  if (!props.eventType || creating.value) return
  creating.value = true
  try {
    links.value = await bookingService.createLink(props.eventType.id, {
      expiresInDays: days.value,
      label: label.value.trim() || undefined,
    })
    label.value = ''
    const fresh = links.value[0]
    if (fresh) await copy(fresh, true)
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível gerar o link.'))
  } finally {
    creating.value = false
  }
}

async function revoke(link: SingleUseLink) {
  revoking.value = link.id
  try {
    links.value = await bookingService.revokeLink(link.id)
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível desativar.'))
  } finally {
    revoking.value = null
  }
}

async function copy(link: SingleUseLink, announce = false) {
  try {
    await navigator.clipboard.writeText(link.url)
    copied.value = link.id
    setTimeout(() => (copied.value = null), 1600)
    if (announce) showSuccess('Link gerado e copiado')
  } catch {
    if (!announce) showError('Não foi possível copiar. Selecione o link e copie manualmente.')
  }
}

function when(iso: string) {
  const day = relativeDayLabel(iso, tz)
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}, ${formatTime(iso, tz)}`
}

function expiresText(link: SingleUseLink) {
  if (link.status === 'expired') return `Expirou ${relativeDayLabel(link.expiresAt, tz)}`
  return `Até ${relativeDayLabel(link.expiresAt, tz)}`
}
</script>

<template>
  <AppDialog v-model="open" label="Links de uso único" size="lg" :loading="creating">
    <div class="bk-dialog sul">
      <header class="bk-dialog__head">
        <div>
          <h2>Links de uso único</h2>
          <p>{{ eventType?.title }}. Cada link vale para uma reunião e depois para de funcionar.</p>
        </div>
        <button type="button" class="bk-icon-btn" aria-label="Fechar" @click="open = false">
          <X :size="16" />
        </button>
      </header>

      <div class="bk-dialog__body">
        <form class="sul__new" @submit.prevent="create">
          <label class="bk-field sul__label">
            <span class="bk-label">Para quem <span class="bk-label__opt">(só você vê)</span></span>
            <input v-model="label" class="bk-input" maxlength="80" placeholder="Ex.: Cliente da Fluviotec" />
          </label>
          <div class="bk-field sul__days">
            <span class="bk-label">Validade</span>
            <AppSelect v-model="days" :items="DAY_ITEMS" label="Validade do link" />
          </div>
          <button type="submit" class="bk-btn bk-btn--primary sul__create" :disabled="creating">
            <Loader2 v-if="creating" :size="14" class="bk-spin" />
            <Plus v-else :size="14" />
            Gerar e copiar
          </button>
        </form>

        <div v-if="loading" class="sul__list" aria-busy="true">
          <span v-for="n in 3" :key="n" class="bk-skel sul__skel" />
        </div>

        <p v-else-if="loadError" class="bk-alert bk-alert--err" role="alert">
          <span>{{ loadError }}</span>
          <button type="button" class="bk-btn bk-btn--sm" @click="load">
            <RotateCw :size="13" />
            Tentar de novo
          </button>
        </p>

        <div v-else-if="!links.length" class="sul__empty">
          <Ticket :size="18" />
          <p>Nenhum link ainda. Gere um para mandar a quem não deve ver a sua página inteira.</p>
        </div>

        <template v-else>
          <p class="sul__count">{{ openCount }} valendo · {{ links.length }} no total</p>
          <ul class="sul__list">
            <li v-for="link in links" :key="link.id" class="sul__row" :class="`is-${link.status}`">
              <div class="sul__main">
                <p class="sul__title">
                  <span class="bk-chip" :class="STATUS[link.status].tone ? `bk-chip--${STATUS[link.status].tone}` : ''">
                    {{ STATUS[link.status].label }}
                  </span>
                  <span class="sul__name">{{ link.label || 'Sem identificação' }}</span>
                </p>
                <p class="sul__meta">
                  <template v-if="link.booking">
                    {{ link.booking.inviteeName }} marcou para {{ when(link.booking.startAt) }}
                    <template v-if="link.booking.status === 'CANCELED'"> (cancelada)</template>
                  </template>
                  <template v-else-if="link.status === 'revoked'">Desativado por você</template>
                  <template v-else>{{ expiresText(link) }}</template>
                </p>
              </div>
              <div class="sul__actions">
                <button
                  v-if="link.status === 'open'"
                  type="button"
                  class="bk-btn bk-btn--sm"
                  :aria-label="copied === link.id ? 'Link copiado' : `Copiar o link ${link.label ?? ''}`"
                  @click="copy(link)"
                >
                  <component :is="copied === link.id ? Check : Copy" :size="13" />
                  {{ copied === link.id ? 'Copiado' : 'Copiar' }}
                </button>
                <button
                  v-if="link.status === 'open'"
                  type="button"
                  class="bk-icon-btn bk-icon-btn--danger"
                  :disabled="revoking === link.id"
                  :aria-label="`Desativar o link ${link.label ?? ''}`"
                  title="Desativar"
                  @click="revoke(link)"
                >
                  <Loader2 v-if="revoking === link.id" :size="14" class="bk-spin" />
                  <Link2Off v-else :size="14" />
                </button>
              </div>
            </li>
          </ul>
        </template>
      </div>
    </div>
  </AppDialog>
</template>

<style scoped>
.sul__new {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 190px auto;
  align-items: end;
  gap: 10px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--border);
}

.sul__create {
  min-height: 38px;
}

.sul__count {
  margin: 0;
  color: var(--text-3);
  font-size: 12px;
}

.sul__list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  list-style: none;
}

.sul__skel {
  height: 52px;
  margin: 4px;
}

.sul__row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
}

.sul__row + .sul__row {
  border-top: 1px solid var(--border);
}

.sul__row.is-expired,
.sul__row.is-revoked {
  background: color-mix(in srgb, var(--surface-2) 50%, transparent);
}

.sul__main {
  flex: 1;
  min-width: 0;
}

.sul__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  min-width: 0;
}

.sul__name {
  overflow: hidden;
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.is-expired .sul__name,
.is-revoked .sul__name {
  color: var(--text-3);
}

.sul__meta {
  margin: 3px 0 0;
  color: var(--text-3);
  font-size: 12px;
}

.sul__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.sul__empty {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px;
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  color: var(--text-3);
}

.sul__empty p {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
}

@media (max-width: 600px) {
  .sul__new {
    grid-template-columns: 1fr;
  }

  .sul__row {
    flex-wrap: wrap;
  }
}
</style>
