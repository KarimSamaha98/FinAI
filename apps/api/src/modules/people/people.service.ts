import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, desc, eq, gt, inArray, lt, lte, ne, notInArray, or, sql } from 'drizzle-orm'
import { format } from 'date-fns'
import {
  sharesProblem,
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
import { accounts, categories, connectionRequests, contacts, expenseGroupEntries, expenseGroupEntryParts, expenseGroupLinks, expenseGroupMembers, expenseGroups, monthSplits, profiles, transactionGroupMembers, transactions } from '../../db/schema.js'
import { loadHomeCurrency } from '../../common/profile.js'
import { mapPostgresError } from '../../common/postgres-error.js'
import { ExchangeRatesService } from '../exchange-rates/exchange-rates.service.js'
import { ReportingQueryService } from '../reporting/reporting-query.service.js'
import { NOTIFICATIONS_PAGE_SIZE, pickUpdates } from './notifications.js'
import { roundMoney, type TransactionConversion } from '../exchange-rates/conversion.js'
import {
  balancesOf,
  contactLinks,
  ensureDirectLedger,
  insertDirectEntry,
  linkedCurrencyCodes,
  loadDirectLedgers,
  loadPersonEvents,
  personEventsOf,
  sharedTransactionIds,
  type ContactRow,
  type DirectLedger,
  type PersonEvent,
  type TransactionRow,
} from './people-store.js'
import { shareKindFor } from './linked-shares.js'
import { directUserPart, entryForShare, fitsEntry, mySideAmount, paymentDraft, shareAmountOf, theyPaidIn, withMembers, type DirectEntryDraft } from './direct-ledger.js'
import { loadLedgers, loadMyGroupIds, myMemberId, type LoadedEntry } from '../expense-groups/expense-group-store.js'
import { daysBetween, LIKELY_DAYS, sameMoneyCandidates, usedTransactionIds } from '../../common/own-transactions.js'
import { openInvites, revokeOpenInvite } from './invites.service.js'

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
      // Anything the user recorded with them (or has a transaction on) stays until they take it off.
      const [direct] = await loadDirectLedgers(tx, userId, id)
      if (direct?.ledger.entries.some((e) => e.row.recordedBy === userId) || direct?.ledger.links.some((l) => l.userId === userId)) {
        throw new ConflictException('There’s still something with this person. Take them off those transactions and payments first.')
      }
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

      // What a person recorded in the ledger with the user: a cost they paid and split, a payment to the user.
      for (const direct of await loadDirectLedgers(tx, userId)) {
        for (const e of direct.ledger.entries) {
          const by = e.row.recordedBy
          if (!by || by === userId || (before && e.row.createdAt >= before)) continue
          const theirs = e.kind === 'cost' ? e.paidBy === direct.them : theyPaidIn(e, direct.me)
          if (!theirs) continue
          const from = await who(by)
          if (!from) continue
          const common = {
            shareId: e.row.id,
            from,
            contactId: direct.contact.id,
            description: e.row.description || (e.kind === 'payment' ? 'Payment' : 'Untitled'),
            date: e.row.date,
            currencyCode: e.currencyCode,
            amount: Math.abs(roundMoney(shareAmountOf(e, direct.me))),
            ...update(e.row.createdAt),
            sortAt: e.row.createdAt.toISOString(),
          }
          if (e.kind === 'cost') items.push({ kind: 'shared_with_you', ...common, total: roundMoney(e.amount) })
          else items.push({ kind: 'paid_you_back', ...common })
        }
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
    let mine = await tx.select({ id: expenseGroupMembers.id, groupId: expenseGroupMembers.groupId, addedBy: expenseGroupMembers.addedBy, createdAt: expenseGroupMembers.createdAt }).from(expenseGroupMembers).where(eq(expenseGroupMembers.userId, userId))
    if (mine.length === 0) return []
    // Groups only: a person's ledger has its own notices (above).
    const groups = new Map(
      (await tx.select({ id: expenseGroups.id, name: expenseGroups.name }).from(expenseGroups).where(and(inArray(expenseGroups.id, [...new Set(mine.map((m) => m.groupId))]), eq(expenseGroups.kind, 'group')))).map((g) => [g.id, g.name]),
    )
    mine = mine.filter((m) => groups.has(m.groupId))
    if (mine.length === 0) return []
    const groupIds = [...groups.keys()]
    const myMemberIds = mine.map((m) => m.id)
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
  //
  // A person is a two-member ledger (DirectLedger): the user and them,
  // shared with them when they're connected. A "share" in this API is an
  // entry of that ledger, signed like the balance; its id is the entry's.

  /** Everyone with an open balance, netted in the home currency, largest first (Home's People card). */
  async people(userId: string): Promise<PeopleSummary> {
    const homeCurrencyCode = await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const [contactRows, events, links] = await Promise.all([tx.select().from(contacts), loadPersonEvents(tx, userId), contactLinks(tx)])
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
   * One person: their balance, and everything in the ledger with them. What
   * the user recorded or has a transaction on is in `shares` (and their
   * transactions in full in `transactions`); what the person recorded and
   * the user hasn't linked is in `linkedShares` (costs) and `linkedPayments`.
   */
  async person(userId: string, contactId: string): Promise<PersonDetail> {
    const homeCurrencyCode = await this.warm(userId)
    const { summary, shares, linkedShares, linkedPayments } = await runInTenantContext(this.db, userId, async (tx) => {
      const contact = await this.requireContact(tx, contactId)
      const links = publicLinks(await contactLinks(tx))
      const [direct] = await loadDirectLedgers(tx, userId, contactId)
      const summary = await this.summarize(contact, direct ? personEventsOf([direct]) : [], homeCurrencyCode, links)
      return { summary, ...(direct ? this.personShares(direct, userId, links.get(contactId)?.status === 'connected') : { shares: [], linkedShares: [], linkedPayments: [] }) }
    })
    const transactionIds = [...new Set(shares.flatMap((s) => (s.transactionId ? [s.transactionId] : [])))]
    const transactions = await this.reporting.listDisplayRows(userId, { transactionIds }, 'nominal')
    return { summary, shares, linkedShares, linkedPayments, transactions }
  }

  private personShares(direct: DirectLedger, userId: string, connected: boolean): { shares: PersonShareItem[]; linkedShares: LinkedShareItem[]; linkedPayments: LinkedPaymentItem[] } {
    const { ledger, me, them } = direct
    const byNewest = <T extends { date: string; description: string }>(a: T, b: T) => b.date.localeCompare(a.date) || a.description.localeCompare(b.description)
    const shares: PersonShareItem[] = []
    const linkedShares: LinkedShareItem[] = []
    const linkedPayments: LinkedPaymentItem[] = []
    for (const e of ledger.entries) {
      const sides = this.sidesOf(direct, e, userId)
      const amount = shareAmountOf(e, me)
      const description = e.row.description || (e.kind === 'payment' ? 'Payment' : 'Untitled')
      if (sides.recordedByYou || sides.yourTransactionId) {
        shares.push({
          shareId: e.row.id,
          transactionId: sides.yourTransactionId,
          date: e.row.date,
          description,
          currencyCode: e.currencyCode,
          amount,
          kind: e.kind === 'cost' ? 'split' : 'payment',
          match: connected && e.kind === 'payment' ? (sides.confirmedByBoth ? 'matched' : 'recorded') : null,
          record: e.kind === 'payment',
          recordedByYou: sides.recordedByYou,
          inTheirAccounts: sides.inTheirAccounts,
        })
      } else if (e.kind === 'cost') {
        const payerPart = e.parts.filter((p) => p.memberId === e.paidBy).reduce((sum, p) => sum + p.amount, 0)
        const outside = Number(e.row.outsideAmount)
        linkedShares.push({
          shareId: e.row.id,
          date: e.row.date,
          description,
          currencyCode: e.currencyCode,
          transactionAmount: e.paidBy === them ? -e.amount : e.amount,
          amount,
          categoryName: null,
          categoryIcon: null,
          payerPart: roundMoney(Math.max(payerPart - outside, 0)),
          othersPart: roundMoney(outside),
        })
      } else {
        linkedPayments.push({
          shareId: e.row.id,
          date: e.row.date,
          description,
          currencyCode: e.currencyCode,
          // Their side: − they paid it out, + they received it.
          transactionAmount: theyPaidIn(e, me) ? -e.amount : e.amount,
          amount,
          categoryName: null,
          categoryIcon: null,
          inTheirAccounts: sides.inTheirAccounts,
        })
      }
    }
    return { shares: shares.sort(byNewest), linkedShares: linkedShares.sort(byNewest), linkedPayments: linkedPayments.sort(byNewest) }
  }

  /** Who has what of an entry: who recorded it, the user's transaction on it, the person's. */
  private sidesOf(direct: DirectLedger, e: LoadedEntry, userId: string) {
    const links = direct.ledger.links.filter((l) => l.entryId === e.row.id)
    const yours = links.find((l) => l.userId === userId) ?? null
    const theirs = links.find((l) => l.userId !== userId) ?? null
    const recordedByYou = e.row.recordedBy === userId
    const recordedByThem = !!e.row.recordedBy && !recordedByYou
    return {
      recordedByYou,
      recordedByThem,
      yourTransactionId: yours?.transactionId ?? null,
      inTheirAccounts: !!theirs,
      // Each of them recorded it or has their transaction on it.
      confirmedByBoth: (recordedByYou || !!yours) && (recordedByThem || !!theirs),
    }
  }

  // ── Sharing a transaction ────────────────────────────────────────────────

  /** A transaction and the people it's shared with, as a group (no shares: not shared yet). */
  async split(userId: string, transactionId: string): Promise<SplitGroup> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      return this.readSplit(tx, userId, transaction)
    })
  }

  /**
   * Replaces the people a transaction is shared with, in one write. Each share
   * is an entry in the ledger with that person, linked to this transaction:
   * on money out, a split (their part, signed +) or the user paying them
   * back; on money in, them paying the user back. With `counterpartShareId`
   * (the person's own entry for the same payment) the transaction is linked
   * to their entry instead. No shares: not shared.
   */
  async saveSplit(userId: string, transactionId: string, input: SaveSplitData): Promise<SplitGroup> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      await this.writeShares(tx, userId, transaction, input.shares, input.kind, input.counterpartShareId)
      return this.readSplit(tx, userId, transaction)
    })
  }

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
    const shareKind = shareKindFor(amount, kind)
    // Paying someone back is one person and the whole amount, like being paid back.
    if (shareKind === 'payment' && (shares.length > 1 || (shares.length === 1 && cents(shares[0].amount) !== -cents(amount)))) {
      throw new BadRequestException(amount < 0 ? 'Paying someone back is the whole amount, to one person' : 'Being paid back is the whole amount, from one person')
    }
    if (counterpartShareId && shares.length !== 1) throw new BadRequestException('Only a payment to or from one person can be linked to theirs')

    const existing = await this.entriesOnTransaction(tx, userId, transaction.id)
    if (shares.length) await this.requireShareable(tx, userId, transaction, existing)
    // People taken off: the user's own entry goes; on someone else's entry, only the user's link.
    for (const x of existing.filter((x) => !contactIds.includes(x.direct.contact.id))) await this.dropFromTransaction(tx, userId, x)

    const magnitudes = input.map((s) => Math.abs(s.amount))
    const total = magnitudes.reduce((sum, a) => sum + a, 0)
    for (const [index, share] of input.entries()) {
      const direct = await this.requireDirect(tx, userId, share.contactId, true)
      const current = existing.find((x) => x.direct.contact.id === share.contactId) ?? null
      if (counterpartShareId) {
        const theirs = direct.ledger.entries.find((e) => e.row.id === counterpartShareId)
        if (!theirs || theirs.kind !== 'payment') throw new NotFoundException('That payment isn’t there anymore')
        if (current && current.entry.row.id !== theirs.row.id) await this.dropFromTransaction(tx, userId, current)
        if (current?.entry.row.id !== theirs.row.id) await this.linkEntry(tx, userId, direct, theirs, transaction)
        continue
      }
      const draft = entryForShare({ kind: shareKind, transactionAmount: amount, share: magnitudes[index], outside: total - magnitudes[index] })
      if (current && current.entry.row.recordedBy !== userId) {
        // Linked to their record of it: keep it while it's still the same money.
        if (current.entry.kind === draft.kind && fitsEntry(current.entry, direct.me, transaction)) continue
        await this.dropFromTransaction(tx, userId, current)
      }
      const meta = { date: transaction.date, description: transaction.description, currencyCode: transaction.currencyCode }
      if (current && current.entry.row.recordedBy === userId) await this.updateEntry(tx, direct, current.entry.row.id, draft, meta)
      else {
        const entryId = await this.insertEntry(tx, userId, direct, draft, meta)
        await tx.insert(expenseGroupLinks).values({ userId, entryId, transactionId: transaction.id })
      }
    }
  }

  private async readSplit(tx: Db, userId: string, transaction: TransactionRow): Promise<SplitGroup> {
    const on = await this.entriesOnTransaction(tx, userId, transaction.id)
    const amount = Number(transaction.amount)
    const shares: PersonShare[] = on
      .map(({ direct, entry }) => ({
        shareId: entry.row.id,
        contactId: direct.contact.id,
        contactName: direct.contact.displayName,
        amount: shareAmountOf(entry, direct.me),
        kind: entry.kind === 'cost' ? ('split' as const) : ('payment' as const),
        record: entry.kind === 'payment',
      }))
      .sort((a, b) => a.contactName.localeCompare(b.contactName))
    let payback: SplitGroup['payback'] = null
    if (on.length === 1 && on[0].entry.kind === 'payment') {
      const { direct, entry } = on[0]
      const connected = (await contactLinks(tx)).get(direct.contact.id)?.status === 'connected'
      const sides = this.sidesOf(direct, entry, userId)
      payback = {
        connected,
        theirs:
          connected && (sides.recordedByThem || sides.inTheirAccounts)
            ? { date: entry.row.date, description: entry.row.description || 'Payment', transactionAmount: theyPaidIn(entry, direct.me) ? -entry.amount : entry.amount }
            : null,
      }
    }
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
      myShare: directUserPart(amount, on.map(({ direct, entry }) => ({ entry, me: direct.me }))),
      shares,
      payback,
    }
  }

  /** The entries with people the user's transaction is on (one per person). */
  private async entriesOnTransaction(tx: Db, userId: string, transactionId: string): Promise<{ direct: DirectLedger; entry: LoadedEntry }[]> {
    const links = await tx.select({ entryId: expenseGroupLinks.entryId }).from(expenseGroupLinks).where(and(eq(expenseGroupLinks.transactionId, transactionId), eq(expenseGroupLinks.userId, userId)))
    if (links.length === 0) return []
    const ids = new Set(links.map((l) => l.entryId))
    return (await loadDirectLedgers(tx, userId)).flatMap((direct) => direct.ledger.entries.filter((e) => ids.has(e.row.id)).map((entry) => ({ direct, entry })))
  }

  /** Takes the user's transaction off an entry: their own entry goes (a split, a payback made from it); someone else's only loses the link. */
  private async dropFromTransaction(tx: Db, userId: string, x: { entry: LoadedEntry }): Promise<void> {
    if (x.entry.row.recordedBy === userId) await tx.delete(expenseGroupEntries).where(eq(expenseGroupEntries.id, x.entry.row.id))
    else await tx.delete(expenseGroupLinks).where(and(eq(expenseGroupLinks.entryId, x.entry.row.id), eq(expenseGroupLinks.userId, userId)))
  }

  private async insertEntry(tx: Db, userId: string, direct: DirectLedger, draft: DirectEntryDraft, meta: { date: string; description: string; currencyCode: string }): Promise<string> {
    return insertDirectEntry(tx, userId, direct, draft, meta).catch(mapPostgresError)
  }

  private async updateEntry(tx: Db, direct: DirectLedger, entryId: string, draft: DirectEntryDraft, meta: { date: string; description: string; currencyCode: string }): Promise<void> {
    const entry = withMembers(draft, direct.me, direct.them, meta.currencyCode)
    await tx
      .update(expenseGroupEntries)
      .set({
        kind: draft.kind,
        date: meta.date,
        description: meta.description,
        currencyCode: meta.currencyCode,
        amount: draft.amount.toFixed(2),
        outsideAmount: draft.outsideAmount.toFixed(2),
        paidBy: entry.paidBy,
        updatedAt: new Date(),
      })
      .where(eq(expenseGroupEntries.id, entryId))
      .catch(mapPostgresError)
    await tx.delete(expenseGroupEntryParts).where(eq(expenseGroupEntryParts.entryId, entryId))
    await tx.insert(expenseGroupEntryParts).values(entry.parts.map((p) => ({ entryId, memberId: p.memberId, amount: p.amount.toFixed(2) })))
  }

  /** Links the user's transaction to an entry with a person: their side of it (same money), and free. */
  private async linkEntry(tx: Db, userId: string, direct: DirectLedger, entry: LoadedEntry, transaction: TransactionRow): Promise<void> {
    if (!fitsEntry(entry, direct.me, transaction)) {
      const side = mySideAmount(entry, direct.me)
      if (side === null) throw new BadRequestException('Only whoever paid it (or received a payment) can link their transaction')
      throw new BadRequestException(side < 0 ? 'That transaction has to be money out of the same amount and currency' : 'That transaction has to be money in of the same amount and currency')
    }
    const mine = direct.ledger.links.find((l) => l.entryId === entry.row.id && l.userId === userId)
    if (mine?.transactionId === transaction.id) return
    if ((await usedTransactionIds(tx, [transaction.id])).length) {
      throw new ConflictException('That transaction is already used: shared with people, linked, in a transfer, split across months or in a group. Take it out first.')
    }
    if (mine) await tx.delete(expenseGroupLinks).where(eq(expenseGroupLinks.id, mine.id))
    await tx.insert(expenseGroupLinks).values({ userId, entryId: entry.row.id, transactionId: transaction.id }).catch(mapPostgresError)
  }

  // ── Settle up ────────────────────────────────────────────────────────────

  /**
   * Settles up with a person: the money that moved (money in when they owe
   * the user, money out when the user owes them, or as `theyPaid` says) is a
   * payment in the ledger with them, with the transaction linked.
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
   * pay, money out when the user does, in a currency they have a balance in
   * that way (any currency when paying the other way round); from an account,
   * not dated in the future, not used for anything else. Newest first.
   */
  async settleUpCandidates(userId: string, contactId: string, theyPaid?: boolean): Promise<SettleUpCandidate[]> {
    await this.warm(userId)
    return runInTenantContext(this.db, userId, async (tx) => {
      const direction = await this.settleDirection(tx, userId, contactId, theyPaid)
      const currencies = [...balancesOf(await loadPersonEvents(tx, userId, contactId))].filter(([, c]) => Math.sign(c) === direction).map(([code]) => code)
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

  // ── Payments: recorded in Shared, linked by each person ──────────────────
  //
  // A payment is an entry in the ledger with the person, recorded by one of
  // them, with or without a transaction. Each of them links their own
  // transaction to it, then or later (the payer their money out, the payee
  // their money in): with both, it's confirmed by both.

  /**
   * Payments that this transaction of the user's could be their side of: the
   * same currency and amount, the right way round, not linked by the user yet
   * — with a person (recorded by the user, `mine`, or by them) or in a group
   * the user paid or received (`group`). Closest in
   * date first; likely when within a week. The pay-back flow offers them.
   */
  async openPayments(userId: string, transactionId: string): Promise<PaymentMatch[]> {
    return (await this.openEntries(userId, transactionId)).filter((m) => m.kind === 'payment')
  }

  /**
   * Everything recorded in Shared that the transaction could be the user's
   * side of and that has no transaction of theirs yet: payments either way
   * and costs the user paid, with people and in groups (trips, events).
   * Likely ones (within a week) first.
   */
  async openEntries(userId: string, transactionId: string): Promise<PaymentMatch[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const transaction = await this.requireTransaction(tx, transactionId)
      const out: (PaymentMatch & { days: number })[] = []
      const fallback = (kind: 'cost' | 'payment') => (kind === 'payment' ? 'Payment' : 'Untitled')
      for (const direct of await loadDirectLedgers(tx, userId)) {
        for (const e of direct.ledger.entries) {
          if (direct.ledger.links.some((l) => l.entryId === e.row.id && l.userId === userId)) continue
          if (!fitsEntry(e, direct.me, transaction)) continue
          const days = daysBetween(e.row.date, transaction.date)
          out.push({
            kind: e.kind,
            shareId: e.row.id,
            contactId: direct.contact.id,
            group: null,
            date: e.row.date,
            description: e.row.description || fallback(e.kind),
            currencyCode: e.currencyCode,
            transactionAmount: theyPaidIn(e, direct.me) ? -e.amount : e.amount,
            likely: days <= LIKELY_DAYS,
            mine: e.row.recordedBy === userId,
            days,
          })
        }
      }
      for (const ledger of await loadLedgers(tx, await loadMyGroupIds(tx, 'group'))) {
        const me = myMemberId(ledger, userId)
        if (!me) continue
        for (const e of ledger.entries) {
          if (ledger.links.some((l) => l.entryId === e.row.id && l.userId === userId)) continue
          if (!fitsEntry(e, me, transaction)) continue
          const theyPaid = theyPaidIn(e, me)
          // A payment: the other side. A cost the user paid: whoever recorded it, if not the user.
          const otherId =
            e.kind === 'payment' ? (theyPaid ? e.paidBy : e.parts[0]?.memberId) : ledger.members.find((m) => m.userId === e.row.recordedBy && m.id !== me)?.id
          const days = daysBetween(e.row.date, transaction.date)
          out.push({
            kind: e.kind,
            shareId: e.row.id,
            contactId: null,
            group: { groupId: ledger.group.id, groupName: ledger.group.name, otherName: ledger.members.find((m) => m.id === otherId)?.displayName ?? 'Someone' },
            date: e.row.date,
            description: e.row.description || fallback(e.kind),
            currencyCode: e.currencyCode,
            transactionAmount: theyPaid ? -e.amount : e.amount,
            likely: days <= LIKELY_DAYS,
            mine: e.row.recordedBy === userId,
            days,
          })
        }
      }
      return out.sort((a, b) => a.days - b.days || Number(b.mine) - Number(a.mine)).map(({ days: _days, ...m }) => m)
    })
  }

  /** The user's transactions that could be their side of a payment with this person. */
  async paymentCandidates(userId: string, contactId: string, shareId: string): Promise<EntryCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const { direct, entry } = await this.requireEntry(tx, userId, shareId)
      if (direct.contact.id !== contactId) throw new NotFoundException('That payment isn’t there anymore')
      return this.candidatesFor(tx, direct, entry)
    })
  }

  /** Records a payment with a person; linked to the user's transaction straight away when one is given. */
  async recordPayment(userId: string, contactId: string, input: RecordPaymentInput): Promise<PaymentRecord> {
    await this.warm(userId)
    const shareId = await runInTenantContext(this.db, userId, async (tx) => {
      const direct = await this.requireDirect(tx, userId, contactId, true)
      const entryId = await this.insertEntry(tx, userId, direct, paymentDraft(input.theyPaid, input.amount), {
        date: input.date,
        description: input.description ?? '',
        currencyCode: input.currencyCode,
      })
      if (input.transactionId) {
        const fresh = await this.requireEntry(tx, userId, entryId)
        await this.linkEntry(tx, userId, fresh.direct, fresh.entry, await this.requireTransaction(tx, input.transactionId))
      }
      return entryId
    })
    return this.paymentRecord(userId, shareId)
  }

  /** One payment with a person, for its view. */
  async paymentRecord(userId: string, shareId: string): Promise<PaymentRecord> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const { direct, entry } = await this.requireEntry(tx, userId, shareId)
      if (entry.kind !== 'payment') throw new NotFoundException('That payment isn’t there anymore')
      const sides = this.sidesOf(direct, entry, userId)
      const connected = (await contactLinks(tx)).get(direct.contact.id)?.status === 'connected'
      let transaction: PaymentRecord['transaction'] = null
      if (sides.yourTransactionId) {
        const [row] = await tx
          .select({ t: transactions, accountName: accounts.name })
          .from(transactions)
          .leftJoin(accounts, eq(transactions.accountId, accounts.id))
          .where(eq(transactions.id, sides.yourTransactionId))
        if (row) transaction = { id: row.t.id, date: row.t.date, description: untitled(row.t), accountName: row.accountName ?? null }
      }
      return {
        shareId: entry.row.id,
        contactId: direct.contact.id,
        contactName: direct.contact.displayName,
        theyPaid: theyPaidIn(entry, direct.me),
        amount: entry.amount,
        currencyCode: entry.currencyCode,
        date: entry.row.date,
        description: entry.row.description || 'Payment',
        record: true,
        recordedByYou: sides.recordedByYou,
        inTheirAccounts: sides.inTheirAccounts,
        transaction,
        connected,
        theirs:
          sides.recordedByThem || sides.inTheirAccounts
            ? { date: entry.row.date, description: sides.inTheirAccounts ? 'In their accounts' : 'Recorded, not in their accounts', transactionAmount: theyPaidIn(entry, direct.me) ? -entry.amount : entry.amount }
            : null,
      }
    })
  }

  /** Edits a payment the user recorded. Who paid, amount and currency can't change while anyone has a transaction on it. */
  async updatePayment(userId: string, shareId: string, input: UpdatePaymentInput): Promise<PaymentRecord> {
    await runInTenantContext(this.db, userId, async (tx) => {
      const { direct, entry } = await this.requireEntry(tx, userId, shareId)
      if (entry.kind !== 'payment') throw new NotFoundException('That payment isn’t there anymore')
      if (entry.row.recordedBy !== userId) throw new ForbiddenException('Only whoever recorded it can change it')
      const theyPaid = input.theyPaid ?? theyPaidIn(entry, direct.me)
      const amount = input.amount ?? entry.amount
      const currencyCode = input.currencyCode ?? entry.currencyCode
      const moneyChanges = theyPaid !== theyPaidIn(entry, direct.me) || cents(amount) !== cents(entry.amount) || currencyCode !== entry.currencyCode
      if (moneyChanges && direct.ledger.links.some((l) => l.entryId === entry.row.id)) {
        throw new ConflictException('A transaction is linked to it. Unlink it before changing who paid, the amount or the currency.')
      }
      await this.updateEntry(tx, direct, entry.row.id, paymentDraft(theyPaid, amount), {
        date: input.date ?? entry.row.date,
        description: input.description ?? entry.row.description,
        currencyCode,
      })
    })
    return this.paymentRecord(userId, shareId)
  }

  /** Deletes a payment the user recorded (for both of them). Linked transactions stay in everyone's accounts. */
  async deletePayment(userId: string, shareId: string): Promise<void> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const { entry } = await this.requireEntry(tx, userId, shareId)
      if (entry.row.recordedBy !== userId) throw new ForbiddenException('Only whoever recorded it can delete it')
      await tx.delete(expenseGroupEntries).where(eq(expenseGroupEntries.id, entry.row.id))
    })
  }

  /** Links the user's own transaction to a payment (theirs or the person's record), replacing the one linked. */
  async linkPayment(userId: string, shareId: string, transactionId: string): Promise<PaymentRecord> {
    await runInTenantContext(this.db, userId, async (tx) => {
      const { direct, entry } = await this.requireEntry(tx, userId, shareId)
      await this.linkEntry(tx, userId, direct, entry, await this.requireTransaction(tx, transactionId))
    })
    return this.paymentRecord(userId, shareId)
  }

  /** Takes the user's transaction off a payment: the payment stays, the transaction stays in the accounts. */
  async unlinkPayment(userId: string, shareId: string): Promise<PaymentRecord> {
    await runInTenantContext(this.db, userId, async (tx) => {
      const { entry } = await this.requireEntry(tx, userId, shareId)
      await tx.delete(expenseGroupLinks).where(and(eq(expenseGroupLinks.entryId, entry.row.id), eq(expenseGroupLinks.userId, userId)))
    })
    return this.paymentRecord(userId, shareId)
  }

  /** The user's transactions that could be their side of a payment with someone. */
  async recordCandidates(userId: string, shareId: string): Promise<EntryCandidate[]> {
    return runInTenantContext(this.db, userId, async (tx) => {
      const { direct, entry } = await this.requireEntry(tx, userId, shareId)
      return this.candidatesFor(tx, direct, entry)
    })
  }

  private async candidatesFor(tx: Db, direct: DirectLedger, entry: LoadedEntry): Promise<EntryCandidate[]> {
    const side = mySideAmount(entry, direct.me)
    if (side === null) return []
    return sameMoneyCandidates(tx, { amount: side, currencyCode: entry.currencyCode, date: entry.row.date })
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  /** The ledger with a person; made on first use when `create`. */
  private async requireDirect(tx: Db, userId: string, contactId: string, create = false): Promise<DirectLedger> {
    await this.requireContact(tx, contactId)
    if (create) await ensureDirectLedger(tx, contactId)
    const [direct] = await loadDirectLedgers(tx, userId, contactId)
    if (!direct) throw new NotFoundException('There’s nothing with this person yet')
    return direct
  }

  /** An entry in one of the user's ledgers with people. */
  private async requireEntry(tx: Db, userId: string, entryId: string): Promise<{ direct: DirectLedger; entry: LoadedEntry }> {
    for (const direct of await loadDirectLedgers(tx, userId)) {
      const entry = direct.ledger.entries.find((e) => e.row.id === entryId)
      if (entry) return { direct, entry }
    }
    throw new NotFoundException('That payment isn’t there anymore')
  }

  /**
   * A transaction shared with people can't be split across months, linked or
   * in a transfer, or in a group (a trip, an event).
   */
  private async requireShareable(tx: Db, userId: string, transaction: TransactionRow, onPeople: { entry: LoadedEntry }[]): Promise<void> {
    const [split] = await tx.select({ id: monthSplits.id }).from(monthSplits).where(eq(monthSplits.transactionId, transaction.id)).limit(1)
    if (split) throw new ConflictException('This transaction is split across months. Remove that first.')
    const [member] = await tx.select({ id: transactionGroupMembers.id }).from(transactionGroupMembers).where(eq(transactionGroupMembers.transactionId, transaction.id)).limit(1)
    if (member) throw new ConflictException('This transaction is linked or in a transfer. Take it out first.')
    const linked = await tx.select({ entryId: expenseGroupLinks.entryId }).from(expenseGroupLinks).where(and(eq(expenseGroupLinks.transactionId, transaction.id), eq(expenseGroupLinks.userId, userId)))
    if (linked.some((l) => !onPeople.some((p) => p.entry.row.id === l.entryId))) throw new ConflictException('This transaction is in a group. Unlink it there first.')
  }

  /**
   * +1 when the person pays the user (money in), −1 when the user pays them
   * (money out): as asked, else whoever owes. Throws when nothing is owed
   * either way and it isn't said.
   */
  private async settleDirection(tx: Db, userId: string, contactId: string, theyPaid?: boolean): Promise<1 | -1> {
    const contact = await this.requireContact(tx, contactId)
    if (theyPaid !== undefined) return theyPaid ? 1 : -1
    const { net } = await this.summarize(contact, await loadPersonEvents(tx, userId, contactId), await loadHomeCurrency(tx, userId), new Map())
    if (net > 0) return 1
    if (net < 0) return -1
    throw new BadRequestException('Nothing to settle with a transaction. Forgive what’s left instead.')
  }

  /** Warms every currency a balance with someone uses (outside any tenant transaction). Returns the home currency. */
  private async warm(userId: string): Promise<string> {
    const { home, codes } = await runInTenantContext(this.db, userId, async (tx) => ({ home: await loadHomeCurrency(tx, userId), codes: await linkedCurrencyCodes(tx) }))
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
