import { useNavigate } from '@tanstack/react-router'
import { Clock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiProblem } from '../../app/api'
import { formatMoney, guestDate } from '../../app/format'
import { rememberPaymentFor } from '../booking/bookingApi'
import { FormAlert, GuestField, guestControl } from '../booking/GuestField'
import { problemMessage, serverFieldErrors } from '../forms'
import { WithReference } from '../Titled'
import { BrokenLink } from '../BrokenLink'
import { useAcceptQuote, useCancelCatering, useChangeGuests, usePackages, useQuote, useRequestBalance, type PaymentDue } from './cateringApi'

/** The client's view of their Quote, reached by its Manage Link: the latest Version and what to do next. */
export function QuotePage({ token }: { token: string }) {
  const { t, i18n } = useTranslation()
  // Quote lines carry the package's English name; the Japanese site shows the package's own Japanese name.
  const packages = usePackages()
  const lineName = (name: string) => {
    if (i18n.language !== 'ja') return name
    return packages.data?.find((p) => p.name.en === name)?.name.ja || t(`quote.extras.${name}`, { defaultValue: name })
  }
  const navigate = useNavigate()
  const quote = useQuote(token)
  const accept = useAcceptQuote(token)
  const balance = useRequestBalance(token)
  const change = useChangeGuests(token)
  const cancel = useCancelCatering(token)
  const [guests, setGuests] = useState<string | null>(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [guestsProblem, setGuestsProblem] = useState(false)
  const [sameCount, setSameCount] = useState(false)
  // Whatever the guest does next, the notes and problems from what they did before go.
  const startAction = () => {
    for (const mutation of [accept, balance, change, cancel]) mutation.reset()
    setSameCount(false)
    // Going on to something else closes the cancel question, as Keep does.
    setConfirmingCancel(false)
  }
  // Asking "cancel this event?" moves focus to the question, as the booking page does.
  useEffect(() => {
    if (confirmingCancel) document.getElementById('cancel-question')?.focus()
  }, [confirmingCancel])
  // A changed count moves focus to the note saying so, once that note is on the page (the button
  // that sent it was disabled meanwhile, so focus would otherwise be nowhere).
  const changedTo = change.isSuccess ? change.data.version.number : null
  useEffect(() => {
    if (changedTo !== null) document.getElementById('guests-changed')?.focus()
  }, [changedTo])
  // The server refused the count itself: focus goes to the field, as the check here does.
  const countRefused = Boolean(serverFieldErrors(change.error, t).guests)
  useEffect(() => {
    if (countRefused) document.querySelector<HTMLInputElement>('input[inputmode="numeric"][min="10"]')?.focus()
  }, [countRefused])
  // Cancelled: the question and the Changes section go, so focus goes to the note saying it is done.
  const nowCancelled = cancel.isSuccess && quote.data?.status === 'cancelled'
  useEffect(() => {
    if (nowCancelled) document.getElementById('cancelled-note')?.focus()
  }, [nowCancelled])
  const language = i18n.language === 'ja' ? 'ja' : 'en'
  const money = (m: { amount: number; currency: string }) => formatMoney(m, language)

  const pay = (due: PaymentDue) => {
    rememberPaymentFor(due.paymentId, `/catering/quote/${token}`)
    void navigate({ to: '/pay/$paymentId', params: { paymentId: due.paymentId } })
  }

  if (quote.isPending) return <p className="border-t border-rule pt-12 text-muted">{t('quote.loading')}</p>
  if (quote.isError) return <BrokenLink kind="catering" message={quote.error instanceof ApiProblem && quote.error.status === 404 ? t('quote.notFound') : t('form.failed')} />

  const q = quote.data
  const v = q.version
  const when = guestDate(q.eventDate, language, 'long')
  const dueOn = guestDate(q.balanceDueOn, language, 'short')

  return (
    <article className="border-t border-rule pt-12 md:pt-16">
      <header className="grid grid-cols-12 gap-x-6">
        <h1 className="col-span-12 font-serif text-g-3xl font-light md:col-span-5"><WithReference text={(reference) => t('quote.title', { reference })} reference={q.reference} />
        </h1>
        <dl className="col-span-12 mt-4 grid max-w-prose grid-cols-[8rem_1fr] gap-y-1 md:col-span-7 md:mt-3">
          <dt className="text-muted">{t('quote.when')}</dt>
          <dd>
            {language === 'ja' ? `${when} ${q.startTime}` : `${when}, ${q.startTime}`}
          </dd>
          <dt className="text-muted">{t('quote.where')}</dt>
          <dd>{q.address}</dd>
          <dt className="text-muted">{t('quote.guests')}</dt>
          <dd className="tabular">{t('manage.party', { count: q.guests })}</dd>
        </dl>
        {/* An expired quote says so first, at reading size, with the way on beside it, as a closed order page does. */}
        {q.status === 'expired' && (
          <div className="col-span-12 mt-10 flex items-start gap-3 border-y border-rule py-5">
            <Clock size={20} strokeWidth={1.5} aria-hidden="true" className="mt-1 shrink-0 text-muted" />
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <p role="status" className="max-w-prose">
                {t('quote.status.expired')}
              </p>
              <a href={`mailto:reservations@toka.test?subject=${encodeURIComponent(`${q.reference}`)}`} className="inline-block rounded-sm border border-ink px-5 py-3 hover:bg-surface">
                {t('quote.expiredAsk')}
              </a>
            </div>
          </div>
        )}
      </header>

      <section aria-labelledby="version-title" className="mt-12 grid grid-cols-12 gap-x-6">
        <div className="col-span-12 md:col-span-3">
          <h2 id="version-title" className="font-serif text-g-xl">
            {t('quote.version', { number: v.number })}
          </h2>
          {q.status !== 'expired' && (
            <p className="mt-1 text-g-sm text-muted" role="status">
              {t(`quote.status.${q.status}`, { date: guestDate(v.expiresAt.slice(0, 10), language, 'short') })}
            </p>
          )}
        </div>
        <div className="col-span-12 mt-4 md:col-span-9 md:mt-0">
          <table className="tabular w-full border-collapse text-left">
            <caption className="sr-only">{t('quote.lines')}</caption>
            <thead className="border-b border-rule text-g-sm text-muted">
              <tr>
                <th scope="col" className="py-2 font-normal">
                  {t('quote.item')}
                </th>
                <th scope="col" className="py-2 text-right font-normal">
                  {t('quote.quantity')}
                </th>
                <th scope="col" className="py-2 text-right font-normal">
                  {t('quote.unit')}
                </th>
                <th scope="col" className="py-2 text-right font-normal">
                  {t('quote.amount')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {v.lines.map((l) => (
                <tr key={`${l.name}-${l.quantity}`}>
                  <td className="py-2">{lineName(l.name)}</td>
                  <td className="py-2 text-right">{l.quantity}</td>
                  <td className="py-2 text-right">{money(l.unitPrice)}</td>
                  <td className="py-2 text-right">{money(l.gross)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-ink">
              <tr>
                <th scope="row" colSpan={3} className="py-2 text-left font-medium">
                  {t('quote.total')}
                </th>
                <td className="py-2 text-right font-medium" data-total>
                  {money(v.total)}
                </td>
              </tr>
              <tr className="text-g-sm text-muted">
                <th scope="row" colSpan={3} className="py-1 text-left font-normal">
                  {t('quote.vatIncluded')}
                </th>
                <td className="py-1 text-right">{money(v.vat)}</td>
              </tr>
            </tfoot>
          </table>
          {v.note && <p className="mt-4 max-w-prose leading-relaxed">{v.note}</p>}
        </div>
      </section>

      {q.status !== 'expired' && (
        <section aria-labelledby="next-title" className="mt-12 grid grid-cols-12 gap-x-6 border-t border-rule pt-8">
          <h2 id="next-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
            {t('quote.payment')}
          </h2>
          <div className="col-span-12 mt-4 max-w-prose space-y-4 md:col-span-9 md:mt-0">
            {q.status === 'cancelled' ? (
              <p id="cancelled-note" role="status" tabIndex={-1} className="focus:outline-hidden">
                {t('quote.cancelledNote')}
              </p>
            ) : (
              <>
                {q.depositPaid.amount > 0 && <p>{t('quote.depositPaid', { amount: money(q.depositPaid) })}</p>}
                {q.balancePaid.amount > 0 && <p>{t('quote.balancePaid', { amount: money(q.balancePaid) })}</p>}
              </>
            )}
            {q.canAccept && (
              <>
                <p className="text-muted">{t('quote.terms', { deposit: money(q.deposit), date: dueOn })}</p>
                {accept.isError && <FormAlert>{problemMessage(accept.error, t)}</FormAlert>}
                <button type="button" disabled={accept.isPending} onClick={() => { startAction(); accept.mutate(v.number, { onSuccess: pay }) }} className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:bg-rule disabled:text-muted">
                  {t('quote.accept', { amount: money(q.deposit) })}
                </button>
              </>
            )}
            {q.canPayBalance && (
              <>
                <p className="text-muted">{t('quote.balanceDue', { amount: money(q.balance), date: dueOn })}</p>
                {balance.isError && <FormAlert>{problemMessage(balance.error, t)}</FormAlert>}
                <button type="button" disabled={balance.isPending} onClick={() => { startAction(); balance.mutate(undefined, { onSuccess: pay }) }} className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:bg-rule disabled:text-muted">
                  {t('quote.payBalance', { amount: money(q.balance) })}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {q.status !== 'expired' && (q.canChangeGuests || q.canCancel) && (
        <section aria-labelledby="changes-title" className="mt-12 grid grid-cols-12 gap-x-6 border-t border-rule pt-8">
          <h2 id="changes-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
            {t('quote.changes')}
          </h2>
          <div className="col-span-12 mt-4 max-w-prose space-y-8 md:col-span-9 md:mt-0">
            {q.canChangeGuests && (
              <form
                noValidate
                onSubmit={(e) => {
                  e.preventDefault()
                  const wanted = Number(guests ?? q.guests)
                  // Catering serves ten to three hundred; said here, in the guest's language, before asking.
                  if (!(Number.isInteger(wanted) && wanted >= 10 && wanted <= 300)) {
                    setGuestsProblem(true)
                    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('input[inputmode="numeric"][min="10"]')?.focus())
                    return
                  }
                  setGuestsProblem(false)
                  startAction()
                  if (wanted === q.guests) {
                    setSameCount(true)
                    return
                  }
                  setSameCount(false)
                  change.mutate(wanted, {
                    onSuccess: () => setGuests(null),
                  })
                }}
                className="space-y-3"
              >
                <p className="text-muted">{t('quote.changeRule')}</p>
                <div className="max-w-40">
                  <GuestField label={t('quote.guests')} error={guestsProblem ? t('quote.guestsRange') : serverFieldErrors(change.error, t).guests}>
                    {(id, describedBy, bad) => (
                      <input
                        id={id}
                        type="number"
                        inputMode="numeric"
                        min={10}
                        value={guests ?? String(q.guests)}
                        onChange={(e) => {
                          setGuests(e.target.value)
                          startAction()
                        }}
                        aria-describedby={describedBy}
                        aria-invalid={bad || undefined}
                        className={guestControl}
                      />
                    )}
                  </GuestField>
                </div>
                {change.isError && !serverFieldErrors(change.error, t).guests && <FormAlert>{problemMessage(change.error, t)}</FormAlert>}
                {sameCount && <p role="status">{t('quote.nothingChanged')}</p>}
                {change.isSuccess && !sameCount && (
                  <p id="guests-changed" role="status" tabIndex={-1} className="focus:outline-hidden">
                    {t('quote.changed', { number: change.data.version.number })}
                  </p>
                )}
                <button type="submit" disabled={change.isPending} className="rounded-sm border border-ink px-5 py-3 hover:bg-surface disabled:opacity-60">
                  {t('quote.updateGuests')}
                </button>
              </form>
            )}
            {q.canCancel && !confirmingCancel && (
              <button
                id="open-quote-cancel"
                type="button"
                onClick={() => {
                  startAction()
                  setConfirmingCancel(true)
                }}
                className="py-3 underline underline-offset-4"
              >
                {t('quote.cancel')}
              </button>
            )}
            {q.canCancel && confirmingCancel && (
              <div role="group" aria-labelledby="cancel-question" className="border-l-2 border-shu pl-4">
                <p id="cancel-question" tabIndex={-1} className="font-medium focus:outline-hidden">
                  {t('quote.cancelQuestion')}
                </p>
                {q.depositPaid.amount > 0 && <p className="mt-1 text-muted">{q.refundIfCancelled.amount > 0 ? t('quote.cancelRefund', { amount: money(q.refundIfCancelled) }) : t('quote.cancelForfeit', { amount: money(q.depositPaid) })}</p>}
                {cancel.isError && (
                  <div className="mt-2">
                    <FormAlert>{problemMessage(cancel.error, t)}</FormAlert>
                  </div>
                )}
                <div className="mt-4 flex flex-wrap gap-4">
                  <button type="button" onClick={() => cancel.isPending || cancel.mutate(undefined, { onSuccess: () => setConfirmingCancel(false) })} aria-disabled={cancel.isPending || undefined} className="rounded-sm bg-ink px-5 py-3 text-paper hover:opacity-90 aria-disabled:opacity-60">
                    {t('quote.cancelYes')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingCancel(false)
                      requestAnimationFrame(() => document.getElementById('open-quote-cancel')?.focus())
                    }}
                    className="py-3 underline underline-offset-4"
                  >
                    {t('quote.cancelNo')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </article>
  )
}
