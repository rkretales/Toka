import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiProblem } from '../../app/api'
import { formatMoney } from '../../app/format'
import { managedKey, markJustBooked, useManagedBooking, type PaymentView } from './bookingApi'

/**
 * The simulated provider's pay page (ADR 0009). A real provider would host this; here it lets the
 * demo approve or decline a payment and then returns the guest to their booking.
 */
export function PayPage({ paymentId, returnTo }: { paymentId: string; returnTo?: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [method, setMethod] = useState<'card' | 'pay-by-bank' | ''>('')
  const payment = useQuery({ queryKey: ['payment', paymentId], queryFn: () => api<PaymentView>(`/api/payments/${paymentId}`) })
  const approve = useMutation({ mutationFn: () => api<PaymentView>(`/api/payments/${paymentId}/approve`, { method: 'POST', body: { method } }) })
  const decline = useMutation({ mutationFn: () => api<PaymentView>(`/api/payments/${paymentId}/decline`, { method: 'POST' }) })

  if (payment.isPending)
    return (
      <p className="border-t border-rule pt-12 text-muted" aria-busy="true">
        {t('menu.loading')}
      </p>
    )
  if (payment.isError) return <p role="alert" className="border-t border-rule pt-12">{t('manage.notFound')}</p>

  const amount = formatMoney(payment.data.amount, i18n.language)
  const returnToBooking = () => {
    if (!returnTo) return
    if (returnTo.startsWith('/booking/')) {
      const token = returnTo.slice('/booking/'.length)
      // The summary above read the booking before it was paid; the booking page must not show that copy.
      queryClient.removeQueries({ queryKey: managedKey(token) })
      if (payment.data?.purpose === 'booking-deposit') markJustBooked(token)
    }
    void navigate({ href: returnTo })
  }
  // The server describes a payment in English ("Deposit for TK-7KQ2"); the guest reads it in their language.
  const reference = /T[KOC]-[A-Z0-9]+/.exec(payment.data.description)?.[0]
  const description = payment.data.purpose && reference ? t(`pay.for.${payment.data.purpose}`, { reference }) : payment.data.description

  const pay = (event: FormEvent) => {
    event.preventDefault()
    decline.reset()
    approve.mutate(undefined, { onSuccess: returnToBooking })
  }

  const expired = approve.error instanceof ApiProblem && approve.error.code === 'payment.expired'
  const failed = approve.isError && !expired

  return (
    <section aria-labelledby="pay-title" className="grid grid-cols-12 gap-x-6 border-t border-rule pt-12 md:pt-16">
      <div className="col-span-12 md:col-span-6 md:col-start-4">
        <h1 id="pay-title" className="font-serif text-g-2xl font-light">
          {t('pay.title', { amount })}
        </h1>
        <p className="mt-2 text-muted">{description}</p>
        {returnTo?.startsWith('/booking/') && <BookingSummary token={returnTo.slice('/booking/'.length)} />}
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

          {(expired || failed || decline.isSuccess) && (
            <p role="alert" className="text-error">
              {expired ? t('pay.expired') : failed ? t('menu.error') : t('pay.declined')}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={method === '' || approve.isPending || expired} className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:bg-rule disabled:text-muted">
              {t('pay.pay', { amount })}
            </button>
            <button type="button" onClick={() => decline.mutate()} disabled={expired} className="py-3 text-muted underline underline-offset-4 hover:text-ink">
              {t('pay.decline')}
            </button>
          </div>
        </form>
      </div>
    </section>
  )
}

/** What the deposit is for, at the moment of paying: the booking itself and the refund rule. */
function BookingSummary({ token }: { token: string }) {
  const { t, i18n } = useTranslation()
  const booking = useManagedBooking(token)
  if (!booking.data) return null
  const b = booking.data
  const japanese = i18n.language === 'ja'
  const when = new Intl.DateTimeFormat(japanese ? 'ja-JP' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${b.localDate}T12:00:00`))
  return (
    <div className="mt-6 border-y border-rule py-4">
      <p>{japanese ? `${when} ${b.localTime}` : `${when}, ${b.localTime}`}</p>
      <p className="text-muted">{`${t(`book.areas.${b.area}.name`)}${japanese ? '・' : ', '}${t('manage.party', { count: b.partySize })}`}</p>
      <p className="mt-3 text-g-sm text-muted">{t('pay.refundRule')}</p>
    </div>
  )
}
