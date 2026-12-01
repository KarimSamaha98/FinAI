import type { Contact, PeopleSummary, PersonDetail, SaveSplitInput, SettleUpCandidate, SettleUpInput, SplitGroup } from 'shared-types'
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

const NO_CANDIDATES: SettleUpCandidate[] = []

/** Transactions that could settle up with a person (null id: don't load yet). */
export function useSettleUpCandidates(contactId: string | null) {
  const { data, loading, error } = useApiQuery<SettleUpCandidate[]>(contactId ? `/people/${contactId}/settle-up/candidates` : null, {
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
  /** Adds another Frugal user (exact sign-in email) as a person; they get you as a person too, and you share one balance. */
  addLinkedContact: (email: string, displayName?: string) => mutate(apiClient.post<Contact>('/contacts/link', { email, ...(displayName ? { displayName } : {}) })),
  /** Links an existing person to a Frugal user: your history with them becomes part of the shared balance. */
  linkContact: (id: string, email: string) => mutate(apiClient.post<Contact>(`/contacts/${id}/link`, { email })),
  /** Unlinks a person on both sides: each of you keeps a plain name and your own shares. */
  unlinkContact: (id: string) => mutate(apiClient.delete<Contact>(`/contacts/${id}/link`)),
  settleUp: (contactId: string, input: SettleUpInput) => mutate(apiClient.post<void>(`/people/${contactId}/settle-up`, input)),
  /** Replaces who a transaction is shared with (no shares: not shared). Money in shared wholly with one person: they paid you back. */
  saveSplit: (transactionId: string, input: SaveSplitInput) => mutate(apiClient.put<SplitGroup>(`/shares/${transactionId}`, input)),
}

/** Whether what was typed looks like an email (so it can only mean a Frugal user). */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
}

/** What to tell the person when a request fails: the API error's sentence (already written for people), or a fallback. */
export function apiErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}
