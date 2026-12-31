import { world } from '@minecraft/server'
import { isHit, missesAfter, type GuaranteedDraw } from '../../shared/GuaranteedDraw'
import { crossMissesPropertyId } from '../../shared/identifiers'
import type { ChickenKind, OreChicken } from '../chickens'
import { BREEDING_RECIPES, type BreedingRecipe } from './recipes'

const recipeFor = (first: ChickenKind, second: ChickenKind): BreedingRecipe | undefined =>
    BREEDING_RECIPES.find(({ parents: [a, b] }) => (a === first && b === second) || (a === second && b === first))

export const canBreed = (first: OreChicken, second: OreChicken): boolean =>
    !first.sterile && !second.sterile && (first.kind === second.kind || recipeFor(first.kind, second.kind) !== undefined)

export const offspringOf = (recipe: BreedingRecipe, draw: GuaranteedDraw): ChickenKind => {
    const { parents, result, chance } = recipe
    if (isHit(draw, recipe)) return result
    return parents[draw.fate < (1 + chance) / 2 ? 0 : 1]
}

const drawOf = ({ result }: BreedingRecipe, fate: number): GuaranteedDraw => {
    const misses = world.getDynamicProperty(crossMissesPropertyId(result))
    return { misses: typeof misses === 'number' ? misses : 0, fate }
}

export const upcomingOffspring = (first: OreChicken, second: OreChicken, fate: number): ChickenKind => {
    const recipe = recipeFor(first.kind, second.kind)
    return recipe ? offspringOf(recipe, drawOf(recipe, fate)) : first.kind
}

export const countBirth = (first: OreChicken, second: OreChicken, fate: number): void => {
    const recipe = recipeFor(first.kind, second.kind)
    if (recipe) world.setDynamicProperty(crossMissesPropertyId(recipe.result), missesAfter(drawOf(recipe, fate), recipe))
}
