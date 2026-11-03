import { CircleAlert, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useMoneyFormat } from '../settingsApi'
import { formatPercent as percent, useCostReport, useIngredients, useMarginAlerts, usePriceHistory, type DishCostRow, type Ingredient } from './costingApi'
import { IngredientForm } from './IngredientForm'
import { NewPriceForm } from './NewPriceForm'
import { PriceListImport } from './PriceListImport'
import { RecipeForm } from './RecipeForm'

type Panel = { kind: 'price' | 'history'; ingredient: Ingredient } | { kind: 'recipe'; dish: DishCostRow } | { kind: 'ingredient' } | null

const panelButton = 'h-7 rounded-sm px-2 underline-offset-2 hover:underline'

/** Food cost at a glance: what needs attention first, then every dish, then the prices behind them. */
export function CostingPage() {
  const report = useCostReport()
  const alerts = useMarginAlerts()
  const ingredients = useIngredients()
  const money = useMoneyFormat()
  const [panel, setPanel] = useState<Panel>(null)

  if (report.isPending || alerts.isPending || ingredients.isPending) return <p className="text-muted">Loading costs…</p>
  if (report.isError || alerts.isError || ingredients.isError) return <p role="alert">Costs could not be loaded. Refresh to try again.</p>

  const today = report.data.on
  const close = () => setPanel(null)

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
      <div className="min-w-0 space-y-8">
        <header>
          <h1 className="text-s-xl font-semibold">Costing</h1>
          <p className="text-muted">Food cost is dish cost over the price excluding VAT, at the ingredient prices in effect today.</p>
        </header>

        <section aria-labelledby="alerts-title">
          <h2 id="alerts-title" className="text-s-lg font-semibold">
            Margin alerts
          </h2>
          {alerts.data.length === 0 ? (
            <p className="mt-1 text-muted">Every costed dish is within its target.</p>
          ) : (
            <ul aria-labelledby="alerts-title" className="mt-2 divide-y divide-rule border-y border-rule">
              {alerts.data.map((alert) => (
                <li key={alert.id} className="flex h-9 items-center gap-2">
                  <TriangleAlert size={16} strokeWidth={1.5} aria-hidden="true" className="text-warning" />
                  <span className="font-medium">{alert.name.en}</span>
                  <span className="text-muted">{alert.kind === 'set-menu' ? 'set menu' : ''}</span>
                  <span className="tabular ml-auto">{`${percent(alert.foodCostPercent)} (target ${alert.targetFoodCostPercent}%)`}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="costs-title">
          <h2 id="costs-title" className="text-s-lg font-semibold">
            Dish costs
          </h2>
          <table aria-labelledby="costs-title" className="tabular mt-2 w-full border-collapse text-left">
            <CostHead />
            <tbody>
              {report.data.dishes.map((row) => (
                <tr key={row.dishId} aria-label={row.name.en} className="h-9 border-b border-rule">
                  <td className="py-1">{row.name.en}</td>
                  <td className="py-1 text-right">{money(row.netPrice)}</td>
                  <td className="py-1 text-right">{row.cost === null ? '—' : money(row.cost)}</td>
                  <td className="py-1 text-right">{percent(row.foodCostPercent)}</td>
                  <td className="py-1 text-right text-muted">{row.targetFoodCostPercent}%</td>
                  <td className="py-1 pl-4">
                    <CostStatus hasRecipe={row.hasRecipe} overTarget={row.overTarget} complete={row.costIsComplete} />
                  </td>
                  <td className="py-1 text-right">
                    <button type="button" aria-label={`Recipe for ${row.name.en}`} onClick={() => setPanel({ kind: 'recipe', dish: row })} className={panelButton}>
                      Recipe
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="set-menu-costs-title">
          <h2 id="set-menu-costs-title" className="text-s-lg font-semibold">
            Set menu costs
          </h2>
          <p className="text-muted">The sum of each course&apos;s dish cost.</p>
          <table aria-labelledby="set-menu-costs-title" className="tabular mt-2 w-full border-collapse text-left">
            <CostHead />
            <tbody>
              {report.data.setMenus.map((row) => (
                <tr key={row.setMenuId} aria-label={row.name.en} className="h-9 border-b border-rule">
                  <td className="py-1">{row.name.en}</td>
                  <td className="py-1 text-right">{money(row.netPrice)}</td>
                  <td className="py-1 text-right">{row.cost === null ? '—' : money(row.cost)}</td>
                  <td className="py-1 text-right">{percent(row.foodCostPercent)}</td>
                  <td className="py-1 text-right text-muted">{row.targetFoodCostPercent}%</td>
                  <td className="py-1 pl-4">
                    <CostStatus hasRecipe={row.cost !== null} overTarget={row.overTarget} complete={row.costIsComplete} />
                  </td>
                  <td />
                </tr>
              ))}
            </tbody>
          </table>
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
          <table aria-labelledby="ingredients-title" className="tabular w-full border-collapse text-left">
            <thead className="border-b border-rule text-s-xs text-muted">
              <tr>
                <th scope="col" className="py-1 font-medium">Ingredient</th>
                <th scope="col" className="py-1 text-right font-medium">Yield</th>
                <th scope="col" className="py-1 text-right font-medium">Price</th>
                <th scope="col" className="py-1 pl-4 font-medium">Since</th>
                <th scope="col" className="py-1"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {ingredients.data.map((ingredient) => (
                <tr key={ingredient.id} className="h-9 border-b border-rule">
                  <td className="py-1">{ingredient.name}</td>
                  <td className="py-1 text-right text-muted">{ingredient.yieldPercent}%</td>
                  <td className="py-1 text-right">{ingredient.currentPrice === null ? '—' : `${money(ingredient.currentPrice)} / ${ingredient.unit}`}</td>
                  <td className="py-1 pl-4 text-muted">{ingredient.currentPriceFrom ?? '—'}</td>
                  <td className="py-1 text-right whitespace-nowrap">
                    <button type="button" aria-label={`Price history for ${ingredient.name}`} onClick={() => setPanel({ kind: 'history', ingredient })} className={panelButton}>
                      History
                    </button>
                    <button type="button" aria-label={`New price for ${ingredient.name}`} onClick={() => setPanel({ kind: 'price', ingredient })} className={panelButton}>
                      New price
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      <aside aria-label="Edit" className="xl:sticky xl:top-4 xl:self-start">
        {panel?.kind === 'price' && <NewPriceForm key={panel.ingredient.id} ingredient={panel.ingredient} today={today} onDone={close} />}
        {panel?.kind === 'history' && <PriceHistory key={panel.ingredient.id} ingredient={panel.ingredient} onDone={close} />}
        {panel?.kind === 'recipe' && <RecipeForm key={panel.dish.dishId} dish={panel.dish} onDone={close} />}
        {panel?.kind === 'ingredient' && <IngredientForm today={today} onDone={close} />}
      </aside>
    </div>
  )
}

function CostHead() {
  return (
    <thead className="border-b border-rule text-s-xs text-muted">
      <tr>
        <th scope="col" className="py-1 font-medium">Name</th>
        <th scope="col" className="py-1 text-right font-medium">Net price</th>
        <th scope="col" className="py-1 text-right font-medium">Cost</th>
        <th scope="col" className="py-1 text-right font-medium">Food cost</th>
        <th scope="col" className="py-1 text-right font-medium">Target</th>
        <th scope="col" className="py-1 pl-4 font-medium">Status</th>
        <th scope="col" className="py-1"><span className="sr-only">Actions</span></th>
      </tr>
    </thead>
  )
}

function CostStatus({ hasRecipe, overTarget, complete }: { hasRecipe: boolean; overTarget: boolean; complete: boolean }) {
  if (!hasRecipe) return <span className="text-muted">No recipe</span>
  if (!complete)
    return (
      <span className="inline-flex items-center gap-1.5 text-muted">
        <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" />
        Missing prices
      </span>
    )
  if (overTarget)
    return (
      <span className="inline-flex items-center gap-1.5 font-medium">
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
    <section aria-label={`Price history for ${ingredient.name}`} className="space-y-3 border border-rule bg-surface p-4">
      <h3 className="font-semibold">Price history: {ingredient.name}</h3>
      {history.isPending && <p className="text-muted">Loading…</p>}
      {history.data && (
        <table className="tabular w-full text-left">
          <thead className="border-b border-rule text-s-xs text-muted">
            <tr>
              <th scope="col" className="py-1 font-medium">From</th>
              <th scope="col" className="py-1 text-right font-medium">Price per {ingredient.unit}</th>
            </tr>
          </thead>
          <tbody>
            {history.data.map((p) => (
              <tr key={p.effectiveFrom} className="h-8 border-b border-rule">
                <td>{p.effectiveFrom}</td>
                <td className="text-right">{money(p.pricePerUnit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <button type="button" onClick={onDone} className="h-8 rounded-sm border border-rule px-3 hover:bg-paper">
        Close
      </button>
    </section>
  )
}
