import { Link } from '@tanstack/react-router'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney } from '../../app/format'
import { subscribeOrder } from '../../app/live'
import { rememberPaymentFor } from '../booking/bookingApi'
import { WithReference } from '../Titled'
import { useTrackedOrder } from './orderApi'

const steps = ['placed', 'accepted', 'preparing', 'ready', 'out-for-delivery', 'completed']

/** The guest's order, updated live as the kitchen moves it along (R37). */
export function TrackOrderPage({ token }: { token: string }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const order = useTrackedOrder(token)
  useEffect(() => subscribeOrder(token, () => void queryClient.invalidateQueries({ queryKey: ['order', token] })), [token, queryClient])

  if (order.isPending) return <p className="border-t border-rule pt-12 text-muted">…</p>
  if (order.isError) return <p role="alert" className="border-t border-rule pt-12">{t('manage.notFound')}</p>

  const o = order.data
  const shownSteps = steps.filter((s) => o.method === 'delivery' || s !== 'out-for-delivery')
  const reached = shownSteps.indexOf(o.status)

  return (
    <section aria-labelledby="track-title" className="grid grid-cols-12 gap-x-6 border-t border-rule pt-12 md:pt-16">
      <div className="col-span-12 md:col-span-4">
        <h1 id="track-title" className="font-serif text-g-2xl font-light">
          <WithReference text={(reference) => t('order.trackTitle', { reference })} reference={o.reference} />
        </h1>
        <p className="mt-2 text-muted">{t('order.trackIntro')}</p>
        <p className="tabular mt-6">{t('order.readyFor', { time: o.slotTime })}</p>
      </div>
      <div className="col-span-12 mt-8 md:col-span-6 md:mt-0">
        <p role="status" className="font-serif text-g-xl">
          {t(`order.status.${o.status}`)}
        </p>
        {reached >= 0 && (
          <ol className="mt-6 space-y-2 border-l border-rule pl-4">
            {shownSteps.map((s, i) => (
              <li key={s} className={i <= reached ? 'text-ink' : 'text-muted'}>
                <span aria-hidden="true" className="mr-2 inline-block size-2 align-middle" style={{ background: i <= reached ? 'var(--ink)' : 'var(--rule)' }} />
                {t(`order.status.${s}`)}
                {i === reached && <span className="sr-only"> (now)</span>}
              </li>
            ))}
          </ol>
        )}
        {o.status === 'pending-payment' && o.paymentId && (
          <p className="mt-6">
            <Link to="/pay/$paymentId" params={{ paymentId: o.paymentId }} onClick={() => rememberPaymentFor(o.paymentId!, `/order/${token}`)} className="inline-block rounded-sm bg-shu px-5 py-3 text-shu-fg">
              {t('order.pay')}
            </Link>
          </p>
        )}
        <dl className="tabular mt-8 divide-y divide-rule border-y border-rule">
          {o.lines.map((l) => (
            <div key={l.name} className="flex justify-between py-2">
              <dt>
                {l.quantity} × {l.name}
              </dt>
              <dd>{formatMoney(l.gross, i18n.language)}</dd>
            </div>
          ))}
          <div className="flex justify-between py-2 font-medium">
            <dt>{t('order.total')}</dt>
            <dd>{formatMoney(o.total, i18n.language)}</dd>
          </div>
        </dl>
      </div>
    </section>
  )
}
