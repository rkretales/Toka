import { Link } from '@tanstack/react-router'
import { useDeferredValue, useState } from 'react'
import { formatDate } from '../../app/dates'
import { formatMoney, localeFor } from '../../app/format'
import { useStaffMember } from '../auth'
import { cell, figure, firstCell, firstHeadCell, headCell, TableFrame } from '../ui/table'
import { guestPageSize, tagLabels, useGuestBook, type GuestOrder } from './guestsApi'

const guestCount = (n: number) => `${n} ${n === 1 ? 'guest' : 'guests'}`

/** The guest book: find someone by name, email or phone, fifty at a time, latest visit first or A to Z. */
export function GuestsPage() {
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState<GuestOrder>('recent')
  const deferred = useDeferredValue(search)
  const book = useGuestBook(deferred, order)
  const seesMoney = useStaffMember().data?.role === 'Manager'

  const guests = book.data?.pages.flat() ?? []
  const matching = deferred.trim() ? ` matching “${deferred.trim()}”` : ''
  // Says how many are on screen, and whether that is all of them, so nobody takes fifty for the lot.
  const summary = book.isPending
    ? 'Loading guests…'
    : guests.length === 0
      ? matching
        ? 'No guests match.'
        : 'No guests yet.'
      : book.hasNextPage || guests.length === 1
        ? `Showing ${guestCount(guests.length)}${matching}`
        : `Showing all ${guestCount(guests.length)}${matching}`

  return (
    <section aria-labelledby="guests-title" className="space-y-4">
      <header className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <h1 id="guests-title" className="text-s-xl font-semibold">
          Guests
        </h1>
        <label className="w-full text-s-xs sm:w-auto">
          <span className="block font-medium">Search</span>
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name, email or phone" className="mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2 text-s-base sm:w-72" />
        </label>
        <label className="text-s-xs">
          <span className="block font-medium">Order</span>
          <select value={order} onChange={(e) => setOrder(e.target.value as GuestOrder)} className="mt-1 h-8 rounded-sm border border-field-edge bg-paper px-2 text-s-base">
            <option value="recent">Latest visit first</option>
            <option value="name">Name, A to Z</option>
          </select>
        </label>
      </header>

      {book.isError && <p role="alert">Guests could not be loaded. Refresh to try again.</p>}
      {guests.length > 0 && (
        <TableFrame>
          <table aria-label="Guests" className="tabular w-full min-w-[46rem] border-collapse text-left">
            <thead>
              <tr>
                <th scope="col" className={`${headCell} ${firstHeadCell}`}>Name</th>
                <th scope="col" className={`${headCell} max-sm:hidden`}>Email</th>
                <th scope="col" className={`${headCell} w-20 text-right`}>Visits</th>
                <th scope="col" className={`${headCell} w-32`}>Last visit</th>
                <th scope="col" className={`${headCell} w-40`}>Tags</th>
                {seesMoney && <th scope="col" className={`${headCell} w-32 text-right`}>Spend</th>}
              </tr>
            </thead>
            <tbody>
              {guests.map((g) => (
                <tr key={g.id} className="h-9 border-b border-rule bg-paper">
                  <td className={`${cell} ${firstCell} whitespace-nowrap`}>
                    <Link to="/staff/guests/$guestId" params={{ guestId: g.id }} className="font-medium underline-offset-2 hover:underline">
                      {g.name}
                    </Link>
                  </td>
                  <td className={`${cell} whitespace-nowrap text-muted max-sm:hidden`}>{g.email ?? '—'}</td>
                  <td className={`${cell} ${figure}`}>{g.visits}</td>
                  <td className={`${cell} whitespace-nowrap text-muted`}>{g.lastVisit ? formatDate(g.lastVisit, localeFor('en'), { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</td>
                  <td className={cell}>{g.tags.map((t) => tagLabels[t] ?? t).join(', ')}</td>
                  {seesMoney && <td className={`${cell} ${figure}`}>{g.spend ? formatMoney(g.spend, 'en') : '—'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </TableFrame>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p role="status" className="tabular text-muted">
          {summary}
        </p>
        {book.hasNextPage && (
          <button
            type="button"
            disabled={book.isFetchingNextPage}
            onClick={() => void book.fetchNextPage()}
            className="h-8 rounded-sm border border-ink px-3 font-medium hover:bg-surface disabled:opacity-60"
          >
            {book.isFetchingNextPage ? 'Loading…' : `Show ${guestPageSize} more`}
          </button>
        )}
      </div>
    </section>
  )
}
