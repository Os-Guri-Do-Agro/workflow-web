<script setup lang="ts">
/**
 * Divulgar (spec central/06, K1 a K3): o kit para o link de agendamento
 * chegar em alguém. Em produção havia 2 páginas e zero reservas: o link
 * existia e ninguém o recebia.
 *
 * Cartões, na ordem de uso: "Seu link" (copiar, abrir, QR em PNG),
 * assinatura de e-mail (HTML pronto para o Gmail e o Outlook), WhatsApp
 * (mensagem pronta) e o link direto de cada tipo. Qualquer ação registra que
 * a pessoa compartilhou (o lembrete do topo some).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Link2,
  Mail,
  MessageCircle,
  QrCode,
  TriangleAlert,
} from 'lucide-vue-next'
import AppSelect from '@/components/ui/AppSelect.vue'
import { useToast } from '@/composables/useToast'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { resolveAvatarSrc } from '@/utils/avatar'
import { exportQr, renderInto } from '@/utils/qr-styled'
import type { BookingPage } from '@/service/booking/booking-service'
import type { ShareChannel } from '@/service/booking/team-meeting-service'
import { useShareKit } from '../../composables/useShareKit'
import { typeColor } from '../../booking-calendly'
import { rovingIndex } from '../../team-meeting'
import { formatDuration } from '../../booking-time'
import {
  SIGNATURE_LABEL,
  WHATSAPP_MAX,
  defaultWhatsappMessage,
  safePhotoUrl,
  signatureHtml,
  signatureText,
  whatsappLink,
} from '../../share-kit'

const props = defineProps<{ page: BookingPage; googleOk: boolean }>()
const { success: showSuccess, error: showError } = useToast()
const { markShared } = useShareKit()
const { me } = useCurrentUser()

const displayUrl = computed(() => props.page.publicUrl.replace(/^https?:\/\//, ''))
const activeTypes = computed(() => props.page.eventTypes.filter((t) => t.active))
const origin = computed(() => {
  try {
    return new URL(props.page.publicUrl).origin
  } catch {
    return window.location.origin
  }
})

// ─── Copiar com retorno visual ──────────────────────────────────────────────
const copiedKey = ref<string | null>(null)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

function flash(key: string) {
  copiedKey.value = key
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => (copiedKey.value = null), 1600)
}

/** Retorno na hora (spec central/09, X1): "Copiado" antes do clipboard responder; falhou, volta. */
async function copyText(text: string, key: string, channel: ShareChannel) {
  flash(key)
  try {
    await navigator.clipboard.writeText(text)
    void markShared(channel)
  } catch {
    if (copiedKey.value === key) copiedKey.value = null
    showError('Não foi possível copiar. Selecione o texto e copie manualmente.')
  }
}

// ─── Seu link + QR ──────────────────────────────────────────────────────────
const qrHost = ref<HTMLElement | null>(null)
const qrFailed = ref(false)

function drawQr() {
  if (!qrHost.value) return
  try {
    qrFailed.value = false
    renderInto(qrHost.value, props.page.publicUrl, null, 148)
  } catch {
    qrFailed.value = true
  }
}

onMounted(drawQr)
watch(() => props.page.publicUrl, drawQr)
onBeforeUnmount(() => {
  clearTimeout(copiedTimer)
})

const downloading = ref(false)
async function downloadQr() {
  downloading.value = true
  try {
    await exportQr(props.page.publicUrl, null, 'png', `agenda-${props.page.slug}.png`)
    void markShared('qr')
  } catch (e) {
    showError((e as Error).message || 'Não foi possível baixar o QR.')
  } finally {
    downloading.value = false
  }
}

// ─── Assinatura de e-mail ───────────────────────────────────────────────────
const sigName = ref(props.page.displayName?.trim() || String(me.value?.name ?? ''))
const sigHeadline = ref(props.page.headline ?? '')
const sigPhoto = ref(true)
watch(
  () => me.value?.name,
  (name) => {
    if (!sigName.value && name) sigName.value = String(name)
  },
)

/** Foto do perfil como URL absoluta https (relativo vira absoluto na origem do Nevo). */
const photoUrl = computed(() => {
  const src = resolveAvatarSrc((me.value?.avatarUrl as string | null | undefined) ?? null)
  if (!src) return null
  return safePhotoUrl(src.startsWith('/') ? `${origin.value}${src}` : src)
})

const signatureInput = computed(() => ({
  name: sigName.value,
  headline: sigHeadline.value,
  url: props.page.publicUrl,
  photoUrl: sigPhoto.value ? photoUrl.value : null,
  label: SIGNATURE_LABEL,
}))
const sigHtml = computed(() => signatureHtml(signatureInput.value))
const sigText = computed(() => signatureText(signatureInput.value))
/**
 * Prévia num iframe sem script: o documento de dentro tem o fundo branco do
 * e-mail (e as cores literais da assinatura), sem depender do tema do Nevo.
 */
