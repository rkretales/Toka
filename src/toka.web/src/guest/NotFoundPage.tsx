import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { GuestLayout } from './GuestLayout'

/** An address that leads nowhere still lands inside the site, in the guest's language, with a way on. */
export function NotFoundPage() {
  const { t } = useTranslation()
  return (
    <GuestLayout>
      <section aria-labelledby="not-found-title" className="border-t border-rule pt-12 md:pt-16">
        <h1 id="not-found-title" className="font-serif text-g-3xl font-light">
          {t('notFound.title')}
        </h1>
        <p className="mt-4 max-w-prose leading-relaxed text-muted">{t('notFound.body')}</p>
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-3">
          <li>
            <Link to="/" className="underline underline-offset-4">
              {t('notFound.home')}
            </Link>
          </li>
          <li>
            <Link to="/menu" className="underline underline-offset-4">
              {t('nav.menu')}
            </Link>
          </li>
          <li>
            <Link to="/book" className="rounded-sm bg-shu px-4 py-2 text-shu-fg hover:opacity-90">
              {t('nav.book')}
            </Link>
          </li>
        </ul>
      </section>
    </GuestLayout>
  )
}
