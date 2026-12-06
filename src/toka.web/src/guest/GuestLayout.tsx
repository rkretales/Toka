import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { Menu, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ThemeToggle } from '../app/ThemeToggle'
import { useDisclosure } from '../app/useDisclosure'
import { PageTitleContext } from './pageTitle'
import { useFocusOnNavigate } from '../app/useFocusOnNavigate'
import { useDocumentTitle } from '../app/useDocumentTitle'

const navItems = [
  { to: '/menu', key: 'nav.menu' },
  { to: '/order', key: 'nav.order' },
  { to: '/catering', key: 'nav.catering' },
] as const

/** The tab title for a guest page: what the page is, in the guest's language. */
function pageTitle(pathname: string, notFound: boolean, t: (key: string) => string) {
  if (notFound) return t('meta.notFound')
  const pages: [RegExp, string][] = [
    [/^\/$/, 'meta.home'],
    [/^\/menu$/, 'nav.menu'],
    [/^\/book$/, 'nav.book'],
    [/^\/booking\//, 'meta.booking'],
    [/^\/order$/, 'order.title'],
    [/^\/order\//, 'meta.order'],
    [/^\/catering\/quote\//, 'meta.quote'],
    [/^\/catering$/, 'nav.catering'],
    [/^\/pay\//, 'meta.pay'],
  ]
  return t(pages.find(([pattern]) => pattern.test(pathname))?.[1] ?? 'meta.notFound')
}

const bookButton = 'rounded-sm bg-shu px-3 py-1.5 text-shu-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90'
/** On a page that asks for one action of its own (paying, booking, ordering), the header's Book a table steps back to outlined. */
const quietBookButton = 'rounded-sm border border-ink px-3 py-1.5 transition-colors duration-150 ease-[var(--ease-out)] hover:bg-surface'
const ownAction = /^\/(book|order|pay|booking|catering)(\/|$)/

/** The guest site's frame; a page outside the route tree (the not-found page) passes its content in. */
export function GuestLayout({ children }: { children?: ReactNode }) {
  const { t, i18n } = useTranslation()
  const otherLanguage = i18n.language === 'ja' ? 'en' : 'ja'
  const switchLanguage = () => void i18n.changeLanguage(otherLanguage)
  const { open, buttonProps } = useDisclosure('site-nav')
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const [ownTitle, setOwnTitle] = useState<string | null>(null)
  useFocusOnNavigate(pathname, '#main')
  useDocumentTitle(`${ownTitle ?? pageTitle(pathname, children !== undefined, t)} · Tōka 灯花`)

  return (
    <div data-region="guest" className="min-h-dvh bg-paper text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-paper focus:px-3 focus:py-2">
        {t('nav.skip')}
      </a>
      {/*
        On a phone: the wordmark, Book, the language and one button that unfolds the other pages, all
        on one row, on every page, so a table is one tap away wherever the guest has scrolled to.
        There the action is the one word (Book, 予約; its accessible name stays Book a table), 36px
        tall inside a 44px target, in the same filled vermilion as Book a table from md up: the
        house's one call to action looks the same at every width. It steps back to the ink outline
        only where the wider header's does, on a page with an action of its own. From md up: the
        wordmark on the left, every page on the right.

        The theme switch is the last entry of the navigation from md up, a quiet 36px icon after the
        language; on a phone it is a named line of the unfolded panel, and an icon in the footer.

        The language is one tap away on a phone, not folded behind the menu: a compact word in the
        row (日本語, or EN when the page is in Japanese) in a 44px target. Under 360px there is no
        room beside Book, so there it stays the last line of the unfolded panel, as it is
        the last entry of the navigation from md up. Only one of the two is ever displayed.
      */}
      <header className="mx-auto max-w-6xl px-6 pt-3 pb-3 md:grid md:grid-cols-12 md:items-baseline md:gap-x-6 md:px-10 md:pt-8 md:pb-6">
        <div className="flex items-center justify-between gap-3 md:contents">
          <Link to="/" aria-label={t('nav.home')} className="flex items-baseline gap-2.5 md:col-span-4 md:gap-3">
            <span className="font-serif text-g-lg tracking-tight sm:text-g-xl">Tōka</span>
            <span lang="ja" className="font-serif text-g-base text-muted sm:text-g-lg">
              灯花
            </span>
          </Link>
          <div className="flex items-center gap-1.5 md:hidden">
            {/* 36px drawn, 44px to the thumb: the unseen `before` carries the target above and below the button. */}
            <Link
              to="/book"
              aria-label={t('nav.book')}
              data-phone-book
              className={`${ownAction.test(pathname) ? quietBookButton : bookButton} relative inline-flex min-h-9 items-center text-g-sm font-medium whitespace-nowrap before:absolute before:-inset-x-0.5 before:-inset-y-1`}
            >
              {t('nav.bookShort')}
            </Link>
            <button
              type="button"
              lang={otherLanguage}
              onClick={switchLanguage}
              className="hidden min-h-11 min-w-11 items-center justify-center rounded-sm px-1.5 text-g-sm whitespace-nowrap text-muted transition-colors duration-150 ease-[var(--ease-out)] hover:bg-surface hover:text-ink min-[22.5rem]:inline-flex"
            >
              {otherLanguage === 'en' ? (
                <>
                  <span aria-hidden="true">EN</span>
                  <span className="sr-only">{t('nav.switchLanguage')}</span>
                </>
              ) : (
                t('nav.switchLanguage')
              )}
            </button>
            <button
              {...buttonProps}
              aria-label={t('nav.toggle')}
              className="-mr-2 grid size-11 place-items-center rounded-sm hover:bg-surface"
            >
              {open ? <X size={20} strokeWidth={1.5} aria-hidden="true" /> : <Menu size={20} strokeWidth={1.5} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <nav id="site-nav" aria-label={t('nav.label')} className={`${open ? 'block' : 'hidden'} mt-2 border-t border-rule md:col-span-8 md:mt-0 md:block md:border-0`}>
          <ul className="flex flex-col text-g-base md:flex-row md:flex-wrap md:items-baseline md:justify-end md:gap-x-4 md:gap-y-2 md:text-g-sm md:tracking-wide lg:gap-x-6">
            {navItems.map((item) => (
              <li key={item.to} className="border-b border-rule md:border-0">
                <Link
                  to={item.to}
                  className="block py-3 text-muted underline-offset-4 hover:text-ink hover:underline md:py-1 [&.active]:font-medium [&.active]:text-shu-ink [&.active]:underline [&.active]:decoration-2"
                >
                  {t(item.key)}
                </Link>
              </li>
            ))}
            <li className="hidden md:list-item">
              <Link to="/book" className={ownAction.test(pathname) ? quietBookButton : bookButton}>
                {t('nav.book')}
              </Link>
            </li>
            {/* On a phone the theme is a named line of the panel, ruled as the pages above it are. */}
            <li className="border-b border-rule md:hidden">
              <ThemeToggle variant="row" labels={{ toLight: t('theme.toLight'), toDark: t('theme.toDark') }} />
            </li>
            <li className="min-[22.5rem]:max-md:hidden">
              <button
                type="button"
                lang={otherLanguage}
                onClick={switchLanguage}
                className="block w-full py-3 text-left text-muted underline-offset-4 hover:text-ink hover:underline md:w-auto md:py-1"
              >
                {t('nav.switchLanguage')}
              </button>
            </li>
            {/* From md the theme switch closes the row: centred on it, and pulled in so its 36px do not deepen the header. */}
            <li className="hidden md:-my-1.5 md:list-item md:self-center">
              <ThemeToggle labels={{ toLight: t('theme.toLight'), toDark: t('theme.toDark') }} />
            </li>
          </ul>
        </nav>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-6 md:px-10">
        <PageTitleContext.Provider value={setOwnTitle}>{children ?? <Outlet />}</PageTitleContext.Provider>
      </main>

      <footer className="mx-auto mt-24 max-w-6xl px-6 text-g-sm text-muted md:px-10">
        {/* The rule spans the content, as every rule above it does, not the padding. */}
        <div className="grid grid-cols-12 gap-x-6 gap-y-3 border-t border-rule py-10">
          <p className="col-span-12 md:col-span-5">
            {t('footer.contact')}
            <br />
            {t('home.address')}
          </p>
          <p className="col-span-12 md:col-span-5">{t('footer.fiction')}</p>
          <p className="col-span-12 flex items-center gap-4 md:col-span-2 md:items-start md:justify-end">
            {/* From md the switch is in the header; on a phone it is also here, where the page ends. */}
            <ThemeToggle className="md:hidden" labels={{ toLight: t('theme.toLight'), toDark: t('theme.toDark') }} />
            <Link to="/staff/sign-in" className="whitespace-nowrap underline underline-offset-4 hover:text-ink">
              {t('footer.staff')}
            </Link>
          </p>
        </div>
      </footer>
    </div>
  )
}
