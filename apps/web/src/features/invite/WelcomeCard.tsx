import { useNavigate } from 'react-router-dom'
import { Card } from '../../components/Card'
import { Button } from '../../components/Button'
import { IconButton } from '../../components/IconButton'
import { BankIcon, CloseIcon, HomeIcon, InsightsIcon } from '../../components/icons'

interface WelcomeCardProps {
  /** The person who invited them. */
  inviterName: string
  onDismiss: () => void
}

/**
 * Shown once, on the inviter's page, to someone who just joined from an
 * invite: they're connected, the shared costs are right below, and here's
 * what else Frugal does for them (bring in accounts, Home, Insights).
 */
export function WelcomeCard({ inviterName, onDismiss }: WelcomeCardProps) {
  const navigate = useNavigate()
  return (
    <Card
      className="welcome-card"
      title="Welcome to Frugal"
      description={`You’re connected with ${inviterName}. What they split with you is below, in sync, and what you split with them shows up for them too.`}
      action={<IconButton variant="plain" size="small" label="Dismiss" icon={<CloseIcon />} onClick={onDismiss} />}
    >
      <ul className="welcome-steps">
        <li>
          <span className="welcome-step-icon">
            <BankIcon />
          </span>
          <span className="welcome-step-text">
            <strong>Bring in your accounts</strong>
            <span>Import a bank or card export to see every transaction in one place.</span>
          </span>
          <Button variant="secondary" size="sm" onClick={() => navigate('/accounts')}>
            Add an account
          </Button>
        </li>
        <li>
          <span className="welcome-step-icon">
            <HomeIcon />
          </span>
          <span className="welcome-step-text">
            <strong>Your money at a glance</strong>
            <span>Net worth, what you owe and are owed, and what needs a look.</span>
          </span>
          <Button variant="secondary" size="sm" onClick={() => navigate('/')}>
            Open Home
          </Button>
        </li>
        <li>
          <span className="welcome-step-icon">
            <InsightsIcon />
          </span>
          <span className="welcome-step-text">
            <strong>See where it goes</strong>
            <span>Spending by category and month, counting only your part of shared costs.</span>
          </span>
          <Button variant="secondary" size="sm" onClick={() => navigate('/insights')}>
            See Insights
          </Button>
        </li>
      </ul>
    </Card>
  )
}
