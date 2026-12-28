import { GameMode, type ContainerSlot, type ItemStack, type Player } from '@minecraft/server'

const heldSlot = (player: Player): ContainerSlot | undefined =>
    player.getComponent('minecraft:inventory')?.container.getSlot(player.selectedSlotIndex)

export const heldItem = (player: Player): ItemStack | undefined => (player.isValid ? heldSlot(player)?.getItem() : undefined)

export const replaceHeldItem = (player: Player, item: ItemStack): void => {
    const slot = heldSlot(player)
    if (slot && player.getGameMode() !== GameMode.Creative) slot.setItem(item)
}

export const consumeHeldItem = (player: Player): void => {
    const slot = heldSlot(player)
    if (!slot || player.getGameMode() === GameMode.Creative) return
    if (slot.amount > 1) slot.amount -= 1
    else slot.setItem(undefined)
}

export const wearHeldItem = (player: Player): void => {
    const slot = heldSlot(player)
    const item = slot?.getItem()
    const durability = item?.getComponent('minecraft:durability')
    if (!slot || !item || !durability || durability.unbreakable || player.getGameMode() === GameMode.Creative) return
    const unbreaking = item.getComponent('minecraft:enchantable')?.getEnchantment('unbreaking')?.level ?? 0
    if (Math.random() >= 1 / (unbreaking + 1)) return
    if (durability.damage + 1 >= durability.maxDurability) {
        slot.setItem(undefined)
        player.dimension.playSound('random.break', player.location)
        return
    }
    durability.damage += 1
    slot.setItem(item)
}
