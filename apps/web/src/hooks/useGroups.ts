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
 * Transactions that can be linked, in one currency (null: don't load yet).
 * `groupId` counts that link's own transactions as free (editing it).
 */
export function useLinkCandidates(currencyCode: string | null, groupId: string | null) {
  const params = new URLSearchParams()
  if (currencyCode) params.set('currency', currencyCode)
  if (groupId) params.set('group', groupId)
  const { data, loading, error } = useApiQuery<GroupCandidate[]>(currencyCode ? `/groups/candidates?${params}` : null, {
    errorMessage: 'Failed to load transactions',
  })
  return { candidates: data ?? NO_CANDIDATES, loading, error }
}

/** What could be the other side of a transfer with this transaction, likely matches first. */
export function useTransferCandidates(transactionId: string) {
  const { data, loading, error } = useApiQuery<TransferCandidate[]>(`/groups/transfer-candidates?transaction=${transactionId}`, {
    errorMessage: 'Failed to load transactions',
  })
  return { candidates: data ?? NO_TRANSFER_CANDIDATES, loading, error }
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
