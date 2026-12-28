import { BlockPermutation, system, world } from '@minecraft/server'
import { statueId } from '../../shared/identifiers'
import { CELL_COUNT } from './SelfTestArena'
import type { SelfTestSuite } from './types'

const TEST_SPEED = 100
const POLL_TICKS = 5
const MAX_TICKS = 600
const FRESH_STATUE_ID = statueId('unoxidized')

export const randomTickSuite: SelfTestSuite = {
    name: 'random_tick',
    run: async ({ report, arena }) => {
        const cells = Array.from({ length: CELL_COUNT }, (_, index) => arena.cell(index))
        cells.forEach((cell) => cell.setPermutation(BlockPermutation.resolve(FRESH_STATUE_ID)))
        const previousSpeed = world.gameRules.randomTickSpeed
        report.info('random_tick', `randomTickSpeed goes from ${previousSpeed} to ${TEST_SPEED} for a few seconds, then back; crops nearby may grow`)
        const oxidized = (): number => cells.filter(({ typeId }) => typeId !== FRESH_STATUE_ID).length
        let ticks = 0
        try {
            world.gameRules.randomTickSpeed = TEST_SPEED
            while (oxidized() === 0 && ticks < MAX_TICKS) {
                await system.waitTicks(POLL_TICKS)
                ticks += POLL_TICKS
            }
        } finally {
            world.gameRules.randomTickSpeed = previousSpeed
        }
        const count = oxidized()
        report.check('random_tick: the engine oxidizes placed statues', count > 0, `${count} of ${CELL_COUNT} after ${ticks} ticks`)
    },
}
