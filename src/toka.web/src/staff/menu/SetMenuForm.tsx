import { ArrowDown, ArrowUp, ChevronRight, CircleAlert, Plus, Trash2 } from 'lucide-react'
import { useId, useRef, useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { fieldErrorsOf } from '../../app/api'
import type { Localized } from '../../app/types'
import { allergens as allergenOrder } from '../../guest/menu/allergens'
import { FormAlert, SelectField, TextField } from '../ui/fields'
import { allergenList } from './allergenLabels'
import { checkMenuItem, focusFirstInvalid, staffProblem } from '../ui/problems'
import { PanelFoot } from '../ui/SidePanel'
import {
  setMenuKinds,
  setMenuVatCategory,
  useArchiveSetMenu,
  useSaveSetMenu,
  useVatCategories,
  type AdminDish,
  type AdminSetMenu,
  type MenuSection,
  type SetMenuKind,
} from './menuAdminApi'

type Props = {
  setMenu?: AdminSetMenu
  sections: MenuSection[]
  dishes: AdminDish[]
  onDone: () => void
  /** Says what was saved, once the panel has closed (see SavedNote). */
  onSaved: (message: string) => void
}

/** One course being edited. The key stays with the course when it moves, so its fields and messages move with it. */
type Course = { key: number; dishId: string; en: string; ja: string }
type CourseProblem = { dish?: string; en?: string; ja?: string }

let lastCourseKey = 0
const course = (dishId = '', name: Localized | null = null): Course => ({ key: ++lastCourseKey, dishId, en: name?.en ?? '', ja: name?.ja ?? '' })

const iconButton = 'grid size-8 place-items-center rounded-sm text-muted hover:bg-surface hover:text-ink aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent'

/** A Set Menu: its names, one price per guest, and the dishes it serves in order (R4). */
export function SetMenuForm({ setMenu, sections, dishes, onDone, onSaved }: Props) {
  const titleId = useId()
  const coursesHintId = useId()
  const coursesErrorId = useId()
  const form = useRef<HTMLFormElement>(null)
  const vatCategories = useVatCategories()
  const save = useSaveSetMenu()
  const archive = useArchiveSetMenu()
  const [name, setName] = useState<Localized>(setMenu?.name ?? { en: '', ja: '' })
  const [description, setDescription] = useState<Localized>(setMenu?.description ?? { en: '', ja: '' })
  const [kind, setKind] = useState<SetMenuKind>(setMenu?.kind ?? 'kaiseki')
  const [price, setPrice] = useState(setMenu ? String(setMenu.grossPricePerGuest.amount) : '')
  const [vatCategory, setVatCategory] = useState(setMenuVatCategory(setMenu))
  const [courses, setCourses] = useState<Course[]>(() => (setMenu ? setMenu.courses.map((c) => course(c.dish.id, c.courseName)) : [course()]))
  const [problems, setProblems] = useState<Record<number, CourseProblem>>({})
  const [noCourses, setNoCourses] = useState(false)
  // The courses whose name fields are unfolded; a course with a problem in its name is always open.
  const [naming, setNaming] = useState<ReadonlySet<number>>(() => new Set())
  const [tried, setTried] = useState(false)
  const clientErrors = tried ? checkMenuItem(name, price, 'grossPricePerGuest') : {}
  const errors = { ...fieldErrorsOf(save.error), ...clientErrors }
  const toggleNaming = (key: number) =>
    setNaming((open) => {
      const next = new Set(open)
      if (!next.delete(key)) next.add(key)
      return next
    })

  // A course whose dish has since left the menu still shows what it was, so the choice to replace it is clear.
  const offMenu = (setMenu?.courses ?? []).map((c) => c.dish).filter((d, i, all) => !dishes.some((x) => x.id === d.id) && all.findIndex((x) => x.id === d.id) === i)
  const bySection = Map.groupBy(dishes, (d) => d.sectionId)
  const dishById = new Map([...dishes, ...offMenu].map((d) => [d.id, d]))
  const servedAllergens = new Set(courses.flatMap((c) => dishById.get(c.dishId)?.allergens ?? []))

  const focus = (selector: string) => form.current?.querySelector<HTMLElement>(selector)?.focus()

  const update = (key: number, change: Partial<Course>) => {
    setCourses((all) => all.map((c) => (c.key === key ? { ...c, ...change } : c)))
    setProblems((all) => {
      const rest = { ...all }
      delete rest[key]
      return rest
    })
  }

  const move = (index: number, by: -1 | 1) => {
    const to = index + by
    if (to < 0 || to >= courses.length) return
    const moved = courses[index]
    const next = [...courses]
    next.splice(index, 1)
    next.splice(to, 0, moved)
    // Moving a course moves its row, which would drop focus; it stays on the button that was pressed.
    flushSync(() => setCourses(next))
    focus(`[data-course="${moved.key}"][data-action="${by < 0 ? 'up' : 'down'}"]`)
  }

  const remove = (index: number) => {
    const next = courses.filter((_, i) => i !== index)
    flushSync(() => setCourses(next))
    const neighbour = next[index] ?? next[index - 1]
    focus(neighbour ? `[data-course="${neighbour.key}"][data-action="remove"]` : '[data-action="add-course"]')
  }

  const add = () => {
    const added = course()
    flushSync(() => {
      setCourses([...courses, added])
      setNoCourses(false)
    })
    focus(`[data-course="${added.key}"][data-action="dish"]`)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const found: Record<number, CourseProblem> = {}
    const pair = 'Give the course name in English and Japanese, or neither.'
    for (const c of courses) {
      const problem: CourseProblem = {}
      if (!c.dishId) problem.dish = 'Choose the dish for this course.'
      if (c.en.trim() && !c.ja.trim()) problem.ja = pair
      if (c.ja.trim() && !c.en.trim()) problem.en = pair
      if (Object.keys(problem).length > 0) found[c.key] = problem
    }
    setProblems(found)
    setNoCourses(courses.length === 0)
    setTried(true)
    // The name and price are checked with the courses, so one press names every problem.
    if (courses.length === 0 || Object.keys(found).length > 0 || Object.keys(checkMenuItem(name, price, 'grossPricePerGuest')).length > 0) {
      focusFirstInvalid(event.currentTarget as HTMLFormElement)
      return
    }

    save.mutate(
      {
        id: setMenu?.id,
        input: {
          name,
          description,
          kind,
          grossPricePerGuest: Number(price.replace(',', '.')),
          vatCategory,
          courses: courses.map((c) => ({ dishId: c.dishId, courseName: c.en.trim() ? { en: c.en, ja: c.ja } : null })),
        },
      },
      {
        onSuccess: () => {
          onSaved(`${name.en} saved.`)
          onDone()
        },
      },
    )
  }

  // The server checks the courses as a whole ("courses") or one of them ("courses[0].courseName.ja").
  const coursesError = noCourses
    ? 'A set menu needs at least one course.'
    : Object.entries(errors)
        .filter(([field]) => field.startsWith('courses'))
        .flatMap(([, messages]) => messages)[0]

  const generalError = Object.keys(clientErrors).length > 0 ? 'Check the highlighted fields.' :
    save.isError ? staffProblem(save.error, 'The changes could not be saved.') : archive.isError ? staffProblem(archive.error, 'It could not be removed.') : null

  return (
    <form ref={form} aria-labelledby={titleId} onSubmit={submit} noValidate className="space-y-3">
      <h2 id={titleId} className="text-s-lg font-semibold">
        {setMenu ? `Edit ${setMenu.name.en}` : 'New set menu'}
      </h2>

      {/* The short names sit side by side so the panel stays short; the descriptions need the full width. */}
      <div className="grid grid-cols-2 gap-3">
        <TextField label="Name (English)" value={name.en} onChange={(e) => setName({ ...name, en: e.target.value })} errors={errors['name.en'] ?? errors.name} />
        <TextField label="Name (Japanese)" lang="ja" value={name.ja} onChange={(e) => setName({ ...name, ja: e.target.value })} errors={errors['name.ja']} />
      </div>
      <TextField label="Description (English)" value={description.en} onChange={(e) => setDescription({ ...description, en: e.target.value })} errors={errors['description.en']} />
      <TextField label="Description (Japanese)" lang="ja" value={description.ja} onChange={(e) => setDescription({ ...description, ja: e.target.value })} errors={errors['description.ja']} />
      <div className="grid grid-cols-2 gap-3">
        <SelectField label="Kind" value={kind} onChange={(e) => setKind(e.target.value as SetMenuKind)} errors={errors.kind}>
          {setMenuKinds.map((k) => (
            <option key={k.code} value={k.code}>
              {k.label}
            </option>
          ))}
        </SelectField>
        <TextField label="Price per guest incl. VAT" inputMode="decimal" className="tabular mt-1 h-8 w-full rounded-sm border border-field-edge bg-paper px-2 text-right aria-invalid:border-error" value={price} onChange={(e) => setPrice(e.target.value)} errors={errors.grossPricePerGuest} />
      </div>
      <SelectField label="VAT category" hint="Food for a kaiseki; a drinks pairing is sold as alcohol." value={vatCategory} onChange={(e) => setVatCategory(e.target.value)} errors={errors.vatCategory}>
        {(vatCategories.data ?? [{ code: vatCategory, name: vatCategory, ratePercent: 0 }]).map((c) => (
          <option key={c.code} value={c.code}>
            {c.ratePercent ? `${c.name} (${c.ratePercent}%)` : c.name}
          </option>
        ))}
      </SelectField>

      <fieldset aria-describedby={[coursesHintId, coursesError ? coursesErrorId : ''].filter(Boolean).join(' ')}>
        <legend className="font-medium">Courses</legend>
        <p id={coursesHintId} className="text-s-xs text-muted">
          In the order they are served. A course name, such as 向付 for the sashimi course, is optional.
        </p>
        <ol aria-label="Courses" className="mt-2 divide-y divide-rule border-y border-rule">
          {courses.map((c, index) => {
            const n = index + 1
            const courseId = `${titleId}-course-${c.key}`
            const problem = problems[c.key]
            const dishErrorId = `${courseId}-dish-error`
            const namesId = `${courseId}-names`
            const named = [c.en.trim(), c.ja.trim()].some(Boolean)
            const namesOpen = naming.has(c.key) || Boolean(problem?.en || problem?.ja)
            // One line per course: its number, the dish and the moves. The course name folds
            // beneath, read out on the toggle, so a long menu stays a short list.
            return (
              <li key={c.key} className="py-1.5">
                <div role="group" aria-label={`Course ${n}`}>
                  <div className="flex items-start gap-1">
                    <span aria-hidden="true" className="tabular w-6 shrink-0 pt-1.5 text-s-xs font-medium text-muted">
                      {n}
                    </span>
                    <div className="min-w-0 flex-1">
                      <select
                        aria-label="Dish"
                        aria-invalid={problem?.dish ? true : undefined}
                        aria-describedby={problem?.dish ? dishErrorId : undefined}
                        value={c.dishId}
                        data-course={c.key}
                        data-action="dish"
                        onChange={(e) => update(c.key, { dishId: e.target.value })}
                        className="h-8 w-full rounded-sm border border-field-edge bg-paper px-2 aria-invalid:border-error"
                      >
                        <option value="">Choose a dish…</option>
                        {sections.map((section) => {
                          const served = bySection.get(section.id) ?? []
                          return served.length === 0 ? null : (
                            <optgroup key={section.id} label={section.name.en}>
                              {served.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name.en}
                                </option>
                              ))}
                            </optgroup>
                          )
                        })}
                        {offMenu.length > 0 && (
                          <optgroup label="Off the menu">
                            {offMenu.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name.en}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      {problem?.dish && (
                        <p id={dishErrorId} className="mt-1 flex items-start gap-1 text-s-xs text-error">
                          <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-px shrink-0" />
                          {problem.dish}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      aria-label={`Move course ${n} up`}
                      aria-disabled={index === 0 || undefined}
                      data-course={c.key}
                      data-action="up"
                      onClick={() => move(index, -1)}
                      className={iconButton}
                    >
                      <ArrowUp size={16} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move course ${n} down`}
                      aria-disabled={index === courses.length - 1 || undefined}
                      data-course={c.key}
                      data-action="down"
                      onClick={() => move(index, 1)}
                      className={iconButton}
                    >
                      <ArrowDown size={16} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                    <button type="button" aria-label={`Remove course ${n}`} data-course={c.key} data-action="remove" onClick={() => remove(index)} className={iconButton}>
                      <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="ml-7">
                    <button
                      type="button"
                      aria-expanded={namesOpen}
                      aria-controls={namesOpen ? namesId : undefined}
                      onClick={() => toggleNaming(c.key)}
                      className="inline-flex min-h-8 max-w-full items-center gap-1 text-left text-s-xs text-muted hover:text-ink"
                    >
                      <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" className={`shrink-0 transition-transform duration-[120ms] motion-reduce:transition-none ${namesOpen ? 'rotate-90' : ''}`} />
                      {named ? (
                        <span className="truncate">
                          <span className="sr-only">Course name:</span> {c.en.trim()}
                          {c.en.trim() && c.ja.trim() ? ' · ' : ''}
                          <span lang="ja">{c.ja.trim()}</span>
                        </span>
                      ) : namesOpen ? (
                        'Course name'
                      ) : (
                        'Add a course name'
                      )}
                    </button>
                    {namesOpen && (
                      // Small labels, so "Course name (Japanese)" keeps to one line at the panel's width.
                      <div id={namesId} className="grid grid-cols-2 gap-3 pb-1.5 [&_label]:text-s-xs">
                        <TextField label="Course name (English)" value={c.en} onChange={(e) => update(c.key, { en: e.target.value })} errors={problem?.en ? [problem.en] : undefined} />
                        <TextField label="Course name (Japanese)" lang="ja" value={c.ja} onChange={(e) => update(c.key, { ja: e.target.value })} errors={problem?.ja ? [problem.ja] : undefined} />
                      </div>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
        {coursesError && (
          <p id={coursesErrorId} className="mt-1 flex items-start gap-1 text-s-xs text-error">
            <CircleAlert size={14} strokeWidth={1.5} aria-hidden="true" className="mt-px shrink-0" />
            {coursesError}
          </p>
        )}
        <button type="button" data-action="add-course" onClick={add} className="mt-2 inline-flex h-8 items-center gap-1.5 rounded-sm border border-field-edge px-3 hover:bg-surface">
          <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
          Add course
        </button>
      </fieldset>

      <dl>
        <dt className="font-medium">Allergens</dt>
        <dd className="mt-1">{servedAllergens.size > 0 ? allergenList(allergenOrder.filter((a) => servedAllergens.has(a))) : 'None from these dishes'}</dd>
        <dd className="mt-1 text-s-xs text-muted">Every allergen of every dish it serves, as guests will see it.</dd>
      </dl>

      {/* Taking a set menu off is rare and not part of an edit, so it stays out of the Save bar. */}
      {setMenu && (
        <button
          type="button"
          disabled={archive.isPending}
          onClick={() =>
            archive.mutate(setMenu.id, {
              onSuccess: () => {
                onSaved(`${setMenu.name.en} removed from the menu.`)
                onDone()
              },
            })
          }
          className="-ml-2 h-8 rounded-sm px-2 text-error underline-offset-2 hover:underline disabled:opacity-60"
        >
          Remove from menu
        </button>
      )}

      {generalError && (
        <FormAlert>{generalError}</FormAlert>
      )}

      <PanelFoot>
        <button type="submit" disabled={save.isPending} className="h-8 rounded-sm bg-ink px-3 font-medium text-paper hover:opacity-90 disabled:opacity-60">
          Save set menu
        </button>
        <button type="button" onClick={onDone} className="h-8 rounded-sm border border-field-edge px-3 hover:bg-surface">
          Cancel
        </button>
      </PanelFoot>
    </form>
  )
}
