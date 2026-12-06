import { useId, useState, type FormEvent } from 'react'
import { fieldErrorsOf } from '../../app/api'
import { FormAlert, SelectField, TextField } from '../ui/fields'
import { allergenLabel } from './allergenLabels'
import { checkMenuItem, focusFirstInvalid, staffProblem } from '../ui/problems'
import { PanelFoot } from '../ui/SidePanel'
import { useArchiveDish, useSaveDish, useVatCategories, type AdminDish, type DishInput, type MenuSection } from './menuAdminApi'

type Props = {
  dish?: AdminDish
  sections: MenuSection[]
  allergenCodes: readonly string[]
  onDone: () => void
  /** Says what was saved, once the panel has closed (see SavedNote). */
  onSaved: (message: string) => void
}

const channelOptions = [
  { code: 'dine-in', label: 'In the restaurant' },
  { code: 'online', label: 'Delivery and takeaway' },
]

export function DishForm({ dish, sections, allergenCodes, onDone, onSaved }: Props) {
  const vatCategories = useVatCategories()
  const save = useSaveDish()
  const archive = useArchiveDish()
  const titleId = useId()
  const [input, setInput] = useState<DishInput>(() => ({
    sectionId: dish?.sectionId ?? sections[0]?.id ?? '',
    name: dish?.name ?? { en: '', ja: '' },
    description: dish?.description ?? { en: '', ja: '' },
    grossPrice: dish?.grossPrice.amount ?? 0,
    vatCategory: dish?.vatCategory ?? 'food',
    allergens: dish?.allergens ?? [],
    channels: dish?.channels ?? ['dine-in', 'online'],
  }))
  const [price, setPrice] = useState(dish ? String(dish.grossPrice.amount) : '')
  // Checked here before sending; the server's own field errors land on the same fields.
  const [tried, setTried] = useState(false)
  const clientErrors = tried ? checkMenuItem(input.name, price, 'grossPrice') : {}
  const errors = { ...fieldErrorsOf(save.error), ...clientErrors }

  const toggleIn = (list: string[], code: string) => (list.includes(code) ? list.filter((c) => c !== code) : [...list, code])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (Object.keys(checkMenuItem(input.name, price, 'grossPrice')).length > 0) {
      focusFirstInvalid(event.currentTarget as HTMLFormElement)
      return
    }
    save.mutate({ id: dish?.id, input: { ...input, grossPrice: Number(price.replace(',', '.')) } }, {
      onSuccess: () => {
        onSaved(`${input.name.en} saved.`)
        onDone()
      },
    })
  }

  const generalError = Object.keys(clientErrors).length > 0 ? 'Check the highlighted fields.' :
    save.isError ? staffProblem(save.error, 'The changes could not be saved.') : archive.isError ? staffProblem(archive.error, 'It could not be removed.') : null

  return (
    <form aria-labelledby={titleId} onSubmit={submit} noValidate className="space-y-3">
      <h2 id={titleId} className="text-s-lg font-semibold">
        {dish ? `Edit ${dish.name.en}` : 'New dish'}
      </h2>

      <SelectField label="Menu section" value={input.sectionId} onChange={(e) => setInput({ ...input, sectionId: e.target.value })} errors={errors.sectionId}>
        {sections.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name.en}
          </option>
        ))}
      </SelectField>
      <TextField label="Name (English)" value={input.name.en} onChange={(e) => setInput({ ...input, name: { ...input.name, en: e.target.value } })} errors={errors['name.en'] ?? errors.name} />
      <TextField label="Name (Japanese)" lang="ja" value={input.name.ja} onChange={(e) => setInput({ ...input, name: { ...input.name, ja: e.target.value } })} errors={errors['name.ja']} />
      <TextField label="Description (English)" value={input.description.en} onChange={(e) => setInput({ ...input, description: { ...input.description, en: e.target.value } })} />
      <TextField label="Description (Japanese)" lang="ja" value={input.description.ja} onChange={(e) => setInput({ ...input, description: { ...input.description, ja: e.target.value } })} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Price incl. VAT" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} errors={errors.grossPrice} />
        <SelectField label="VAT category" value={input.vatCategory} onChange={(e) => setInput({ ...input, vatCategory: e.target.value })} errors={errors.vatCategory}>
          {(vatCategories.data ?? [{ code: input.vatCategory, name: input.vatCategory, ratePercent: 0 }]).map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} {c.ratePercent ? `(${c.ratePercent}%)` : ''}
            </option>
          ))}
        </SelectField>
      </div>

      <fieldset>
        <legend className="font-medium">Allergens</legend>
        <div className="mt-1 grid grid-cols-2 gap-x-3">
          {allergenCodes.map((code) => (
            <label key={code} className="flex min-h-6 items-center gap-2">
              <input type="checkbox" checked={input.allergens.includes(code)} onChange={() => setInput({ ...input, allergens: toggleIn(input.allergens, code) })} />
              {allergenLabel(code)}
            </label>
          ))}
        </div>
        {errors.allergens && <p className="mt-1 text-s-xs text-error">{errors.allergens[0]}</p>}
      </fieldset>

      <fieldset>
        <legend className="font-medium">Channels</legend>
        {channelOptions.map((c) => (
          <label key={c.code} className="flex min-h-6 items-center gap-2">
            <input type="checkbox" checked={input.channels.includes(c.code)} onChange={() => setInput({ ...input, channels: toggleIn(input.channels, c.code) })} />
            {c.label}
          </label>
        ))}
      </fieldset>

      {generalError && (
        <FormAlert>{generalError}</FormAlert>
      )}

      <PanelFoot>
        <button type="submit" disabled={save.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
          Save dish
        </button>
        <button type="button" onClick={onDone} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface">
          Cancel
        </button>
        {dish && (
          <button
            type="button"
            disabled={archive.isPending}
            onClick={() =>
              archive.mutate(dish.id, {
                onSuccess: () => {
                  onSaved(`${dish.name.en} removed from the menu.`)
                  onDone()
                },
              })
            }
            className="ml-auto h-8 rounded-sm px-3 text-error underline-offset-2 hover:underline disabled:opacity-60"
          >
            Remove from menu
          </button>
        )}
      </PanelFoot>
    </form>
  )
}
