<script setup lang="ts">
/**
 * Configuração da página: no ar ou pausada, endereço, nome e frase, mais o card
 * "Aparência" (foto da agenda, logo, cor da marca e mensagem de boas-vindas;
 * spec central/18, D5). Ao lado, a prévia ao vivo do topo da página pública,
 * que muda enquanto se digita e usa o RASCUNHO: o convidado vê como a marca
 * vai ficar sem precisar abrir o link.
 *
 * Foto e logo gravam na hora (enviar, trocar e remover devolvem o overview
 * inteiro, que vira o cache). Cor e mensagem gravam no "Salvar" do card.
 */
import { computed, reactive, ref, watch } from 'vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useDebounceFn } from '@vueuse/core'
import {
  AlertTriangle,
  Check,
  ExternalLink,
  ImageUp,
  Loader2,
  Trash2,
  X,
} from 'lucide-vue-next'
import ConfirmDialog from '@/components/ui/ConfirmDialog.vue'
import { useToast } from '@/composables/useToast'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { getApiErrorMessage } from '@/service/api'
import {
  BRAND_IMAGE_MAX_BYTES,
  BRAND_IMAGE_TYPES,
  bookingService,
  type BookingOverview,
  type BookingPage,
} from '@/service/booking/booking-service'
import BookingAvatar from '../BookingAvatar.vue'
import BookingBrandPreview from './BookingBrandPreview.vue'
import GoogleConnectionCard from './GoogleConnectionCard.vue'
import { bookingKeys, useBookingSettings } from '../../composables/useBookingSettings'
import { BRAND_SWATCHES, brandTokens, normalizeBrandHex } from '../../brand-tokens'

const props = defineProps<{ page: BookingPage; overview: BookingOverview }>()
const emit = defineEmits<{ googleChanged: [] }>()

const { savePage } = useBookingSettings()
const { success: showSuccess, error: showError } = useToast()
const { me } = useCurrentUser()
const queryClient = useQueryClient()

/** Toda escrita da marca devolve o overview inteiro: vira o cache, sem refetch. */
function applyOverview(data: BookingOverview) {
  queryClient.setQueryData(bookingKeys.overview, data)
}

const form = reactive({ slug: '', displayName: '', headline: '', active: true })

function reset() {
  Object.assign(form, {
    slug: props.page.slug,
    displayName: props.page.displayName ?? '',
    headline: props.page.headline ?? '',
    active: props.page.active,
  })
}
reset()
// Só quando os campos DESTE card mudam no servidor: enviar uma foto troca a
// página inteira no cache e não pode apagar o que a pessoa digitou e não salvou.
watch(
  () => [props.page.slug, props.page.displayName, props.page.headline, props.page.active].join('\u0000'),
  reset,
)

const slugChanged = computed(() => form.slug !== props.page.slug)
const dirty = computed(
  () =>
    slugChanged.value ||
    form.displayName !== (props.page.displayName ?? '') ||
    form.headline !== (props.page.headline ?? '') ||
    form.active !== props.page.active,
)

const slugCheck = ref<{ state: 'idle' | 'checking' | 'ok' | 'bad'; reason?: string | null }>({
  state: 'idle',
})
const runCheck = useDebounceFn(async (value: string) => {
  if (value !== form.slug) return
  try {
    const result = await bookingService.checkSlug(value)
    if (value === form.slug) {
      slugCheck.value = result.available ? { state: 'ok' } : { state: 'bad', reason: result.reason }
    }
  } catch {
    slugCheck.value = { state: 'idle' }
  }
}, 350)

watch(
  () => form.slug,
  (value) => {
    if (value === props.page.slug) {
      slugCheck.value = { state: 'idle' }
      return
    }
    slugCheck.value = { state: 'checking' }
    void runCheck(value)
  },
)

function onSlugInput(event: Event) {
  form.slug = (event.target as HTMLInputElement).value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, 40)
}

const canSave = computed(
  () =>
    dirty.value &&
    !savePage.isPending.value &&
    (!slugChanged.value || slugCheck.value.state === 'ok'),
)

const prefix = computed(() => `${props.overview.publicBaseUrl.replace(/^https?:\/\//, '')}/`)

// ─── Nome e foto da prévia ──────────────────────────────────────────────────
const accountName = computed(() => (typeof me.value?.name === 'string' ? me.value.name : '') || 'Você')
const previewName = computed(() => form.displayName.trim() || accountName.value)
/** A foto do perfil: a API manda; sem ela vale a da sessão. */
const profileAvatar = computed(
  () =>
    props.page.profilePhotoUrl ??
    (typeof me.value?.avatarUrl === 'string' ? (me.value.avatarUrl as string) : null),
)

