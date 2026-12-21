import type { AcceptConnectionInput, AcceptInviteInput, AcceptInviteResult, Contact, ContactInvite, PaymentMatch, FrugalUserMatch, NotificationItem, PeopleSummary, PersonDetail, SaveSplitInput, SettleUpCandidate, SettleUpInput, SplitGroup } from 'shared-types'
import { apiClient } from '../lib/apiClient'
import { invalidateApi } from '../lib/queryClient'
import { useApiQuery } from './useApiQuery'

const NO_CONTACTS: Contact[] = []

/** Everyone with an open balance (Home's People card). */
export function usePeople() {
  const { data, loading, error, refresh } = useApiQuery<PeopleSummary>('/people', { errorMessage: 'Failed to load people' })
  return { people: data ?? null, loading, error, refresh }
}

export function usePerson(contactId: string | null) {
  const { data, loading, error, refresh } = useApiQuery<PersonDetail>(contactId ? `/people/${contactId}` : null, {
    errorMessage: 'Failed to load this person',
  })
  return { person: data ?? null, loading, error, refresh }
}

export function useContacts() {
  const { data, loading, error } = useApiQuery<Contact[]>('/contacts', { errorMessage: 'Failed to load people' })
  return { contacts: data ?? NO_CONTACTS, loading, error }
}

const NO_MATCHES: FrugalUserMatch[] = []

/** Whether a search for Frugal users is worth sending: an email, or 2+ characters of a username. */
export function isSearchable(query: string): boolean {
  return query.trim().replace(/^@/, '').length >= 2
}

/** Frugal users matching an exact email or a username prefix (pass the debounced query). */
export function useFrugalUserSearch(query: string) {
  const q = query.trim()
  const { data, loading } = useApiQuery<FrugalUserMatch[]>(isSearchable(q) ? `/connections/search?q=${encodeURIComponent(q)}` : null, {
    keepPrevious: true,
    errorMessage: 'Search failed',
  })
  return { matches: isSearchable(q) ? (data ?? NO_MATCHES) : NO_MATCHES, loading }
}

const NO_ITEMS: NotificationItem[] = []

/**
 * Notifications: requests to answer (`requests`, the rail's count) and
 * updates about the user's own requests (`unseenUpdates`, the rail's dot).
 */
export function useNotifications() {
  const { data, loading, error } = useApiQuery<NotificationItem[]>('/notifications', { errorMessage: 'Failed to load your notifications' })
  const items = data ?? NO_ITEMS
  const requests = items.filter((i) => i.kind === 'connection_request').length
  const unseenUpdates = items.filter((i) => i.kind !== 'connection_request' && !i.seen).length
  return { items, requests, unseenUpdates, loading, error }
}

const NO_CANDIDATES: SettleUpCandidate[] = []

/** Transactions that could settle up with a person (null id: don't load yet). */
export function useSettleUpCandidates(contactId: string | null) {
  const { data, loading, error } = useApiQuery<SettleUpCandidate[]>(contactId ? `/people/${contactId}/settle-up/candidates` : null, {
    errorMessage: 'Failed to load transactions',
  })
  return { candidates: data ?? NO_CANDIDATES, loading, error }
}

const NO_MATCHES_FOUND: PaymentMatch[] = []

/** Connected people's unmatched reimbursements that are the same money as this transaction, across everyone (null: don't load). */
export function useOpenPayments(transactionId: string | null) {
  const { data, loading } = useApiQuery<PaymentMatch[]>(transactionId ? `/people/payments/open?transaction=${transactionId}` : null, {
    errorMessage: 'Failed to load their payments',
  })
  return { matches: data ?? NO_MATCHES_FOUND, loading }
}

/** The user's transactions that could be their side of a connected person's reimbursement (null: don't load). */
export function usePaymentCandidates(contactId: string | null, shareId: string | null) {
  const { data, loading, error } = useApiQuery<SettleUpCandidate[]>(contactId && shareId ? `/people/${contactId}/payments/${shareId}/candidates` : null, {
    errorMessage: 'Failed to load transactions',
  })
  return { candidates: data ?? NO_CANDIDATES, loading, error }
}

/** A transaction and the people it's shared with, shown as a group (null id: don't load yet). */
export function useSplitGroup(transactionId: string | null) {
  const { data, loading, error } = useApiQuery<SplitGroup>(transactionId ? `/shares/${transactionId}` : null, { errorMessage: 'Failed to load this transaction' })
  return { split: data ?? null, loading, error }
}

/** Every change can move net worth, the ledger and Home, so each one refreshes all reads. */
async function mutate<T>(request: Promise<T>): Promise<T> {
  const result = await request
  await invalidateApi()
  return result
}

export const peopleApi = {
  createContact: (displayName: string) => mutate(apiClient.post<Contact>('/contacts', { displayName })),
  renameContact: (id: string, displayName: string) => mutate(apiClient.patch<Contact>(`/contacts/${id}`, { displayName })),
  deleteContact: (id: string) => mutate(apiClient.delete<void>(`/contacts/${id}`)),
  /** Adds a Frugal user (picked from search) as a person and asks them to connect. */
  addLinkedContact: (username: string, displayName?: string) => mutate(apiClient.post<Contact>('/contacts/link', { username, ...(displayName ? { displayName } : {}) })),
  /** Links an existing person to a Frugal user and asks them to connect. */
  linkContact: (id: string, username: string) => mutate(apiClient.post<Contact>(`/contacts/${id}/link`, { username })),
  /** Unlinks a person on your side (withdraws a waiting request). */
  unlinkContact: (id: string) => mutate(apiClient.delete<Contact>(`/contacts/${id}/link`)),
  /** Accepts a connection request: as a new person, or linked to one you already have. */
  acceptRequest: (requestId: string, input: AcceptConnectionInput) => mutate(apiClient.post<Contact>(`/connections/requests/${requestId}/accept`, input)),
  declineRequest: (requestId: string) => mutate(apiClient.post<void>(`/connections/requests/${requestId}/decline`, {})),
  /** The user opened Notifications: every update stops being new (clears the rail's dot). */
  markNotificationsSeen: (upTo: string) => mutate(apiClient.post<void>('/notifications/seen', { upTo })),
  /** The person's invite link to Frugal (made the first time; the same link after that). */
  invite: (contactId: string) => mutate(apiClient.post<ContactInvite>(`/contacts/${contactId}/invite`)),
  /** Redeems an invite as the signed-in user: connects them with whoever sent it. */
  acceptInvite: (token: string, input: AcceptInviteInput = {}) => mutate(apiClient.post<AcceptInviteResult>(`/invites/${token}/accept`, input)),
  settleUp: (contactId: string, input: SettleUpInput) => mutate(apiClient.post<void>(`/people/${contactId}/settle-up`, input)),
  /** Replaces who a transaction is shared with (no shares: not shared). Money in shared wholly with one person: they paid you back. */
  saveSplit: (transactionId: string, input: SaveSplitInput) => mutate(apiClient.put<SplitGroup>(`/shares/${transactionId}`, input)),
}

/** What to tell the person when a request fails: the API error's sentence (already written for people), or a fallback. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}
