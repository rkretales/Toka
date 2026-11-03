import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../../app/api'
import type { Localized } from '../../app/types'

type KitchenDish = { id: string; name: Localized; sectionId: string; section: Localized; soldOut: boolean }

const boardKey = ['kitchen', 'dishes'] as const

/** The kitchen takes dishes off for the rest of the day; guests see it at once (R5). */
export function SoldOutPage() {
  const queryClient = useQueryClient()
  const board = useQuery({ queryKey: boardKey, queryFn: () => api<KitchenDish[]>('/api/staff/kitchen/dishes') })
  const toggle = useMutation({
    mutationFn: ({ id, soldOut }: { id: string; soldOut: boolean }) =>
      api<void>(`/api/staff/kitchen/sold-out/${id}`, { method: soldOut ? 'PUT' : 'DELETE' }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: boardKey }),
  })

  if (board.isPending) return <p className="text-muted">Loading dishes…</p>
  if (board.isError) return <p role="alert">Dishes could not be loaded. Refresh to try again.</p>

  const sections = Map.groupBy(board.data, (dish) => dish.sectionId)
  const soldOutCount = board.data.filter((d) => d.soldOut).length

  return (
    <section aria-labelledby="sold-out-title">
      <header className="flex items-baseline justify-between gap-4">
        <h1 id="sold-out-title" className="text-s-xl font-semibold">
          Sold out
        </h1>
        <p role="status" className="tabular text-muted">
          {soldOutCount === 1 ? '1 dish sold out today' : `${soldOutCount} dishes sold out today`}
        </p>
      </header>
      <p className="mt-1 text-muted">Dishes come back automatically at the start of the next day.</p>

      <div className="mt-6 grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
        {[...sections].map(([sectionId, dishes]) => (
          <section key={sectionId} aria-label={dishes[0].section.en}>
            <h2 className="border-b border-rule pb-1 text-s-xs font-semibold tracking-wide text-muted uppercase">{dishes[0].section.en}</h2>
            <ul>
              {dishes.map((dish) => (
                <li key={dish.id} className="flex h-9 items-center justify-between gap-3 border-b border-rule">
                  <span id={`dish-${dish.id}`} className={dish.soldOut ? 'text-muted line-through' : undefined}>
                    {dish.name.en}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dish.soldOut}
                    aria-labelledby={`dish-${dish.id}`}
                    disabled={toggle.isPending && toggle.variables?.id === dish.id}
                    onClick={() => toggle.mutate({ id: dish.id, soldOut: !dish.soldOut })}
                    className="h-7 min-w-24 rounded-sm border border-rule px-2 text-s-xs font-medium aria-checked:border-ink aria-checked:bg-ink aria-checked:text-paper disabled:opacity-60"
                  >
                    {dish.soldOut ? 'Sold out' : 'Available'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
