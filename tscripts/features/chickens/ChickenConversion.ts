import { system, type Entity, type Player, type PlayerInteractWithEntityBeforeEvent } from '@minecraft/server'
import { isAlive } from '../../shared/entity'
import { consumeHeldItem, heldItem } from '../../shared/heldItem'
import { oreChickenId } from '../../shared/identifiers'
import { ORE_CHICKENS } from './catalog'
import { readChickenState, spawnOreChicken } from './ChickenState'
import type { OreChicken } from './types'

const convert = (player: Player, target: Entity, itemId: string, { kind, conversion }: OreChicken): void => {
    if (!isAlive(target) || heldItem(player)?.typeId !== itemId) return
    const { dimension, location } = target
    const chicken = spawnOreChicken(oreChickenId(kind), dimension, location, readChickenState(target))
    chicken.setRotation(target.getRotation())
    target.remove()
    consumeHeldItem(player)
    if (conversion) dimension.playSound(conversion.sound, location)
}

export const convertChicken = (event: PlayerInteractWithEntityBeforeEvent): void => {
    const { player, target, itemStack } = event
    if (!itemStack) return
    const { typeId } = itemStack
    const chicken = ORE_CHICKENS.find(({ conversion }) => conversion?.source === target.typeId && conversion.item === typeId)
    if (!chicken) return
    event.cancel = true
    system.run(() => convert(player, target, typeId, chicken))
}
