import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney } from '../../app/format'
import { useLocalized } from '../../app/useLocalized'
import { allergens as allAllergens, type Allergen } from './allergens'
import { usePublicMenu, type PublicDish, type PublicSetMenu } from './menuApi'

export function MenuPage() {
  const { t } = useTranslation()
  const menu = usePublicMenu('dine-in')
  const [excluded, setExcluded] = useState<Set<Allergen>>(new Set())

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

  return (
    <div className="border-t border-rule pt-12 md:pt-16">
      <header className="grid grid-cols-12 gap-x-6">
        <h1 className="col-span-12 font-serif text-g-3xl font-light md:col-span-4">{t('menu.title')}</h1>
        <p className="col-span-12 mt-4 max-w-prose leading-relaxed text-muted md:col-span-6 md:mt-3">{t('menu.intro')}</p>
      </header>

      <AllergenFilter excluded={excluded} onToggle={toggle} hiddenCount={hiddenCount} />

      {visibleSetMenus.length === 0 && setMenus.length > 0 && (
        <p className="mt-16 max-w-prose text-muted">
          {t('menu.setMenusHidden', { list: [...new Set(setMenus.flatMap((s) => s.allergens).filter((a) => excluded.has(a)))].map((a) => t(`allergen.${a}`).toLowerCase()).join(', ') })}
        </p>
      )}
      {visibleSetMenus.length > 0 && (
        <section aria-labelledby="set-menus-title" className="mt-16 grid grid-cols-12 gap-x-6">
          <h2 id="set-menus-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
            {t('menu.setMenus')}
          </h2>
          <div className="col-span-12 mt-6 grid gap-12 md:col-span-9 md:mt-0">
            {visibleSetMenus.map((setMenu) => (
              <SetMenuCard key={setMenu.id} setMenu={setMenu} />
            ))}
          </div>
        </section>
      )}

      <h2 className="sr-only">{t('menu.alaCarte')}</h2>
      {sections.map((section) => {
        const dishes = section.dishes.filter(isShown)
        if (dishes.length === 0) return null
        return <MenuSectionBlock key={section.id} name={section.name} dishes={dishes} />
      })}

      <p className="mt-16 max-w-prose text-g-sm text-muted">{t('menu.allergenNote')}</p>
    </div>
  )
}

/** On a phone the fourteen allergens fold behind one button, which counts how many are left out. */
function AllergenFilter({ excluded, onToggle, hiddenCount }: { excluded: Set<Allergen>; onToggle: (a: Allergen) => void; hiddenCount: number }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return (
    <fieldset className="mt-12 grid grid-cols-12 gap-x-6 border-y border-rule py-4 md:py-6">
      <legend className="sr-only">{t('menu.filterLegend')}</legend>
      <button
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
      <p aria-hidden="true" className="col-span-12 hidden text-g-sm text-muted md:col-span-3 md:block">
        {t('menu.filterLegend')}
      </p>
      <div id={panelId} className={`${open ? 'grid' : 'hidden'} col-span-12 mt-3 grid-cols-2 gap-x-5 gap-y-1 text-g-sm sm:grid-cols-3 md:col-span-9 md:mt-0 md:flex md:flex-wrap md:gap-y-2`}>
        {allAllergens.map((allergen) => (
          <label key={allergen} className="inline-flex min-h-10 cursor-pointer items-center gap-2 md:min-h-6">
            <input type="checkbox" checked={excluded.has(allergen)} onChange={() => onToggle(allergen)} className="size-4" />
            {t(`allergen.${allergen}`)}
          </label>
        ))}
      </div>
      <p role="status" className="col-span-12 mt-3 text-g-sm text-muted md:col-start-4 md:col-span-9">
        {hiddenCount > 0 ? t('menu.hidden', { count: hiddenCount }) : ''}
      </p>
    </fieldset>
  )
}

const kanjiNumerals = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '十一', '十二']

function SetMenuCard({ setMenu }: { setMenu: PublicSetMenu }) {
  const { t, i18n } = useTranslation()
  const { primary, secondary, otherLanguage } = useLocalized()
  const headingId = useId()

  return (
    <section aria-labelledby={headingId}>
      <h3 id={headingId} className="font-serif text-g-lg">
        {primary(setMenu.name)}
      </h3>
      <p lang={otherLanguage} className="text-g-sm text-muted">
        {secondary(setMenu.name)}
      </p>
      <p className="tabular mt-3">{t('menu.perGuest', { price: formatMoney(setMenu.grossPricePerGuest, i18n.language) })}</p>
      {primary(setMenu.description) && <p className="mt-2 leading-relaxed text-muted">{primary(setMenu.description)}</p>}
      <ol className="mt-5 space-y-2 border-l border-rule pl-4">
        {setMenu.courses.map((course, index) => (
          <li key={course.position} className="grid grid-cols-[1.75rem_1fr] items-baseline leading-snug">
            {/* The course number in Japanese numerals, as a printed kaiseki card has it; the list already gives the order. */}
            <span lang="ja" aria-hidden="true" className="font-serif text-muted">
              {kanjiNumerals[index] ?? index + 1}
            </span>
            <span className="grid gap-x-3 sm:grid-cols-[6.5rem_1fr]">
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

function MenuSectionBlock({ name, dishes }: { name: { en: string; ja: string }; dishes: PublicDish[] }) {
  const { primary, secondary, otherLanguage } = useLocalized()
  const headingId = useId()

  return (
    <section aria-labelledby={headingId} className="mt-16 grid grid-cols-12 gap-x-6">
      <div className="col-span-12 md:col-span-3">
        <h3 id={headingId} className="font-serif text-g-xl">
          {primary(name)}
        </h3>
        <p lang={otherLanguage} className="text-g-sm text-muted">
          {secondary(name)}
        </p>
      </div>
      <ul className="col-span-12 mt-6 divide-y divide-rule border-y border-rule md:col-span-9 md:mt-0">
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
        <p id={nameId} className="font-serif text-g-base">
          {primary(dish.name)}
        </p>
        <p lang={otherLanguage} className="text-g-sm text-muted">
          {secondary(dish.name)}
        </p>
        {primary(dish.description) && <p className="mt-1 max-w-prose text-g-sm leading-relaxed text-muted">{primary(dish.description)}</p>}
        <AllergenLine allergens={dish.allergens} />
      </div>
      <div className="text-right">
        <p className={dish.soldOut ? 'tabular text-muted line-through' : 'tabular'}>{formatMoney(dish.grossPrice, i18n.language)}</p>
        {dish.soldOut && <p className="mt-1 text-g-sm text-muted">{t('menu.soldOut')}</p>}
      </div>
    </li>
  )
}

function AllergenLine({ allergens }: { allergens: Allergen[] }) {
  const { t } = useTranslation()
  const { language } = useLocalized()
  if (allergens.length === 0) return null
  const japanese = language === 'ja'
  const names = allergens.map((a) => (japanese ? t(`allergen.${a}`) : t(`allergen.${a}`).toLowerCase()))
  return <p className="mt-1 text-g-sm text-muted">{t('menu.contains', { list: names.join(japanese ? '、' : ', ') })}</p>
}
