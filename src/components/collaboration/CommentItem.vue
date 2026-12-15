<script setup lang="ts">
/**
 * Um comentário (ou resposta) da conversa. Linha densa, sem balão: foto, nome,
 * hora, texto com markdown leve, arquivos e, numa linha só, reações e ações
 * (Responder, Reagir, "…" com Citar, Copiar link, Editar e Apagar). Nada só
 * no hover: no celular é a mesma linha, com alvo de 44 px.
 */
import { computed, ref } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { AlertCircle, FileText, Link2, MoreHorizontal, Pencil, Quote, Reply, SmilePlus, Trash2 } from 'lucide-vue-next'
import PersonAvatar from '@/components/ui/PersonAvatar.vue'
import CommentBody from './CommentBody'
import CommentComposer, { type ComposerPayload } from './CommentComposer.vue'
import { QUICK_REACTIONS, formatCommentTime, wasEdited, type CommentItem } from './comment-thread'
import { plainText } from './comment-markdown'
import { normalizeCommentBody } from './comment-html'
import type { MentionCandidate } from './comment-mentions'

const props = defineProps<{
  comment: CommentItem
  meId: string | null
  reply?: boolean
  /** Chegou depois da última visita. */
  unread?: boolean
  /** Aberto pelo link do aviso: destaque por alguns segundos. */
  target?: boolean
  people: readonly (MentionCandidate & { email?: string | null })[]
  now: Date
  onSave: (comment: CommentItem, payload: ComposerPayload) => Promise<void>
}>()

const emit = defineEmits<{
  reply: [comment: CommentItem]
  quote: [comment: CommentItem, text: string]
  react: [comment: CommentItem, emoji: string]
  remove: [comment: CommentItem]
  retry: [comment: CommentItem]
  'edit-failed': [comment: CommentItem]
  'copy-link': [comment: CommentItem]
  'open-file': [comment: CommentItem, index: number]
}>()

const bodyRef = ref<HTMLElement | null>(null)
const editing = ref(false)

const authorId = computed(() => props.comment.authorId ?? props.comment.author?.id ?? null)
const authorName = computed(() => props.comment.author?.name || props.comment.author?.email || 'Colaborador')
const mine = computed(() => !!props.meId && authorId.value === props.meId)
const deleted = computed(() => !!props.comment.deletedAt)
const mentionedMe = computed(() => !!props.meId && !mine.value && (props.comment.mentions ?? []).includes(props.meId))
const time = computed(() => formatCommentTime(props.comment.createdAt, props.now))
const names = computed(() => (props.comment.mentionedUsers ?? []).map((u) => u.name || '').filter(Boolean))
const files = computed(() => props.comment.attachments ?? [])
const live = computed(() => !deleted.value && !props.comment.status)

const reactions = computed(() => {
  const groups = new Map<string, { emoji: string; count: number; mine: boolean; who: string[] }>()
  for (const r of props.comment.reactions ?? []) {
    const g = groups.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false, who: [] }
    g.count++
    if (r.userId === props.meId) g.mine = true
    g.who.push(r.userId === props.meId ? 'você' : r.user?.name?.split(' ')[0] || 'alguém')
    groups.set(r.emoji, g)
  }
  const order = (e: string) => {
    const i = (QUICK_REACTIONS as readonly string[]).indexOf(e)
    return i < 0 ? 99 : i
  }
  return [...groups.values()].sort((a, b) => order(a.emoji) - order(b.emoji))
})

function isImage(f: { mimeType: string | null; filename: string }) {
  return (f.mimeType ?? '').startsWith('image/') || /\.(png|jpe?g|gif|webp|avif)$/i.test(f.filename)
}

