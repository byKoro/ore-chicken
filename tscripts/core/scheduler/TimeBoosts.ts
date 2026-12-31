import { system } from '@minecraft/server'

const FEWEST_TICKS = 5
const MOST_TICKS = 10

export type BoostFactor = () => number | undefined

export interface TimeBoost {
    readonly factor: number
    readonly bonus: number
}

interface RunningBoost {
    readonly factor: BoostFactor
    takenAt: number
}

const NO_BOOST: TimeBoost = { factor: 1, bonus: 0 }

export class TimeBoosts {
    private readonly running = new Map<string, RunningBoost>()

    start(key: string, factor: BoostFactor): void {
        this.running.forEach((boost, other) => {
            if (boost.factor() === undefined) this.running.delete(other)
        })
        this.running.set(key, { factor, takenAt: system.currentTick })
    }

    take(key: string, tick: number): TimeBoost {
        const boost = this.running.get(key)
        if (!boost) return NO_BOOST
        const factor = boost.factor()
        if (factor === undefined) {
            this.running.delete(key)
            return NO_BOOST
        }
        const bonus = (factor - 1) * Math.max(0, tick - boost.takenAt)
        boost.takenAt = tick
        return { factor, bonus }
    }
}

export const boostedWait = (wait: number, { factor }: TimeBoost): number =>
    factor === 1 ? wait : Math.min(wait, MOST_TICKS, Math.max(FEWEST_TICKS, Math.ceil(wait / factor)))

export const timeBoosts = new TimeBoosts()
