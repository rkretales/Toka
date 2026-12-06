import { useQuery } from '@tanstack/react-query'
import { CircleAlert, Trash2, TriangleAlert } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { api, ApiProblem } from '../../app/api'
import { useMoneyFormat } from '../settingsApi'
import { FormAlert } from '../ui/fields'
import { friendly, staffProblem } from '../ui/problems'
import { PanelFoot } from '../ui/SidePanel'
import { foodCostPercent, formatPercent, portionCost, useIngredients, usePrepRecipes, useSaveRecipe, type DishCostRow, type RecipeLine } from './costingApi'

type Row = { key: number; item: string; quantity: string }

const toItem = (line: RecipeLine) => (line.ingredientId ? `ingredient:${line.ingredientId}` : `prep:${line.prepRecipeId}`)

/** A Recipe is quantities of Ingredients (in their purchase unit) and Prep Recipes (in their output unit). */
export function RecipeForm({ dish, onDone, onSaved }: { dish: DishCostRow; onDone: () => void; onSaved: (message: string) => void }) {
  const recipe = useQuery({ queryKey: ['staff', 'costing', 'recipe', dish.dishId], queryFn: () => api<{ lines: RecipeLine[] }>(`/api/staff/costing/recipes/${dish.dishId}`) })
  if (recipe.isPending) return <p className="text-muted">Loading recipe…</p>
  if (recipe.isError) return <p role="alert">The recipe could not be loaded.</p>
  return <RecipeEditor dish={dish} initial={recipe.data.lines} onDone={onDone} onSaved={onSaved} />
}

