import { ItemTypes } from '@minecraft/server'
import { BREEDING_RECIPES } from '../breeding'
import { FAVOURITE_REACH, ORE_CHICKENS_BY_ID } from '../chickens'
import { COOP, COOP_TIMES, EXPANDED_COOP } from '../coop'
import { BREEDING_CHAMBER, HATCHER, INCUBATOR } from '../machines'
import { NEST_RULES, NESTS } from '../nests'
import { UPGRADES } from '../upgrades'
import type { BookFacts } from './types'

export const bookFacts: BookFacts = {
    chickens: [...ORE_CHICKENS_BY_ID.values()],
    favouriteReach: FAVOURITE_REACH,
    recipes: BREEDING_RECIPES,
    nests: NESTS,
    nestRules: NEST_RULES,
    hatcher: HATCHER,
    incubator: INCUBATOR,
    chamber: BREEDING_CHAMBER,
    coop: COOP,
    coopTimes: COOP_TIMES,
    expandedCoop: EXPANDED_COOP,
    upgrades: UPGRADES,
    nameOf: (itemId) => {
        const key = ItemTypes.get(itemId)?.localizationKey
        return key ? { translate: key } : { text: itemId }
    },
}
