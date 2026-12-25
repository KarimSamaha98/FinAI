import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, desc, eq, gt, inArray, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm'
import { format } from 'date-fns'
import {
  sharesProblem,
  userPart,
  type AcceptConnectionInput,
  type Contact,
  type ContactInvite,
  type ContactLink,
  type CreateContactInput,
  type FrugalUserMatch,
  type NotificationItem,
  type NotificationsPage,
  type LinkContactInput,
  type LinkedPaymentItem,
  type MarkNotificationsSeenInput,
  type LinkedShareItem,
  type PaymentMatch,
  type PaymentRecord,
  type RecordPaymentInput,
  type UpdatePaymentInput,
  type EntryCandidate,
  type PeopleSummary,
  type PersonShare,
  type PersonDetail,
  type PersonShareItem,
  type PersonSummary,
  type SaveSplitData,
  type SettleUpCandidate,
  type SettleUpInput,
  type SplitGroup,
  type UpdateContactInput,
} from 'shared-types'
import { DB } from '../../db/db.module.js'
import type { Db } from '../../db/client.js'
import { runInTenantContext } from '../../db/tenant-context.js'
import { accounts, categories, connectionRequests, contacts, expenseGroupEntries, expenseGroupEntryParts, expenseGroupMembers, expenseGroups, monthSplits, profiles, transactionGroupMembers, transactionShares, transactions } from '../../db/schema.js'
import { loadHomeCurrency } from '../../common/profile.js'
import { mapPostgresError } from '../../common/postgres-error.js'
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service.js'
import { ReportingQueryService } from '../reporting/reporting-query.service.js'
import { NOTIFICATIONS_PAGE_SIZE, pickUpdates } from './notifications.js'
import { roundMoney, type TransactionConversion } from '../exchange-rates/conversion.js'
import {
  balancesOf,
  contactLinks,
  contactNames,
  linkedCurrencyCodes,
  loadIncomingPayments,
  loadIncomingSplits,
  loadOwnPayments,
  loadPersonEvents,
  loadPersonShares,
  loadShares,
  sharedTransactionIds,
  toPersonShare,
  type PersonEvent,
  type TransactionRow,
} from './people-store.js'
import { canMatch, matchedPayments, shareKindFor } from './linked-shares.js'
import { fitsRecord, isRecord, paymentShareAmount, transactionAmountFor } from './payment-records.js'
import { daysBetween, LIKELY_DAYS, sameMoneyCandidates, usedTransactionIds } from '../../common/own-transactions.js'
import { openInvites, revokeOpenInvite } from './invites.service.js'

type ContactRow = typeof contacts.$inferSelect

const cents = (value: string | number) => Math.round(Number(value) * 100)
const untitled = (row: Pick<TransactionRow, 'description'>) => row.description || 'Untitled'

const SHARE_PROBLEMS = {
  zero_amount: 'There’s nothing to share: the transaction is zero',
  wrong_sign: 'Everyone needs a share above zero',
  over_total: 'The shares add up to more than the transaction',
} as const

function todayISO(): string {
  return format(new Date(), 'yyyy-MM-dd')
}


type Links = Map<string, ContactLink>

/** First page of Notifications: how many of each source to read (enough for every new update in practice). */
const NOTIFICATION_READ_LIMIT = 100

function toContact(row: ContactRow, links: Links, invites: Map<string, ContactInvite> = new Map()): Contact {
  const link = links.get(row.id) ?? null
  return { id: row.id, displayName: row.displayName, link, invite: link ? null : (invites.get(row.id) ?? null), createdAt: row.createdAt.toISOString() }
}

/** Plain link info (without the linked user id, which the API never returns). */
function publicLinks(links: Map<string, ContactLink & { linkedUserId: string }>): Links {
  return new Map([...links].map(([id, { status, username, frugalName }]) => [id, { status, username, frugalName }]))
}

/** A row of linked_share_notices(): a split or pay-back a connected user recorded with the user. */
interface ShareNoticeRow extends Record<string, unknown> {
  share_id: string
  kind: 'split' | 'payment'
  from_user_id: string
  my_contact_id: string
  amount: string
  currency_code: string
  description: string | null
  transaction_date: string | Date
  transaction_amount: string
  created_at: string | Date
}

interface FrugalUserRow extends Record<string, unknown> {
  user_id: string
  username: string
  display_name: string
}

const toMatch = (row: FrugalUserRow): FrugalUserMatch => ({ username: row.username, displayName: row.display_name })

