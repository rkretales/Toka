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

  if (order.isPending)
    return (
      <p className="border-t border-rule pt-12 text-muted" aria-busy="true">
        {t('menu.loading')}
      </p>
    )
  if (order.isError)
    return (
      <p role="alert" className="border-t border-rule pt-12">
        {t('order.notFound')}
      </p>
    )

  const o = order.data
  const finished = ['completed', 'rejected', 'cancelled', 'expired'].includes(o.status)
  const shownSteps = steps.filter((s) => o.method === 'delivery' || s !== 'out-for-delivery')
  const reached = shownSteps.indexOf(o.status)

  return (
    <section aria-labelledby="track-title" className="grid grid-cols-12 gap-x-6 border-t border-rule pt-12 md:pt-16">
      <div className="col-span-12 md:col-span-4">
        <h1 id="track-title" className="font-serif text-g-2xl font-light">
          <WithReference text={(reference) => t('order.trackTitle', { reference })} reference={o.reference} />
        </h1>
        {!finished && <p className="mt-2 text-muted">{t('order.trackIntro')}</p>}
        <p className="tabular mt-6">
          {t('order.readyOn', { date: new Intl.DateTimeFormat(i18n.language === 'ja' ? 'ja-JP' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(`${o.date}T12:00:00`)), time: o.slotTime })}
        </p>
        <p className="mt-1 text-muted">{o.method === 'delivery' && o.address ? t('order.deliveryTo', { address: o.address }) : t('order.pickup')}</p>
      </div>
      <div className="col-span-12 mt-8 md:col-span-6 md:mt-0">
        <p role="status" className="font-serif text-g-xl">
          {t(`order.status.${o.status}`)}
        </p>
        {reached >= 0 && (
          <ol className="mt-6 space-y-2 border-l border-rule pl-4">
            {shownSteps.map((s, i) => (
              <li key={s} aria-current={i === reached ? 'step' : undefined} className={i === reached ? 'font-medium text-ink' : i < reached ? 'text-ink' : 'text-muted'}>
                <span aria-hidden="true" className={`mr-2 inline-block align-middle ${i === reached ? 'size-2.5' : 'size-2'}`} style={{ background: i <= reached ? 'var(--ink)' : 'var(--rule)' }} />
                {t(`order.status.${s}`)}
                {i === reached && <span className="ml-2 text-g-sm text-muted">{`(${t('order.now')})`}</span>}
              </li>
            ))}
          </ol>
        )}
        {o.status === 'rejected' && (
          <div className="mt-6 space-y-3">
            <p className="max-w-prose">{t('order.rejectedNote')}</p>
            <Link to="/order" className="inline-block rounded-sm border border-ink px-5 py-3 hover:bg-surface">
              {t('order.orderAgain')}
            </Link>
          </div>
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
            <div key={`${l.kind}-${l.name}`} className={`flex justify-between py-2 ${l.kind === 'dish' ? '' : 'text-muted'}`}>
              {/* A fee is a plain row; a dish shows its count and its name in the guest's language. */}
              <dt>{l.kind === 'dish' ? `${l.quantity} × ${l.names ? (i18n.language === 'ja' ? l.names.ja : l.names.en) : l.name}` : l.kind === 'delivery-fee' ? t('order.deliveryFee') : l.name}</dt>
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
