import { Link } from '@tanstack/react-router'
import { ArrowRight, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMenuPrice } from '../../app/format'
import { useLocalized } from '../../app/useLocalized'
import { allergens as allAllergens, type Allergen } from './allergens'
import { usePublicMenu, type PublicDish, type PublicSetMenu } from './menuApi'

/**
 * Which section of the card is being read: the one crossing a band a third of the way down the
 * window. The index underlines it, so a reader deep in the list still knows where they are.
 */
function useSectionInView(ids: string[]) {
  const [inView, setInView] = useState<string | null>(null)
  const key = ids.join(' ')
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return
    const order = key.split(' ').filter(Boolean)
    const crossing = new Set<string>()
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) crossing.add(entry.target.id)
          else crossing.delete(entry.target.id)
        }
        setInView(order.find((id) => crossing.has(id)) ?? null)
      },
      { rootMargin: '-25% 0px -65% 0px' },
    )
    for (const id of order) {
      const section = document.getElementById(id)
      if (section) observer.observe(section)
    }
    return () => observer.disconnect()
  }, [key])
  return inView
}

export function MenuPage() {
  const { t, i18n } = useTranslation()
  const { primary, otherLanguage } = useLocalized()
  const menu = usePublicMenu('dine-in')
  const [excluded, setExcluded] = useState<Set<Allergen>>(new Set())
  const shownSections = (menu.data?.sections ?? []).filter((section) => section.dishes.some((dish) => !dish.allergens.some((a) => excluded.has(a))))
  const inView = useSectionInView([...((menu.data?.setMenus ?? []).some((s) => !s.allergens.some((a) => excluded.has(a))) ? ['set-menus'] : []), ...shownSections.map((section) => `menu-${section.id}`)])

  const isShown = (item: { allergens: Allergen[] }) => !item.allergens.some((a) => excluded.has(a))
  const toggle = (allergen: Allergen) =>
    setExcluded((current) => {
      const next = new Set(current)
      if (next.has(allergen)) next.delete(allergen)
      else next.add(allergen)
      return next
    })

  if (menu.isPending) return <p className="border-t border-rule pt-12 text-muted">{t('menu.loading')}</p>
  if (menu.isError) return <p role="alert" className="border-t border-rule pt-12">{t('menu.error')}</p>

  const { sections, setMenus } = menu.data
  const allItems = [...setMenus, ...sections.flatMap((s) => s.dishes)]
  const hiddenCount = allItems.filter((item) => !isShown(item)).length
  const visibleSetMenus = setMenus.filter(isShown)
  const visibleSections = sections.map((section) => ({ ...section, dishes: section.dishes.filter(isShown) })).filter((section) => section.dishes.length > 0)
  // One entry of the index is always marked: the section being read or, before any has reached the reading band (the top of the card), the first.
  const reading = inView ?? (visibleSetMenus.length > 0 ? 'set-menus' : visibleSections[0] ? `menu-${visibleSections[0].id}` : null)

  return (
    <div className="border-t border-rule pt-12 md:pt-16">
      {/* The title in the margin column, the introduction on the track every section's dishes start from. */}
      <header className="grid grid-cols-12 gap-x-6 md:items-baseline">
        <h1 className="col-span-12 font-serif text-g-3xl font-light md:col-span-3">{t('menu.title')}</h1>
        <p className="col-span-12 mt-4 max-w-prose leading-relaxed text-muted md:col-span-8 md:col-start-4 md:mt-0">{t('menu.intro')}</p>
      </header>

      {/* The card's index: stays at the top of the window, and scrolls sideways on a phone rather than wrap. The section being read stands in ink at medium weight over a shu bar; the rest hold back in muted. */}
      <nav aria-label={t('menu.sectionsLabel')} className="sticky top-0 z-10 -mx-6 mt-10 bg-paper/95 px-6 md:-mx-10 md:px-10">
        {/* The rule is the list's, so it is as wide as every other rule on the page; the bar's paper runs to the edges behind it. */}
        <ul className="flex gap-x-6 overflow-x-auto border-b border-rule text-g-sm whitespace-nowrap">
          {visibleSetMenus.length > 0 && (
            <li>
              <a href="#set-menus" aria-current={reading === 'set-menus' ? 'true' : undefined} data-label={t('menu.setMenus')} className={indexLink}>
                {t('menu.setMenus')}
              </a>
            </li>
          )}
          {visibleSections.map((section) => (
            <li key={section.id}>
              <a href={`#menu-${section.id}`} aria-current={reading === `menu-${section.id}` ? 'true' : undefined} data-label={primary(section.name)} className={indexLink}>
                {primary(section.name)}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <AllergenFilter excluded={excluded} onToggle={toggle} onClear={() => setExcluded(new Set())} hiddenCount={hiddenCount} />

      {/* One hairline between sections, none stacked: the sections divide themselves. */}
      <div className="divide-y divide-rule">
        {visibleSetMenus.length === 0 && setMenus.length > 0 && (
          <p className="max-w-prose py-12 text-muted">
            {t('menu.setMenusHidden', { list: [...new Set(setMenus.flatMap((s) => s.allergens).filter((a) => excluded.has(a)))].map((a) => t(`allergen.${a}`).toLowerCase()).join(', ') })}
          </p>
        )}
        {visibleSetMenus.length > 0 && (
          <section id="set-menus" aria-labelledby="set-menus-title" className="grid scroll-mt-16 grid-cols-12 gap-x-6 py-12 md:py-14">
            <div className="col-span-12 md:sticky md:top-24 md:col-span-3 md:self-start">
              <h2 id="set-menus-title" className="font-serif text-g-xl">
                {t('menu.setMenus')}
              </h2>
              <p lang={otherLanguage} className="text-g-sm text-muted">
                {i18n.getFixedT(otherLanguage)('menu.setMenus')}
              </p>
            </div>
            <div className="col-span-12 mt-6 grid gap-8 md:col-span-9 md:mt-0">
              {visibleSetMenus.map((setMenu) => (
                <SetMenuCard key={setMenu.id} setMenu={setMenu} />
              ))}
            </div>
          </section>
        )}

        <h2 className="sr-only">{t('menu.alaCarte')}</h2>
        {visibleSections.map((section) => (
          <MenuSectionBlock key={section.id} id={`menu-${section.id}`} name={section.name} dishes={section.dishes} />
        ))}

        <p className="max-w-prose pt-10 text-g-sm text-muted">{t('menu.allergenNote')}</p>
      </div>

      {/* The card closes as it opened, on the grid: what to do next, said once and quietly. */}
      <section aria-labelledby="menu-next-title" className="mt-14 grid grid-cols-12 gap-x-6 border-t border-rule pt-12 md:pt-14">
        <h2 id="menu-next-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
          {t('menu.nextTitle')}
        </h2>
        <div className="col-span-12 mt-4 md:col-span-9 md:mt-0">
          <p className="max-w-prose leading-relaxed text-muted">{t('menu.nextBody')}</p>
          <p className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link to="/book" className="inline-flex min-h-11 items-center rounded-sm bg-shu px-5 text-shu-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90">
              {t('nav.book')}
            </Link>
            <Link to="/order" className="group inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline">
              {t('menu.orderTakeaway')}
              <ArrowRight size={16} strokeWidth={1.5} aria-hidden="true" className="transition-transform duration-150 ease-[var(--ease-out)] group-hover:translate-x-0.5" />
            </Link>
          </p>
        </div>
      </section>
    </div>
  )
}

/**
 * An entry of the card's index. The one being read is said three ways, so it holds in light and in
 * dark and without colour: full ink where the rest are muted, medium weight, and a 3px shu bar on
 * the index's rule. Its name is set a second time, unseen and at that weight, beneath it (the
 * `after`), so an entry is always as wide as its heavier self and the row never shifts as the mark moves.
 */
const indexLink =
  'grid py-3 text-muted underline-offset-4 after:invisible after:h-0 after:overflow-hidden after:font-medium after:content-[attr(data-label)] hover:text-ink hover:underline aria-[current=true]:font-medium aria-[current=true]:text-ink aria-[current=true]:shadow-[inset_0_-3px_0_var(--shu-ink)] aria-[current=true]:hover:no-underline'

/**
 * The fourteen allergens as a bar of square-cornered toggles, cut like the card's other tags. Each
 * is a real checkbox inside its label, so the keyboard and screen readers get a checkbox; a ticked
 * one is struck through and crossed, never marked by colour alone. On a phone the bar folds behind one button, which counts what is left out.
 */
function AllergenFilter({ excluded, onToggle, onClear, hiddenCount }: { excluded: Set<Allergen>; onToggle: (a: Allergen) => void; onClear: () => void; hiddenCount: number }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const panel = useRef<HTMLDivElement>(null)
  const toggleButton = useRef<HTMLButtonElement>(null)
  // Clear all goes away once nothing is left out: focus moves to the first allergen, or to the fold's button while the bar is folded.
  const clear = () => {
    onClear()
    const first = panel.current?.querySelector('input')
    ;(first && first.offsetParent !== null ? first : toggleButton.current)?.focus()
  }
  return (
    <fieldset className="grid grid-cols-12 gap-x-6 border-b border-rule py-4 md:py-6">
      <legend className="sr-only">{t('menu.filterLegend')}</legend>
      <button
        ref={toggleButton}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((now) => !now)}
        className="col-span-12 flex min-h-11 items-center justify-between text-left md:hidden"
      >
        <span>
          {t('menu.filterToggle')}
          {excluded.size > 0 && <span className="tabular">{` (${excluded.size})`}</span>}
        </span>
        <svg aria-hidden="true" viewBox="0 0 16 16" className={`size-4 transition-transform duration-150 ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M3 6l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <div className="col-span-12 hidden text-g-sm md:col-span-3 md:block md:pt-1.5">
        <p aria-hidden="true" className="text-muted">
          {t('menu.filterLegend')}
        </p>
      </div>
      <div ref={panel} id={panelId} className={`${open ? 'flex' : 'hidden'} col-span-12 mt-3 flex-wrap gap-2 text-g-sm md:col-span-9 md:mt-0 md:flex`}>
        {allAllergens.map((allergen) => (
          <label
            key={allergen}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-sm border border-field-edge bg-paper px-3 transition-colors duration-150 ease-[var(--ease-out)] select-none hover:border-ink has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-shu-ink md:min-h-9"
          >
            <input type="checkbox" checked={excluded.has(allergen)} onChange={() => onToggle(allergen)} className="peer sr-only" />
            <X size={14} strokeWidth={1.5} aria-hidden="true" className="hidden peer-checked:block" />
            <span className="peer-checked:line-through">{t(`allergen.${allergen}`)}</span>
          </label>
        ))}
      </div>
      <div className={`col-span-12 flex flex-wrap items-center gap-x-4 gap-y-1 text-g-sm md:col-span-9 md:col-start-4 ${excluded.size > 0 ? 'mt-3' : ''}`}>
        {excluded.size > 0 && <span className="tabular rounded-sm bg-ink px-2 py-0.5 text-paper">{t('menu.leftOut', { count: excluded.size })}</span>}
        <p role="status" className="text-muted">
          {hiddenCount > 0 ? t('menu.hidden', { count: hiddenCount }) : ''}
        </p>
        {excluded.size > 0 && (
          <button type="button" onClick={clear} className="min-h-6 underline underline-offset-4 hover:text-shu-ink">
            {t('menu.clearAll')}
          </button>
        )}
      </div>
    </fieldset>
  )
}

const kanjiNumerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']

function SetMenuCard({ setMenu }: { setMenu: PublicSetMenu }) {
  const { t, i18n } = useTranslation()
  const { primary, secondary, otherLanguage } = useLocalized()
  const headingId = useId()

  return (
    // A menu card on its own sheet: a step off the paper, with a short shu tab on its top edge where a seal would sit.
    <section aria-labelledby={headingId} className="relative rounded-sm border border-rule bg-surface/60 p-6 sm:p-8">
      <span aria-hidden="true" className="absolute -top-px left-6 h-0.5 w-10 bg-shu sm:left-8" />
      <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-6">
        <div>
          <h3 id={headingId} className="font-serif text-g-lg">
            {primary(setMenu.name)}
          </h3>
          <p lang={otherLanguage} className="text-g-sm text-muted">
            {secondary(setMenu.name)}
          </p>
        </div>
        <p className="tabular text-right whitespace-nowrap max-sm:col-span-2 max-sm:mt-2 max-sm:text-left">{t('menu.perGuest', { price: formatMenuPrice(setMenu.grossPricePerGuest, i18n.language) })}</p>
      </div>
      {primary(setMenu.description) && <p className="mt-3 max-w-prose leading-relaxed text-muted">{primary(setMenu.description)}</p>}
      <ol className="mt-6">
        {setMenu.courses.map((course, index) => (
          <li key={course.position} className="grid grid-cols-[2rem_1fr] items-baseline leading-snug">
            {/*
              The course number in Japanese numerals, as a printed kaiseki card has it; the list already
              gives the order. In shu-ink, the red made for text: 6.0:1 on this sheet in light, 6.7:1 in
              dark. At the base step in the Gothic's semibold, not the Mincho: a Mincho horizontal is a
              hairline that never reaches its colour, and 一 is nothing but one. Here every stroke is
              even and two pixels deep, so 一 二 三 stand as solidly as 四 五 六 do.
            */}
            <span lang="ja" aria-hidden="true" className="font-sans text-g-base font-semibold text-shu-ink">
              {kanjiNumerals[index] ?? index + 1}
            </span>
            {/* The rule runs unbroken down the courses: the order of the meal, drawn. */}
            <span className="grid gap-x-4 border-l border-rule py-1.5 pl-4 sm:grid-cols-[7rem_1fr]">
              <span className="text-g-sm text-muted">{course.courseName ? primary(course.courseName) : ''}</span>
              <span>{primary(course.dish)}</span>
            </span>
          </li>
        ))}
      </ol>
      <AllergenLine allergens={setMenu.allergens} />
    </section>
  )
}

function MenuSectionBlock({ id, name, dishes }: { id: string; name: { en: string; ja: string }; dishes: PublicDish[] }) {
  const { primary, secondary, otherLanguage } = useLocalized()
  const headingId = useId()

  return (
    <section id={id} aria-labelledby={headingId} className="grid scroll-mt-16 grid-cols-12 gap-x-6 py-12 md:py-14">
      <div className="col-span-12 md:sticky md:top-24 md:col-span-3 md:self-start">
        <h3 id={headingId} className="font-serif text-g-xl">
          {primary(name)}
        </h3>
        <p lang={otherLanguage} className="text-g-sm text-muted">
          {secondary(name)}
        </p>
      </div>
      {/* Rules between dishes only: the section's own hairlines close it above and below. */}
      <ul className="col-span-12 mt-4 divide-y divide-rule md:col-span-9 md:-mt-4">
        {dishes.map((dish) => (
          <DishRow key={dish.id} dish={dish} />
        ))}
      </ul>
    </section>
  )
}

function DishRow({ dish }: { dish: PublicDish }) {
  const { t, i18n } = useTranslation()
  const { primary, secondary, otherLanguage } = useLocalized()
  const nameId = useId()

  return (
    <li aria-labelledby={nameId} className="grid grid-cols-[1fr_auto] gap-x-6 py-4">
      <div>
        {/* A dish that is gone for the day steps back to the muted ink (still AA), rather than fading below it. */}
        <p id={nameId} className={`font-serif text-g-base ${dish.soldOut ? 'text-muted' : ''}`}>
          {primary(dish.name)}
        </p>
        <p lang={otherLanguage} className="text-g-sm text-muted">
          {secondary(dish.name)}
        </p>
        {primary(dish.description) && <p className="mt-1 max-w-prose text-g-sm leading-relaxed text-muted">{primary(dish.description)}</p>}
        <AllergenLine allergens={dish.allergens} />
      </div>
      <div className="text-right">
        <p className={dish.soldOut ? 'tabular text-muted line-through' : 'tabular'}>{formatMenuPrice(dish.grossPrice, i18n.language)}</p>
        {/* Stamped, as a seal on a card: outlined in shu, never filled. */}
        {dish.soldOut && <p className="mt-1.5 inline-block rounded-sm border border-shu-ink px-1.5 py-0.5 text-g-sm leading-tight whitespace-nowrap text-shu-ink">{t('menu.soldOut')}</p>}
      </div>
    </li>
  )
}

function AllergenLine({ allergens }: { allergens: Allergen[] }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  // Nothing declared is said, not left blank: a guest must be able to tell "none listed" from "not filled in". Dashed, so it is not read as a list.
  if (allergens.length === 0) return <p className="mt-2 inline-block rounded-sm border border-dashed border-field-edge px-2 py-0.5 text-g-sm text-muted">{t('menu.noAllergens')}</p>
  const japanese = language === 'ja'
  const names = allergens.map((a) => (japanese ? t(`allergen.${a}`) : t(`allergen.${a}`).toLowerCase()))
  // Allergen warnings carry a firm edge and full ink so active declarations clearly outrank "No listed allergens".
  return <p className="mt-2 inline-block rounded-sm border border-field-edge px-2 py-0.5 text-g-sm text-ink">{t('menu.contains', { list: names.join(japanese ? '、' : ', ') })}</p>
}
