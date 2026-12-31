import { system } from '@minecraft/server'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { mixedMachines } from './SelfTestBoostRig'
import { field } from './SelfTestCoopField'
import { askHelper } from './SelfTestHelper'
import { describeLoad, measureLoad } from './SelfTestLoad'
import type { SelfTestContext, SelfTestSuite } from './types'

const FAR_OFFSET = 1600
const WIDTH = 24
const DEPTH = 24
const CROWD = 9
const CHICKENS = 100
const MACHINES = 50
const SETTLE_TICKS = 300
const WINDOW_TICKS = 1200
const MEAN_LIMIT_MS = 2
const P99_LIMIT_MS = 25

export const profileSuite: SelfTestSuite = {
    name: 'profile',
    run: async ({ player, report, arena }: SelfTestContext): Promise<void> => {
        const home = player.location
        const origin = arena.cell(0).location
        const yard = field(arena.dimension, { x: origin.x - FAR_OFFSET, y: origin.y, z: origin.z }, WIDTH, DEPTH, 'oc_profile')
        try {
            await yard.load()
            yard.build()
            player.teleport(yard.block(10, 7).bottomCenter())
            const joined = await askHelper(player, 'crowd', {
                locations: Array.from({ length: CROWD }, (_, index) => yard.block(1 + 2 * index, 13).bottomCenter()),
            })
            await system.waitTicks(100)
            report.info('profile: empty yard', describeLoad(await measureLoad(WINDOW_TICKS)))
            mixedMachines(yard, MACHINES)
            await system.waitTicks(SETTLE_TICKS)
            report.info('profile: machines', describeLoad(await measureLoad(WINDOW_TICKS)))
            Array.from({ length: CHICKENS }, (_, index) => {
                const kinds = [...ORE_CHICKENS_BY_ID.keys()]
                return arena.dimension.spawnEntity(kinds[index % kinds.length], yard.block(1 + (index % 20), 17 + (index % 6)).bottomCenter())
            })
            await system.waitTicks(SETTLE_TICKS)
            const full = await measureLoad(WINDOW_TICKS)
            report.check(
                'profile: 10 players, 100 loose chickens and 50 machines',
                joined && full.mean < MEAN_LIMIT_MS && full.p99 < P99_LIMIT_MS && full.ticksPerSecond > 19,
                describeLoad(full),
            )
        } finally {
            await askHelper(player, 'disperse')
            player.teleport(home)
            await yard.destroy()
        }
    },
}
