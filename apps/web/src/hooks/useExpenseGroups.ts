import type {
  CreateExpenseGroupInput,
  EntryCandidate,
  ExpenseGroupDetail,
  ExpenseGroupInvite,
  ExpenseGroupSummary,
  JoinExpenseGroupInput,
  JoinExpenseGroupResult,
  NewMemberInput,
  SaveExpenseGroupEntryInput,
  UpdateExpenseGroupInput,
} from 'shared-types'
import { useQuery } from '@tanstack/react-query'
import { apiClient } from '../lib/apiClient'
import { API_KEY, invalidateApi } from '../lib/queryClient'
import { useApiQuery } from './useApiQuery'

/**
 * Groups: trips and events with a shared tab (see docs/expense-groups.md).
 * Called "expense groups" in code: "groups" already means the user's own
 * linked transactions and transfers (groupsApi).
 */

const NO_GROUPS: ExpenseGroupSummary[] = []

/** The user's groups, newest activity first (archived last). */
export function useExpenseGroups() {
  const { data, loading, error } = useApiQuery<ExpenseGroupSummary[]>('/expense-groups', { errorMessage: 'Failed to load your groups' })
  return { groups: data ?? NO_GROUPS, loading, error }
}

export function useExpenseGroup(groupId: string | null) {
  const { data, loading, error } = useApiQuery<ExpenseGroupDetail>(groupId ? `/expense-groups/${groupId}` : null, { errorMessage: 'Failed to load this group' })
  return { group: data ?? null, loading, error }
}

const NO_CANDIDATES: EntryCandidate[] = []

/** The user's transactions that could be their side of an entry (null: don't load). */
export function useEntryCandidates(groupId: string, entryId: string | null) {
  const { data, loading } = useApiQuery<EntryCandidate[]>(entryId ? `/expense-groups/${groupId}/entries/${entryId}/candidates` : null, {
    errorMessage: 'Failed to load transactions',
  })
  return { candidates: data ?? NO_CANDIDATES, loading }
}

/** The group's join link (made the first time it's asked for). */
export function useGroupInviteLink(groupId: string) {
  const query = useQuery({
    queryKey: [API_KEY, `/expense-groups/${groupId}/invite`, 'post'],
    queryFn: () => apiClient.post<ExpenseGroupInvite>(`/expense-groups/${groupId}/invite`),
    staleTime: Infinity,
    retry: false,
  })
  return { invite: query.data ?? null, loading: query.isPending, error: query.error ? query.error.message : null }
}

/** Every change can move balances, net worth and the ledger, so each one refreshes all reads. */
async function mutate<T>(request: Promise<T>): Promise<T> {
  const result = await request
  await invalidateApi()
  return result
}

export const expenseGroupsApi = {
  create: (input: CreateExpenseGroupInput) => mutate(apiClient.post<{ id: string }>('/expense-groups', input)),
  update: (groupId: string, input: UpdateExpenseGroupInput) => mutate(apiClient.patch<void>(`/expense-groups/${groupId}`, input)),
  remove: (groupId: string) => mutate(apiClient.delete<void>(`/expense-groups/${groupId}`)),
  addMember: (groupId: string, input: NewMemberInput) => mutate(apiClient.post<void>(`/expense-groups/${groupId}/members`, input)),
  renameMember: (groupId: string, memberId: string, displayName: string) => mutate(apiClient.patch<void>(`/expense-groups/${groupId}/members/${memberId}`, { displayName })),
  /** Takes someone with nothing in the ledger out; for the user themself: leave the group. */
  removeMember: (groupId: string, memberId: string) => mutate(apiClient.delete<void>(`/expense-groups/${groupId}/members/${memberId}`)),
  addEntry: (groupId: string, input: SaveExpenseGroupEntryInput) => mutate(apiClient.post<{ id: string }>(`/expense-groups/${groupId}/entries`, input)),
  updateEntry: (groupId: string, entryId: string, input: SaveExpenseGroupEntryInput) => mutate(apiClient.put<{ id: string }>(`/expense-groups/${groupId}/entries/${entryId}`, input)),
  deleteEntry: (groupId: string, entryId: string) => mutate(apiClient.delete<void>(`/expense-groups/${groupId}/entries/${entryId}`)),
  linkTransaction: (groupId: string, entryId: string, transactionId: string) => mutate(apiClient.put<void>(`/expense-groups/${groupId}/entries/${entryId}/transaction`, { transactionId })),
  unlinkTransaction: (groupId: string, entryId: string) => mutate(apiClient.delete<void>(`/expense-groups/${groupId}/entries/${entryId}/transaction`)),
  join: (token: string, input: JoinExpenseGroupInput) => mutate(apiClient.post<JoinExpenseGroupResult>(`/group-invites/${token}/join`, input)),
}
