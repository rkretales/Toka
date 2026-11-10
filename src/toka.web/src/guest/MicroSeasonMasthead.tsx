import { useTranslation } from 'react-i18next'
import { microSeasonOn, type MonthDay } from './microSeasons'

function formatRange(start: MonthDay, end: MonthDay, language: string) {
  if (language === 'ja') {
    return start.month === end.month
      ? `${start.month}月${start.day}日〜${end.day}日`
      : `${start.month}月${start.day}日〜${end.month}月${end.day}日`
  }
  const month = (m: number) => new Intl.DateTimeFormat('en-GB', { month: 'long' }).format(new Date(2001, m - 1, 1))
  return start.month === end.month
    ? `${start.day}–${end.day} ${month(start.month)}`
    : `${start.day} ${month(start.month)} – ${end.day} ${month(end.month)}`
}

/** The signature of the guest site: the home page opens on the Micro-season the kaiseki follows. */
export function MicroSeasonMasthead({ today }: { today: Date }) {
  const { t, i18n } = useTranslation()
  const season = microSeasonOn(today)

  return (
    <section aria-labelledby="season-label" className="grid grid-cols-12 gap-x-6 border-t border-rule pt-12 md:pt-20">
      <h1 id="season-label" className="sr-only">
        {t('home.seasonLabel')}: {i18n.language === 'ja' ? `${season.name}（${season.kana}）` : season.english}
      </h1>
      <p
        lang="ja"
        className="col-span-3 row-span-2 font-serif text-g-3xl leading-none text-ink [writing-mode:vertical-rl] md:col-span-2"
      >
        <span className="mb-4 inline-block size-3 bg-shu align-middle" aria-hidden="true" />
        {season.name}
      </p>
      <div className="col-span-9 md:col-span-6">
        <p className="text-g-sm tracking-wide text-muted [&:lang(ja)]:tracking-normal" aria-hidden="true">
          {t('home.seasonLabel')}
        </p>
        {i18n.language === 'ja' ? (
          // The Japanese site reads the name aloud in kana; the English gloss would only translate it back.
          <p lang="ja" className="mt-3 font-serif text-g-lg leading-snug [word-break:auto-phrase] sm:text-g-xl">
            {season.kana}
          </p>
        ) : (
          <>
            <p lang="en" className="mt-3 font-serif text-g-2xl font-light leading-tight">
              {season.english}
            </p>
            <p className="mt-2 text-muted italic">{season.reading}</p>
          </>
        )}
        <p className="tabular mt-6 text-g-sm text-muted">{formatRange(season.start, season.end, i18n.language)}</p>
      </div>
      <div className="col-span-12 mt-12 md:col-span-4 md:mt-0">
        <p className="font-serif text-g-lg leading-relaxed">{t('home.lede')}</p>
        <p className="mt-4 max-w-prose leading-relaxed text-muted">{t('home.seasonIntro')}</p>
      </div>
    </section>
  )
}