function sizeLabel(size: number | null) {
  if (!size) return ''
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`
  return `${(size / 1024 / 1024).toFixed(1).replace('.', ',')} MB`
}

/** "Citar": o trecho selecionado dentro deste comentário ou, sem seleção, o texto todo. */
function quote() {
  const sel = typeof window !== 'undefined' ? window.getSelection() : null
  const picked = sel && !sel.isCollapsed && bodyRef.value?.contains(sel.anchorNode) ? sel.toString() : ''
  emit('quote', props.comment, picked.trim() || plainText(props.comment.body))
}

async function save(payload: ComposerPayload) {
  editing.value = false
  await props.onSave(props.comment, payload)
}
</script>

<template>
  <article
    :id="`comment-${comment.id}`"
    class="ci"
    :class="{
      'ci--reply': reply,
      'ci--unread': unread,
      'ci--target': target,
      'ci--mentioned': mentionedMe,
      'ci--sending': comment.status === 'sending',
      'ci--failed': comment.status === 'failed',
      'ci--deleted': deleted,
    }"
    :data-comment-id="comment.id"
    :aria-label="deleted ? 'Comentário apagado' : `Comentário de ${authorName}, ${time.full}`"
  >
    <PersonAvatar
      v-if="!deleted"
      :id="authorId"
      class="ci-avatar"
      :name="authorName"
      :size="reply ? 22 : 28"
      decorative
    />
    <span v-else class="ci-avatar ci-avatar--gone" :style="{ width: `${reply ? 22 : 28}px`, height: `${reply ? 22 : 28}px` }" aria-hidden="true" />

    <div class="ci-main">
      <p v-if="deleted" class="ci-gone">Comentário apagado</p>
      <template v-else>
        <header class="ci-head">
          <div class="ci-meta">
            <strong class="ci-author">{{ authorName }}</strong>
            <time class="ci-time" :datetime="comment.createdAt" :title="time.full">{{ time.short }}</time>
            <span v-if="wasEdited(comment)" class="ci-edited" :title="comment.editedAt ? `Editado em ${formatCommentTime(comment.editedAt, now).full}` : 'Editado'">editado</span>
            <span v-if="unread" class="ci-new">novo</span>
            <span v-if="mentionedMe" class="ci-you">mencionou você</span>
            <span v-if="comment.status === 'sending'" class="ci-sending" role="status">Enviando…</span>
          </div>
          <div v-if="live && !editing" class="ci-tools">
            <DropdownMenuRoot :modal="false">
              <DropdownMenuTrigger class="ci-act" aria-label="Reagir" title="Reagir">
                <SmilePlus :size="15" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="dd-menu ci-react-menu" :side-offset="4" align="end">
                  <DropdownMenuItem
                    v-for="emoji in QUICK_REACTIONS"
                    :key="emoji"
                    class="dd-item ci-react-choice"
                    :aria-label="`Reagir com ${emoji}`"
                    @select="emit('react', comment, emoji)"
                  >
                    {{ emoji }}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>

            <button type="button" class="ci-act" aria-label="Responder" title="Responder" @click="emit('reply', comment)">
              <Reply :size="15" />
            </button>

            <DropdownMenuRoot :modal="false">
              <DropdownMenuTrigger class="ci-act" aria-label="Mais ações" title="Mais ações">
                <MoreHorizontal :size="15" />
              </DropdownMenuTrigger>
              <DropdownMenuPortal>
                <DropdownMenuContent class="dd-menu ci-more-menu" :side-offset="4" align="end">
                  <DropdownMenuItem class="dd-item" @select="emit('reply', comment)">
                    <Reply :size="14" :stroke-width="1.8" />
                    <span>Responder</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem class="dd-item" @select="quote">
                    <Quote :size="14" :stroke-width="1.8" />
                    <span>Citar</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem class="dd-item" @select="emit('copy-link', comment)">
                    <Link2 :size="14" :stroke-width="1.8" />
                    <span>Copiar link</span>
                  </DropdownMenuItem>
                  <template v-if="mine">
                    <DropdownMenuSeparator class="dd-sep" />
                    <DropdownMenuItem class="dd-item" @select="editing = true">
                      <Pencil :size="14" :stroke-width="1.8" />
                      <span>Editar</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem class="dd-item dd-item--danger" @select="emit('remove', comment)">
                      <Trash2 :size="14" :stroke-width="1.8" />
                      <span>Apagar</span>
                    </DropdownMenuItem>
                  </template>
                </DropdownMenuContent>
              </DropdownMenuPortal>
            </DropdownMenuRoot>
          </div>
        </header>

        <CommentComposer
          v-if="editing"
          class="ci-edit"
          mode="edit"
          :people="people"
          :me-id="meId"
          :initial-text="normalizeCommentBody(comment.body)"
          :on-submit="save"
          autofocus
          @cancel="editing = false"
        />
        <template v-else>
          <div v-if="comment.body" ref="bodyRef" class="ci-body">
            <CommentBody :body="comment.body" :names="names" />
          </div>
          <ul v-if="files.length" class="ci-files" aria-label="Arquivos">
            <li v-for="(f, i) in files" :key="f.id">
              <button
                v-if="isImage(f)"
                type="button"
                class="ci-thumb press"
                :aria-label="`Abrir ${f.filename}`"
                @click="emit('open-file', comment, i)"
              >
                <img :src="f.url" :alt="f.filename" loading="lazy" decoding="async" />
              </button>
              <button v-else type="button" class="ci-file press" @click="emit('open-file', comment, i)">
                <FileText :size="14" aria-hidden="true" />
                <span class="ci-file-name">{{ f.filename }}</span>
                <span v-if="f.size" class="ci-file-size">{{ sizeLabel(f.size) }}</span>
              </button>
            </li>
          </ul>
        </template>

        <p v-if="comment.status === 'failed'" class="ci-failed-row" role="alert">
          <AlertCircle :size="13" aria-hidden="true" />
          <span>Não foi enviado.</span>
          <button type="button" class="ci-link" @click="emit('retry', comment)">Tentar de novo</button>
          <button type="button" class="ci-link" @click="emit('edit-failed', comment)">Editar</button>
        </p>

        <div v-if="live && !editing && reactions.length" class="ci-reactions">
          <button
            v-for="r in reactions"
            :key="r.emoji"
            type="button"
            class="ci-reaction"
            :class="{ 'ci-reaction--mine': r.mine }"
            :aria-pressed="r.mine"
            :title="r.who.join(', ')"
            :aria-label="`${r.emoji} ${r.count}: ${r.who.join(', ')}`"
            @click="emit('react', comment, r.emoji)"
          >
            <span aria-hidden="true">{{ r.emoji }}</span>
            <small aria-hidden="true">{{ r.count }}</small>
          </button>
        </div>
      </template>
    </div>
  </article>
</template>

<style scoped>
.ci {
  position: relative;
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr);
  gap: 10px;
  padding: 8px 8px 6px;
  margin: 0 -8px;
  border-radius: var(--radius-sm);
  transition: background-color var(--motion-slow) var(--motion-ease);
}

.ci--reply {
  grid-template-columns: 22px minmax(0, 1fr);
  gap: 8px;
  padding-top: 6px;
  padding-bottom: 4px;
}

.ci-avatar {
  align-self: start;
  margin-top: 1px;
}

.ci-avatar--gone {
  display: block;
  border: 1px dashed var(--border-strong);
  border-radius: 999px;
}

/* Mencionou você: fundo lavado do acento (cor como sinal; o fio à esquerda é da conversa). */
.ci--mentioned {
  background: var(--accent-wash);
}

/* Aberto pelo link do aviso: fundo do acento que se apaga sozinho. */
.ci--target {
  background: var(--accent-soft);
}

.ci--sending {
  opacity: 0.72;
}

.ci-main {
  min-width: 0;
}

.ci-head {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px;
}

.ci-meta {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 8px;
  min-width: 0;
  padding-top: 3px;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.4;
}

/* Ações na linha do nome: sempre à vista (nada só no hover), discretas até o
   ponteiro ou o foco chegar no comentário. */
.ci-tools {
  position: relative;
  /* Acima do alvo ampliado (toque) das reações de baixo. */
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 0;
  margin: -2px -4px 0 0;
  color: var(--text-4);
}

.ci:hover .ci-tools,
.ci:focus-within .ci-tools {
  color: var(--text-3);
}

.ci-author {
  color: var(--text);
  font-size: 13px;
  font-weight: 650;
}

.ci-time {
  font-variant-numeric: tabular-nums;
}

.ci-edited {
  color: var(--text-4);
}

.ci-new {
  color: var(--accent-ink);
  font-weight: 700;
}

.ci-you {
  color: var(--accent-ink);
  font-weight: 600;
}

.ci-sending {
  color: var(--text-3);
}

.ci-gone {
  margin: 4px 0 2px;
  color: var(--text-3);
  font-size: 13px;
  font-style: italic;
}

.ci-body {
  margin-top: 2px;
  color: var(--text);
  font-size: 13.5px;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

.ci-edit {
  margin: 6px 0 4px;
}

.ci-files {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 6px 0 2px;
  padding: 0;
  list-style: none;
}

.ci-thumb {
  display: block;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  overflow: hidden;
  cursor: zoom-in;
}

.ci-thumb img {
  display: block;
  width: auto;
  max-width: min(240px, 100%);
  height: 96px;
  object-fit: cover;
}

.ci-file {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 260px;
  min-height: 30px;
  padding: 4px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}

.ci-file-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ci-file-size {
  flex-shrink: 0;
  color: var(--text-3);
  font-size: 12px;
}

.ci-failed-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 4px 0 0;
  color: var(--err);
  font-size: 12.5px;
}

.ci-link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--accent-ink);
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}

.ci-link:hover {
  text-decoration: underline;
}

.ci-reactions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 4px;
}

.ci-reaction {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 24px;
  padding: 1px 8px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.ci-reaction--mine {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
  background: var(--accent-soft);
  color: var(--accent-ink);
}

.ci-reaction small {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.ci-act {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.ci-act:hover,
.ci-act[data-state='open'] {
  background: var(--surface-2);
  color: var(--text);
}

.ci-act:active,
.ci-reaction:active {
  transform: scale(0.97);
}

.ci-act:focus-visible,
.ci-reaction:focus-visible,
.ci-thumb:focus-visible,
.ci-file:focus-visible,
.ci-link:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

/* Toque: alvo de 44 px sem mudar o desenho. */
@media (pointer: coarse) {
  .ci-act {
    width: 36px;
    height: 28px;
  }
  .ci-act::after {
    content: '';
    position: absolute;
    inset: -8px -4px;
  }
  .ci-reaction::after {
    content: '';
    position: absolute;
    inset: -8px -3px;
  }
  .ci-tools {
    gap: 6px;
    color: var(--text-3);
  }
  .ci-reactions {
    gap: 8px;
    margin-top: 6px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ci {
    transition: none;
  }
}
</style>

<style>
/* Menus portalados (o scoped não viaja): reações numa linha. */
.ci-react-menu {
  display: flex;
  gap: 2px;
  padding: 4px;
}

.ci-react-menu .ci-react-choice {
  justify-content: center;
  width: 34px;
  height: 32px;
  padding: 0;
  font-size: 16px;
}

.ci-more-menu {
  min-width: 170px;
}

@media (pointer: coarse) {
  .ci-react-menu .ci-react-choice {
    width: 44px;
    height: 44px;
  }
}
</style>
