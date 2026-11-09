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
            // Name and price share the first line until lg, where the three sit side by side.
            <div key={room} className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 py-6 lg:grid-cols-12">
              <dt className="font-serif text-g-lg lg:col-span-4">{t(`home.rooms.${room}Title`)}</dt>
              <dd className="tabular text-right whitespace-nowrap text-muted lg:order-last lg:col-span-3">{t(`home.rooms.${room}Price`)}</dd>
              <dd className="col-span-2 max-w-prose leading-relaxed lg:col-span-5">{t(`home.rooms.${room}Body`)}</dd>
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
          <h3 className="mt-8 font-medium">{t('home.findTitle')}</h3>
          <address className="mt-1 leading-relaxed not-italic">{t('home.address')}</address>
          <p className="mt-1 max-w-prose leading-relaxed text-muted">{t('home.directions')}</p>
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
