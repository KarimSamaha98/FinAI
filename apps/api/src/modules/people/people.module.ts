import { Module } from '@nestjs/common'
import { ContactsController, PeopleController, SharesController } from './people.controller.js'
import { PeopleService } from './people.service.js'
import { ReportingModule } from '../reporting/reporting.module.js'

// ExchangeRatesModule is global, so it isn't imported here.
@Module({
  imports: [ReportingModule],
  controllers: [ContactsController, PeopleController, SharesController],
  providers: [PeopleService],
})
export class PeopleModule {}
