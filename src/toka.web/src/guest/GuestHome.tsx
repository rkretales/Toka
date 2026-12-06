import { Link } from '@tanstack/react-router'
import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LanternMap } from './LanternMap'
import { MicroSeasonMasthead } from './MicroSeasonMasthead'
import { RoomVignette, type Room } from './RoomVignette'

const rooms: Room[] = ['dining', 'counter', 'tatami']

/** The published week: closed on Mondays, dinner from Tuesday, lunch as well from Thursday (0 is Sunday). */
function serviceOn(weekday: number): 'closed' | 'dinner' | 'both' {
  if (weekday === 1) return 'closed'
  return weekday === 2 || weekday === 3 ? 'dinner' : 'both'
}

export function GuestHome() {
  const { t } = useTranslation()
  const [today] = useState(() => new Date())
  const service = serviceOn(today.getDay())

  return (
    <>
      <MicroSeasonMasthead today={today} />

      <section aria-labelledby="rooms-title" className="mt-24 grid grid-cols-12 gap-x-6">
        <h2 id="rooms-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
          {t('home.rooms.title')}
        </h2>
        <ul className="col-span-12 mt-8 divide-y divide-rule border-y border-rule md:col-span-9 md:mt-0">
          {rooms.map((room) => (
            <li key={room}>
              {/* The whole row leads to booking; a shu rule grows at its left edge on hover, as a brush marks a line on a menu. */}
              <Link
                to="/book"
                aria-labelledby={`room-${room}-title room-${room}-cue`}
                aria-describedby={`room-${room}-body`}
                className="group relative grid grid-cols-[4rem_minmax(0,1fr)] gap-x-4 gap-y-2 py-6 pr-0 pl-4 transition-colors duration-150 ease-[var(--ease-out)] before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:origin-top before:scale-y-0 before:bg-shu before:transition-transform before:duration-200 before:ease-[var(--ease-out)] hover:bg-surface/60 hover:before:scale-y-100 focus-visible:before:scale-y-100 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-x-6 sm:pl-5 lg:grid-cols-[5.5rem_minmax(0,1fr)_auto]"
              >
                <RoomVignette room={room} className="w-full self-start" />
                <span className="block">
                  <span id={`room-${room}-title`} className="block font-serif text-g-lg">
                    {t(`home.rooms.${room}Title`)}
                  </span>
                  <span id={`room-${room}-body`} className="mt-1 block max-w-prose leading-relaxed">
                    {t(`home.rooms.${room}Body`)}
                  </span>
                  <span className="tabular mt-2 block text-g-sm text-muted">{t(`home.rooms.${room}Meta`)}</span>
                </span>
                <span className="col-start-2 flex items-baseline justify-between gap-4 lg:col-start-3 lg:flex-col lg:items-end lg:justify-between">
                  <span className="tabular whitespace-nowrap text-muted">{t(`home.rooms.${room}Price`)}</span>
                  <span id={`room-${room}-cue`} className="inline-flex items-center gap-1.5 text-g-sm whitespace-nowrap text-shu-ink">
                    {t('home.rooms.reserve')}
                    <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" className="transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5" />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="hours-title" className="mt-24 grid grid-cols-12 gap-x-6 gap-y-8">
        <h2 id="hours-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
          {t('home.hoursTitle')}
        </h2>
        <div className="col-span-12 md:col-span-9">
          {/* One sheet: the plan of the lane on the left, the hours and the way to a table on the right. */}
          <div className="grid border border-rule lg:grid-cols-[minmax(0,1fr)_21rem]">
            <LanternMap className="block w-full border-b border-rule lg:h-full lg:border-r lg:border-b-0" />
            <div className="flex flex-col bg-surface/60 p-6">
              <p className="flex items-center gap-2 text-g-sm">
                <span aria-hidden="true" className={`size-2 rounded-full ${service === 'closed' ? 'border border-muted' : 'bg-success'}`} />
                {t(`home.status.${service}`)}
              </p>
              {/* Both rules on the sheet keep the same air above as below (20px), however tall the plan beside it makes the column. */}
              <ul className="tabular mt-5 space-y-1 border-t border-rule pt-5 text-g-sm leading-relaxed">
                <li>{t('home.lunch')}</li>
                <li>{t('home.dinner')}</li>
                <li className="text-muted">{t('home.closed')}</li>
              </ul>
              <h3 className="mt-6 font-medium">{t('home.findTitle')}</h3>
              <address className="mt-1 leading-relaxed not-italic">{t('home.address')}</address>
              {/* Spare height goes beneath the directions, never out of the rule's own margin: the last line cannot sit on the rule. */}
              <p className="mt-1 text-g-sm leading-relaxed text-muted lg:mb-auto">{t('home.directions')}</p>
              <div className="mt-5 border-t border-rule pt-5">
                <p className="text-g-sm leading-relaxed text-muted">{t('home.reserveBody')}</p>
                <Link to="/book" className="mt-4 flex min-h-11 items-center justify-center rounded-sm bg-shu px-5 text-shu-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90">
                  {t('nav.book')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
