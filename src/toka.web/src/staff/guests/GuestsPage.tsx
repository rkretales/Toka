import { Link } from '@tanstack/react-router'
import { useDeferredValue, useState } from 'react'
import { formatMoney } from '../../app/format'
import { useStaffMember } from '../auth'
import { tagLabels, useGuestSearch } from './guestsApi'

/** The guest book: find someone by name, email or phone. */
export function GuestsPage() {
  const [search, setSearch] = useState('')
  const deferred = useDeferredValue(search)
  const guests = useGuestSearch(deferred)
  const seesMoney = useStaffMember().data?.role === 'Manager'

  return (
    <section aria-labelledby="guests-title" className="space-y-4">
      <header className="flex flex-wrap items-end gap-4">
        <h1 id="guests-title" className="text-s-xl font-semibold">
          Guests
        </h1>
        <label className="text-s-xs">
          <span className="block font-medium">Search</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or phone" className="mt-1 h-8 w-72 rounded-sm border border-rule bg-paper px-2" />
        </label>
      </header>

      {guests.isError && <p role="alert">Guests could not be loaded.</p>}
      <table aria-label="Guests" className="tabular w-full border-collapse text-left">
        <thead className="border-b border-rule text-s-xs text-muted">
          <tr>
            <th scope="col" className="py-1 font-medium">Name</th>
            <th scope="col" className="py-1 font-medium">Email</th>
            <th scope="col" className="py-1 text-right font-medium">Visits</th>
            <th scope="col" className="py-1 pl-4 font-medium">Last visit</th>
            <th scope="col" className="py-1 font-medium">Tags</th>
            {seesMoney && <th scope="col" className="py-1 text-right font-medium">Spend</th>}
          </tr>
        </thead>
        <tbody>
          {(guests.data ?? []).map((g) => (
            <tr key={g.id} className="h-9 border-b border-rule">
              <td className="py-1">
                <Link to="/staff/guests/$guestId" params={{ guestId: g.id }} className="font-medium underline-offset-2 hover:underline">
                  {g.name}
                </Link>
              </td>
              <td className="py-1 text-muted">{g.email}</td>
              <td className="py-1 text-right">{g.visits}</td>
              <td className="py-1 pl-4 text-muted">{g.lastVisit ?? '—'}</td>
              <td className="py-1">{g.tags.map((t) => tagLabels[t] ?? t).join(', ')}</td>
              {seesMoney && <td className="py-1 text-right">{g.spend ? formatMoney(g.spend, 'en') : '—'}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {guests.data?.length === 0 && <p className="text-muted">No guests match.</p>}
    </section>
  )
}
