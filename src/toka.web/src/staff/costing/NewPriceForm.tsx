import { TriangleAlert } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { ApiProblem, fieldErrorsOf } from '../../app/api'
import { TextField } from '../ui/fields'
import { usePricePreview, useSavePrice, type Ingredient, type NewPrice } from './costingApi'

const todayIso = () => new Date().toISOString().slice(0, 10)
const percent = (value: number | null) => (value === null ? '—' : `${value.toFixed(1)}%`)

/** A new price is checked against every recipe that uses it before it is saved (R11). */
export function NewPriceForm({ ingredient, onDone }: { ingredient: Ingredient; onDone: () => void }) {
  const titleId = useId()
  const impactId = useId()
  const preview = usePricePreview(ingredient.id)
  const save = useSavePrice(ingredient.id)
  const [price, setPrice] = useState('')
  const [from, setFrom] = useState(todayIso)
  const [checked, setChecked] = useState<NewPrice | null>(null)

  const current: NewPrice = { pricePerUnit: Number(price), effectiveFrom: from }
  const stillChecked = checked !== null && checked.pricePerUnit === current.pricePerUnit && checked.effectiveFrom === current.effectiveFrom
  const errors = { ...fieldErrorsOf(preview.error), ...fieldErrorsOf(save.error) }
  const failure = [preview.error, save.error].find((e) => e instanceof ApiProblem && Object.keys(e.errors).length === 0) as ApiProblem | undefined

  const check = (event: FormEvent) => {
    event.preventDefault()
    preview.mutate(current, { onSuccess: () => setChecked(current) })
  }

  return (
    <form aria-labelledby={titleId} onSubmit={check} noValidate className="h-fit space-y-3 border border-rule bg-surface p-4">
      <h3 id={titleId} className="font-semibold">
        New price for {ingredient.name}
      </h3>
      <div className="grid grid-cols-2 gap-3">
        <TextField label={`Price per ${ingredient.unit}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} errors={errors.pricePerUnit} />
        <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} errors={errors.effectiveFrom} />
      </div>
      <p className="text-s-xs text-muted">Net of VAT, per purchase unit. A future date records the price ahead.</p>

      {stillChecked && preview.data && (
        <div>
          <p id={impactId} className="font-medium">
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

      {failure && (
        <p role="alert" className="text-error">
          {failure.title}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {stillChecked ? (
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate(current, { onSuccess: onDone })}
            className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60"
          >
            Save price
          </button>
        ) : (
          <button type="submit" disabled={preview.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
            Check impact
          </button>
        )}
        <button type="button" onClick={onDone} className="h-8 rounded-sm border border-rule px-3 hover:bg-paper">
          Cancel
        </button>
      </div>
    </form>
  )
}
