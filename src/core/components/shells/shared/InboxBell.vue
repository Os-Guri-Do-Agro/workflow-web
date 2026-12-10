<script setup lang="ts">
/**
 * Sino das notificações. No computador é um popover de 360 px preso ao botão;
 * no celular (abaixo de 900 px, a mesma régua que troca a moldura) vira a folha
 * de baixo comum (`components/ui/BottomSheet.vue`, spec central/13): puxador,
 * arrastar para fechar, Esc, foco preso e devolvido ao sino, área segura.
 *
 * O cabeçalho e a lista são os MESMOS nos dois (`createReusableTemplate`): a
 * lógica de abrir, marcar como lida e dispensar mora uma vez só. Os roteiros
 * usam `.inbox-trigger`, `.inbox-item`, `.inbox-item-main`, `.inbox-item-title`
 * (nos dois) e `.inbox-panel` (só no computador).
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { createReusableTemplate } from '@vueuse/core'
import { Bell, CheckCheck, Inbox, Loader2, Trash2 } from 'lucide-vue-next'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import { useInbox } from '@/composables/useInbox'
import { useToast } from '@/composables/useToast'
import { useCompactViewport } from '@/composables/useCompactViewport'
import { useWorkspaceStore } from '@/stores/workspaceStores'
import type { AppNotification } from '@/service/inbox/inbox-service'
import { inboxTypeLabel } from '@/utils/event-labels'

const router = useRouter()
const { error: showError, success } = useToast()
const workspaceStore = useWorkspaceStore()
const { notifications, unreadCount, markRead, markAllRead, dismiss } = useInbox()

const [DefineInboxHeader, ReuseInboxHeader] = createReusableTemplate()
const [DefineInboxBody, ReuseInboxBody] = createReusableTemplate()

/** Celular e tablet: folha de baixo no lugar do popover. */
const compact = useCompactViewport()

const isOpen = ref(false)
const rootRef = ref<HTMLElement | null>(null)

const items = computed(() => notifications.data.value ?? [])
const count = computed(() => unreadCount.data.value?.count ?? 0)
const hasUnread = computed(() => count.value > 0)
const countLabel = computed(() => (count.value > 9 ? '9+' : String(count.value)))
const isLoading = computed(() => notifications.isLoading.value || unreadCount.isLoading.value)
const isMutating = computed(
  () => markRead.isPending.value || markAllRead.isPending.value || dismiss.isPending.value,
)

function toggleOpen() {
  isOpen.value = !isOpen.value
  if (isOpen.value) {
    notifications.refetch()
    unreadCount.refetch()
  }
}

function close() {
  isOpen.value = false
}

/** Aviso que vale em qualquer empresa ativa (ala Marketing, Financeiro e reunião com o time). */
function crossesCompanies(type: string | null | undefined): boolean {
  return (
    !!type &&
    (type.startsWith('MARKETING_') || type.startsWith('FINANCE_') || type.startsWith('TEAM_MEETING_'))
  )
}

async function handleOpenNotification(notification: AppNotification) {
  // Fire-and-forget: marcar como lida não pode atrasar (nem impedir) a navegação.
  if (!notification.read) markRead.mutate(notification.id)
  close()
  if (!notification.link) return
  // Notificação de outra empresa: ativa a empresa certa antes de navegar.
  // Avisos da ala Marketing e do Financeiro não: os dois atravessam empresas
  // (o sino da API mostra os prefixos `MARKETING_` e `FINANCE_` em qualquer
  // empresa ativa, épico central D12). A ala é do GRUPO (`?grupo=` no link) e
  // as telas do Financeiro escolhem a empresa delas; trocar a empresa ativa do
  // topo aqui só atrapalharia quem volta.
  if (!crossesCompanies(notification.type) && notification.companyId && notification.companyId !== workspaceStore.activeCompanyId) {
    workspaceStore.setActiveCompany(notification.companyId)
  }
  try {
    await router.push(notification.link)
  } catch {
    showError('Não foi possível abrir a notificação')
  }
}

async function handleMarkAllRead() {
  try {
    const result = await markAllRead.mutateAsync()
    if (result.updated > 0) success('Notificações marcadas como lidas')
  } catch {
    showError('Não foi possível marcar todas como lidas')
  }
}

async function handleDismiss(notification: AppNotification) {
  try {
    await dismiss.mutateAsync(notification.id)
  } catch {
    showError('Não foi possível dispensar a notificação')
  }
}

