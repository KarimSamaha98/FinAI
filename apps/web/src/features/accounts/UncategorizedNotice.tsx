import { NoticeBox } from '../../components/NoticeBox'

interface UncategorizedNoticeProps {
  count: number
  onOpen: () => void
}

/** "N uncategorized transactions": opens the categorize deck, or categorize-by-merchant for a backlog. Hidden at zero. */
export function UncategorizedNotice({ count, onOpen }: UncategorizedNoticeProps) {
  if (count === 0) return null
  return (
    <NoticeBox
      tone="attention"
      title={`${count} uncategorized ${count === 1 ? 'transaction' : 'transactions'}`}
      description={`Categorize ${count === 1 ? 'it' : 'them'} so Insights can count ${count === 1 ? 'it' : 'them'}.`}
      onClick={onOpen}
    />
  )
}
