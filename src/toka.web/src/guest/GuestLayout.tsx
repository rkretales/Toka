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
        On a phone: the wordmark, Book a table and one button that unfolds the other pages, all on
        one row. From md up: the wordmark on the left, every page on the right.
      */}
      <header className="mx-auto max-w-6xl px-6 pt-5 pb-4 md:grid md:grid-cols-12 md:items-baseline md:gap-x-6 md:px-10 md:pt-8 md:pb-6">
        <div className="flex items-center justify-between gap-3 md:contents">
          <Link to="/" aria-label={t('nav.home')} className="flex items-baseline gap-3 md:col-span-4">
            <span className="font-serif text-g-xl tracking-tight">Tōka</span>
            <span lang="ja" className="font-serif text-g-lg text-muted">
              灯花
            </span>
          </Link>
          <div className="flex items-center gap-1 md:hidden">
            <Link to="/book" className={`${ownAction.test(pathname) ? quietBookButton : bookButton} text-g-sm`}>
              {t('nav.book')}
            </Link>
            <button
              {...buttonProps}
              aria-label={t('nav.toggle')}
              className="-mr-2 grid size-11 place-items-center rounded-sm hover:bg-surface"
            >
              {open ? <X size={20} strokeWidth={1.5} aria-hidden="true" /> : <Menu size={20} strokeWidth={1.5} aria-hidden="true" />}
            </button>
          </div>
        </div>
        <nav id="site-nav" aria-label={t('nav.label')} className={`${open ? 'block' : 'hidden'} mt-3 border-t border-rule md:col-span-8 md:mt-0 md:block md:border-0`}>
          <ul className="flex flex-col text-g-base md:flex-row md:flex-wrap md:items-baseline md:justify-end md:gap-x-4 md:gap-y-2 md:text-g-sm md:tracking-wide lg:gap-x-6">
            {navItems.map((item) => (
              <li key={item.to} className="border-b border-rule md:border-0">
                <Link
                  to={item.to}
                  className="block py-3 text-muted underline-offset-4 hover:text-ink hover:underline md:py-1 [&.active]:text-shu"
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
            <li>
              <button
                type="button"
                lang={otherLanguage}
                onClick={() => void i18n.changeLanguage(otherLanguage)}
                className="block w-full py-3 text-left text-muted underline-offset-4 hover:text-ink hover:underline md:w-auto md:py-1"
              >
                {t('nav.switchLanguage')}
              </button>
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
          <p className="col-span-12 flex items-center gap-4 md:col-span-2 md:justify-end">
            <ThemeToggle labels={{ toLight: t('theme.toLight'), toDark: t('theme.toDark') }} />
            <Link to="/staff/sign-in" className="whitespace-nowrap underline underline-offset-4 hover:text-ink">
              {t('footer.staff')}
            </Link>
          </p>
        </div>
      </footer>
    </div>
  )
}
