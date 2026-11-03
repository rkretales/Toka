import { CircleAlert, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useCostReport, useIngredients, useMarginAlerts, type DishCostRow, type Ingredient } from './costingApi'
import { NewPriceForm } from './NewPriceForm'

const eur = (amount: number) => new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' }).format(amount)
const percent = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)}%`)

/** Food cost at a glance: what needs attention first, then every dish, then the prices behind them. */
export function CostingPage() {
  const report = useCostReport()
  const alerts = useMarginAlerts()
  const ingredients = useIngredients()
  const [pricing, setPricing] = useState<Ingredient | null>(null)

  if (report.isPending || alerts.isPending || ingredients.isPending) return <p className="text-muted">Loading costs…</p>
  if (report.isError || alerts.isError || ingredients.isError) return <p role="alert">Costs could not be loaded. Refresh to try again.</p>

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-s-xl font-semibold">Costing</h1>
        <p className="text-muted">Food cost is dish cost over the price excluding VAT, at today&apos;s ingredient prices.</p>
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
          <thead className="border-b border-rule text-s-xs text-muted">
            <tr>
              <th scope="col" className="py-1 font-medium">Dish</th>
              <th scope="col" className="py-1 text-right font-medium">Net price</th>
              <th scope="col" className="py-1 text-right font-medium">Cost</th>
              <th scope="col" className="py-1 text-right font-medium">Food cost</th>
              <th scope="col" className="py-1 text-right font-medium">Target</th>
              <th scope="col" className="py-1 pl-4 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {report.data.dishes.map((row) => (
              <CostRow key={row.dishId} row={row} />
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="ingredients-title" className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <div>
          <h2 id="ingredients-title" className="text-s-lg font-semibold">
            Ingredient prices
          </h2>
          <table aria-labelledby="ingredients-title" className="tabular mt-2 w-full border-collapse text-left">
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
                  <td className="py-1 text-right">{ingredient.currentPrice === null ? '—' : `${eur(ingredient.currentPrice)} / ${ingredient.unit}`}</td>
                  <td className="py-1 pl-4 text-muted">{ingredient.currentPriceFrom ?? '—'}</td>
                  <td className="py-1 text-right">
                    <button
                      type="button"
                      aria-label={`New price for ${ingredient.name}`}
                      onClick={() => setPricing(ingredient)}
                      className="h-7 rounded-sm px-2 underline-offset-2 hover:underline"
                    >
                      New price
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pricing && <NewPriceForm key={pricing.id} ingredient={pricing} onDone={() => setPricing(null)} />}
      </section>
    </div>
  )
}

function CostRow({ row }: { row: DishCostRow }) {
  return (
    <tr aria-label={row.name.en} className="h-9 border-b border-rule">
      <td className="py-1">{row.name.en}</td>
      <td className="py-1 text-right">{eur(row.netPrice)}</td>
      <td className="py-1 text-right">{row.cost === null ? '—' : eur(row.cost)}</td>
      <td className="py-1 text-right">{percent(row.foodCostPercent)}</td>
      <td className="py-1 text-right text-muted">{row.targetFoodCostPercent}%</td>
      <td className="py-1 pl-4">
        {!row.hasRecipe ? (
          <span className="text-muted">No recipe</span>
        ) : row.overTarget ? (
          <span className="inline-flex items-center gap-1.5 font-medium">
            <TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="text-warning" />
            Over target
          </span>
        ) : !row.costIsComplete ? (
          <span className="inline-flex items-center gap-1.5 text-muted">
            <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" />
            Missing prices
          </span>
        ) : (
          <span className="text-muted">Within target</span>
        )}
      </td>
    </tr>
  )
}
