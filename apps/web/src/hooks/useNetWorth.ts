import type { NetWorth } from 'shared-types'
import { useApiQuery } from './useApiQuery'

export function useNetWorth() {
  const { data, loading, error, refresh } = useApiQuery<NetWorth>('/accounts/net-worth', { errorMessage: 'We couldn’t load net worth. Try again.' })
  return { netWorth: data ?? null, loading, error, refresh }
}
