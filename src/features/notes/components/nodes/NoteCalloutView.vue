<script setup lang="ts">
/**
 * Destaque (callout) em 4 tons: nota, dica, atenção e perigo. O ícone é o
 * botão que troca o tom (menu com teclado). A cor é sinal chapado do token
 * semântico (`--info`, `--success`, `--warn`, `--err`), sem brilho.
 */
import { computed, inject } from 'vue'
import { NodeViewContent, NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import {
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { Check, Info, Lightbulb, OctagonAlert, TriangleAlert } from 'lucide-vue-next'
import { CALLOUT_TONES, normalizeTone, type CalloutTone } from '../../extensions/callout'
import { NOTE_VIEW_CONTEXT } from '../../note-view-context'

const props = defineProps(nodeViewProps)
const ctx = inject(NOTE_VIEW_CONTEXT, null)

const ICONS = { note: Info, tip: Lightbulb, warning: TriangleAlert, danger: OctagonAlert } as const

const tone = computed(() => normalizeTone(props.node.attrs.tone as string))
const toneLabel = computed(() => CALLOUT_TONES.find((t) => t.tone === tone.value)?.label ?? 'Nota')
const editable = computed(() => !ctx?.readOnly.value && props.editor.isEditable)

function setTone(value: unknown) {
  props.updateAttributes({ tone: normalizeTone(String(value)) as CalloutTone })
}
</script>

<template>
  <NodeViewWrapper class="note-callout" data-type="callout" :data-tone="tone" data-testid="note-callout">
    <span class="note-callout__icon" contenteditable="false">
      <DropdownMenuRoot v-if="editable" :modal="false">
        <DropdownMenuTrigger class="note-callout__tone" :aria-label="`Tom do destaque: ${toneLabel}. Trocar`" :title="`${toneLabel}: trocar o tom`">
          <component :is="ICONS[tone]" :size="17" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="dd-menu note-tone-menu" :side-offset="4" align="start">
            <DropdownMenuRadioGroup :model-value="tone" @update:model-value="setTone">
              <DropdownMenuRadioItem
                v-for="t in CALLOUT_TONES"
                :key="t.tone"
                :value="t.tone"
                class="dd-item note-tone-menu__item"
                :data-tone="t.tone"
              >
                <component :is="ICONS[t.tone]" :size="15" class="note-tone-menu__icon" aria-hidden="true" />
                <span>{{ t.label }}</span>
                <DropdownMenuItemIndicator class="note-tone-menu__check">
                  <Check :size="14" aria-hidden="true" />
                </DropdownMenuItemIndicator>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <component :is="ICONS[tone]" v-else :size="17" :aria-label="toneLabel" role="img" />
    </span>
    <NodeViewContent class="note-callout__body" />
  </NodeViewWrapper>
</template>
