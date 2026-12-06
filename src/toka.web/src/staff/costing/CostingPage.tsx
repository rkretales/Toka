import { BookOpen, CircleAlert, History, Plus, Tag, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { formatDate } from '../../app/dates'
import { useMoneyFormat } from '../settingsApi'
import { SidePanel, SidePanelLayout } from '../ui/SidePanel'
import { cell, figure, firstCell, firstHeadCell, headCell, lastCell, lastHeadCell, TableFrame } from '../ui/table'
import { formatPercent as percent, useCostReport, useIngredients, useMarginAlerts, usePriceHistory, type DishCostRow, type Ingredient } from './costingApi'
import { IngredientForm } from './IngredientForm'
import { NewPriceForm } from './NewPriceForm'
import { PriceListImport } from './PriceListImport'
import { SavedNote } from '../ui/ActionAlert'
import { RecipeForm } from './RecipeForm'

type Panel = { kind: 'price' | 'history'; ingredient: Ingredient } | { kind: 'recipe'; dish: DishCostRow } | { kind: 'ingredient' } | null

/** Row actions rank as on the floor: the likely next step outlined, the alternative quiet text. */
const rowAction = {
  primary: 'h-8 rounded-sm border border-ink px-2 text-s-xs font-medium hover:bg-surface max-sm:inline-grid max-sm:w-8 max-sm:place-items-center max-sm:px-0',
  secondary: 'h-8 rounded-sm px-2 text-s-xs text-muted underline underline-offset-2 hover:text-ink max-sm:inline-grid max-sm:w-8 max-sm:place-items-center max-sm:px-0',
}

/** A row action's words; on a phone its icon stands in (the button's label still names the row). */
const actionText = 'max-sm:sr-only'

const shortDate = (date: string) => formatDate(date, 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** Food cost at a glance: what needs attention first, then every dish, then the prices behind them. */
export function CostingPage() {
  const report = useCostReport()
  const alerts = useMarginAlerts()
  const ingredients = useIngredients()
  const money = useMoneyFormat()
  const [panel, setPanel] = useState<Panel>(null)
  const [saved, setSaved] = useState('')

  if (report.isPending || alerts.isPending || ingredients.isPending) return <p className="text-muted">Loading costs…</p>
  if (report.isError || alerts.isError || ingredients.isError) return <p role="alert">Costs could not be loaded. Refresh to try again.</p>

  const today = report.data.on
  const narrow = panel !== null
  const close = () => setPanel(null)
  const panelKey = panel === null ? '' : panel.kind === 'recipe' ? `recipe-${panel.dish.dishId}` : panel.kind === 'ingredient' ? 'ingredient' : `${panel.kind}-${panel.ingredient.id}`

  const editor = panel && (
    // Keyed by what it edits, so choosing another row starts afresh and focus moves to it.
    <SidePanel
      key={panelKey}
      label={panel.kind === 'recipe' ? 'Recipe editor' : panel.kind === 'price' ? 'New price' : panel.kind === 'history' ? 'Price history' : 'New ingredient'}
      onClose={close}
    >
      {panel.kind === 'price' && <NewPriceForm ingredient={panel.ingredient} today={today} onDone={close} onSaved={setSaved} />}
      {panel.kind === 'history' && <PriceHistory ingredient={panel.ingredient} onDone={close} />}
      {panel.kind === 'recipe' && <RecipeForm dish={panel.dish} onDone={close} onSaved={setSaved} />}
      {panel.kind === 'ingredient' && <IngredientForm today={today} onDone={close} onSaved={setSaved} />}
    </SidePanel>
  )

  return (
    <SidePanelLayout panel={editor}>
      <div className="space-y-8">
        <header>
          <h1 className="text-s-xl font-semibold">Costing</h1>
          <p className="text-muted">Food cost is dish cost over the price excluding VAT, at the ingredient prices in effect today.</p>
        </header>
        <SavedNote message={saved} onDismiss={() => setSaved('')} />

        <section aria-labelledby="alerts-title">
          <h2 id="alerts-title" className="text-s-lg font-semibold">
            Margin alerts
          </h2>
          {alerts.data.length === 0 ? (
            <p className="mt-1 text-muted">Every costed dish is within its target.</p>
          ) : (
            <ul aria-labelledby="alerts-title" className="mt-2 divide-y divide-rule border-y border-rule">
              {alerts.data.map((alert) => (
                // Listed by how far over target; the overshoot is shown so the order reads. Name above, figures below on a phone.
                <li key={alert.id} className="grid grid-cols-[1rem_1fr] items-baseline gap-x-2 py-1.5 sm:grid-cols-[1rem_1fr_auto]">
                  <TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="self-center text-warning" />
                  <span>
                    <span className="font-medium">{alert.name.en}</span>
                    {alert.kind === 'set-menu' && <span className="text-muted"> · set menu</span>}
                  </span>
                  <span className="tabular col-start-2 whitespace-nowrap text-muted sm:col-start-3 sm:text-right">
                    {`${percent(alert.foodCostPercent)} · target ${alert.targetFoodCostPercent}% · `}
                    <span className="font-medium text-ink">{`+${(alert.foodCostPercent - alert.targetFoodCostPercent).toFixed(1)} pts`}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="costs-title" className="space-y-2">
          <h2 id="costs-title" className="text-s-lg font-semibold">
            Dish costs
          </h2>
          <TableFrame edgeFade={false}>
            <table aria-labelledby="costs-title" className={costTable(narrow)}>
              <CostColumns narrow={narrow} />
              <CostHead narrow={narrow} actions />
              <tbody>
                {report.data.dishes.map((row) => (
                  <tr key={row.dishId} aria-label={row.name.en} className={`h-9 border-b border-rule ${panel?.kind === 'recipe' && panel.dish.dishId === row.dishId ? 'bg-surface' : 'bg-paper'}`}>
                    <td className={`${cell} ${firstCell}`}>{row.name.en}</td>
                    <td className={`${cell} ${figure}`}>{money(row.netPrice)}</td>
                    <td className={`${cell} ${figure}`}>{row.cost === null ? '—' : money(row.cost)}</td>
                    <CostFigures narrow={narrow} hasRecipe={row.hasRecipe} row={row} />
                    <td className={`py-0.5 pr-1 pl-2 text-right ${lastCell}`}>
                      {/* Without a recipe, writing one is the next step; otherwise it is there to look at. */}
                      <button
                        type="button"
                        aria-label={`${row.hasRecipe ? 'Recipe' : 'Add recipe'} for ${row.name.en}`}
                        onClick={() => setPanel({ kind: 'recipe', dish: row })}
                        className={`whitespace-nowrap ${row.hasRecipe ? rowAction.secondary : rowAction.primary}`}
                      >
                        <span className={actionText}>{row.hasRecipe ? 'Recipe' : 'Add recipe'}</span>
                        {row.hasRecipe ? <BookOpen size={16} strokeWidth={1.5} aria-hidden="true" className="sm:hidden" /> : <Plus size={16} strokeWidth={1.5} aria-hidden="true" className="sm:hidden" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
        </section>

        <section aria-labelledby="set-menu-costs-title" className="space-y-2">
          <div>
            <h2 id="set-menu-costs-title" className="text-s-lg font-semibold">
              Set menu costs
            </h2>
            <p className="text-muted">The sum of each course&apos;s dish cost.</p>
          </div>
          <TableFrame>
            <table aria-labelledby="set-menu-costs-title" className={costTable(narrow)}>
              <CostColumns narrow={narrow} />
              <CostHead narrow={narrow} />
              <tbody>
                {report.data.setMenus.map((row) => (
                  <tr key={row.setMenuId} aria-label={row.name.en} className="h-9 border-b border-rule bg-paper">
                    <td className={`${cell} ${firstCell}`}>{row.name.en}</td>
                    <td className={`${cell} ${figure}`}>{money(row.netPrice)}</td>
                    <td className={`${cell} ${figure}`}>{row.cost === null ? '—' : money(row.cost)}</td>
                    <CostFigures narrow={narrow} hasRecipe={row.cost !== null} row={row} />
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
        </section>

        <section aria-labelledby="ingredients-title" className="space-y-3">
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="ingredients-title" className="text-s-lg font-semibold">
              Ingredient prices
            </h2>
            <button type="button" onClick={() => setPanel({ kind: 'ingredient' })} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90">
              Add ingredient
            </button>
          </header>
          <PriceListImport />
          <TableFrame edgeFade={false}>
            <table aria-labelledby="ingredients-title" className="tabular w-full min-w-[36rem] border-collapse text-left">
              <thead>
                <tr>
                  <th scope="col" className={`${headCell} ${firstHeadCell}`}>Ingredient</th>
                  <th scope="col" className={`${headCell} w-20 text-right`}>Yield</th>
                  <th scope="col" className={`${headCell} w-36 text-right`}>Price</th>
                  <th scope="col" className={`${headCell} w-32`}>Since</th>
                  <th scope="col" className={`${headCell} ${lastHeadCell} w-44 max-sm:w-20`}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {ingredients.data.map((ingredient) => (
                  <tr key={ingredient.id} className={`h-9 border-b border-rule ${panel !== null && 'ingredient' in panel && panel.ingredient.id === ingredient.id ? 'bg-surface' : 'bg-paper'}`}>
                    <td className={`${cell} ${firstCell} max-sm:max-w-32`}>{ingredient.name}</td>
                    <td className={`${cell} ${figure} text-muted`}>{ingredient.yieldPercent}%</td>
                    <td className={`${cell} ${figure}`}>{ingredient.currentPrice === null ? '—' : `${money(ingredient.currentPrice)} / ${ingredient.unit}`}</td>
                    <td className={`${cell} whitespace-nowrap text-muted`}>{ingredient.currentPriceFrom ? shortDate(ingredient.currentPriceFrom) : '—'}</td>
                    <td className={`space-x-1 py-0.5 pr-1 pl-2 text-right whitespace-nowrap ${lastCell}`}>
                      <button type="button" aria-label={`Price history for ${ingredient.name}`} onClick={() => setPanel({ kind: 'history', ingredient })} className={rowAction.secondary}>
                        <span className={actionText}>History</span>
                        <History size={16} strokeWidth={1.5} aria-hidden="true" className="sm:hidden" />
                      </button>
                      <button type="button" aria-label={`New price for ${ingredient.name}`} onClick={() => setPanel({ kind: 'price', ingredient })} className={rowAction.secondary}>
                        <span className={actionText}>New price</span>
                        <Tag size={16} strokeWidth={1.5} aria-hidden="true" className="sm:hidden" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableFrame>
        </section>
      </div>
    </SidePanelLayout>
  )
}

/**
 * Dish and set menu costs are two tables with one set of fixed column widths, so they line up.
 * Beside an open panel (`narrow`) the page loses a third of its width, so the tables drop Target
 * and Status rather than scroll the figures under the pinned name: the food cost then carries the
 * status as a flag of its own, with the target in its tooltip.
 */
const costTable = (narrow: boolean) => `tabular w-full table-fixed border-collapse text-left max-sm:min-w-0 ${narrow ? 'min-w-[34rem]' : 'min-w-[45rem]'}`

function CostColumns({ narrow }: { narrow: boolean }) {
  return (
    <colgroup>
      {/* On a phone every column has its width (the table is as wide as they add up to), the name's narrowed. */}
      <col className="max-sm:w-32" />
      <col className="w-24" />
      <col className="w-22" />
      <col className={narrow ? 'w-24' : 'w-22'} />
      {!narrow && <col className="w-18" />}
      {!narrow && <col className="w-36" />}
      <col className="w-24 max-sm:w-11" />
    </colgroup>
  )
}

function CostHead({ narrow, actions = false }: { narrow: boolean; /** The dish table's Recipe column, held at the right edge. */ actions?: boolean }) {
  return (
    <thead>
      <tr>
        <th scope="col" className={`${headCell} ${firstHeadCell}`}>Name</th>
        <th scope="col" className={`${headCell} text-right`}>Net price</th>
        <th scope="col" className={`${headCell} text-right`}>Cost</th>
        <th scope="col" className={`${headCell} text-right`}>Food cost</th>
        {!narrow && <th scope="col" className={`${headCell} text-right`}>Target</th>}
        {!narrow && <th scope="col" className={headCell}>Status</th>}
        <th scope="col" className={actions ? `${headCell} ${lastHeadCell}` : headCell}><span className="sr-only">Actions</span></th>
      </tr>
    </thead>
  )
}

type CostFigureRow = { foodCostPercent: number | null; targetFoodCostPercent: number; overTarget: boolean; costIsComplete: boolean }

/** The food cost, target and status cells; narrowed, the status rides on the food cost as a flag. */
function CostFigures({ narrow, hasRecipe, row }: { narrow: boolean; hasRecipe: boolean; row: CostFigureRow }) {
  if (!narrow)
    return (
      <>
        <td className={`${cell} ${figure}`}>{percent(row.foodCostPercent)}</td>
        <td className={`${cell} ${figure} text-muted`}>{row.targetFoodCostPercent}%</td>
        <td className={cell}>
          <CostStatus hasRecipe={hasRecipe} overTarget={row.overTarget} complete={row.costIsComplete} />
        </td>
      </>
    )
  const flag = !hasRecipe ? null : !row.costIsComplete ? { icon: CircleAlert, label: 'Missing prices', tone: 'text-muted' } : row.overTarget ? { icon: TriangleAlert, label: 'Over target', tone: 'text-warning' } : null
  return (
    <td className={`${cell} ${figure}`}>
      <span className="inline-flex items-center gap-1" title={flag ? `${flag.label} (target ${row.targetFoodCostPercent}%)` : undefined}>
        {flag && <flag.icon size={14} strokeWidth={1.5} aria-hidden="true" className={flag.tone} />}
        {flag && <span className="sr-only">{flag.label}</span>}
        {percent(row.foodCostPercent)}
      </span>
    </td>
  )
}

function CostStatus({ hasRecipe, overTarget, complete }: { hasRecipe: boolean; overTarget: boolean; complete: boolean }) {
  if (!hasRecipe) return <span className="text-muted">No recipe</span>
  if (!complete)
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-muted">
        <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" />
        Missing prices
      </span>
    )
  if (overTarget)
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium">
        <TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="text-warning" />
        Over target
      </span>
    )
  return <span className="text-muted">Within target</span>
}

function PriceHistory({ ingredient, onDone }: { ingredient: Ingredient; onDone: () => void }) {
  const history = usePriceHistory(ingredient.id)
  const money = useMoneyFormat()
  return (
    <section aria-label={`Price history for ${ingredient.name}`} className="space-y-3">
      <h3 className="text-s-lg font-semibold">Price history: {ingredient.name}</h3>
      {history.isPending && <p className="text-muted">Loading…</p>}
      {history.data && (
        <table className="tabular w-full border-collapse text-left">
          {/* Short, and inside the sheet: no sticky header, which would slide under the close bar. */}
          <thead className="border-b border-rule text-s-xs text-muted">
            <tr>
              <th scope="col" className="px-3 py-2 font-medium">From</th>
              <th scope="col" className="px-3 py-2 text-right font-medium">Price per {ingredient.unit}</th>
            </tr>
          </thead>
          <tbody>
            {history.data.map((p) => (
              <tr key={p.effectiveFrom} className="h-9 border-b border-rule">
                <td className={cell}>{shortDate(p.effectiveFrom)}</td>
                <td className={`${cell} ${figure}`}>{money(p.pricePerUnit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button type="button" onClick={onDone} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface">
        Close
      </button>
    </section>
  )
}
