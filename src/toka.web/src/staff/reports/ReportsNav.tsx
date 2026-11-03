import { Link } from '@tanstack/react-router'

/** The two report views, side by side as tabs-like links. */
export function ReportsNav() {
  return (
    <nav aria-label="Reports" className="flex gap-4 border-b border-rule text-s-sm">
      {[
        { to: '/staff/reports' as const, label: 'Overview' },
        { to: '/staff/reports/menu' as const, label: 'Menu engineering' },
      ].map((item) => (
        <Link key={item.to} to={item.to} activeOptions={{ exact: true }} className="-mb-px border-b-2 border-transparent py-2 aria-[current=page]:border-ink aria-[current=page]:font-medium">
          {item.label}
        </Link>
      ))}
    </nav>
  )
}
