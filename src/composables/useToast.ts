import { ref } from 'vue'
import { toast as sonner } from 'vue-sonner'
import { undoToast } from '@/composables/ux/undo-toast'

export type ToastType = 'success' | 'error' | 'warning' | 'info'

interface ToastState {
  show: boolean
  message: string
  type: ToastType
  timeout: number
}

const state = ref<ToastState>({
  show: false,
  message: '',
  type: 'success',
  timeout: 3000,
})

function showToast(message: string, type: ToastType = 'success', timeout = 3000) {
  state.value = { show: true, message, type, timeout }
  const common = { duration: timeout }
  if (type === 'success') sonner.success(message, common)
  else if (type === 'error') sonner.error(message, common)
  else if (type === 'warning') sonner.warning(message, common)
  else sonner.info(message, common)
}

function hideToast() {
  state.value.show = false
  sonner.dismiss()
}

export function useToast() {
  return {
    toast: state,
    showToast,
    hideToast,
    success: (msg: string) => showToast(msg, 'success'),
    error: (msg: string) => showToast(msg, 'error'),
    warning: (msg: string) => showToast(msg, 'warning'),
    info: (msg: string) => showToast(msg, 'info'),
    /** Toast "Desfazer" de 6 s (spec central/09, X3). Ver `composables/ux/undo-toast.ts`. */
    undo: undoToast,
  }
}
