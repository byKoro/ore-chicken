import type { ChickenKind, OreChicken } from '../chickens'
import { BREEDING_RECIPES, type BreedingRecipe } from './recipes'

const recipeFor = (first: ChickenKind, second: ChickenKind): BreedingRecipe | undefined =>
    BREEDING_RECIPES.find(({ parents: [a, b] }) => (a === first && b === second) || (a === second && b === first))

export const canBreed = (first: OreChicken, second: OreChicken): boolean =>
    !first.sterile && !second.sterile && (first.kind === second.kind || recipeFor(first.kind, second.kind) !== undefined)

export const offspringOf = (first: OreChicken, second: OreChicken, fate: number): ChickenKind => {
    const recipe = recipeFor(first.kind, second.kind)
    if (!recipe) return first.kind
    if (fate < recipe.chance) return recipe.result
    return recipe.parents[fate < (1 + recipe.chance) / 2 ? 0 : 1]
}
