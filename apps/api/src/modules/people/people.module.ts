import { Module } from '@nestjs/common'
import { ConnectionsController, ContactsController, NotificationsController, PeopleController, SharesController } from './people.controller.js'
import { PeopleService } from './people.service.js'
import { InvitesController } from './invites.controller.js'
import { InvitesService } from './invites.service.js'
import { ReportingModule } from '../reporting/reporting.module.js'

// ExchangeRatesModule is global, so it isn't imported here.
@Module({
  imports: [ReportingModule],
  controllers: [ContactsController, PeopleController, SharesController, ConnectionsController, NotificationsController, InvitesController],
  providers: [PeopleService, InvitesService],
})
export class PeopleModule {}
