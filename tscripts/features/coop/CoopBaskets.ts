import { ItemStack, system, type Block, type Player, type PlayerInteractWithBlockBeforeEvent } from '@minecraft/server'
import { ITEM_IDS } from '../../shared/identifiers'
import { CHICKEN_BY_BASKET, receiveBasket, releaseHeldChicken } from '../basket'
import { coopOf } from './CoopHalves'
import { coops } from './Coops'

const takeOut = (player: Player, coop: Block): void => {
    receiveBasket(player, () => coops.takeOut(coop))
}

const letGo = (player: Player, coop: Block): void => {
    const door = coops.doorOf(coop)
    if (door) releaseHeldChicken(player, coop.dimension, door)
}

const actionFor = ({ typeId }: ItemStack, coop: Block): typeof takeOut | undefined => {
    if (CHICKEN_BY_BASKET.has(typeId)) return letGo
    return typeId === ITEM_IDS.basket && coops.hasResident(coop) ? takeOut : undefined
}

export const useBasketOnCoop = (event: PlayerInteractWithBlockBeforeEvent): void => {
    const { block, itemStack, player, isFirstEvent } = event
    const coop = coopOf(block)
    const action = itemStack && coops.isCoop(coop) ? actionFor(itemStack, coop) : undefined
    if (!action) return
    event.cancel = true
    if (isFirstEvent) system.run(() => action(player, coop))
}