async function save() {
  if (!canSave.value) return
  try {
    await savePage.mutateAsync({
      slug: slugChanged.value ? form.slug : undefined,
      displayName: form.displayName.trim() || null,
      headline: form.headline.trim() || null,
      active: form.active,
    })
    showSuccess('Página atualizada')
  } catch (e) {
    showError(getApiErrorMessage(e, 'Não foi possível salvar.'))
  }
}

// ─── Aparência ──────────────────────────────────────────────────────────────
type PhotoMode = 'profile' | 'custom' | 'none'

/**
 * "Usar outra foto" escolhida e ainda sem arquivo: o servidor segue como estava
 * (perfil ou sem foto) até o envio terminar, mas a tela já mostra o envio.
 */
const pickingCustom = ref(false)
const photoMode = computed<PhotoMode>(() => {
  if (pickingCustom.value) return 'custom'
  if (props.page.showPhoto === false) return 'none'
  return props.page.photoUrl ? 'custom' : 'profile'
})

const busyPhoto = ref(false)
const busyLogo = ref(false)
const confirmPhoto = ref(false)
const confirmLogo = ref(false)
const photoError = ref<string | null>(null)
const logoError = ref<string | null>(null)
const saveError = ref<string | null>(null)
const photoStatus = ref('')
const logoStatus = ref('')
const photoInput = ref<HTMLInputElement | null>(null)
const logoInput = ref<HTMLInputElement | null>(null)

const ACCEPT = BRAND_IMAGE_TYPES.join(',')

function clearMessages() {
  photoError.value = null
  logoError.value = null
  saveError.value = null
  photoStatus.value = ''
  logoStatus.value = ''
}

/** Frase pronta para a tela, ou `null` quando o arquivo pode seguir. */
function validateImage(file: File): string | null {
  const byType = (BRAND_IMAGE_TYPES as readonly string[]).includes(file.type)
  // Alguns sistemas não informam o tipo; aí vale a extensão.
  const byName = !file.type && /\.(jpe?g|png|webp)$/i.test(file.name)
  if (!byType && !byName) return 'Envie uma imagem JPG, PNG ou WebP.'
  if (file.size > BRAND_IMAGE_MAX_BYTES) return 'A imagem passa de 5 MB.'
  return null
}

/** Arrastar e soltar: contador, porque o dragleave dispara em cada filho da área. */
function useDropZone(onFile: (file: File) => void, isBusy: () => boolean) {
  const depth = ref(0)
  const dragging = computed(() => depth.value > 0)
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
  const handlers = {
    dragenter(e: DragEvent) {
      if (!hasFiles(e) || isBusy()) return
      e.preventDefault()
      depth.value++
    },
    dragover(e: DragEvent) {
      if (!hasFiles(e) || isBusy()) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    },
    dragleave(e: DragEvent) {
      if (!hasFiles(e)) return
      depth.value = Math.max(0, depth.value - 1)
    },
    drop(e: DragEvent) {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth.value = 0
      const file = e.dataTransfer?.files?.[0]
      if (file && !isBusy()) onFile(file)
    },
  }
  return { dragging, handlers }
}

// Foto da agenda -------------------------------------------------------------
async function sendPhoto(file: File | null | undefined) {
  if (!file || busyPhoto.value) return
  clearMessages()
  const problem = validateImage(file)
  if (problem) {
    photoError.value = problem
    return
  }
  busyPhoto.value = true
  try {
    let data = await bookingService.uploadPagePhoto(file)
    applyOverview(data)
    // Estava em "não mostrar foto": enviar uma foto é pedir para ela aparecer.
    if (data.page && data.page.showPhoto === false) {
      data = await bookingService.upsertPage({ showPhoto: true })
      applyOverview(data)
    }
    pickingCustom.value = false
    photoStatus.value = 'Foto atualizada'
  } catch (e) {
    photoError.value = getApiErrorMessage(e, 'Não foi possível enviar a foto. Tente de novo.')
  } finally {
    busyPhoto.value = false
  }
}

function onPhotoChange(event: Event) {
  const input = event.target as HTMLInputElement
  void sendPhoto(input.files?.[0])
  // Escolher o MESMO arquivo de novo depois de um erro precisa disparar o change.
  input.value = ''
}

