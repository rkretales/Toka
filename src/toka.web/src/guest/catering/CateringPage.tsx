import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiProblem } from '../../app/api'
import { addDays } from '../../app/dates'
import { formatMoney, todayIn } from '../../app/format'
import { useLocalized } from '../../app/useLocalized'
import { useRestaurant } from '../booking/bookingApi'
import { DateField } from '../../app/DateField'
import { GuestField, guestControl } from '../booking/GuestField'
import { usePackages, useSendEnquiry } from './cateringApi'

const noticeDays = 5
const startTimes = Array.from({ length: (21 - 10) * 4 + 1 }, (_, i) => `${String(10 + Math.floor(i / 4)).padStart(2, '0')}:${String((i % 4) * 15).padStart(2, '0')}`)

/** Catering: the Packages as a short editorial list, then one enquiry form. A Quote follows by email. */
export function CateringPage() {
  const { t, i18n } = useTranslation()
  const { primary, secondary } = useLocalized()
  const packages = usePackages()
  const send = useSendEnquiry()
  const language = i18n.language === 'ja' ? 'ja' : 'en'
  const [packageId, setPackageId] = useState('')
  const [event, setEvent] = useState({ date: '', startTime: '12:00', guests: '20', address: '' })
  const [guest, setGuest] = useState({ name: '', email: '', phone: '' })
  const [message, setMessage] = useState('')
  const restaurant = useRestaurant()
  // Catering needs five days' notice (the server has the final word) and is taken up to a year ahead.
  const earliest = restaurant.data ? addDays(todayIn(restaurant.data.timeZone), noticeDays) : null

  const errors = send.error instanceof ApiProblem ? send.error.errors : {}
  const refusal = send.error instanceof ApiProblem ? send.error.title : send.error ? t('menu.error') : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    send.mutate({
      eventDate: event.date,
      startTime: event.startTime,
      guests: Number(event.guests),
      packageId: packageId || null,
      address: event.address,
      guest,
      message,
      language,
    })
  }

  if (send.isSuccess) {
    return (
      <section className="border-t border-rule pt-12 md:pt-16">
        <h1 className="font-serif text-g-3xl font-light">{t('catering.thanks')}</h1>
        <p className="mt-4 max-w-prose leading-relaxed text-muted">{t('catering.thanksBody', { reference: send.data.reference })}</p>
      </section>
    )
  }

  return (
    <div className="border-t border-rule pt-12 md:pt-16">
      <header className="grid grid-cols-12 gap-x-6">
        <h1 className="col-span-12 font-serif text-g-3xl font-light md:col-span-4">{t('catering.title')}</h1>
        <p className="col-span-12 mt-4 max-w-prose leading-relaxed text-muted md:col-span-6 md:mt-3">{t('catering.intro')}</p>
      </header>

      <section aria-labelledby="packages-title" className="mt-12 grid grid-cols-12 gap-x-6">
        <h2 id="packages-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
          {t('catering.packages')}
        </h2>
        <ul className="col-span-12 mt-4 divide-y divide-rule border-y border-rule md:col-span-9 md:mt-0">
          {(packages.data ?? []).map((p) => (
            <li key={p.id} className="grid gap-1 py-5 sm:grid-cols-[1fr_auto] sm:gap-x-8">
              <div>
                <h3 className="font-serif text-g-lg">{primary(p.name)}</h3>
                {secondary(p.name) && <p className="text-g-sm text-muted">{secondary(p.name)}</p>}
                <p className="mt-1 max-w-prose leading-relaxed">{primary(p.description)}</p>
              </div>
              <p className="tabular sm:text-right">
                {t('catering.perGuest', { amount: formatMoney(p.pricePerGuest, language) })}
                <span className="block text-g-sm text-muted">{t('catering.from', { count: p.minGuests })}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={submit} noValidate aria-labelledby="enquiry-title" className="mt-16 grid grid-cols-12 gap-x-6 gap-y-10">
        <h2 id="enquiry-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
          {t('catering.enquire')}
        </h2>
        <div className="col-span-12 grid max-w-xl gap-5 md:col-span-9">
          <p className="text-muted">{t('catering.rules')}</p>
          <GuestField label={t('catering.package')}>
            {(id) => (
              <select id={id} value={packageId} onChange={(e) => setPackageId(e.target.value)} className={guestControl}>
                <option value="">{t('catering.notSure')}</option>
                {(packages.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {primary(p.name)}
                  </option>
                ))}
              </select>
            )}
          </GuestField>
          <div className="grid grid-cols-3 gap-4">
            <GuestField label={t('book.date')} errors={errors.eventDate}>
              {(id, describedBy) =>
                earliest ? (
                  <DateField id={id} className={guestControl} describedBy={describedBy} value={event.date} onChange={(date) => setEvent({ ...event, date })} min={earliest} max={addDays(earliest, 365)} />
                ) : (
                  <p className={`${guestControl} text-muted`}>…</p>
                )
              }
            </GuestField>
            <GuestField label={t('catering.startTime')}>
              {(id) => (
                <select id={id} value={event.startTime} onChange={(e) => setEvent({ ...event, startTime: e.target.value })} className={guestControl}>
                  {startTimes.map((time) => (
                    <option key={time} value={time}>
                      {time}
                    </option>
                  ))}
                </select>
              )}
            </GuestField>
            <GuestField label={t('book.guests')} errors={errors.guests}>
              {(id, describedBy) => <input id={id} type="number" inputMode="numeric" min={10} value={event.guests} onChange={(e) => setEvent({ ...event, guests: e.target.value })} aria-describedby={describedBy} className={guestControl} />}
            </GuestField>
          </div>
          <GuestField label={t('catering.address')} errors={errors.address}>
            {(id, describedBy) => <input id={id} autoComplete="street-address" value={event.address} onChange={(e) => setEvent({ ...event, address: e.target.value })} aria-describedby={describedBy} className={guestControl} />}
          </GuestField>
          <GuestField label={t('book.name')} errors={errors['guest.name']}>
            {(id, describedBy) => <input id={id} autoComplete="name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} aria-describedby={describedBy} className={guestControl} />}
          </GuestField>
          <GuestField label={t('book.email')} errors={errors['guest.email']}>
            {(id, describedBy) => <input id={id} type="email" autoComplete="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} aria-describedby={describedBy} className={guestControl} />}
          </GuestField>
          <GuestField label={t('book.phone')} errors={errors['guest.phone']}>
            {(id, describedBy) => <input id={id} type="tel" autoComplete="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} aria-describedby={describedBy} className={guestControl} />}
          </GuestField>
          <GuestField label={t('catering.message')} hint={t('catering.messageHint')}>
            {(id, describedBy) => <textarea id={id} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} aria-describedby={describedBy} className={`${guestControl} h-auto py-2`} />}
          </GuestField>
          {refusal && (
            <p role="alert" className="max-w-prose text-error">
              {refusal}
            </p>
          )}
          <div>
            <button type="submit" disabled={send.isPending} className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
              {t('catering.send')}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
