import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, UseGuards } from '@nestjs/common'
import {
  CreateExpenseGroupInputSchema,
  JoinExpenseGroupInputSchema,
  LinkEntryTransactionInputSchema,
  NewMemberInputSchema,
  RenameMemberInputSchema,
  SaveExpenseGroupEntryInputSchema,
  UpdateExpenseGroupInputSchema,
} from 'shared-types'
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js'
import { CurrentUserId } from '../auth/current-user-id.decorator.js'
import { ExpenseGroupsService } from './expense-groups.service.js'

/** Groups: trips and events with a shared tab. See docs/expense-groups.md. */
@Controller('expense-groups')
@UseGuards(SupabaseAuthGuard)
export class ExpenseGroupsController {
  constructor(@Inject(ExpenseGroupsService) private readonly groups: ExpenseGroupsService) {}

  @Get()
  list(@CurrentUserId() userId: string) {
    return this.groups.list(userId)
  }

  @Post()
  create(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.groups.create(userId, CreateExpenseGroupInputSchema.parse(body))
  }

  @Get(':id')
  detail(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.groups.detail(userId, id)
  }

  /** Rename, change the default currency, archive or unarchive. */
  @Patch(':id')
  update(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.update(userId, id, UpdateExpenseGroupInputSchema.parse(body))
  }

  /** Only an empty group, by whoever opened it. */
  @Delete(':id')
  remove(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.groups.remove(userId, id)
  }

  @Post(':id/members')
  addMember(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.addMember(userId, id, NewMemberInputSchema.parse(body))
  }

  @Patch(':id/members/:memberId')
  renameMember(@CurrentUserId() userId: string, @Param('id') id: string, @Param('memberId') memberId: string, @Body() body: unknown) {
    return this.groups.renameMember(userId, id, memberId, RenameMemberInputSchema.parse(body).displayName)
  }

  /** Someone with nothing in the ledger; or the user leaving (they stay on as a name). */
  @Delete(':id/members/:memberId')
  removeMember(@CurrentUserId() userId: string, @Param('id') id: string, @Param('memberId') memberId: string) {
    return this.groups.removeMember(userId, id, memberId)
  }

  @Post(':id/entries')
  addEntry(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.saveEntry(userId, id, SaveExpenseGroupEntryInputSchema.parse(body))
  }

  @Put(':id/entries/:entryId')
  updateEntry(@CurrentUserId() userId: string, @Param('id') id: string, @Param('entryId') entryId: string, @Body() body: unknown) {
    return this.groups.saveEntry(userId, id, SaveExpenseGroupEntryInputSchema.parse(body), entryId)
  }

  @Delete(':id/entries/:entryId')
  deleteEntry(@CurrentUserId() userId: string, @Param('id') id: string, @Param('entryId') entryId: string) {
    return this.groups.deleteEntry(userId, id, entryId)
  }

  /** The user's transactions that could be their side of this entry. */
  @Get(':id/entries/:entryId/candidates')
  candidates(@CurrentUserId() userId: string, @Param('id') id: string, @Param('entryId') entryId: string) {
    return this.groups.candidates(userId, id, entryId)
  }

  @Put(':id/entries/:entryId/transaction')
  link(@CurrentUserId() userId: string, @Param('id') id: string, @Param('entryId') entryId: string, @Body() body: unknown) {
    return this.groups.linkTransaction(userId, id, entryId, LinkEntryTransactionInputSchema.parse(body).transactionId)
  }

  @Delete(':id/entries/:entryId/transaction')
  unlink(@CurrentUserId() userId: string, @Param('id') id: string, @Param('entryId') entryId: string) {
    return this.groups.unlinkTransaction(userId, id, entryId)
  }

  /** The group's join link (made the first time). */
  @Post(':id/invite')
  invite(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.groups.invite(userId, id)
  }

  /** A new join link; the old one stops working. */
  @Post(':id/invite/renew')
  renewInvite(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.groups.renewInvite(userId, id)
  }
}

/**
 * Join links (/join/<token> in the web app). The preview is public: the
 * token is the capability. Joining needs an account.
 */
@Controller('group-invites')
export class GroupInvitesController {
  constructor(@Inject(ExpenseGroupsService) private readonly groups: ExpenseGroupsService) {}

  @Get(':token')
  preview(@Param('token') token: string) {
    return this.groups.preview(token)
  }

  @Post(':token/join')
  @UseGuards(SupabaseAuthGuard)
  join(@CurrentUserId() userId: string, @Param('token') token: string, @Body() body: unknown) {
    return this.groups.join(userId, token, JoinExpenseGroupInputSchema.parse(body ?? {}))
  }
}
