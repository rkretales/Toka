import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MicroSeasonMasthead } from './MicroSeasonMasthead'

const rooms = ['dining', 'counter', 'tatami'] as const

export function GuestHome() {
  const { t } = useTranslation()
  const [today] = useState(() => new Date())

  return (
    <>
      <MicroSeasonMasthead today={today} />

      <section aria-labelledby="rooms-title" className="mt-24 grid grid-cols-12 gap-x-6">
        <h2 id="rooms-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
          {t('home.rooms.title')}
        </h2>
        <dl className="col-span-12 mt-8 divide-y divide-rule border-y border-rule md:col-span-9 md:mt-0">
          {rooms.map((room) => (
            <div key={room} className="grid grid-cols-12 gap-x-6 py-6">
              <dt className="col-span-12 font-serif text-g-lg md:col-span-4">{t(`home.rooms.${room}Title`)}</dt>
              <dd className="col-span-12 mt-2 max-w-prose leading-relaxed md:col-span-5 md:mt-0">{t(`home.rooms.${room}Body`)}</dd>
              <dd className="tabular col-span-12 mt-2 text-muted md:col-span-3 md:mt-0 md:text-right">{t(`home.rooms.${room}Price`)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="hours-title" className="mt-24 grid grid-cols-12 gap-x-6">
        <h2 id="hours-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
          {t('home.hoursTitle')}
        </h2>
        <div className="col-span-12 mt-6 md:col-span-6 md:mt-0">
          <ul className="tabular space-y-1 leading-relaxed">
            <li>{t('home.lunch')}</li>
            <li>{t('home.dinner')}</li>
            <li className="text-muted">{t('home.closed')}</li>
          </ul>
        </div>
        <div className="col-span-12 mt-8 md:col-span-3 md:mt-0 md:text-right">
          <Link to="/book" className="inline-block rounded-sm bg-shu px-5 py-3 text-shu-fg hover:opacity-90">
            {t('nav.book')}
          </Link>
        </div>
      </section>
    </>
  )
}
