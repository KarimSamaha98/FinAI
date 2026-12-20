import type { Group, GroupCandidate, SaveLinkInput, SaveTransferInput, TransferCandidate } from 'shared-types'
import { apiClient } from '../lib/apiClient'
import { invalidateApi } from '../lib/queryClient'
import { useApiQuery } from './useApiQuery'

const NO_GROUPS: Group[] = []
const NO_CANDIDATES: GroupCandidate[] = []
const NO_TRANSFER_CANDIDATES: TransferCandidate[] = []

/** Every group of the user's own transactions: links (a purchase and its refund) and transfers. */
export function useGroups() {
  const { data, loading, error, refresh } = useApiQuery<Group[]>('/groups', { errorMessage: 'Failed to load groups' })
  return { groups: data ?? NO_GROUPS, loading, error, refresh }
}

/**
 * Transactions that can be linked, in one currency (null: don't load yet),
 * from any date or category: the ledger's filters don't apply. `search`
 * (debounce it) matches descriptions on the server; `accountId` narrows to
 * one account; `groupId` counts that link's own transactions as free.
 */
export function useLinkCandidates(currencyCode: string | null, { groupId, search, accountId }: { groupId?: string | null; search?: string; accountId?: string } = {}) {
  const params = new URLSearchParams()
  if (currencyCode) params.set('currency', currencyCode)
  if (groupId) params.set('group', groupId)
  if (search?.trim()) params.set('q', search.trim())
  if (accountId) params.set('account', accountId)
  const { data, loading, updating, error } = useApiQuery<GroupCandidate[]>(currencyCode ? `/groups/candidates?${params}` : null, {
    keepPrevious: true,
    errorMessage: 'Failed to load transactions',
  })
  return { candidates: data ?? NO_CANDIDATES, loading, updating, error }
}

/**
 * What could be the other side of a transfer with this transaction, from any
 * date, likely matches first. `search` (debounce it) matches descriptions on the server.
 */
export function useTransferCandidates(transactionId: string, search = '') {
  const params = new URLSearchParams({ transaction: transactionId })
  if (search.trim()) params.set('q', search.trim())
  const { data, loading, updating, error } = useApiQuery<TransferCandidate[]>(`/groups/transfer-candidates?${params}`, {
    keepPrevious: true,
    errorMessage: 'Failed to load transactions',
  })
  return { candidates: data ?? NO_TRANSFER_CANDIDATES, loading, updating, error }
}

/** Every change can move net worth, the ledger and Home, so each one refreshes all reads. */
async function mutate<T>(request: Promise<T>): Promise<T> {
  const result = await request
  await invalidateApi()
  return result
}

export const groupsApi = {
  createLink: (input: SaveLinkInput) => mutate(apiClient.post<Group>('/groups', input)),
  /** Null when fewer than two are left (it's unlinked). */
  updateLink: (id: string, input: SaveLinkInput) => mutate(apiClient.put<Group | null>(`/groups/${id}`, input)),
  /** Matches transactions as a transfer between the user's accounts (undo with remove). */
  createTransfer: (input: SaveTransferInput) => mutate(apiClient.post<Group>('/groups/transfers', input)),
  remove: (id: string) => mutate(apiClient.delete<void>(`/groups/${id}`)),
}
