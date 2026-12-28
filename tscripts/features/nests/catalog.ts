import type { NestDefinition } from './types'

const TICKS_PER_SECOND = 20

export const NEST_RULES = {
    seatPixels: 9,
    arriveSeconds: [240, 360],
    seedSeconds: 20,
    wildSpeed: 0.5,
    firstRestSeconds: 60,
    layRestSeconds: 5,
    maxEggs: 4,
    catchUpTicks: 2 * 60 * 60 * TICKS_PER_SECOND,
} as const

const SEEDS: ReadonlySet<string> = new Set([
    'minecraft:wheat_seeds',
    'minecraft:beetroot_seeds',
    'minecraft:melon_seeds',
    'minecraft:pumpkin_seeds',
    'minecraft:torchflower_seeds',
    'minecraft:pitcher_pod',
])
const SEED_SUFFIX = '_seeds'

export const isSeed = (itemId: string): boolean => SEEDS.has(itemId) || itemId.endsWith(SEED_SUFFIX)

export const NESTS: readonly NestDefinition[] = [
    {
        kind: 'clay',
        ingredient: 'minecraft:clay',
        blockSound: 'gravel',
    },
    {
        kind: 'wood',
        ingredient: 'minecraft:oak_log',
        blockSound: 'wood',
    },
    {
        kind: 'stone',
        ingredient: 'minecraft:cobblestone',
        blockSound: 'stone',
    },
    {
        kind: 'sand',
        ingredient: 'minecraft:sand',
        blockSound: 'sand',
    },
    {
        kind: 'ice',
        ingredient: 'minecraft:snow',
        blockSound: 'snow',
    },
    {
        kind: 'slime',
        ingredient: 'minecraft:mud',
        blockSound: 'mud',
    },
    {
        kind: 'magma',
        ingredient: 'minecraft:netherrack',
        blockSound: 'netherrack',
        dimension: 'nether',
    },
    {
        kind: 'end',
        ingredient: 'minecraft:end_stone',
        blockSound: 'stone',
        dimension: 'the_end',
    },
]
