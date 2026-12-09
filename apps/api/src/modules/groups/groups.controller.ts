import { BadRequestException, Body, Controller, Delete, Get, Inject, Param, Post, Put, Query, UseGuards } from '@nestjs/common'
import { z } from 'zod'
import { SaveLinkInputSchema, SaveTransferInputSchema } from 'shared-types'
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js'
import { CurrentUserId } from '../auth/current-user-id.decorator.js'
import { GroupsService } from './groups.service.js'

/** Groups of the user's own transactions: links (a purchase and its refund) and transfers between accounts. */
@Controller('groups')
@UseGuards(SupabaseAuthGuard)
export class GroupsController {
  constructor(@Inject(GroupsService) private readonly groups: GroupsService) {}

  @Get()
  list(@CurrentUserId() userId: string) {
    return this.groups.list(userId)
  }

  /**
   * Transactions that can be linked, from any date or category (?currency=,
   * ?group= to count that link's own as free, ?q= to search descriptions,
   * ?account= for one account).
   */
  @Get('candidates')
  candidates(
    @CurrentUserId() userId: string,
    @Query('currency') currencyCode?: string,
    @Query('group') groupId?: string,
    @Query('q') search?: string,
    @Query('account') accountId?: string,
  ) {
    if (accountId && !z.string().uuid().safeParse(accountId).success) throw new BadRequestException('account must be an account id')
    return this.groups.linkCandidates(userId, {
      currencyCode: currencyCode || undefined,
      groupId: groupId || undefined,
      search: search || undefined,
      accountId: accountId || undefined,
    })
  }

  /** What could be the other side of a transfer with ?transaction=, from any date, likely ones first (?q= to search descriptions). */
  @Get('transfer-candidates')
  transferCandidates(@CurrentUserId() userId: string, @Query('transaction') transactionId: string, @Query('q') search?: string) {
    return this.groups.transferCandidates(userId, transactionId, search || undefined)
  }

  /** Matches transactions as a transfer between the user's accounts. Undo it with DELETE /groups/:id. */
  @Post('transfers')
  createTransfer(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.groups.saveTransfer(userId, SaveTransferInputSchema.parse(body))
  }

  @Get(':id')
  get(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.groups.get(userId, id)
  }

  /** Links transactions (a purchase and its refund). */
  @Post()
  create(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.groups.saveLink(userId, null, SaveLinkInputSchema.parse(body))
  }

  /** Replaces what's in a link. Fewer than two left unlinks it (returns null). */
  @Put(':id')
  update(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    return this.groups.saveLink(userId, id, SaveLinkInputSchema.parse(body))
  }

  @Delete(':id')
  delete(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.groups.delete(userId, id)
  }
}
