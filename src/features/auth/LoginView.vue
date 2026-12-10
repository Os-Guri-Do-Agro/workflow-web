<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  Loader2,
  CheckCircle2,
  LineChart,
  Users2,
  ArrowRight,
} from 'lucide-vue-next'
import authService from '@/service/auth/auth-service'
import { getApiErrorMessage } from '@/service/api'
import { useToast } from '@/composables/useToast'
import ForgotPasswordDialog from './ForgotPasswordDialog.vue'
import { reconcileActiveCompanyAfterLogin } from './active-company'

const router = useRouter()
const route = useRoute()
const firstQuery = (raw: unknown): string => {
  const v = Array.isArray(raw) ? raw[0] : raw
  return typeof v === 'string' ? v : ''
}
// `?email=` vem da tela de criar senha: a pessoa só digita a senha nova.
const email = ref(firstQuery(route.query.email))
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const forgotOpen = ref(false)
const passwordJustSet = firstQuery(route.query.senha) === 'criada'
const { error: showError } = useToast()

/**
 * Destino pós-login vindo de deep link (?redirect=/tasks/5). Só aceita caminho
 * interno ("/x", nunca "//host" ou URL absoluta) para evitar open redirect.
 */
const safeRedirect = (): string => {
  const raw = route.query.redirect
  const target = Array.isArray(raw) ? raw[0] : raw
  if (typeof target === 'string' && target.startsWith('/') && !target.startsWith('//')) {
    return target
  }
  return '/'
}

const login = async () => {
  if (!email.value || !password.value) {
    showError('Preencha e-mail e senha')
    return
  }
  loading.value = true
  try {
    const response = await authService.postLogin({
      email: email.value,
      password: password.value,
    })

    if (response.accessToken) {
      localStorage.setItem('token', response.accessToken)
      // A empresa ativa que sobrou de outra conta neste navegador não vai no
      // `x-company-id` da primeira tela (spec central/01 v1.1, M19).
      reconcileActiveCompanyAfterLogin(response.accessToken)
    }
    router.push(safeRedirect())
  } catch (error: unknown) {
    showError(getApiErrorMessage(error, 'Erro ao fazer login. Verifique suas credenciais.'))
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  const token = localStorage.getItem('token')
  if (token) {
    router.push(safeRedirect())
    return
  }
  // Aviso de sessão expirada sobrevive ao hard-redirect do interceptor de 401.
  if (sessionStorage.getItem('loginReason') === 'expired') {
    sessionStorage.removeItem('loginReason')
    showError('Sua sessão expirou. Faça login novamente.')
  }
})

const features = [
  { icon: CheckCircle2, label: 'Organização simples' },
  { icon: LineChart, label: 'Acompanhamento em tempo real' },
  { icon: Users2, label: 'Colaboração eficiente' },
]
</script>

<template>
  <div class="login-root">
    <!-- Form side -->
    <section class="form-side">
      <div class="form-inner">
        <header class="form-head">
          <div class="logo-wrap">
            <img src="/brand/marca.svg" alt="Nevo" class="logo-img" draggable="false" />
          </div>
          <h1 class="form-title">Bem-vindo de volta</h1>
          <p class="form-sub">Entre com suas credenciais para acessar sua conta.</p>
        </header>

        <p v-if="passwordJustSet" class="form-notice" role="status">
          Senha criada. Agora entre com ela.
        </p>

        <form @submit.prevent="login" class="form-body" novalidate>
          <div class="field">
            <label class="field-label" for="login-email">E-mail</label>
            <div class="input-wrap">
              <Mail :size="15" class="input-icon" />
              <input
                id="login-email"
                v-model="email"
                type="email"
                autocomplete="email"
                placeholder="seu@email.com"
                class="input"
                required
              />
            </div>
          </div>

          <div class="field">
            <div class="field-head">
              <label class="field-label" for="login-password">Senha</label>
              <button type="button" class="link-btn" @click="forgotOpen = true">
                Esqueci minha senha
              </button>
            </div>
            <div class="input-wrap">
              <Lock :size="15" class="input-icon" />
              <input
                id="login-password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="••••••••"
                class="input input-has-action"
                required
              />
              <button
                type="button"
                class="input-action"
                :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                @click="showPassword = !showPassword"
              >
                <component :is="showPassword ? EyeOff : Eye" :size="15" />
              </button>
            </div>
          </div>

          <button type="submit" class="btn-primary press" :disabled="loading">
            <Loader2 v-if="loading" :size="15" class="spin" />
            <template v-else>
              <span>Entrar</span>
              <ArrowRight :size="15" />
            </template>
          </button>
        </form>

        <footer class="form-foot">
          <span class="foot-meta">Nevo</span>
        </footer>
      </div>
    </section>

    <ForgotPasswordDialog v-model="forgotOpen" :initial-email="email" />

    <!-- Hero side -->
    <aside class="hero-side" aria-hidden="true">
      <div class="hero-bg" />
      <div class="hero-grid" />
      <div class="hero-inner">
        <header class="hero-copy">
          <span class="hero-eyebrow">Nevo</span>
          <h2 class="hero-title">Seu trabalho, organizado de verdade.</h2>
          <p class="hero-sub">
            Tarefas, board, roadmap e time no mesmo lugar, com a clareza que o dia a dia pede.
          </p>
        </header>

        <div class="hero-stage">
          <div class="laptop">
            <div class="laptop-lid">
              <span class="laptop-cam" />
              <img src="/print-dashboard.png" alt="" class="laptop-shot" draggable="false" />
            </div>
            <div class="laptop-base" />
          </div>
          <img src="/brand/mascote.png" alt="" class="hero-mascot" draggable="false" />
        </div>

        <ul class="hero-features">
          <li v-for="f in features" :key="f.label" class="hero-feature">
            <span class="hero-feature-icon">
              <component :is="f.icon" :size="14" />
            </span>
            <span>{{ f.label }}</span>
          </li>
        </ul>
      </div>
    </aside>
  </div>
