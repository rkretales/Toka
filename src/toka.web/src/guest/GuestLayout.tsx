import { Link, Outlet } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { ThemeToggle } from '../app/ThemeToggle'

const navItems = [
  { to: '/menu', key: 'nav.menu' },
  { to: '/order', key: 'nav.order' },
  { to: '/catering', key: 'nav.catering' },
] as const

export function GuestLayout() {
  const { t, i18n } = useTranslation()
  const otherLanguage = i18n.language === 'ja' ? 'en' : 'ja'

  return (
    <div data-region="guest" className="min-h-dvh bg-paper text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:bg-paper focus:px-3 focus:py-2">
        {t('nav.skip')}
      </a>
      <header className="mx-auto grid max-w-6xl grid-cols-12 items-baseline gap-x-6 px-6 pt-8 pb-6 md:px-10">
        <Link to="/" aria-label={t('nav.home')} className="col-span-12 flex items-baseline gap-3 md:col-span-4">
          <span className="font-serif text-g-xl tracking-tight">Tōka</span>
          <span lang="ja" className="font-serif text-g-lg text-muted">
            灯花
          </span>
        </Link>
        <nav aria-label={t('nav.label')} className="col-span-12 mt-4 md:col-span-8 md:mt-0">
          <ul className="flex flex-wrap items-baseline justify-start gap-x-6 gap-y-2 text-g-sm tracking-wide md:justify-end">
            {navItems.map((item) => (
              <li key={item.to}>
                <Link
                  to={item.to}
                  className="py-1 text-muted underline-offset-4 hover:text-ink hover:underline [&.active]:text-ink"
                >
                  {t(item.key)}
                </Link>
              </li>
            ))}
            <li>
              <Link
                to="/book"
                className="rounded-sm bg-shu px-3 py-1.5 text-shu-fg transition-opacity duration-150 ease-[var(--ease-out)] hover:opacity-90"
              >
                {t('nav.book')}
              </Link>
            </li>
            <li>
              <button
                type="button"
                lang={otherLanguage}
                onClick={() => void i18n.changeLanguage(otherLanguage)}
                className="py-1 text-muted underline-offset-4 hover:text-ink hover:underline"
              >
                {t('nav.switchLanguage')}
              </button>
            </li>
          </ul>
        </nav>
      </header>

      <main id="main" className="mx-auto max-w-6xl px-6 md:px-10">
        <Outlet />
      </main>

      <footer className="mx-auto mt-24 max-w-6xl border-t border-rule px-6 py-10 text-g-sm text-muted md:px-10">
        <div className="grid grid-cols-12 gap-x-6 gap-y-3">
          <p className="col-span-12 md:col-span-5">{t('footer.contact')}</p>
          <p className="col-span-12 md:col-span-5">{t('footer.fiction')}</p>
          <p className="col-span-12 flex items-center gap-4 md:col-span-2 md:justify-end">
            <ThemeToggle labels={{ toLight: t('theme.toLight'), toDark: t('theme.toDark') }} />
            <Link to="/staff/sign-in" className="underline underline-offset-4 hover:text-ink">
              {t('footer.staff')}
            </Link>
          </p>
        </div>
      </footer>
    </div>
  )
}
