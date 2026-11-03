import { Plus } from 'lucide-react'
import { useState } from 'react'
import { formatMoney } from '../../app/format'
import { allergens } from '../../guest/menu/allergens'
import { useDishes, useMenuSections, type AdminDish } from './menuAdminApi'
import { DishForm } from './DishForm'

type Editing = { mode: 'new' } | { mode: 'edit'; dish: AdminDish } | null

/** Managers keep the menu: dishes by Menu Section, with gross and net prices side by side. */
export function MenuEditorPage() {
  const sections = useMenuSections()
  const dishes = useDishes()
  const [editing, setEditing] = useState<Editing>(null)

  if (sections.isPending || dishes.isPending) return <p className="text-muted">Loading the menu…</p>
  if (sections.isError || dishes.isError) return <p role="alert">The menu could not be loaded. Refresh to try again.</p>

  const bySection = Map.groupBy(dishes.data, (d) => d.sectionId)

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
      <section aria-labelledby="menu-title" className="min-w-0">
        <header className="flex items-center justify-between gap-4">
          <h1 id="menu-title" className="text-s-xl font-semibold">
            Menu
          </h1>
          <button
            type="button"
            onClick={() => setEditing({ mode: 'new' })}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90"
          >
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
            Add dish
          </button>
        </header>

        {sections.data.map((section) => {
          const rows = bySection.get(section.id) ?? []
          const captionId = `section-${section.id}`
          return (
            <table key={section.id} aria-labelledby={captionId} className="tabular mt-6 w-full border-collapse text-left">
              <caption id={captionId} className="pb-1 text-left text-s-xs font-semibold tracking-wide text-muted uppercase">
                {section.name.en}
              </caption>
              <thead className="border-b border-rule text-s-xs text-muted">
                <tr>
                  <th scope="col" className="py-1 font-medium">Dish</th>
                  <th scope="col" className="py-1 text-right font-medium">Price</th>
                  <th scope="col" className="py-1 text-right font-medium">Net</th>
                  <th scope="col" className="py-1 pl-4 font-medium">Allergens</th>
                  <th scope="col" className="py-1 font-medium">Sold</th>
                  <th scope="col" className="py-1"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-2 text-muted">No dishes yet.</td>
                  </tr>
                )}
                {rows.map((dish) => (
                  <tr key={dish.id} aria-label={dish.name.en} className="h-9 border-b border-rule">
                    <td className="py-1">
                      {dish.name.en} <span lang="ja" className="ml-1 text-muted">{dish.name.ja}</span>
                    </td>
                    <td className="py-1 text-right">{formatMoney(dish.grossPrice, 'en')}</td>
                    <td className="py-1 text-right text-muted">{formatMoney(dish.netPrice, 'en')}</td>
                    <td className="py-1 pl-4 text-muted">{dish.allergens.join(', ') || '—'}</td>
                    <td className="py-1 text-muted">{dish.channels.join(', ')}</td>
                    <td className="py-1 text-right">
                      <button
                        type="button"
                        aria-label={`Edit ${dish.name.en}`}
                        onClick={() => setEditing({ mode: 'edit', dish })}
                        className="h-7 rounded-sm px-2 underline-offset-2 hover:underline"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        })}
      </section>

      {editing && (
        <DishForm
          key={editing.mode === 'edit' ? editing.dish.id : 'new'}
          dish={editing.mode === 'edit' ? editing.dish : undefined}
          sections={sections.data}
          allergenCodes={allergens}
          onDone={() => setEditing(null)}
        />
      )}
    </div>
  )
}