</template>

<style scoped>
.login-root {
  display: grid;
  grid-template-columns: 1fr;
  min-height: 100vh;
  background: var(--bg);
  color: var(--text);
}

@media (min-width: 900px) {
  .login-root {
    grid-template-columns: minmax(440px, 1fr) 1.15fr;
  }
}

/* ---- FORM SIDE ---- */
.form-side {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 32px 24px;
  position: relative;
}

.form-inner {
  width: 100%;
  max-width: 380px;
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.form-head {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* O selo ja carrega o proprio fundo creme, entao nao vai tile dentro de tile. */
.logo-wrap {
  width: 42px;
  height: 42px;
  display: inline-flex;
  margin-bottom: 6px;
}

.logo-img {
  width: 100%;
  height: 100%;
  object-fit: contain;
  border-radius: 11px;
  box-shadow: 0 0 0 1px color-mix(in srgb, var(--border) 70%, transparent);
}

.form-title {
  font-size: 28px;
  line-height: 1.1;
  letter-spacing: -0.025em;
  font-weight: 700;
  color: var(--text);
  margin: 0;
}

.form-sub {
  font-size: 13.5px;
  color: var(--text-3);
  margin: 0;
}

.form-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-3);
}

.field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

/* Link de texto com alvo de toque de 44px sem empurrar a linha do rótulo. */
.link-btn {
  position: relative;
  padding: 0;
  background: none;
  border: none;
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-ink);
  cursor: pointer;
}

.link-btn::after {
  content: '';
  position: absolute;
  inset: -14px -8px;
}

.link-btn:hover {
  text-decoration: underline;
}

.link-btn:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 4px;
}

.form-notice {
  margin: -12px 0 0;
  padding: 10px 12px;
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  background: color-mix(in srgb, var(--success) 12%, var(--surface));
  border: 1px solid color-mix(in srgb, var(--success) 40%, var(--border));
  border-radius: var(--radius-sm);
}

.input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.input-icon {
  position: absolute;
  left: 12px;
  color: var(--text-3);
  pointer-events: none;
  transition: color var(--motion-fast) var(--motion-ease);
}

.input {
  width: 100%;
  padding: 10px 12px 10px 36px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  color: var(--text);
  font-size: 14px;
  font-family: inherit;
  transition:
    border-color var(--motion-fast) var(--motion-ease),
    box-shadow var(--motion-fast) var(--motion-ease),
    background var(--motion-fast) var(--motion-ease);
  outline: none;
}

.input:hover {
  border-color: var(--border-strong);
}

.input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 22%, transparent);
}

.input:focus + .input-icon,
.input-wrap:focus-within .input-icon {
  color: var(--text);
}

.input::placeholder {
  color: var(--text-4);
}

.input-has-action {
  padding-right: 38px;
}

.input-action {
  position: absolute;
  right: 6px;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  border: none;
  border-radius: 6px;
  color: var(--text-3);
  cursor: pointer;
  transition: color var(--motion-fast), background var(--motion-fast);
}

.input-action:hover {
  color: var(--text);
  background: var(--surface-2);
}

.btn-primary {
  margin-top: 4px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: var(--accent);
  color: var(--accent-fg);
  border: 1px solid color-mix(in srgb, var(--accent) 80%, black);
  border-radius: var(--radius-sm);
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition:
    filter var(--motion-fast) var(--motion-ease),
    transform var(--motion-fast) var(--motion-ease);
}

.btn-primary:hover:not(:disabled) {
  filter: brightness(1.06);
}

.btn-primary:disabled {
  opacity: 0.65;
  cursor: progress;
}

.btn-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 36px;
  background: transparent;
  border: none;
  color: var(--text-3);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: color var(--motion-fast) var(--motion-ease);
}

.btn-ghost:hover {
  color: var(--text);
}

.form-foot {
  display: flex;
  justify-content: center;
  margin-top: 8px;
}

.foot-meta {
  font-size: 11px;
  color: var(--text-4);
  letter-spacing: 0.04em;
}

