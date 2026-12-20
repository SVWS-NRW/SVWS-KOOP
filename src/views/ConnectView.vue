<template>
  <div class="connect-wrapper">
    <ThemeToggle class="connect-theme" />
    <div class="connect-card">
      <h1>SVWS KOOP</h1>
      <p class="version">v{{ version }}</p>
      <p class="subtitle">Verbindung zur KOOP-DB</p>

      <form @submit.prevent="handleConnect">
        <div class="field">
          <label for="url">Server-URL</label>
          <InputText
            id="url"
            v-model="form.baseUrl"
            placeholder="https://svws-server.example.de"
            :disabled="loading"
          />
        </div>
        <div class="field">
          <label for="schema">Schema der KOOP-DB</label>
          <div v-if="schemaOptions.length > 0" class="select-wrap">
            <select
              id="schema"
              class="p-inputtext schema-select"
              :value="showManualInput ? MANUAL : form.schema"
              :disabled="loading"
              @change="onSchemaSelect(($event.target as HTMLSelectElement).value)"
            >
              <option value="" disabled>Datenbank wählen …</option>
              <option v-for="name in schemaOptions" :key="name" :value="name">{{ name }}</option>
              <option :value="MANUAL">Andere (manuell eingeben) …</option>
            </select>
            <i class="pi pi-chevron-down select-arrow" aria-hidden="true" />
          </div>
          <InputText
            v-if="showManualInput"
            id="schema-manual"
            v-model="form.schema"
            placeholder="koop"
            aria-label="Schema der KOOP-DB (manuell)"
            :disabled="loading"
          />
        </div>
        <div class="field">
          <label for="user">Benutzername</label>
          <InputText
            id="user"
            v-model="form.username"
            :disabled="loading"
          />
        </div>
        <div class="field">
          <label for="pass">Passwort</label>
          <Password
            id="pass"
            v-model="form.password"
            :feedback="false"
            toggleMask
            :disabled="loading"
          />
        </div>

        <Message v-if="fehler" severity="error">{{ fehler }}</Message>

        <Button
          type="submit"
          label="Verbinden"
          :loading="loading"
          class="w-full"
        />
        <Button
          type="button"
          label="Neue KOOP-DB einrichten"
          icon="pi pi-plus"
          severity="secondary"
          text
          :disabled="loading"
          class="w-full einrichten"
          @click="router.push({ name: 'einrichten' })"
        />
      </form>
    </div>
    <LegalFooter />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { version } from '../../package.json'
import { useRouter } from 'vue-router'
import InputText from 'primevue/inputtext'
import Password from 'primevue/password'
import Button from 'primevue/button'
import Message from 'primevue/message'
import { useAuthStore } from '@/stores/auth'
import { toAppError } from '@/services/errorService'
import LegalFooter from '@/components/LegalFooter.vue'
import ThemeToggle from '@/components/ThemeToggle.vue'
import { fetchSchemaList } from '@/utils/schemaList'

const router = useRouter()
const auth = useAuthStore()

// Zuletzt erfolgreich verwendete Verbindung (nur URL und Schema, nie Zugangsdaten)
const STORAGE_KEY = 'svws-koop.letzte-verbindung'

function ladeLetzteVerbindung(): { baseUrl: string, schema: string } {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (raw && typeof raw === 'object') {
      const { baseUrl, schema } = raw as { baseUrl?: unknown, schema?: unknown }
      return {
        baseUrl: typeof baseUrl === 'string' ? baseUrl : '',
        schema: typeof schema === 'string' ? schema : '',
      }
    }
  } catch { /* Lesefehler ignorieren */ }
  return { baseUrl: '', schema: '' }
}

function speichereLetzteVerbindung(baseUrl: string, schema: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ baseUrl, schema }))
  } catch { /* Schreibfehler ignorieren */ }
}

