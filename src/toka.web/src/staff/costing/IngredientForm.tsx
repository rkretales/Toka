import { useId, useState, type FormEvent } from 'react'
import { fieldErrorsOf } from '../../app/api'
import { DateInput, SelectField, TextField } from '../ui/fields'
import { parseAmount, useCreateIngredient, type Ingredient } from './costingApi'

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
  const errors = fieldErrorsOf(create.error)

  const submit = (event: FormEvent) => {
    event.preventDefault()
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
      <div className="flex gap-2">
        <button type="submit" disabled={create.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
          Save ingredient
        </button>
        <button type="button" onClick={onDone} className="h-8 rounded-sm border border-rule px-3 hover:bg-surface">
          Cancel
        </button>
      </div>
    </form>
  )
}