async function setShowPhoto(show: boolean) {
  busyPhoto.value = true
  try {
    applyOverview(await bookingService.upsertPage({ showPhoto: show }))
    photoStatus.value = show ? 'Foto atualizada' : 'Foto escondida da página'
  } catch (e) {
    photoError.value = getApiErrorMessage(e, 'Não foi possível salvar. Tente de novo.')
  } finally {
    busyPhoto.value = false
  }
}

async function choosePhotoMode(mode: PhotoMode, event?: MouseEvent) {
  if (busyPhoto.value || mode === photoMode.value) return
  clearMessages()
  if (mode === 'profile') {
    pickingCustom.value = false
    // Foto própria gravada: voltar apaga o arquivo, então confirma antes.
    if (props.page.photoUrl) confirmPhoto.value = true
    else if (props.page.showPhoto === false) await setShowPhoto(true)
    return
  }
  if (mode === 'none') {
    pickingCustom.value = false
    await setShowPhoto(false)
    return
  }
  // Outra foto: se já existe uma gravada (só estava escondida), volta a aparecer.
  if (props.page.photoUrl) {
    pickingCustom.value = false
    await setShowPhoto(true)
    return
  }
  pickingCustom.value = true
  // `detail` 0 = teclado: não abre o seletor de arquivos sem a pessoa pedir.
  if (event && event.detail > 0) photoInput.value?.click()
}

async function backToProfilePhoto() {
  busyPhoto.value = true
  try {
    let data = await bookingService.removePagePhoto()
    applyOverview(data)
    if (data.page && data.page.showPhoto === false) {
      data = await bookingService.upsertPage({ showPhoto: true })
      applyOverview(data)
    }
    photoStatus.value = 'Foto atualizada'
  } catch (e) {
    photoError.value = getApiErrorMessage(e, 'Não foi possível remover a foto. Tente de novo.')
  } finally {
    busyPhoto.value = false
    confirmPhoto.value = false
  }
}

const photoDrop = useDropZone(
  (file) => void sendPhoto(file),
  () => busyPhoto.value,
)

// Logo -----------------------------------------------------------------------
async function sendLogo(file: File | null | undefined) {
  if (!file || busyLogo.value) return
  clearMessages()
  const problem = validateImage(file)
  if (problem) {
    logoError.value = problem
    return
  }
  busyLogo.value = true
  try {
    applyOverview(await bookingService.uploadPageLogo(file))
    logoStatus.value = 'Logo atualizada'
  } catch (e) {
    logoError.value = getApiErrorMessage(e, 'Não foi possível enviar a logo. Tente de novo.')
  } finally {
    busyLogo.value = false
  }
}

function onLogoChange(event: Event) {
  const input = event.target as HTMLInputElement
  void sendLogo(input.files?.[0])
  input.value = ''
}

async function removeLogo() {
  busyLogo.value = true
  clearMessages()
  try {
    applyOverview(await bookingService.removePageLogo())
    logoStatus.value = 'Logo removida'
  } catch (e) {
    logoError.value = getApiErrorMessage(e, 'Não foi possível remover a logo. Tente de novo.')
  } finally {
    busyLogo.value = false
    confirmLogo.value = false
  }
}

const logoDrop = useDropZone(
  (file) => void sendLogo(file),
  () => busyLogo.value,
)

// Nome, descrição e cor (gravam no "Salvar" do card) ---------------------------
const TITLE_MAX = 80
const WELCOME_MAX = 1000
const brand = reactive({ color: null as string | null, title: '', welcome: '' })
const colorText = ref('')
const savingBrand = ref(false)

function resetBrand() {
  brand.color = normalizeBrandHex(props.page.brandColor)
  brand.title = props.page.pageTitle ?? ''
  brand.welcome = props.page.welcomeMessage ?? ''
  colorText.value = brand.color ?? ''
  saveError.value = null
}
resetBrand()
// Só quando nome, descrição ou cor mudam no servidor (salvar, ou outra aba):
// enviar foto ou logo troca a página no cache e não pode apagar o rascunho.
watch(
  () => [props.page.brandColor ?? '', props.page.pageTitle ?? '', props.page.welcomeMessage ?? ''].join('\u0000'),
  resetBrand,
)

/** Texto digitado que não vira cor (vazio é válido: volta à cor do Nevo). */
const colorInvalid = computed(
  () => colorText.value.trim() !== '' && normalizeBrandHex(colorText.value) === null,
)

