import { describe, expect, it } from 'vitest'
import { previewTarget } from '../src/dev/preview-logins.js'

const ADMIN = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres'
const app = (db: string, host = '127.0.0.1') => `postgresql://app_service:app_service_password@${host}:54322/${db}`

describe('previewTarget', () => {
  it('copies from main into the preview database the API uses', () => {
    expect(previewTarget(app('preview_t7'), ADMIN)).toEqual({
      mainUrl: ADMIN,
      previewUrl: 'postgresql://postgres:postgres@127.0.0.1:54322/preview_t7',
      database: 'preview_t7',
    })
  })

  it('is off on main, without the admin URL, or anywhere not local', () => {
    expect(previewTarget(app('postgres'), ADMIN)).toBeNull()
    expect(previewTarget(app('preview_t7'), undefined)).toBeNull()
    expect(previewTarget(app('preview_t7', 'db.example.com'), ADMIN)).toBeNull()
    expect(previewTarget(app('preview_t7'), 'postgresql://postgres:pw@db.example.com:5432/postgres')).toBeNull()
    expect(previewTarget('not a url', ADMIN)).toBeNull()
  })
})
