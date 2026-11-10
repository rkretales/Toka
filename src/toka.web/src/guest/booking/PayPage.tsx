import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiProblem } from '../../app/api'
import { addDays } from '../../app/dates'
import { formatMoney, guestDate, todayIn } from '../../app/format'
import { problemMessage } from '../forms'
import { managedKey, markJustBooked, useRestaurant, type PaymentView } from './bookingApi'
import { BrokenLink } from '../BrokenLink'
import { FormAlert } from './GuestField'

/**
 * The simulated provider's pay page (ADR 0009). A real provider would host this; here it lets the
 * demo approve or decline a payment and then returns the guest to their booking.
 */
export function PayPage({ paymentId, returnTo }: { paymentId: string; returnTo?: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [method, setMethod] = useState<'card' | 'pay-by-bank' | ''>('card')
  const payment = useQuery({ queryKey: ['payment', paymentId], queryFn: () => api<PaymentView>(`/api/payments/${paymentId}`) })
  const approve = useMutation({ mutationFn: () => api<PaymentView>(`/api/payments/${paymentId}/approve`, { method: 'POST', body: { method } }) })
  const decline = useMutation({ mutationFn: () => api<PaymentView>(`/api/payments/${paymentId}/decline`, { method: 'POST' }) })
  // Refused because the hold ran out: the page turns into the expired page, so focus goes to its heading.
  const refusedAsExpired = approve.error instanceof ApiProblem && approve.error.code === 'payment.expired'
  useEffect(() => {
    if (refusedAsExpired) document.getElementById('pay-title')?.focus()
  }, [refusedAsExpired])

  if (payment.isPending)
    return (
      <p className="border-t border-rule pt-12 text-muted" aria-busy="true">
        {t('menu.loading')}
      </p>
    )
  if (payment.isError) return <BrokenLink kind="booking" message={t('pay.notFound')} />

  const p = payment.data
  const amount = formatMoney(p.amount, i18n.language)
  // The server describes a payment in English ("Deposit for TK-7KQ2"); the guest reads it in their language.
  const reference = p.for?.reference ?? /T[KOC]-[A-Z0-9]+/.exec(p.description)?.[0]
  const description = p.purpose && reference ? t(`pay.for.${p.purpose}`, { reference }) : p.description
  const back = returnTo?.startsWith('/booking/') ? 'booking' : returnTo?.startsWith('/order/') ? 'order' : returnTo ? 'catering' : null

  const goBack = () => {
    if (!returnTo) return
    if (returnTo.startsWith('/booking/')) {
      const token = returnTo.slice('/booking/'.length)
      // The booking was read before it was paid; its page must not show that copy.
      queryClient.removeQueries({ queryKey: managedKey(token) })
      if (p.purpose === 'booking-deposit') markJustBooked(token)
    }
    void navigate({ href: returnTo })
  }

  const pay = (event: FormEvent) => {
    event.preventDefault()
    decline.reset()
    approve.mutate(undefined, {
      onSuccess: (paid) => {
        // Opened from the guest's own flow it goes back there; opened from an email it says so here.
        queryClient.setQueryData(['payment', paymentId], paid)
        goBack()
        // Staying here, the page now says it is paid: focus goes to that heading, not to the vanished button.
        requestAnimationFrame(() => document.getElementById('pay-title')?.focus())
      },
    })
  }

  const expired = p.status === 'expired' || (approve.error instanceof ApiProblem && approve.error.code === 'payment.expired')
  const failed = approve.isError && !expired

  return (
    <section aria-labelledby="pay-title" className="grid grid-cols-12 gap-x-6 border-t border-rule pt-12 md:pt-16">
      <div className="col-span-12 md:col-span-6 md:col-start-4">
        <h1 id="pay-title" tabIndex={-1} className="font-serif text-g-2xl font-light">
          {p.status === 'approved' ? t('pay.paidTitle') : expired ? t('pay.expiredTitle') : t('pay.title', { amount })}
        </h1>
        <p className="mt-2 text-muted">
          {description}
          {p.status === 'approved' && ` · ${amount}`}
        </p>
        <Summary payment={p} showRefund={!expired && (p.status === 'pending' || p.status === 'approved' || p.status === 'declined')} showHold={!expired && (p.status === 'pending' || p.status === 'declined')} />

        {p.status === 'approved' ? (
          <div className="mt-8">
            {back ? (
              <button type="button" onClick={goBack} className="rounded-sm border border-ink px-5 py-3 hover:bg-surface">
                {t(`pay.back.${back}`)}
              </button>
            ) : (
              <p className="text-muted">{p.purpose && p.for ? t(`pay.paidFor.${p.purpose}`, { reference: p.for.reference }) : t('pay.paidLinkInEmail')}</p>
            )}
          </div>
        ) : expired ? (
          <div className="mt-8 space-y-4">
            <p className="text-muted">{t(`pay.expiredFor.${p.purpose ?? 'booking-deposit'}`)}</p>
            {p.purpose === 'booking-deposit' || p.purpose === 'order' ? (
              <Link to={p.purpose === 'order' ? '/order' : '/book'} className="inline-block rounded-sm bg-shu px-5 py-3 text-shu-fg hover:opacity-90">
                {t(`pay.startAgain.${p.purpose}`)}
              </Link>
            ) : (
              <a href="mailto:reservations@toka.test" className="underline underline-offset-4">
                {t(`pay.startAgain.${p.purpose ?? 'catering-deposit'}`)}
              </a>
            )}
          </div>
        ) : (
          <>
            <p className="mt-6 border-l-2 border-rule pl-4 text-g-sm text-muted">{t('pay.simulated')}</p>
            <form onSubmit={pay} className="mt-8 space-y-6">
              <fieldset>
                <legend className="font-medium">{t('pay.method')}</legend>
                <div className="mt-2 flex gap-6">
                  {(['card', 'pay-by-bank'] as const).map((option) => (
                    <label key={option} className="inline-flex min-h-6 items-center gap-2">
                      <input type="radio" name="method" checked={method === option} onChange={() => setMethod(option)} className="size-4" />
                      {option === 'card' ? t('pay.card') : t('pay.bank')}
                    </label>
                  ))}
                </div>
              </fieldset>

              {(failed || decline.isSuccess) && <FormAlert>{failed ? problemMessage(approve.error, t) : t('pay.declined')}</FormAlert>}

              <div className="flex flex-wrap items-center gap-4">
                <button type="submit" disabled={method === '' || approve.isPending} className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:bg-rule disabled:text-muted">
                  {t('pay.pay', { amount })}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    // A new attempt starts clean: no error left from paying.
                    approve.reset()
                    decline.mutate()
                  }}
                  className="py-3 text-muted underline underline-offset-4 hover:text-ink"
                >
                  {t('pay.decline')}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </section>
  )
}

/** What the payment is for, from the server, so it reads the same however the page was opened. */
function Summary({ payment, showRefund, showHold }: { payment: PaymentView; showRefund: boolean; showHold: boolean }) {
  const { t, i18n } = useTranslation()
  const timeZone = useRestaurant().data?.timeZone
  // When the page opened, for judging the refund deadline.
  const [openedAt] = useState(() => Date.now())
  const what = payment.for
  if (!what) return null
  const japanese = i18n.language === 'ja'
  const date = guestDate(what.date, i18n.language, 'long')
  // The hold's time, with its day when that is not today on the restaurant's clock.
  const holdTime = (instant: string, zone: string) => {
    const time = clockOf(instant)
    const day = dayOf(instant)
    if (time === '00:00') return untilWhen(instant)
    return day === todayIn(zone) ? time : untilWhen(instant)
  }
  const locale = japanese ? 'ja-JP' : 'en-IE'
  // Instants from the server, read on the restaurant's clock wherever the guest is.
  const at = (instant: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...options, timeZone }).format(new Date(instant))
  const clockOf = (instant: string) => at(instant, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  // The restaurant's calendar day of an instant, so the date is written as every guest date is ("Tue 7 Sep").
  const dayOf = (instant: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant))
  // A time with its day: "18:00 on Tue 7 Sep". Midnight is the end of the day before ("the end of
  // Tue 10 Nov" / 11月10日(火) 24:00), never a bare "00:00" that reads as the start of the next.
  const untilWhen = (instant: string) => {
    const time = clockOf(instant)
    const day = dayOf(instant)
    if (time === '00:00') return t('pay.endOfDay', { day: guestDate(addDays(day, -1), i18n.language, 'short') })
    return t('pay.holdDay', { time, day: guestDate(day, i18n.language, 'short') })
  }
  const hold = showHold && what.payBy && timeZone && (payment.purpose === 'booking-deposit' || payment.purpose === 'order') && (
    <p className="mt-3 font-medium">{t(`pay.holdUntil.${payment.purpose}`, { time: holdTime(what.payBy, timeZone) })}</p>
  )
  return (
    <div className="mt-6 border-y border-rule py-4">
      {payment.purpose === 'booking-deposit' ? (
        <>
          <p>{japanese ? `${date} ${what.time}` : `${date}, ${what.time}`}</p>
          {what.area && what.partySize && <p className="text-muted">{`${t(`book.areas.${what.area}.name`)}${japanese ? '・' : ', '}${t('manage.party', { count: what.partySize })}`}</p>}
          {hold}
          {showRefund && (
          <p className="mt-3 text-g-sm text-muted">
            {!what.refundableUntil
              ? t('pay.refundRule')
              : new Date(what.refundableUntil).getTime() > openedAt
                ? t('pay.refundUntil', { when: untilWhen(what.refundableUntil) })
                : t('pay.noRefund')}
          </p>
          )}
        </>
      ) : payment.purpose === 'order' ? (
        <>
          <p>{t('pay.forOrder', { method: t(`order.${what.method ?? 'takeaway'}`), date, time: what.time })}</p>
          {hold}
        </>
      ) : (
        <p>{t('pay.forEvent', { date, time: what.time, guests: what.partySize ?? '' })}</p>
      )}
    </div>
  )
}
