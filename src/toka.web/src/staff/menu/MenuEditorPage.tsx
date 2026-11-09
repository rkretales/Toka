import { Plus } from 'lucide-react'
import { useState } from 'react'
import { formatMoney } from '../../app/format'
import { allergens } from '../../guest/menu/allergens'
import { SidePanel } from '../ui/SidePanel'
import { cell, figure, firstCell, firstHeadCell, headCell, TableFrame } from '../ui/table'
import { useDishes, useMenuSections, type AdminDish } from './menuAdminApi'
import { DishForm } from './DishForm'

type Editing = { mode: 'new' } | { mode: 'edit'; dish: AdminDish } | null

const channelLabels: Record<string, string> = { 'dine-in': 'Dine-in', online: 'Online' }

/**
 * Managers keep the menu: one table of dishes, grouped by Menu Section under a row of its own so
 * every section shares the same columns, with gross and net prices side by side. The editor opens
 * in a sheet, so the table keeps its full width the rest of the time.
 */
export function MenuEditorPage() {
  const sections = useMenuSections()
  const dishes = useDishes()
  const [editing, setEditing] = useState<Editing>(null)

  if (sections.isPending || dishes.isPending) return <p className="text-muted">Loading the menu…</p>
  if (sections.isError || dishes.isError) return <p role="alert">The menu could not be loaded. Refresh to try again.</p>

  const bySection = Map.groupBy(dishes.data, (d) => d.sectionId)
  const editingId = editing?.mode === 'edit' ? editing.dish.id : null

  return (
    <section aria-labelledby="menu-title" className="space-y-4">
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

      <TableFrame>
        <table aria-labelledby="menu-title" className="tabular w-full min-w-[46rem] border-collapse text-left">
          <thead>
            <tr>
              <th scope="col" className={`${headCell} ${firstHeadCell}`}>Dish</th>
              <th scope="col" className={`${headCell} w-24 text-right`}>Price</th>
              <th scope="col" className={`${headCell} w-24 text-right`}>Net</th>
              <th scope="col" className={headCell}>Allergens</th>
              <th scope="col" className={`${headCell} w-36`}>Channels</th>
              <th scope="col" className={`${headCell} w-16`}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          {sections.data.map((section) => {
            const rows = bySection.get(section.id) ?? []
            const groupId = `section-${section.id}`
            return (
              <tbody key={section.id} aria-labelledby={groupId}>
                <tr className="bg-paper">
                  <th id={groupId} scope="rowgroup" colSpan={6} className="px-3 pt-5 pb-1.5 text-s-base font-semibold shadow-[inset_0_-1px_0_var(--rule)]">
                    {/* The cell spans the table, so the name itself holds still when it scrolls sideways. */}
                    <span className="max-xl:sticky max-xl:left-3">{section.name.en}</span>
                  </th>
                </tr>
                {rows.length === 0 && (
                  <tr className="border-b border-rule bg-paper">
                    <td colSpan={6} className={`${cell} text-muted`}>
                      No dishes yet.
                    </td>
                  </tr>
                )}
                {rows.map((dish) => (
                  <tr key={dish.id} aria-label={dish.name.en} className={`h-9 border-b border-rule ${dish.id === editingId ? 'bg-surface' : 'bg-paper'}`}>
                    <td className={`${cell} ${firstCell} min-w-44`}>
                      {dish.name.en}{' '}
                      {/* Below xl the Japanese name drops under the English one, so the pinned column stays narrow. */}
                      <span lang="ja" className="block text-s-xs text-muted xl:inline xl:text-s-base">
                        {dish.name.ja}
                      </span>
                    </td>
                    <td className={`${cell} ${figure}`}>{formatMoney(dish.grossPrice, 'en')}</td>
                    <td className={`${cell} ${figure} text-muted`}>{formatMoney(dish.netPrice, 'en')}</td>
                    <td className={`${cell} text-muted`}>{dish.allergens.join(', ') || '—'}</td>
                    <td className={`${cell} whitespace-nowrap text-muted`}>{dish.channels.map((c) => channelLabels[c] ?? c).join(' · ')}</td>
                    <td className="px-3 py-0.5 text-right">
                      <button
                        type="button"
                        aria-label={`Edit ${dish.name.en}`}
                        onClick={() => setEditing({ mode: 'edit', dish })}
                        className="h-8 rounded-sm px-2 underline underline-offset-2 hover:text-muted"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            )
          })}
        </table>
      </TableFrame>

      {editing && (
        // Keyed by dish, so choosing another row starts afresh and focus moves to the new form.
        <SidePanel key={editingId ?? 'new'} label="Dish editor" onClose={() => setEditing(null)}>
          <DishForm
            dish={editing.mode === 'edit' ? editing.dish : undefined}
            sections={sections.data}
            allergenCodes={allergens}
            onDone={() => setEditing(null)}
          />
        </SidePanel>
      )}
    </section>
  )
}
