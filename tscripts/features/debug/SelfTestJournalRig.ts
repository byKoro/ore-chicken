import type { Container, Player } from '@minecraft/server'
import { GUIDE_GIVEN_PROPERTY_ID, ITEM_IDS, JOURNAL_PROPERTY_ID, OPENED_STEPS_PROPERTY_ID, REACHED_STEPS_PROPERTY_ID } from '../../shared/identifiers'
import { Journal } from '../journal'
import { askHelper } from './SelfTestHelper'

export const SECOND_PLAYER = 'Second'

export const inventory = (player: Player): Container => {
    const container = player.getComponent('minecraft:inventory')?.container
    if (!container) throw new Error('The player has no inventory')
    return container
}

export const slotsWith = (container: Container, typeId: string): number[] =>
    Array.from({ length: container.size }, (_, slot) => slot).filter((slot) => container.getItem(slot)?.typeId === typeId)

export const booksOf = (player: Player): number => slotsWith(inventory(player), ITEM_IDS.journal).length

export const knownOf = (player: Player): string => [...new Journal(player).known()].sort().join(',') || 'nothing'

export const forget = (player: Player): void => player.setDynamicProperty(JOURNAL_PROPERTY_ID, undefined)

export const keepingJournal = async (player: Player, run: () => Promise<void>): Promise<void> => {
    const saved = [JOURNAL_PROPERTY_ID, GUIDE_GIVEN_PROPERTY_ID, OPENED_STEPS_PROPERTY_ID, REACHED_STEPS_PROPERTY_ID].map((id) => [id, player.getDynamicProperty(id)] as const)
    try {
        await run()
    } finally {
        saved.forEach(([id, value]) => player.setDynamicProperty(id, value))
    }
}

export const joinSecond = async (player: Player): Promise<Player | undefined> => {
    await askHelper(player, 'join', { location: player.location })
    return player.dimension.getPlayers({ name: SECOND_PLAYER })[0]
}
