import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CircleAlert, Phone } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import i18n from '../../app/i18n'
import { api, ApiProblem, fieldErrorsOf } from '../../app/api'
import { allergens, type Allergen } from '../../guest/menu/allergens'
import { formatDate, weekdayOf } from '../../app/dates'
import { useAvailability, useCreateBooking, useOpenDays, type Area } from '../../guest/booking/bookingApi'
import { tagLabels } from '../guests/guestsApi'
import { useServesOn, type WaitlistEntry } from './floorApi'
import { staffProblem } from '../ui/problems'
import { DateInput, FormAlert, TextField } from '../ui/fields'
import { PanelFoot } from '../ui/SidePanel'

/** The staff app is in English whatever language the guest site was last left in. */
const english = i18n.getFixedT('en')

/**
 * A host takes a booking by phone, for any day, with what the caller says about allergies and the
 * evening, so it reaches the floor and the kitchen like an online booking. Staff may book inside
 * the online cutoff and seat up to 12 in the dining room; the API warns, rather than refuses, when
 * the caller already has a booking that day (R24).
 */
export function PhoneBookingForm({ date: floorDate, from, onBooked }: { date: string; from?: WaitlistEntry; onBooked: (message: string) => void }) {
  const queryClient = useQueryClient()
  const create = useCreateBooking()
  // From the waitlist, the guest's party, room and details are already known.
  const [area, setArea] = useState<Area>((from?.area as Area | undefined) ?? 'dining-room')
  const [partySize, setPartySize] = useState(from?.partySize ?? 2)
  const [time, setTime] = useState('')
  const [guest, setGuest] = useState({ name: from?.name ?? '', email: from?.email ?? '', phone: from?.phone ?? '' })
  const [chosenAllergies, setChosenAllergies] = useState<Allergen[]>([])
  const [dietaryNotes, setDietaryNotes] = useState('')
  const [notes, setNotes] = useState('')

  // The floor's day, unless the restaurant is closed then: the next day it is open.
  const [picked, setPicked] = useState<string | null>(null)
  const servesOnFloorDay = useServesOn(area, floorDate)
  const openDays = useOpenDays(area)
  const nextOpenDay = openDays.data?.open.find((day) => day > floorDate)
  const floorDayClosed = servesOnFloorDay.data === false
  const date = picked ?? (floorDayClosed && nextOpenDay ? nextOpenDay : floorDate)
  // Until the default is known, no times are asked for, so a closed floor day never flashes up as closed.
  const settled = picked !== null || !servesOnFloorDay.isPending
  const times = useAvailability(area, settled ? date : '', partySize)
  const closedOn = (day: string) => {
    // A weekday that is never open is a weekly closing day; any other closed day is a one-off.
    const weekly = openDays.data && !openDays.data.open.some((open) => weekdayOf(open) === weekdayOf(day))
    return weekly ? `Closed on ${formatDate(day, 'en-IE', { weekday: 'long' })}s` : `Closed on ${formatDate(day, 'en-IE', { weekday: 'long', day: 'numeric', month: 'long' })}`
  }
  const [lookupEmail, setLookupEmail] = useState(from?.email ?? '')
  // R29: when the caller is known, their allergies and preferences come with the booking.
  const known = useQuery({
    queryKey: ['staff', 'guest-lookup', lookupEmail],
    queryFn: () => api<{ name: string; tags: string[]; allergies: string[]; preferences: string; visits: number }>(`/api/staff/guests/lookup?email=${encodeURIComponent(lookupEmail)}`),
    enabled: lookupEmail.includes('@'),
    retry: false,
  })
  const offered = (times.data ?? []).filter((t) => t.available)
  const chosenTime = offered.some((t) => t.time === time) ? time : ''
  const allergies = [...new Set([...chosenAllergies, ...((known.data?.allergies ?? []) as Allergen[])])]
  const toggle = (allergen: Allergen) => setChosenAllergies((now) => (now.includes(allergen) ? now.filter((a) => a !== allergen) : [...now, allergen]))

  // Checked here before sending, like every staff form; the server's own field errors land on the same fields.
  const [tried, setTried] = useState(false)
  const check = (): Record<string, string[]> => {
    const found: Record<string, string[]> = {}
    if (chosenTime === '') found.time = ['Choose a time.']
    if (guest.name.trim() === '') found['guest.name'] = ["Enter the guest's name."]
    if (guest.email.trim() === '') found['guest.email'] = ['Enter an email address.']
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guest.email.trim())) found['guest.email'] = ['Enter an email address like name@example.com.']
    return found
  }
  const clientErrors = tried ? check() : {}
  // The time went to someone else while the caller was on the line: said at Time, with the times fetched afresh.
  const timeTaken = create.error instanceof ApiProblem && create.error.code === 'booking.capacity_taken'
  const errors: Record<string, string[] | undefined> = {
    ...fieldErrorsOf(create.error),
    ...(timeTaken ? { time: ['That time was just taken. Choose another.'] } : {}),
    ...clientErrors,
  }
  const noTime = Boolean(errors.time)
  useEffect(() => {
    if (!timeTaken) return
    void queryClient.invalidateQueries({ queryKey: ['availability'] })
    document.getElementById('phone-booking-time')?.focus()
  }, [timeTaken, queryClient])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (Object.keys(check()).length > 0) {
      // Pressed again with the same problems: back to the first one (the summary line has not changed).
      ;(event.currentTarget as HTMLFormElement).querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    create.mutate(
      {
        area,
        date,
        time: chosenTime,
        partySize,
        guest,
        language: 'en',
        occasion: '',
        allergies,
        dietaryNotes,
        seatingPreference: known.data?.preferences ?? '',
        notes: ['Taken by phone', notes.trim()].filter(Boolean).join('. '),
      },
      {
        onSuccess: (booking) => {
          const warning = booking.warnings?.includes('same-guest-same-day') ? ' Note: this guest already has another booking that day.' : ''
          onBooked(`Booked ${booking.reference} for ${guest.name}, ${formatDate(date, 'en-IE', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} at ${chosenTime}.${warning}`)
          void queryClient.invalidateQueries({ queryKey: ['staff', 'floor'] })
        },
      },
    )
  }

  const field = 'mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2'
  return (
    <form aria-label="Phone booking" onSubmit={submit} noValidate className="space-y-3 text-s-xs">
      {/* The heading stays in view under the sheet's close bar, and Book at its foot, however long the form. */}
      <h2 className="sticky top-11 z-[5] -mx-4 flex items-center gap-2 bg-paper px-4 py-1 text-s-base font-semibold">
        <Phone size={16} strokeWidth={1.5} aria-hidden="true" />
        {from ? `Book ${from.name} from the waitlist` : 'Phone booking'}
      </h2>
      <DateInput label="Date" value={date} onChange={setPicked} hint={picked === null && date !== floorDate ? `${closedOn(floorDate)}, so this is the next open day.` : undefined} />
      <div className="grid grid-cols-[1fr_4rem_5.5rem] items-start gap-2">
        <label>
          <span className="block font-medium">Where</span>
          <select value={area} onChange={(e) => setArea(e.target.value as Area)} className={field}>
            <option value="dining-room">Dining room</option>
            <option value="counter">Counter</option>
            <option value="tatami-room">Tatami room</option>
          </select>
        </label>
        <label>
          <span className="block font-medium">Party</span>
          <input type="number" min={1} max={12} value={partySize} onChange={(e) => setPartySize(Number(e.target.value))} className={field} />
        </label>
        <div>
          <label htmlFor="phone-booking-time" className="block font-medium">
            Time
          </label>
          <select
            id="phone-booking-time"
            value={chosenTime}
            onChange={(e) => {
              setTime(e.target.value)
              if (timeTaken) create.reset()
            }}
            aria-invalid={noTime ? true : undefined}
            aria-describedby={noTime ? 'phone-booking-time-error' : undefined}
            className={`${field} aria-invalid:border-error`}
          >
            <option value="">—</option>
            {offered.map((t) => (
              <option key={t.time} value={t.time}>
                {t.time}
              </option>
            ))}
          </select>
        </div>
        {/* Under the row, across it, so a longer message does not wrap down the narrow Time column; it is tied to Time by its description. */}
        {noTime && (
          <p id="phone-booking-time-error" className="col-span-3 -mt-1 flex items-start gap-1 text-s-xs text-error">
            <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-px shrink-0" />
            {errors.time?.[0]}
          </p>
        )}
      </div>
      {/* A closed day has no times at all; a full one has times, all taken. */}
      {times.isSuccess && times.data.length === 0 && <p className="text-muted">{`${closedOn(date)}.`}</p>}
      {times.isSuccess && times.data.length > 0 && offered.length === 0 && <p className="text-muted">No times left for this party that day.</p>}
      {/* Name and email are what a booking needs; everything else is marked optional. */}
      <TextField label="Name" value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} errors={errors['guest.name']} autoComplete="off" />
      <TextField
        label="Email"
        type="email"
        hint="It carries the confirmation and the guest's booking link."
        value={guest.email}
        onChange={(e) => setGuest({ ...guest, email: e.target.value })}
        onBlur={() => setLookupEmail(guest.email.trim())}
        errors={errors['guest.email']}
        autoComplete="off"
      />
      <TextField label="Phone (optional)" type="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} errors={errors['guest.phone']} autoComplete="off" />
      {known.data && (
        <p className="font-medium">
          {[
            // Known by their email, but perhaps never yet seated (a booking still to come, a no-show).
            known.data.visits === 0 ? 'Guest on file, no visits yet' : `Returning guest, ${known.data.visits} ${known.data.visits === 1 ? 'visit' : 'visits'}`,
            ...known.data.tags.map((t) => tagLabels[t] ?? t),
            ...(known.data.allergies.length ? [`Allergy on file: ${known.data.allergies.map((a) => english(`allergen.${a}`)).join(', ')}`] : []),
            ...(known.data.preferences ? [known.data.preferences] : []),
          ].join(' · ')}
        </p>
      )}
      <fieldset>
        <legend className="font-medium">Allergies</legend>
        <div className="mt-1 grid grid-cols-2 gap-x-3 sm:grid-cols-3">
          {allergens.map((allergen) => (
            <label key={allergen} className="inline-flex min-h-8 items-center gap-2">
              <input type="checkbox" checked={allergies.includes(allergen)} onChange={() => toggle(allergen)} className="size-4" />
              {english(`allergen.${allergen}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="block font-medium">
          Dietary notes<span className="font-normal text-muted"> (optional)</span>
        </span>
        <input value={dietaryNotes} onChange={(e) => setDietaryNotes(e.target.value)} className={field} />
      </label>
      <label className="block">
        <span className="block font-medium">
          Notes for the floor<span className="font-normal text-muted"> (optional)</span>
        </span>
        <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Occasion, seating, anything the caller asked" className={field} />
      </label>
      {Object.keys(clientErrors).length > 0 ? (
        <FormAlert>Check the highlighted fields.</FormAlert>
      ) : (
        create.isError && !timeTaken && <FormAlert>{staffProblem(create.error, 'Could not book.')}</FormAlert>
      )}
      <PanelFoot>
        <button type="submit" disabled={create.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:bg-rule disabled:text-muted">
          Book
        </button>
      </PanelFoot>
    </form>
  )
}
