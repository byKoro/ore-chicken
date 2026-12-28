import { system, type Container, type GameMode, type ItemStack, type Player } from '@minecraft/server'

const HOTBAR_SLOTS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const

export interface TestHand {
    readonly container: Container
    hold(item?: ItemStack): void
    held(): ItemStack | undefined
}

const inventoryOf = (player: Player): Container => {
    const container = player.getComponent('minecraft:inventory')?.container
    if (!container) throw new Error('The player has no inventory')
    return container
}

export const giveItems = (player: Player, items: readonly ItemStack[]): number => {
    const container = inventoryOf(player)
    const leftovers = items.flatMap((item) => container.addItem(item) ?? [])
    leftovers.forEach((item) => player.dimension.spawnItem(item, player.location))
    return leftovers.length
}

export const withTestHand = async (player: Player, gameMode: GameMode, run: (hand: TestHand) => Promise<void>): Promise<void> => {
    const container = inventoryOf(player)
    const selected = player.selectedSlotIndex
    const previousMode = player.getGameMode()
    const slot = HOTBAR_SLOTS.find((index) => !container.getItem(index)) ?? selected
    const saved = container.getItem(slot)
    try {
        container.setItem(slot, undefined)
        player.selectedSlotIndex = slot
        player.setGameMode(gameMode)
        await system.waitTicks(2)
        await run({
            container,
            hold: (item) => {
                player.selectedSlotIndex = slot
                container.setItem(slot, item)
            },
            held: () => container.getItem(slot),
        })
    } finally {
        container.setItem(slot, saved)
        player.selectedSlotIndex = selected
        player.setGameMode(previousMode)
    }
}
