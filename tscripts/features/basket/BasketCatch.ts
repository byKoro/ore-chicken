import { system, type Entity, type ItemStack, type Player, type PlayerInteractWithEntityBeforeEvent } from '@minecraft/server'
import { isAlive } from '../../shared/entity'
import { consumeHeldItem, heldItem, replaceHeldItem } from '../../shared/heldItem'
import { ITEM_IDS } from '../../shared/identifiers'
import { readChickenState } from '../chickens'
import { playCatch } from './BasketSounds'
import { BASKET_BY_CHICKEN, fillBasket, readBasket } from './BasketItem'
import { claimHand } from './HandLock'

const isFreeToCatch = (target: Entity): boolean =>
    target.getComponent('minecraft:leashable')?.isLeashed !== true && (target.getComponent('minecraft:rideable')?.getRiders().length ?? 0) === 0

export const receiveBasket = (player: Player, take: () => ItemStack | undefined): boolean => {
    if (heldItem(player)?.typeId !== ITEM_IDS.basket || !claimHand(player.id)) return false
    const container = player.getComponent('minecraft:inventory')?.container
    const basket = container && take()
    if (!basket) return false
    consumeHeldItem(player)
    if (heldItem(player)) {
        const leftover = container.addItem(basket)
        if (leftover) player.dimension.spawnItem(leftover, player.location)
    } else replaceHeldItem(player, basket)
    playCatch(player, { dimension: player.dimension, location: player.location, baby: readBasket(basket).baby })
    return true
}

const capture = (player: Player, target: Entity, basketId: string): void => {
    if (isAlive(target) && receiveBasket(player, () => fillBasket(basketId, readChickenState(target)))) target.remove()
}

export const catchWithBasket = (player: Player, target: Entity): void => {
    const basketId = BASKET_BY_CHICKEN.get(target.typeId)
    if (basketId && isFreeToCatch(target)) capture(player, target, basketId)
}

export const catchChicken = (event: PlayerInteractWithEntityBeforeEvent): void => {
    const { player, target, itemStack } = event
    if (itemStack?.typeId !== ITEM_IDS.basket) return
    const basketId = BASKET_BY_CHICKEN.get(target.typeId)
    if (!basketId || !isFreeToCatch(target)) return
    system.run(() => capture(player, target, basketId))
}
