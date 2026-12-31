import type { WorkResult, WorkState, WorkSupply, WorkTiming } from './types'

const WORK_PER_TICK = 100

const workIn = (ticks: number, upgrade: number): number => ticks * (WORK_PER_TICK + upgrade)

export const workedTicks = (ticks: number, upgrade: number): number => workIn(ticks, upgrade) / WORK_PER_TICK

export const advanceWork = (
    previous: WorkState,
    { cycles, upgrade, bonus = 0 }: WorkSupply,
    now: number,
    { cycleTicks, catchUpTicks }: WorkTiming,
    finish: () => boolean,
): WorkResult => {
    const elapsed = previous.status === 'working' ? Math.min(Math.max(0, now - previous.updatedAt), catchUpTicks) + bonus : 0
    const cycle = cycleTicks * WORK_PER_TICK
    const total = Math.round(previous.progress * WORK_PER_TICK) + workIn(elapsed, previous.upgrade ?? 0)
    const finished = Math.min(cycles, Math.floor(total / cycle))

    let done = 0
    while (done < finished && finish()) done++
    const full = done < finished
    const status = full ? 'full' : done === cycles ? 'idle' : 'working'
    const left = full ? cycle : done === cycles ? 0 : total - done * cycle
    const working = status === 'working'

    return {
        state: { status, progress: left / WORK_PER_TICK, updatedAt: now, upgrade: working ? upgrade : undefined },
        done,
        ticksToNext: working ? Math.ceil((cycle - left) / workIn(1, upgrade)) : undefined,
    }
}
