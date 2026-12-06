import { Plus } from 'lucide-react'
import { useState } from 'react'
import { formatMoney } from '../../app/format'
import { allergens } from '../../guest/menu/allergens'
import { SidePanel, SidePanelLayout } from '../ui/SidePanel'
import { cell, figure, firstCell, firstHeadCell, headCell, lastCell, lastHeadCell, TableFrame } from '../ui/table'
import { allergenList } from './allergenLabels'
import { DishForm } from './DishForm'
import { setMenuKinds, setMenuVatCategory, useDishes, useMenuSections, useSetMenus, useVatCategories, type AdminDish, type AdminSetMenu } from './menuAdminApi'
import { SavedNote } from '../ui/ActionAlert'
import { SetMenuForm } from './SetMenuForm'

type Editing = { kind: 'dish'; dish?: AdminDish } | { kind: 'set-menu'; setMenu?: AdminSetMenu } | null

const channelLabels: Record<string, string> = { 'dine-in': 'Dine-in', online: 'Online' }

const primaryButton = 'inline-flex h-8 items-center gap-1.5 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90'
const secondaryButton = 'inline-flex h-8 items-center gap-1.5 rounded-sm border border-field-edge px-3 hover:bg-surface'
const editButton = 'h-8 rounded-sm px-2 underline underline-offset-2 hover:text-muted'

/** Below xl, or beside the side panel, the Japanese name drops under the English one so the pinned column stays narrow. */
const japaneseName = 'block text-s-xs text-muted xl:group-data-[panel=closed]/panel:inline xl:group-data-[panel=closed]/panel:text-s-base'

/**
 * Managers keep the menu: the set menus first (few, and what most guests order), then one table of
 * dishes grouped by Menu Section under a row of its own so every section shares the same columns,
 * with gross and net prices side by side. The editor opens in a side panel beside the tables.
 */
