import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { microSeasonOn, type MonthDay } from './microSeasons'
import { SeasonalPlate } from './SeasonalPlate'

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
    <section aria-labelledby="season-label" className="grid grid-cols-12 gap-x-6 gap-y-8 border-t border-rule pt-7 md:gap-y-12 md:pt-16">
      <h1 id="season-label" className="sr-only">
        {t('home.seasonLabel')}: {i18n.language === 'ja' ? `${season.name}（${season.kana}）` : season.english}
      </h1>
      {/*
        The lockup: the season's name set vertically, flush with the wordmark above, and beside it
        its reading, its dates and what to do next. The name's column is only as wide as the name,
        so nothing drifts in from the grid's edge, and on a phone the text runs beside the name
        rather than under an empty column. On a phone the lockup keeps a tight, even rhythm (name,
        introduction, call to action), so the head of the seasonal plate follows on the opening
        screen with no empty band between them.
      */}
      <div className="col-span-12 grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-5 sm:gap-x-8 md:col-span-7">
        <div className="flex flex-col items-center gap-4 md:row-span-2">
          <span className="size-3 shrink-0 bg-shu" aria-hidden="true" />
          <p lang="ja" className="font-serif text-g-3xl leading-none text-ink [writing-mode:vertical-rl]">
            {season.name}
          </p>
        </div>
        <div>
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
              <p lang="en" className="mt-3 font-serif text-g-xl font-light leading-tight text-balance sm:text-g-2xl">
                {season.english}
              </p>
              <p className="mt-2 text-muted italic">{season.reading}</p>
            </>
          )}
          <p className="tabular mt-5 text-g-sm text-muted">{formatRange(season.start, season.end, i18n.language)}</p>
        </div>
        {/* On a phone the introduction takes the full width under the lockup; from md it stays in the text column. */}
        <div className="col-span-2 mt-6 md:col-span-1 md:col-start-2 md:mt-12">
          <p className="max-w-prose font-serif text-g-lg leading-relaxed">{t('home.lede')}</p>
          <p className="mt-4 max-w-prose leading-relaxed text-muted">{t('home.seasonIntro')}</p>
          <p className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 md:mt-8">
            <Link to="/book" className="inline-flex min-h-11 items-center rounded-sm bg-shu px-5 text-shu-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90">
              {t('nav.book')}
            </Link>
            <Link to="/menu" className="group inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline">
              {t('home.viewMenu')}
              <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" className="transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5" />
            </Link>
          </p>
        </div>
      </div>
      <div className="col-span-12 max-w-md md:col-span-5 md:max-w-none">
        <SeasonalPlate season={season} />
      </div>
    </section>
  )
}
