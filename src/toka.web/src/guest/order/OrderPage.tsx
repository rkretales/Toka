import { useNavigate } from '@tanstack/react-router'
import { CircleAlert, Clock, Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { TFunction } from 'i18next'
import { useTranslation } from 'react-i18next'
import { ApiProblem } from '../../app/api'
import { checkContact, focusFirstError, problemMessage, serverFieldErrors, type FieldErrors } from '../forms'
import { formatMoney, todayIn } from '../../app/format'
import { addDays, formatDate, weekdayOf } from '../../app/dates'
import { useLocalized } from '../../app/useLocalized'
import { rememberPaymentFor, useRestaurant } from '../booking/bookingApi'
import { FormAlert, GuestField, guestControl } from '../booking/GuestField'
import { usePublicMenu } from '../menu/menuApi'
import { useBasketQuote, useSlots, useSubmitOrder, type Method, type PricedBasket } from './orderApi'

/**
 * The basket outlives a reload, so a guest who fills it before opening can order when it opens:
 * kept in this browser for a day and a half, and cleared once the order is placed.
 */
const basketKey = 'toka:basket'
const basketKeepsFor = 36 * 60 * 60 * 1000

function savedBasket(): Record<string, number> {
  try {
    const saved = JSON.parse(localStorage.getItem(basketKey) ?? 'null') as { savedAt: number; quantities: Record<string, number> } | null
    return saved && Date.now() - saved.savedAt < basketKeepsFor ? saved.quantities : {}
  } catch {
    return {}
  }
}

function saveBasket(quantities: Record<string, number>) {
  try {
    if (Object.values(quantities).some((q) => q > 0)) localStorage.setItem(basketKey, JSON.stringify({ savedAt: Date.now(), quantities }))
    else localStorage.removeItem(basketKey)
  } catch {
    // Without storage the basket simply lasts as long as the page.
  }
}

/**
 * Orders are taken for the same evening (delivery and takeaway from 17:00), from midnight until the
 * last slot, Tuesday to Sunday; Monday is closed.
 */
const closedWeekday = 0 // Monday, Monday-first

/** When ordering next opens, once it is closed for today, in words: tomorrow, or the weekday. */
function nextOpening(today: string, language: 'en' | 'ja', t: TFunction) {
  let day = addDays(today, 1)
  if (weekdayOf(day) === closedWeekday) day = addDays(day, 1)
  if (day === addDays(today, 1)) return t('order.opens.tomorrow')
  return t('order.opens.on', { day: formatDate(day, language === 'ja' ? 'ja-JP' : 'en-IE', { weekday: 'long' }) })
}

/** Menu on the left, basket and checkout on the right: one page, no wizard. */
export function OrderPage() {
  const { t, i18n } = useTranslation()
  const { primary } = useLocalized()
  const navigate = useNavigate()
  const menu = usePublicMenu('online')
  const restaurant = useRestaurant()
  const [quantities, setQuantities] = useState<Record<string, number>>(savedBasket)
  useEffect(() => saveBasket(quantities), [quantities])
  const [method, setMethod] = useState<Method>('delivery')
  const [address, setAddress] = useState({ street: '', postcode: '' })
  const [slot, setSlot] = useState('asap')
  const [guest, setGuest] = useState({ name: '', email: '', phone: '' })
  const [notes, setNotes] = useState('')
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const submit = useSubmitOrder()
  // One key per distinct order: a retry of the same order reuses it, a changed order gets a new one.
  const idempotency = useRef<{ fingerprint: string; key: string } | null>(null)

  const language = i18n.language === 'ja' ? 'ja' : 'en'
  const items = Object.entries(quantities).filter(([, q]) => q > 0).map(([dishId, quantity]) => ({ dishId, quantity }))
  const quote = useBasketQuote(method, method === 'delivery' ? address.postcode : '', items)
  const date = restaurant.data ? todayIn(restaurant.data.timeZone) : ''
  const slots = useSlots(date, method)
  const money = (amount: number) => formatMoney({ amount, currency: restaurant.data?.currency ?? 'EUR' }, language)
  const change = (dishId: string, by: number) => setQuantities((current) => ({ ...current, [dishId]: Math.max(0, (current[dishId] ?? 0) + by) }))

  const basket = quote.data
  // The server's price is for an earlier basket (or not here yet): the lines show at once, the total waits.
  // Try again keeps the message (and its button, now busy) on the page while it works, so focus has
  // somewhere to stay; then focus goes on to the total, or back to Try again if it failed again.
  const [retrying, setRetrying] = useState(false)
  // A new object each time, so each retry's outcome moves focus once it is drawn.
  const [retried, setRetried] = useState<{ priced: boolean } | null>(null)
  useEffect(() => {
    if (retried) document.getElementById(retried.priced ? 'order-total' : 'price-retry')?.focus()
  }, [retried])
  const retry = () => {
    if (retrying) return
    setRetrying(true)
    void quote.refetch().then((result) => {
      setRetrying(false)
      setRetried({ priced: !result.isError })
    })
  }
  const priceFailed = items.length > 0 && (quote.isError || retrying)
  const pricing = items.length > 0 && !priceFailed && (!basket || quote.isPlaceholderData)
  // Priced for this very basket: only then is a total shown, or an order sent.
  const priced = basket && !pricing && !priceFailed ? basket : undefined
  // A time that filled while the guest was choosing is said at the time, where focus goes.
  const slotFull = submit.error instanceof ApiProblem && submit.error.code === 'order.slot_full'
  // The basket's lines come from what the guest chose, named as the menu above names them; each line's
  // amount is the server's once it has priced this basket, and the menu price until then.
  const dishes = (menu.data?.sections ?? []).flatMap((section) => section.dishes)
  const lines = items.flatMap(({ dishId, quantity }) => {
    const dish = dishes.find((d) => d.id === dishId)
    const priced = pricing ? undefined : basket?.lines.find((l) => l.kind === 'Dish' && l.dishId === dishId)
    const name = dish ? primary(dish.name) : priced?.name
    const gross = priced?.gross ?? (dish ? { amount: dish.grossPrice.amount * quantity, currency: dish.grossPrice.currency } : undefined)
    return name && gross ? [{ dishId, quantity, name, gross }] : []
  })
  const pendingTotal = <span className="font-normal text-muted">{t('order.pricing')}</span>
  const form = useRef<HTMLFormElement>(null)
  const [tried, setTried] = useState(false)
  const count = items.reduce((sum, item) => sum + item.quantity, 0)
  const basketInView = useInView('basket')
  const bar = useRef<HTMLDivElement>(null)
  const barShown = count > 0 && !basketInView
  useEffect(() => {
    if (!barShown) return
    const root = document.documentElement
    const before = root.style.scrollPaddingBottom
    root.style.scrollPaddingBottom = `${(bar.current?.getBoundingClientRect().height ?? 80) + 16}px`
    return () => {
      root.style.scrollPaddingBottom = before
    }
  }, [barShown])
  const available = (slots.data ?? []).filter((s) => s.available)
  const changed = submit.error instanceof ApiProblem && submit.error.code === 'order.basket_changed' ? (submit.error.extensions.basket as PricedBasket | undefined) : undefined
  // Problems about the address wait until the guest has finished the postcode (left the field, or tried to order),
  // and then sit under the postcode rather than in the list at the foot of the form.
  const addressProblems = ['order.unknown_postcode', 'order.out_of_area', 'order.below_minimum']
  const [postcodeDone, setPostcodeDone] = useState(false)
  const judgeAddress = method === 'delivery' && address.postcode.trim() !== '' && (postcodeDone || tried)
  const addressProblem = judgeAddress ? (basket?.problems ?? []).find((p) => addressProblems.includes(p.code)) : undefined
  const postcodeKnown = judgeAddress && !(basket?.problems ?? []).some((p) => p.code === 'order.unknown_postcode' || p.code === 'order.out_of_area')
  const blocking = (basket?.problems ?? []).filter((p) => !addressProblems.includes(p.code))
  // Ordering is for the same evening: before opening, after the last slot and on closed days there is nothing to choose.
  const closed = slots.isSuccess && available.length === 0

  const check = (): FieldErrors => {
    const errors: FieldErrors = {}
    if (items.length === 0) errors.items = t('form.basket')
    if (method === 'delivery') {
      if (address.street.trim() === '') errors.street = t('form.street')
      if (address.postcode.trim() === '') errors.postcode = t('form.postcode')
    }
    Object.assign(errors, checkContact(guest, t, { phone: true }))
    if (basket?.requiresAgeCheck && !ageConfirmed) errors.ageConfirmed = t('form.age')
    return errors
  }
  const clientErrors = tried ? check() : {}
  const errors: FieldErrors = { ...serverFieldErrors(submit.error, t), ...clientErrors }

  const basketProblem = (p: { code: string; message: string }) => (language === 'en' || !i18n.exists(`problem.${p.code}`) ? p.message : t(`problem.${p.code}`))

  // A refused order: focus goes to what went wrong, once it is drawn: the time when it filled, a field
  // the server named, or the message.
  useEffect(() => {
    const error = submit.error
    if (!error) return
    const fields = serverFieldErrors(error, t)
    if (error instanceof ApiProblem && error.code === 'order.slot_full') document.querySelector<HTMLElement>('[data-order-slot]')?.focus()
    else if (Object.keys(fields).length > 0) focusFirstError(form.current, fields)
    else document.getElementById('order-problem')?.focus()
  }, [submit.error, t])

  const placeOrder = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    const problems = check()
    if (Object.keys(problems).length > 0) {
      focusFirstError(form.current, problems)
      return
    }
    // Sent only against the price of this very basket, never one still being worked out.
    if (priceFailed) {
      document.getElementById('price-failed')?.focus()
      return
    }
    if (!priced || submit.isPending || blocking.length > 0 || addressProblem || closed) return
    const order = {
      method,
      date,
      slot,
      items,
      expectedTotal: priced.total.amount,
      guest,
      street: address.street,
      postcode: address.postcode,
      ageConfirmed,
      notes,
      language,
    } as const
    const fingerprint = JSON.stringify(order)
    if (idempotency.current?.fingerprint !== fingerprint) idempotency.current = { fingerprint, key: crypto.randomUUID() }
    submit.mutate(
      { key: idempotency.current.key, order },
      {
        onSuccess: (placed) => {
          saveBasket({})
          if (placed.trackingToken && placed.paymentId) {
            rememberPaymentFor(placed.paymentId, `/order/${placed.trackingToken}`)
            void navigate({ to: '/pay/$paymentId', params: { paymentId: placed.paymentId } })
          }
        },
        onError: () => void quote.refetch(),
      },
    )
  }

  return (
    <div className={`border-t border-rule pt-12 md:pt-16 ${count > 0 ? 'pb-20 lg:pb-0' : ''}`}>
      <header className="grid grid-cols-12 gap-x-6">
        <h1 className="col-span-12 font-serif text-g-3xl font-light md:col-span-5">{t('order.title')}</h1>
        <p className="col-span-12 mt-4 max-w-prose leading-relaxed text-muted md:col-span-6 md:mt-3">{t('order.intro')}</p>
      </header>

      {closed && (
        <section aria-labelledby="closed-title" className="mt-10 flex items-start gap-3 border-y border-rule py-5">
          <Clock size={20} strokeWidth={1.5} aria-hidden="true" className="mt-1 shrink-0 text-muted" />
          <div>
            <h2 id="closed-title" className="font-serif text-g-lg">
              {t('order.closedTitle')}
            </h2>
            <p className="mt-1 max-w-prose text-muted">{t('order.closedBody', { when: date ? nextOpening(date, language, t) : '' })}</p>
          </div>
        </section>
      )}

      <div className="mt-12 grid grid-cols-12 gap-x-6 gap-y-12">
        <section aria-label={t('menu.title')} className="col-span-12 space-y-10 lg:col-span-7">
          {(menu.data?.sections ?? []).map((section) => (
            <section key={section.id} aria-label={primary(section.name)}>
              <h2 className="font-serif text-g-xl">{primary(section.name)}</h2>
              <ul className="mt-3 divide-y divide-rule border-y border-rule">
                {section.dishes.map((dish) => (
                  // On a narrow phone the name takes a line of its own, with price and count beneath it, so a
                  // dish name is never squeezed into a column a few characters wide.
                  <li key={dish.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                    <span className="min-w-0 flex-1 max-[26rem]:basis-full">
                      <span className="block font-serif">{primary(dish.name)}</span>
                      {dish.allergens.length > 0 && (
                        <span className="block text-g-sm text-muted">{t('menu.contains', { list: dish.allergens.map((a) => (language === 'ja' ? t(`allergen.${a}`) : t(`allergen.${a}`).toLowerCase())).join(language === 'ja' ? '、' : ', ') })}</span>
                      )}
                    </span>
                    <span className="tabular max-[26rem]:mr-auto">{formatMoney(dish.grossPrice, language)}</span>
                    {dish.soldOut ? (
                      <span className="text-g-sm text-muted">{t('order.soldOut')}</span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <button type="button" aria-label={t('order.remove', { name: primary(dish.name) })} disabled={!quantities[dish.id]} onClick={() => change(dish.id, -1)} className="grid size-9 place-items-center rounded-sm border border-field-edge disabled:opacity-40">
                          <Minus size={16} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                        <span className="tabular w-5 text-center">{quantities[dish.id] ?? 0}</span>
                        <button type="button" aria-label={t('order.add', { name: primary(dish.name) })} onClick={() => change(dish.id, 1)} className="grid size-9 place-items-center rounded-sm border border-ink">
                          <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                        </button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>

        {/* From lg the basket stays in view beside the menu; taller than the window, it scrolls inside with the button pinned at its foot. */}
        <form ref={form} id="basket" onSubmit={placeOrder} noValidate aria-labelledby="basket-title" className="col-span-12 scroll-mt-6 space-y-6 lg:sticky lg:top-8 lg:col-span-5 lg:max-h-[calc(100dvh-4rem)] lg:scroll-pb-36 lg:self-start lg:overflow-y-auto lg:pr-1">
          <h2 id="basket-title" tabIndex={-1} className="font-serif text-g-xl focus:outline-hidden">
            {t('order.basket')}
          </h2>
          {lines.length === 0 ? (
            // Focusable, so an order sent with nothing in it brings the guest back here from far down the page.
            <p data-field="items" tabIndex={-1} className={errors.items ? 'flex items-start gap-1.5 text-error focus:outline-hidden' : 'text-muted focus:outline-hidden'}>
              {errors.items && <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="mt-1 shrink-0" />}
              {errors.items ?? t('order.empty')}
            </p>
          ) : (
            <dl className="tabular divide-y divide-rule border-y border-rule">
              {lines.map((l) => (
                <div key={l.dishId} className="flex justify-between py-2">
                  <dt>
                    {l.quantity} × {l.name}
                  </dt>
                  <dd>{formatMoney(l.gross, language)}</dd>
                </div>
              ))}
              <div className="flex justify-between py-2 text-muted">
                <dt>{t('order.deliveryFee')}</dt>
                <dd>{method !== 'delivery' ? '—' : !postcodeKnown ? t('order.feeByPostcode') : pricing || !basket ? '…' : basket.deliveryFee.amount === 0 ? t('order.free') : formatMoney(basket.deliveryFee, language)}</dd>
              </div>
              <div id="order-total" tabIndex={-1} className="flex justify-between py-2 font-medium focus:outline-hidden">
                <dt>{method === 'delivery' && !postcodeKnown ? t('order.totalBeforeDelivery') : t('order.total')}</dt>
                <dd data-total aria-live="polite">{priced ? formatMoney(priced.total, language) : priceFailed ? '—' : pendingTotal}</dd>
              </div>
            </dl>
          )}
          {priceFailed && (
            <p id="price-failed" role="alert" tabIndex={-1} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-error focus:outline-hidden">
              <span className="inline-flex items-start gap-1.5">
                <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="mt-1 shrink-0" />
                {t('order.priceFailed')}
              </span>
              <button type="button" id="price-retry" onClick={retry} aria-disabled={retrying || undefined} className="py-2 text-ink underline underline-offset-4 aria-disabled:no-underline aria-disabled:opacity-60">
                {retrying ? t('order.retrying') : t('order.retry')}
              </button>
            </p>
          )}

          <fieldset>
            <legend className="font-medium">{t('order.method')}</legend>
            <div className="mt-2 flex gap-6">
              {(['delivery', 'takeaway'] as const).map((m) => (
                <label key={m} className="inline-flex min-h-6 items-center gap-2">
                  <input type="radio" name="method" checked={method === m} onChange={() => setMethod(m)} className="size-4" />
                  {t(`order.${m}`)}
                </label>
              ))}
            </div>
          </fieldset>

          {method === 'delivery' && (
            <div className="grid grid-cols-[1fr_8rem] items-start gap-4">
              <GuestField label={t('order.street')} name="street" error={errors.street}>
                {(id, describedBy, bad) => <input id={id} autoComplete="street-address" value={address.street} onChange={(e) => setAddress({ ...address, street: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
              </GuestField>
              <GuestField label={t('order.postcode')} name="postcode" error={errors.postcode ?? (addressProblem ? basketProblem(addressProblem) : undefined)}>
                {(id, describedBy, bad) => (
                  <input
                    id={id}
                    autoComplete="postal-code"
                    value={address.postcode}
                    onChange={(e) => {
                      setAddress({ ...address, postcode: e.target.value })
                      setPostcodeDone(false)
                    }}
                    onBlur={() => setPostcodeDone(true)}
                    aria-describedby={describedBy}
                    aria-invalid={bad || undefined}
                    className={guestControl}
                  />
                )}
              </GuestField>
            </div>
          )}
          {basket?.minimumOrder && <p className="text-g-sm text-muted">{t('order.minimum', { amount: formatMoney(basket.minimumOrder, language) })}</p>}

          <GuestField label={method === 'delivery' ? t('order.deliveredAround') : t('order.readyAt')} error={slotFull ? (problemMessage(submit.error, t) ?? undefined) : undefined}>
            {(id, describedBy, bad) =>
              closed ? (
                <p id={id} className="mt-1 text-muted">
                  {t('order.closedTitle')}
                </p>
              ) : (
                <select
                  id={id}
                  data-order-slot
                  value={slot}
                  onChange={(e) => {
                    setSlot(e.target.value)
                    if (slotFull) submit.reset()
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={bad || undefined}
                  className={guestControl}
                >
                  <option value="asap">{t('order.asap')}</option>
                  {available.map((s) => (
                    <option key={s.time} value={s.time}>
                      {s.time}
                    </option>
                  ))}
                </select>
              )
            }
          </GuestField>

          <fieldset className="space-y-4">
            <legend className="font-medium">{t('order.details')}</legend>
            <GuestField label={t('order.name')} name="guest.name" error={errors['guest.name']}>
              {(id, describedBy, bad) => <input id={id} autoComplete="name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
            </GuestField>
            <GuestField label={t('order.email')} name="guest.email" error={errors['guest.email']}>
              {(id, describedBy, bad) => <input id={id} type="email" autoComplete="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
            </GuestField>
            <GuestField label={t('order.phone')} name="guest.phone" hint={t('order.phoneHint')} error={errors['guest.phone']}>
              {(id, describedBy, bad) => <input id={id} type="tel" autoComplete="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
            </GuestField>
            <GuestField label={t('order.notes')} optional>{(id) => <input id={id} value={notes} onChange={(e) => setNotes(e.target.value)} className={guestControl} />}</GuestField>
          </fieldset>

          {basket?.requiresAgeCheck && (
            <div data-field="ageConfirmed">
              <label className="flex items-start gap-3">
                <input type="checkbox" checked={ageConfirmed} onChange={(e) => setAgeConfirmed(e.target.checked)} aria-invalid={errors.ageConfirmed ? true : undefined} aria-describedby={errors.ageConfirmed ? 'age-error' : undefined} className="mt-1 size-4" />
                <span>{t('order.age')}</span>
              </label>
              {errors.ageConfirmed && (
                <p id="age-error" className="mt-1 pl-7 text-g-sm text-error">
                  {errors.ageConfirmed}
                </p>
              )}
            </div>
          )}

          <div className="space-y-3 bg-paper pt-2 pb-1 lg:sticky lg:bottom-0">
            {Object.keys(clientErrors).length > 0 ? (
              <FormAlert>{t('form.check')}</FormAlert>
            ) : (
              (blocking.length > 0 || (submit.isError && !slotFull)) && (
                <div id="order-problem" role="alert" tabIndex={-1} className="space-y-1 text-error focus:outline-hidden">
                  {blocking.map((p) => (
                    <p key={`${p.code}${p.dishId ?? ''}`}>{basketProblem(p)}</p>
                  ))}
                  {submit.isError && !slotFull && <p>{problemMessage(submit.error, t)}</p>}
                  {changed && <p>{t('order.changed', { amount: money(changed.total.amount) })}</p>}
                </div>
              )
            )}
            {/* Busy, not disabled, while sending, so focus stays here until it moves to what went wrong. */}
            <button
              type="submit"
              disabled={closed}
              aria-disabled={submit.isPending || undefined}
              aria-busy={submit.isPending || undefined}
              aria-describedby={closed ? 'closed-title' : undefined}
              className="w-full rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:bg-rule disabled:text-muted aria-disabled:opacity-60"
            >
              {closed
                ? t('order.opensAt', { when: nextOpening(date, language, t) })
                : submit.isPending
                  ? t('order.sending')
                  : priced
                  ? t('order.submit', { amount: formatMoney(priced.total, language) })
                  : t('order.submitNoTotal')}
            </button>
          </div>
        </form>
      </div>

      {/* Below lg the basket sits under the whole menu: keep the total, and the way to it, in reach. */}
      {barShown && (
        <div ref={bar} className="fixed inset-x-0 bottom-0 z-10 border-t border-rule bg-paper/95 px-6 py-3 backdrop-blur-sm lg:hidden">
          <a
            href="#basket"
            onClick={(event) => {
              event.preventDefault()
              const heading = document.getElementById('basket-title')
              heading?.scrollIntoView?.({ block: 'start' })
              heading?.focus({ preventScroll: true })
            }}
            className="mx-auto flex max-w-6xl items-center justify-between gap-4 rounded-sm bg-shu px-4 py-3 text-shu-fg hover:opacity-90">
            <span className="tabular">
              {t('order.items', { count })}
              {priced && ` · ${formatMoney(priced.total, language)}`}
            </span>
            <span className="font-medium">{t('order.review')}</span>
          </a>
        </div>
      )}
    </div>
  )
}

/** Whether the element with this id is on screen; false where the browser cannot tell. */
function useInView(id: string) {
  const [inView, setInView] = useState(false)
  useEffect(() => {
    const element = document.getElementById(id)
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.1 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [id])
  return inView
}
