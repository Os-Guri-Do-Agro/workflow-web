<script setup lang="ts">
import { ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { AppWindow, Camera, CircleHelp, Gift, LogOut, Moon, Settings, Sun } from 'lucide-vue-next'
import { useWhatsNew } from '@/features/whats-new/useWhatsNew'
import { getUserToken } from '@/utils/authContent'
import { requestLogout } from '@/composables/useLogout'
import { useUiPreferences } from '@/composables/useUiPreferences'
import { useOnboarding } from '@/composables/useOnboarding'
import { useCompactViewport } from '@/composables/useCompactViewport'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'

/**
 * Avatar de quem está logado e o menu dele: foto, Configurações, e desde a
 * spec central/15 (D3) também Tema, Ajuda e Modo XP, que saíram do topo (eram
 * 3 ícones a mais na barra). O item de Tema diz o tema atual; os atalhos de
 * antes continuam (Ctrl K acha "Primeiros passos" e a troca de tema).
 *
 * - `help`: a moldura monta o guia de primeiros passos (a de quem só tem a ala
 *   não monta).
 * - `xp`: o Modo XP existe nesta moldura. No celular ele nunca aparece (o
 *   chrome do XP não existe abaixo de 900 px).
 * - `news`: "O que há de novo" mora AQUI (com o ponto no avatar), não ao lado
 *   do sino. É o celular: no topo de 375 px um botão a mais cortava o nome da
 *   empresa. A folha continua sendo a do `WhatsNewButton bare` da moldura.
 */
const props = withDefaults(
  defineProps<{
    showName?: boolean
    help?: boolean
    xp?: boolean
    news?: boolean
  }>(),
  { showName: true, help: true, xp: true, news: false },
)
const whatsNew = useWhatsNew()

const router = useRouter()
const menu = ref(false)
const user = getUserToken()
const { theme, toggleTheme, xp: xpOn, toggleXp } = useUiPreferences()
const onboarding = useOnboarding()
const compact = useCompactViewport()

const userName = computed(() => user?.name?.trim() || 'Você')

const firstName = computed(() => user?.name?.split(' ')[0] || '')

const themeLabel = computed(() => (theme.value === 'dark' ? 'Escuro' : 'Claro'))
const showXp = computed(() => props.xp && !compact.value)

// Com envio da ala Marketing subindo, pergunta antes (o `LogoutGuard` do App).
const handleLogout = () => requestLogout(router)
</script>

<template>
  <v-menu v-model="menu" :close-on-content-click="true" location="bottom end">
    <template #activator="{ props: activator }">
      <button
        v-bind="activator"
        class="user-btn"
        :class="{ 'user-btn--icon': !showName }"
        type="button"
        :aria-label="news && whatsNew.unseen.value ? 'Abrir menu do usuário, tem novidade no Nevo' : 'Abrir menu do usuário'"
        aria-haspopup="menu"
      >
        <PersonAvatar :id="user?.sub" :name="userName" :size="32" decorative />
        <span v-if="news && whatsNew.unseen.value" class="user-news-dot" data-testid="whats-new-dot" aria-hidden="true" />
        <span v-if="showName" class="user-name">{{ firstName }}</span>
      </button>
    </template>
    <v-card class="user-menu-card" rounded="lg" min-width="232" elevation="0">
      <v-list density="compact" class="py-1">
        <!-- Leva à seção "Seu perfil" das Configurações (o router rola até a âncora). -->
        <v-list-item density="compact" @click="router.push('/settings#perfil')">
          <template #prepend>
            <Camera :size="15" class="menu-icon" />
          </template>
          <v-list-item-title class="menu-title">Trocar foto</v-list-item-title>
        </v-list-item>
        <v-list-item density="compact" @click="router.push('/settings')">
          <template #prepend>
            <Settings :size="15" class="menu-icon" />
          </template>
          <v-list-item-title class="menu-title">Configurações</v-list-item-title>
        </v-list-item>
        <v-divider class="my-1" />
        <!-- Tema: o item diz o atual; o clique troca. -->
        <v-list-item density="compact" data-action="user-theme" @click="toggleTheme">
          <template #prepend>
            <component :is="theme === 'dark' ? Moon : Sun" :size="15" class="menu-icon" />
          </template>
          <v-list-item-title class="menu-title">Tema</v-list-item-title>
          <template #append>
            <span class="menu-value">{{ themeLabel }}</span>
          </template>
        </v-list-item>
        <v-list-item v-if="news" density="compact" data-action="user-news" data-testid="whats-new" @click="whatsNew.open()">
          <template #prepend>
            <Gift :size="15" class="menu-icon" />
          </template>
          <v-list-item-title class="menu-title">O que há de novo</v-list-item-title>
          <template #append>
            <span v-if="whatsNew.unseen.value" class="menu-new">Novo</span>
          </template>
        </v-list-item>
        <v-list-item v-if="help" density="compact" data-action="user-help" @click="onboarding.open()">
          <template #prepend>
            <CircleHelp :size="15" class="menu-icon" />
          </template>
          <v-list-item-title class="menu-title">Ajuda e primeiros passos</v-list-item-title>
        </v-list-item>
        <v-list-item v-if="showXp" density="compact" data-action="user-xp" @click="toggleXp">
          <template #prepend>
            <AppWindow :size="15" class="menu-icon" />
          </template>
          <v-list-item-title class="menu-title">Modo Windows XP</v-list-item-title>
          <template #append>
            <span class="menu-value" :class="{ 'menu-value--on': xpOn }">{{ xpOn ? 'Ligado' : 'Desligado' }}</span>
          </template>
        </v-list-item>
        <v-divider class="my-1" />
        <v-list-item density="compact" @click="handleLogout">
          <template #prepend>
            <LogOut :size="15" class="menu-icon menu-icon--danger" />
          </template>
          <v-list-item-title class="menu-title menu-title--danger">Sair</v-list-item-title>
        </v-list-item>
      </v-list>
    </v-card>
  </v-menu>
</template>

<style scoped>
.user-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 4px 8px;
  /* Hit-area >= 44 de altura (acessibilidade 50+). */
  min-height: 44px;
  border-radius: 8px;
  transition: background var(--motion-fast) var(--motion-ease);
  font-family: inherit;
}