export function MenuEditorPage() {
  const sections = useMenuSections()
  const dishes = useDishes()
  const setMenus = useSetMenus()
  const vatCategories = useVatCategories()
  const [editing, setEditing] = useState<Editing>(null)
  const [saved, setSaved] = useState('')

  if (sections.isPending || dishes.isPending || setMenus.isPending) return <p className="text-muted">Loading the menu…</p>
  if (sections.isError || dishes.isError || setMenus.isError) return <p role="alert">The menu could not be loaded. Refresh to try again.</p>

  const bySection = Map.groupBy(dishes.data, (d) => d.sectionId)
  const editingDishId = editing?.kind === 'dish' ? editing.dish?.id : undefined
  const editingSetMenuId = editing?.kind === 'set-menu' ? editing.setMenu?.id : undefined
  const vatName = (code: string) => vatCategories.data?.find((c) => c.code === code)?.name ?? code
  const close = () => setEditing(null)

  const panel = editing && (
    // Keyed by what it edits, so choosing another row starts afresh and focus moves to the new form.
    <SidePanel
      key={editing.kind === 'dish' ? `dish-${editingDishId ?? 'new'}` : `set-menu-${editingSetMenuId ?? 'new'}`}
      label={editing.kind === 'dish' ? 'Dish editor' : 'Set menu editor'}
      onClose={close}
    >
      {editing.kind === 'dish' ? (
        <DishForm dish={editing.dish} sections={sections.data} allergenCodes={allergens} onDone={close} onSaved={setSaved} />
      ) : (
        <SetMenuForm setMenu={editing.setMenu} sections={sections.data} dishes={dishes.data.filter((d) => !d.isArchived)} onDone={close} onSaved={setSaved} />
      )}
    </SidePanel>
  )

  return (
    <SidePanelLayout panel={panel}>
      <div className="space-y-8">
        <h1 id="menu-title" className="text-s-xl font-semibold">
          Menu
        </h1>
        <SavedNote message={saved} onDismiss={() => setSaved('')} />

        <section aria-labelledby="set-menus-title" className="space-y-2">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="set-menus-title" className="text-s-lg font-semibold">
              Set menus
            </h2>
            <button type="button" onClick={() => setEditing({ kind: 'set-menu' })} className={secondaryButton}>
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              Add set menu
            </button>
          </header>
          <TableFrame edgeFade={false}>
            <table aria-labelledby="set-menus-title" className="tabular w-full min-w-[38rem] border-collapse text-left">
              <thead>
                <tr>
                  <th scope="col" className={`${headCell} ${firstHeadCell}`}>Set menu</th>
                  <th scope="col" className={`${headCell} w-24`}>Kind</th>
                  <th scope="col" className={`${headCell} w-24 text-right`}>Per guest</th>
                  <th scope="col" className={`${headCell} w-24 text-right`}>Net</th>
                  <th scope="col" className={`${headCell} w-20 text-right`}>Courses</th>
                  <th scope="col" className={`${headCell} w-24`}>VAT</th>
                  <th scope="col" className={`${headCell} ${lastHeadCell} w-16`}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {setMenus.data.length === 0 && (
                  <tr className="border-b border-rule bg-paper">
                    <td colSpan={7} className={`${cell} text-muted`}>
                      No set menus yet.
                    </td>
                  </tr>
                )}
                {setMenus.data.map((setMenu) => (
                  <tr key={setMenu.id} aria-label={setMenu.name.en} className={`h-9 border-b border-rule ${setMenu.id === editingSetMenuId ? 'bg-surface' : 'bg-paper'}`}>
                    <td className={`${cell} ${firstCell} min-w-44`}>
                      {setMenu.name.en}{' '}
                      <span lang="ja" className={japaneseName}>
                        {setMenu.name.ja}
                      </span>
                    </td>
                    <td className={`${cell} text-muted`}>{setMenuKinds.find((k) => k.code === setMenu.kind)?.label ?? setMenu.kind}</td>
                    <td className={`${cell} ${figure}`}>{formatMoney(setMenu.grossPricePerGuest, 'en')}</td>
                    <td className={`${cell} ${figure} text-muted`}>{formatMoney(setMenu.netPricePerGuest, 'en')}</td>
                    <td className={`${cell} ${figure}`}>{setMenu.courses.length}</td>
                    <td className={`${cell} text-muted`}>{vatName(setMenuVatCategory(setMenu))}</td>
                    <td className={`px-3 py-0.5 text-right ${lastCell}`}>
                      <button type="button" aria-label={`Edit ${setMenu.name.en}`} onClick={() => setEditing({ kind: 'set-menu', setMenu })} className={editButton}>
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
        </section>

        <section aria-labelledby="dishes-title" className="space-y-2">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="dishes-title" className="text-s-lg font-semibold">
              Dishes
            </h2>
            <button type="button" onClick={() => setEditing({ kind: 'dish' })} className={primaryButton}>
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              Add dish
            </button>
          </header>
          <TableFrame edgeFade={false}>
            <table aria-labelledby="dishes-title" className="tabular w-full border-collapse text-left group-data-[panel=closed]/panel:min-w-[46rem] group-data-[panel=open]/panel:min-w-[38rem]">
              <thead>
                <tr>
                  <th scope="col" className={`${headCell} ${firstHeadCell}`}>Dish</th>
                  <th scope="col" className={`${headCell} w-24 text-right`}>Price</th>
                  <th scope="col" className={`${headCell} w-24 text-right`}>Net</th>
                  <th scope="col" className={headCell}>Allergens</th>
                  <th scope="col" className={`${headCell} w-36`}>Channels</th>
                  <th scope="col" className={`${headCell} ${lastHeadCell} w-16`}><span className="sr-only">Actions</span></th>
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
                        <span className="max-xl:sticky max-xl:left-3 group-data-[panel=open]/panel:sticky group-data-[panel=open]/panel:left-3">{section.name.en}</span>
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
                      <tr key={dish.id} aria-label={dish.name.en} className={`h-9 border-b border-rule ${dish.id === editingDishId ? 'bg-surface' : 'bg-paper'}`}>
                        <td className={`${cell} ${firstCell} min-w-44`}>
                          {dish.name.en}{' '}
                          <span lang="ja" className={japaneseName}>
                            {dish.name.ja}
                          </span>
                        </td>
                        <td className={`${cell} ${figure}`}>{formatMoney(dish.grossPrice, 'en')}</td>
                        <td className={`${cell} ${figure} text-muted`}>{formatMoney(dish.netPrice, 'en')}</td>
                        <td className={`${cell} text-muted`}>{allergenList(dish.allergens) || '—'}</td>
                        <td className={`${cell} whitespace-nowrap text-muted`}>{dish.channels.map((c) => channelLabels[c] ?? c).join(' · ')}</td>
                        <td className={`px-3 py-0.5 text-right ${lastCell}`}>
                          <button type="button" aria-label={`Edit ${dish.name.en}`} onClick={() => setEditing({ kind: 'dish', dish })} className={editButton}>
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
        </section>
      </div>
    </SidePanelLayout>
  )
}