@Injectable()
export class PeopleService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(ExchangeRatesService) private readonly exchangeRates: ExchangeRatesService,
    @Inject(ReportingQueryService) private readonly reporting: ReportingQueryService,
  ) {}

  // ── Contacts ─────────────────────────────────────────────────────────────

  async listContacts(userId: string): Promise<Contact[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [rows, links, invites] = await Promise.all([tx.select().from(contacts).orderBy(contacts.displayName), contactLinks(tx), openInvites(tx)])
      return rows.map((row) => toContact(row, publicLinks(links), invites))
    })
  }

  async createContact(userId: string, input: CreateContactInput): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      try {
        const [row] = await tx.insert(contacts).values({ userId, displayName: input.displayName.trim() }).returning()
        return toContact(row, new Map())
      } catch (error) {
        this.rethrowDuplicateName(error)
      }
    })
  }

  async updateContact(userId: string, id: string, input: UpdateContactInput): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      try {
        const [row] = await tx.update(contacts).set({ displayName: input.displayName.trim() }).where(eq(contacts.id, id)).returning()
        if (!row) throw new NotFoundException('Person not found')
        return toContact(row, publicLinks(await contactLinks(tx)))
      } catch (error) {
        this.rethrowDuplicateName(error)
      }
    })
  }

  async deleteContact(userId: string, id: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [share] = await tx.select({ id: transactionShares.id }).from(transactionShares).where(eq(transactionShares.contactId, id)).limit(1)
      if (share) throw new ConflictException('This person still has a share in a transaction. Take them off it first.')
      const [linked] = await tx.select({ linkedUserId: contacts.linkedUserId }).from(contacts).where(eq(contacts.id, id))
      // Removing a linked person withdraws a request still waiting on them.
      if (linked?.linkedUserId) await this.cancelSentRequests(tx, userId, linked.linkedUserId)
      const [row] = await tx.delete(contacts).where(eq(contacts.id, id)).returning()
      if (!row) throw new NotFoundException('Person not found')
    })
  }

  // ── Connected people (another Frugal user as a person) ───────────────
  //
  // Each user only writes their own rows: linking sets the user's contact's
  // linked_user_id and sends a connection request; the other user accepts by
  // linking one of *their* people back. Connected = both sides link each
  // other. See docs/linked-people.md.

  /** Frugal users matching an exact email or a username prefix (never the user, never emails). */
  async searchUsers(userId: string, query: string): Promise<FrugalUserMatch[]> {
    const q = query.trim()
    if (q.replace(/^@/, '').length < 2) return []
    return runInTenantContext(this.db, userId, async (tx) => (await this.search(tx, q)).map(toMatch))
  }

  /**
   * Adds a Frugal user (picked from search, by username) as a person and
   * asks them to connect. Usable straight away; in sync once they accept.
   * The name defaults to their Frugal name (numbered if it's taken).
   */
  async addLinkedContact(userId: string, input: LinkContactInput): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const other = await this.requireUser(tx, input.username)
      await this.requireNotLinkedYet(tx, other.user_id)
      const displayName = input.displayName?.trim() || (await this.freeName(tx, other.display_name))
      try {
        const [row] = await tx.insert(contacts).values({ userId, displayName, linkedUserId: other.user_id }).returning()
        await this.askToConnect(tx, userId, row.id, other.user_id)
        return toContact(row, publicLinks(await contactLinks(tx)))
      } catch (error) {
        this.rethrowDuplicateName(error)
      }
    })
  }

  /**
   * Links an existing person to a Frugal user and asks them to connect. Once
   * they accept, they see the splits the user shared with this person.
   */
  async linkContact(userId: string, contactId: string, input: LinkContactInput): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const contact = await this.requireContact(tx, contactId)
      if (contact.linkedUserId) throw new ConflictException('This person is already linked to a Frugal account. Unlink them first.')
      const other = await this.requireUser(tx, input.username)
      await this.requireNotLinkedYet(tx, other.user_id)
      const [row] = await tx.update(contacts).set({ linkedUserId: other.user_id }).where(eq(contacts.id, contactId)).returning()
      // They're found on Frugal: the invite link for this person is no longer needed.
      await revokeOpenInvite(tx, contactId)
      await this.askToConnect(tx, userId, contactId, other.user_id)
      return toContact(row, publicLinks(await contactLinks(tx)))
    })
  }

  /**
   * Unlinks a person on the user's side: they become a plain name again,
   * keeping the user's shares; a request still waiting is withdrawn. The other
   * user's person for them stays, shown as disconnected.
   */
  async unlinkContact(userId: string, contactId: string): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const contact = await this.requireContact(tx, contactId)
      if (!contact.linkedUserId) throw new BadRequestException('This person isn’t linked to a Frugal account')
      await this.cancelSentRequests(tx, userId, contact.linkedUserId)
      const [row] = await tx.update(contacts).set({ linkedUserId: null }).where(eq(contacts.id, contactId)).returning()
      return toContact(row, new Map())
    })
  }

  /**
   * Requests to answer (until answered), and updates: requests the user
   * accepted, answers to the user's own requests, and splits and pay-backs connected users recorded with
   * them. An update is new (`seen: false`) when it happened after the user's
   * watermark (`profiles.notifications_seen_at`).
   *
   * First page (no `before`): requests, then every new update and seen ones
   * up to a page in all (`pickUpdates`). Older pages ("Show more"): the next
   * page of updates strictly older than `before`, no requests. Nothing is
   * stored: everything is read from live rows, so the whole history is there.
   */
  async notifications(userId: string, before?: Date): Promise<NotificationsPage> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const [profile] = await tx.select({ seenAt: profiles.notificationsSeenAt }).from(profiles).where(eq(profiles.id, userId))
      const seenAt = profile?.seenAt ?? new Date()
      const update = (at: Date) => ({ at: at.toISOString(), seen: at <= seenAt })

      const people = new Map<string, FrugalUserMatch | null>()
      const who = async (otherUserId: string) => {
        if (!people.has(otherUserId)) people.set(otherUserId, await this.profileOf(tx, otherUserId))
        return people.get(otherUserId) ?? null
      }

      // Older pages read one more than a page per source, to know there's more.
      const readLimit = before ? NOTIFICATIONS_PAGE_SIZE + 1 : NOTIFICATION_READ_LIMIT
      const olderThan = (column: typeof connectionRequests.respondedAt) => (before ? lt(column, before) : undefined)

      const items: (NotificationItem & { sortAt: string })[] = []
      const incoming = before
        ? []
        : await tx
            .select()
            .from(connectionRequests)
            .where(and(eq(connectionRequests.toUserId, userId), eq(connectionRequests.status, 'pending')))
      for (const r of incoming) {
        const from = await who(r.fromUserId)
        if (from) items.push({ kind: 'connection_request', requestId: r.id, from, createdAt: r.createdAt.toISOString(), sortAt: r.createdAt.toISOString() })
      }

      // Requests the user accepted stay, as "You're now connected with …":
      // seen already (they did it), opening that person while still linked.
      // Declined ones just go (a later request from them is a fresh one).
      const accepted = await tx
        .select()
        .from(connectionRequests)
        .where(and(eq(connectionRequests.toUserId, userId), eq(connectionRequests.status, 'accepted'), olderThan(connectionRequests.respondedAt)))
        .orderBy(desc(connectionRequests.respondedAt))
        .limit(readLimit)
      const contactByUser = new Map(
        (await tx.select({ id: contacts.id, linkedUserId: contacts.linkedUserId }).from(contacts)).filter((c) => c.linkedUserId).map((c) => [c.linkedUserId!, c.id]),
      )
      for (const r of accepted) {
        const from = await who(r.fromUserId)
        const at = (r.respondedAt ?? r.createdAt).toISOString()
        if (from) items.push({ kind: 'connection_accepted_by_you', requestId: r.id, from, contactId: contactByUser.get(r.fromUserId) ?? null, at, seen: true, sortAt: at })
      }

      const answered = await tx
        .select()
        .from(connectionRequests)
        .where(and(eq(connectionRequests.fromUserId, userId), inArray(connectionRequests.status, ['accepted', 'declined']), olderThan(connectionRequests.respondedAt)))
        .orderBy(desc(connectionRequests.respondedAt))
        .limit(readLimit)
      for (const r of answered) {
        const to = await who(r.toUserId)
        const at = r.respondedAt ?? r.createdAt
        if (to) items.push({ kind: 'connection_answer', requestId: r.id, to, accepted: r.status === 'accepted', viaInvite: r.viaInvite, ...update(at), sortAt: at.toISOString() })
      }

      const notices = [...(await tx.execute<ShareNoticeRow>(sql`select * from linked_share_notices(${readLimit}::integer, ${before ? before.toISOString() : null}::timestamptz)`))]
      for (const n of notices) {
        const from = await who(n.from_user_id)
        if (!from) continue
        const at = new Date(n.created_at)
        const common = {
          shareId: n.share_id,
          from,
          contactId: n.my_contact_id,
          description: n.description || 'Untitled',
          date: typeof n.transaction_date === 'string' ? n.transaction_date : format(n.transaction_date, 'yyyy-MM-dd'),
          currencyCode: n.currency_code,
          amount: Math.abs(roundMoney(Number(n.amount))),
          ...update(at),
          sortAt: at.toISOString(),
        }
        if (n.kind === 'split') items.push({ kind: 'shared_with_you', ...common, total: Math.abs(roundMoney(Number(n.transaction_amount))) })
        else items.push({ kind: 'paid_you_back', ...common })
      }

      items.push(...(await this.groupNotices(tx, userId, seenAt, readLimit, before)))

      items.sort((a, b) => b.sortAt.localeCompare(a.sortAt))
      const requests = items.filter((i) => i.kind === 'connection_request')
      const updates = items.filter((i) => i.kind !== 'connection_request')
      const { listed, hasMore } = pickUpdates(updates, !!before)
      return { items: [...requests, ...listed].map(({ sortAt: _sortAt, ...item }) => item), hasMore }
    })
  }

  /**
   * Group activity for Notifications, from other members (newest first, at
   * most `limit`, older than `before` when given): someone added the user to
   * a group, recorded a cost the user paid or has a part in, or recorded a
   * payment to the user. Edits don't notify; a deleted entry takes its notice
   * with it. Read in the user's tenant context: RLS lets a Frugal member read
   * everything in their groups. Names are what the group calls each member.
   */
  private async groupNotices(tx: Db, userId: string, seenAt: Date, limit: number, before?: Date): Promise<(NotificationItem & { sortAt: string })[]> {
    const mine = await tx.select({ id: expenseGroupMembers.id, groupId: expenseGroupMembers.groupId, addedBy: expenseGroupMembers.addedBy, createdAt: expenseGroupMembers.createdAt }).from(expenseGroupMembers).where(eq(expenseGroupMembers.userId, userId))
    if (mine.length === 0) return []
    const groupIds = [...new Set(mine.map((m) => m.groupId))]
    const myMemberIds = mine.map((m) => m.id)
    const groups = new Map((await tx.select({ id: expenseGroups.id, name: expenseGroups.name }).from(expenseGroups).where(inArray(expenseGroups.id, groupIds))).map((g) => [g.id, g.name]))
    // What each group calls each Frugal user in it.
    const names = new Map<string, string>()
    for (const m of await tx.select({ groupId: expenseGroupMembers.groupId, userId: expenseGroupMembers.userId, displayName: expenseGroupMembers.displayName }).from(expenseGroupMembers).where(inArray(expenseGroupMembers.groupId, groupIds))) {
      if (m.userId) names.set(`${m.groupId}:${m.userId}`, m.displayName)
    }
    const nameIn = (groupId: string, otherUserId: string) => names.get(`${groupId}:${otherUserId}`) ?? 'Someone'
    const update = (at: Date) => ({ at: at.toISOString(), seen: at <= seenAt, sortAt: at.toISOString() })
    const out: (NotificationItem & { sortAt: string })[] = []

    for (const m of mine) {
      if (!m.addedBy || m.addedBy === userId || (before && m.createdAt >= before)) continue
      out.push({ kind: 'group_added_you', memberId: m.id, groupId: m.groupId, groupName: groups.get(m.groupId) ?? 'a group', by: nameIn(m.groupId, m.addedBy), ...update(m.createdAt) })
    }

    // The user is in it: a cost they paid or have a part in; a payment they receive (their part).
    const hasMyPart = sql`exists (select 1 from ${expenseGroupEntryParts} p where p.entry_id = ${expenseGroupEntries.id} and p.member_id in ${myMemberIds})`
    const entries = await tx
      .select()
      .from(expenseGroupEntries)
      .where(
        and(
          inArray(expenseGroupEntries.groupId, groupIds),
          ne(expenseGroupEntries.recordedBy, userId),
          before ? lt(expenseGroupEntries.createdAt, before) : undefined,
          or(and(eq(expenseGroupEntries.kind, 'cost'), or(inArray(expenseGroupEntries.paidBy, myMemberIds), hasMyPart)), and(eq(expenseGroupEntries.kind, 'payment'), hasMyPart)),
        ),
      )
      .orderBy(desc(expenseGroupEntries.createdAt))
      .limit(limit)
    for (const e of entries) {
      out.push({
        kind: 'group_entry',
        entryId: e.id,
        groupId: e.groupId,
        groupName: groups.get(e.groupId) ?? 'a group',
        by: e.recordedBy ? nameIn(e.groupId, e.recordedBy) : 'Someone',
        entryKind: e.kind,
        description: e.description || 'Untitled',
        currencyCode: e.currencyCode,
        amount: Math.abs(roundMoney(Number(e.amount))),
        ...update(e.createdAt),
      })
    }
    return out
  }

  /**
   * The user opened Notifications: updates up to `upTo` (the newest one
   * shown; now if not given, never later) are seen. Never moves back.
   */
  async markNotificationsSeen(userId: string, input: MarkNotificationsSeenInput): Promise<void> {
    const now = new Date()
    // +1 ms: timestamps reach the web in milliseconds, the database keeps microseconds.
    const asked = input.upTo ? new Date(new Date(input.upTo).getTime() + 1) : now
    const upTo = asked < now ? asked : now
    return runInTenantContext(this.db, userId, async (tx) => {
      await tx
        .update(profiles)
        .set({ notificationsSeenAt: sql`greatest(${profiles.notificationsSeenAt}, ${upTo.toISOString()}::timestamptz)` })
        .where(eq(profiles.id, userId))
    })
  }

  /**
   * Accepts a request: links one of the user's people to the sender (an
   * existing, unlinked one, or a new one named after them), which connects
   * the two. Returns that person.
   */
  async acceptRequest(userId: string, requestId: string, input: AcceptConnectionInput): Promise<Contact> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const request = await this.requirePendingRequestTo(tx, userId, requestId)
      const other = request.fromUserId
      let [row] = await tx.select().from(contacts).where(eq(contacts.linkedUserId, other))
      if (!row && input.contactId) {
        const contact = await this.requireContact(tx, input.contactId)
        if (contact.linkedUserId) throw new ConflictException('That person is already linked to a Frugal account')
        ;[row] = await tx.update(contacts).set({ linkedUserId: other }).where(eq(contacts.id, contact.id)).returning()
        await revokeOpenInvite(tx, contact.id)
      }
      if (!row) {
        const profile = await this.profileOf(tx, other)
        const displayName = input.displayName?.trim() || (await this.freeName(tx, profile?.displayName ?? 'Frugal user'))
        try {
          ;[row] = await tx.insert(contacts).values({ userId, displayName, linkedUserId: other }).returning()
        } catch (error) {
          this.rethrowDuplicateName(error)
        }
      }
      await tx.update(connectionRequests).set({ status: 'accepted', respondedAt: new Date() }).where(eq(connectionRequests.id, request.id))
      return toContact(row, publicLinks(await contactLinks(tx)))
    })
  }

  async declineRequest(userId: string, requestId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const request = await this.requirePendingRequestTo(tx, userId, requestId)
      await tx.update(connectionRequests).set({ status: 'declined', respondedAt: new Date() }).where(eq(connectionRequests.id, request.id))
    })
  }

  /**
   * After linking the user's contact to `otherUserId`: if they already asked
   * the user, that request is accepted; if they already link back, it's
   * connected; otherwise a request is sent (unless one is waiting already).
   */
  private async askToConnect(tx: Db, userId: string, contactId: string, otherUserId: string): Promise<void> {
    const [theirs] = await tx
      .select({ id: connectionRequests.id })
      .from(connectionRequests)
      .where(and(eq(connectionRequests.fromUserId, otherUserId), eq(connectionRequests.toUserId, userId), eq(connectionRequests.status, 'pending')))
    if (theirs) {
      await tx.update(connectionRequests).set({ status: 'accepted', respondedAt: new Date() }).where(eq(connectionRequests.id, theirs.id))
      return
    }
    if ((await contactLinks(tx)).get(contactId)?.status === 'connected') return
    const [waiting] = await tx
      .select({ id: connectionRequests.id })
      .from(connectionRequests)
      .where(and(eq(connectionRequests.fromUserId, userId), eq(connectionRequests.toUserId, otherUserId), eq(connectionRequests.status, 'pending')))
    if (!waiting) await tx.insert(connectionRequests).values({ fromUserId: userId, toUserId: otherUserId })
  }

  private async cancelSentRequests(tx: Db, userId: string, otherUserId: string): Promise<void> {
    await tx
      .update(connectionRequests)
      .set({ status: 'cancelled' })
      .where(and(eq(connectionRequests.fromUserId, userId), eq(connectionRequests.toUserId, otherUserId), eq(connectionRequests.status, 'pending')))
  }

  private async requirePendingRequestTo(tx: Db, userId: string, requestId: string) {
    const [request] = await tx
      .select()
      .from(connectionRequests)
      .where(and(eq(connectionRequests.id, requestId), eq(connectionRequests.toUserId, userId), eq(connectionRequests.status, 'pending')))
    if (!request) throw new NotFoundException('This request isn’t waiting for an answer anymore')
    return request
  }

  private async search(tx: Db, query: string): Promise<FrugalUserRow[]> {
    return [...(await tx.execute<FrugalUserRow>(sql`select * from search_frugal_users(${query})`))]
  }

  /** The Frugal user with exactly this username (as picked from search). */
  private async requireUser(tx: Db, username: string): Promise<FrugalUserRow> {
    const handle = username.trim().replace(/^@/, '').toLowerCase()
    const other = (await this.search(tx, handle)).find((u) => u.username === handle)
    if (!other) throw new NotFoundException('No one on Frugal has that username (and it can’t be yours)')
    return other
  }

  /** Name and username of a user the caller has a request or link with (null otherwise). */
  private async profileOf(tx: Db, otherUserId: string): Promise<FrugalUserMatch | null> {
    const [row] = [...(await tx.execute<FrugalUserRow>(sql`select * from frugal_public_profile(${otherUserId}::uuid)`))]
    return row ? toMatch(row) : null
  }

  private async requireNotLinkedYet(tx: Db, otherUserId: string): Promise<void> {
    const [existing] = await tx.select({ displayName: contacts.displayName }).from(contacts).where(eq(contacts.linkedUserId, otherUserId))
    if (existing) throw new ConflictException(`They’re already in your people as ${existing.displayName}`)
  }

  /** `name`, or `name 2`, `name 3`… — the first the user doesn't have yet. */
  private async freeName(tx: Db, name: string): Promise<string> {
    const taken = new Set((await tx.select({ displayName: contacts.displayName }).from(contacts)).map((c) => c.displayName.toLowerCase()))
    let candidate = name
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${name} ${n}`
    return candidate
  }

  private rethrowDuplicateName(error: unknown): never {
    if (typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505') {
      throw new ConflictException('You already have someone with that name')
    }
    mapPostgresError(error)
  }

  // ── Balances ─────────────────────────────────────────────────────────────

  /** Everyone with an open balance, netted in the home currency, largest first (Home's People card). */
  async people(userId: string): Promise<PeopleSummary> {
    const homeCurrencyCode = await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const [contactRows, events, links] = await Promise.all([tx.select().from(contacts), loadPersonEvents(tx), contactLinks(tx)])
      const people: PersonSummary[] = []
      for (const contact of contactRows) {
        const summary = await this.summarize(contact, events.filter((e) => e.contactId === contact.id), homeCurrencyCode, publicLinks(links))
        if (summary.balances.length > 0) people.push(summary)
      }
      people.sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.contact.displayName.localeCompare(b.contact.displayName))
      return { homeCurrencyCode, people }
    })
  }

  /**
   * One person: their balance, every share they have, and every transaction
   * with them in full (the expenses shared with them and the payments that
   * paid them back), newest first.
   */
  async person(userId: string, contactId: string): Promise<PersonDetail> {
    const homeCurrencyCode = await this.warm(userId)
    const { summary, shares, linkedShares, linkedPayments } = await runInTenantContext(this.db, userId, async (tx) => {
      const contact = await this.requireContact(tx, contactId)
      const links = publicLinks(await contactLinks(tx))
      const summary = await this.summarize(contact, await loadPersonEvents(tx, contactId), homeCurrencyCode, links)
      return { summary, ...(await this.personShares(tx, contactId, links.get(contactId)?.status === 'connected')) }
    })
    const transactionIds = [...new Set(shares.flatMap((s) => (s.transactionId ? [s.transactionId] : [])))]
    const transactions = await this.reporting.listDisplayRows(userId, { transactionIds }, 'nominal')
    return { summary, shares, linkedShares, linkedPayments, transactions }
  }

  /**
   * The user's shares with this person (each payment's match status when
   * connected), and (when connected) their splits and unmatched payments with
   * the user, each newest first.
   */
  private async personShares(
    tx: Db,
    contactId: string,
    connected: boolean,
  ): Promise<{ shares: PersonShareItem[]; linkedShares: LinkedShareItem[]; linkedPayments: LinkedPaymentItem[] }> {
    const names = await contactNames(tx)
    const incoming = (await loadIncomingSplits(tx)).filter((i) => i.myContactId === contactId)
    const [payments, ownPayments] = await Promise.all([loadIncomingPayments(tx), loadOwnPayments(tx)])
    const matched = matchedPayments(payments, ownPayments)
    const byNewest = <T extends { date: string; description: string }>(a: T, b: T) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description)
    const shares = (await loadPersonShares(tx, { contactId }))
      .map((loaded) => ({
        ...toPersonShare(loaded, names),
        transactionId: loaded.transaction?.id ?? null,
        date: loaded.date,
        description: loaded.description || (loaded.share.kind === 'payment' ? 'Payment' : 'Untitled'),
        currencyCode: loaded.currencyCode,
        kind: loaded.share.kind,
        match: connected && loaded.share.kind === 'payment' ? (matched.mine.has(loaded.share.id) ? ('matched' as const) : ('recorded' as const)) : null,
      }))
      .map(({ contactId: _c, contactName: _n, ...item }) => item)
      .sort(byNewest)
    const linkedShares = incoming
      .map((i) => ({
        shareId: i.shareId,
        date: i.date,
        description: i.description || 'Untitled',
        currencyCode: i.currencyCode,
        transactionAmount: i.transactionAmount,
        amount: -Math.round(i.amount * 100) / 100,
        categoryName: i.categoryName,
        categoryIcon: i.categoryIcon,
        payerPart: Math.abs(Math.round(i.payerPart * 100) / 100),
        othersPart: Math.abs(Math.round(i.othersPart * 100) / 100),
      }))
      .sort(byNewest)
    const linkedPayments = payments
      .filter((p) => p.myContactId === contactId && !matched.theirs.has(p.shareId))
      .map((p) => ({
        shareId: p.shareId,
        date: p.date,
        description: p.description || 'Untitled',
        currencyCode: p.currencyCode,
        transactionAmount: p.transactionAmount,
        amount: -Math.round(p.amount * 100) / 100,
        categoryName: p.categoryName,
        categoryIcon: p.categoryIcon,
      }))
      .sort(byNewest)
    return { shares, linkedShares, linkedPayments }
  }

  // ── Sharing a transaction ────────────────────────────────────────────────

  /** A transaction and the people it's shared with, as a group (no shares: not shared yet). */
  async split(userId: string, transactionId: string): Promise<SplitGroup> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      return this.readSplit(tx, transaction)
    })
  }

  /**
   * Replaces the people a transaction is shared with, in one write. Each
   * share is signed like a balance, the opposite way from the transaction:
   * on money out, what that person owes the user (+); on money in, what they
   * paid the user back (−). Together they fit inside it. No shares: the
   * transaction isn't shared.
   */
  async saveSplit(userId: string, transactionId: string, input: SaveSplitData): Promise<SplitGroup> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      await this.writeShares(tx, userId, transaction, input.shares, input.kind, input.counterpartShareId)
      return this.readSplit(tx, transaction)
    })
  }

  /** Validates and writes a transaction's shares (amounts are magnitudes), keeping each person's row. */
  private async writeShares(
    tx: Db,
    userId: string,
    transaction: TransactionRow,
    input: { contactId: string; amount: number }[],
    kind?: 'split' | 'payment',
    counterpartShareId?: string,
  ): Promise<void> {
    const amount = Number(transaction.amount)
    const sign = amount < 0 ? 1 : -1
    const shares = input.map((s) => ({ ...s, amount: (sign * cents(s.amount)) / 100 }))
    const contactIds = shares.map((s) => s.contactId)
    if (new Set(contactIds).size !== contactIds.length) throw new BadRequestException('Each person can only be in once')
    if (contactIds.length) {
      const found = await tx.select({ id: contacts.id }).from(contacts).where(inArray(contacts.id, contactIds))
      if (found.length !== contactIds.length) throw new BadRequestException('Person not found')
    }
    const problem = sharesProblem(amount, shares.map((s) => s.amount))
    if (problem) throw new BadRequestException(SHARE_PROBLEMS[problem])
    // Paying someone back is one person and the whole amount, like being paid back.
    if (kind === 'payment' && amount < 0 && (shares.length !== 1 || cents(shares[0].amount) !== -cents(amount))) {
      throw new BadRequestException('Paying someone back is the whole amount, to one person')
    }
    if (shares.length) await this.requireShareable(tx, transaction)
    if (counterpartShareId) await this.requireMatchable(tx, transaction, shares, kind, counterpartShareId)

    const existing = await tx.select().from(transactionShares).where(eq(transactionShares.transactionId, transaction.id))
    // Linked to a payment recorded in Shared: that payment owns it (unlink it there; it isn't a share to replace).
    if (existing.some((e) => isRecord(e))) {
      throw new ConflictException('This transaction is linked to a payment in Shared. Open the payment to unlink it first.')
    }
    const removed = existing.filter((e) => !contactIds.includes(e.contactId)).map((e) => e.id)
    if (removed.length) await tx.delete(transactionShares).where(inArray(transactionShares.id, removed))
    // A split (money out) syncs to a connected person; a payment stays in the user's books.
    // An edited share keeps its kind (a settle-up stays a payment).
    for (const s of shares) {
      const kept = existing.find((e) => e.contactId === s.contactId)
      // Matching (counterpartShareId) only ever sets the link; editing a payment keeps its match.
      const match = counterpartShareId ? { counterpartShareId } : {}
      if (kept)
        await tx
          .update(transactionShares)
          .set({ amount: String(s.amount), ...(kind ? { kind: shareKindFor(amount, kind) } : {}), ...match })
          .where(eq(transactionShares.id, kept.id))
      else
        await tx
          .insert(transactionShares)
          .values({ userId, transactionId: transaction.id, contactId: s.contactId, amount: String(s.amount), kind: shareKindFor(amount, kind), ...match })
    }
  }

  private async readSplit(tx: Db, transaction: TransactionRow): Promise<SplitGroup> {
    const names = await contactNames(tx)
    const shares = (await loadShares(tx, { transactionIds: [transaction.id] })).map((l) => toPersonShare(l, names)).sort((a, b) => a.contactName.localeCompare(b.contactName))
    const amount = Number(transaction.amount)
    return {
      transaction: {
        id: transaction.id,
        date: transaction.date,
        description: transaction.description,
        amount,
        currencyCode: transaction.currencyCode,
        accountId: transaction.accountId,
        categoryId: transaction.categoryId,
      },
      myShare: userPart(amount, shares),
      shares,
      payback: await this.paybackSides(tx, shares),
    }
  }

  /** For a payback (one payment share): is the person connected, and their matched record of the same money. */
  private async paybackSides(tx: Db, shares: PersonShare[]): Promise<SplitGroup['payback']> {
    if (shares.length !== 1 || shares[0].kind !== 'payment') return null
    const share = shares[0]
    if ((await contactLinks(tx)).get(share.contactId)?.status !== 'connected') return { connected: false, theirs: null }
    const [payments, [own]] = await Promise.all([
      loadIncomingPayments(tx),
      tx.select({ counterpartShareId: transactionShares.counterpartShareId }).from(transactionShares).where(eq(transactionShares.id, share.shareId)),
    ])
    // Matched either way: the user's share points at theirs, or theirs at the user's.
    const theirs = payments.find((p) => p.myContactId === share.contactId && (p.shareId === own?.counterpartShareId || p.counterpartShareId === share.shareId))
    return {
      connected: true,
      theirs: theirs ? { date: theirs.date, description: theirs.description || 'Untitled', transactionAmount: theirs.transactionAmount } : null,
    }
  }

  // ── Settle up ────────────────────────────────────────────────────────────

  /**
   * Settles up with a person: the money that moved (money in when they owe
   * the user, money out when the user owes them) is shared wholly with them.
   * - match: an existing transaction;
   * - new: a new transaction on an account.
   */
  async settleUp(userId: string, contactId: string, input: SettleUpInput): Promise<void> {
    if (input.method === 'match') {
      return runInTenantContext(this.db, userId, async (tx) => {
        const direction = await this.settleDirection(tx, userId, contactId, input.theyPaid)
        const transaction = await this.requireTransaction(tx, input.transactionId)
        if (!transaction.accountId) throw new BadRequestException('That transaction isn’t on one of your accounts')
        if (Math.sign(Number(transaction.amount)) !== direction) throw new BadRequestException(direction > 0 ? 'Pick money you received' : 'Pick money you paid out')
        if ((await sharedTransactionIds(tx, [transaction.id])).size) throw new ConflictException('That transaction is already shared with people')
        await this.writeShares(tx, userId, transaction, [{ contactId, amount: Math.abs(Number(transaction.amount)) }], 'payment')
      })
    }

    const { homeCurrencyCode, account, direction } = await runInTenantContext(this.db, userId, async (tx) => {
      const [account] = await tx.select().from(accounts).where(eq(accounts.id, input.accountId))
      if (!account || account.isArchived) throw new NotFoundException('Account not found')
      // RLS scopes this to the user's own categories (a foreign key check alone wouldn't).
      if (input.categoryId) {
        const [category] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.id, input.categoryId))
        if (!category) throw new NotFoundException('Category not found')
      }
      return { homeCurrencyCode: await loadHomeCurrency(tx, userId), account, direction: await this.settleDirection(tx, userId, contactId, input.theyPaid) }
    })
    const amount = (direction * cents(input.amount)) / 100
    // Rates are fetched outside the tenant transaction.
    const conversion = await this.exchangeRates.conversionFor({ amount, currencyCode: account.currencyCode, homeCurrencyCode, date: input.date })
    return runInTenantContext(this.db, userId, async (tx) => {
      const [transaction] = await tx
        .insert(transactions)
        .values({
          userId,
          date: input.date,
          amount: String(amount),
          currencyCode: account.currencyCode,
          description: input.description,
          categoryId: input.categoryId ?? null,
          accountId: account.id,
          sourceType: 'manual',
          ...conversionColumns(conversion),
        })
        .returning()
      await this.writeShares(tx, userId, transaction, [{ contactId, amount: Math.abs(amount) }], 'payment')
    })
  }

  /**
   * Transactions that could settle up with this person: money in when they
   * owe the user, money out when the user owes them, in a currency they have
   * a balance in; from an account, not dated in the future, not shared,
   * linked or month-split. Newest first.
   */
  async settleUpCandidates(userId: string, contactId: string, theyPaid?: boolean): Promise<SettleUpCandidate[]> {
    await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const direction = await this.settleDirection(tx, userId, contactId, theyPaid)
      const currencies = [...balancesOf(await loadPersonEvents(tx, contactId))].filter(([, c]) => Math.sign(c) === direction).map(([code]) => code)
      // Paying the other way round from the balance (or with nothing owed): any currency.
      if (currencies.length === 0 && theyPaid === undefined) return []
      const excluded = await usedTransactionIds(tx)
      const rows = await tx
        .select({ transaction: transactions, accountName: accounts.name })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .where(
          and(
            direction > 0 ? gt(transactions.amount, '0') : lt(transactions.amount, '0'),
            currencies.length ? inArray(transactions.currencyCode, currencies) : undefined,
            lte(transactions.date, todayISO()),
            excluded.length ? notInArray(transactions.id, excluded) : undefined,
          ),
        )
        .orderBy(desc(transactions.date), desc(transactions.createdAt))
        .limit(300)
      return rows.map(({ transaction, accountName }) => ({
        id: transaction.id,
        date: transaction.date,
        description: transaction.description,
        amount: Number(transaction.amount),
        currencyCode: transaction.currencyCode,
        accountId: transaction.accountId,
        accountName,
      }))
    })
  }

  // ── Matching reimbursements (connected people) ──────────────────────────
  //
  // A connected person's reimbursements count in the balance on their own.
  // When the user records the same money (their side of it), the two are
  // matched — the user's share points at theirs — and count once.

  /**
   * Connected people's unmatched reimbursements that are the same money as
   * this transaction of the user's (same currency and amount, the other side
   * of it), across everyone, closest in date first; likely when within a
   * week. The pay-back flow uses it to list who recorded this payment.
   */
  async openPayments(userId: string, transactionId: string): Promise<PaymentMatch[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      const mine = { amount: -Number(transaction.amount), currencyCode: transaction.currencyCode }
      const [payments, ownPayments, ownHere] = await Promise.all([
        loadIncomingPayments(tx),
        loadOwnPayments(tx),
        tx.select({ id: transactionShares.id }).from(transactionShares).where(eq(transactionShares.transactionId, transaction.id)),
      ])
      // Matches made by this transaction's own share don't count against it (re-opening it lists its match again).
      const matched = matchedPayments(
        payments,
        ownPayments.filter((o) => !ownHere.some((h) => h.id === o.shareId)),
      )
      const theirs = payments
        .filter((p) => canMatch(mine, p, matched.theirs.has(p.shareId)))
        .map((p) => ({
          shareId: p.shareId,
          contactId: p.myContactId,
          date: p.date,
          description: p.description || 'Untitled',
          currencyCode: p.currencyCode,
          transactionAmount: p.transactionAmount,
          mine: false,
        }))
      // The user's own payments recorded in Shared, not linked yet, that this transaction could be.
      const records = (await loadPersonShares(tx))
        .filter((r) => r.share.kind === 'payment' && r.transaction === null && fitsRecord({ amount: r.share.amount, currencyCode: r.currencyCode }, transaction))
        .map((r) => ({
          shareId: r.share.id,
          contactId: r.share.contactId,
          date: r.date,
          description: r.description || 'Payment',
          currencyCode: r.currencyCode,
          transactionAmount: transactionAmountFor(r.share.amount),
          mine: true,
        }))
      return [...records, ...theirs]
        .map((p) => ({ ...p, days: daysBetween(p.date, transaction.date) }))
        .sort((a, b) => a.days - b.days || Number(b.mine) - Number(a.mine))
        .map(({ days, ...p }) => ({ ...p, likely: days <= LIKELY_DAYS }))
    })
  }

  /**
   * The user's transactions that could be their side of this reimbursement of
   * the person's: same currency and amount, the other direction (their money
   * out is the user's money in), on an account, not shared, linked or split.
   * Closest in date first.
   */
  async paymentCandidates(userId: string, contactId: string, shareId: string): Promise<EntryCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireContact(tx, contactId)
      const payment = (await loadIncomingPayments(tx)).find((p) => p.shareId === shareId && p.myContactId === contactId)
      if (!payment) throw new NotFoundException('That payment isn’t there anymore')
      // Their share is signed like their balance; the user's side of the same money is a transaction of that amount.
      return sameMoneyCandidates(tx, { amount: payment.amount, currencyCode: payment.currencyCode, date: payment.date })
    })
  }

  // ── Payments recorded in Shared ──────────────────────────────────────────
  //
  // A payment with a person can be its own record (date, currency and
  // description on the share), like a group payment: the user's transaction
  // is linked to it then or later, and unlinking keeps the payment.

  /** Records a payment with a person; linked to the user's transaction straight away when one is given. */
  async recordPayment(userId: string, contactId: string, input: RecordPaymentInput): Promise<PaymentRecord> {
    await this.warm(userId)
    const shareId = await runInTenantContext(this.db, userId, async (tx) => {
      await this.requireContact(tx, contactId)
      const [row] = await tx
        .insert(transactionShares)
        .values({
          userId,
          contactId,
          kind: 'payment',
          amount: String(paymentShareAmount(input.theyPaid, input.amount)),
          date: input.date,
          currencyCode: input.currencyCode,
          description: input.description ?? '',
        })
        .returning({ id: transactionShares.id })
        .catch(mapPostgresError)
      if (input.transactionId) await this.linkRecord(tx, row.id, input.transactionId)
      return row.id
    })
    return this.paymentRecord(userId, shareId)
  }

  /** One payment with a person (recorded in Shared or made from a transaction), for its view. */
  async paymentRecord(userId: string, shareId: string): Promise<PaymentRecord> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const loaded = await this.requirePayment(tx, shareId)
      const names = await contactNames(tx)
      const accountName = loaded.transaction?.accountId
        ? ((await tx.select({ name: accounts.name }).from(accounts).where(eq(accounts.id, loaded.transaction.accountId)))[0]?.name ?? null)
        : null
      const sides = await this.paybackSides(tx, [toPersonShare(loaded, names)])
      return {
        shareId: loaded.share.id,
        contactId: loaded.share.contactId,
        contactName: names.get(loaded.share.contactId) ?? 'Someone',
        theyPaid: Number(loaded.share.amount) < 0,
        amount: Math.abs(Number(loaded.share.amount)),
        currencyCode: loaded.currencyCode,
        date: loaded.date,
        description: loaded.description || 'Payment',
        record: isRecord(loaded.share),
        transaction: loaded.transaction
          ? { id: loaded.transaction.id, date: loaded.transaction.date, description: untitled(loaded.transaction), accountName }
          : null,
        connected: sides?.connected ?? false,
        theirs: sides?.theirs ?? null,
      }
    })
  }

  /** Edits a payment recorded in Shared. Who paid, amount and currency can't change while a transaction is linked. */
  async updatePayment(userId: string, shareId: string, input: UpdatePaymentInput): Promise<PaymentRecord> {
    await runInTenantContext(this.db, userId, async (tx) => {
      const loaded = await this.requirePayment(tx, shareId)
      if (!isRecord(loaded.share)) throw new BadRequestException('This payment is a transaction. Edit the transaction instead.')
      const current = Number(loaded.share.amount)
      const amount = paymentShareAmount(input.theyPaid ?? current < 0, input.amount ?? Math.abs(current))
      const currencyCode = input.currencyCode ?? loaded.currencyCode
      if (loaded.transaction && (cents(amount) !== cents(current) || currencyCode !== loaded.currencyCode)) {
        throw new ConflictException('Your transaction is linked to it. Unlink it before changing who paid, the amount or the currency.')
      }
      await tx
        .update(transactionShares)
        .set({ amount: String(amount), currencyCode, date: input.date ?? loaded.date, description: input.description ?? loaded.share.description })
        .where(eq(transactionShares.id, shareId))
        .catch(mapPostgresError)
    })
    return this.paymentRecord(userId, shareId)
  }

  /** Deletes a payment with a person. A linked transaction stays in the user's accounts, simply not shared. */
  async deletePayment(userId: string, shareId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requirePayment(tx, shareId)
      await tx.delete(transactionShares).where(eq(transactionShares.id, shareId))
    })
  }

  /** Links the user's transaction to a payment recorded in Shared (replacing the one linked, if any). */
  async linkPayment(userId: string, shareId: string, transactionId: string): Promise<PaymentRecord> {
    await runInTenantContext(this.db, userId, (tx) => this.linkRecord(tx, shareId, transactionId))
    return this.paymentRecord(userId, shareId)
  }

  /** Takes the transaction off a payment recorded in Shared: the payment stays, the transaction stays in the accounts. */
  async unlinkPayment(userId: string, shareId: string): Promise<PaymentRecord> {
    await runInTenantContext(this.db, userId, async (tx) => {
      const loaded = await this.requirePayment(tx, shareId)
      if (!isRecord(loaded.share)) throw new BadRequestException('This payment was made from its transaction. Remove the payback instead.')
      await tx.update(transactionShares).set({ transactionId: null }).where(eq(transactionShares.id, shareId))
    })
    return this.paymentRecord(userId, shareId)
  }

  /** The user's transactions that could be their side of a payment recorded in Shared: same money, the other way round. */
  async recordCandidates(userId: string, shareId: string): Promise<EntryCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const loaded = await this.requirePayment(tx, shareId)
      return sameMoneyCandidates(tx, { amount: transactionAmountFor(loaded.share.amount), currencyCode: loaded.currencyCode, date: loaded.date })
    })
  }

  private async linkRecord(tx: Db, shareId: string, transactionId: string): Promise<void> {
    const loaded = await this.requirePayment(tx, shareId)
    if (!isRecord(loaded.share)) throw new BadRequestException('This payment is already its transaction')
    if (loaded.transaction?.id === transactionId) return
    const transaction = await this.requireTransaction(tx, transactionId)
    if (!fitsRecord({ amount: loaded.share.amount, currencyCode: loaded.currencyCode }, transaction)) {
      throw new BadRequestException(
        Number(loaded.share.amount) < 0 ? 'That transaction has to be money in of the same amount and currency' : 'That transaction has to be money out of the same amount and currency',
      )
    }
    if ((await usedTransactionIds(tx, [transactionId])).length) {
      throw new ConflictException('That transaction is already used: shared with people, linked, in a transfer, split across months or in a group. Take it out first.')
    }
    await tx.update(transactionShares).set({ transactionId }).where(eq(transactionShares.id, shareId)).catch(mapPostgresError)
  }

  private async requirePayment(tx: Db, shareId: string) {
    const [loaded] = await loadPersonShares(tx, { shareIds: [shareId] })
    if (!loaded || loaded.share.kind !== 'payment') throw new NotFoundException('That payment isn’t there anymore')
    return loaded
  }

  /** Matching a new payment share with theirs: one connected person, the same money from both sides, not matched yet. */
  private async requireMatchable(tx: Db, transaction: TransactionRow, shares: { contactId: string; amount: number }[], kind: 'split' | 'payment' | undefined, counterpartShareId: string): Promise<void> {
    if (shares.length !== 1 || shareKindFor(Number(transaction.amount), kind) !== 'payment') {
      throw new BadRequestException('Only a payment to or from one person can be matched with theirs')
    }
    const link = (await contactLinks(tx)).get(shares[0].contactId)
    if (link?.status !== 'connected') throw new BadRequestException('You can only match payments with someone you’re connected with')
    const [payments, ownPayments] = await Promise.all([loadIncomingPayments(tx), loadOwnPayments(tx)])
    const theirs = payments.find((p) => p.shareId === counterpartShareId && p.myContactId === shares[0].contactId)
    if (!theirs) throw new NotFoundException('That payment isn’t there anymore')
    // Already matched with one of the user's other shares (re-saving this one keeps its own match).
    const ownHere = await tx.select({ id: transactionShares.id }).from(transactionShares).where(eq(transactionShares.transactionId, transaction.id))
    const matched = matchedPayments(
      payments,
      ownPayments.filter((o) => !ownHere.some((h) => h.id === o.shareId)),
    )
    if (!canMatch({ amount: shares[0].amount, currencyCode: transaction.currencyCode }, theirs, matched.theirs.has(theirs.shareId))) {
      throw new ConflictException('That payment doesn’t match this transaction, or it’s matched already')
    }
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** A transaction that's shared with people can't be linked, in a transfer, or split across months. */
  private async requireShareable(tx: Db, transaction: TransactionRow): Promise<void> {
    const [split] = await tx.select({ id: monthSplits.id }).from(monthSplits).where(eq(monthSplits.transactionId, transaction.id)).limit(1)
    if (split) throw new ConflictException('This transaction is split across months. Remove that first.')
    const [member] = await tx.select({ id: transactionGroupMembers.id }).from(transactionGroupMembers).where(eq(transactionGroupMembers.transactionId, transaction.id)).limit(1)
    if (member) throw new ConflictException('This transaction is linked or in a transfer. Take it out first.')
  }

  /**
   * +1 when the person owes the user (their payment is money in), −1 when
   * the user owes them (money out). Throws when nothing is owed either way,
   * e.g. balances that cancel out across currencies.
   */
  private async settleDirection(tx: Db, userId: string, contactId: string, theyPaid?: boolean): Promise<1 | -1> {
    const contact = await this.requireContact(tx, contactId)
    if (theyPaid !== undefined) return theyPaid ? 1 : -1
    const { net } = await this.summarize(contact, await loadPersonEvents(tx, contactId), await loadHomeCurrency(tx, userId), new Map())
    if (net > 0) return 1
    if (net < 0) return -1
    throw new BadRequestException('Nothing to settle with a transaction. Forgive what’s left instead.')
  }

  /** Warms every currency a balance with someone uses (outside any tenant transaction). Returns the home currency. */
  private async warm(userId: string): Promise<string> {
    const { home, codes } = await runInTenantContext(this.db, userId, async (tx) => {
      const rows = await loadPersonShares(tx)
      return { home: await loadHomeCurrency(tx, userId), codes: [...rows.map((r) => r.currencyCode), ...(await linkedCurrencyCodes(tx))] }
    })
    await this.exchangeRates.warm([home, ...new Set(codes)])
    return home
  }

  private async summarize(contact: ContactRow, events: PersonEvent[], homeCurrencyCode: string, links: Links): Promise<PersonSummary> {
    const today = todayISO()
    const balances = [...balancesOf(events)].map(([currencyCode, c]) => ({ currencyCode, amount: c / 100 }))
    let net = 0
    for (const b of balances) {
      const rate = b.currencyCode === homeCurrencyCode ? 1 : await this.exchangeRates.requireRate(b.currencyCode, homeCurrencyCode, today)
      net += b.amount * rate
    }
    return { contact: toContact(contact, links), homeCurrencyCode, net: roundMoney(net), balances }
  }

  private async requireContact(tx: Db, contactId: string): Promise<ContactRow> {
    const [contact] = await tx.select().from(contacts).where(eq(contacts.id, contactId))
    if (!contact) throw new NotFoundException('Person not found')
    return contact
  }

  private async requireTransaction(tx: Db, transactionId: string): Promise<TransactionRow> {
    const [transaction] = await tx.select().from(transactions).where(eq(transactions.id, transactionId))
    if (!transaction) throw new NotFoundException('Transaction not found')
    return transaction
  }
}

function conversionColumns(conversion: TransactionConversion) {
  return {
    exchangeRate: conversion.exchangeRate != null ? String(conversion.exchangeRate) : null,
    convertedValue: conversion.convertedValue != null ? String(conversion.convertedValue) : null,
    rateSource: conversion.rateSource,
  }
}
