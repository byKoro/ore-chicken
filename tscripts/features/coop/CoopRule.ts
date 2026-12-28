import { COOP, COOP_TIMES } from './catalog'
import type { CoopState } from './types'

const TICKS_PER_SECOND = 20
const AWAY_TICKS = 200

type Random = () => number

const between = ([min, max]: readonly [number, number], random: Random): number => Math.round((min + random() * (max - min)) * TICKS_PER_SECOND)

export const drawEgg = (random: Random = Math.random): number => between(COOP_TIMES.eggSeconds, random)

export const drawStay = (random: Random = Math.random): number => between(COOP_TIMES.insideSeconds, random)

export const drawChickStay = (random: Random = Math.random): number => between(COOP_TIMES.chickInsideSeconds, random)

export const growthEnd = (now: number): number => now + COOP_TIMES.growSeconds * TICKS_PER_SECOND

export const coopRate = (speedPercent: number): number => 1 + speedPercent / 100

export const isAway = ({ at }: CoopState, now: number): boolean => at !== undefined && now - at > AWAY_TICKS

export const workedSince = (state: CoopState, now: number, simulated: boolean): number => {
    const { at = now, rate } = state
    const elapsed = Math.min(Math.max(0, now - at), COOP.catchUpTicks)
    return elapsed * rate * (isAway(state, now) && !simulated ? COOP_TIMES.awayShare : 1)
}

export const layUntil = (eggIn: number, room: number, random: Random = Math.random): { readonly cycles: number; readonly eggIn: number } => {
    let left = eggIn
    let cycles = 0
    while (left <= 0 && cycles < room) {
        cycles++
        left += drawEgg(random)
    }
    return { cycles, eggIn: Math.max(0, left) }
}

const successes = (tries: number, percent: number, random: Random): number => {
    const chance = (percent % 100) / 100
    let count = tries * Math.floor(percent / 100)
    for (let attempt = 0; chance > 0 && attempt < tries; attempt++) if (random() < chance) count++
    return count
}

export const laidEggs = (cycles: number, production: number, random: Random = Math.random): number => cycles + successes(cycles, production, random)
