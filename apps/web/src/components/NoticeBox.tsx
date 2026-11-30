import type { ReactNode } from 'react'
import { ChevronRightIcon, InfoIcon } from './icons'

interface NoticeBoxProps {
  title: ReactNode
  description?: ReactNode
  icon?: ReactNode
  /** tint: a tip or suggestion. attention: something waiting on the user (not an error). */
  tone?: 'tint' | 'attention'
  onClick: () => void
}

/** A tappable banner that leads somewhere: icon, two lines of text, disclosure chevron. */
export function NoticeBox({ title, description, icon = <InfoIcon />, tone = 'tint', onClick }: NoticeBoxProps) {
  return (
    <button type="button" className={`notice-box notice-box--${tone}`} onClick={onClick}>
      <span className="notice-box-icon">{icon}</span>
      <span className="notice-box-text">
        <strong>{title}</strong>
        {description && <span>{description}</span>}
      </span>
      <span className="notice-box-chevron">
        <ChevronRightIcon />
      </span>
    </button>
  )
}
