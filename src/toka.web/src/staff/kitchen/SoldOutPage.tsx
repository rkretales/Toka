import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban } from 'lucide-react'
import { api } from '../../app/api'
import { ActionAlert } from '../ui/ActionAlert'
import type { Localized } from '../../app/types'

type KitchenDish = { id: string; name: Localized; sectionId: string; section: Localized; soldOut: boolean }

const boardKey = ['kitchen', 'dishes'] as const

/**
 * The kitchen takes dishes off for the rest of the day; guests see it at once (R5). Each dish is a
 * "Sold out today" checkbox, the action itself, so a column of unticked boxes reads as "all on"
 * rather than as forty-odd buttons. The whole row is the target, and a sold-out row says so in
 * words and a struck-through name as well as its tick.
 */
export function SoldOutPage() {
  const queryClient = useQueryClient()
  const board = useQuery({ queryKey: boardKey, queryFn: () => api<KitchenDish[]>('/api/staff/kitchen/dishes') })
  const toggle = useMutation({
    mutationFn: ({ id, soldOut }: { id: string; soldOut: boolean }) =>
      api<void>(`/api/staff/kitchen/sold-out/${id}`, { method: soldOut ? 'PUT' : 'DELETE' }),
    // The tick shows at once, even for several dishes ticked in a row; a failure puts it back.
    onMutate: async ({ id, soldOut }) => {
      await queryClient.cancelQueries({ queryKey: boardKey })
      const before = queryClient.getQueryData<KitchenDish[]>(boardKey)
      queryClient.setQueryData<KitchenDish[]>(boardKey, (dishes) => dishes?.map((d) => (d.id === id ? { ...d, soldOut } : d)))
      return { before }
    },
    onError: (_error, _change, context) => queryClient.setQueryData(boardKey, context?.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: boardKey }),
  })

  if (board.isPending) return <p className="text-muted">Loading dishes…</p>
  if (board.isError) return <p role="alert">Dishes could not be loaded. Refresh to try again.</p>

  const sections = Map.groupBy(board.data, (dish) => dish.sectionId)
  const soldOutCount = board.data.filter((d) => d.soldOut).length
  const failed = toggle.isError ? board.data.find((d) => d.id === toggle.variables?.id) : undefined

  return (
    <section aria-labelledby="sold-out-title" className="space-y-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h1 id="sold-out-title" className="text-s-xl font-semibold">
            Sold out
          </h1>
          <p role="status" className="tabular font-medium">
            {soldOutCount === 1 ? '1 dish sold out today' : `${soldOutCount} dishes sold out today`}
          </p>
        </div>
        <p className="text-muted">Tick a dish when it runs out; guests stop seeing it straight away. Every dish comes back at the start of the next day.</p>
        {/* Where the cook is looking, naming the dish; the tick has gone back to how it was. */}
        <ActionAlert error={toggle.error} subject={failed ? `${toggle.variables?.soldOut ? 'Sold out' : 'Back on'} for ${failed.name.en}` : 'Sold out'} onDismiss={() => toggle.reset()} />
      </header>

      <div className="grid items-start gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
        {[...sections].map(([sectionId, dishes]) => (
          <section key={sectionId} aria-labelledby={`section-${sectionId}`}>
            <div className="flex items-baseline justify-between gap-3 border-b border-rule px-2 pb-1">
              <h2 id={`section-${sectionId}`} className="text-s-base font-semibold">
                {dishes[0].section.en}
              </h2>
              <span id={`action-${sectionId}`} className="text-s-xs font-medium text-muted">
                Sold out today
              </span>
            </div>
            <ul>
              {dishes.map((dish) => (
                <li key={dish.id} className="border-b border-rule">
                  <label className={`flex min-h-10 cursor-pointer items-center gap-3 px-2 py-1 hover:bg-surface ${dish.soldOut ? 'bg-surface' : ''}`}>
                    <span id={`dish-${dish.id}`} className={`min-w-0 flex-1 ${dish.soldOut ? 'text-muted line-through' : ''}`}>
                      {dish.name.en}
                    </span>
                    {dish.soldOut && (
                      <span className="inline-flex items-center gap-1 text-s-xs font-medium whitespace-nowrap">
                        <Ban size={14} strokeWidth={1.5} aria-hidden="true" />
                        Sold out
                      </span>
                    )}
                    <input
                      type="checkbox"
                      checked={dish.soldOut}
                      aria-labelledby={`dish-${dish.id} action-${sectionId}`}
                      onChange={(event) => toggle.mutate({ id: dish.id, soldOut: event.target.checked })}
                    />
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </section>
  )
}
