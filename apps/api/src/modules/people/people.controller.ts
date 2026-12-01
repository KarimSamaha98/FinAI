import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, UseGuards } from '@nestjs/common'
import { CreateContactInputSchema, LinkContactInputSchema, SaveSplitInputSchema, SettleUpInputSchema, UpdateContactInputSchema } from 'shared-types'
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

  /** Add another Frugal user (by exact email) as a person; they get you as a person too. */
  @Post('link')
  addLinked(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.people.addLinkedContact(userId, LinkContactInputSchema.parse(body))
  }

  /** Link an existing person to a Frugal user (by exact email). */
  @Post(':id/link')
  link(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.people.linkContact(userId, id, LinkContactInputSchema.parse(body))
  }

  /** Unlink (both sides become plain names again). */
  @Delete(':id/link')
  unlink(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.people.unlinkContact(userId, id)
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

  /** Transactions that could settle up with this person ("Match a transaction"). */
  @Get(':contactId/settle-up/candidates')
  settleUpCandidates(@CurrentUserId() userId: string, @Param('contactId') contactId: string) {
    return this.people.settleUpCandidates(userId, contactId)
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
