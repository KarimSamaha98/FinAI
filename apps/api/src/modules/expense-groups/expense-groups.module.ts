import { Module } from '@nestjs/common'
import { ExpenseGroupsController, GroupInvitesController } from './expense-groups.controller.js'
import { ExpenseGroupsService } from './expense-groups.service.js'

// ExchangeRatesModule is global, so it isn't imported here.
@Module({
  controllers: [ExpenseGroupsController, GroupInvitesController],
  providers: [ExpenseGroupsService],
})
export class ExpenseGroupsModule {}
