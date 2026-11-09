import { Link } from '@tanstack/react-router'
import { usePageTitle } from './pageTitle'
import { useTranslation } from 'react-i18next'

const next = {
  booking: { to: '/book', key: 'nav.book' },
  order: { to: '/order', key: 'nav.order' },
  catering: { to: '/catering', key: 'nav.catering' },
} as const

/**
 * A guest's own link (a booking, an order, a payment, a quote) that leads nowhere: a heading that
 * says so, why it may be, the address to write to, and the way to start again.
 */
export function BrokenLink({ message, kind }: { message: string; kind: keyof typeof next }) {
  const { t } = useTranslation()
  usePageTitle(t('notFound.linkTitle'))
  return (
    <section aria-labelledby="broken-link-title" className="border-t border-rule pt-12 md:pt-16">
      <h1 id="broken-link-title" className="font-serif text-g-2xl font-light">
        {t('notFound.linkTitle')}
      </h1>
      <p role="alert" className="mt-4 max-w-prose leading-relaxed text-muted">
        {message}
      </p>
      <p className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Link to={next[kind].to} className="rounded-sm bg-shu px-5 py-3 text-shu-fg hover:opacity-90">
          {t(next[kind].key)}
        </Link>
        <a href="mailto:reservations@toka.test" className="underline underline-offset-4">
          reservations@toka.test
        </a>
      </p>
    </section>
  )
}
