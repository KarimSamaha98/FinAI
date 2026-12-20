import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import type { PersonSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState } from '../../components/EmptyState'
import { BankIcon, InboxIcon, LinkIcon, PeopleIcon, PlusIcon } from '../../components/icons'
import { NoticeBox } from '../../components/NoticeBox'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { PrivateAmount } from '../../components/PrivateAmount'
import { PrivacyToggle } from '../../components/PrivacyToggle'
import { useUrlState } from '../../hooks/useUrlState'
import { useContacts, useInbox, usePeople } from '../../hooks/usePeople'
import { useAccounts } from '../../hooks/useAccounts'
import { PersonInitials } from './PersonInitials'
import { PersonDetail } from './PersonDetail'
import { personStatus } from './peopleText'
import { AddPersonSheet } from './AddPersonSheet'

/**
 * People: everyone the user has added, with their balance, and the selected
 * person's balance and activity beside them (?selected=id, like Transactions'
 * ?selected= for accounts). Home's People rows link here with one selected.
 * On a phone the list and the person take turns.
 */
export function PeoplePage() {
  const [params, updateParams] = useUrlState()
  const selectedId = params.get('selected')
  const { contacts, loading: contactsLoading, error: contactsError } = useContacts()
  const { people, loading: peopleLoading } = usePeople()

  // Home's summary lists only open balances; everyone else is settled.
  const balanceById = new Map<string, PersonSummary>((people?.people ?? []).map((p) => [p.contact.id, p]))
  const rows = [...contacts].sort(
    (a, b) =>
      Math.abs(balanceById.get(b.id)?.net ?? 0) - Math.abs(balanceById.get(a.id)?.net ?? 0) || a.displayName.localeCompare(b.displayName),
  )
  const selected = selectedId && contacts.some((c) => c.id === selectedId) ? selectedId : null
  const currency = people?.homeCurrencyCode
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()
  const requests = useInbox().items.filter((i) => i.kind === 'connection_request').length
  // No accounts yet (e.g. just joined from an invite): the next step is setting one up.
  const { accounts, loading: accountsLoading } = useAccounts()
  const needsAccount = !accountsLoading && accounts.length === 0

  return (
    <Page width="wide" className={`people-page-wrap${selected ? ' has-selection' : ''}`}>
      <PageHeader title="People" description="Everyone you share costs with, and your balance with each of them." actions={
          <>
            <PrivacyToggle variant="filled" size="regular" />
            <Button variant="primary" onClick={() => setAdding(true)}>
              <PlusIcon /> Add person
            </Button>
          </>
        }
      />
      {contactsError && <Alert variant="error">{contactsError}</Alert>}
      {requests > 0 && (
        <NoticeBox
          tone="attention"
          icon={<InboxIcon />}
          title={requests === 1 ? 'Someone wants to connect' : `${requests} people want to connect`}
          description="Accept to keep the costs you split in sync."
          onClick={() => navigate('/inbox')}
        />
      )}
      {needsAccount && (
        <NoticeBox
          tone="tint"
          icon={<BankIcon />}
          title="Set up your first account"
          description="Add a bank or card account to track your own spending next to what you share."
          onClick={() => navigate('/accounts?add=account')}
        />
      )}
      {contactsLoading || peopleLoading ? (
        <Skeleton shape="block" width="100%" height="16rem" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState
            icon={<PeopleIcon />}
            title="No one yet"
            description="Add someone on Frugal to keep the costs you split in sync, or open a transaction in Transactions and choose “Split with people”."
            action={
              <Button variant="primary" onClick={() => setAdding(true)}>
                Add person
              </Button>
            }
          />
        </Card>
      ) : (
        <div className={`people-page${selected ? ' has-selection' : ''}`}>
          <Card className="people-list">
            <ul aria-label="People">
              {rows.map((contact) => {
                const balance = balanceById.get(contact.id)
                const status = personStatus({ net: balance?.net ?? 0 })
                return (
                  <li key={contact.id}>
                    <button
                      type="button"
                      className={`people-list-row${contact.id === selected ? ' is-selected' : ''}`}
                      aria-current={contact.id === selected ? 'true' : undefined}
                      onClick={() => updateParams({ selected: contact.id })}
                    >
                      <PersonInitials name={contact.displayName} />
                      <span className="people-list-name">
                        <span className="people-list-title">
                          {contact.displayName}
                          {contact.link && (
                            <span
                              className={`people-list-linked${contact.link.status === 'connected' ? '' : ' is-off'}`}
                              title={contact.link.status === 'connected' ? `Connected on Frugal (@${contact.link.username})` : `On Frugal (@${contact.link.username}), not connected`}
                              aria-label={contact.link.status === 'connected' ? 'Connected on Frugal' : 'On Frugal, not connected'}
                            >
                              <LinkIcon />
                            </span>
                          )}
                        </span>
                        <span className={`people-list-status is-${status.tone}`}>{status.label}</span>
                      </span>
                      {balance && balance.net !== 0 && currency && <PrivateAmount className="mono people-list-amount" amount={Math.abs(balance.net)} currencyCode={currency} />}
                    </button>
                  </li>
                )
              })}
            </ul>
          </Card>
          {selected ? (
            <PersonDetail key={selected} contactId={selected} onBack={() => updateParams({ selected: null })} />
          ) : (
            <Card className="people-page-placeholder">
              <EmptyState icon={<PeopleIcon />} title="Pick someone" description="See your balance and everything you share with them." />
            </Card>
          )}
        </div>
      )}
      {adding && <AddPersonSheet onClose={() => setAdding(false)} onAdded={(contact) => updateParams({ selected: contact.id })} />}
    </Page>
  )
}

/** Old /people/:id links open the People page with that person selected. */
export function PersonRedirect() {
  const { contactId = '' } = useParams()
  return <Navigate to={`/people?selected=${contactId}`} replace />
}
