import { system, type Block } from '@minecraft/server'
import { machineTime } from '../../core/scheduler/MachineClock'
import { BREEDING_CHAMBER_ID, INCUBATOR_ID, ITEM_IDS, upgradeId } from '../../shared/identifiers'
import type { ChickenKind } from '../chickens'
import { COOP } from '../coop'
import { BREEDING_CHAMBER, HATCHER, INCUBATOR } from '../machines'
import type { UpgradeEffect } from '../upgrades'
import type { CoopContext } from './SelfTestCoopContext'
import { coopStateOf, favouriteOf, house, placeCoop, settle } from './SelfTestCoopRig'
import type { Field } from './SelfTestCoopField'
import { basketWith, placeFacing, put, stack } from './SelfTestFlowRig'
import { amountAt, place as placeHatcher, stateOf } from './SelfTestHatcherRig'

const HATCH_EGGS = 64
const SETTLE_TICKS = 40
export const WINDOW_TICKS = 100

export const upgradeStack = (family: UpgradeEffect, level?: number): ReturnType<typeof stack> => stack(upgradeId(family, level))

export interface Sample {
    readonly work: number
    readonly at: number
}

export type Probe = () => Sample

export const standBy = async ({ player, room }: CoopContext): Promise<void> => {
    player.teleport(room.block(4, 0).bottomCenter(), { facingLocation: room.block(4, 4).center() })
    await system.waitTicks(5)
}

export const hatcherAt = (block: Block, kind: ChickenKind = 'coal'): Probe => {
    placeHatcher(block, { kind, amount: HATCH_EGGS })
    return () => {
        const { progress, updatedAt } = stateOf(block)
        return { work: (HATCH_EGGS - amountAt(block, HATCHER.slots.input)) * HATCHER.cycleTicks + progress, at: updatedAt }
    }
}

const cycleProbe = (block: Block): Probe => () => {
    const { progress, updatedAt } = stateOf(block)
    return { work: progress, at: updatedAt }
}

export const incubatorAt = (block: Block): Probe => {
    placeFacing(block, INCUBATOR_ID)
    put(block, INCUBATOR.slots.input, basketWith('stone', { baby: true }))
    put(block, INCUBATOR.slots.baskets, stack(ITEM_IDS.basket))
    return cycleProbe(block)
}

export const chamberAt = (block: Block): Probe => {
    placeFacing(block, BREEDING_CHAMBER_ID)
    BREEDING_CHAMBER.slots.parents.forEach((slot) => put(block, slot, basketWith('stone')))
    put(block, BREEDING_CHAMBER.slots.feed, stack(BREEDING_CHAMBER.feedId, 8))
    put(block, BREEDING_CHAMBER.slots.baskets, stack(ITEM_IDS.basket, 8))
    return cycleProbe(block)
}

export const coopProbe = (block: Block, index = 0): Probe => () => {
    const { at = machineTime(), slots } = coopStateOf(block)
    return { work: -(slots[index].eggIn ?? 0), at }
}

export const coopAt = async (block: Block, kind: ChickenKind = 'stone'): Promise<Probe> => {
    placeCoop(block)
    block.offset({ x: 1, y: -1, z: 0 })?.setType(favouriteOf(kind))
    house(block, 0, { kind, name: `${kind} layer` })
    await settle(block)
    return coopProbe(block)
}

export const installCoop = (block: Block, ...upgrades: ReturnType<typeof stack>[]): void =>
    upgrades.forEach((upgrade, index) => put(block, COOP.slots.upgrades[index], upgrade))

export const ratesOf = async (probes: readonly Probe[], settle = SETTLE_TICKS, window = WINDOW_TICKS): Promise<number[]> => {
    await system.waitTicks(settle)
    const before = probes.map((probe) => probe())
    await system.waitTicks(window)
    return probes.map((probe, index) => {
        const after = probe()
        return (after.work - before[index].work) / (after.at - before[index].at)
    })
}

export const near = (rate: number, expected: number): boolean => Math.abs(rate - expected) < 0.01

export const rigged = async <Result>(value: number, run: () => Promise<Result>): Promise<Result> => {
    const random = Math.random
    Math.random = (): number => value
    try {
        return await run()
    } finally {
        Math.random = random
    }
}

export const layFavourite = (context: CoopContext, x: number, z: number, kind: ChickenKind = 'stone'): void =>
    context.room.block(x + 1, z, -1).setType(favouriteOf(kind))

const MIXED: readonly ((block: Block, index: number) => void)[] = [
    (block, index) => {
        placeCoop(block)
        for (const slot of [0, 1]) house(block, slot, { kind: 'stone', name: `p${index}-${slot}` })
    },
    (block) => void hatcherAt(block),
    (block) => void incubatorAt(block),
    (block) => void chamberAt(block),
]

export const mixedMachines = (yard: Field, count: number): readonly Block[] => {
    const blocks = Array.from({ length: count }, (_, index) => yard.block(2 * (index % 10), 3 * Math.floor(index / 10)))
    blocks.forEach((_, index) => yard.block(2 * (index % 10) + 1, 3 * Math.floor(index / 10), -1).setType(favouriteOf('stone')))
    blocks.forEach((block, index) => MIXED[index % MIXED.length](block, index))
    return blocks
}
