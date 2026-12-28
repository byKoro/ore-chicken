import type { ChickenKind } from '../chickens'

export interface BreedingRecipe {
    readonly parents: readonly [ChickenKind, ChickenKind]
    readonly result: ChickenKind
    readonly chance: number
}

const CROSS_CHANCE = 0.4

const cross = (first: ChickenKind, second: ChickenKind, result: ChickenKind): BreedingRecipe => ({
    parents: [first, second],
    result,
    chance: CROSS_CHANCE,
})

export const BREEDING_RECIPES: readonly BreedingRecipe[] = [
    cross('stone', 'wood', 'coal'),
    cross('stone', 'clay', 'copper'),
    cross('stone', 'ice', 'lapis'),
    cross('sand', 'magma', 'quartz'),
    cross('coal', 'copper', 'iron'),
    cross('copper', 'lapis', 'redstone'),
    cross('lapis', 'quartz', 'amethyst'),
    cross('iron', 'redstone', 'gold'),
    cross('redstone', 'amethyst', 'emerald'),
    cross('gold', 'emerald', 'diamond'),
    cross('slime', 'coal', 'gunpowder'),
    cross('magma', 'ice', 'obsidian'),
    cross('magma', 'redstone', 'glowstone'),
    cross('end', 'emerald', 'experience'),
]
