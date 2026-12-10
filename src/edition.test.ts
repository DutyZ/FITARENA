import { describe, expect, it } from 'vitest'
import { editionOf } from './edition.ts'

describe('edizione', () => {
  it('solo "public" è pubblica: tutto il resto (anche valori mancanti o sbagliati) è privata', () => {
    expect(editionOf('public')).toBe('public')
    for (const v of [undefined, '', 'private', 'Public', 'PUBLIC', 'prod', 1, null, true]) expect(editionOf(v), String(v)).toBe('private')
  })
})
