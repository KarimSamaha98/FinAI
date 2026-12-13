import { ConflictException, HttpException, Inject, Injectable, NotFoundException } from '@nestjs/common'
import { and, eq, isNull, sql } from 'drizzle-orm'
import type { AcceptInviteInput, AcceptInviteResult, ContactInvite, InvitePreview } from 'shared-types'
import { DB } from '../../db/db.module.js'
import type { Db } from '../../db/client.js'
import { runInTenantContext } from '../../db/tenant-context.js'
import { contactInvites, contacts } from '../../db/schema.js'
import { inviteErrorMessage, isInviteExpired, isInviteToken, newInviteToken, toInvitePreview, type RawInvitePreview } from './invites.js'

type InviteRow = typeof contactInvites.$inferSelect

const toInvite = (row: InviteRow): ContactInvite => ({ token: row.token, createdAt: row.createdAt.toISOString() })

/** An open invite: neither used nor revoked. */
const isOpen = and(isNull(contactInvites.acceptedAt), isNull(contactInvites.revokedAt))

/**
 * Invite links for people who aren't on Frugal yet. The inviter makes (or
 * revokes) a link for one of their plain-name people; anyone with the link
 * sees what was split with that person (public preview), and redeeming it
 * connects the two. See docs/linked-people.md (Inviting people).
 */
@Injectable()
export class InvitesService {
  constructor(@Inject(DB) private readonly db: Db) {}

  /**
   * The person's working invite link: the open one, or a new one when there
   * isn't one or it has expired (so Invite always gives a link that works).
   * Only for people not linked to a Frugal account.
   */
  async getOrCreate(userId: string, contactId: string): Promise<ContactInvite> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireUnlinked(tx, contactId)
      const [open] = await tx.select().from(contactInvites).where(and(eq(contactInvites.contactId, contactId), isOpen))
      if (open && !isInviteExpired(open.createdAt)) return toInvite(open)
      if (open) await tx.update(contactInvites).set({ revokedAt: new Date() }).where(eq(contactInvites.id, open.id))
      const [row] = await tx.insert(contactInvites).values({ userId, contactId, token: newInviteToken() }).returning()
      return toInvite(row)
    })
  }

  /** Replaces the person's link with a new one (the old one stops working). Not offered in the web app (links expire instead); kept for support. */
  async renew(userId: string, contactId: string): Promise<ContactInvite> {
    return runInTenantContext(this.db, userId, async (tx) => {
      await this.requireUnlinked(tx, contactId)
      await tx.update(contactInvites).set({ revokedAt: new Date() }).where(and(eq(contactInvites.contactId, contactId), isOpen))
      const [row] = await tx.insert(contactInvites).values({ userId, contactId, token: newInviteToken() }).returning()
      return toInvite(row)
    })
  }

  /**
   * What the public invite page shows. No signed-in user: this runs outside
   * any tenant context, through the read-only contact_invite_preview(), which
   * returns only what the page needs for that one token.
   */
  async preview(token: string): Promise<InvitePreview> {
    if (!isInviteToken(token)) throw new NotFoundException('This invite link doesn’t work. Check you copied all of it.')
    const [row] = [...(await this.db.execute<{ preview: RawInvitePreview | null }>(sql`select contact_invite_preview(${token}) as preview`))]
    if (!row?.preview) throw new NotFoundException('This invite link doesn’t work. Check you copied all of it.')
    return toInvitePreview(row.preview)
  }

  /** Redeems an invite as the user: connects them with the inviter. Returns the user's person for the inviter. */
  async accept(userId: string, token: string, input: AcceptInviteInput): Promise<AcceptInviteResult> {
    if (!isInviteToken(token)) throw new NotFoundException('This invite link doesn’t work. Check you copied all of it.')
    try {
      return await runInTenantContext(this.db, userId, async (tx) => {
        const [row] = [...(await tx.execute<{ contact_id: string }>(sql`select redeem_contact_invite(${token}, ${input.displayName ?? null}) as contact_id`))]
        return { contactId: row.contact_id }
      })
    } catch (error) {
      const known = inviteErrorMessage(error)
      if (known) throw new HttpException({ statusCode: known.status, code: known.code, message: known.message }, known.status)
      throw error
    }
  }

  private async requireUnlinked(tx: Db, contactId: string): Promise<void> {
    const [contact] = await tx.select({ linkedUserId: contacts.linkedUserId }).from(contacts).where(eq(contacts.id, contactId))
    if (!contact) throw new NotFoundException('Person not found')
    if (contact.linkedUserId) throw new ConflictException('This person is already on Frugal, linked to your People.')
  }
}

/** Every open invite of the user's, by person (for GET /contacts). Call inside the user's tenant context. */
export async function openInvites(tx: Db): Promise<Map<string, ContactInvite>> {
  const rows = await tx.select().from(contactInvites).where(isOpen)
  return new Map(rows.map((row) => [row.contactId, toInvite(row)]))
}

/** Revokes a person's open invite (they got linked another way). Call inside the user's tenant context. */
export async function revokeOpenInvite(tx: Db, contactId: string): Promise<void> {
  await tx.update(contactInvites).set({ revokedAt: new Date() }).where(and(eq(contactInvites.contactId, contactId), isOpen))
}
