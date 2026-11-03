import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from '../locales/en.json'
import ja from '../locales/ja.json'

export const languages = ['en', 'ja'] as const
export type Language = (typeof languages)[number]

const storageKey = 'toka.language'

function storedLanguage(): Language {
  try {
    const value = localStorage.getItem(storageKey)
    return value === 'ja' ? 'ja' : 'en'
  } catch {
    return 'en'
  }
}

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language
  try {
    localStorage.setItem(storageKey, language)
  } catch {
    // Private mode or blocked storage: the choice simply is not remembered.
  }
})

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ja: { translation: ja } },
  lng: storedLanguage(),
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export default i18n