function pickColor(hex: string | null) {
  brand.color = hex
  colorText.value = hex ?? ''
}

function onColorInput(event: Event) {
  colorText.value = (event.target as HTMLInputElement).value
  const hex = normalizeBrandHex(colorText.value)
  if (hex) brand.color = hex
  else if (colorText.value.trim() === '') brand.color = null
}

const brandDirty = computed(
  () =>
    brand.color !== normalizeBrandHex(props.page.brandColor) ||
    brand.title.trim() !== (props.page.pageTitle ?? '').trim() ||
    brand.welcome.trim() !== (props.page.welcomeMessage ?? '').trim(),
)
const canSaveBrand = computed(() => brandDirty.value && !colorInvalid.value && !savingBrand.value)

/** Erro da API vai embaixo do campo de que ele fala; o resto, embaixo da descrição. */
const colorApiError = computed(() => (saveError.value && /\bcor\b/i.test(saveError.value) ? saveError.value : null))
const titleApiError = computed(() =>
  saveError.value && !colorApiError.value && /nome da agenda/i.test(saveError.value) ? saveError.value : null,
)
const welcomeApiError = computed(() => (colorApiError.value || titleApiError.value ? null : saveError.value))

async function saveBrand() {
  if (!canSaveBrand.value) return
  clearMessages()
  savingBrand.value = true
  try {
    applyOverview(
      await bookingService.upsertPage({
        brandColor: brand.color,
        pageTitle: brand.title.trim() || null,
        welcomeMessage: brand.welcome.trim() || null,
      }),
    )
    resetBrand()
    showSuccess('Aparência salva')
  } catch (e) {
    saveError.value = getApiErrorMessage(e, 'Não foi possível salvar. Tente de novo.')
  } finally {
    savingBrand.value = false
  }
}
</script>

