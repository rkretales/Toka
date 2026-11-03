import { useParams } from '@tanstack/react-router'
import { QuotePage } from './QuotePage'

export function QuoteRoute() {
  const { token } = useParams({ from: '/guest/catering/quote/$token' })
  return <QuotePage token={token} />
}
