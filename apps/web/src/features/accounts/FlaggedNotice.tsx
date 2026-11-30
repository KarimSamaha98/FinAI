import { NoticeBox } from '../../components/NoticeBox'
import { FlagIcon } from '../../components/icons'

interface FlaggedNoticeProps {
  count: number
  /** Shows only the flagged transactions. */
  onOpen: () => void
}

/** "3 transactions need attention": filters the list to them. Hidden at zero. */
export function FlaggedNotice({ count, onOpen }: FlaggedNoticeProps) {
  if (count === 0) return null
  return (
    <NoticeBox
      icon={<FlagIcon />}
      title={`${count} ${count === 1 ? 'transaction needs' : 'transactions need'} attention`}
      description={`You flagged ${count === 1 ? 'it' : 'them'} to come back to. Show only flagged transactions.`}
      onClick={onOpen}
    />
  )
}