<template>
  <div class="pset">
    <form class="pset__card pset__page bk-card" @submit.prevent="save">
      <header>
        <h3 class="bk-card__title">Sua página</h3>
        <p class="bk-card__sub">O endereço que você divulga e como seu nome aparece para quem marca.</p>
      </header>

      <label class="pset__live" :class="{ 'is-off': !form.active }">
        <span class="pset__live-text">
          <span class="pset__live-title">{{ form.active ? 'Página no ar' : 'Página pausada' }}</span>
          <span class="bk-hint">
            {{ form.active ? 'Aceitando agendamentos pelo link.' : 'O link responde que a agenda não está recebendo agendamentos.' }}
          </span>
        </span>
        <span class="bk-switch">
          <input v-model="form.active" type="checkbox" aria-label="Página no ar" />
          <span />
        </span>
      </label>

      <label class="bk-field">
        <span class="bk-label">Endereço</span>
        <span class="bk-affix" :aria-invalid="slugCheck.state === 'bad'">
          <span class="bk-affix__prefix">{{ prefix }}</span>
          <input :value="form.slug" type="text" spellcheck="false" autocomplete="off" @input="onSlugInput" />
        </span>
        <span v-if="slugCheck.state === 'checking'" class="bk-hint">
          <Loader2 :size="11" class="bk-spin" /> Conferindo...
        </span>
        <span v-else-if="slugCheck.state === 'bad'" class="bk-hint bk-hint--err">
          <X :size="11" /> {{ slugCheck.reason }}
        </span>
        <span v-else-if="slugCheck.state === 'ok'" class="bk-hint bk-hint--ok">
          <Check :size="11" /> Disponível
        </span>
        <span v-if="slugChanged" class="bk-alert bk-alert--warn pset__warn">
          <AlertTriangle :size="15" />
          <span>
            O link antigo para de funcionar. Os convites já enviados continuam valendo (o link de
            remarcar não depende do endereço), mas quem tiver o endereço antigo salvo vai dar com 404.
          </span>
        </span>
      </label>

      <div class="pset__grid">
        <label class="bk-field">
          <span class="bk-label">Nome exibido</span>
          <input v-model="form.displayName" class="bk-input" maxlength="80" :placeholder="accountName" />
          <span class="bk-hint">Vazio usa o nome da sua conta.</span>
        </label>

        <label class="bk-field">
          <span class="bk-label">Frase abaixo do nome</span>
          <input v-model="form.headline" class="bk-input" maxlength="140" placeholder="Ex.: CEO da Fluviotec" />
          <span class="bk-hint">Cargo e empresa costumam bastar.</span>
        </label>
      </div>

      <div class="pset__actions">
        <button type="button" class="bk-btn bk-btn--ghost" :disabled="!dirty || savePage.isPending.value" @click="reset()">
          Descartar
        </button>
        <button type="submit" class="bk-btn bk-btn--primary" :disabled="!canSave">
          <Loader2 v-if="savePage.isPending.value" :size="14" class="bk-spin" />
          Salvar
        </button>
      </div>
    </form>

    <form class="pset__card pset__brand bk-card" data-testid="brand-card" @submit.prevent="saveBrand">
      <header>
        <h3 class="bk-card__title">Aparência</h3>
        <p class="bk-card__sub">
          Vai usar para a empresa? Envie a logo, escolha a cor da marca e, se quiser, tire a foto.
        </p>
      </header>

      <!-- Foto da agenda -->
      <div class="ap-group" role="group" aria-labelledby="ap-photo-label">
        <span id="ap-photo-label" class="bk-label">Foto da agenda</span>
        <div class="ap-opts" role="radiogroup" aria-labelledby="ap-photo-label">
          <button
            type="button"
            role="radio"
            class="ap-opt"
            :aria-checked="photoMode === 'profile'"
            :disabled="busyPhoto"
            data-testid="brand-photo-profile"
            @click="choosePhotoMode('profile')"
          >
            <span class="ap-dot" aria-hidden="true" />
            <span class="ap-opt__text">
              <span class="ap-opt__title">Usar a foto do perfil</span>
              <span class="bk-hint">
                {{
                  profileAvatar
                    ? 'A mesma foto que você usa no Nevo.'
                    : 'Você não tem foto de perfil. A agenda vai aparecer com as iniciais.'
                }}
              </span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            class="ap-opt"
            :aria-checked="photoMode === 'custom'"
            :disabled="busyPhoto"
            data-testid="brand-photo-custom"
            @click="choosePhotoMode('custom', $event)"
          >
            <span class="ap-dot" aria-hidden="true" />
            <span class="ap-opt__text">
              <span class="ap-opt__title">Usar outra foto</span>
              <span class="bk-hint">Vale só para a agenda.</span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            class="ap-opt"
            :aria-checked="photoMode === 'none'"
            :disabled="busyPhoto"
            data-testid="brand-photo-none"
            @click="choosePhotoMode('none')"
          >
            <span class="ap-dot" aria-hidden="true" />
            <span class="ap-opt__text">
              <span class="ap-opt__title">Não mostrar foto</span>
              <span class="bk-hint">Para a empresa: só a logo aparece. A foto enviada não é apagada.</span>
            </span>
          </button>
        </div>

        <div v-if="photoMode === 'custom'" class="ap-drop" :class="{ 'is-drag': photoDrop.dragging.value }" v-on="photoDrop.handlers">
          <span class="ap-drop__thumb">
            <BookingAvatar :name="previewName" :src="page.photoUrl" :size="56" />
            <Loader2 v-if="busyPhoto" :size="18" class="bk-spin ap-drop__spin" aria-hidden="true" />
          </span>
          <div class="ap-drop__text">
            <button type="button" class="bk-btn bk-btn--sm ap-btn" :disabled="busyPhoto" @click="photoInput?.click()">
              <ImageUp :size="14" aria-hidden="true" />
              {{ page.photoUrl ? 'Trocar foto' : 'Escolher foto' }}
            </button>
            <span class="bk-hint">JPG, PNG ou WebP até 5 MB. Dá para arrastar a imagem para cá.</span>
          </div>
        </div>

        <input
          ref="photoInput"
          class="bk-sr"
          type="file"
          :accept="ACCEPT"
          tabindex="-1"
          aria-label="Enviar foto da agenda"
          data-testid="brand-photo-input"
          @change="onPhotoChange"
        />
        <p v-if="photoError" class="bk-hint bk-hint--err" role="alert" data-testid="brand-error">
          <AlertTriangle :size="12" aria-hidden="true" /> {{ photoError }}
        </p>
        <p class="bk-hint bk-hint--ok" role="status" aria-live="polite">
          <template v-if="photoStatus"><Check :size="12" aria-hidden="true" /> {{ photoStatus }}</template>
        </p>
      </div>

      <!-- Logo -->
      <div class="ap-group">
        <span id="ap-logo-label" class="bk-label">Logo da empresa</span>
        <div class="ap-logo" :class="{ 'is-drag': logoDrop.dragging.value }" v-on="logoDrop.handlers">
          <div class="ap-checker" :class="{ 'is-empty': !page.logoUrl }">
            <img v-if="page.logoUrl" :src="page.logoUrl" alt="Logo da empresa" class="ap-checker__img" />
            <span v-else class="ap-checker__empty">Sem logo</span>
            <Loader2 v-if="busyLogo" :size="18" class="bk-spin ap-checker__spin" aria-hidden="true" />
          </div>
          <div class="ap-drop__text">
            <div class="ap-row">
              <button type="button" class="bk-btn bk-btn--sm ap-btn" :disabled="busyLogo" @click="logoInput?.click()">
                <ImageUp :size="14" aria-hidden="true" />
                {{ page.logoUrl ? 'Trocar logo' : 'Enviar logo' }}
              </button>
              <button
                v-if="page.logoUrl"
                type="button"
                class="bk-btn bk-btn--sm bk-btn--danger-quiet ap-btn"
                :disabled="busyLogo"
                data-testid="brand-logo-remove"
                @click="confirmLogo = true"
              >
                <Trash2 :size="14" aria-hidden="true" />
                Remover
              </button>
            </div>
            <span class="bk-hint">PNG com fundo transparente fica melhor. Até 5 MB.</span>
          </div>
        </div>
        <input
          ref="logoInput"
          class="bk-sr"
          type="file"
          :accept="ACCEPT"
          tabindex="-1"
          aria-label="Enviar logo da empresa"
          data-testid="brand-logo-input"
          @change="onLogoChange"
        />
        <p v-if="logoError" class="bk-hint bk-hint--err" role="alert" data-testid="brand-error">
          <AlertTriangle :size="12" aria-hidden="true" /> {{ logoError }}
        </p>
        <p class="bk-hint bk-hint--ok" role="status" aria-live="polite">
          <template v-if="logoStatus"><Check :size="12" aria-hidden="true" /> {{ logoStatus }}</template>
        </p>
      </div>

      <!-- Cor da marca -->
      <div class="ap-group">
        <span id="ap-color-label" class="bk-label">Cor da marca</span>
        <div class="ap-swatches" role="group" aria-labelledby="ap-color-label">
          <button
            v-for="s in BRAND_SWATCHES"
            :key="s.hex"
            type="button"
            class="ap-sw"
            :aria-label="s.name"
            :aria-pressed="brand.color === s.hex"
            :data-hex="s.hex"
            data-testid="brand-swatch"
            @click="pickColor(s.hex)"
          >
            <span class="ap-sw__dot" :style="{ background: s.hex, color: brandTokens(s.hex, 'light').accentFg }">
              <Check v-if="brand.color === s.hex" :size="14" aria-hidden="true" />
            </span>
          </button>
        </div>
        <div class="ap-row ap-row--color">
          <button
            type="button"
            class="bk-choice ap-btn"
            :class="{ 'is-active': brand.color === null }"
            :aria-pressed="brand.color === null"
            data-testid="brand-color-default"
            @click="pickColor(null)"
          >
            Cor do Nevo
          </button>
          <label class="ap-hex">
            <span class="ap-hex__dot" :style="brand.color ? { background: brand.color } : undefined" aria-hidden="true" />
            <input
              :value="colorText"
              class="bk-input ap-hex__input"
              type="text"
              inputmode="text"
              maxlength="7"
              spellcheck="false"
              autocomplete="off"
              placeholder="#RRGGBB"
              aria-label="Cor em hexadecimal"
              :aria-invalid="colorInvalid || !!colorApiError"
              data-testid="brand-color-input"
              @input="onColorInput"
            />
          </label>
        </div>
        <p v-if="colorInvalid || colorApiError" class="bk-hint bk-hint--err" role="alert" data-testid="brand-error">
          <AlertTriangle :size="12" aria-hidden="true" /> {{ colorApiError || 'Use uma cor no formato #RRGGBB.' }}
        </p>
        <p v-else class="bk-hint">Vira o botão, o dia escolhido e os horários da página pública.</p>
      </div>

      <!-- Nome da agenda -->
      <label class="bk-field">
        <span class="bk-label">Nome da agenda <span class="bk-label__opt">(opcional)</span></span>
        <input
          v-model="brand.title"
          class="bk-input"
          type="text"
          :maxlength="TITLE_MAX"
          placeholder="Ex.: Agenda Comercial da Atelier"
          autocomplete="off"
          data-testid="brand-title"
        />
        <span class="bk-hint">Aparece em destaque embaixo do seu nome e no título da aba.</span>
        <p v-if="titleApiError" class="bk-hint bk-hint--err" role="alert" data-testid="brand-error">
          <AlertTriangle :size="12" aria-hidden="true" /> {{ titleApiError }}
        </p>
      </label>

      <!-- Descrição da agenda -->
      <label class="bk-field">
        <span class="bk-label">Descrição da agenda <span class="bk-label__opt">(opcional)</span></span>
        <textarea
          v-model="brand.welcome"
          class="bk-input"
          rows="4"
          :maxlength="WELCOME_MAX"
          placeholder="Ex.: Conversa com o time comercial. **Trazemos uma proposta pronta** para o seu caso."
          data-testid="brand-welcome"
        />
        <span class="ap-desc-foot">
          <span class="bk-hint">Use **assim** para negrito. Links com https:// viram clicáveis.</span>
          <span class="ap-count" :class="{ 'is-near': brand.welcome.length >= WELCOME_MAX - 50 }">
            {{ brand.welcome.length }}/{{ WELCOME_MAX }}
          </span>
        </span>
        <p v-if="welcomeApiError" class="bk-hint bk-hint--err" role="alert" data-testid="brand-error">
          <AlertTriangle :size="12" aria-hidden="true" /> {{ welcomeApiError }}
        </p>
      </label>

      <div class="pset__actions">
        <button type="button" class="bk-btn bk-btn--ghost" :disabled="!brandDirty || savingBrand" @click="resetBrand()">
          Descartar
        </button>
        <button
          type="submit"
          class="bk-btn bk-btn--primary"
          :disabled="!canSaveBrand"
          aria-label="Salvar aparência"
          data-testid="brand-save"
        >
          <Loader2 v-if="savingBrand" :size="14" class="bk-spin" />
          Salvar
        </button>
      </div>

      <ConfirmDialog
        v-model="confirmPhoto"
        title="Voltar para a foto do perfil?"
        message="A foto que você enviou para a agenda será apagada. Dá para enviar outra depois."
        confirm-label="Apagar e usar a do perfil"
        :loading="busyPhoto"
        danger
        @confirm="backToProfilePhoto"
      />
      <ConfirmDialog
        v-model="confirmLogo"
        title="Remover a logo?"
        message="A logo sai da página de agendamento e o arquivo é apagado. Dá para enviar de novo quando quiser."
        confirm-label="Remover logo"
        :loading="busyLogo"
        danger
        @confirm="removeLogo"
      />
    </form>

    <section class="pset__card pset__preview bk-card">
      <header class="bk-card__head">
        <div>
          <h3 class="bk-card__title">Prévia</h3>
          <p class="bk-card__sub">O topo da sua página, como o convidado vê. Mostra também o que ainda não foi salvo.</p>
        </div>
        <a :href="page.publicUrl" target="_blank" rel="noopener" class="bk-btn bk-btn--sm ap-btn">
          <ExternalLink :size="13" />
          Abrir página
        </a>
      </header>

      <BookingBrandPreview
        :name="previewName"
        :headline="form.headline.trim() || null"
        :page-title="brand.title.trim() || null"
        :welcome="brand.welcome.trim() || null"
        :logo-url="page.logoUrl ?? null"
        :show-avatar="photoMode !== 'none'"
        :avatar-src="photoMode === 'profile' ? profileAvatar : (page.photoUrl ?? null)"
        :brand-color="brand.color"
        :paused="!form.active"
      />
    </section>

    <section class="pset__card pset__google bk-card">
      <header>
        <h3 class="bk-card__title">Google Calendar</h3>
        <p class="bk-card__sub">
          Sua disponibilidade é conferida no calendário principal desta conta, e as reuniões são
          criadas nele com Google Meet.
        </p>
      </header>
      <GoogleConnectionCard :google="overview.google" @changed="emit('googleChanged')" />
    </section>
  </div>
