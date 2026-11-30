import { useNavigate } from 'react-router-dom'
import { ChevronLeftIcon } from './icons'

interface BackButtonProps {
  /** Where to go when there's no earlier in-app page (opened directly or after a reload). */
  fallback: string
  /** Always go to `fallback` instead of the previous page (e.g. out of a multi-step flow). */
  alwaysFallback?: boolean
}

/** The compact outlined chevron on sub-pages: back to wherever the user came from. Use it through PageHeader's `backTo`. */
export function BackButton({ fallback, alwaysFallback = false }: BackButtonProps) {
  const navigate = useNavigate()

  function goBack() {
    // React Router numbers its history entries; idx 0 means this is the first page of the session.
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0 && !alwaysFallback) navigate(-1)
    else navigate(fallback, { replace: true })
  }

  return (
    <button type="button" className="back-button" aria-label="Back" onClick={goBack}>
      <ChevronLeftIcon />
    </button>
  )
}
