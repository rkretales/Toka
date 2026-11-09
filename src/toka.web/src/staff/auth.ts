import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, ApiProblem } from '../app/api'

export type StaffRole = 'Manager' | 'Host' | 'Kitchen'

export type StaffMember = { name: string; email: string; role: StaffRole }

const meKey = ['staff', 'me'] as const

/** The signed-in User, or null when nobody is signed in; shared with the staff route's loader. */
export const staffMemberQuery = {
  queryKey: meKey,
  queryFn: async () => {
    try {
      return await api<StaffMember>('/api/staff/me')
    } catch (error) {
      if (error instanceof ApiProblem && error.status === 401) return null
      throw error
    }
  },
  staleTime: 5 * 60_000,
}

/** The signed-in User, or null when nobody is signed in. Other errors surface as errors. */
export function useStaffMember() {
  return useQuery(staffMemberQuery)
}

export function useSignIn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: { email: string; password: string } | { demoRole: StaffRole }) =>
      'demoRole' in request
        ? api<void>(`/api/staff/demo-login/${request.demoRole.toLowerCase()}`, { method: 'POST' })
        : api<void>('/api/staff/login', { method: 'POST', body: request }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meKey }),
  })
}

export function useSignOut() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api<void>('/api/staff/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.clear()
    },
  })
}
