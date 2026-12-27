import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common'
import {
  AcceptConnectionInputSchema,
  CreateContactInputSchema,
  LinkContactInputSchema,
  LinkPaymentTransactionInputSchema,
  MarkNotificationsSeenInputSchema,
  RecordPaymentInputSchema,
  SaveSplitInputSchema,
  SettleUpInputSchema,
  UpdateContactInputSchema,
  UpdatePaymentInputSchema,
} from 'shared-types'
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js'
import { CurrentUserId } from '../auth/current-user-id.decorator.js'
import { PeopleService } from './people.service.js'
import { InvitesService } from './invites.service.js'

@Controller('contacts')
@UseGuards(SupabaseAuthGuard)
export class ContactsController {
  constructor(
    @Inject(PeopleService) private readonly people: PeopleService,
    @Inject(InvitesService) private readonly invites: InvitesService,
  ) {}

  @Get()
  list(@CurrentUserId() userId: string) {
    return this.people.listContacts(userId)
  }

  @Post()
  create(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.people.createContact(userId, CreateContactInputSchema.parse(body))
  }

  /** Add a Frugal user (by username, picked from search) as a person, and ask them to connect. */
  @Post('link')
  addLinked(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.people.addLinkedContact(userId, LinkContactInputSchema.parse(body))
  }

  /** Link an existing person to a Frugal user (by username), and ask them to connect. */
  @Post(':id/link')
  link(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.people.linkContact(userId, id, LinkContactInputSchema.parse(body))
  }

  /** Unlink on the user's side (withdraws a waiting request). */
  @Delete(':id/link')
  unlink(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.people.unlinkContact(userId, id)
  }

  /** The person's invite link to Frugal (made if there isn't one yet). Only for people who aren't on Frugal. */
  @Post(':id/invite')
  invite(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.invites.getOrCreate(userId, id)
  }

  /** A new invite link for the person; the old one stops working. */
  @Post(':id/invite/renew')
  renewInvite(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.invites.renew(userId, id)
  }

  @Patch(':id')
  update(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.people.updateContact(userId, id, UpdateContactInputSchema.parse(body))
  }

  @Delete(':id')
  delete(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.people.deleteContact(userId, id)
  }
}

@Controller('people')
@UseGuards(SupabaseAuthGuard)
export class PeopleController {
  constructor(@Inject(PeopleService) private readonly people: PeopleService) {}

  /** Everyone with an open balance (Home's People card). */
  @Get()
  list(@CurrentUserId() userId: string) {
    return this.people.people(userId)
  }

  /** Connected people's unmatched reimbursements that are the same money as one of the user's transactions (?transaction=). */
  @Get('payments/open')
  openPayments(@CurrentUserId() userId: string, @Query('transaction') transactionId: string | undefined) {
    if (!transactionId) throw new BadRequestException('Which transaction? (?transaction=)')
    return this.people.openPayments(userId, transactionId)
  }

  /** Everything recorded in Shared (costs the user paid, payments either way) that one of the user's transactions could be their side of (?transaction=). */
  @Get('entries/open')
  openEntries(@CurrentUserId() userId: string, @Query('transaction') transactionId: string | undefined) {
    if (!transactionId) throw new BadRequestException('Which transaction? (?transaction=)')
    return this.people.openEntries(userId, transactionId)
  }

  // ── Payments recorded in Shared (with or without a transaction) ──

  /** One payment with a person, for its view. */
  @Get('payments/:shareId')
  payment(@CurrentUserId() userId: string, @Param('shareId') shareId: string) {
    return this.people.paymentRecord(userId, shareId)
  }

  @Patch('payments/:shareId')
  updatePayment(@CurrentUserId() userId: string, @Param('shareId') shareId: string, @Body() body: unknown) {
    return this.people.updatePayment(userId, shareId, UpdatePaymentInputSchema.parse(body))
  }

  @Delete('payments/:shareId')
  @HttpCode(204)
  deletePayment(@CurrentUserId() userId: string, @Param('shareId') shareId: string) {
    return this.people.deletePayment(userId, shareId)
  }

  /** The user's transactions that could be their side of one of their payments recorded in Shared. */
  @Get('payments/:shareId/candidates')
  recordCandidates(@CurrentUserId() userId: string, @Param('shareId') shareId: string) {
    return this.people.recordCandidates(userId, shareId)
  }

