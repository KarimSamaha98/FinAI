import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { ContactInvite } from 'shared-types'
import { apiClient } from '../lib/apiClient'
import { API_KEY } from '../lib/queryClient'
import { apiErrorMessage } from './usePeople'

/** A person's invite link: the open one, made on first ask (the endpoint is idempotent, so it reads like a GET). */
export function useInviteLink(contactId: string) {
  const key = [API_KEY, `/contacts/${contactId}/invite`]
  const client = useQueryClient()
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const invite = await apiClient.post<ContactInvite>(`/contacts/${contactId}/invite`)
      // The People list carries each person's open link (the person page's invite card reads it).
      void client.invalidateQueries({ queryKey: [API_KEY, '/contacts'] })
      return invite
    },
    staleTime: Infinity,
  })
  async function renew() {
    const invite = await apiClient.post<ContactInvite>(`/contacts/${contactId}/invite/renew`)
    client.setQueryData(key, invite)
    await client.invalidateQueries({ queryKey: [API_KEY, '/contacts'] })
  }
  return { invite: query.data ?? null, loading: query.isPending, error: query.error ? apiErrorMessage(query.error, 'We couldn’t make an invite link. Try again.') : null, renew }
}
