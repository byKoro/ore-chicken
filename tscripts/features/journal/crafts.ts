import basket from '../../../Content/behavior_packs/OC_BP/recipes/oc/basket.recipe.json'
import breedingChamber from '../../../Content/behavior_packs/OC_BP/recipes/oc/breeding_chamber.recipe.json'
import coop from '../../../Content/behavior_packs/OC_BP/recipes/oc/coop.recipe.json'
import coopExpansion from '../../../Content/behavior_packs/OC_BP/recipes/oc/coop_expansion.recipe.json'
import hatcher from '../../../Content/behavior_packs/OC_BP/recipes/oc/hatcher.recipe.json'
import incubator from '../../../Content/behavior_packs/OC_BP/recipes/oc/incubator.recipe.json'
import guide from '../../../Content/behavior_packs/OC_BP/recipes/oc/journal.recipe.json'
import nest from '../../../Content/behavior_packs/OC_BP/recipes/oc/nest_wood.recipe.json'
import production1 from '../../../Content/behavior_packs/OC_BP/recipes/oc/upgrade_production_1.recipe.json'
import production2 from '../../../Content/behavior_packs/OC_BP/recipes/oc/upgrade_production_2.recipe.json'
import production3 from '../../../Content/behavior_packs/OC_BP/recipes/oc/upgrade_production_3.recipe.json'
import simulator from '../../../Content/behavior_packs/OC_BP/recipes/oc/upgrade_simulator.recipe.json'
import speed1 from '../../../Content/behavior_packs/OC_BP/recipes/oc/upgrade_speed_1.recipe.json'
import speed2 from '../../../Content/behavior_packs/OC_BP/recipes/oc/upgrade_speed_2.recipe.json'
import speed3 from '../../../Content/behavior_packs/OC_BP/recipes/oc/upgrade_speed_3.recipe.json'
import type { ChickenKind } from '../chickens'
import { CRAFT_SLOTS } from './pageCells'
import type { Craft, StepId } from './types'

const SIDE = 3
const MIDDLE_ROW = 3

interface Ingredient {
    readonly item?: string
    readonly tag?: string
}

interface Result {
    readonly count?: number
}

type RecipeFile =
    | {
          readonly 'minecraft:recipe_shaped': {
              readonly pattern: readonly string[]
              readonly key: Readonly<Record<string, Ingredient>>
              readonly result: Result
          }
      }
    | { readonly 'minecraft:recipe_shapeless': { readonly ingredients: readonly Ingredient[]; readonly result: Result } }

const idOf = ({ item, tag }: Ingredient): string | undefined => item ?? tag

const craftOf = (file: RecipeFile): Craft => {
    if ('minecraft:recipe_shapeless' in file) {
        const { ingredients, result } = file['minecraft:recipe_shapeless']
        const first = ingredients.length > SIDE ? 0 : MIDDLE_ROW
        const grid = Array.from({ length: CRAFT_SLOTS }, (_, slot) => ingredients[slot - first]).map((ingredient) => ingredient && idOf(ingredient))
        return { grid, amount: result.count ?? 1 }
    }
    const { pattern, key, result } = file['minecraft:recipe_shaped']
    const letters = Array.from({ length: SIDE }, (_, row) => (pattern[row] ?? '').padEnd(SIDE)).join('')
    return { grid: [...letters].map((letter) => (key[letter] ? idOf(key[letter]) : undefined)), amount: result.count ?? 1 }
}

export const CRAFTS: Readonly<Record<Exclude<StepId, ChickenKind>, Craft>> = {
    guide: craftOf(guide),
    nest: craftOf(nest),
    basket: craftOf(basket),
    hatcher: craftOf(hatcher),
    coop: craftOf(coop),
    coop_expansion: craftOf(coopExpansion),
    incubator: craftOf(incubator),
    breeding_chamber: craftOf(breedingChamber),
    speed_1: craftOf(speed1),
    speed_2: craftOf(speed2),
    speed_3: craftOf(speed3),
    production_1: craftOf(production1),
    production_2: craftOf(production2),
    production_3: craftOf(production3),
    simulator: craftOf(simulator),
}
