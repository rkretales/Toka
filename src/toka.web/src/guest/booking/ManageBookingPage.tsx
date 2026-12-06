import { Link } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney, guestDate, todayIn } from '../../app/format'
import { problemMessage } from '../forms'
import { partySizes, rememberPaymentFor, takeJustBooked, useAvailability, useCancelBooking, useChangeBooking, useManagedBooking, useOpenDays, useRestaurant, type ManagedBooking } from './bookingApi'
import { DateField } from '../../app/DateField'
import { BrokenLink } from '../BrokenLink'
import { FormAlert, GuestField, guestControl } from './GuestField'

const changeable = ['confirmed', 'pending-payment']

/** A dinner or lunch is put in the guest's calendar at two and a half hours. */
const sittingMinutes = 150

/** An iCalendar file for the booking, as a data link the guest's calendar app opens. */
function calendarFile(b: ManagedBooking, title: string, location: string) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const start = new Date(b.startsAt)
  const end = new Date(start.getTime() + sittingMinutes * 60_000)
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Toka//Booking//EN',
    'BEGIN:VEVENT',
    `UID:${b.reference}@toka.test`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${title}`,
    `LOCATION:${location.replace(/,/g, '\\,')}`,
    `DESCRIPTION:${b.reference}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(lines.join('\r\n'))}`
}

/** What the Manage Link opens: the booking, and the two things a guest can do with it. */
export function ManageBookingPage({ token }: { token: string }) {
  const { t, i18n } = useTranslation()
  const booking = useManagedBooking(token)
  const cancel = useCancelBooking(token)
  const [mode, setMode] = useState<'view' | 'change' | 'cancel'>('view')
  const [openedAt] = useState(() => Date.now())
  const [justBooked] = useState(() => takeJustBooked(token))
  const [changedNote, setChangedNote] = useState('')
  // The cancel buttons are gone once it is cancelled: focus goes to the line that says so.
  useEffect(() => {
    if (cancel.isSuccess) document.getElementById('cancelled-note')?.focus()
  }, [cancel.isSuccess])
  // A saved change closes the form; focus goes to the line that says what changed.
  useEffect(() => {
    if (changedNote) document.getElementById('changed-note')?.focus()
  }, [changedNote])
  // Opening the change form or the cancel question moves focus to it, so a keyboard or screen reader user lands there.
  // Arriving from the booking form, focus lands on the heading that says it is booked.
  useEffect(() => {
    if (justBooked && booking.isSuccess) document.getElementById('manage-title')?.focus()
  }, [justBooked, booking.isSuccess])
  useEffect(() => {
    if (mode === 'change') document.getElementById('change-title')?.focus()
    if (mode === 'cancel') document.getElementById('cancel-question')?.focus()
  }, [mode])

  if (booking.isPending)
    return (
      <p className="border-t border-rule pt-12 text-muted" aria-busy="true">
        {t('menu.loading')}
      </p>
    )
  if (booking.isError) return <BrokenLink kind="booking" message={t('manage.notFound')} />

  const b = booking.data
  const money = (amount: number) => formatMoney({ amount, currency: b.depositPaid.currency }, i18n.language)
  const when = guestDate(b.localDate, i18n.language, 'long')
  const refundable = openedAt < new Date(b.depositLockAt).getTime()

  return (
    <section aria-labelledby="manage-title" className="grid grid-cols-12 gap-x-6 border-t border-rule pt-12 md:pt-16">
      <div className="col-span-12 md:col-span-3">
        <h1 id="manage-title" tabIndex={-1} className="font-serif text-g-2xl font-light">
          {justBooked && booking.data?.status === 'confirmed' ? t('manage.booked') : t('manage.title')}
        </h1>
      </div>
      <div className="col-span-12 mt-6 md:col-span-6 md:mt-0">
        <dl className="divide-y divide-rule border-y border-rule">
          <Row term={t('manage.reference')}>
            <span className="tabular tracking-wide">{b.reference}</span>
          </Row>
          <Row term={t('manage.when')}>
            {when}
            {i18n.language === 'ja' ? ' ' : ', '}
            <span className="tabular">{b.localTime}</span>
          </Row>
          <Row term={t('manage.where')}>
            {t(`book.areas.${b.area}.name`)}
            {i18n.language === 'ja' ? '・' : ', '}
            {t('manage.party', { count: b.partySize })}
          </Row>
          <Row term={t('manage.statusLabel')}>
            <span className="font-medium">{t(`manage.status.${b.status}`)}</span>
            {b.depositPaid.amount > 0 && <span className="block text-g-sm text-muted">{t('manage.depositPaid', { amount: money(b.depositPaid.amount) })}</span>}
          </Row>
        </dl>

        {changeable.includes(b.status) && b.paymentId && (
          <p className="mt-6">
            <Link
              to="/pay/$paymentId"
              params={{ paymentId: b.paymentId }}
              onClick={() => rememberPaymentFor(b.paymentId!, `/booking/${token}`)}
              className="inline-block rounded-sm bg-shu px-5 py-3 text-shu-fg hover:opacity-90"
            >
              {t('manage.payDeposit')}
            </Link>
          </p>
        )}

        {cancel.isError && (
          <div className="mt-6">
            <FormAlert>{problemMessage(cancel.error, t)}</FormAlert>
          </div>
        )}

        <p id="cancelled-note" role="status" tabIndex={-1} className="mt-6 focus:outline-hidden">
          {cancel.isSuccess && `${t('manage.cancelled')}${cancel.data.refunded.amount > 0 ? ` ${t('manage.refunding', { amount: money(cancel.data.refunded.amount) })}` : ''}`}
        </p>
        {(cancel.isSuccess || ['cancelled', 'lapsed', 'completed', 'no-show'].includes(b.status)) && (
          <p className="mt-4">
            <Link to="/book" className="inline-block rounded-sm border border-ink px-5 py-3 hover:bg-surface">
              {t('manage.bookAgain')}
            </Link>
          </p>
        )}

        {changeable.includes(b.status) && mode === 'view' && (
          <div className="mt-6 flex flex-wrap gap-4">
            <button id="open-change" type="button" onClick={() => setMode('change')} className="rounded-sm border border-ink px-5 py-3 hover:bg-surface">
              {t('manage.change')}
            </button>
            <button id="open-cancel" type="button" onClick={() => setMode('cancel')} className="py-3 text-muted underline underline-offset-4 hover:text-ink">
              {t('manage.cancel')}
            </button>
          </div>
        )}

        {mode === 'cancel' && changeable.includes(b.status) && (
          <div role="group" aria-labelledby="cancel-question" className="mt-6 border-l-2 border-shu pl-4">
            <p id="cancel-question" tabIndex={-1} className="font-medium focus:outline-hidden">
              {t('manage.cancelQuestion')}
            </p>
            {b.depositPaid.amount > 0 && (
              <p className="mt-1 text-muted">{refundable ? t('manage.cancelRefund', { amount: money(b.depositPaid.amount) }) : t('manage.cancelKeep', { amount: money(b.depositPaid.amount) })}</p>
            )}
            <div className="mt-4 flex flex-wrap gap-4">
              <button type="button" onClick={() =>
                  cancel.mutate(undefined, {
                    onSuccess: () => {
                      setMode('view')
                      // Cancelled is the news now: an earlier "changed" note no longer holds.
                      setChangedNote('')
                    },
                  })
                } disabled={cancel.isPending} className="rounded-sm bg-ink px-5 py-3 text-paper hover:opacity-90 disabled:opacity-60">
                {t('manage.cancelYes')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('view')
                  requestAnimationFrame(() => document.getElementById('open-cancel')?.focus())
                }}
                className="py-3 underline underline-offset-4"
              >
                {t('manage.cancelNo')}
              </button>
            </div>
          </div>
        )}

        {mode === 'change' && (
          <ChangeForm
            token={token}
            booking={b}
            onDone={() => setMode('view')}
            onChanged={(message) => {
              setChangedNote(message)
              setMode('view')
            }}
          />
        )}
        {changedNote && mode === 'view' && (
          <p id="changed-note" role="status" tabIndex={-1} className="mt-6 font-medium focus:outline-hidden">
            {changedNote}
          </p>
        )}
      </div>

      {changeable.includes(b.status) && !cancel.isSuccess && (
        <aside aria-labelledby="next-title" className="col-span-12 mt-12 md:col-span-3 md:mt-0">
          <h2 id="next-title" className="font-serif text-g-lg">
            {t('manage.nextTitle')}
          </h2>
          <p className="mt-3 text-g-sm leading-relaxed text-muted">{t('manage.emailed')}</p>
          <p className="mt-3 text-g-sm leading-relaxed text-muted">{b.area === 'counter' ? t('manage.holdCounter') : t('manage.hold')}</p>
          <address className="mt-4 text-g-sm leading-relaxed not-italic">
            {t('home.address')}
            <span className="block text-muted">{t('home.directions')}</span>
          </address>
          <a
            href={calendarFile(b, `Tōka 灯花 · ${t(`book.areas.${b.area}.name`)}`, t('home.address'))}
            download={`toka-${b.reference}.ics`}
            className="mt-4 inline-block rounded-sm border border-ink px-4 py-2 text-g-sm hover:bg-surface"
          >
            {t('manage.calendar')}
          </a>
        </aside>
      )}
    </section>
  )
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-3 gap-4 py-3">
      <dt className="text-muted">{term}</dt>
      <dd className="col-span-2">{children}</dd>
    </div>
  )
}

function ChangeForm({ token, booking, onDone, onChanged }: { token: string; booking: ManagedBooking; onDone: () => void; onChanged: (message: string) => void }) {
  const { t, i18n } = useTranslation()
  const change = useChangeBooking(token)
  const [date, setDate] = useState(booking.localDate)
  const [chosenTime, setTime] = useState(booking.localTime)
  const [partySize, setPartySize] = useState(booking.partySize)
  const times = useAvailability(booking.area, date, partySize)
  const days = useOpenDays(booking.area)
  const restaurant = useRestaurant()
  const unchanged = date === booking.localDate && partySize === booking.partySize
  const money = (amount: number) => formatMoney({ amount, currency: booking.depositPaid.currency }, i18n.language)

  const [nothing, setNothing] = useState(false)
  // Said under the buttons, and scrolled into view there with the button still above it.
  useEffect(() => {
    if (nothing) document.getElementById('nothing-changed')?.scrollIntoView?.({ block: 'nearest' })
  }, [nothing])
  const submit = (event: FormEvent) => {
    event.preventDefault()
    // Saving what is already booked would only say "changed"; it says so instead and sends nothing.
    if (date === booking.localDate && time === booking.localTime && partySize === booking.partySize) {
      setNothing(true)
      return
    }
    change.mutate(
      { date, time, partySize },
      {
        onSuccess: (changed) =>
          onChanged(
            [
              t('manage.changed'),
              changed.depositChange.due.amount > 0 ? t('manage.topUp', { amount: money(changed.depositChange.due.amount) }) : '',
              changed.depositChange.refund.amount > 0 ? t('manage.refundOnChange', { amount: money(changed.depositChange.refund.amount) }) : '',
            ]
              .filter(Boolean)
              .join(' '),
          ),
      },
    )
  }

  // The guest's own time stays on offer only on the original day and party size; otherwise a time
  // that is no longer offered is dropped rather than shown in the select but not submitted.
  const offered = (times.data ?? []).filter((o) => o.available || (unchanged && o.time === booking.localTime))
  const time = offered.some((o) => o.time === chosenTime) ? chosenTime : (offered[0]?.time ?? '')

  return (
    <form onSubmit={submit} aria-labelledby="change-title" className="mt-8 space-y-5">
      <h2 id="change-title" tabIndex={-1} className="font-serif text-g-lg">
        {t('manage.changeTitle')}
      </h2>
      <div className="grid max-w-md gap-4 sm:grid-cols-3">
        <GuestField label={t('book.date')}>
          {(id) => (
            <DateField
              id={id}
              className={guestControl}
              value={date}
              onChange={setDate}
              min={days.data?.from ?? booking.localDate}
              max={days.data?.to ?? booking.localDate}
              isAvailable={(day) => day === booking.localDate || (days.data?.isOpen(day) ?? false)}
              today={restaurant.data ? todayIn(restaurant.data.timeZone) : undefined}
            />
          )}
        </GuestField>
        {days.isError && (
          <p role="alert" className="col-span-3 text-g-sm text-error">
            {t('calendar.error')}
          </p>
        )}
        <GuestField label={t('book.time')}>
          {(id) => (
            <select id={id} value={time} onChange={(e) => setTime(e.target.value)} className={guestControl}>
              {offered.map((o) => (
                <option key={o.time} value={o.time}>
                  {o.time}
                </option>
              ))}
            </select>
          )}
        </GuestField>
        <GuestField label={t('book.guests')}>
          {(id) => (
            <select id={id} value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} className={guestControl}>
              {partySizes[booking.area].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          )}
        </GuestField>
      </div>
      {change.isError && <FormAlert>{problemMessage(change.error, t)}</FormAlert>}
      <div className="flex gap-4">
        <button type="submit" disabled={change.isPending || time === ''} className="rounded-sm bg-shu px-5 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:bg-rule disabled:text-muted">
          {t('manage.save')}
        </button>
        <button
          type="button"
          onClick={() => {
            onDone()
            requestAnimationFrame(() => document.getElementById('open-change')?.focus())
          }}
          className="py-3 underline underline-offset-4"
        >
          {t('manage.back')}
        </button>
      </div>
      {/* Under the buttons, so the message never pushes the button just pressed out of view. */}
      {nothing && !change.isError && (
        <p id="nothing-changed" role="status">
          {t('manage.nothingChanged')}
        </p>
      )}
    </form>
  )
}
