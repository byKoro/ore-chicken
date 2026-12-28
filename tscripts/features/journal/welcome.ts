import { ItemStack, type Player, type PlayerSpawnAfterEvent } from '@minecraft/server'
import { GUIDE_GIVEN_PROPERTY_ID, ITEM_IDS } from '../../shared/identifiers'

export const giveGuideOnce = (player: Player): void => {
    if (!player.isValid || player.getDynamicProperty(GUIDE_GIVEN_PROPERTY_ID) === true) return
    const container = player.getComponent('minecraft:inventory')?.container
    if (!container) return
    const leftover = container.addItem(new ItemStack(ITEM_IDS.journal))
    if (leftover) player.dimension.spawnItem(leftover, player.location)
    player.setDynamicProperty(GUIDE_GIVEN_PROPERTY_ID, true)
}

export const welcomePlayer = ({ player, initialSpawn }: PlayerSpawnAfterEvent): void => {
    if (initialSpawn) giveGuideOnce(player)
}
