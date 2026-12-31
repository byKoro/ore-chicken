import { system } from '@minecraft/server'
import { coops } from '../coop'
import { machines } from '../machines'
import { Nest, nests } from '../nests'

export interface Load {
    readonly mean: number
    readonly p99: number
    readonly worst: number
    readonly ticksPerSecond: number
    readonly coopWakes: number
    readonly nestWakes: number
}

export const measureLoad = async (windowTicks: number, during?: () => Promise<void>): Promise<Load> => {
    const spent = new Map<number, number>()
    const [plainCoop] = coops.kinds
    const saveState = Nest.prototype.saveState
    const originals = {
        tick: machines.tick.bind(machines),
        learn: machines.learn.bind(machines),
        signal: coops.signal.bind(coops),
        nestTick: nests.tick.bind(nests),
        nestLearn: nests.learn.bind(nests),
        coopRun: plainCoop.run.bind(plainCoop),
    }
    let coopWakes = 0
    let nestWakes = 0
    const timed =
        <Args extends unknown[]>(run: (...args: Args) => void) =>
        (...args: Args): void => {
            const start = Date.now()
            run(...args)
            spent.set(system.currentTick, (spent.get(system.currentTick) ?? 0) + Date.now() - start)
        }
    machines.tick = timed(originals.tick)
    machines.learn = timed(originals.learn)
    coops.signal = timed(originals.signal)
    nests.tick = timed(originals.nestTick)
    nests.learn = timed(originals.nestLearn)
    plainCoop.run = (...args): ReturnType<typeof originals.coopRun> => {
        coopWakes += 1
        return originals.coopRun(...args)
    }
    Nest.prototype.saveState = function (state): void {
        nestWakes += 1
        saveState.call(this, state)
    }
    const start = Date.now()
    const from = system.currentTick
    try {
        await during?.()
        await system.waitTicks(windowTicks)
    } finally {
        machines.tick = originals.tick
        machines.learn = originals.learn
        coops.signal = originals.signal
        nests.tick = originals.nestTick
        nests.learn = originals.nestLearn
        plainCoop.run = originals.coopRun
        Nest.prototype.saveState = saveState
    }
    const ticks = system.currentTick - from
    const times = [...spent.values()].sort((a, b) => a - b)
    return {
        mean: times.reduce((sum, value) => sum + value, 0) / ticks,
        p99: times[Math.floor(times.length * 0.99)] ?? 0,
        worst: times.at(-1) ?? 0,
        ticksPerSecond: (ticks * 1000) / (Date.now() - start),
        coopWakes,
        nestWakes,
    }
}

export const describeLoad = ({ mean, p99, worst, ticksPerSecond, coopWakes, nestWakes }: Load): string =>
    `${mean.toFixed(3)} ms per tick, p99 ${p99} ms, worst ${worst} ms, ${ticksPerSecond.toFixed(1)} ticks per second, ${coopWakes} coop and ${nestWakes} nest wakes`
