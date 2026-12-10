<script setup lang="ts">
/**
 * Incorporar no site (spec central/03, C10): o trecho pronto para colar no
 * site da pessoa, em três formatos (agenda na página, botão que abre por
 * cima, link de texto que abre por cima), e uma prévia que usa o MESMO
 * script que o site vai usar (`/embed/nevo-agenda.js`). O que aparece aqui é
 * o que o visitante do site vai ver.
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Check, Code2, Copy, Eye, MousePointerClick, PanelsTopLeft, TriangleAlert } from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import EmptyState from '@/components/ui/EmptyState.vue'
import { useToast } from '@/composables/useToast'
import type { BookingPage } from '@/service/booking/booking-service'

const props = defineProps<{ page: BookingPage; googleOk: boolean }>()
const { error: showError } = useToast()

type Mode = 'inline' | 'button' | 'text'
const MODES: Array<{ key: Mode; label: string; icon: typeof Code2 }> = [
  { key: 'inline', label: 'Na página', icon: PanelsTopLeft },
  { key: 'button', label: 'Botão', icon: MousePointerClick },
  { key: 'text', label: 'Link de texto', icon: Code2 },
]

const mode = ref<Mode>('inline')
const target = ref<string>('')
const theme = ref<'' | 'light' | 'dark'>('')
const label = ref('Agendar uma conversa')
const copied = ref(false)

const activeTypes = computed(() => props.page.eventTypes.filter((t) => t.active))
const targetItems = computed(() => [
  { label: 'Página inteira (todos os tipos)', value: '' },
  ...activeTypes.value.map((t) => ({ label: `${t.title}${t.secret ? ' (secreto)' : ''}`, value: t.id })),
])
const THEME_ITEMS = [
  { label: 'Tema do visitante', value: '' },
  { label: 'Sempre claro', value: 'light' },
  { label: 'Sempre escuro', value: 'dark' },
]

/** Origem do front (o script e a agenda moram aqui, não na API). */
const origin = computed(() => {
  try {
    return new URL(props.page.publicUrl).origin
  } catch {
    return window.location.origin
  }
})

const url = computed(() => {
  const type = activeTypes.value.find((t) => t.id === target.value)
  return type?.publicUrl ?? props.page.publicUrl
})

const scriptTag = computed(() => `<script src="${origin.value}/embed/nevo-agenda.js" async><\/script>`)
const themeAttr = computed(() => (theme.value ? ` data-theme="${theme.value}"` : ''))
const safeLabel = computed(() =>
  (label.value.trim() || 'Agendar uma conversa').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!),
)

const snippet = computed(() => {
  if (mode.value === 'inline') {
    return `<div class="nevo-agenda" data-url="${url.value}"${themeAttr.value}></div>\n${scriptTag.value}`
  }
  if (mode.value === 'button') {
    return `<button type="button" data-nevo-agenda="${url.value}"${themeAttr.value}>${safeLabel.value}</button>\n${scriptTag.value}`
  }
  return `<a href="${url.value}" data-nevo-agenda="${url.value}"${themeAttr.value}>${safeLabel.value}</a>\n${scriptTag.value}`
})

async function copy() {
  try {
    await navigator.clipboard.writeText(snippet.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 1600)
  } catch {
    showError('Não foi possível copiar. Selecione o código e copie manualmente.')
  }
}

// ─── Prévia com o script de verdade ─────────────────────────────────────────
interface NevoAgendaApi {
  open: (url: string, opts?: { theme?: string }) => boolean
  close: () => void
  init: (root?: Element) => void
}
const scriptState = ref<'loading' | 'ready' | 'error'>('loading')
const previewHost = ref<HTMLElement | null>(null)

function api(): NevoAgendaApi | null {
  return (window as unknown as { NevoAgenda?: NevoAgendaApi }).NevoAgenda ?? null
}

function loadScript(): Promise<void> {
  if (api()) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-nevo-agenda-script]')
    const tag = existing ?? document.createElement('script')
    tag.addEventListener('load', () => resolve(), { once: true })
    tag.addEventListener('error', () => reject(new Error('script')), { once: true })
    if (!existing) {
      tag.src = '/embed/nevo-agenda.js'
      tag.async = true
      tag.dataset.nevoAgendaScript = '1'
      document.head.appendChild(tag)
    }
  })
}

async function renderInline() {
  await nextTick()
  const host = previewHost.value
  if (!host || mode.value !== 'inline' || scriptState.value !== 'ready') return
  host.innerHTML = ''
  const el = document.createElement('div')
  el.className = 'nevo-agenda'
  el.dataset.url = url.value
  el.dataset.height = '640'
  if (theme.value) el.dataset.theme = theme.value
  host.appendChild(el)
  api()?.init(host)
}

function openPopup() {
  if (!api()?.open(url.value, { theme: theme.value || undefined })) {
    showError('Não foi possível abrir a prévia.')
  }
}

onMounted(async () => {
  try {
    await loadScript()
    scriptState.value = 'ready'
    await renderInline()
  } catch {
    scriptState.value = 'error'
  }
})

watch([mode, url, theme], () => void renderInline())
onBeforeUnmount(() => api()?.close())
</script>