/* Sem nome ao lado: garante hit-area quadrada >= 44x44. */
.user-btn--icon {
  min-width: 44px;
  justify-content: center;
  padding: 4px;
}

.user-btn:hover {
  background: var(--surface-2);
}

.user-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.user-name {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-2);
}

.user-menu-card {
  background: var(--surface) !important;
  border: 1px solid var(--border) !important;
  box-shadow: var(--shadow-overlay) !important;
}

/* Alvo de 44px em cada item (o `compact` do Vuetify para em 40px). */
.user-menu-card :deep(.v-list-item) {
  min-height: 44px;
}

.menu-icon {
  color: var(--text-3);
  margin-right: 4px;
}

.menu-icon--danger {
  color: var(--err);
}

.menu-title {
  font-size: 12.5px;
  color: var(--text);
}

.menu-title--danger {
  color: var(--err);
}

/* O estado atual do item (tema, modo XP), discreto à direita. */
.menu-value {
  margin-left: 12px;
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
}

.menu-value--on {
  color: var(--accent-ink);
}

.user-btn {
  position: relative;
}
/* Novidade não vista (só no celular, `news`): ponto no canto do avatar. */
.user-news-dot {
  position: absolute;
  top: 6px;
  right: 5px;
  width: 10px;
  height: 10px;
  border-radius: 999px;
  background: var(--accent);
  border: 2px solid var(--surface);
}
.menu-new {
  margin-left: 12px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--accent-fg);
  font-size: 11px;
  font-weight: 700;
}
</style>
