import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import type { Locale, LocalizedText } from '@/types/content'
import { messages } from '@/data/messages'

const STORAGE_KEY = 'sunrise-diagnosis-locale'
const TAKKEN_MODE_KEY = 'sunrise-diagnosis-takken-display-mode'

/** The takken pages add a third choice, 中日双语, on top of the two site languages. */
export type TakkenDisplayMode = 'bilingual' | 'ja' | 'zh'

function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (saved === 'ja-JP' || saved === 'zh-CN') return saved
  return import.meta.env.VITE_DEFAULT_LOCALE === 'ja-JP' ? 'ja-JP' : 'zh-CN'
}

function initialTakkenBilingual(locale: Locale): boolean {
  const saved = localStorage.getItem(TAKKEN_MODE_KEY)
  if (saved === 'bilingual') return true
  if (saved === 'ja' || saved === 'zh') return false
  return locale === 'zh-CN'
}

export const useSettingsStore = defineStore('settings', () => {
  const locale = ref<Locale>(initialLocale())
  const dictionary = computed(() => messages[locale.value])
  const takkenBilingual = ref(initialTakkenBilingual(locale.value))
  // Derived, never stored on its own: with two separate states the header and the takken pages drift
  // apart and one language leaks into the other.
  const takkenDisplayMode = computed<TakkenDisplayMode>(() => {
    if (takkenBilingual.value) return 'bilingual'
    return locale.value === 'ja-JP' ? 'ja' : 'zh'
  })

  /** Picking 中文 or 日本語 anywhere means that single language everywhere, takken pages included. */
  function setLocale(next: Locale) {
    locale.value = next
    takkenBilingual.value = false
    localStorage.setItem(STORAGE_KEY, next)
    localStorage.setItem(TAKKEN_MODE_KEY, next === 'ja-JP' ? 'ja' : 'zh')
    document.documentElement.lang = next
  }

  function setTakkenDisplayMode(mode: TakkenDisplayMode) {
    if (mode !== 'bilingual') {
      setLocale(mode === 'ja' ? 'ja-JP' : 'zh-CN')
      return
    }
    takkenBilingual.value = true
    localStorage.setItem(TAKKEN_MODE_KEY, 'bilingual')
  }

  function toggleLocale() {
    setLocale(locale.value === 'zh-CN' ? 'ja-JP' : 'zh-CN')
  }

  function text(value: LocalizedText) {
    return value[locale.value]
  }

  document.documentElement.lang = locale.value

  return { locale, dictionary, takkenDisplayMode, setLocale, setTakkenDisplayMode, toggleLocale, text }
})
