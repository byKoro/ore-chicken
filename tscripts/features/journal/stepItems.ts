import type { Player, PlayerInventoryItemChangeAfterEvent } from '@minecraft/server'
import {
    BREEDING_CHAMBER_ID,
    COOP_EXPANSION_ID,
    COOP_ID,
    HATCHER_ID,
    INCUBATOR_ID,
    ITEM_IDS,
    nestId,
    upgradeId,
} from '../../shared/identifiers'
import { CHICKEN_BY_BASKET } from '../basket'
import { NESTS } from '../nests'
import { reachedSteps } from './StepRecord'
import type { StepId } from './types'

export const STEP_BY_ITEM: ReadonlyMap<string, StepId> = new Map<string, StepId>([
    [ITEM_IDS.journal, 'guide'],
    [ITEM_IDS.basket, 'basket'],
    ...[...CHICKEN_BY_BASKET.keys()].map((id): [string, StepId] => [id, 'basket']),
    ...NESTS.map(({ kind }): [string, StepId] => [nestId(kind), 'nest']),
    [HATCHER_ID, 'hatcher'],
    [COOP_ID, 'coop'],
    [COOP_EXPANSION_ID, 'coop_expansion'],
    [INCUBATOR_ID, 'incubator'],
    [BREEDING_CHAMBER_ID, 'breeding_chamber'],
    [upgradeId('speed', 1), 'speed_1'],
    [upgradeId('speed', 2), 'speed_2'],
    [upgradeId('speed', 3), 'speed_3'],
    [upgradeId('production', 1), 'production_1'],
    [upgradeId('production', 2), 'production_2'],
    [upgradeId('production', 3), 'production_3'],
    [upgradeId('simulator'), 'simulator'],
])

const reach = (player: Player, itemIds: readonly (string | undefined)[]): void => {
    const steps = itemIds.flatMap((id) => (id && STEP_BY_ITEM.get(id)) || [])
    if (steps.length > 0) reachedSteps(player).add(steps)
}

export const reachFromItem = ({ player, itemStack }: PlayerInventoryItemChangeAfterEvent): void => reach(player, [itemStack?.typeId])

export const reachFromInventory = (player: Player): void => {
    if (!reachedSteps(player).isNew()) return
    const container = player.getComponent('minecraft:inventory')?.container
    if (container) reach(player, Array.from({ length: container.size }, (_, slot) => container.getItem(slot)?.typeId))
}