  @Put('payments/:shareId/transaction')
  linkPayment(@CurrentUserId() userId: string, @Param('shareId') shareId: string, @Body() body: unknown) {
    return this.people.linkPayment(userId, shareId, LinkPaymentTransactionInputSchema.parse(body).transactionId)
  }

  @Delete('payments/:shareId/transaction')
  unlinkPayment(@CurrentUserId() userId: string, @Param('shareId') shareId: string) {
    return this.people.unlinkPayment(userId, shareId)
  }

  @Get(':contactId')
  person(@CurrentUserId() userId: string, @Param('contactId') contactId: string) {
    return this.people.person(userId, contactId)
  }

  /** Transactions that could settle up with this person ("Match a transaction"). */
  @Get(':contactId/settle-up/candidates')
  settleUpCandidates(@CurrentUserId() userId: string, @Param('contactId') contactId: string, @Query('theyPaid') theyPaid: string | undefined) {
    return this.people.settleUpCandidates(userId, contactId, theyPaid === undefined ? undefined : theyPaid === 'true')
  }

  /** Records a payment with this person in Shared, with or without the user's transaction. */
  @Post(':contactId/payments')
  recordPayment(@CurrentUserId() userId: string, @Param('contactId') contactId: string, @Body() body: unknown) {
    return this.people.recordPayment(userId, contactId, RecordPaymentInputSchema.parse(body))
  }


  /** The user's transactions that could be their side of one of the person's reimbursements. */
  @Get(':contactId/payments/:shareId/candidates')
  paymentCandidates(@CurrentUserId() userId: string, @Param('contactId') contactId: string, @Param('shareId') shareId: string) {
    return this.people.paymentCandidates(userId, contactId, shareId)
  }

  @Post(':contactId/settle-up')
  settleUp(@CurrentUserId() userId: string, @Param('contactId') contactId: string, @Body() body: unknown) {
    return this.people.settleUp(userId, contactId, SettleUpInputSchema.parse(body))
  }
}

/** Sharing a transaction with people: who's in on it and their shares, shown as a group. */
@Controller('shares')
@UseGuards(SupabaseAuthGuard)
export class SharesController {
  constructor(@Inject(PeopleService) private readonly people: PeopleService) {}

  @Get(':transactionId')
  get(@CurrentUserId() userId: string, @Param('transactionId') transactionId: string) {
    return this.people.split(userId, transactionId)
  }

  /** Replaces the people the transaction is shared with. No shares: not shared. */
  @Put(':transactionId')
  save(@CurrentUserId() userId: string, @Param('transactionId') transactionId: string, @Body() body: unknown) {
    return this.people.saveSplit(userId, transactionId, SaveSplitInputSchema.parse(body))
  }
}

/** Connecting with other Frugal users: search, and answering requests. */
@Controller('connections')
@UseGuards(SupabaseAuthGuard)
export class ConnectionsController {
  constructor(@Inject(PeopleService) private readonly people: PeopleService) {}

  /** By exact email or username prefix (?q=). */
  @Get('search')
  search(@CurrentUserId() userId: string, @Query('q') q: string | undefined) {
    return this.people.searchUsers(userId, String(q ?? '').slice(0, 320))
  }

  @Post('requests/:id/accept')
  accept(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.people.acceptRequest(userId, id, AcceptConnectionInputSchema.parse(body ?? {}))
  }

  @Post('requests/:id/decline')
  @HttpCode(204)
  decline(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.people.declineRequest(userId, id)
  }
}

/** Requests to answer, and updates (answers to the user's own requests). */
@Controller('notifications')
@UseGuards(SupabaseAuthGuard)
export class NotificationsController {
  constructor(@Inject(PeopleService) private readonly people: PeopleService) {}

  @Get()
  list(@CurrentUserId() userId: string, @Query('before') before: string | undefined) {
    // ?before=<an update's at>: "Show more", the page of updates older than it.
    const at = before === undefined ? undefined : new Date(before)
    if (at && Number.isNaN(at.getTime())) throw new BadRequestException('before must be a date-time')
    return this.people.notifications(userId, at)
  }

  /** The user opened Notifications: updates up to `upTo` stop being new. */
  @Post('seen')
  @HttpCode(204)
  seen(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.people.markNotificationsSeen(userId, MarkNotificationsSeenInputSchema.parse(body ?? {}))
  }
}