const sigPreview = computed(
  () =>
    `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:12px;">${sigHtml.value}</body></html>`,
)

const client = ref<'gmail' | 'outlook'>('gmail')
const CLIENTS = ['gmail', 'outlook'] as const
/** Setas trocam a aba Gmail/Outlook e levam o foco (spec central/09, X8). */
function onClientKey(event: KeyboardEvent) {
  const next = rovingIndex(event.key, CLIENTS.indexOf(client.value), CLIENTS.length)
  if (next === null) return
  event.preventDefault()
  client.value = CLIENTS[next]!
  const group = event.currentTarget as HTMLElement
  void nextTick(() => group.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus())
}

/** Copia como HTML rico (o que o editor de assinatura aceita) e texto junto. */
async function copySignature() {
  if (!sigHtml.value) return
  flash('signature')
  try {
    if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) throw new Error('sem ClipboardItem')
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([sigHtml.value], { type: 'text/html' }),
        'text/plain': new Blob([sigText.value], { type: 'text/plain' }),
      }),
    ])
  } catch {
    // Navegador sem ClipboardItem: copia pela seleção de um elemento com o HTML.
    if (!copyBySelection(sigHtml.value)) {
      if (copiedKey.value === 'signature') copiedKey.value = null
      showError('Não foi possível copiar a assinatura. Tente em outro navegador.')
      return
    }
  }
  showSuccess('Assinatura copiada. Cole no campo de assinatura do seu e-mail.')
  void markShared('signature')
}

function copyBySelection(html: string): boolean {
  const holder = document.createElement('div')
  holder.setAttribute('contenteditable', 'true')
  holder.style.position = 'fixed'
  holder.style.left = '-9999px'
  holder.innerHTML = html
  document.body.appendChild(holder)
  const range = document.createRange()
  range.selectNodeContents(holder)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  selection?.removeAllRanges()
  holder.remove()
  return ok
}

// ─── WhatsApp ───────────────────────────────────────────────────────────────
const waTarget = ref('')
const waTargets = computed(() => [
  { label: 'Página inteira (todos os tipos)', value: '' },
  ...activeTypes.value.map((t) => ({ label: `${t.title}${t.secret ? ' (secreto)' : ''}`, value: t.id })),
])
const waUrl = computed(() => activeTypes.value.find((t) => t.id === waTarget.value)?.publicUrl ?? props.page.publicUrl)
const waMessage = ref('')
watch(
  waTarget,
  () => {
    const type = activeTypes.value.find((t) => t.id === waTarget.value)
    waMessage.value = defaultWhatsappMessage(waUrl.value, type?.title)
  },
  { immediate: true },
)
const waLink = computed(() => whatsappLink(waMessage.value))
const waMissingLink = computed(() => !waMessage.value.includes(waUrl.value))
</script>

