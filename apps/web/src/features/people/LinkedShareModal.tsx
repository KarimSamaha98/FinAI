import type { LinkedShareItem } from 'shared-types'
import { RecordView } from '../shared/RecordView'

/**
 * A cost a connected person paid and split with you, in the one popup layout
 * (RecordView): "In their accounts" (it's made from their transaction), who
 * paid and how it's split, read-only (it's their
 * transaction; only they can change the split, which the subtitle's
 * "Recorded by" says). Anyone else on it shows as one line, unnamed.
 */
export function LinkedShareModal({ item, name, onClose }: { item: LinkedShareItem; name: string; onClose: () => void }) {
  return (
    <RecordView
      onClose={onClose}
      title={item.description || 'Untitled'}
      date={item.date}
      context={`With ${name}`}
      recordedBy={name}
      currencyCode={item.currencyCode}
      sides={[{ name, you: false, status: 'in' }]}
      sections={[
        { title: 'Who paid', lines: [{ key: 'paid', name, meta: 'Paid it all', amount: Math.abs(item.transactionAmount) }] },
        {
          title: 'How it’s split',
          lines: [
            { key: 'me', name: 'You', meta: 'Your part', amount: Math.abs(item.amount) },
            { key: 'payer', name, meta: 'Their part', amount: item.payerPart },
            ...(item.othersPart > 0 ? [{ key: 'others', name: 'Other people', meta: `Others ${name} split it with`, amount: item.othersPart }] : []),
          ],
        },
      ]}
    />
  )
}