function RecipeEditor({ dish, initial, onDone, onSaved }: { dish: DishCostRow; initial: RecipeLine[]; onDone: () => void; onSaved: (message: string) => void }) {
  const titleId = useId()
  const ingredients = useIngredients()
  const preps = usePrepRecipes()
  const save = useSaveRecipe(dish.dishId)
  const [rows, setRows] = useState<Row[]>(() => initial.map((line, i) => ({ key: i, item: toItem(line), quantity: String(line.quantity) })))
  const [tried, setTried] = useState(false)

  const unitOf = (item: string) => {
    const [kind, id] = item.split(':')
    return kind === 'prep' ? preps.data?.find((p) => p.id === id)?.outputUnit : ingredients.data?.find((i) => i.id === id)?.unit
  }

  const lines = rows.map((row): RecipeLine => {
    const [kind, id] = row.item.split(':')
    return { ingredientId: kind === 'ingredient' ? id : null, prepRecipeId: kind === 'prep' ? id : null, quantity: Number(row.quantity.replace(',', '.')) }
  })
  const isComplete = (l: RecipeLine) => Boolean(l.ingredientId || l.prepRecipeId) && l.quantity > 0

  // The cost as it stands, line by line, before anything is saved; a half-written line adds nothing yet.
  const money = useMoneyFormat()
  const live = ingredients.data && preps.data ? portionCost(lines.filter(isComplete), ingredients.data, preps.data) : null
  const livePercent = live ? foodCostPercent(live.cost, dish.netPrice) : null
  const overTarget = live !== null && dish.netPrice > 0 && (live.cost / dish.netPrice) * 100 > dish.targetFoodCostPercent

  // Each line says what it lacks, under the field; focus goes to the first one.
  const lineProblems = (index: number) => {
    if (!tried) return { item: undefined, quantity: undefined }
    const line = lines[index]
    return {
      item: line.ingredientId || line.prepRecipeId ? undefined : 'Choose an item.',
      quantity: line.quantity > 0 ? undefined : 'Enter a quantity above zero.',
    }
  }
  const incomplete = tried && !lines.every(isComplete)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (!lines.every(isComplete)) {
      const form = event.currentTarget as HTMLFormElement
      requestAnimationFrame(() => form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    save.mutate(
      { lines },
      {
        onSuccess: () => {
          onSaved(`Recipe for ${dish.name.en} saved.`)
          onDone()
        },
      },
    )
  }

  const serverProblem = save.isError ? (save.error instanceof ApiProblem && Object.values(save.error.errors)[0]?.[0] ? friendly(Object.values(save.error.errors)[0][0], 'line') : staffProblem(save.error, 'The recipe could not be saved.')) : null

  // Removing a line moves focus to the line that takes its place, or to Add line when it was the last.
  const remove = (index: number, list: HTMLElement | null) => {
    setRows(rows.filter((_, i) => i !== index))
    requestAnimationFrame(() => {
      const next = list?.querySelectorAll<HTMLElement>('li select')[index] ?? list?.parentElement?.querySelector<HTMLElement>('[data-add-line]')
      next?.focus()
    })
  }

  return (
    <form aria-labelledby={titleId} onSubmit={submit} noValidate className="space-y-3">
      <h3 id={titleId} className="text-s-lg font-semibold">
        Recipe: {dish.name.en}
      </h3>
      {live && (
        <div aria-live="polite" className="space-y-0.5">
          <p className="tabular">
            Cost per portion <span className="font-semibold">{money(live.cost)}</span> · Food cost <span className="font-semibold">{formatPercent(livePercent)}</span>
          </p>
          {overTarget && (
            <p className="flex items-center gap-1.5 text-s-xs font-medium">
              <TriangleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="text-warning" />
              {`Over the ${dish.targetFoodCostPercent}% target`}
            </p>
          )}
          {!live.complete && (
            <p className="flex items-center gap-1.5 text-s-xs text-muted">
              <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" />
              An item has no price yet, so the cost is short.
            </p>
          )}
        </div>
      )}
      <p className="text-s-xs text-muted">Quantities are for one portion, in each item&apos;s unit. A glass is a fraction of a bottle: 1/7 of 720 ml is 0.143.</p>
      <ul className="divide-y divide-rule border-y border-rule">
        {rows.map((row, index) => {
          const problems = lineProblems(index)
          return (
          // One row when the panel is wide enough; otherwise the quantity wraps under the item, whose
          // name stays readable in full (a 720 ml bottle and a 1.8 l one differ only at the end).
          <li key={row.key} className="flex flex-wrap items-start gap-2 py-2">
            <label className="block min-w-0 flex-[1_1_13rem]">
              <span className="block text-s-xs font-medium">Item</span>
              <select
                value={row.item}
                onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, item: e.target.value } : r)))}
                aria-invalid={problems.item ? true : undefined}
                aria-describedby={problems.item ? `line-${row.key}-item` : undefined}
                className="mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2 aria-invalid:border-error"
              >
                <option value="">Choose…</option>
                <optgroup label="Prep recipes">
                  {preps.data?.map((p) => (
                    <option key={p.id} value={`prep:${p.id}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Ingredients">
                  {ingredients.data?.map((i) => (
                    <option key={i.id} value={`ingredient:${i.id}`}>
                      {i.name}
                    </option>
                  ))}
                </optgroup>
              </select>
              {problems.item && <LineError id={`line-${row.key}-item`}>{problems.item}</LineError>}
            </label>
            {/* Wide enough for a fraction of a bottle in full (0.142857), with the unit beside it. */}
            <div className="flex items-start gap-1.5">
              <label className="block w-[6.5rem]">
                <span className="block text-s-xs font-medium">Quantity</span>
                <input
                  inputMode="decimal"
                  value={row.quantity}
                  onChange={(e) => setRows(rows.map((r, i) => (i === index ? { ...r, quantity: e.target.value } : r)))}
                  aria-invalid={problems.quantity ? true : undefined}
                  aria-describedby={problems.quantity ? `line-${row.key}-quantity` : undefined}
                  className="tabular mt-1 h-8 w-[6.5rem] rounded-sm border border-field-edge bg-paper px-2 text-right aria-invalid:border-error"
                />
              </label>
              {/* The unit and the bin sit level with the fields, under an empty label line, even when a line shows an error. */}
              <span className="w-11 text-s-xs text-muted">
                <span aria-hidden="true" className="invisible block font-medium">
                  &nbsp;
                </span>
                <span className="mt-1 flex h-8 items-center truncate">{unitOf(row.item) ?? ''}</span>
              </span>
            </div>
            <span className="text-s-xs">
              <span aria-hidden="true" className="invisible block font-medium">
                &nbsp;
              </span>
              <button
                type="button"
                aria-label={`Remove line ${index + 1}`}
                onClick={(event) => remove(index, event.currentTarget.closest('ul'))}
                className="mt-1 grid size-8 place-items-center rounded-sm text-muted hover:text-ink"
              >
                <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </span>
            {/* The quantity's error runs under the whole line, so it reads in one go and moves nothing beside it. */}
            {problems.quantity && (
              <div className="-mt-1 basis-full">
                <LineError id={`line-${row.key}-quantity`}>{problems.quantity}</LineError>
              </div>
            )}
          </li>
          )
        })}
      </ul>
      <button
        type="button"
        data-add-line=""
        onClick={(event) => {
          // The new line's item is the next thing to choose, so focus goes there.
          const list = event.currentTarget.previousElementSibling
          setRows([...rows, { key: Date.now(), item: '', quantity: '' }])
          requestAnimationFrame(() => [...(list?.querySelectorAll<HTMLElement>('li select') ?? [])].at(-1)?.focus())
        }}
        className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface"
      >
        Add line
      </button>
      {incomplete ? <FormAlert>Check the highlighted lines.</FormAlert> : serverProblem && <FormAlert>{serverProblem}</FormAlert>}
      <PanelFoot>
        <button type="submit" disabled={save.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
          Save recipe
        </button>
        <button type="button" onClick={onDone} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface">
          Cancel
        </button>
      </PanelFoot>
    </form>
  )
}

/** A recipe line's own error, under the field, with its icon. */
function LineError({ id, children }: { id: string; children: string }) {
  return (
    <span id={id} className="mt-1 flex items-start gap-1 text-s-xs text-error">
      <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-px shrink-0" />
      {children}
    </span>
  )
}