function onDocumentClick(event: MouseEvent) {
  // Na folha (celular) o toque fora é do fundo escuro dela; e a folha mora no
  // `body`, fora do `rootRef`: sem esta saída, tocar num aviso fechava a folha.
  if (!isOpen.value || compact.value) return
  if (rootRef.value && !rootRef.value.contains(event.target as Node)) close()
}

function formatDate(value: string) {
  const date = new Date(value)
  const now = Date.now()
  const diffMinutes = Math.max(0, Math.floor((now - date.getTime()) / 60000))

  if (diffMinutes < 1) return 'agora'
  if (diffMinutes < 60) return `${diffMinutes} min`

  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} h`

  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

onMounted(() => document.addEventListener('mousedown', onDocumentClick))
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocumentClick))
</script>

<template>
  <div ref="rootRef" class="inbox">
    <!-- Cabeçalho e lista, um só desenho para o popover e para a folha (não
         desenham nada aqui; aparecem onde o `Reuse*` está). Dentro da raiz para o
         componente continuar com um elemento raiz só. -->
    <DefineInboxHeader>
      <header class="inbox-header" :class="{ 'inbox-header--sheet': compact }">
        <div>
          <p class="inbox-eyebrow">Inbox</p>
          <h2 class="inbox-title">Notificações</h2>
        </div>
        <button
          class="inbox-action"
          type="button"
          :disabled="!hasUnread || isMutating"
          @click="handleMarkAllRead"
        >
          <CheckCheck :size="13" />
          <span>Ler todas</span>
        </button>
      </header>
    </DefineInboxHeader>

    <DefineInboxBody>
      <div v-if="isLoading" class="inbox-state">
        <Loader2 :size="18" class="inbox-spin" />
        <span>Carregando notificações...</span>
      </div>

      <div v-else-if="items.length === 0" class="inbox-state">
        <Inbox :size="22" />
        <span>Nada novo por aqui.</span>
      </div>

      <div v-else class="inbox-list" :class="{ 'inbox-list--sheet': compact }">
        <article
          v-for="item in items"
          :key="item.id"
          class="inbox-item"
          :class="{ 'inbox-item--unread': !item.read }"
        >
          <button class="inbox-item-main" type="button" @click="handleOpenNotification(item)">
            <span class="inbox-dot" />
            <span class="inbox-copy">
              <span class="inbox-item-title">{{ item.title }}</span>
              <span v-if="item.body" class="inbox-item-body">{{ item.body }}</span>
              <span class="inbox-item-meta">{{ inboxTypeLabel(item.type) }} · {{ formatDate(item.createdAt) }}</span>
            </span>
          </button>
          <button
            class="inbox-dismiss"
            type="button"
            title="Dispensar"
            aria-label="Dispensar notificação"
            :disabled="isMutating"
            @click.stop="handleDismiss(item)"
          >
            <Trash2 :size="13" />
          </button>
        </article>
      </div>
    </DefineInboxBody>

    <button
      class="inbox-trigger"
      :class="{ 'inbox-trigger--active': isOpen }"
      title="Notificações"
      aria-label="Notificações"
      :aria-haspopup="compact ? 'dialog' : undefined"
      :aria-expanded="isOpen"
      type="button"
      @click="toggleOpen"
    >
      <Bell :size="15" />
      <span v-if="hasUnread" class="inbox-badge">{{ countLabel }}</span>
    </button>

    <Transition name="inbox-pop">
      <section v-if="isOpen && !compact" class="inbox-panel" aria-label="Notificações">
        <ReuseInboxHeader />
        <ReuseInboxBody />
      </section>
    </Transition>

    <!-- Celular: a mesma lista numa folha de baixo. -->
    <BottomSheet v-if="compact" v-model:open="isOpen" label="Notificações" max-height="min(86dvh, 720px)">
      <template #header>
        <ReuseInboxHeader />
      </template>
      <div class="inbox-sheet" data-testid="inbox-sheet">
        <ReuseInboxBody />
      </div>
    </BottomSheet>
  </div>
</template>

<style scoped>
.inbox {
  position: relative;
  display: inline-flex;
}

.inbox-trigger {
  position: relative;
  /* Hit-area >= 44x44 (acessibilidade 50+). Visual permanece compacto. */
  width: 44px;
  height: 44px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--text-3);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition:
    background var(--motion-fast) var(--motion-ease),
    border-color var(--motion-fast) var(--motion-ease),
    color var(--motion-fast) var(--motion-ease);
}

.inbox-trigger:hover,
.inbox-trigger--active {
  background: var(--surface-3);
  border-color: var(--border-strong);
  color: var(--text);
}

.inbox-trigger:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  color: var(--text);
}

.inbox-badge {
  position: absolute;
  top: 6px;
  right: 6px;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--err);
  color: var(--accent-fg);
  border: 2px solid var(--surface);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 9px;
  font-weight: 800;
  line-height: 1;
}

.inbox-panel {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  width: min(360px, calc(100vw - 24px));
  max-height: min(520px, calc(100vh - 96px));
  overflow: hidden;
  z-index: 80;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-overlay);
  display: flex;
  flex-direction: column;
}

.inbox-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px;
  border-bottom: 1px solid var(--border);
}

.inbox-eyebrow {
  margin: 0 0 2px;
  color: var(--text-4);
  font-size: 12px;
  font-weight: 800;
}

.inbox-title {
  margin: 0;
  color: var(--text);
  font-size: 14px;
  font-weight: 750;
}

.inbox-action {
  height: 28px;
  padding: 0 9px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--text-2);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: inherit;
  font-size: 11.5px;
  cursor: pointer;
}

.inbox-action:disabled,
.inbox-dismiss:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.inbox-state {
  min-height: 164px;
  padding: 28px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  color: var(--text-3);
  font-size: 12.5px;
  text-align: center;
}

.inbox-spin {
  animation: inbox-spin 0.8s linear infinite;
}

.inbox-list {
  overflow-y: auto;
  padding: 6px;
}

.inbox-item {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px;
  border-radius: var(--radius);
  transition: background var(--motion-fast) var(--motion-ease);
}

.inbox-item:hover {
  background: var(--surface-2);
}

.inbox-item-main {
  min-width: 0;
  display: grid;
  grid-template-columns: 8px 1fr;
  gap: 9px;
  padding: 10px 8px 10px 10px;
  border: 0;
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.inbox-dot {
  width: 7px;
  height: 7px;
  margin-top: 5px;
  border-radius: 999px;
  background: transparent;
}

.inbox-item--unread .inbox-dot {
  background: var(--accent);
}

.inbox-copy {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.inbox-item-title {
  color: var(--text);
  font-size: 12.5px;
  font-weight: 680;
}

.inbox-item-body {
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.35;
}

.inbox-item-meta {
  color: var(--text-4);
  font-size: 12px;
  font-weight: 600;
}

.inbox-dismiss {
  width: 28px;
  height: 28px;
  margin: 8px 8px 0 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--text-4);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.inbox-dismiss:hover {
  background: var(--surface-3);
  color: var(--err);
}

/* ── Folha do celular ──────────────────────────────────────────────────────
   O cabeçalho mora na zona de pegar da folha (`.bs-header`, 16px de lado e 8px
   embaixo); a margem negativa estica a linha de baixo de borda a borda. O
   corpo rolável é o `.bs-body`, então a lista não rola sozinha aqui. Alvos de
   44 px no toque (X7). */
.inbox-header--sheet {
  margin: 0 -16px -8px;
  padding: 0 12px 10px 18px;
}

.inbox-header--sheet .inbox-title {
  font-size: 17px;
  font-weight: 700;
}

.inbox-header--sheet .inbox-action {
  height: 44px;
  padding: 0 14px;
  border-radius: var(--radius-md);
  font-size: 13px;
  font-weight: 600;
}

.inbox-sheet .inbox-state {
  min-height: 200px;
}

.inbox-list--sheet {
  overflow: visible;
  margin: 0 -10px;
  padding: 6px 0 0;
}

.inbox-list--sheet .inbox-item-main {
  min-height: 52px;
  padding: 12px 8px 12px 12px;
}

.inbox-list--sheet .inbox-item-title {
  font-size: 14px;
}

.inbox-list--sheet .inbox-item-body {
  font-size: 13px;
}

.inbox-list--sheet .inbox-dismiss {
  width: 44px;
  height: 44px;
  margin: 4px 0 0;
  border-radius: var(--radius-md);
}

/* Toque não tem hover: o fundo de "passou por cima" ficava preso no último
   aviso tocado. */
@media (hover: none) {
  .inbox-list--sheet .inbox-item:hover {
    background: transparent;
  }
}

.inbox-pop-enter-active,
.inbox-pop-leave-active {
  transition:
    opacity var(--motion-fast) var(--motion-ease),
    transform var(--motion-fast) var(--motion-ease);
}

.inbox-pop-enter-from,
.inbox-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px) scale(0.98);
}

@keyframes inbox-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
