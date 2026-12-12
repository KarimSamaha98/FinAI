import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { FastifyRequest } from 'fastify'
import type { Env } from '../../config/env.js'
import { PreviewLogins, previewTarget } from '../../dev/preview-logins.js'

export interface AuthenticatedRequest extends FastifyRequest {
  userId: string
}

/**
 * Supabase Auth signs user session tokens asymmetrically (ES256) and
 * publishes the verification key at this well-known JWKS endpoint — this is
 * the current recommended verification method and works identically against
 * both local `supabase start` and a real cloud project. `createRemoteJWKSet`
 * caches the key set and re-fetches only on a `kid` cache miss, so this must
 * be constructed once and reused, not per-request.
 */
@Injectable()
export class SupabaseAuthGuard implements CanActivate {
  private readonly jwks: ReturnType<typeof createRemoteJWKSet>
  /** Branch previews only: copies a login the preview DB doesn't have yet (null everywhere else). */
  private readonly previewLogins: PreviewLogins | null

  constructor(@Inject(ConfigService) private readonly config: ConfigService<Env, true>) {
    const supabaseUrl = this.config.get('SUPABASE_URL', { infer: true })
    this.jwks = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`))
    const target = previewTarget(this.config.get('DATABASE_URL', { infer: true }), this.config.get('PREVIEW_ADMIN_DATABASE_URL', { infer: true }))
    this.previewLogins = target ? sharedPreviewLogins(target) : null
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const authHeader = request.headers.authorization
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token')
    }

    const token = authHeader.slice('Bearer '.length)
    let userId: string
    try {
      const { payload } = await jwtVerify(token, this.jwks)
      if (!payload.sub) {
        throw new UnauthorizedException('Invalid token payload')
      }
      userId = payload.sub
    } catch {
      throw new UnauthorizedException('Invalid or expired token')
    }
    if (this.previewLogins) {
      // An account made after the preview DB was copied: bring its login across first.
      try {
        if (await this.previewLogins.ensure(userId)) console.log(`[preview] copied login ${userId} into ${this.previewLogins.target.database}`)
      } catch (error) {
        console.warn(`[preview] couldn't copy login ${userId}:`, error instanceof Error ? error.message : error)
      }
    }
    request.userId = userId
    return true
  }
}

// One copier per process (the guard is instantiated per module that uses it).
let shared: PreviewLogins | null = null
function sharedPreviewLogins(target: NonNullable<ReturnType<typeof previewTarget>>): PreviewLogins {
  shared ??= new PreviewLogins(target)
  return shared
}
