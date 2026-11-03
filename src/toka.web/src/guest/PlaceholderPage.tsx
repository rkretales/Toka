import { useTranslation } from 'react-i18next'

/** Stands in for a guest page whose slice has not been built yet. */
export function PlaceholderPage({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation()
  return (
    <section className="border-t border-rule pt-12">
      <h1 className="font-serif text-g-2xl">{t(titleKey)}</h1>
      <p className="mt-4 text-muted">{t('placeholder.body')}</p>
    </section>
  )
}
