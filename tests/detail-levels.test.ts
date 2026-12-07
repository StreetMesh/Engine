// Ported from Studio's detail-levels test: the Engine switches levels exactly as Studio's Site page does.
import { describe, expect, it } from 'vitest'
import { chooseLevel, SWITCH_PIXELS } from '../src/detail-levels.ts'

// A cabin's levels: the original, then 8 cm and 25 cm of error.
const cabin = [0, 0.08, 0.25]
// What a pixel covers when a level's error spans exactly the switch.
const atSwitch = (error: number) => error / SWITCH_PIXELS

describe('choosing a level of detail', () => {
    it('shows the original up close', () => {
        expect(chooseLevel(cabin, 0, 0.001)).toBe(0)
    })

    it('shows the coarsest level whose error is under the switch, far enough away', () => {
        expect(chooseLevel(cabin, 0, atSwitch(0.08) * 1.5)).toBe(1)
        expect(chooseLevel(cabin, 0, atSwitch(0.25) * 1.5)).toBe(2)
    })

    it('takes a level over only once well inside its switch, and keeps it until well past it', () => {
        expect(chooseLevel(cabin, 0, atSwitch(0.08) * 1.05)).toBe(0)
        expect(chooseLevel(cabin, 1, atSwitch(0.08) * 0.95)).toBe(1)
        expect(chooseLevel(cabin, 1, atSwitch(0.08) * 0.8)).toBe(0)
    })

    it('always shows the original of a model with no levels', () => {
        expect(chooseLevel([0], 0, 100)).toBe(0)
    })
})
