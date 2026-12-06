import { useId, useState, type FormEvent } from 'react'
import { ApiProblem, fieldErrorsOf } from '../../app/api'
import { DateInput, FormAlert, SelectField, TextField } from '../ui/fields'
import { focusFirstInvalid, staffProblem } from '../ui/problems'
import { PanelFoot } from '../ui/SidePanel'
import { parseAmount, priceProblem, useCreateIngredient, yieldProblem, type Ingredient } from './costingApi'

const units: Ingredient['unit'][] = ['kg', 'litre', 'piece', 'bottle']

/** A new Ingredient starts its Price History with its first price. */
export function IngredientForm({ today, onDone, onSaved }: { today: string; onDone: () => void; onSaved: (message: string) => void }) {
  const titleId = useId()
  const create = useCreateIngredient()
  const [name, setName] = useState('')
  const [unit, setUnit] = useState<Ingredient['unit']>('kg')
  const [yieldPercent, setYieldPercent] = useState('100')
  const [price, setPrice] = useState('')
  const [from, setFrom] = useState(today)
  // Checked here before sending, as every staff form is; the server's own field errors land on the same fields.
  const [tried, setTried] = useState(false)
  const check = () => {
    const found: Record<string, string[]> = {}
    if (name.trim() === '') found.name = ['Enter its name.']
    else if (name.trim().length > 120) found.name = ['Keep the name to 120 characters.']
    const badYield = yieldProblem(yieldPercent)
    if (badYield) found.yieldPercent = [badYield]
    const badPrice = priceProblem(price)
    if (badPrice) found.pricePerUnit = [badPrice]
    return found
  }
  const clientErrors = tried ? check() : {}
  const errors = { ...fieldErrorsOf(create.error), ...clientErrors }
  // A refusal no field is to blame for (or a fault) is said in the form, not lost.
  const serverProblem = create.isError && !(create.error instanceof ApiProblem && Object.keys(create.error.errors).length > 0) ? staffProblem(create.error, 'The ingredient could not be saved.') : null

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (Object.keys(check()).length > 0) {
      focusFirstInvalid(event.currentTarget as HTMLFormElement)
      return
    }
    create.mutate(
      { name, unit, yieldPercent: parseAmount(yieldPercent), pricePerUnit: parseAmount(price), effectiveFrom: from },
      {
        onSuccess: () => {
          onSaved(`${name.trim()} added.`)
          onDone()
        },
      },
    )
  }

  return (
    <form aria-labelledby={titleId} onSubmit={submit} noValidate className="space-y-3">
      <h3 id={titleId} className="text-s-lg font-semibold">
        New ingredient
      </h3>
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} errors={errors.name} />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label="Purchase unit" value={unit} onChange={(e) => setUnit(e.target.value as Ingredient['unit'])}>
          {units.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </SelectField>
        <TextField label="Yield %" inputMode="decimal" value={yieldPercent} onChange={(e) => setYieldPercent(e.target.value)} errors={errors.yieldPercent} hint="Usable share after trimming." />
        <TextField label="Price per unit" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} errors={errors.pricePerUnit} />
        <DateInput label="From" value={from} onChange={setFrom} errors={errors.effectiveFrom} align="end" />
      </div>
      {Object.keys(clientErrors).length > 0 ? <FormAlert>Check the highlighted fields.</FormAlert> : serverProblem && <FormAlert>{serverProblem}</FormAlert>}
      <PanelFoot>
        <button type="submit" disabled={create.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
          Save ingredient
        </button>
        <button type="button" onClick={onDone} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface">
          Cancel
        </button>
      </PanelFoot>
    </form>
  )
}
