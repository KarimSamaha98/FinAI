import { useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import type { Contact, PersonSummary } from 'shared-types'
import { Card } from '../../components/Card'
import { Page } from '../../components/Page'
import { PageHeader } from '../../components/PageHeader'
import { EmptyState } from '../../components/EmptyState'
import { BankIcon, InboxIcon, PeopleIcon, PlusIcon } from '../../components/icons'
import { NoticeBox } from '../../components/NoticeBox'
import { Button } from '../../components/Button'
import { Alert } from '../../components/Alert'
import { Skeleton } from '../../components/Skeleton'
import { PrivacyToggle } from '../../components/PrivacyToggle'
import { useUrlState } from '../../hooks/useUrlState'
import { useContacts, useInbox, usePeople } from '../../hooks/usePeople'
import { useAccounts } from '../../hooks/useAccounts'
import { PersonInitials } from './PersonInitials'
import { PersonDetail } from './PersonDetail'
import { SharedRow } from './SharedRow'
import { AddPersonSheet } from './AddPersonSheet'
import { useExpenseGroups } from '../../hooks/useExpenseGroups'
import { GroupsList } from '../expense-groups/GroupsList'
import { GroupDetail } from '../expense-groups/GroupDetail'
import { NewGroupSheet } from '../expense-groups/NewGroupSheet'

/**
 * Shared: everything the user shares with others, groups and people side by
 * side, each with their balance, and the selected group's (?group=id) or
 * person's (?selected=id, like Transactions' ?selected= for accounts)
 * balance and activity beside them. Home's Shared rows link here with one
 * selected. On a phone the list and the selection take turns.
 */
export function SharedPage() {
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
  const { groups, loading: groupsLoading } = useExpenseGroups()
  const groupParam = params.get('group')
  const selectedGroup = groupParam && groups.some((g) => g.id === groupParam) ? groupParam : null
  const selected = !selectedGroup && selectedId && contacts.some((c) => c.id === selectedId) ? selectedId : null
  const hasSelection = !!selected || !!selectedGroup
  const [creatingGroup, setCreatingGroup] = useState(false)
  const currency = people?.homeCurrencyCode
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()
  const requests = useInbox().items.filter((i) => i.kind === 'connection_request').length
  // No accounts yet (e.g. just joined from an invite): the next step is setting one up.
  const { accounts, loading: accountsLoading } = useAccounts()
  const needsAccount = !accountsLoading && accounts.length === 0

  return (
    <Page width="wide" className={`people-page-wrap${hasSelection ? ' has-selection' : ''}`}>
      <PageHeader title="Shared" description="Your groups for trips and events, and everyone you split costs with: where you stand with each." actions={
          <>
            <PrivacyToggle variant="filled" size="regular" />
            <Button variant="secondary" onClick={() => setCreatingGroup(true)}>
              <PlusIcon /> Add group
            </Button>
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
      {contactsLoading || peopleLoading || groupsLoading ? (
        <Skeleton shape="block" width="100%" height="16rem" />
      ) : rows.length === 0 && groups.length === 0 ? (
        <Card>
          <EmptyState
            icon={<PeopleIcon />}
            title="Nothing shared yet"
            description="Open a group for a trip or an event and everyone adds what they paid, or add a person to split costs with one by one."
            action={
              <div className="sheet-actions">
                <Button variant="secondary" onClick={() => setAdding(true)}>
                  Add person
                </Button>
                <Button variant="primary" onClick={() => setCreatingGroup(true)}>
                  Add group
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className={`people-page${hasSelection ? ' has-selection' : ''}`}>
          <Card className="people-sidebar people-list">
          <GroupsList groups={groups} selectedId={selectedGroup} onSelect={(id) => updateParams({ group: id, selected: null, tab: null })} />
          <PeopleList contacts={rows} balanceById={balanceById} currency={currency} selectedId={selected} onSelect={(id) => updateParams({ selected: id, group: null, tab: null })} />
          </Card>
          {selectedGroup ? (
            <GroupDetail key={selectedGroup} groupId={selectedGroup} onBack={() => updateParams({ group: null })} />
          ) : selected ? (
            <PersonDetail key={selected} contactId={selected} onBack={() => updateParams({ selected: null })} />
          ) : (
            <Card className="people-page-placeholder">
              <EmptyState icon={<PeopleIcon />} title="Pick a group or someone" description="See your balance and everything you share." />
            </Card>
          )}
        </div>
      )}
      {creatingGroup && <NewGroupSheet onClose={() => setCreatingGroup(false)} onCreated={(id) => updateParams({ group: id, selected: null })} />}
      {adding && <AddPersonSheet onClose={() => setAdding(false)} onAdded={(contact) => updateParams({ selected: contact.id })} />}
    </Page>
  )
}

interface PeopleListProps {
  contacts: Contact[]
  balanceById: Map<string, PersonSummary>
  currency: string | undefined
  selectedId: string | null
  onSelect: (contactId: string) => void
}

/** A person's line under their name: whether they're on Frugal with you. */
function personLine(contact: Contact): string | undefined {
  const link = contact.link
  if (!link) return undefined
  if (link.status === 'connected') return `On Frugal · @${link.username}`
  return link.status === 'pending' ? 'Request sent' : 'Not connected'
}

/** The People section of the Shared page's list, under the groups and laid out the same way. */
function PeopleList({ contacts, balanceById, currency, selectedId, onSelect }: PeopleListProps) {
  return (
    <section className="shared-bucket" aria-labelledby="shared-people-title">
      <h2 id="shared-people-title" className="home-bucket-label">
        People
      </h2>
      {contacts.length === 0 ? (
        <p className="shared-section-hint">Add someone to split costs with one by one, outside any group.</p>
      ) : (
        <ul className="shared-list">
          {contacts.map((contact) => (
            <li key={contact.id}>
              <SharedRow
                avatar={<PersonInitials name={contact.displayName} />}
                title={contact.displayName}
                subtitle={personLine(contact)}
                balance={currency ? { amount: balanceById.get(contact.id)?.net ?? 0, currencyCode: currency, subject: 'person' } : undefined}
                selected={contact.id === selectedId}
                onClick={() => onSelect(contact.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** The page used to be People (/people): old links, with their ?selected= or ?group=, land on Shared. */
export function PeopleRedirect() {
  const { search } = useLocation()
  return <Navigate to={`/shared${search}`} replace />
}

/** Old /people/:id links open Shared with that person selected. */
export function PersonRedirect() {
  const { contactId = '' } = useParams()
  return <Navigate to={`/shared?selected=${contactId}`} replace />
}
