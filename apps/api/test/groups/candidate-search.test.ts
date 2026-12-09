import { describe, expect, it } from 'vitest'
import { containsPattern } from '../../src/modules/groups/candidate-search.js'

describe('containsPattern', () => {
  it('no search for a blank query', () => {
    expect(containsPattern(undefined)).toBeNull()
    expect(containsPattern('   ')).toBeNull()
  })

  it('matches the trimmed query anywhere', () => {
    expect(containsPattern('  rent ')).toBe('%rent%')
  })

  it('takes LIKE wildcards and the escape character literally', () => {
    expect(containsPattern('50%_off\\x')).toBe('%50\\%\\_off\\\\x%')
  })
})
