import { useTranslation } from 'react-i18next'
import type { Localized } from './types'

/** Picks the English or Japanese side of a bilingual text, with the other as a secondary line. */
export function useLocalized() {
  const { i18n } = useTranslation()
  const language = i18n.language === 'ja' ? 'ja' : 'en'
  const other = language === 'ja' ? 'en' : 'ja'
  return {
    language,
    primary: (text: Localized) => text[language] || text[other],
    secondary: (text: Localized) => text[other],
    otherLanguage: other,
  }
}
