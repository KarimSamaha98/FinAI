import type { AcceptConnectionInput, AcceptInviteInput, AcceptInviteResult, Contact, ContactInvite, PaymentMatch, FrugalUserMatch, InboxItem, PeopleSummary, PersonDetail, SaveSplitInput, SettleUpCandidate, SettleUpInput, SplitGroup } from 'shared-types'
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

const NO_ITEMS: InboxItem[] = []

/** Connection requests to answer, and answers to the user's requests. */
export function useInbox() {
  const { data, loading, error } = useApiQuery<InboxItem[]>('/inbox', { errorMessage: 'Failed to load your inbox' })
  return { items: data ?? NO_ITEMS, loading, error }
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

/** A connected person's unmatched reimbursements that are the same money as this transaction (null: don't load). */
export function useOpenPayments(contactId: string | null, transactionId: string | null) {
  const { data, loading } = useApiQuery<PaymentMatch[]>(contactId && transactionId ? `/people/${contactId}/payments/open?transaction=${transactionId}` : null, {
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
  /** Clears an answer to one of your requests from the inbox. */
  dismissAnswer: (requestId: string) => mutate(apiClient.post<void>(`/connections/requests/${requestId}/dismiss`, {})),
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
