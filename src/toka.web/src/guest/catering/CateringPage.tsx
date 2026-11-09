import { Link } from '@tanstack/react-router'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { checkContact, focusFirstError, problemMessage, serverFieldErrors, type FieldErrors } from '../forms'
import { addDays } from '../../app/dates'
import { formatMoney, todayIn } from '../../app/format'
import { useLocalized } from '../../app/useLocalized'
import { useRestaurant } from '../booking/bookingApi'
import { DateField } from '../../app/DateField'
import { FormAlert, GuestField, guestControl } from '../booking/GuestField'
import { usePackages, useSendEnquiry } from './cateringApi'

const noticeDays = 5
/** Catering starts at ten guests; a Package may ask for more, which the server checks. */
const minimumGuests = 10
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

  const form = useRef<HTMLFormElement>(null)
  // Errors appear once the guest has tried to send, then update as they type.
  const [tried, setTried] = useState(false)
  const check = (): FieldErrors => {
    const errors: FieldErrors = {}
    if (event.date === '') errors.eventDate = t('form.date')
    if (event.guests.trim() === '') errors.guests = t('form.guests')
    else if (Number(event.guests) < minimumGuests) errors.guests = t('problem.catering.too_few_guests')
    if (event.address.trim() === '') errors.address = t('form.address')
    return { ...errors, ...checkContact(guest, t, { phone: true }) }
  }
  const clientErrors = tried ? check() : {}
  const errors: FieldErrors = { ...serverFieldErrors(send.error, t), ...clientErrors }
  const refusal = Object.keys(clientErrors).length > 0 ? t('form.check') : problemMessage(send.error, t)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTried(true)
    const problems = check()
    if (Object.keys(problems).length > 0) {
      focusFirstError(form.current, problems)
      return
    }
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
    // The form is gone: focus moves to the thanks that replaced it (see ThanksHeading).
    return (
      <section className="border-t border-rule pt-12 md:pt-16">
        <ThanksHeading>{t('catering.thanks')}</ThanksHeading>
        <p className="mt-4 max-w-prose leading-relaxed text-muted">{t('catering.thanksBody', { reference: send.data.reference })}</p>
        <p className="mt-6 border-y border-rule py-4">
          {t('catering.summary', {
            date: new Intl.DateTimeFormat(language === 'ja' ? 'ja-JP' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${event.date}T12:00:00`)),
            guests: event.guests,
          })}
          {packageId && <span className="block text-muted">{primary((packages.data ?? []).find((p) => p.id === packageId)?.name ?? { en: '', ja: '' })}</span>}
        </p>
        <p className="mt-6">
          <Link to="/menu" className="underline underline-offset-4">
            {t('catering.next')}
          </Link>
        </p>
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

      <form ref={form} onSubmit={submit} noValidate aria-labelledby="enquiry-title" className="mt-16 grid grid-cols-12 gap-x-6 gap-y-10">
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
          {/* Three across from sm up; stacked on a phone, where the date would otherwise be cut short. */}
          <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr_1fr]">
            <GuestField label={t('book.date')} name="eventDate" error={errors.eventDate}>
              {(id, describedBy, bad) =>
                earliest ? (
                  <DateField id={id} className={guestControl} describedBy={describedBy} invalid={bad} value={event.date} onChange={(date) => setEvent({ ...event, date })} min={earliest} max={addDays(earliest, 365)} />
                ) : (
                  <p className={`${guestControl} animate-pulse bg-surface`} aria-busy="true" />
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
            <GuestField label={t('book.guests')} name="guests" error={errors.guests}>
              {(id, describedBy, bad) => <input id={id} type="number" inputMode="numeric" min={minimumGuests} value={event.guests} onChange={(e) => setEvent({ ...event, guests: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
            </GuestField>
          </div>
          <GuestField label={t('catering.address')} name="address" error={errors.address}>
            {(id, describedBy, bad) => <input id={id} autoComplete="street-address" value={event.address} onChange={(e) => setEvent({ ...event, address: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
          </GuestField>
          <GuestField label={t('book.name')} name="guest.name" error={errors['guest.name']}>
            {(id, describedBy, bad) => <input id={id} autoComplete="name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
          </GuestField>
          <GuestField label={t('book.email')} name="guest.email" error={errors['guest.email']}>
            {(id, describedBy, bad) => <input id={id} type="email" autoComplete="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
          </GuestField>
          <GuestField label={t('book.phone')} name="guest.phone" error={errors['guest.phone']}>
            {(id, describedBy, bad) => <input id={id} type="tel" autoComplete="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
          </GuestField>
          <GuestField label={t('catering.message')} optional hint={t('catering.messageHint')}>
            {(id, describedBy) => <textarea id={id} rows={3} value={message} onChange={(e) => setMessage(e.target.value)} aria-describedby={describedBy} className={`${guestControl} h-auto py-2`} />}
          </GuestField>
          {refusal && <FormAlert>{refusal}</FormAlert>}
          <div>
            <button type="submit" disabled={send.isPending} className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:bg-rule disabled:text-muted">
              {t('catering.send')}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

/** The heading that replaces the sent form takes focus, so nobody is left on a button that no longer exists. */
function ThanksHeading({ children }: { children: string }) {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <h1 ref={heading} tabIndex={-1} className="font-serif text-g-3xl font-light">
      {children}
    </h1>
  )
}
