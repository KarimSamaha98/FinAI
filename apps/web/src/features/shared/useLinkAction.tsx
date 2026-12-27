import { useState } from 'react'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { apiErrorMessage } from '../../hooks/usePeople'
import type { LinkCandidate } from './LinkTransactionSection'

interface LinkActionOptions {
  /** The user already has their transaction on it. */
  linked: boolean
  link: (transactionId: string) => Promise<unknown>
  unlink: () => Promise<unknown>
}

/**
 * Linking and unlinking your transaction, the same in every popup: the
 * picked candidate, the one footer button (Link transaction / Unlink
 * transaction) and any error.
 */
export function useLinkAction({ linked, link, unlink }: LinkActionOptions) {
  const [picked, setPicked] = useState<LinkCandidate | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setPicked(null)
    } catch (err) {
      setError(apiErrorMessage(err, 'That didn’t work. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  const button = linked ? (
    <Button variant="secondary" loading={busy} onClick={() => void run(unlink)}>
      Unlink transaction
    </Button>
  ) : (
    <Button variant="primary" disabled={!picked} loading={busy} onClick={() => picked && void run(() => link(picked.id))}>
      Link transaction
    </Button>
  )
  return { picked, setPicked, button, error: error && <Alert variant="error">{error}</Alert> }
}
