import { Link, useNavigate } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useId, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiProblem } from '../../app/api'
import { checkContact, focusFirstError, problemMessage, serverFieldErrors, type FieldErrors } from '../forms'
import { Calendar, CalendarSkeleton } from '../../app/Calendar'
import { formatMoney, todayIn } from '../../app/format'
import { allergens, type Allergen } from '../menu/allergens'
import { counterCannotServe, depositPerGuest, markJustBooked, partySizes, rememberPaymentFor, useAvailability, useCreateBooking, useJoinWaitlist, useOpenDays, useRestaurant, type Area } from './bookingApi'
import { FormAlert, GuestField, guestControl } from './GuestField'

const areas: Area[] = ['dining-room', 'counter', 'tatami-room']

/** One page, top to bottom: where, when, who. No wizard; everything a guest decides is visible at once. */
export function BookPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const create = useCreateBooking()
  const [area, setArea] = useState<Area>('dining-room')
  const [chosenDate, setDate] = useState('')
  const [partySize, setPartySize] = useState(2)
  const [time, setTime] = useState('')
  const [guest, setGuest] = useState({ name: '', email: '', phone: '' })
  const [occasion, setOccasion] = useState('')
  const [chosenAllergies, setChosenAllergies] = useState<Allergen[]>([])
  const [dietaryNotes, setDietaryNotes] = useState('')
  const [seatingPreference, setSeatingPreference] = useState('')
  const days = useOpenDays(area)
  // A date chosen for one Area is dropped when the guest switches to an Area that is closed that day.
  const date = days.data?.isOpen(chosenDate) ? chosenDate : ''
  const times = useAvailability(area, date, partySize)
  const restaurant = useRestaurant()
  const waitlist = useJoinWaitlist()
  const fullServices = [...new Set((times.data ?? []).map((o) => o.service))].filter((service) => !(times.data ?? []).some((o) => o.service === service && o.available))
  const timeLegendId = useId()
  const dateLabelId = useId()

  const deposit = depositPerGuest[area] * partySize
  const counterConflict = area === 'counter' && chosenAllergies.some((a) => counterCannotServe.includes(a))
  const language = i18n.language === 'ja' ? 'ja' : 'en'
  const money = (amount: number) => formatMoney({ amount, currency: restaurant.data?.currency ?? 'EUR' }, language)

  const chooseArea = (next: Area) => {
    setArea(next)
    setTime('')
    const sizes = partySizes[next]
    if (!sizes.includes(partySize)) setPartySize(sizes[0] === 1 ? 2 : sizes[0])
  }

  const form = useRef<HTMLFormElement>(null)
  const queryClient = useQueryClient()
  // The time chosen went to someone else while the guest was filling in the form.
  const [taken, setTaken] = useState(false)
  // Errors appear once the guest has tried to book, then update as they type.
  const [tried, setTried] = useState(false)
  const check = (): FieldErrors => {
    const errors: FieldErrors = {}
    if (date === '') errors.date = t('form.date')
    else if (time === '') errors.time = taken ? t('book.timeTaken') : t('form.time')
    return { ...errors, ...checkContact(guest, t, { phone: false }) }
  }
  // Joining the waitlist needs only the guest's name and email, so it checks only those.
  const [waitlistTried, setWaitlistTried] = useState(false)
  const contactErrors = () => checkContact(guest, t, { phone: false })
  const clientErrors = tried || taken ? check() : waitlistTried ? contactErrors() : {}

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    const errors = check()
    if (Object.keys(errors).length > 0) {
      focusFirstError(form.current, errors)
      return
    }
    create.mutate(
      { area, date, time, partySize, guest, language, occasion, allergies: chosenAllergies, dietaryNotes, seatingPreference, notes: '' },
      {
        onError: (error) => {
          if (error instanceof ApiProblem && error.code === 'booking.capacity_taken') {
            // Clear the time, fetch the times again and say so there, with focus on the times.
            setTime('')
            setTaken(true)
            void queryClient.invalidateQueries({ queryKey: ['availability'] })
            requestAnimationFrame(() => focusFirstError(form.current, { time: 'taken' }))
          }
        },
        onSuccess: (booking) => {
          if (booking.paymentId) {
            rememberPaymentFor(booking.paymentId, `/booking/${booking.manageToken}`)
            void navigate({ to: '/pay/$paymentId', params: { paymentId: booking.paymentId } })
          } else {
            markJustBooked(booking.manageToken)
            void navigate({ to: '/booking/$token', params: { token: booking.manageToken } })
          }
        },
      },
    )
  }

  const errors: FieldErrors = { ...serverFieldErrors(create.error, t), ...clientErrors }
  const invalid = Object.keys(clientErrors).length > 0
  const refusal = invalid ? t('form.check') : problemMessage(create.error, t)
  const timesByService = [...new Set((times.data ?? []).map((o) => o.service))].map((service) => ({ service, offers: (times.data ?? []).filter((o) => o.service === service) }))

  return (
    <div className="border-t border-rule pt-12 md:pt-16">
      <header className="grid grid-cols-12 gap-x-6">
        <h1 className="col-span-12 font-serif text-g-3xl font-light md:col-span-4">{t('book.title')}</h1>
        <div className="col-span-12 mt-4 max-w-prose space-y-3 leading-relaxed text-muted md:col-span-6 md:mt-3">
          <p>{t('book.intro')}</p>
          <p>
            {t('book.largeGroups')}{' '}
            <Link to="/catering" className="text-ink underline underline-offset-4">
              {t('book.largeGroupsLink')}
            </Link>
          </p>
        </div>
      </header>

      <form ref={form} onSubmit={submit} noValidate className="mt-12 grid grid-cols-12 gap-x-6 gap-y-12">
        <fieldset className="col-span-12 grid grid-cols-12 gap-x-6">
          <legend className="sr-only">{t('book.area')}</legend>
          <p aria-hidden="true" className="col-span-12 font-serif text-g-xl md:col-span-3">
            {t('book.area')}
          </p>
          <div className="col-span-12 mt-4 divide-y divide-rule border-y border-rule md:col-span-9 md:mt-0">
            {areas.map((option) => (
              <label key={option} className="flex cursor-pointer items-start gap-4 py-4">
                <input type="radio" name="area" value={option} checked={area === option} onChange={() => chooseArea(option)} className="mt-1.5 size-4" />
                <span>
                  <span className="block font-serif text-g-lg">{t(`book.areas.${option}.name`)}</span>
                  <span className="block text-g-sm text-muted">{t(`book.areas.${option}.note`)}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="col-span-12 grid grid-cols-12 gap-x-6">
          <legend className="sr-only">{t('book.time')}</legend>
          <p aria-hidden="true" className="col-span-12 font-serif text-g-xl md:col-span-3">
            {t('book.time')}
          </p>
          <div className="col-span-12 mt-4 space-y-6 md:col-span-9 md:mt-0">
            <div className="max-w-40">
              <GuestField label={t('book.guests')}>
                {(id) => (
                  <select
                    id={id}
                    value={partySize}
                    onChange={(e) => {
                      setPartySize(Number(e.target.value))
                      setTime('')
                    }}
                    className={guestControl}
                  >
                    {partySizes[area].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                )}
              </GuestField>
            </div>

            <div role="group" aria-labelledby={dateLabelId} aria-describedby={errors.date ? `${dateLabelId}-error` : undefined} data-field="date">
              <p id={dateLabelId} className="font-medium">
                {t('book.date')}
              </p>
              {errors.date && <FieldError id={`${dateLabelId}-error`}>{errors.date}</FieldError>}
              {days.data ? (
                <div className="mt-2">
                  <Calendar
                    key={area}
                    value={date}
                    min={days.data.from}
                    max={days.data.to}
                    isAvailable={days.data.isOpen}
                    today={restaurant.data ? todayIn(restaurant.data.timeZone) : undefined}
                    onChange={(next) => {
                      setDate(next)
                      setTime('')
                    }}
                  />
                </div>
              ) : days.isError ? (
                <p role="alert" className="mt-2 text-error">
                  {t('calendar.error')}
                </p>
              ) : (
                <div className="mt-2">
                  <CalendarSkeleton label={t('calendar.loading')} />
                </div>
              )}
            </div>

            {date === '' ? (
              <p className="text-muted">{t('book.chooseDate')}</p>
            ) : times.isPending ? (
              <div role="status" aria-busy="true" className="flex flex-wrap gap-2">
                <span className="sr-only">{t('book.loadingTimes')}</span>
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} aria-hidden="true" className="h-11 w-20 rounded-sm bg-surface" />
                ))}
              </div>
            ) : times.data?.length ? (
              <div role="radiogroup" aria-labelledby={timeLegendId} aria-describedby={errors.time ? `${timeLegendId}-error` : undefined} data-field="time" className="space-y-4">
                <p id={timeLegendId} className="sr-only">
                  {t('book.time')}
                </p>
                {errors.time && <FieldError id={`${timeLegendId}-error`}>{errors.time}</FieldError>}
                {timesByService.map(({ service, offers }) => (
                <div key={service}>
                {timesByService.length > 1 && <p className="mb-2 text-g-sm text-muted">{t(`book.serviceTitle.${service}`)}</p>}
                <div className="flex flex-wrap gap-2">
                  {offers.map((offer) => (
                    <label
                      key={offer.time}
                      className="tabular relative inline-flex min-h-11 min-w-20 cursor-pointer flex-col items-center justify-center rounded-sm border border-field-edge px-3 py-1.5 has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-disabled:cursor-not-allowed has-disabled:text-muted has-disabled:line-through has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[var(--shu)]"
                    >
                      <input type="radio" name="time" value={offer.time} checked={time === offer.time} disabled={!offer.available} onChange={() => {
                        setTime(offer.time)
                        setTaken(false)
                      }} className="sr-only" />
                      {offer.time}
                      {offer.seatsLeft !== null && offer.available && <span className="text-g-sm opacity-80">{t('book.seatsLeft', { count: offer.seatsLeft })}</span>}
                    </label>
                  ))}
                </div>
                </div>
                ))}
              </div>
            ) : (
              <p className="text-muted">{t('book.noTimes')}</p>
            )}

            {date !== '' && fullServices.length > 0 && (
              <div className="max-w-prose space-y-3 border-l-2 border-rule pl-4">
                {!waitlist.isSuccess && <p className="text-muted">{t('book.waitlistIntro')}</p>}
                {waitlist.isSuccess ? (
                  <p id="waitlisted" role="status" tabIndex={-1} className="font-medium focus:outline-hidden">
                    {t('book.waitlisted')}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-3">
                    {fullServices.map((service) => (
                      <button
                        key={service}
                        type="button"
                        disabled={waitlist.isPending}
                        onClick={() => {
                          const missing = contactErrors()
                          if (Object.keys(missing).length > 0) {
                            setWaitlistTried(true)
                            requestAnimationFrame(() => focusFirstError(form.current, missing))
                            return
                          }
                          waitlist.mutate({ date, service, area, partySize, name: guest.name, email: guest.email, phone: guest.phone }, { onSuccess: () => requestAnimationFrame(() => document.getElementById('waitlisted')?.focus()) })
                        }}
                        className="rounded-sm border border-ink px-4 py-2 hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {t('book.waitlistJoin', { service: t(`book.service.${service}`) })}
                      </button>
                    ))}
                  </div>
                )}
                {waitlist.isError && <FormAlert>{problemMessage(waitlist.error, t)}</FormAlert>}
              </div>
            )}
          </div>
        </fieldset>

        <fieldset className="col-span-12 grid grid-cols-12 gap-x-6">
          <legend className="sr-only">{t('book.details')}</legend>
          <p aria-hidden="true" className="col-span-12 font-serif text-g-xl md:col-span-3">
            {t('book.details')}
          </p>
          <div className="col-span-12 mt-4 grid max-w-xl gap-5 md:col-span-9 md:mt-0">
            <GuestField label={t('book.name')} name="guest.name" error={errors['guest.name']}>
              {(id, describedBy, bad) => <input id={id} autoComplete="name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />}
            </GuestField>
            <GuestField label={t('book.email')} name="guest.email" error={errors['guest.email']}>
              {(id, describedBy, bad) => (
                <input id={id} type="email" autoComplete="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />
              )}
            </GuestField>
            <GuestField label={t('book.phone')} name="guest.phone" optional hint={t('book.phoneHint')} error={errors['guest.phone']}>
              {(id, describedBy, bad) => (
                <input id={id} type="tel" autoComplete="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} aria-describedby={describedBy} aria-invalid={bad || undefined} className={guestControl} />
              )}
            </GuestField>
            <GuestField label={t('book.occasion')} optional hint={t('book.occasionHint')}>
              {(id, describedBy) => <input id={id} value={occasion} onChange={(e) => setOccasion(e.target.value)} aria-describedby={describedBy} className={guestControl} />}
            </GuestField>

            <fieldset>
              <legend className="font-medium">{t('book.allergies')}</legend>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-g-sm sm:grid-cols-3">
                {allergens.map((allergen) => (
                  <label key={allergen} className="inline-flex min-h-6 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={chosenAllergies.includes(allergen)}
                      onChange={() => setChosenAllergies(chosenAllergies.includes(allergen) ? chosenAllergies.filter((a) => a !== allergen) : [...chosenAllergies, allergen])}
                      className="size-4"
                    />
                    {t(`allergen.${allergen}`)}
                  </label>
                ))}
              </div>
            </fieldset>
            <GuestField label={t('book.dietaryNotes')} optional>
              {(id) => <textarea id={id} rows={2} value={dietaryNotes} onChange={(e) => setDietaryNotes(e.target.value)} className={`${guestControl} h-auto py-2`} />}
            </GuestField>
            <GuestField label={t('book.seating')} optional>
              {(id) => <input id={id} value={seatingPreference} onChange={(e) => setSeatingPreference(e.target.value)} className={guestControl} />}
            </GuestField>
          </div>
        </fieldset>

        <div className="col-span-12 grid grid-cols-12 gap-x-6 border-t border-rule pt-8">
          <div className="col-span-12 space-y-4 md:col-span-9 md:col-start-4">
            {counterConflict && <FormAlert focus={false}>{t('book.counterAllergy')}</FormAlert>}
            {!counterConflict && refusal && <FormAlert>{refusal}</FormAlert>}
            {deposit > 0 && <p className="max-w-prose text-muted">{t('book.deposit', { amount: money(deposit) })}</p>}
            <button
              type="submit"
              disabled={counterConflict || create.isPending}
              className="rounded-sm bg-shu px-6 py-3 text-shu-fg hover:opacity-90 disabled:cursor-not-allowed disabled:bg-rule disabled:text-muted"
            >
              {create.isPending ? t('book.booking') : deposit > 0 ? t('book.submitWithDeposit') : t('book.submit')}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}

/** An error under a group of choices (the calendar, the times), with its icon. */
function FieldError({ id, children }: { id: string; children: string }) {
  return (
    <p id={id} className="mt-1 flex items-start gap-1.5 text-g-sm text-error">
      <CircleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="mt-0.5 shrink-0" />
      {children}
    </p>
  )
}
