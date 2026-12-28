import { system, world, type Block, type Container, type Entity, type PlayerInteractWithBlockBeforeEvent } from '@minecraft/server'
import { machines } from '../../core/machines'
import { blockKey } from '../../shared/blocks'
import { EXPANDED_COOP_ID, EXPANDED_COOP_TOP_ID } from '../../shared/identifiers'

const VIEW_REACH = 16

const viewers = new Map<string, Set<string>>()

const keyOf = ({ dimension, location }: Block): string => blockKey(dimension.id, location)

export const topOf = (coop: Block): Block | undefined => {
    const above = coop.above()
    return above?.typeId === EXPANDED_COOP_TOP_ID ? above : undefined
}

export const bottomOf = (top: Block): Block | undefined => {
    const below = top.below()
    return below?.typeId === EXPANDED_COOP_ID ? below : undefined
}

export const coopOf = (half: Block): Block => (half.typeId === EXPANDED_COOP_TOP_ID ? (bottomOf(half) ?? half) : half)

const otherHalf = (block: Block): Block | undefined => {
    if (block.typeId === EXPANDED_COOP_ID) return topOf(block)
    return block.typeId === EXPANDED_COOP_TOP_ID ? bottomOf(block) : undefined
}

const isViewing = (playerId: string, { dimension, location }: Block): boolean => {
    const player = world.getEntity(playerId)
    if (!player?.isValid || player.dimension.id !== dimension.id) return false
    const { x, y, z } = player.location
    return Math.hypot(x - location.x, y - location.y, z - location.z) <= VIEW_REACH
}

const isViewed = (block: Block): boolean => [...(viewers.get(keyOf(block)) ?? [])].some((playerId) => isViewing(playerId, block))

export const isTopViewed = (coop: Block): boolean => {
    const top = viewers.size > 0 ? topOf(coop) : undefined
    return top !== undefined && isViewed(top)
}

const containerOf = (block: Block): Container | undefined => block.getComponent('minecraft:inventory')?.container

const moveContents = (from: Block, to: Block): void => {
    const source = containerOf(from)
    const target = containerOf(to)
    if (!source || !target || source.emptySlotsCount === source.size) return
    Array.from({ length: source.size }, (_, slot) => slot)
        .filter((slot) => source.getItem(slot) && !target.getItem(slot))
        .forEach((slot) => source.moveItem(slot, slot, target))
}

export const holderOf = (coop: Block): Block => {
    const top = topOf(coop)
    if (!top) return coop
    if (isViewed(top)) return top
    moveContents(top, coop)
    return coop
}

export const openCoopHalf = (block: Block, viewer: Entity | undefined): void => {
    const other = otherHalf(block)
    if (!other || !viewer) return
    const key = keyOf(block)
    viewers.set(key, (viewers.get(key) ?? new Set()).add(viewer.id))
    if (block.typeId !== EXPANDED_COOP_TOP_ID) return
    moveContents(other, block)
    machines.touch(other)
}

export const closeCoopHalf = (block: Block, viewer: Entity | undefined): void => {
    const key = keyOf(block)
    const seen = viewers.get(key)
    if (!seen) return
    if (viewer) seen.delete(viewer.id)
    if (seen.size === 0 || !viewer) viewers.delete(key)
    const coop = block.typeId === EXPANDED_COOP_TOP_ID ? bottomOf(block) : undefined
    if (coop) machines.touch(coop)
}

export const refuseBusyCoop = (event: PlayerInteractWithBlockBeforeEvent): void => {
    const { block, player, isFirstEvent } = event
    const other = otherHalf(block)
    if (!other || !isViewed(other)) return
    event.cancel = true
    if (isFirstEvent) system.run(() => player.onScreenDisplay.setActionBar({ translate: 'oc.expanded_coop.busy' }))
}