<template>
  <div class="shp">
    <p v-if="!page.active || !googleOk" class="bk-alert bk-alert--warn">
      <TriangleAlert :size="15" />
      <span>
        {{
          !page.active
            ? 'Sua página está pausada: quem abrir o link vê que a agenda não está recebendo agendamentos.'
            : 'Seu Google está desconectado: quem abrir o link vê a agenda indisponível até você reconectar.'
        }}
      </span>
    </p>

    <!-- Seu link -->
    <section class="bk-card shp__card shp__link" aria-labelledby="shp-link-title">
      <div class="shp__link-main">
        <h3 id="shp-link-title" class="bk-card__title">
          <Link2 :size="14" />
          Seu link
        </h3>
        <a :href="page.publicUrl" target="_blank" rel="noopener" class="shp__url" :title="page.publicUrl" data-share-url>{{ displayUrl }}</a>
        <p class="bk-card__sub">Mande para clientes e parceiros: eles escolhem um horário livre e a reunião cai direto na sua agenda, com Meet.</p>
        <div class="shp__actions">
          <button type="button" class="bk-btn bk-btn--primary" data-copy-link @click="copyText(page.publicUrl, 'link', 'link')">
            <component :is="copiedKey === 'link' ? Check : Copy" :size="14" />
            {{ copiedKey === 'link' ? 'Copiado' : 'Copiar link' }}
          </button>
          <a :href="page.publicUrl" target="_blank" rel="noopener" class="bk-btn">
            <ExternalLink :size="14" />
            Abrir página
          </a>
        </div>
      </div>
      <div class="shp__qr">
        <div ref="qrHost" class="shp__qr-box" role="img" :aria-label="`QR code do link ${displayUrl}`" data-qr />
        <p v-if="qrFailed" class="bk-hint bk-hint--err">Não foi possível desenhar o QR.</p>
        <button type="button" class="bk-btn bk-btn--sm" :disabled="downloading || qrFailed" data-download-qr @click="downloadQr">
          <Download :size="13" />
          Baixar QR (PNG)
        </button>
      </div>
    </section>

    <!-- Assinatura -->
    <section class="bk-card shp__card" aria-labelledby="shp-sig-title">
      <header class="shp__head">
        <div>
          <h3 id="shp-sig-title" class="bk-card__title">
            <Mail :size="14" />
            Assinatura de e-mail
          </h3>
          <p class="bk-card__sub">Todo e-mail que você manda vira um convite para marcar uma conversa.</p>
        </div>
        <button type="button" class="bk-btn bk-btn--primary" :disabled="!sigHtml" data-copy-signature @click="copySignature">
          <component :is="copiedKey === 'signature' ? Check : Copy" :size="14" />
          {{ copiedKey === 'signature' ? 'Copiada' : 'Copiar assinatura' }}
        </button>
      </header>
      <div class="shp__sig">
        <div class="shp__sig-fields">
          <label class="bk-field">
            <span class="bk-label">Nome</span>
            <input v-model="sigName" class="bk-input" maxlength="80" data-sig-name />
          </label>
          <label class="bk-field">
            <span class="bk-label">Frase <span class="bk-label__opt">(opcional)</span></span>
            <input v-model="sigHeadline" class="bk-input" maxlength="120" placeholder="Ex.: Diretora comercial na Sentia" />
          </label>
          <label class="bk-check shp__photo">
            <input v-model="sigPhoto" type="checkbox" :disabled="!photoUrl" />
            <span>
              Incluir minha foto
              <span class="bk-check__sub">{{ photoUrl ? 'A do seu perfil no Nevo.' : 'Sem foto de perfil publicada: a assinatura sai sem imagem.' }}</span>
            </span>
          </label>
        </div>
        <div class="shp__sig-preview">
          <span class="bk-label">Como fica no e-mail</span>
          <iframe class="shp__frame" :srcdoc="sigPreview" sandbox="" title="Prévia da assinatura" data-sig-preview />
          <div class="bk-seg shp__clients" role="tablist" aria-label="Onde colar" @keydown="onClientKey">
            <button
              type="button"
              role="tab"
              class="bk-seg__btn"
              :class="{ 'is-active': client === 'gmail' }"
              :aria-selected="client === 'gmail'"
              :tabindex="client === 'gmail' ? 0 : -1"
              @click="client = 'gmail'"
            >
              Gmail
            </button>
            <button
              type="button"
              role="tab"
              class="bk-seg__btn"
              :class="{ 'is-active': client === 'outlook' }"
              :aria-selected="client === 'outlook'"
              :tabindex="client === 'outlook' ? 0 : -1"
              @click="client = 'outlook'"
            >
              Outlook
            </button>
          </div>
          <ol v-if="client === 'gmail'" class="shp__steps">
            <li>No Gmail, clique na engrenagem e em <strong>Ver todas as configurações</strong>.</li>
            <li>Na aba <strong>Geral</strong>, desça até <strong>Assinatura</strong> e clique em <strong>Criar nova</strong>.</li>
            <li>Cole (Ctrl+V) no campo da assinatura e clique em <strong>Salvar alterações</strong> no fim da página.</li>
          </ol>
          <ol v-else class="shp__steps">
            <li>No Outlook, abra <strong>Configurações</strong> e vá em <strong>Contas</strong> (ou <strong>Email</strong>) e <strong>Assinaturas</strong>.</li>
            <li>Crie uma assinatura nova e cole (Ctrl+V) no editor.</li>
            <li>Escolha usar em mensagens novas e respostas e clique em <strong>Salvar</strong>.</li>
          </ol>
        </div>
      </div>
    </section>

    <!-- WhatsApp -->
    <section class="bk-card shp__card" aria-labelledby="shp-wa-title">
      <header class="shp__head">
        <div>
          <h3 id="shp-wa-title" class="bk-card__title">
            <MessageCircle :size="14" />
            WhatsApp
          </h3>
          <p class="bk-card__sub">A mensagem já vai com o link. No WhatsApp você escolhe para quem mandar.</p>
        </div>
      </header>
      <div class="shp__wa">
        <div class="bk-field">
          <span class="bk-label">Link</span>
          <AppSelect v-model="waTarget" :items="waTargets" label="Link da mensagem" />
        </div>
        <label class="bk-field shp__wa-msg">
          <span class="bk-label">Mensagem</span>
          <textarea v-model="waMessage" class="bk-input shp__textarea" rows="3" :maxlength="WHATSAPP_MAX" data-wa-message />
        </label>
        <p v-if="waMissingLink" class="bk-hint bk-hint--err">A mensagem está sem o link: quem receber não vai ter onde marcar.</p>
        <div class="shp__actions">
          <a :href="waLink" target="_blank" rel="noopener" class="bk-btn bk-btn--primary" data-wa-open @click="markShared('whatsapp')">
            <MessageCircle :size="14" />
            Abrir no WhatsApp
          </a>
          <button type="button" class="bk-btn" @click="copyText(waMessage, 'wa', 'whatsapp')">
            <component :is="copiedKey === 'wa' ? Check : Copy" :size="14" />
            {{ copiedKey === 'wa' ? 'Copiada' : 'Copiar mensagem' }}
          </button>
        </div>
      </div>
    </section>

    <!-- Link de cada tipo -->
    <section class="bk-card shp__card" aria-labelledby="shp-types-title">
      <header class="shp__head">
        <div>
          <h3 id="shp-types-title" class="bk-card__title">
            <QrCode :size="14" />
            Link direto de cada tipo
          </h3>
          <p class="bk-card__sub">Abre já no tipo de reunião certo, sem a pessoa precisar escolher.</p>
        </div>
      </header>
      <p v-if="!activeTypes.length" class="shp__none">Nenhum tipo de reunião ativo. Ligue um na aba Tipos.</p>
      <ul v-else class="shp__types">
        <li v-for="t in activeTypes" :key="t.id" class="shp__type" data-type-link>
          <span class="shp__type-dot" :style="{ color: typeColor(t) }" aria-hidden="true" />
          <span class="shp__type-text">
            <span class="shp__type-title">
              {{ t.title }}
              <span v-if="t.secret" class="bk-chip">Secreto</span>
            </span>
            <span class="shp__type-url">{{ t.publicUrl.replace(/^https?:\/\//, '') }} · {{ formatDuration(t.durationMin) }}</span>
          </span>
          <button
            type="button"
            class="bk-btn bk-btn--sm"
            :aria-label="`Copiar o link de ${t.title}`"
            @click="copyText(t.publicUrl, `type-${t.id}`, 'type_link')"
          >
            <component :is="copiedKey === `type-${t.id}` ? Check : Copy" :size="13" />
            {{ copiedKey === `type-${t.id}` ? 'Copiado' : 'Copiar' }}
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.shp {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 4px;
}

.shp__card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px;
}

.shp__card h3 {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.shp__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
}

.shp__link {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
}

.shp__link-main {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.shp__url {
  overflow: hidden;
  color: var(--text);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: -0.01em;
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.shp__url:hover {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.shp__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.shp__qr {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

/* O QR desenha com fundo branco próprio (precisa de fundo claro para ler). */
.shp__qr-box {
  width: 148px;
  height: 148px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}

.shp__qr-box :deep(svg),
.shp__qr-box :deep(canvas) {
  display: block;
}

.shp__sig {
  display: grid;
  grid-template-columns: minmax(0, 300px) minmax(0, 1fr);
  gap: 18px;
}

.shp__sig-fields {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.shp__photo {
  align-items: flex-start;
}

.shp__sig-preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.shp__frame {
  width: 100%;
  height: 112px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.shp__clients {
  align-self: flex-start;
}

.shp__steps {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 0;
  padding-left: 18px;
  color: var(--text-2);
  font-size: 12.5px;
  line-height: 1.5;
}

.shp__steps strong {
  color: var(--text);
  font-weight: 600;
}

.shp__wa {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-width: 640px;
}

.shp__textarea {
  min-height: 84px;
  padding: 9px 12px;
  line-height: 1.45;
  resize: vertical;
}

.shp__none {
  margin: 0;
  color: var(--text-3);
  font-size: 12.5px;
}

.shp__types {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.shp__type {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  min-height: 48px;
  padding: 6px 0;
  border-top: 1px solid var(--border);
}

.shp__type:first-child {
  border-top: none;
}

.shp__type-dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: currentColor;
}

.shp__type-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.shp__type-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
}

.shp__type-url {
  overflow: hidden;
  color: var(--text-3);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 900px) {
  .shp__sig {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .shp__card {
    padding: 14px;
  }

  .shp__link {
    flex-direction: column;
    align-items: stretch;
  }

  .shp__url {
    font-size: 15px;
  }

  .shp__actions > * {
    flex: 1;
    min-height: 44px;
  }

  .shp__head > .bk-btn {
    width: 100%;
    min-height: 44px;
  }
}
</style>