// Vorrang: .env (nur Entwicklung), dann gespeicherter Wert
const letzte = ladeLetzteVerbindung()
const form = ref({
  baseUrl: (import.meta.env.DEV ? import.meta.env.VITE_SVWS_URL : '') || letzte.baseUrl,
  schema: (import.meta.env.DEV ? import.meta.env.VITE_SVWS_SCHEMA : '') || letzte.schema,
  username: import.meta.env.DEV ? (import.meta.env.VITE_SVWS_USERNAME ?? '') : '',
  password: import.meta.env.DEV ? (import.meta.env.VITE_SVWS_PASSWORD ?? '') : '',
})

// Verfügbare Schemata des Servers; ohne Liste bleibt nur das Textfeld
const MANUAL = '__manual__'
// Electron und der Dev-Proxy akzeptieren selbstsignierte Zertifikate generell, die Maske hat dafür keine Option
const TRUST_SELF_SIGNED = true
const schemaOptions = ref<string[]>([])
const manualMode = ref(false)
const showManualInput = computed(() => schemaOptions.value.length === 0 || manualMode.value)
let schemaTimer: ReturnType<typeof setTimeout> | null = null
let schemaAbort: AbortController | null = null

function onSchemaSelect(value: string) {
  if (value === MANUAL) {
    manualMode.value = true
    form.value.schema = ''
  } else {
    manualMode.value = false
    form.value.schema = value
  }
}

function scheduleSchemaLoad() {
  if (schemaTimer) clearTimeout(schemaTimer)
  schemaAbort?.abort()
  schemaOptions.value = []
  manualMode.value = false

  schemaTimer = setTimeout(async () => {
    const controller = new AbortController()
    schemaAbort = controller
    const names = await fetchSchemaList(form.value.baseUrl, TRUST_SELF_SIGNED, controller.signal)
    if (controller.signal.aborted) return
    schemaOptions.value = names
    // Vorbelegter Wert nicht in der Liste: "Andere …" wählen, Wert behalten
    if (names.length > 0 && form.value.schema.trim() !== '' && !names.includes(form.value.schema)) {
      manualMode.value = true
    }
  }, 600)
}

watch(() => form.value.baseUrl, scheduleSchemaLoad, { immediate: true })
onBeforeUnmount(() => {
  if (schemaTimer) clearTimeout(schemaTimer)
  schemaAbort?.abort()
})

const loading = ref(false)
const fehler = ref('')

async function handleConnect() {
  fehler.value = ''
  loading.value = true
  try {
    const baseUrl = form.value.baseUrl.trim().replace(/\/+$/, '')
    await auth.connect({ ...form.value, baseUrl })
    speichereLetzteVerbindung(baseUrl, form.value.schema)
    router.push({ name: 'dashboard' })
  } catch (e) {
    fehler.value = toAppError(e, 'connect').messageUser
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.connect-wrapper {
  min-height: 100vh;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.75rem;
}

.connect-theme {
  position: absolute;
  top: 1rem;
  right: 1rem;
}

.connect-card {
  background: var(--surface);
  border: 1px solid var(--app-border);
  border-radius: 12px;
  padding: 2.5rem;
  width: 100%;
  max-width: 420px;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.08);
}

h1 {
  margin: 0 0 0.1rem;
  font-size: 1.75rem;
  color: var(--accent);
  text-align: center;
}

.version {
  margin: 0 0 0.5rem;
  font-size: 0.75rem;
  color: var(--app-ink);
  opacity: 0.5;
  text-align: center;
}

.subtitle {
  margin: 0 0 2rem;
  color: var(--app-ink);
  opacity: 0.7;
  text-align: center;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin-bottom: 1.25rem;
}

.field label {
  font-size: 0.875rem;
  font-weight: 500;
}

.field :deep(input),
.field :deep(.p-password) {
  width: 100%;
}

.select-wrap {
  position: relative;
}

.schema-select {
  width: 100%;
  appearance: none;
  padding-right: 2.25rem;
  cursor: pointer;
}

.select-arrow {
  position: absolute;
  right: 0.75rem;
  top: 50%;
  transform: translateY(-50%);
  font-size: 0.8rem;
  pointer-events: none;
  opacity: 0.7;
}

.w-full {
  width: 100%;
}

.einrichten {
  margin-top: 0.5rem;
}
</style>
