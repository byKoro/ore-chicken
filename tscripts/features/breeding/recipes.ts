import type { Odds } from '../../shared/GuaranteedDraw'
import type { ChickenKind } from '../chickens'

export interface BreedingRecipe extends Odds {
    readonly parents: readonly [ChickenKind, ChickenKind]
    readonly result: ChickenKind
}

const CROSS_ODDS: Odds = { chance: 0.4, guarantee: 5 }

const cross = (first: ChickenKind, second: ChickenKind, result: ChickenKind): BreedingRecipe => ({
    parents: [first, second],
    result,
    ...CROSS_ODDS,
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
