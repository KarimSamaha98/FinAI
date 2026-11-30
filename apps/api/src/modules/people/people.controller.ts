import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, UseGuards } from '@nestjs/common'
import { CreateContactInputSchema, SaveSplitInputSchema, SettleUpInputSchema, UpdateContactInputSchema } from 'shared-types'
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js'
import { CurrentUserId } from '../auth/current-user-id.decorator.js'
import { PeopleService } from './people.service.js'

@Controller('contacts')
@UseGuards(SupabaseAuthGuard)
export class ContactsController {
  constructor(@Inject(PeopleService) private readonly people: PeopleService) {}

  @Get()
  list(@CurrentUserId() userId: string) {
    return this.people.listContacts(userId)
  }

  @Post()
  create(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.people.createContact(userId, CreateContactInputSchema.parse(body))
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

  @Get(':contactId')
  person(@CurrentUserId() userId: string, @Param('contactId') contactId: string) {
    return this.people.person(userId, contactId)
  }

  /** Transactions that could be this person's payment ("Match a payment"). */
  @Get(':contactId/settle-up/candidates')
  settleUpCandidates(@CurrentUserId() userId: string, @Param('contactId') contactId: string) {
    return this.people.settleUpCandidates(userId, contactId)
  }

  @Post(':contactId/settle-up')
  settleUp(@CurrentUserId() userId: string, @Param('contactId') contactId: string, @Body() body: unknown) {
    return this.people.settleUp(userId, contactId, SettleUpInputSchema.parse(body))
  }

  /** Lets go of one of their unpaid shares (it is removed). */
  @Post(':contactId/shares/:shareId/forgive')
  forgive(@CurrentUserId() userId: string, @Param('contactId') contactId: string, @Param('shareId') shareId: string) {
    return this.people.forgiveShare(userId, contactId, shareId)
  }
}

/** Sharing a transaction with people: its shares and what paid each, shown as a group. */
@Controller('shares')
@UseGuards(SupabaseAuthGuard)
export class SharesController {
  constructor(@Inject(PeopleService) private readonly people: PeopleService) {}

  /** Transactions that could pay its shares ("Mark as paid"). */
  @Get(':transactionId/payment-candidates')
  paymentCandidates(@CurrentUserId() userId: string, @Param('transactionId') transactionId: string) {
    return this.people.splitPaymentCandidates(userId, transactionId)
  }

  @Get(':transactionId')
  get(@CurrentUserId() userId: string, @Param('transactionId') transactionId: string) {
    return this.people.split(userId, transactionId)
  }

  /** Replaces the people the transaction is shared with and what paid each share. No shares: not shared. */
  @Put(':transactionId')
  save(@CurrentUserId() userId: string, @Param('transactionId') transactionId: string, @Body() body: unknown) {
    return this.people.saveSplit(userId, transactionId, SaveSplitInputSchema.parse(body))
  }
}
