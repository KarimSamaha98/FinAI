import { Body, Controller, Get, Inject, Param, Post, UseGuards } from '@nestjs/common'
import { AcceptInviteInputSchema } from 'shared-types'
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard.js'
import { CurrentUserId } from '../auth/current-user-id.decorator.js'
import { InvitesService } from './invites.service.js'

/**
 * Invite links (/invite/<token> in the web app). The preview is public: the
 * token is the capability, and the page needs it before the person has an
 * account. Accepting needs one.
 */
@Controller('invites')
export class InvitesController {
  constructor(@Inject(InvitesService) private readonly invites: InvitesService) {}

  /** Who invited them and what was split with them (no sign-in). */
  @Get(':token')
  preview(@Param('token') token: string) {
    return this.invites.preview(token)
  }

  /** Redeem: connects the signed-in user with the inviter. */
  @Post(':token/accept')
  @UseGuards(SupabaseAuthGuard)
  accept(@CurrentUserId() userId: string, @Param('token') token: string, @Body() body: unknown) {
    return this.invites.accept(userId, token, AcceptInviteInputSchema.parse(body ?? {}))
  }
}
