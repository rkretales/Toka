import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Phone } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, ApiProblem } from '../../app/api'
import { useAvailability, useCreateBooking, type Area, type NewBooking } from '../../guest/booking/bookingApi'
import { formatDate } from '../../app/dates'
import { tagLabels } from '../guests/guestsApi'

/**
 * A host takes a booking by phone. Staff may book inside the online cutoff and seat up to 12 in
 * the dining room; the API warns, rather than refuses, when the caller already has a booking that day (R24).
 */
export function PhoneBookingForm({ date, onBooked }: { date: string; onBooked: (message: string) => void }) {
  const queryClient = useQueryClient()
  const create = useCreateBooking()
  const [area, setArea] = useState<Area>('dining-room')
  const [partySize, setPartySize] = useState(2)
  const [time, setTime] = useState('')
  const [guest, setGuest] = useState({ name: '', email: '', phone: '' })
  const times = useAvailability(area, date, partySize)
  const [lookupEmail, setLookupEmail] = useState('')
  // R29: when the caller is known, their allergies and preferences come with the booking.
  const known = useQuery({
    queryKey: ['staff', 'guest-lookup', lookupEmail],
    queryFn: () => api<{ name: string; tags: string[]; allergies: string[]; preferences: string; visits: number }>(`/api/staff/guests/lookup?email=${encodeURIComponent(lookupEmail)}`),
    enabled: lookupEmail.includes('@'),
    retry: false,
  })
  const offered = (times.data ?? []).filter((t) => t.available)
  const chosenTime = offered.some((t) => t.time === time) ? time : ''

  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate(
      {
        area,
        date,
        time: chosenTime,
        partySize,
        guest,
        language: 'en',
        occasion: '',
        allergies: (known.data?.allergies ?? []) as NewBooking['allergies'],
        dietaryNotes: '',
        seatingPreference: known.data?.preferences ?? '',
        notes: 'Taken by phone',
      },
      {
        onSuccess: (booking) => {
          const warning = booking.warnings?.includes('same-guest-same-day') ? ' Note: this guest already has another booking that day.' : ''
          onBooked(`Booked ${booking.reference} for ${guest.name}.${warning}`)
          setGuest({ name: '', email: '', phone: '' })
          void queryClient.invalidateQueries({ queryKey: ['staff', 'floor'] })
        },
      },
    )
  }

  const field = 'mt-1 h-8 w-full rounded-sm border border-rule bg-paper px-2'
  return (
    <form aria-label="Phone booking" onSubmit={submit} className="space-y-2 border border-rule p-3">
      <h2 className="flex items-center gap-2 font-semibold">
        <Phone size={16} strokeWidth={1.5} aria-hidden="true" />
        Phone booking for {formatDate(date, 'en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
      </h2>
      <div className="grid grid-cols-[1fr_4rem_5rem] gap-2 text-s-xs">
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
        <label>
          <span className="block font-medium">Time</span>
          <select value={chosenTime} onChange={(e) => setTime(e.target.value)} className={field}>
            <option value="">—</option>
            {offered.map((t) => (
              <option key={t.time} value={t.time}>
                {t.time}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="block text-s-xs">
        <span className="block font-medium">Name</span>
        <input value={guest.name} onChange={(e) => setGuest({ ...guest, name: e.target.value })} className={field} />
      </label>
      <div className="grid grid-cols-2 gap-2 text-s-xs">
        <label>
          <span className="block font-medium">Email</span>
          <input type="email" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} onBlur={() => setLookupEmail(guest.email.trim())} className={field} />
        </label>
        <label>
          <span className="block font-medium">Phone</span>
          <input type="tel" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} className={field} />
        </label>
      </div>
      {known.data && (
        <p className="text-s-xs font-medium">
          {[
            `Returning guest, ${known.data.visits} visits`,
            ...known.data.tags.map((t) => tagLabels[t] ?? t),
            ...(known.data.allergies.length ? [`Allergy: ${known.data.allergies.join(', ')}`] : []),
            ...(known.data.preferences ? [known.data.preferences] : []),
          ].join(' · ')}
        </p>
      )}
      {create.isError && (
        <p role="alert" className="text-s-xs text-error">
          {create.error instanceof ApiProblem ? create.error.title : 'Could not book.'}
        </p>
      )}
      <button type="submit" disabled={create.isPending || chosenTime === ''} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
        Book
      </button>
    </form>
  )
}
