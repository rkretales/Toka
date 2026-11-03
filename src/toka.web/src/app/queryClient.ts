import { QueryClient } from '@tanstack/react-query'
import { ApiProblem } from './api'

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // 4xx answers are final: retrying a 401 or 404 only delays the screen.
        retry: (failureCount, error) => !(error instanceof ApiProblem && error.status < 500) && failureCount < 2,
      },
    },
  })
}
