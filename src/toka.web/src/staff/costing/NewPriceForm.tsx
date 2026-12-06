import { TriangleAlert } from 'lucide-react'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { ApiProblem, fieldErrorsOf } from '../../app/api'
import { DateInput, FormAlert, TextField } from '../ui/fields'
import { staffProblem } from '../ui/problems'
import { focusFirstInvalid } from '../ui/problems'
import { PanelFoot } from '../ui/SidePanel'
import { formatPercent as percent, parseAmount, priceProblem, usePricePreview, useSavePrice, type Ingredient, type NewPrice } from './costingApi'

/** A new price is checked against every recipe that uses it before it is saved (R11). */
export function NewPriceForm({ ingredient, today, onDone, onSaved }: { ingredient: Ingredient; today: string; onDone: () => void; onSaved: (message: string) => void }) {
  const titleId = useId()
  const impactId = useId()
  const preview = usePricePreview(ingredient.id)
  const save = useSavePrice(ingredient.id)
  const [price, setPrice] = useState('')
  const [from, setFrom] = useState(today)
  const [checked, setChecked] = useState<NewPrice | null>(null)

  const current: NewPrice = { pricePerUnit: parseAmount(price), effectiveFrom: from }
  const stillChecked = checked !== null && checked.pricePerUnit === current.pricePerUnit && checked.effectiveFrom === current.effectiveFrom
  // The price is checked here before its impact is (the API would refuse it anyway).
  const [tried, setTried] = useState(false)
  const badPrice = tried ? priceProblem(price) : null
  const impact = stillChecked && preview.data ? preview.data : null
  useEffect(() => {
    if (impact) document.getElementById(impactId)?.focus()
  }, [impact, impactId])
  const errors: Record<string, string[] | undefined> = { ...fieldErrorsOf(preview.error), ...fieldErrorsOf(save.error), ...(badPrice ? { pricePerUnit: [badPrice] } : {}) }
  const failure = [preview.error, save.error].find((e) => e instanceof ApiProblem && Object.keys(e.errors).length === 0) as ApiProblem | undefined

  const check = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (priceProblem(price)) {
      focusFirstInvalid(event.currentTarget as HTMLFormElement)
      return
    }
    preview.mutate(current, { onSuccess: () => setChecked(current) })
  }

  return (
    <form aria-labelledby={titleId} onSubmit={check} noValidate className="space-y-3">
      <h3 id={titleId} className="text-s-lg font-semibold">
        New price for {ingredient.name}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        <TextField label={`Price per ${ingredient.unit}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} errors={errors.pricePerUnit} />
        <DateInput label="From" value={from} onChange={setFrom} errors={errors.effectiveFrom} align="end" />
      </div>
      <p className="text-s-xs text-muted">Net of VAT, per purchase unit. A future date records the price ahead.</p>

      {stillChecked && preview.data && (
        <div>
          <p id={impactId} tabIndex={-1} className="font-medium focus:outline-hidden">
            {preview.data.affected.length === 0 ? 'No recipe uses this ingredient.' : 'Dishes affected'}
          </p>
          {preview.data.affected.length > 0 && (
            <ul aria-labelledby={impactId} className="mt-1 divide-y divide-rule border-y border-rule">
              {preview.data.affected.map((a) => (
                <li key={a.id} className="flex min-h-8 flex-wrap items-center gap-x-2 py-1">
                  <span>{a.name.en}</span>
                  <span className="tabular ml-auto">{`${percent(a.foodCostPercentBefore)} → ${percent(a.foodCostPercentAfter)}`}</span>
                  {a.crossesTarget && (
                    <span className="inline-flex w-full items-center gap-1.5 text-s-xs font-medium">
                      <TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="text-warning" />
                      Goes over target
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {badPrice ? (
        <FormAlert>Check the highlighted field.</FormAlert>
      ) : (
        failure && <FormAlert>{staffProblem(failure, preview.error ? 'The impact could not be checked.' : 'The price could not be saved.')}</FormAlert>
      )}

      <PanelFoot>
        {stillChecked ? (
          <button
            type="button"
            disabled={save.isPending}
            onClick={() =>
              save.mutate(current, {
                onSuccess: () => {
                  onSaved(`New price for ${ingredient.name} saved.`)
                  onDone()
                },
              })
            }
            className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60"
          >
            Save price
          </button>
        ) : (
          <button type="submit" disabled={preview.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
            Check impact
          </button>
        )}
        <button type="button" onClick={onDone} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface">
          Cancel
        </button>
      </PanelFoot>
    </form>
  )
}
