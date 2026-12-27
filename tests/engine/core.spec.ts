import { describe, expect, it } from 'vitest'
import { SHAPES, candidatesOf, conflictsOf, digitsOf, lowest, popcount, sees, type ShapeKey } from '../../src/engine/shape.ts'
import { decode, encode } from '../../src/engine/codec.ts'
import { rng } from '../../src/engine/rng.ts'
import { fill, isUnique, solverFor } from '../../src/engine/solver.ts'
import { dig, orbit } from '../../src/engine/dig.ts'

const keys = Object.keys(SHAPES) as ShapeKey[]

describe.each(keys)('shape %s', key => {
  const shape = SHAPES[key]
  it('has units and peers of the right size', () => {
    expect(shape.units).toHaveLength(3 * shape.n)
    for (const unit of shape.units) expect(new Set(unit).size).toBe(shape.n)
    const peers = 2 * (shape.n - 1) + (shape.r - 1) * (shape.c - 1)
    for (let cell = 0; cell < shape.size; cell++) {
      expect(shape.peers[cell]).toHaveLength(peers)
      expect(shape.peers[cell]!.every(p => sees(shape, p, cell))).toBe(true)
    }
  })
  it('fills, digs and solves back to the same board', () => {
    const random = rng(`core-${key}`)
    const full = fill(shape, random)
    expect(conflictsOf(shape, full).size).toBe(0)
    expect(full.every(d => d >= 1 && d <= shape.n)).toBe(true)
    const puzzle = dig(shape, full, random, 'turn', Math.round(shape.size * 0.42))
    expect(isUnique(shape, puzzle)).toBe(true)
    expect(encode(solverFor(shape)(puzzle).solution!)).toBe(encode(full))
    for (let cell = 0; cell < shape.size; cell++) expect(Boolean(puzzle[cell])).toBe(Boolean(puzzle[shape.size - 1 - cell]))
    expect(encode(decode(encode(puzzle))!.grid)).toBe(encode(puzzle))
  })
  it('sees a second solution', () => {
    expect(solverFor(shape)(new Uint8Array(shape.size), { limit: 2 }).count).toBe(2)
    expect(isUnique(shape, new Uint8Array(shape.size))).toBe(false)
  })
})

describe('known boards', () => {
  const known: [string, string, string][] = [
    ['17 givens', '000000010400000000020000000000050407008000300001090000300400200050100000000806000', '693784512487512936125963874932651487568247391741398625319475268856129743274836159'],
    ['Inkala 2012', '800000000003600000070090200050007000000045700000100030001000068008500010090000400', '812753649943682175675491283154237896369845721287169534521974368438526917796318452'],
  ]
  it.each(known)('%s', (_name, givens, solution) => {
    const { shape, grid } = decode(givens)!
    const result = solverFor(shape)(grid)
    expect(result.count).toBe(1)
    expect(encode(result.solution!)).toBe(solution)
  })
  it('finds no solution where there is none', () => {
    const { shape, grid } = decode('550000000' + '0'.repeat(72))!
    expect(solverFor(shape)(grid).count).toBe(0)
  })
  it('refuses text that is no board', () => {
    expect(decode('123')).toBeNull()
    expect(decode('A' + '.'.repeat(80))).toBeNull()
  })
})

describe('small parts', () => {
  it('counts and lists bits', () => {
    expect(popcount(0b101101)).toBe(4)
    expect(digitsOf(0b101)).toEqual([1, 3])
    expect(lowest(0b1000)).toBe(4)
    expect(lowest(0)).toBe(0)
  })
  it('gives open candidates only', () => {
    const { shape, grid } = decode('1' + '.'.repeat(80))!
    const c = candidatesOf(shape, grid)
    expect(c[0]).toBe(0)
    expect(digitsOf(c[1]!)).toEqual([2, 3, 4, 5, 6, 7, 8, 9])
    expect(digitsOf(c[80]!)).toHaveLength(9)
  })
  it('keeps orbits closed', () => {
    for (const symmetry of ['turn', 'left-right', 'up-down', 'quarter'] as const)
      for (const cell of [0, 7, 40, 63]) for (const other of orbit(SHAPES['9'], cell, symmetry))
        expect(orbit(SHAPES['9'], other, symmetry).sort()).toEqual(orbit(SHAPES['9'], cell, symmetry).sort())
  })
  it('repeats itself from a seed', () => {
    expect(encode(fill(SHAPES['12'], rng('same')))).toBe(encode(fill(SHAPES['12'], rng('same'))))
    expect(encode(fill(SHAPES['12'], rng('same')))).not.toBe(encode(fill(SHAPES['12'], rng('other'))))
  })
})
