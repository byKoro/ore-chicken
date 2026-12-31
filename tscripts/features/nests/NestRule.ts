import { drawEgg, layUntil } from '../coop'
import { NEST_RULES } from './catalog'
import type { NestDefinition, NestState } from './types'

const TICKS_PER_SECOND = 20

export const arriveTicks = (random: () => number = Math.random): number => {
    const [min, max] = NEST_RULES.arriveSeconds
    return Math.round((min + random() * (max - min)) * TICKS_PER_SECOND)
}

export const attractsIn = ({ dimension }: NestDefinition, dimensionId: string): boolean =>
    dimension === undefined || dimensionId === `minecraft:${dimension}`

export const feedSeed = (dueAt: number): number => dueAt - NEST_RULES.seedSeconds * TICKS_PER_SECOND

export const hurried = (state: NestState, bonus: number): NestState =>
    bonus === 0 || state.dueAt === undefined ? state : { ...state, dueAt: state.dueAt - bonus }

export const nestLayTicks = (random: () => number = Math.random): number => Math.round(drawEgg(random) / NEST_RULES.wildSpeed)

export const FIRST_REST_TICKS = NEST_RULES.firstRestSeconds * TICKS_PER_SECOND

export const LAY_REST_TICKS = NEST_RULES.layRestSeconds * TICKS_PER_SECOND

export const catchUp = (eggs: number, overdue: number, random: () => number = Math.random): number =>
    eggs + layUntil(-Math.min(overdue, NEST_RULES.catchUpTicks) * NEST_RULES.wildSpeed, NEST_RULES.maxEggs - eggs, random).cycles
