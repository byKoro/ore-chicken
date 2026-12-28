import { ItemStack, type RawMessage } from '@minecraft/server'
import { CHICKEN_STATE_PROPERTY_ID, filledBasketId, oreChickenId } from '../../shared/identifiers'
import { decodeChickenState, encodeChickenState, ORE_CHICKENS_BY_ID, type ChickenState } from '../chickens'

const chickens = [...ORE_CHICKENS_BY_ID.values()]

export const BASKET_BY_CHICKEN: ReadonlyMap<string, string> = new Map(chickens.map(({ kind }) => [oreChickenId(kind), filledBasketId(kind)]))
export const CHICKEN_BY_BASKET: ReadonlyMap<string, string> = new Map(chickens.map(({ kind }) => [filledBasketId(kind), oreChickenId(kind)]))

const loreLines = ({ baby, oxidation, waxed }: ChickenState): RawMessage[] => [
    { translate: baby ? 'oc.basket.chick' : 'oc.basket.adult' },
    ...(oxidation > 0 ? [{ translate: 'oc.basket.oxidation', with: [String(oxidation)] }] : []),
    ...(waxed ? [{ translate: 'oc.basket.waxed' }] : []),
]

export const fillBasket = (basketId: string, state: ChickenState): ItemStack => {
    const basket = new ItemStack(basketId)
    basket.setDynamicProperty(CHICKEN_STATE_PROPERTY_ID, encodeChickenState(state))
    basket.setLore(loreLines(state))
    if (state.nameTag) basket.nameTag = state.nameTag
    return basket
}

export const readBasket = (basket: ItemStack): ChickenState => ({
    ...decodeChickenState(basket.getDynamicProperty(CHICKEN_STATE_PROPERTY_ID)),
    nameTag: basket.nameTag ?? '',
})
