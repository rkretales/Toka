import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api, ApiProblem } from '../../app/api'
import { formatMoney } from '../../app/format'
import type { PaymentView } from './bookingApi'

/**
 * The simulated provider's pay page (ADR 0009). A real provider would host this; here it lets the
 * demo approve or decline a payment and then returns the guest to their booking.
 */
export function PayPage({ paymentId, bookingToken }: { paymentId: string; bookingToken?: string }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [method, setMethod] = useState<'card' | 'pay-by-bank' | ''>('')
  const payment = useQuery({ queryKey: ['payment', paymentId], queryFn: () => api<PaymentView>(`/api/payments/${paymentId}`) })
  const approve = useMutation({ mutationFn: () => api<PaymentView>(`/api/payments/${paymentId}/approve`, { method: 'POST', body: { method } }) })
  const decline = useMutation({ mutationFn: () => api<PaymentView>(`/api/payments/${paymentId}/decline`, { method: 'POST' }) })

  if (payment.isPending) return <p className="border-t border-rule pt-12 text-muted">…</p>
  if (payment.isError) return <p role="alert" className="border-t border-rule pt-12">{t('manage.notFound')}</p>

  const amount = formatMoney(payment.data.amount, i18n.language)
  const returnToBooking = () => {
    if (bookingToken) void navigate({ to: '/booking/$token', params: { token: bookingToken } })
  }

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
        <p className="mt-2 text-muted">{payment.data.description}</p>
        <p className="mt-6 border-l-2 border-rule pl-4 text-g-sm text-muted">{t('pay.simulated')}</p>

        <form onSubmit={pay} className="mt-8 space-y-6">
          <fieldset>
            <legend className="font-medium">{t('pay.method')}</legend>
            <div className="mt-2 flex gap-6">
              {(['card', 'pay-by-bank'] as const).map((option) => (
                <label key={option} className="inline-flex min-h-6 items-center gap-2">
                  <input type="radio" name="method" checked={method === option} onChange={() => setMethod(option)} className="size-4 accent-[var(--shu)]" />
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
            <button type="submit" disabled={method === '' || approve.isPending || expired} className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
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
