import type { Player } from '@minecraft/server'
import { JOURNAL_PROPERTY_ID } from '../../shared/identifiers'
import { openedSteps, reachedSteps } from '../journal'

export const resetBook = (player: Player): void => {
    player.setDynamicProperty(JOURNAL_PROPERTY_ID, undefined)
    reachedSteps(player).clear()
    openedSteps(player).clear()
}
