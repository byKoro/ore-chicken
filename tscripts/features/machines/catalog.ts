import { BREEDING_CHAMBER_ID, HATCHER_ID, INCUBATOR_ID, INCUBATOR_VISUAL_ID } from '../../shared/identifiers'
import type { ChamberDefinition, HatcherDefinition, IncubatorDefinition } from './types'

const TICKS_PER_SECOND = 20

const TIMING = {
    catchUpTicks: 2 * 60 * 60 * TICKS_PER_SECOND,
} as const

export const HATCHER: HatcherDefinition = {
    ...TIMING,
    blockId: HATCHER_ID,
    titleKey: 'oc.hatcher.title',
    slotCount: 11,
    gauges: [
        { slot: 9, picture: 'arrow', smooth: true },
    ],
    slots: { input: 0, outputs: [2, 3, 4, 5, 6, 7], upgrades: [8, 1, 10] },
    upgrades: ['speed', 'production'],
    cycleTicks: 10 * TICKS_PER_SECOND,
    shellChance: 0.3,
    itemOdds: { chance: 0.6, guarantee: 4 },
}

export const INCUBATOR: IncubatorDefinition = {
    ...TIMING,
    blockId: INCUBATOR_ID,
    visualId: INCUBATOR_VISUAL_ID,
    titleKey: 'oc.incubator.title',
    slotCount: 8,
    gauges: [
        { slot: 6, picture: 'arrow', smooth: true },
    ],
    slots: { input: 0, baskets: 1, outputs: [2], upgrade: 5, grown: 7, retired: [3, 4] },
    upgrades: ['speed'],
    cycleTicks: 60 * TICKS_PER_SECOND,
    sound: { ids: ['oc.machine.incubator'], pitch: [1, 1], everyTicks: [5 * TICKS_PER_SECOND, 5 * TICKS_PER_SECOND] },
}

export const BREEDING_CHAMBER: ChamberDefinition = {
    ...TIMING,
    blockId: BREEDING_CHAMBER_ID,
    titleKey: 'oc.breeding_chamber.title',
    slotCount: 12,
    gauges: [
        { slot: 10, picture: 'heart', smooth: true },
    ],
    slots: { parents: [0, 1], feed: 2, baskets: 4, outputs: [6], upgrade: 9, offspring: 11, retired: [3, 5, 7, 8] },
    feedId: 'minecraft:wheat_seeds',
    feedPerChick: 2,
    upgrades: ['speed'],
    cycleTicks: 60 * TICKS_PER_SECOND,
    sound: { ids: ['mob.chicken.say', 'mob.picky_chicken.say'], pitch: [0.8, 1.25], everyTicks: [6 * TICKS_PER_SECOND, 16 * TICKS_PER_SECOND] },
}
