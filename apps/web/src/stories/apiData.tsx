import { useState, type ReactNode } from 'react'
import type { Decorator } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { API_KEY } from '../lib/queryClient'
import { PrivacyProvider } from '../context/PrivacyContext'

/**
 * Answers the API reads a story's components make (useApiQuery, keyed by
 * path) from local data, so screens that load their own data render in
 * Storybook without a backend. Saving still calls the API and shows its error.
 */
export function withApiData(data: Record<string, unknown>): Decorator {
  return (Story) => (
    <ApiData data={data}>
      <Story />
    </ApiData>
  )
}

function ApiData({ data, children }: { data: Record<string, unknown>; children: ReactNode }) {
  const [client] = useState(() => {
    const c = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false, refetchOnWindowFocus: false } } })
    for (const [path, value] of Object.entries(data)) c.setQueryData([API_KEY, path], value)
    return c
  })
  return (
    <QueryClientProvider client={client}>
      <PrivacyProvider>{children}</PrivacyProvider>
    </QueryClientProvider>
  )
}
