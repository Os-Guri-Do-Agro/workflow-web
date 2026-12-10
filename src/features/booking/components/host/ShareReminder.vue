<script setup lang="ts">
/**
 * Lembrete discreto (spec central/06, K2): página no ar, nunca compartilhada
 * e sem nenhuma reserva. Some sozinho quando a pessoa usa o kit (o servidor
 * grava `sharedAt` e o overview no cache é atualizado na hora).
 */
import { Megaphone } from 'lucide-vue-next'

const emit = defineEmits<{ open: [] }>()
</script>

<template>
  <p class="bk-alert bk-alert--info shr" data-share-reminder>
    <Megaphone :size="15" />
    <span class="shr__text">
      Sua página está no ar, mas ninguém marcou ainda: quem não recebe o link não tem onde marcar.
    </span>
    <button type="button" class="bk-btn bk-btn--sm" @click="emit('open')">Divulgar o link</button>
  </p>
</template>

<style scoped>
.shr {
  align-items: center;
}

.shr__text {
  flex: 1;
}

@media (max-width: 640px) {
  .shr {
    flex-wrap: wrap;
  }

  .shr .bk-btn {
    min-height: 40px;
  }
}
</style>