</template>

<style scoped>
.pset {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
  grid-template-areas:
    'page preview'
    'brand preview'
    'google preview';
  gap: 16px;
  align-items: start;
  padding-top: 4px;
}

.pset__page {
  grid-area: page;
}

.pset__brand {
  grid-area: brand;
}

.pset__google {
  grid-area: google;
}

/* A prévia acompanha a rolagem: dá para mexer na cor lá embaixo e ver o efeito. */
.pset__preview {
  grid-area: preview;
  position: sticky;
  top: 12px;
}

.pset__card {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 18px;
}

/* No ar / pausada: o interruptor mais importante da tela, em destaque. */
.pset__live {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--success) 35%, var(--border));
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--success) 6%, transparent);
  cursor: pointer;
}

.pset__live.is-off {
  border-color: color-mix(in srgb, var(--warn) 40%, var(--border));
  background: color-mix(in srgb, var(--warn) 7%, transparent);
}

.pset__live-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pset__live-title {
  color: var(--text);
  font-size: 13.5px;
  font-weight: 650;
}

.pset__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.pset__warn {
  margin-top: 4px;
}

.pset__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}

/* ─── Aparência ───────────────────────────────────────────────────────────── */

.ap-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.ap-group > p {
  margin: 0;
}

.ap-group > p.bk-hint--ok:empty {
  display: none;
}

