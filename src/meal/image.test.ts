import { describe, expect, it } from 'vitest'
import { fitWithin, MAX_SIDE } from './image.ts'

describe('fitWithin', () => {
  it('riduce una foto da telefono mantenendo le proporzioni', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1024, height: 768 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 768, height: 1024 })
  })

  it('non ingrandisce le foto già piccole', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
    expect(fitWithin(MAX_SIDE, MAX_SIDE)).toEqual({ width: MAX_SIDE, height: MAX_SIDE })
  })

  it('mai dimensioni a zero, anche con immagini molto strette', () => {
    expect(fitWithin(10000, 3)).toEqual({ width: 1024, height: 1 })
  })
})