.spin {
  animation: spin 0.85s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

/* ---- HERO SIDE ---- */
.hero-side {
  display: none;
  position: relative;
  overflow: hidden;
  background: radial-gradient(
      120% 80% at 70% 20%,
      color-mix(in srgb, var(--accent) 18%, transparent) 0%,
      transparent 60%
    ),
    linear-gradient(180deg, var(--surface-2) 0%, var(--bg) 100%);
  border-left: 1px solid var(--border);
}

@media (min-width: 900px) {
  .hero-side {
    display: flex;
    align-items: center;
    justify-content: center;
  }
}

.hero-bg {
  position: absolute;
  inset: -20%;
  background:
    radial-gradient(
      36rem 22rem at 20% 110%,
      color-mix(in srgb, var(--accent) 32%, transparent),
      transparent 70%
    ),
    radial-gradient(
      28rem 20rem at 80% -10%,
      color-mix(in srgb, var(--accent) 24%, transparent),
      transparent 70%
    );
  filter: blur(40px);
  opacity: 0.9;
  pointer-events: none;
}

.hero-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(to right, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px),
    linear-gradient(to bottom, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px);
  background-size: 40px 40px;
  mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%);
  -webkit-mask-image: radial-gradient(ellipse at center, #000 30%, transparent 75%);
  opacity: 0.4;
  pointer-events: none;
}

.hero-inner {
  position: relative;
  z-index: 2;
  padding: 48px;
  max-width: 660px;
  width: 100%;
  text-align: center;
}

.hero-copy {
  margin-bottom: 36px;
}

.hero-eyebrow {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  color: var(--text-3);
  background: color-mix(in srgb, var(--surface) 70%, transparent);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 5px 12px;
  margin-bottom: 16px;
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}

.hero-title {
  font-size: 32px;
  line-height: 1.1;
  letter-spacing: -0.03em;
  font-weight: 700;
  color: var(--text);
  margin: 0 0 12px;
}

.hero-sub {
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--text-2);
  margin: 0 auto;
  max-width: 440px;
}

/* ---- Notebook mockup ---- */
.hero-stage {
  position: relative;
  margin: 0 auto 34px;
  width: min(540px, 100%);
}

.laptop {
  animation: laptop-float 8s ease-in-out infinite;
  will-change: transform;
}

/* Hardware do notebook: near-black fixo de propósito (não acompanha o tema). */
.laptop-lid {
  position: relative;
  background: color-mix(in srgb, white 7%, black);
  border: 1px solid color-mix(in srgb, white 16%, transparent);
  border-bottom: none;
  border-radius: 16px 16px 4px 4px;
  padding: 14px 12px 12px;
  box-shadow:
    0 40px 70px -24px rgba(0, 0, 0, 0.5),
    0 12px 28px rgba(0, 0, 0, 0.25);
}

.laptop-lid::after {
  content: '';
  position: absolute;
  inset: 14px 12px 12px;
  border-radius: 7px;
  background: linear-gradient(115deg, rgba(255, 255, 255, 0.09) 0%, transparent 32%);
  pointer-events: none;
}

.laptop-cam {
  position: absolute;
  top: 5px;
  left: 50%;
  transform: translateX(-50%);
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.22);
}

.laptop-shot {
  display: block;
  width: 100%;
  border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.laptop-base {
  position: relative;
  width: 116%;
  margin-left: -8%;
  height: 14px;
  background: linear-gradient(
    180deg,
    color-mix(in srgb, white 26%, black),
    color-mix(in srgb, white 10%, black) 60%,
    color-mix(in srgb, white 4%, black)
  );
  border-radius: 3px 3px 16px 16px;
  box-shadow: 0 18px 32px -12px rgba(0, 0, 0, 0.45);
}

.laptop-base::after {
  content: '';
  position: absolute;
  top: 0;
  left: 50%;
  transform: translateX(-50%);
  width: 84px;
  height: 6px;
  border-radius: 0 0 9px 9px;
  background: color-mix(in srgb, white 4%, black);
}

.hero-mascot {
  position: absolute;
  right: -34px;
  bottom: -30px;
  width: 148px;
  z-index: 3;
  filter: drop-shadow(0 18px 22px rgba(0, 0, 0, 0.35));
  animation: mascot-float 6s ease-in-out 0.9s infinite;
  will-change: transform;
}

@keyframes laptop-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-9px);
  }
}

@keyframes mascot-float {
  0%,
  100% {
    transform: translateY(0) rotate(0deg);
  }
  50% {
    transform: translateY(-12px) rotate(-2.5deg);
  }
}

.hero-features {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  list-style: none;
  padding: 0;
  margin: 0;
}

.hero-feature {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  background: color-mix(in srgb, var(--surface) 70%, transparent);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-2);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  transition: border-color var(--motion-fast), color var(--motion-fast);
}

.hero-feature:hover {
  border-color: var(--border-strong);
  color: var(--text);
}

.hero-feature-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--accent) 18%, transparent);
  color: var(--accent);
  flex-shrink: 0;
}

@media (prefers-reduced-motion: reduce) {
  .spin {
    animation-duration: 1.8s;
  }
  .laptop,
  .hero-mascot {
    animation: none;
  }
  .input,
  .btn-primary,
  .btn-ghost,
  .input-action,
  .hero-feature {
    transition-duration: 1ms;
  }
}
</style>