.ap-opts {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ap-opt {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  width: 100%;
  min-height: 44px;
  padding: 9px 12px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    background var(--motion-fast) var(--motion-ease);
}

.ap-opt:hover:not(:disabled):not([aria-checked='true']) {
  border-color: var(--border-strong);
}

.ap-opt[aria-checked='true'] {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-soft);
}

.ap-opt:focus-visible,
.ap-sw:focus-visible,
.ap-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.ap-opt:disabled {
  opacity: 0.6;
  cursor: progress;
}

.ap-opt__text {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}

.ap-opt__title {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.ap-dot {
  position: relative;
  flex: none;
  width: 16px;
  height: 16px;
  margin-top: 2px;
  border: 1.5px solid var(--border-strong);
  border-radius: 50%;
  background: var(--surface);
}

.ap-opt[aria-checked='true'] .ap-dot {
  border-color: var(--accent);
}

.ap-opt[aria-checked='true'] .ap-dot::after {
  content: '';
  position: absolute;
  inset: 3px;
  border-radius: 50%;
  background: var(--accent);
}

.ap-drop,
.ap-logo {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px;
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
  background: var(--surface-2);
}

.ap-drop.is-drag,
.ap-logo.is-drag {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.ap-drop__thumb {
  position: relative;
  flex: none;
  display: inline-flex;
}

.ap-drop__spin,
.ap-checker__spin {
  position: absolute;
  inset: 0;
  margin: auto;
  color: var(--text);
}

.ap-drop__text {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  min-width: 0;
}

.ap-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.ap-row--color {
  gap: 10px;
}

/* Fundo quadriculado: deixa a transparência da logo à vista. */
.ap-checker {
  position: relative;
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 148px;
  height: 72px;
  padding: 8px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: repeating-conic-gradient(var(--surface-3) 0% 25%, var(--surface) 0% 50%) 50% / 14px 14px;
}

.ap-checker__img {
  max-width: 100%;
  max-height: 48px;
  object-fit: contain;
}

.ap-checker__empty {
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  color: var(--text-3);
  font-size: 12px;
  font-weight: 600;
}

.ap-swatches {
  display: flex;
  flex-wrap: wrap;
  margin: -4px;
}

.ap-sw {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.ap-sw__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 14%, transparent);
  transition: box-shadow var(--motion-fast) var(--motion-ease);
}

.ap-sw[aria-pressed='true'] .ap-sw__dot {
  box-shadow:
    0 0 0 2px var(--surface),
    0 0 0 4px var(--text);
}

.ap-btn {
  min-height: 36px;
}

.ap-hex {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.ap-hex__dot {
  position: absolute;
  left: 11px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--surface-3);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 14%, transparent);
  pointer-events: none;
}

.ap-hex__input {
  width: 136px;
  padding-left: 35px;
  font-variant-numeric: tabular-nums;
}

.ap-count {
  align-self: flex-end;
  color: var(--text-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.ap-count.is-near {
  color: var(--warn);
}

.ap-desc-foot {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.ap-desc-foot .ap-count {
  flex-shrink: 0;
}

@media (pointer: coarse) {
  .ap-btn {
    min-height: 44px;
  }

  .ap-hex__input {
    min-height: 44px;
  }
}

@media (max-width: 980px) {
  .pset {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'page'
      'brand'
      'preview'
      'google';
  }

  .pset__preview {
    position: static;
  }
}

@media (max-width: 560px) {
  .pset__card {
    padding: 16px 14px;
  }

  .pset__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .ap-drop,
  .ap-logo {
    flex-direction: column;
    align-items: flex-start;
  }

  .ap-checker {
    width: 100%;
  }
}
</style>
