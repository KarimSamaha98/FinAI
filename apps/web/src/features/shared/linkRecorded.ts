import type { PaymentMatch } from 'shared-types'
import { expenseGroupsApi } from '../../hooks/useExpenseGroups'
import { peopleApi } from '../../hooks/usePeople'

/** Puts the user's transaction behind something already recorded in Shared: the group's link endpoint, or the person's. */
export async function linkRecorded(match: PaymentMatch, transactionId: string): Promise<void> {
  if (match.group) await expenseGroupsApi.linkTransaction(match.group.groupId, match.shareId, transactionId)
  else await peopleApi.linkPayment(match.shareId, transactionId)
}
