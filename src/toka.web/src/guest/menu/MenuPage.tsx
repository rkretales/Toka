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

      {visibleSetMenus.length > 0 && (
        <section aria-labelledby="set-menus-title" className="mt-16 grid grid-cols-12 gap-x-6">
          <h2 id="set-menus-title" className="col-span-12 font-serif text-g-xl md:col-span-3">
            {t('menu.setMenus')}
          </h2>
          <div className="col-span-12 mt-6 grid gap-12 md:col-span-9 md:mt-0 md:grid-cols-2">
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

function AllergenFilter({ excluded, onToggle, hiddenCount }: { excluded: Set<Allergen>; onToggle: (a: Allergen) => void; hiddenCount: number }) {
  const { t } = useTranslation()
  return (
    <fieldset className="mt-12 grid grid-cols-12 gap-x-6 border-y border-rule py-6">
      <legend className="sr-only">{t('menu.filterLegend')}</legend>
      <p aria-hidden="true" className="col-span-12 text-g-sm text-muted md:col-span-3">
        {t('menu.filterLegend')}
      </p>
      <div className="col-span-12 mt-3 flex flex-wrap gap-x-5 gap-y-2 text-g-sm md:col-span-9 md:mt-0">
        {allAllergens.map((allergen) => (
          <label key={allergen} className="inline-flex min-h-6 cursor-pointer items-center gap-2">
            <input type="checkbox" checked={excluded.has(allergen)} onChange={() => onToggle(allergen)} className="size-4 accent-[var(--shu)]" />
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
        {setMenu.courses.map((course) => (
          <li key={course.position} className="leading-snug">
            {course.courseName && <span className="mr-3 text-g-sm text-muted">{primary(course.courseName)}</span>}
            {primary(course.dish)}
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
