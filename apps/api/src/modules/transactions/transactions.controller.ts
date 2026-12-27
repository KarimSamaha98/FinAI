import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common'
import { CategorizeTransactionsInputSchema, CreateTransactionInputSchema, DeleteTransactionsInputSchema, DismissDuplicatesInputSchema, FlagTransactionsInputSchema, UpdateTransactionInputSchema } from 'shared-types'
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js'
import { CurrentUserId } from '../auth/current-user-id.decorator.js'
import { TransactionsService } from './transactions.service.js'
import { ReportingQueryService } from '../reporting/reporting-query.service.js'

@Controller('transactions')
@UseGuards(SupabaseAuthGuard)
export class TransactionsController {
  constructor(
    @Inject(TransactionsService) private readonly transactionsService: TransactionsService,
    @Inject(ReportingQueryService) private readonly reportingQueryService: ReportingQueryService,
  ) {}

  @Get()
  list(
    @CurrentUserId() userId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('categoryIds') categoryIds?: string,
    @Query('accountIds') accountIds?: string,
    @Query('uncategorized') uncategorized?: string,
    @Query('flagged') flagged?: string,
  ) {
    return this.transactionsService.list(userId, {
      uncategorizedOnly: uncategorized === 'true',
      flaggedOnly: flagged === 'true',
      dateRange: from || to ? { from, to } : undefined,
      categoryIds: categoryIds ? categoryIds.split(',').filter(Boolean) : undefined,
      accountIds: accountIds ? accountIds.split(',').filter(Boolean) : undefined,
    })
  }

  @Get('display')
  listDisplayRows(
    @CurrentUserId() userId: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('categoryIds') categoryIds?: string,
    @Query('accountIds') accountIds?: string,
    @Query('view') view?: string,
    @Query('flagged') flagged?: string,
    @Query('uncounted') uncounted?: string,
  ) {
    return this.reportingQueryService.listDisplayRows(
      userId,
      {
        flaggedOnly: flagged === 'true',
        dateRange: from || to ? { from, to } : undefined,
        categoryIds: categoryIds ? categoryIds.split(',').filter(Boolean) : undefined,
        accountIds: accountIds ? accountIds.split(',').filter(Boolean) : undefined,
        // The Transactions list shows reimbursements received (at 0, "paid back · not income") instead of hiding them.
        includeUncounted: uncounted === 'true',
      },
      view === 'nominal' ? 'nominal' : 'real',
    )
  }

  /** Sets of likely duplicates (same account, date, amount and description), for the clean-up page. */
  @Get('duplicates')
  duplicates(@CurrentUserId() userId: string) {
    return this.transactionsService.findDuplicates(userId)
  }

  /** "Not duplicates": the set stops being offered. */
  @Post('duplicates/dismiss')
  dismissDuplicates(@CurrentUserId() userId: string, @Body() body: unknown) {
    const input = DismissDuplicatesInputSchema.parse(body)
    return this.transactionsService.dismissDuplicates(userId, input.transactionIds)
  }

  /** Permanently delete several transactions (e.g. extra copies of duplicates). */
  @Post('delete')
  deleteMany(@CurrentUserId() userId: string, @Body() body: unknown) {
    const input = DeleteTransactionsInputSchema.parse(body)
    return this.transactionsService.deleteMany(userId, input.transactionIds)
  }

  @Get(':id')
  getById(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.transactionsService.getById(userId, id)
  }

  @Post()
  create(@CurrentUserId() userId: string, @Body() body: unknown) {
    const input = CreateTransactionInputSchema.parse(body)
    return this.transactionsService.create(userId, input)
  }

  @Post('categorize')
  categorize(@CurrentUserId() userId: string, @Body() body: unknown) {
    const input = CategorizeTransactionsInputSchema.parse(body)
    return this.transactionsService.categorize(userId, input)
  }

  /** Flag as needing attention, or clear the flags ("Mark as done"). */
  @Post('flag')
  flag(@CurrentUserId() userId: string, @Body() body: unknown) {
    const input = FlagTransactionsInputSchema.parse(body)
    return this.transactionsService.setFlagged(userId, input)
  }

  @Patch(':id')
  update(@CurrentUserId() userId: string, @Param('id') id: string, @Body() body: unknown) {
    const input = UpdateTransactionInputSchema.parse({ ...(body as object), id })
    return this.transactionsService.update(userId, id, input)
  }

  @Delete(':id')
  delete(@CurrentUserId() userId: string, @Param('id') id: string) {
    return this.transactionsService.delete(userId, id)
  }
}
