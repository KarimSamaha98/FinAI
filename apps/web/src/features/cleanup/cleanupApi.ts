import type { CategorizeTransactionsInput } from 'shared-types'
import { apiClient } from '../../lib/apiClient'
import { invalidateApi } from '../../lib/queryClient'

/** The API takes at most this many ids per call. */
const CHUNK = 1000

async function inChunks<T>(items: T[], send: (chunk: T[]) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += CHUNK) await send(items.slice(i, i + CHUNK))
}

/** Sets (or, with null, clears) the category of many transactions, then refreshes every cached view. */
export async function categorizeMany(transactionIds: string[], categoryId: string | null) {
  const assignments: CategorizeTransactionsInput['assignments'] = transactionIds.map((transactionId) => ({ transactionId, categoryId }))
  await inChunks(assignments, (chunk) => apiClient.post('/transactions/categorize', { assignments: chunk }))
  await invalidateApi()
}

/** Permanently deletes transactions (the extra copies of duplicates). */
export async function deleteTransactions(transactionIds: string[]) {
  await inChunks(transactionIds, (chunk) => apiClient.post('/transactions/delete', { transactionIds: chunk }))
  await invalidateApi()
}

/** "Not duplicates": the sets these belong to stop being offered. */
export async function dismissDuplicates(transactionIds: string[]) {
  await inChunks(transactionIds, (chunk) => apiClient.post('/transactions/duplicates/dismiss', { transactionIds: chunk }))
  await invalidateApi()
}
