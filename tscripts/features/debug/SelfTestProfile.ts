import { system } from '@minecraft/server'
import { machines } from '../../core/machines'
import { ORE_CHICKENS_BY_ID } from '../chickens'
import { coops } from '../coop'
import { nests } from '../nests'
import { mixedMachines } from './SelfTestBoostRig'
import { field } from './SelfTestCoopField'
import { askHelper } from './SelfTestHelper'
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

interface Load {
    readonly mean: number
    readonly p99: number
    readonly worst: number
    readonly ticksPerSecond: number
}

const measure = async (): Promise<Load> => {
    const spent = new Map<number, number>()
    const tick = machines.tick.bind(machines)
    const learn = machines.learn.bind(machines)
    const signal = coops.signal.bind(coops)
    const nestTick = nests.tick.bind(nests)
    const timed =
        <Args extends unknown[]>(run: (...args: Args) => void) =>
        (...args: Args): void => {
            const start = Date.now()
            run(...args)
            spent.set(system.currentTick, (spent.get(system.currentTick) ?? 0) + Date.now() - start)
        }
    machines.tick = timed(tick)
    machines.learn = timed(learn)
    coops.signal = timed(signal)
    nests.tick = timed(nestTick)
    const start = Date.now()
    try {
        await system.waitTicks(WINDOW_TICKS)
    } finally {
        machines.tick = tick
        machines.learn = learn
        coops.signal = signal
        nests.tick = nestTick
    }
    const elapsed = Date.now() - start
    const times = [...spent.values()].sort((a, b) => a - b)
    return {
        mean: times.reduce((sum, value) => sum + value, 0) / WINDOW_TICKS,
        p99: times[Math.floor(times.length * 0.99)] ?? 0,
        worst: times.at(-1) ?? 0,
        ticksPerSecond: (WINDOW_TICKS * 1000) / elapsed,
    }
}

const text = ({ mean, p99, worst, ticksPerSecond }: Load): string =>
    `${mean.toFixed(3)} ms per tick, p99 ${p99} ms, worst ${worst} ms, ${ticksPerSecond.toFixed(1)} ticks per second`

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
            report.info('profile: empty yard', text(await measure()))
            mixedMachines(yard, MACHINES)
            await system.waitTicks(SETTLE_TICKS)
            report.info('profile: machines', text(await measure()))
            Array.from({ length: CHICKENS }, (_, index) => {
                const kinds = [...ORE_CHICKENS_BY_ID.keys()]
                return arena.dimension.spawnEntity(kinds[index % kinds.length], yard.block(1 + (index % 20), 17 + (index % 6)).bottomCenter())
            })
            await system.waitTicks(SETTLE_TICKS)
            const full = await measure()
            report.check(
                'profile: 10 players, 100 loose chickens and 50 machines',
                joined && full.mean < MEAN_LIMIT_MS && full.p99 < P99_LIMIT_MS && full.ticksPerSecond > 19,
                text(full),
            )
        } finally {
            await askHelper(player, 'disperse')
            player.teleport(home)
            await yard.destroy()
        }
    },
}