<template>
  <div class="emb">
    <div v-if="!activeTypes.length" class="bk-card emb__empty">
      <EmptyState
        :icon="Code2"
        title="Nenhum tipo de reunião ativo"
        description="Ligue um tipo de reunião para ter o que incorporar no seu site."
      />
    </div>

    <template v-else>
      <section class="bk-card emb__config" aria-label="Configurar o trecho">
        <div class="emb__modes" role="radiogroup" aria-label="Formato">
          <button
            v-for="m in MODES"
            :key="m.key"
            type="button"
            role="radio"
            class="emb__mode"
            :class="{ 'is-active': mode === m.key }"
            :aria-checked="mode === m.key"
            @click="mode = m.key"
          >
            <component :is="m.icon" :size="16" />
            <span>
              <strong>{{ m.label }}</strong>
              <small>{{
                m.key === 'inline'
                  ? 'A agenda dentro do site, crescendo com o conteúdo'
                  : m.key === 'button'
                    ? 'Um botão que abre a agenda por cima da página'
                    : 'Um link no texto que abre a agenda por cima'
              }}</small>
            </span>
          </button>
        </div>

        <div class="emb__fields">
          <div class="bk-field">
            <span class="bk-label">O que abrir</span>
            <AppSelect v-model="target" :items="targetItems" label="O que abrir" />
          </div>
          <div class="bk-field">
            <span class="bk-label">Tema</span>
            <AppSelect v-model="theme" :items="THEME_ITEMS" label="Tema" />
          </div>
          <label v-if="mode !== 'inline'" class="bk-field">
            <span class="bk-label">Texto do {{ mode === 'button' ? 'botão' : 'link' }}</span>
            <input v-model="label" class="bk-input" maxlength="60" />
          </label>
        </div>
      </section>

      <section class="bk-card emb__code" aria-labelledby="emb-code-title">
        <header class="emb__code-head">
          <div>
            <h3 id="emb-code-title" class="bk-card__title">Cole no seu site</h3>
            <p class="bk-card__sub">Funciona em qualquer site que aceite HTML (WordPress, Wix, Webflow, página própria).</p>
          </div>
          <button type="button" class="bk-btn bk-btn--primary" @click="copy">
            <component :is="copied ? Check : Copy" :size="14" />
            {{ copied ? 'Copiado' : 'Copiar código' }}
          </button>
        </header>
        <pre class="bk-code" data-snippet>{{ snippet }}</pre>
        <p v-if="!googleOk" class="bk-alert bk-alert--warn">
          <TriangleAlert :size="15" />
          <span>Seu Google está desconectado: a agenda incorporada mostra "indisponível" até você reconectar.</span>
        </p>
      </section>

      <section class="bk-card emb__preview" aria-labelledby="emb-preview-title">
        <header class="emb__code-head">
          <div>
            <h3 id="emb-preview-title" class="bk-card__title">
              <Eye :size="14" />
              Prévia
            </h3>
            <p class="bk-card__sub">Com o mesmo script que vai no seu site.</p>
          </div>
        </header>
        <p v-if="scriptState === 'error'" class="bk-alert bk-alert--err">
          <TriangleAlert :size="15" />
          <span>Não foi possível carregar o script da prévia. Recarregue a página.</span>
        </p>
        <div v-else-if="mode === 'inline'" ref="previewHost" class="emb__stage" data-embed-preview>
          <span v-if="scriptState === 'loading'" class="bk-skel emb__skel" />
        </div>
        <div v-else class="emb__stage emb__stage--popup">
          <p class="emb__fake-text">
            Texto do seu site.
            <a v-if="mode === 'text'" href="#" class="emb__fake-link" data-preview-open @click.prevent="openPopup">{{ label || 'Agendar uma conversa' }}</a>
          </p>
          <button v-if="mode === 'button'" type="button" class="bk-btn bk-btn--primary" data-preview-open @click="openPopup">
            {{ label || 'Agendar uma conversa' }}
          </button>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.emb {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 4px;
}

.emb__empty {
  border-style: dashed;
}

.emb__config,
.emb__code,
.emb__preview {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px;
}

.emb__modes {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.emb__mode {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text-2);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.emb__mode:hover:not(.is-active) {
  border-color: var(--border-strong);
}

.emb__mode.is-active {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.emb__mode:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.emb__mode > svg {
  flex-shrink: 0;
  margin-top: 1px;
}

.emb__mode span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.emb__mode strong {
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
}

.emb__mode small {
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.4;
}

.emb__fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
}

.emb__code-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
}

.emb__code-head h3 {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.emb__stage {
  min-height: 160px;
  padding: 16px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
  background: var(--bg);
}

.emb__stage--popup {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
}

.emb__skel {
  display: block;
  height: 320px;
}

.emb__fake-text {
  margin: 0;
  color: var(--text-2);
  font-size: 13.5px;
}

.emb__fake-link {
  color: var(--accent-ink);
  font-weight: 650;
}

@media (max-width: 900px) {
  .emb__modes,
  .emb__fields {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .emb__config,
  .emb__code,
  .emb__preview {
    padding: 14px;
  }

  .emb__stage {
    padding: 8px;
  }
}
</style>
